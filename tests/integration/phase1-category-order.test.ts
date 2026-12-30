import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import { getPublishedCatalog } from "../../workers/phase1-foundation/src/domain/catalog";
import type { Env } from "../../workers/phase1-foundation/src/env";
// An item in several categories: the first one is where it was put first, so saving and publishing must keep the order.
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";

const migrations = resolve("infra/cloudflare/d1/migrations");
const staff = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const owner = { "content-type": "application/json", "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "owner@example.test",
  "x-owner-grant-revision": "3", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1",
  "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0", "x-owner-page-publish-module-revision": "1" };

describe("an item in several categories", () => {
  let miniflare: Miniflare;
  let env: Env;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-category-order" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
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
    ]);
  });

  afterEach(async () => miniflare?.dispose());

  it("keeps the order of an item's categories through saving and publishing, whatever order the categories stand in", async () => {
    const categories = [{ id: "breakfast", title: { en: "Breakfast" } }, { id: "bakery", title: { en: "Bakery" } }, { id: "coffee", title: { en: "Coffee" } }];
    const products = [
      { id: "croissant", productCode: "croissant", title: { en: "Croissant" }, categoryIds: ["coffee", "breakfast", "bakery"], options: [], priceMinor: 5500, visible: true, priceVisible: true },
      { id: "bun", productCode: "bun", title: { en: "Bun" }, categoryIds: ["bakery", "breakfast"], options: [], priceMinor: 5000, visible: true, priceVisible: true },
    ];
    const save = async (expectedRevision: number, order: typeof categories) => expect((await app.request("/owner/businesses/nb/pages/np/catalog",
      { method: "PUT", headers: owner, body: JSON.stringify({ expectedRevision, categories: order, products }) }, env)).status).toBe(200);
    const idsOf = (list: Array<{ id: string; categoryIds: string[] }>) => Object.fromEntries(list.map((product) => [product.id, product.categoryIds]));
    const wanted = { croissant: ["coffee", "breakfast", "bakery"], bun: ["bakery", "breakfast"] };
    await save(1, categories);
    const stored = await (await app.request("/owner/businesses/nb/pages/np/catalog", { headers: owner }, env)).json() as { revision: number; products: Array<{ id: string; categoryIds: string[] }> };
    expect(idsOf(stored.products)).toEqual(wanted);
    await save(stored.revision, [...categories].reverse());
    const again = await (await app.request("/owner/businesses/nb/pages/np/catalog", { headers: owner }, env)).json() as { revision: number; products: Array<{ id: string; categoryIds: string[] }> };
    expect(idsOf(again.products)).toEqual(wanted);
    const published = await app.request("/admin/businesses/nb/pages/np/catalog/publish", { method: "POST", headers: staff, body: JSON.stringify({ expectedRevision: again.revision }) }, env);
    expect(published.status).toBe(200);
    const live = await getPublishedCatalog(env.DB, { businessId: "nb", pageId: "np" });
    expect(idsOf(live!.products)).toEqual(wanted);
  });
});
