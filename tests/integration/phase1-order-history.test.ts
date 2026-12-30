// Owns who may read a page's order history (routes/owner-order-history.ts) against the real D1 migrations: the business's
// own signed-in owner, never another café, a cashier phone or a signed-out one; each branch its own orders. What each plan
// reads is phase1-plans-part1-sales.test.ts.
// The order book runs on D1 here (no ORDER_BOOK binding). No real customers.
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { orderBook } from "../../workers/phase1-foundation/src/domain/order-book";
import { pruneOrderRecords } from "../../workers/phase1-foundation/src/domain/order-history-store";
import { orderRecord } from "../../workers/phase1-foundation/src/domain/order-records";

const migrations = resolve("infra/cloudflare/d1/migrations");
const ownerHeaders = { "x-local-test-owner": "history-owner", "x-local-test-owner-email": "history-owner@example.test", "x-owner-grant-revision": "1",
  "x-owner-service-revision": "1", "x-owner-assignment-revision": "1", "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" };
const path = (business: string, page: string) => `/owner/businesses/${business}/pages/${page}/pager/history`;

describe("owner order history route", () => {
  let miniflare: Miniflare;
  let env: Env;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-order-history" }, kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    const DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false",
      OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience", DB,
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
      ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"] } as Env;
    const page = (id: string, business: string, parent: string | null) => DB.prepare(
      "INSERT INTO business_pages (id,business_id,parent_page_id,title,slug,page_kind,created_at,updated_at) VALUES (?,?,?,?,?,?,'now','now')")
      .bind(id, business, parent, id, id, parent ? "branch" : "main");
    await DB.batch([
      ...["cafe", "other"].map((id) => DB.prepare("INSERT INTO businesses (id,name,plan_tier,plan_pro,created_at,updated_at) VALUES (?,?,'T3',1,'now','now')").bind(id, id)),
      page("cafe-main", "cafe", null), page("cafe-branch", "cafe", "cafe-main"), page("cafe-second", "cafe", "cafe-main"),
      page("other-main", "other", null), page("other-branch", "other", "other-main"),
      ...["cafe", "other"].map((id) => DB.prepare("INSERT INTO owner_business_grant_state (business_id,revision,updated_at) VALUES (?,1,'now')").bind(id)),
      ...["history-owner", "history-collab"].map((id) => DB.prepare("INSERT INTO owner_identities (id,issuer,subject,verified_email,email_key,created_at,updated_at) VALUES (?,'https://owner.cloudflareaccess.com',?,?,?,'now','now')")
        .bind(`${id}-id`, id, `${id}@example.test`, `${id}@example.test`)),
      DB.prepare("INSERT INTO owner_memberships (id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('owner-member','history-owner-id','cafe','owner',1,'now','now')"),
      DB.prepare("INSERT INTO owner_memberships (id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('collab-member','history-collab-id','cafe','staff',1,'now','now')"),
      DB.prepare("INSERT INTO owner_service_settings (business_id,enabled,grant_revision,updated_at) VALUES ('cafe',1,1,'now')"),
      ...["cafe-branch", "cafe-second", "other-branch"].flatMap((id) => [
        DB.prepare("INSERT INTO owner_page_assignment_state (page_id,revision,updated_at) VALUES (?,1,'now')").bind(id),
        DB.prepare("INSERT INTO owner_page_module_assignments (page_id,module_id,assigned,revision,updated_at) VALUES (?,'profile',1,1,'now')").bind(id),
      ]),
      DB.prepare("INSERT INTO owner_page_grants (membership_id,business_id,page_id,capability,active,revision,updated_at) VALUES ('collab-member','cafe','cafe-branch','page:read',1,1,'now')"),
    ]);
    for (const [pageId, name] of [["cafe-branch", "Branch guest"], ["cafe-second", "Second guest"], ["other-branch", "Other guest"]] as const) {
      await orderBook(env, pageId).guard({ table: "1", device: pageId, orderId: `${pageId}-order`, record: orderRecord({ tableNumber: "1", customerName: name, items: [{ name: "Latte", quantity: 1 }] }) });
    }
  });

  afterEach(async () => miniflare?.dispose());

  it("gives the owner their branch's orders, never cached, and refuses them once the plan has no live orders", async () => {
    const response = await app.request(path("cafe", "cafe-branch"), { headers: ownerHeaders }, env);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const body = await response.json() as { keptDays: number; orders: Array<{ id: string; who?: { name?: string } }> };
    expect(body.keptDays).toBe(45);
    expect(body.orders.map((order) => [order.id, order.who?.name])).toEqual([["cafe-branch-order", "Branch guest"]]);
    expect(JSON.stringify(body)).not.toMatch(/Second guest|Other guest/);
    expect((await app.request(`${path("cafe", "cafe-branch")}?before=yesterday`, { headers: ownerHeaders }, env)).status).toBe(400);
    await env.DB.prepare("UPDATE businesses SET plan_tier='T1' WHERE id='cafe'").run();
    const refused = await app.request(path("cafe", "cafe-branch"), { headers: ownerHeaders }, env);
    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual({ error: "feature_not_entitled", feature: "cashierRing", requiredTier: 2 });
  });

  it("refuses another café, a page of another café, a collaborator without edit, a signed-out phone and a cashier's phone", async () => {
    const ask = async (url: string, headers: Record<string, string>) => {
      const response = await app.request(url, { headers }, env);
      expect(await response.text()).not.toMatch(/guest/i);
      return response.status;
    };
    expect(await ask(path("other", "other-branch"), ownerHeaders)).toBe(403);
    // another café's page under the owner's own business
    expect(await ask(path("cafe", "other-branch"), ownerHeaders)).toBeGreaterThanOrEqual(403);
    expect(await ask(path("cafe", "cafe-branch"), { ...ownerHeaders, "x-local-test-owner": "history-collab", "x-local-test-owner-email": "history-collab@example.test" })).toBe(403);
    expect([401, 403]).toContain(await ask(path("cafe", "cafe-branch"), {}));
    expect([401, 403]).toContain(await ask(path("cafe", "cafe-branch"), { cookie: "nextap_counter=" + "a".repeat(64) }));
  });

  it("gives the owner the branch's sales, menu names and regular customers, and nobody else", async () => {
    const sales = path("cafe", "cafe-branch").replace("history", "sales");
    await orderBook(env, "cafe-branch").mark("cafe-branch-order", "done", "Mona");
    const response = await app.request(sales, { headers: ownerHeaders }, env);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const body = await response.json() as { today: string; since: string | null; menu: unknown[]; days: Array<{ confirmed: number; items: Array<[string, number]> }> };
    expect(body.days.map((day) => [day.confirmed, day.items.map((item) => item[0])])).toEqual([[1, ["Latte"]]]);
    expect(body.menu).toEqual([]);
    expect(JSON.stringify(body)).not.toMatch(/guest/i);
    expect((await app.request(`${sales}?all=1`, { headers: ownerHeaders }, env)).status).toBe(200);
    const regulars = await app.request(`${sales}/regulars?weekday=2`, { headers: ownerHeaders }, env);
    expect(await regulars.json()).toEqual({ count: 0, customers: [] });
    expect((await app.request(`${sales}/regulars?weekday=7`, { headers: ownerHeaders }, env)).status).toBe(400);
    expect((await app.request(`${sales}/regulars?from=soon`, { headers: ownerHeaders }, env)).status).toBe(400);
    for (const url of [sales, `${sales}/regulars`]) {
      expect((await app.request(url.replace("/businesses/cafe/pages/cafe-branch", "/businesses/other/pages/other-branch"), { headers: ownerHeaders }, env)).status).toBe(403);
      expect((await app.request(url.replace("cafe-branch", "other-branch"), { headers: ownerHeaders }, env)).status).toBeGreaterThanOrEqual(403);
      expect([401, 403]).toContain((await app.request(url, {}, env)).status);
      expect([401, 403]).toContain((await app.request(url, { headers: { cookie: "nextap_counter=" + "a".repeat(64) } }, env)).status);
    }
  });

  it("removes only what is past keeping, on the real database, and keeps a deleted page unreadable", async () => {
    const book = orderBook(env, "cafe-branch") as unknown as { nightly(db: Env["DB"], now: number): Promise<unknown[]> };
    const tomorrow = Date.now() + 26 * 3_600_000;
    expect(await book.nightly(env.DB, tomorrow)).toHaveLength(1);
    const stored = await app.request(path("cafe", "cafe-branch"), { headers: ownerHeaders }, env);
    expect((await stored.json() as { orders: unknown[] }).orders).toHaveLength(1);
    expect(await pruneOrderRecords(env.DB, new Date())).toBe(0);
    await env.DB.prepare("UPDATE business_pages SET deleted_at='now' WHERE id='cafe-branch'").run();
    expect((await app.request(path("cafe", "cafe-branch"), { headers: ownerHeaders }, env)).status).toBe(404);
    // nothing else is needed for a deleted page: its packs go after 45 days like any other
    expect(await pruneOrderRecords(env.DB, new Date(Date.now() + 47 * 86_400_000))).toBe(1);
  });
});
