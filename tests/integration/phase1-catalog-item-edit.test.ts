import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
// Covers changing or adding one menu item without sending the whole menu (domain/catalog-item-edit.ts): owner routes and
// the bot's direct call, the revision fence, size prices, the audit row with before and after, and whether the draft was clean.
import { editCatalogItem } from "../../workers/phase1-foundation/src/domain/catalog-item-edit";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";

const migrations = resolve("infra/cloudflare/d1/migrations");
const staff = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const base = "/owner/businesses/nb/pages/np";
const owner = { "content-type": "application/json", "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "owner@example.test",
  "x-owner-grant-revision": "3", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1",
  "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0", "x-owner-page-publish-module-revision": "1" };

describe("one menu item edit", () => {
  let miniflare: Miniflare;
  let env: Env;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-catalog-item-edit" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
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
    expect((await app.request("/admin/businesses/nb/pages/np/catalog", { method: "PUT", headers: staff,
      body: JSON.stringify({ expectedRevision: 1, categories: [{ id: "hot", title: { en: "Hot drinks" } }],
        products: [{ id: "latte", productCode: "latte", title: { en: "Latte", ar: "لاتيه" }, categoryIds: ["hot"],
          options: [{ id: "size", title: { en: "Size" }, values: ["Small", { label: "Large", priceMinorDelta: 1000 }] }],
          priceMinor: 7500, visible: true, priceVisible: true },
        { id: "mocha", productCode: "mocha", title: { en: "Mocha" }, options: [], priceMinor: 8000, visible: true, priceVisible: true }] }) }, env)).status).toBe(200);
    expect((await app.request("/admin/businesses/nb/pages/np/catalog/publish", { method: "POST", headers: staff,
      body: JSON.stringify({ expectedRevision: 2 }) }, env)).status).toBe(200);
  });

  afterEach(async () => miniflare?.dispose());

  const patch = (body: Record<string, unknown>, productId = "latte") => app.request(`${base}/catalog/products/${productId}`,
    { method: "PATCH", headers: owner, body: JSON.stringify(body) }, env);

  it("changes one item's price, a size price, visibility and name, keeping the rest of the menu", async () => {
    const response = await patch({ expectedRevision: 2, changes: [{ field: "price", priceMinor: 8500 },
      { field: "option_price", groupIndex: 0, valueIndex: 0, priceMinor: 8500 }, { field: "option_price", groupIndex: 0, valueIndex: 1, priceMinor: 9500 },
      { field: "title", title: { ar: "لاتيه كبير" } }] });
    expect(response.status).toBe(200);
    const result = await response.json() as { revision: number; publishedRevision: number; product: { priceMinor: number; title: Record<string, string>; options: Array<{ values: unknown[] }>; categoryIds: string[] } };
    expect(result).toMatchObject({ revision: 3, publishedRevision: 2 });
    expect(result.product.priceMinor).toBe(8500);
    expect(result.product.title).toEqual({ en: "Latte", ar: "لاتيه كبير" });
    expect(result.product.options[0]?.values).toEqual([{ label: "Small", priceMinorDelta: 0 }, { label: "Large", priceMinorDelta: 1000 }]);
    expect(result.product.categoryIds).toEqual(["hot"]);

    const catalog = await (await app.request(`${base}/catalog`, { headers: owner }, env)).json() as { categories: unknown[]; products: Array<{ id: string; priceMinor: number }> };
    expect(catalog.categories).toHaveLength(1);
    expect(catalog.products.map((product) => [product.id, product.priceMinor])).toEqual([["latte", 8500], ["mocha", 8000]]);

    expect((await patch({ expectedRevision: 2, changes: [{ field: "visible", visible: false }] })).status).toBe(409); // stale copy
    expect((await patch({ expectedRevision: 3, changes: [{ field: "option_price", groupIndex: 0, valueIndex: 0, priceMinor: 100 }] })).status).toBe(400);
    expect((await patch({ expectedRevision: 3, changes: [{ field: "price", priceMinor: 1 }] }, "nothing")).status).toBe(404);
    const audit = await env.DB.prepare("SELECT actor_id, metadata_json FROM audit_events WHERE operation='catalog.product.update'").first<{ actor_id: string; metadata_json: string }>();
    expect(audit?.actor_id).toBe("oi");
    expect(JSON.parse(audit?.metadata_json ?? "{}")).toMatchObject({ source: "owner_app", revision: 3, before: { priceMinor: 7500 }, after: { priceMinor: 8500 } });
  });

  it("adds an item, and tells the bot whether the draft had other unpublished edits", async () => {
    const added = await app.request(`${base}/catalog/products`, { method: "POST", headers: owner,
      body: JSON.stringify({ expectedRevision: 2, title: { en: "Zaatar croissant", ar: "كرواسون زعتر" }, priceMinor: 4500, categoryId: "hot" }) }, env);
    expect(added.status).toBe(201);
    expect((await added.json() as { product: { title: Record<string, string>; categoryIds: string[] } }).product).toMatchObject({ categoryIds: ["hot"] });

    // The owner app's add above is unpublished, so the bot's next change is not the only unpublished one.
    const bot = await editCatalogItem(env.DB, { businessId: "nb", pageId: "np", productId: "mocha", changes: [{ field: "visible", visible: false }],
      actorId: "oi", source: "bot", now: new Date() });
    expect(bot.draftWasClean).toBe(false);
    expect(bot.before?.visible).toBe(true);
    expect(bot.after.visible).toBe(false);
    expect((await app.request("/admin/businesses/nb/pages/np/catalog/publish", { method: "POST", headers: staff,
      body: JSON.stringify({ expectedRevision: bot.catalog.revision }) }, env)).status).toBe(200);
    const clean = await editCatalogItem(env.DB, { businessId: "nb", pageId: "np", productId: "mocha", changes: [{ field: "visible", visible: true }],
      actorId: "oi", source: "bot", now: new Date() });
    expect(clean.draftWasClean).toBe(true);
    const sources = await env.DB.prepare("SELECT json_extract(metadata_json,'$.source') AS source FROM audit_events WHERE entity_type='catalog_product' ORDER BY created_at, rowid").all<{ source: string }>();
    expect(sources.results.map((row) => row.source)).toEqual(["owner_app", "bot", "bot"]);
  });
});
