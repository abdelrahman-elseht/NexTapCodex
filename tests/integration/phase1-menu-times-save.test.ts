// Menu times from the owner's save to the guest's page: what PUT /catalog keeps, changes and refuses, who may change them (tier 3, and Pro for
// the owner), copies, Publish, a move to tier 2 and back, and that a menu without times is saved and published as before. The rule itself is
// tests/unit/menu-times.test.ts; orders are phase1-menu-times-orders.test.ts.
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { configureBranchCatalog } from "../../workers/phase1-foundation/src/domain/branch-catalogs";
import { editCatalogItem } from "../../workers/phase1-foundation/src/domain/catalog-item-edit";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import type { Json } from "../fixtures/loyalty-gift-shop";

const migrations = resolve("infra/cloudflare/d1/migrations");
const staff = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const owner = { "content-type": "application/json", "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "owner@example.test",
  "x-owner-grant-revision": "3", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1",
  "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0", "x-owner-page-publish-module-revision": "1" };
const breakfast = { id: "b", name: { en: "Breakfast", ar: "الفطور" }, hours: [[480, 720]] }, lunch = { id: "l", name: { en: "Lunch", ar: "الغداء" }, hours: [[720, 960]] };
const ownerCatalog = "/owner/businesses/nb/pages/np/catalog", staffCatalog = "/admin/businesses/nb/pages/np/catalog";
const category = (id: string, more: Json = {}) => ({ id, title: { en: id, ar: id }, ...more });
const product = (id: string, categoryIds: string[], more: Json = {}) => ({ id, productCode: id, title: { en: id, ar: id }, options: [], priceMinor: 500, visible: true, priceVisible: true, categoryIds, ...more });
const categories = [category("morning"), category("drinks")], products = [product("eggs", ["morning"]), product("tea", ["drinks"])];

let miniflare: Miniflare;
let env: Env;
const call = async (path: string, method = "GET", body?: unknown, headers: Record<string, string> = owner) => {
  const response = await app.request(path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, env);
  return { status: response.status, body: await response.json() as Json };
};
const revision = async (page = "np") => (await env.DB.prepare("SELECT revision AS n FROM page_catalogs WHERE page_id=?").bind(page).first<number>("n"))!;
const save = async (change: Json = {}, path = ownerCatalog, headers = owner as Record<string, string>) => call(path, "PUT", { expectedRevision: await revision(), categories, products, ...change }, headers);
const plan = (tier: string, pro: 0 | 1) => env.DB.prepare("UPDATE businesses SET plan_tier=?,plan_pro=? WHERE id='nb'").bind(tier, pro).run();
const timed = { menuTimes: [breakfast, lunch], categories: [category("morning", { times: ["b"] }), category("drinks")], products: [product("eggs", ["morning"]), product("tea", ["drinks"], { times: ["b", "l"] })] };
const live = async () => JSON.parse((await env.DB.prepare("SELECT snapshot_json AS s FROM page_publications WHERE id=(SELECT published_publication_id FROM business_pages WHERE id='np')").first<string>("s"))!) as Json;
const publish = async () => { const answer = await call(`${ownerCatalog}/publish`, "POST", { expectedRevision: await revision() }); expect(answer.status, JSON.stringify(answer.body)).toBe(200); return live(); };
const guestData = async () => JSON.parse(/id="nextap-site-data">([^<]*)</.exec((await (await env.PUBLIC_OUTPUT.get("b/cafe"))!.text()))![1]!) as Json;

