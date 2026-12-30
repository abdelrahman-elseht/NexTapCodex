import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
// Covers the owner "Sold out today" switch through the Worker: it saves at once, republishes the live page, and the guest
// page data carries when it turns itself off; and the same switch on a cashier phone. Excludes the reset-time rules (tests/unit/catalog-sold-out.test.ts).
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";

const migrations = resolve("infra/cloudflare/d1/migrations");
const staff = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const base = "/owner/businesses/nb/pages/np";
const owner = { "content-type": "application/json", "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "owner@example.test",
  "x-owner-grant-revision": "3", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1",
  "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0", "x-owner-page-publish-module-revision": "1" };

describe("owner Sold out today switch", () => {
  let miniflare: Miniflare;
  let env: Env;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-owner-sold-out" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    const DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    await DB.prepare("INSERT INTO staff_identities(subject,role,active,created_at,updated_at) VALUES ('test-admin','administrator',1,'now','now')").run();
    env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"],
      PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
      ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"],
      OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience" };
    await app.request("/admin/businesses", { method: "POST", headers: staff, body: JSON.stringify({ businessId: "nb", name: "New business", imagePlanTier: "T2" }) }, env);
    await app.request("/admin/businesses/nb/pages", { method: "POST", headers: staff, body: JSON.stringify({ pageId: "np", title: "Main", slug: "main", language: "en",
      templateId: "profile-default", initialProfile: northsideDemoProfile }) }, env);
    await DB.batch([
      DB.prepare(`INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES ('oi','https://owner.cloudflareaccess.com','owner-subject','owner@example.test','owner@example.test','now','now')`),
      DB.prepare(`INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at)
        VALUES ('om','oi','nb','owner',3,'now','now')`),
      DB.prepare("UPDATE business_pages SET business_type_preset_id='restaurant' WHERE id='np'"),
    ]);
  });

  afterEach(async () => miniflare?.dispose());

  const siteData = async () => {
    const html = await (await app.request("/local/live/b/main", {}, env)).text();
    const json = html.match(/<script type="application\/json" id="nextap-site-data">([\s\S]*?)<\/script>/)?.[1];
    return JSON.parse(json ?? "{}") as { catalog?: { products: Array<{ id: string; soldOutUntilUtc?: string }> } };
  };

  it("marks an item sold out on the live page without a catalog publish, then clears it", async () => {
    expect((await app.request("/admin/businesses/nb/pages/np/catalog", { method: "PUT", headers: staff,
      body: JSON.stringify({ expectedRevision: 1, products: [{ id: "latte", productCode: "latte", title: { en: "Latte", ar: "لاتيه" },
        options: [], priceMinor: 100, visible: true, priceVisible: true }] }) }, env)).status).toBe(200);
    const catalogPublish = await app.request("/admin/businesses/nb/pages/np/catalog/publish", { method: "POST", headers: staff,
      body: JSON.stringify({ expectedRevision: 2 }) }, env);
    expect(catalogPublish.status).toBe(200);
    expect((await app.request("/admin/businesses/nb/pages/np/publish", { method: "POST", headers: staff,
      body: JSON.stringify({ expectedDraftRevision: 1, operationId: "first-publish", idempotencyKey: "first-publish" }) }, env)).status).toBe(200);
    expect((await siteData()).catalog?.products.find((product) => product.id === "latte")?.soldOutUntilUtc).toBeUndefined();

    const marked = await app.request(`${base}/catalog/products/latte/sold-out`, { method: "PUT", headers: owner,
      body: JSON.stringify({ soldOut: true, idempotencyKey: "sold-out-1" }) }, env);
    expect(marked.status).toBe(200);
    const result = await marked.json() as { soldOutUntilUtc: string; live: boolean };
    expect(result.live).toBe(true);
    // Turns itself off at the next 04:00 Cairo time, within a day.
    const until = Date.parse(result.soldOutUntilUtc);
    expect(until).toBeGreaterThan(Date.now());
    expect(until - Date.now()).toBeLessThanOrEqual(24 * 3_600_000);
    expect(new Date(until).toLocaleString("en-US", { timeZone: "Africa/Cairo", hour: "numeric", hourCycle: "h23" })).toBe("04");
    expect((await siteData()).catalog?.products.find((product) => product.id === "latte")?.soldOutUntilUtc).toBe(result.soldOutUntilUtc);
    // The catalog draft and its revision are untouched.
    expect((await env.DB.prepare("SELECT revision FROM page_catalogs WHERE page_id='np'").first<{ revision: number }>())?.revision).toBe(2);

    const missing = await app.request(`${base}/catalog/products/nothing/sold-out`, { method: "PUT", headers: owner,
      body: JSON.stringify({ soldOut: true, idempotencyKey: "sold-out-2" }) }, env);
    expect(missing.status).toBe(404);

    const cleared = await app.request(`${base}/catalog/products/latte/sold-out`, { method: "PUT", headers: owner,
      body: JSON.stringify({ soldOut: false, idempotencyKey: "sold-out-3" }) }, env);
    expect(await cleared.json()).toMatchObject({ soldOutUntilUtc: null, live: true });
    expect((await siteData()).catalog?.products.find((product) => product.id === "latte")?.soldOutUntilUtc).toBeUndefined();
  });

  it("lets a signed-in cashier mark a live item sold out from the counter phone", async () => {
    const save = async (expectedRevision: number, products: Array<[string, string]>) => (await app.request("/admin/businesses/nb/pages/np/catalog", { method: "PUT", headers: staff,
      body: JSON.stringify({ expectedRevision, products: products.map(([id, ar]) => ({ id, productCode: id, title: { en: id, ar }, options: [], priceMinor: 100, visible: true, priceVisible: true })) }) }, env)).status;
    expect(await save(1, [["latte", "لاتيه"]])).toBe(200);
    expect((await app.request("/admin/businesses/nb/pages/np/catalog/publish", { method: "POST", headers: staff, body: JSON.stringify({ expectedRevision: 2 }) }, env)).status).toBe(200);
    await env.DB.prepare("UPDATE businesses SET plan_tier='T3',plan_pro=1 WHERE id='nb'").run();
    const post = (path: string, body: unknown, cookie = "") => app.request(base + path, { method: "POST",
      headers: { ...owner, ...(cookie ? { cookie: `nextap_counter=${cookie}` } : {}) }, body: JSON.stringify(body) }, env);
    const mona = (await (await post("/loyalty/cashiers", { name: "Mona", role: "cashier", pin: "1234" })).json() as { id: string }).id;
    await post("/loyalty/cashiers", { name: "Omar", role: "manager", pin: "9876" });
    const cookie = /nextap_counter=([^;]+)/.exec((await post("/loyalty/counter-phones", { label: "Front" })).headers.get("set-cookie") ?? "")![1]!;
    const counter = (path: string, body?: unknown) => app.request(`${base}/counter/sold-out${path}`, { method: body ? "PUT" : "GET",
      headers: { ...owner, cookie: `nextap_counter=${cookie}` }, ...(body ? { body: JSON.stringify(body) } : {}) }, env);

    expect((await counter("")).status).toBe(401);
    expect((await counter("/latte", { soldOut: true, idempotencyKey: "too-early" })).status).toBe(401);
    expect((await post("/counter/sign-in", { cashierId: mona, pin: "1234" }, cookie)).status).toBe(200);
    expect(await (await counter("")).json()).toEqual({ published: false, categories: [], products: [] });
    expect((await app.request("/admin/businesses/nb/pages/np/publish", { method: "POST", headers: staff,
      body: JSON.stringify({ expectedDraftRevision: 1, operationId: "first-publish", idempotencyKey: "first-publish" }) }, env)).status).toBe(200);
    // an item only in the unpublished draft is not offered to the cashier
    expect(await save(2, [["latte", "لاتيه"], ["mocha", "موكا"]])).toBe(200);
    const list = async () => await (await counter("")).json() as { products: Array<{ id: string; soldOutUntilUtc?: string }> };
    expect((await list()).products).toEqual([{ id: "latte", title: { en: "latte", ar: "لاتيه" }, categoryIds: [] }]);

    const marked = await (await counter("/latte", { soldOut: true, idempotencyKey: "cashier-1" })).json() as { soldOutUntilUtc: string; live: boolean };
    expect(marked.live).toBe(true);
    expect((await siteData()).catalog?.products.find((product) => product.id === "latte")?.soldOutUntilUtc).toBe(marked.soldOutUntilUtc);
    expect((await list()).products[0]?.soldOutUntilUtc).toBe(marked.soldOutUntilUtc);
    expect(await (await counter("/latte", { soldOut: false, idempotencyKey: "cashier-2" })).json()).toMatchObject({ soldOutUntilUtc: null, live: true });
    expect((await siteData()).catalog?.products.find((product) => product.id === "latte")?.soldOutUntilUtc).toBeUndefined();

    // An item the owner has hidden is not the cashier's to mark, though the owner's own switch still takes it.
    expect((await app.request("/admin/businesses/nb/pages/np/catalog", { method: "PUT", headers: staff, body: JSON.stringify({ expectedRevision: 3,
      products: [{ id: "latte", productCode: "latte", title: { en: "latte", ar: "لاتيه" }, options: [], priceMinor: 100, visible: false, priceVisible: true }] }) }, env)).status).toBe(200);
    expect((await app.request("/admin/businesses/nb/pages/np/catalog/publish", { method: "POST", headers: staff, body: JSON.stringify({ expectedRevision: 4 }) }, env)).status).toBe(200);
    expect((await app.request("/admin/businesses/nb/pages/np/publish", { method: "POST", headers: staff,
      body: JSON.stringify({ expectedDraftRevision: 1, operationId: "hidden-publish", idempotencyKey: "hidden-publish" }) }, env)).status).toBe(200);
    for (const [soldOut, idempotencyKey] of [[true, "cashier-3"], [false, "cashier-4"]] as const) {
      const refused = await counter("/latte", { soldOut, idempotencyKey });
      expect(refused.status).toBe(404);
      expect(await refused.json()).toMatchObject({ error: "catalog_product_not_found" });
    }
    expect((await env.DB.prepare("SELECT COUNT(*) AS rows FROM catalog_sold_out WHERE page_id='np'").first<{ rows: number }>())?.rows).toBe(0);
  });

  it("puts the listed items back on sale with one request, leaving one marked since the list was opened", async () => {
    const products = ["latte", "mocha", "bun"].map((id) => ({ id, productCode: id, title: { en: id, ar: "شاي" }, options: [], priceMinor: 100, visible: true, priceVisible: true }));
    expect((await app.request("/admin/businesses/nb/pages/np/catalog", { method: "PUT", headers: staff, body: JSON.stringify({ expectedRevision: 1, products }) }, env)).status).toBe(200);
    expect((await app.request("/admin/businesses/nb/pages/np/catalog/publish", { method: "POST", headers: staff, body: JSON.stringify({ expectedRevision: 2 }) }, env)).status).toBe(200);
    expect((await app.request("/admin/businesses/nb/pages/np/publish", { method: "POST", headers: staff,
      body: JSON.stringify({ expectedDraftRevision: 1, operationId: "first-publish", idempotencyKey: "first-publish" }) }, env)).status).toBe(200);
    for (const id of ["latte", "mocha", "bun"]) {
      expect((await app.request(`${base}/catalog/products/${id}/sold-out`, { method: "PUT", headers: owner,
        body: JSON.stringify({ soldOut: true, idempotencyKey: `mark-${id}` }) }, env)).status).toBe(200);
    }
    const publications = async () => (await env.DB.prepare("SELECT COUNT(*) AS rows FROM page_publications WHERE page_id='np'").first<{ rows: number }>())!.rows;
    const before = await publications();
    // "bun" was marked after the owner opened the list, so it is not named.
    const cleared = await app.request(`${base}/catalog/sold-out/clear`, { method: "POST", headers: owner,
      body: JSON.stringify({ productIds: ["latte", "mocha"], idempotencyKey: "sell-all" }) }, env);
    expect(cleared.status).toBe(200);
    expect(await cleared.json()).toMatchObject({ soldOutUntilUtc: null, live: true });
    expect(await publications()).toBe(before + 1);
    expect((await siteData()).catalog?.products.filter((product) => product.soldOutUntilUtc).map((product) => product.id)).toEqual(["bun"]);
  });

  // Job 7: a sold-out toggle or a tier change republished the owner's unsaved draft edits along with it.
  it("keeps unpublished draft edits off the live page when sold out or the tier changes, until a real Publish", async () => {
    expect((await app.request("/admin/businesses/nb/pages/np/catalog", { method: "PUT", headers: staff,
      body: JSON.stringify({ expectedRevision: 1, products: [{ id: "latte", productCode: "latte", title: { en: "Latte", ar: "لاتيه" },
        options: [], priceMinor: 100, visible: true, priceVisible: true }] }) }, env)).status).toBe(200);
    expect((await app.request("/admin/businesses/nb/pages/np/catalog/publish", { method: "POST", headers: staff,
      body: JSON.stringify({ expectedRevision: 2 }) }, env)).status).toBe(200);
    expect((await app.request("/admin/businesses/nb/pages/np/publish", { method: "POST", headers: staff,
      body: JSON.stringify({ expectedDraftRevision: 1, operationId: "first-publish", idempotencyKey: "first-publish" }) }, env)).status).toBe(200);
    const live = async () => (await app.request("/local/live/b/main", {}, env)).text();
    expect(await live()).toContain("Northside Coffee");

    expect((await app.request("/admin/businesses/nb/pages/np/sections/profile-view", { method: "PUT", headers: staff,
      body: JSON.stringify({ expectedRevision: 1, content: { ...northsideDemoProfile, businessName: "Unfinished Draft Name" } }) }, env)).status).toBe(200);
    expect(await live()).not.toContain("Unfinished Draft Name");

    const marked = await app.request(`${base}/catalog/products/latte/sold-out`, { method: "PUT", headers: owner,
      body: JSON.stringify({ soldOut: true, idempotencyKey: "draft-sold-out" }) }, env);
    expect(await marked.json()).toMatchObject({ live: true });
    let html = await live();
    expect(html).toContain("Northside Coffee");
    expect(html).not.toContain("Unfinished Draft Name");
    expect(JSON.parse(html.match(/id="nextap-site-data">([\s\S]*?)<\/script>/)?.[1] ?? "{}").catalog.products[0].soldOutUntilUtc).toBeTruthy();

    const tier = await app.request("/admin/businesses/nb/plan-tier", { method: "PUT", headers: staff,
      body: JSON.stringify({ tier: 2, reason: "Upgrade", expectedRevision: 1 }) }, env);
    expect(tier.status).toBe(200);
    expect(await live()).not.toContain("Unfinished Draft Name");

    const draft = await env.DB.prepare("SELECT draft_revision FROM business_pages WHERE id='np'").first<{ draft_revision: number }>();
    expect((await app.request("/admin/businesses/nb/pages/np/publish", { method: "POST", headers: staff,
      body: JSON.stringify({ expectedDraftRevision: draft!.draft_revision, operationId: "second-publish", idempotencyKey: "second-publish" }) }, env)).status).toBe(200);
    html = await live();
    expect(html).toContain("Unfinished Draft Name");
    const stored = await env.DB.prepare("SELECT published_content_json FROM page_sections WHERE page_id='np' AND section_kind='profile-view'")
      .first<{ published_content_json: string }>();
    expect(JSON.parse(stored!.published_content_json).businessName).toBe("Unfinished Draft Name");
  });
});
