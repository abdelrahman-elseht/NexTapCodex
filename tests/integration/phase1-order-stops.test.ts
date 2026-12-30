// "Stop orders" end to end (routes/owner-order-stops.ts, domain/order-stops.ts, migration 0057): the owner's and the
// cashier's routes, the history rows, and the second line of the page's version file through publish, sold out, the cron's
// repair and turning on again.
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { queueStaticPageStatement, refreshQueuedStaticPages } from "../../workers/phase1-foundation/src/domain/public-static-host";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";

const migrations = resolve("infra/cloudflare/d1/migrations");
const staff = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const base = "/owner/businesses/nb/pages/np";
const stopsPath = base + "/order-stops";
const counterPath = base + "/counter/order-stops";
const owner = { "content-type": "application/json", "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "owner@example.test",
  "x-owner-grant-revision": "3", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1",
  "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0", "x-owner-page-publish-module-revision": "1" };
const product = { id: "latte", productCode: "latte", title: { en: "Latte", ar: "لاتيه" }, options: [], priceMinor: 100, visible: true, priceVisible: true };

describe("stop orders", () => {
  let miniflare: Miniflare;
  let env: Env;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-order-stops" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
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
    await app.request("/admin/businesses", { method: "POST", headers: staff, body: JSON.stringify({ businessId: "nb", name: "New business", imagePlanTier: "T3" }) }, env);
    await env.DB.prepare("UPDATE businesses SET plan_pro=1 WHERE id='nb'").run();
    // the language switch is on, so the page has a second-language copy with its own version file (b/main/ar/v)
    await app.request("/admin/businesses/nb/pages", { method: "POST", headers: staff, body: JSON.stringify({ pageId: "np", title: "Main", slug: "main", language: "en",
      templateId: "profile-default", initialProfile: { ...northsideDemoProfile, languageSwitch: true, i18n: { ar: { businessName: "نورثسايد" } } } }) }, env);
    await DB.batch([
      DB.prepare(`INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES ('oi','https://owner.cloudflareaccess.com','owner-subject','owner@example.test','owner@example.test','now','now')`),
      DB.prepare(`INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at)
        VALUES ('om','oi','nb','owner',3,'now','now')`),
      DB.prepare("UPDATE business_pages SET business_type_preset_id='restaurant' WHERE id='np'"),
    ]);
    expect((await admin("/catalog", "PUT", { expectedRevision: 1, products: [product] })).status).toBe(200);
    expect((await admin("/catalog/publish", "POST", { expectedRevision: 2 })).status).toBe(200);
  });

  afterEach(async () => miniflare?.dispose());

  const admin = async (path: string, method: string, body: unknown) => app.request(`/admin/businesses/nb/pages/np${path}`, { method, headers: staff, body: JSON.stringify(body) }, env);
  const publishPage = async (key: string) => {
    const draft = await env.DB.prepare("SELECT draft_revision FROM business_pages WHERE id='np'").first<{ draft_revision: number }>();
    expect((await admin("/publish", "POST", { expectedDraftRevision: draft!.draft_revision, operationId: key, idempotencyKey: key })).status).toBe(200);
  };
  // Stands in for the publish step that writes profile.orderPlan: the draft carries it, so publications keep it from here on.
  const followTimes = () => env.DB.prepare(`UPDATE page_sections SET content_json=json_set(content_json,'$.orderPlan',json('{"on":1}'))
    WHERE page_id='np' AND section_kind='profile-view'`).run();
  const file = async (key: string) => (await env.PUBLIC_OUTPUT.get(key))!.text();
  const call = async (path: string, body?: unknown, extra: { cookie?: string; headers?: Record<string, string> } = {}) => {
    const response = await app.request(path, { method: body === undefined ? "GET" : "PUT",
      headers: { ...(extra.headers ?? owner), ...(extra.cookie ? { cookie: `nextap_counter=${extra.cookie}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, env);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: response.status, body: await response.json() as Record<string, any> };
  };
  const publications = async () => (await env.DB.prepare("SELECT COUNT(*) AS n FROM page_publications").first<{ n: number }>())!.n;
  const history = async () => (await env.DB.prepare("SELECT actor_id AS actor, operation, metadata_json AS facts FROM audit_events WHERE operation LIKE 'page.order_stops.%' ORDER BY rowid")
    .all<{ actor: string; operation: string; facts: string }>()).results.map((row) => ({ ...row, facts: JSON.parse(row.facts) as unknown }));
  const stop = (type: string, duration = "until_on") => ({ action: "stop", type, duration });

  it("stores a stop on a page without the rule, says so, and leaves its version file byte for byte, with no publish", async () => {
    await publishPage("first");
    // a publication made before ordering times carries no plan
    await env.DB.prepare("UPDATE page_publications SET snapshot_json=json_remove(snapshot_json,'$.profile.orderPlan')").run();
    const version = await file("b/main/v");
    expect((await call(stopsPath)).body).toEqual({ stops: {}, timezone: expect.any(String), pageFollowsTimes: false,
      orderTypes: ["dine_in", "delivery", "pickup"], booking: false, canStop: true });

    const before = Date.now();
    const set = await call(stopsPath, stop("delivery", "30_minutes"));
    expect(set.status).toBe(200);
    expect(set.body).toMatchObject({ pageFollowsTimes: false, stops: { delivery: { until: set.body.stops.delivery.from + 30 * 60_000 } } });
    expect(set.body.stops.delivery.from).toBeGreaterThanOrEqual(before);
    expect((await call(stopsPath)).body.stops).toEqual(set.body.stops);
    expect(await file("b/main/v")).toBe(version);
    expect(await file("b/main/ar/v")).toMatch(/^[0-9a-f]{14}$/);
    expect(await publications()).toBe(1);
    expect(await history()).toEqual([{ actor: "oi", operation: "page.order_stops.stop", facts: { by: "owner_app", type: "delivery", duration: "30_minutes" } }]);
  });

  it("adds the stops as a second line at once, keeps them through publish and sold out, and takes the line away on turning on", async () => {
    await followTimes();
    await publishPage("first");
    const first = await file("b/main/v"), arabic = await file("b/main/ar/v");
    expect(first).toMatch(/^[0-9a-f]{14}$/);

    const set = await call(stopsPath, stop("all"));
    expect(set.body.pageFollowsTimes).toBe(true);
    const line = JSON.stringify(set.body.stops);
    expect(Object.keys(set.body.stops)).toEqual(["dine_in", "delivery", "pickup"]);
    expect(await file("b/main/v")).toBe(`${first}\n${line}`);
    expect(await file("b/main/ar/v")).toBe(`${arabic}\n${line}`);
    expect(await publications()).toBe(1);

    await publishPage("again");
    expect(await file("b/main/v")).toBe(`${first}\n${line}`);

    const marked = await app.request(`${base}/catalog/products/latte/sold-out`, { method: "PUT", headers: owner,
      body: JSON.stringify({ soldOut: true, idempotencyKey: "sold-out-1" }) }, env);
    expect(await marked.json()).toMatchObject({ live: true });
    const [token, kept] = (await file("b/main/v")).split("\n");
    expect(token).not.toBe(first);
    expect(kept).toBe(line);

    const one = await call(stopsPath, { action: "resume", type: "delivery" });
    expect(Object.keys(one.body.stops)).toEqual(["dine_in", "pickup"]);
    expect(await file("b/main/v")).toBe(`${token}\n${JSON.stringify(one.body.stops)}`);
    expect((await call(stopsPath, { action: "resume", type: "all" })).body.stops).toEqual({});
    expect(await file("b/main/v")).toBe(token);
  });

  it("gets a stop made before the page followed times at the publish that turns it on, and the cron repairs a missed sync", async () => {
    await publishPage("first");
    const set = await call(stopsPath, stop("pickup"));
    await followTimes();
    expect((await admin("/catalog", "PUT", { expectedRevision: 2, products: [{ ...product, priceMinor: 150 }] })).status).toBe(200);
    expect((await admin("/catalog/publish", "POST", { expectedRevision: 3 })).status).toBe(200);
    await publishPage("second");
    const full = await file("b/main/v");
    expect(full.split("\n")[1]).toBe(JSON.stringify(set.body.stops));

    await env.PUBLIC_OUTPUT.delete("b/main/v");
    await queueStaticPageStatement(env.DB, "np", "2000-01-01T00:00:00.000Z").run();
    expect(await refreshQueuedStaticPages(env)).toBe(1);
    expect(await file("b/main/v")).toBe(full);

    // an ended stop leaves the file at the next sync
    await env.DB.prepare("UPDATE page_order_stops SET stops_json=? WHERE page_id='np'").bind(JSON.stringify({ pickup: { from: 1, until: 2 } })).run();
    await queueStaticPageStatement(env.DB, "np", "2000-01-01T00:00:00.000Z").run();
    await refreshQueuedStaticPages(env);
    expect(await file("b/main/v")).toBe(full.split("\n")[0]);
    expect((await call(stopsPath)).body.stops).toEqual({});
  });

  it("names the order types of the live page's cart, not the draft's", async () => {
    const draftModes = (modes: string[]) => env.DB.prepare(`UPDATE page_sections SET content_json=json_set(content_json,'$.orderModes',json(?))
      WHERE page_id='np' AND section_kind='profile-view'`).bind(JSON.stringify(modes)).run();
    expect((await call(stopsPath)).body.orderTypes).toEqual([]);   // nothing published: no cart to order from
    await draftModes(["onsite", "pickup"]);
    await publishPage("first");
    await draftModes(["delivery"]);
    expect((await call(stopsPath)).body.orderTypes).toEqual(["dine_in", "pickup"]);
    // "All orders" stores no stop for delivery, which the live page does not offer
    expect(Object.keys((await call(stopsPath, stop("all"))).body.stops)).toEqual(["dine_in", "pickup"]);
    expect(Object.keys((await call(stopsPath)).body.stops)).toEqual(["dine_in", "pickup"]);
  });

  it("keeps both of two stops sent at once", async () => {
    await Promise.all([call(stopsPath, stop("delivery")), call(stopsPath, stop("pickup"))]);
    expect(Object.keys((await call(stopsPath)).body.stops)).toEqual(["delivery", "pickup"]);
    expect(await history()).toHaveLength(2);
  });

  it("refuses another business, unknown input and a tier without live orders, and still turns on there", async () => {
    await publishPage("first");
    const elsewhere = await call("/owner/businesses/other/pages/np/order-stops", stop("all"));
    expect([403, 404]).toContain(elsewhere.status);
    expect([403, 404]).toContain((await call("/owner/businesses/nb/pages/nope/order-stops")).status);
    expect((await call(stopsPath, undefined, { headers: {} })).status).toBe(401);
    for (const body of [stop("takeaway"), stop("delivery", "2_hours"), { ...stop("delivery"), until: 1 }, { action: "stop", type: "delivery" }, { action: "pause", type: "all" }]) {
      expect((await call(stopsPath, body)).status, JSON.stringify(body)).toBe(400);
    }
    expect(await history()).toEqual([]);

    expect((await call(stopsPath, stop("delivery"))).status).toBe(200);
    await env.DB.prepare("UPDATE businesses SET plan_tier='T1' WHERE id='nb'").run();
    expect((await call(stopsPath)).body.canStop).toBe(false);
    const low = await call(stopsPath, stop("pickup"));
    expect(low).toMatchObject({ status: 403, body: { error: "feature_not_entitled" } });
    expect((await call(stopsPath, { action: "resume", type: "all" })).body.stops).toEqual({});
  });

  it("lets a signed-in cashier stop and turn on from the counter phone, named in the history", async () => {
    await publishPage("first");
    const post = (path: string, body: unknown, cookie?: string) => app.request(base + path, { method: "POST",
      headers: { ...owner, ...(cookie ? { cookie: `nextap_counter=${cookie}` } : {}) }, body: JSON.stringify(body) }, env);
    const mona = (await (await post("/loyalty/cashiers", { name: "Mona", role: "cashier", pin: "1234" })).json() as { id: string }).id;
    await post("/loyalty/cashiers", { name: "Omar", role: "manager", pin: "9876" });
    const locked = await post("/loyalty/counter-phones", { label: "Front counter" });
    const cookie = /nextap_counter=([^;]+)/.exec(locked.headers.get("set-cookie") ?? "")![1]!;

    expect((await call(counterPath)).status).toBe(403);   // not a counter phone
    expect((await call(stopsPath, stop("all"), { cookie })).status).toBe(423);   // a counter phone, on the owner's route
    expect((await call("/owner/businesses/other/pages/np/counter/order-stops", stop("all"), { cookie })).status).toBe(423);
    expect((await call(counterPath, stop("all"), { cookie })).body).toEqual({ error: "cashier_sign_in_required" });
    expect((await post("/counter/sign-in", { cashierId: mona, pin: "1234" }, cookie)).status).toBe(200);
    expect((await call(counterPath, stop("table"), { cookie })).status).toBe(400);

    const set = await call(counterPath, stop("dine_in", "today"), { cookie });
    expect(set.status).toBe(200);
    expect((await call(counterPath, undefined, { cookie })).body).toEqual(set.body);
    expect((await call(counterPath, { action: "resume", type: "dine_in" }, { cookie })).body.stops).toEqual({});
    const facts = { by: "cashier", cashier: "Mona", phone: "Front counter", type: "dine_in" };
    expect(await history()).toEqual([{ actor: mona, operation: "page.order_stops.stop", facts: { ...facts, duration: "today" } },
      { actor: mona, operation: "page.order_stops.resume", facts }]);

    await env.DB.prepare("UPDATE businesses SET plan_tier='T1' WHERE id='nb'").run();
    expect(await call(counterPath, stop("all"), { cookie })).toMatchObject({ status: 403, body: { error: "feature_not_entitled", requiredTier: 2 } });
    expect((await call(counterPath, { action: "resume", type: "all" }, { cookie })).status).toBe(200);
  });
});