beforeAll(async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}"));
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
    d1Databases: { DB: "menu-times-save" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
  const DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
  for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
    const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
    for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) if (!/^PRAGMA\s+foreign_keys/i.test(statement)) await DB.prepare(statement).run();
  }
  await DB.prepare("INSERT INTO staff_identities(subject,role,active,created_at,updated_at) VALUES ('test-admin','administrator',1,'now','now')").run();
  env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
    PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"], PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
    LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"], ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"],
    OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience", PUBLIC_PROFILE_ORIGIN: "https://nextap.example", CACHE_PURGE_ZONE_ID: "a".repeat(32), CACHE_PURGE_API_TOKEN: "token" };
  expect((await call("/admin/businesses", "POST", { businessId: "nb", name: "Cafe", imagePlanTier: "T3" }, staff)).status).toBe(201);
  expect((await call("/admin/businesses/nb/pages", "POST", { pageId: "np", title: "Main", slug: "cafe", language: "en", templateId: "profile-default", initialProfile: northsideDemoProfile }, staff)).status).toBe(201);
  await DB.batch([
    DB.prepare("INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at) VALUES ('oi','https://owner.cloudflareaccess.com','owner-subject','owner@example.test','owner@example.test','now','now')"),
    DB.prepare("INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('om','oi','nb','owner',3,'now','now')"),
  ]);
  expect((await save()).status).toBe(200);
  const draft = await DB.prepare("SELECT draft_revision AS n FROM business_pages WHERE id='np'").first<number>("n");
  expect((await call(`${ownerCatalog}/publish`, "POST", { expectedRevision: await revision() })).status).toBe(200);
  expect((await call("/admin/businesses/nb/pages/np/publish", "POST", { expectedDraftRevision: draft, operationId: "first", idempotencyKey: "first" }, staff)).status).toBe(200);
});
beforeEach(async () => { await plan("T3", 1); expect((await save({ menuTimes: [], categories: categories.map((one) => ({ ...one, times: null })), products: products.map((one) => ({ ...one, times: null })) })).status).toBe(200); });
afterAll(async () => { vi.restoreAllMocks(); await miniflare?.dispose(); });

describe("saving menu times", () => {
  it("saves them, gives them back, and keeps them when a later save does not name them", async () => {
    expect((await save(timed)).body).toMatchObject({ menuTimes: [breakfast, lunch], categories: [{ id: "morning", times: ["b"] }, { id: "drinks" }], products: [{ id: "eggs" }, { id: "tea", times: ["b", "l"] }] });
    expect((await save({ products: [product("eggs", ["morning"], { priceMinor: 700 }), products[1]] })).status).toBe(200);
    const read = (await call(ownerCatalog)).body;
    expect(read).toMatchObject({ menuTimes: [breakfast, lunch], categories: [{ times: ["b"] }, {}], products: [{ priceMinor: 700 }, { times: ["b", "l"] }] });
    expect(read.products[0]).not.toHaveProperty("times");
  });
  it("keeps them through one item's own edit", async () => {
    await save(timed);
    await editCatalogItem(env.DB, { businessId: "nb", pageId: "np", productId: "tea", changes: [{ field: "price", priceMinor: 900 }], actorId: "bot", source: "bot", now: new Date() });
    expect((await call(ownerCatalog)).body).toMatchObject({ menuTimes: [breakfast, lunch], categories: [{ times: ["b"] }, {}], products: [{}, { priceMinor: 900, times: ["b", "l"] }] });
  });
  it("asks for an answer before a time in use goes, and refuses one it does not know", async () => {
    await save(timed);
    expect(await save({ menuTimes: [lunch] })).toEqual({ status: 422, body: { error: "menu_time_in_use", categories: ["morning"], products: [] } });
    expect((await save({ menuTimes: [lunch], categories: [category("morning", { times: null }), category("drinks")] })).body).toMatchObject({ menuTimes: [lunch], products: [{}, { times: ["l"] }] });
    expect(await save({ products: [product("eggs", ["morning"], { times: ["x"] })] })).toMatchObject({ status: 400, body: { error: "invalid_menu_times" } });
    expect(await save({ menuTimes: [{ ...breakfast, hours: [] }] })).toMatchObject({ status: 400, body: { error: "invalid_menu_times" } });
  });
  it("needs tier 3, and Pro when the owner changes them; prices and copies need neither", async () => {
    await save(timed);
    await plan("T3", 0);
    expect(await save({ menuTimes: [breakfast] })).toMatchObject({ status: 403, body: { error: "feature_not_entitled", feature: "menuTimesEdit", requiredPro: true } });
    expect((await save({ categories: [category("morning", { times: null }), category("drinks")] })).status).toBe(403);
    expect((await save({ categories: [...categories, category("morning-2", { times: ["b"] })], products: [...products, product("tea-2", ["drinks"], { times: ["b", "l"] })] })).body)
      .toMatchObject({ categories: [{ times: ["b"] }, {}, { times: ["b"] }], products: [{}, { times: ["b", "l"] }, { times: ["b", "l"] }] });
    expect((await save({ menuTimes: [breakfast, { ...lunch, days: [5] }] }, staffCatalog, staff)).status).toBe(200);
    await plan("T2", 1);
    expect((await save({ products: [product("eggs", ["morning"], { priceMinor: 650 }), products[1]] })).status).toBe(200);
    expect(await save({ menuTimes: [breakfast] }, staffCatalog, staff)).toMatchObject({ status: 403, body: { feature: "menuTimes", requiredTier: 3 } });
  });
  it("copies them with a menu to another branch", async () => {
    await save(timed);
    expect((await call("/admin/businesses/nb/pages", "POST", { pageId: "br", parentPageId: "np", title: "Branch", slug: "branch", language: "en", templateId: "profile-default", initialProfile: northsideDemoProfile }, staff)).status).toBe(201);
    const move = async (mode: "copy" | "link") => configureBranchCatalog(env.DB, { businessId: "nb", pageId: "br", actorId: "a", expectedRevision: await revision("br"), mode, sourcePageId: "np", updatedAt: "now" });
    const branch = async () => (await call("/admin/businesses/nb/pages/br/catalog", "GET", undefined, staff)).body;
    for (const mode of ["copy", "link"] as const) {
      await move(mode);
      expect(await branch()).toMatchObject({ menuTimes: [breakfast, lunch], categories: [{ times: ["b"] }, {}], products: [{}, { times: ["b", "l"] }] });
    }
  });
});

