// The menu limits of NexTap plans, part 1 (owner, 2026-12-30): tier 2 holds 60 items, 3 choices on one item (a whole group
// is one) and 20 answers in one choice; tier 3 the technical limits; tier 1 has no menu. Over a limit is refused only when
// the save grows it, and every way of writing a menu refuses alike.
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { configureBranchCatalog } from "../../workers/phase1-foundation/src/domain/branch-catalogs";
import { getCatalog, saveCatalog, type CatalogProductInput } from "../../workers/phase1-foundation/src/domain/catalog";
import { addCatalogItem, editCatalogItem } from "../../workers/phase1-foundation/src/domain/catalog-item-edit";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";

const migrations = resolve("infra/cloudflare/d1/migrations");
const staff = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const scope = { businessId: "nb", pageId: "np" };

let miniflare: Miniflare;
let env: Env;

beforeEach(async () => {
  miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
    d1Databases: { DB: "plans-part1-menu" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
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
    ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"] };
  await app.request("/admin/businesses", { method: "POST", headers: staff, body: JSON.stringify({ businessId: "nb", name: "Menu Cafe", imagePlanTier: "T2" }) }, env);
  await app.request("/admin/businesses/nb/pages", { method: "POST", headers: staff, body: JSON.stringify({ pageId: "np", title: "Main", slug: "main", language: "en",
    templateId: "profile-default", initialProfile: northsideDemoProfile }) }, env);
});
afterEach(async () => miniflare?.dispose());

const tier = (value: "T1" | "T2" | "T3") => env.DB.prepare("UPDATE businesses SET plan_tier=? WHERE id='nb'").bind(value).run();

const group = (id: string, answers = 2) => ({ id, title: { en: id }, values: Array.from({ length: answers }, (_, i) => `Answer ${i + 1}`) });
const item = (id: string, options: unknown[] = []): CatalogProductInput => ({ id, productCode: id, title: { en: id }, options, priceMinor: 100, visible: true, priceVisible: true });
const items = (count: number) => Array.from({ length: count }, (_, i) => item(`item-${i + 1}`));
const groups = (count: number) => Array.from({ length: count }, (_, i) => group(`g${i + 1}`));

const revision = async (pageId = "np") => (await env.DB.prepare("SELECT revision FROM page_catalogs WHERE page_id=?").bind(pageId).first<{ revision: number }>())!.revision;
const save = async (products: CatalogProductInput[]) =>
  saveCatalog(env.DB, { ...scope, expectedRevision: await revision(), products, updatedAt: "now" }, "en");
const refusal = (code: string, limit: number) => ({ code, status: 409, details: { limit, requiredTier: 3 } });

describe("menu limits by plan", () => {
  it("holds 60 items on tier 2 and refuses 61", async () => {
    await expect(save(items(61))).rejects.toMatchObject(refusal("plan_item_limit", 60));
    expect((await save(items(60))).products).toHaveLength(60);
  });

  it("holds 3 choices on one item and 20 answers in one choice on tier 2", async () => {
    await expect(save([item("a", groups(4))])).rejects.toMatchObject(refusal("plan_choice_limit", 3));
    await expect(save([item("a", [group("g1", 21)])])).rejects.toMatchObject(refusal("plan_answer_limit", 20));
    const saved = await save([item("a", [group("g1", 20), group("g2"), group("g3")])]);
    expect(saved.products[0]?.options).toHaveLength(3);
  });

  it("holds 300 items on tier 3 with no choice limit of its own, and nothing on tier 1", async () => {
    await tier("T3");
    expect((await save(items(300))).products).toHaveLength(300);
    await expect(save(items(301))).rejects.toMatchObject({ code: "catalog_product_limit" });
    await save([item("a", [group("g1", 25), ...groups(5).slice(1)])]);
    await tier("T1");
    await expect(save([item("a")])).rejects.toMatchObject({ code: "catalog_not_entitled", status: 403 });
  });

  it("lets a café moved to tier 2 change and remove what it holds, but not add to it", async () => {
    await tier("T3");
    const big = item("big", [group("g1", 25), group("g2"), group("g3"), group("g4"), group("g5")]);
    await save([big, ...items(79)]);
    await tier("T2");
    await save([{ ...big, priceMinor: 200 }, ...items(79)]);
    await save([big, ...items(78)]);
    await expect(save([big, ...items(78), item("new")])).rejects.toMatchObject(refusal("plan_item_limit", 60));
    await expect(save([{ ...big, options: [...big.options, group("g6")] }, ...items(78)])).rejects.toMatchObject(refusal("plan_choice_limit", 3));
    await expect(save([{ ...big, options: [group("g1", 26), ...big.options.slice(1)] }, ...items(78)])).rejects.toMatchObject(refusal("plan_answer_limit", 20));
    // fewer of each still saves, though still over the limit
    await save([{ ...big, options: [group("g1", 22), ...big.options.slice(1, 4)] }, ...items(78)]);
  });

  it("reads the stored menu only when something is over a limit", async () => {
    const reads: string[] = [];
    const db = new Proxy(env.DB, { get: (target, key) => key === "prepare"
      ? (sql: string) => { reads.push(sql); return target.prepare(sql); }
      : typeof Reflect.get(target, key) === "function" ? (Reflect.get(target, key) as (...args: unknown[]) => unknown).bind(target) : Reflect.get(target, key) });
    await saveCatalog(db, { ...scope, expectedRevision: await revision(), products: items(3), updatedAt: "now" }, "en");
    expect(reads.filter((sql) => sql.startsWith("SELECT id,options_json"))).toHaveLength(0);
  });

  it("refuses the item add, the bot, the staff save and a branch copy alike", async () => {
    await save(items(60));
    const add = { ...scope, item: { title: { en: "One more" }, priceMinor: 100 }, actorId: "test-admin", now: new Date() };
    await expect(addCatalogItem(env.DB, { ...add, source: "bot" })).rejects.toMatchObject(refusal("plan_item_limit", 60));
    // an edit of a full menu adds nothing
    await editCatalogItem(env.DB, { ...scope, productId: "item-1", changes: [{ field: "price", priceMinor: 300 }], actorId: "test-admin", source: "bot", now: new Date() });

    const response = await app.request("/admin/businesses/nb/pages/np/catalog", { method: "PUT", headers: staff,
      body: JSON.stringify({ expectedRevision: await revision(), products: items(61) }) }, env);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: "plan_item_limit", limit: 60, requiredTier: 3 });

    await env.DB.batch([
      env.DB.prepare(`INSERT INTO business_pages (id,business_id,page_kind,parent_page_id,title,slug,created_at,updated_at)
        VALUES ('bp','nb','branch','np','Branch','branch','now','now')`),
      env.DB.prepare("INSERT OR IGNORE INTO page_catalogs(page_id,revision,updated_at) VALUES ('bp',1,'now')"),
    ]);
    // the source holds 80 items from a larger plan; the branch shows none of them yet
    await tier("T3");
    await save(items(80));
    await tier("T2");
    const branch = { businessId: "nb", pageId: "bp", actorId: "test-admin", updatedAt: "now" };
    await expect(configureBranchCatalog(env.DB, { ...branch, expectedRevision: await revision("bp"), mode: "copy", sourcePageId: "np" }))
      .rejects.toMatchObject(refusal("plan_item_limit", 60));
    // linked, the branch already shows that menu, so keeping its own copy of it stays allowed
    await configureBranchCatalog(env.DB, { ...branch, expectedRevision: await revision("bp"), mode: "link", sourcePageId: "np" });
    await configureBranchCatalog(env.DB, { ...branch, expectedRevision: await revision("bp"), mode: "unlink" });
    expect((await getCatalog(env.DB, { businessId: "nb", pageId: "bp" }))?.products).toHaveLength(80);
  });
});