describe("publishing menu times", () => {
  it("publishes a menu without times as before, with nothing new in the snapshot or the guest's page", async () => {
    const snapshot = await publish();
    expect(JSON.stringify(snapshot.catalog)).not.toMatch(/"times"|menuTimes/);
    expect(Object.keys(snapshot.catalog)).toEqual(["pageId", "revision", "categories", "products", "tracking"]);
    expect(Object.keys(snapshot.catalog.products[0])).toEqual(["id", "productCode", "title", "options", "position", "statusLabels", "imageAssetId", "categoryIds", "priceMinor"]);
    const data = await guestData();
    expect(data).not.toHaveProperty("menuTimeZone");
    expect(JSON.stringify(data.catalog)).not.toMatch(/"times"|menuTimes/);
  });
  it("shows guests the saved times only after Publish, and only the ones in use", async () => {
    await publish();
    await save({ ...timed, menuTimes: [breakfast, lunch, { id: "x", name: { en: "Unused" }, hours: [[0, 60]] }] });
    expect((await live()).catalog).not.toHaveProperty("menuTimes");
    expect((await publish()).catalog).toMatchObject({ menuTimes: [breakfast, lunch], categories: [{ times: ["b"] }, {}], products: [{}, { times: ["b", "l"] }] });
    expect(await guestData()).toMatchObject({ menuTimeZone: "Africa/Cairo", catalog: { menuTimes: [breakfast, lunch], categories: [{ times: ["b"] }, {}], products: [{}, { times: ["b", "l"] }] } });
  });
  it("tells staff which sections become all day, leaves the times off a tier 2 page, and brings them back with tier 3", async () => {
    await save(timed);
    await publish();
    const usage = (await call("/admin/businesses/nb/plan-tier", "GET", undefined, staff)).body;
    expect(usage.timedSections).toEqual([{ page: "Main", title: { en: "morning", ar: "morning" } }]);
    const move = async (tier: number, at: number) => call("/admin/businesses/nb/plan-tier", "PUT", { tier, reason: "test", expectedRevision: at }, staff);
    const down = await move(2, usage.revision);
    expect(down.status, JSON.stringify(down.body)).toBe(200);
    expect(JSON.stringify((await live()).catalog)).not.toMatch(/"times"|menuTimes/);
    expect((await call(ownerCatalog)).body).toMatchObject({ menuTimes: [breakfast, lunch], categories: [{ times: ["b"] }, {}] });
    expect((await call("/admin/businesses/nb/plan-tier", "GET", undefined, staff)).body).not.toHaveProperty("timedSections");
    await move(3, down.body.revision);
    expect((await live()).catalog).toMatchObject({ menuTimes: [breakfast, lunch], categories: [{ times: ["b"] }, {}] });
  });
});
