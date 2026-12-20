import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../../../workers/phase1-foundation/src/index";
import type { Env } from "../../../../workers/phase1-foundation/src/env";
import { CATALOG_PRODUCT_LIMIT, CATALOG_SNAPSHOT_MAX_BYTES } from "../../../../workers/phase1-foundation/src/domain/catalog-limits";
import { siteCatalogData } from "../../../../workers/phase1-foundation/src/profile-ui/site/site-data";
import { publishCatalog } from "../../../../workers/phase1-foundation/src/domain/catalog";
import { updateBusinessBrandSettings } from "../../../../workers/phase1-foundation/src/domain/staff-brand";

const migrations = resolve("infra/cloudflare/d1/migrations");
const headers = { "content-type": "application/json", "x-local-test-owner": "catalog-owner",
  "x-local-test-owner-email": "Catalog@example.test", "x-owner-grant-revision": "1",
  "x-owner-service-revision": "1", "x-owner-assignment-revision": "1", "x-owner-module-revision": "1",
  "x-owner-source-module-revision": "1" };

describe("owner catalog definitions and custom fields contract", () => {
  let miniflare: Miniflare;
  let env: Env;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase2-owner-catalog" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"],
      kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    const DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false",
      OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience", DB,
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"],
      PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
      ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"] };
    await DB.batch([
      DB.prepare("INSERT INTO businesses(id,name,plan_tier,created_at,updated_at) VALUES('b','Business','T2','now','now')"),
      DB.prepare("INSERT INTO business_pages(id,business_id,title,slug,language,created_at,updated_at) VALUES('p','b','Page','page','en','now','now')"),
      DB.prepare("INSERT INTO page_catalogs(page_id,revision,updated_at) VALUES('p',1,'now')"),
      DB.prepare("INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at) VALUES('oi','https://owner.cloudflareaccess.com','catalog-owner','Catalog@example.test','Catalog@example.test','now','now')"),
      DB.prepare("INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES('om','oi','b','owner',1,'now','now')"),
      DB.prepare("INSERT INTO owner_business_grant_state(business_id,revision,updated_at) VALUES('b',1,'now')"),
      DB.prepare("INSERT INTO owner_service_settings(business_id,enabled,grant_revision,updated_at) VALUES('b',1,1,'now')"),
      DB.prepare("INSERT INTO owner_page_assignment_state(page_id,revision,updated_at) VALUES('p',1,'now')"),
      DB.prepare("INSERT INTO owner_page_module_assignments(page_id,module_id,assigned,revision,updated_at) VALUES('p','catalog',1,1,'now')"),
    ]);
  });

  afterEach(async () => miniflare?.dispose());

  it("accepts 300 products, refuses a 301st with catalog_product_limit and keeps the saved 300", async () => {
    const path = "/owner/businesses/b/pages/p/catalog";
    const products = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `item-${index + 1}`,
      productCode: `P${index + 1}`, title: { en: `Item ${index + 1}` }, options: [], priceMinor: 100, visible: true, priceVisible: true }));
    const full = await app.request(path, { method: "PUT", headers, body: JSON.stringify({ expectedRevision: 1, products: products(CATALOG_PRODUCT_LIMIT) }) }, env);
    expect(full.status).toBe(200);
    const tooMany = await app.request(path, { method: "PUT", headers, body: JSON.stringify({ expectedRevision: 2, products: products(CATALOG_PRODUCT_LIMIT + 1) }) }, env);
    expect(tooMany.status).toBe(400);
    expect(await tooMany.json()).toEqual({ error: "catalog_product_limit" });
    expect(await (await app.request(path, { headers }, env)).json()).toMatchObject({ revision: 2, products: expect.any(Array) });
    expect(await env.DB.prepare("SELECT COUNT(*) AS count FROM catalog_products WHERE page_id='p'").first()).toMatchObject({ count: 300 });
  });

  // Griffin's real menu is about 215 items in 26 sections. The published snapshot is capped at CATALOG_SNAPSHOT_MAX_BYTES (D1 CHECK and the
  // public R2 artifact), and 300 items fill it quickly: a description and add-on groups on most items do not fit, so the sizes are printed.
  const snapshotBytes = async (shape: { description: [number, number]; withDescription: (index: number) => boolean; groups: (index: number) => number[] }) => {
    const path = "/owner/businesses/b/pages/p/catalog";
    const sections = 26;
    const text = (en: number, ar: number, index: number) => ({ en: `Fresh espresso drink ${index} `.repeat(Math.ceil(en / 20)).slice(0, en).trim(),
      ar: `مشروب قهوة طازج ${index} `.repeat(Math.ceil(ar / 14)).slice(0, ar).trim() });
    const group = (index: number, values: number) => ({ id: `g-${index}-${values}`, title: { en: "Add-ons", ar: "إضافات" }, selection: "multi", max: values,
      values: Array.from({ length: values }, (_, value) => ({ label: { en: `Extra shot ${value + 1}`, ar: `إضافة ${value + 1}` }, priceMinorDelta: 500 * (value + 1) })) });
    const categories = Array.from({ length: sections }, (_, index) => ({ id: `cat-${index + 1}`, title: text(18, 16, index) }));
    const products = Array.from({ length: CATALOG_PRODUCT_LIMIT }, (_, index) => ({ id: `item-${index + 1}`, productCode: `P${index + 1}`,
      title: text(24, 20, index), ...(shape.withDescription(index) ? { description: text(...shape.description, index) } : {}), priceMinor: 4500 + index,
      visible: true, priceVisible: true, categoryIds: [`cat-${(index % sections) + 1}`],
      options: shape.groups(index).map((values) => group(index, values)) }));
    const saved = await app.request(path, { method: "PUT", headers, body: JSON.stringify({ expectedRevision: 1, categories, products }) }, env);
    expect(saved.status).toBe(200);
    const published = await publishCatalog(env.DB, { businessId: "b", pageId: "p", expectedRevision: 2, actorId: "catalog-owner", publishedAt: "2026-12-20T00:00:00.000Z" });
    // the guest page carries its catalog as embedded JSON, so this is what its HTML grows by
    const embedded = new TextEncoder().encode(JSON.stringify(siteCatalogData(published, undefined, "/media", "en"))).byteLength;
    const row = await env.DB.prepare("SELECT length(CAST(snapshot_json AS BLOB)) AS bytes FROM catalog_publications WHERE page_id='p'").first<{ bytes: number }>();
    // a photo adds `"imageAssetId":"<uuid>",` (56 bytes) to a product
    return { bytes: row!.bytes, withPhotos: row!.bytes + CATALOG_PRODUCT_LIMIT * 56, embedded };
  };

  it("publishes a 300-item bilingual menu with short descriptions, one add-on group on a fifth of the items and a photo on every item", async () => {
    const sizes = await snapshotBytes({ description: [60, 55], withDescription: (index) => index % 5 !== 0, groups: (index) => (index % 5 === 0 ? [4] : []) });
    console.info(`300 items, short descriptions, 20% add-ons: ${sizes.bytes} bytes, ${sizes.withPhotos} with a photo on every item, limit ${CATALOG_SNAPSHOT_MAX_BYTES}; embedded in the guest page: ${sizes.embedded} bytes`);
    expect(sizes.withPhotos).toBeLessThan(CATALOG_SNAPSHOT_MAX_BYTES);
  });

  it("measures a heavy 300-item menu (long descriptions on every item, add-ons on a third)", async () => {
    const sizes = await snapshotBytes({ description: [120, 110], withDescription: () => true, groups: (index) => (index % 10 === 0 ? [5, 4] : index % 3 === 0 ? [5] : []) });
    console.info(`300 items, long descriptions, 33% add-ons: ${sizes.bytes} bytes, ${sizes.withPhotos} with a photo on every item, limit ${CATALOG_SNAPSHOT_MAX_BYTES}; embedded in the guest page: ${sizes.embedded} bytes`);
    expect(sizes.bytes).toBeLessThan(CATALOG_SNAPSHOT_MAX_BYTES);
  });

  it("accepts option-backed typed product fields, returns definitions and rejects invalid or missing required values atomically", async () => {
    const base = "/owner/businesses/b/pages/p";
    const group = await app.request(`${base}/catalog/option-groups/size-options`, { method: "PUT", headers,
      body: JSON.stringify({ name: "Size", options: [{ value: "small", label: { en: "Small", ar: "صغير" } },
        { value: "large", label: { en: "Large", ar: "كبير" } }] }) }, env);
    expect(group.status).toBe(204);
    for (const [fieldId, fieldKey, valueType] of [["size-field", "size", "select"], ["feature-field", "features", "multi_select"]]) {
      const response = await app.request(`${base}/catalog/custom-fields/${fieldId}`, { method: "PUT", headers,
        body: JSON.stringify({ fieldKey, label: { en: fieldKey, ar: fieldKey }, valueType, optionGroupId: "size-options", required: true }) }, env);
      expect(response.status).toBe(204);
    }
    const definitions = await app.request(`${base}/catalog/definitions`, { headers }, env);
    expect(definitions.status).toBe(200);
    expect(await definitions.json()).toMatchObject({
      optionGroups: [{ id: "size-options", options: [{ value: "small" }, { value: "large" }] }],
      customFields: [{ id: "feature-field", fieldKey: "features", valueType: "multi_select", optionGroupId: "size-options", required: true },
        { id: "size-field", fieldKey: "size", valueType: "select", optionGroupId: "size-options", required: true }],
    });

    const product = { id: "tea", productCode: "tea", title: { en: "Tea", ar: "شاي" }, options: [], priceMinor: 100,
      visible: true, priceVisible: true, customFields: { size: "large", features: ["small", "large"] } };
    const saved = await app.request(`${base}/catalog`, { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 1, products: [product] }) }, env);
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({ revision: 2, products: [{ customFields: product.customFields }] });

    for (const customFields of [{ size: "xlarge", features: ["small"] }, { size: "small", features: ["small", "small"] },
      { size: "small" }]) {
      const invalid = await app.request(`${base}/catalog`, { method: "PUT", headers,
        body: JSON.stringify({ expectedRevision: 2, products: [{ ...product, id: "invalid", productCode: "invalid", customFields }] }) }, env);
      expect(invalid.status).toBe(400);
      expect(await env.DB.prepare("SELECT revision FROM page_catalogs WHERE page_id='p'").first()).toMatchObject({ revision: 2 });
      expect(await env.DB.prepare("SELECT COUNT(*) AS count FROM catalog_products WHERE id='invalid'").first()).toMatchObject({ count: 0 });
    }
  });

  it("answers 409 catalog_id_taken, not 500, when an item or category id is already used by another page's menu", async () => {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO businesses(id,name,plan_tier,created_at,updated_at) VALUES('b2','Other','T2','now','now')"),
      env.DB.prepare("INSERT INTO business_pages(id,business_id,title,slug,language,created_at,updated_at) VALUES('p2','b2','Other','other','en','now','now')"),
      env.DB.prepare("INSERT INTO page_catalogs(page_id,revision,updated_at) VALUES('p2',1,'now')"),
      env.DB.prepare(`INSERT INTO catalog_products(id,page_id,product_code,title_json,options_json,price_minor,visible,price_visible,position)
        VALUES('item-1','p2','P001','{"en":"Espresso"}','[]',4500,1,1,0)`),
      env.DB.prepare(`INSERT INTO catalog_categories(id,page_id,title_json,position) VALUES('cat-1','p2','{"en":"Coffee"}',0)`),
    ]);
    const product = { id: "item-1", productCode: "P001", title: { en: "Espresso", ar: "إسبريسو" }, options: [], priceMinor: 4500,
      visible: true, priceVisible: true };
    const put = (body: unknown) => app.request("/owner/businesses/b/pages/p/catalog", { method: "PUT", headers, body: JSON.stringify(body) }, env);

    const productTaken = await put({ expectedRevision: 1, products: [product] });
    expect(productTaken.status).toBe(409);
    expect(await productTaken.json()).toMatchObject({ error: "catalog_id_taken" });
    const categoryTaken = await put({ expectedRevision: 1, categories: [{ id: "cat-1", title: { en: "Coffee", ar: "القهوة" } }],
      products: [{ ...product, id: "own-item", categoryIds: ["cat-1"] }] });
    expect(categoryTaken.status).toBe(409);
    expect(await categoryTaken.json()).toMatchObject({ error: "catalog_id_taken" });
    expect(await env.DB.prepare("SELECT revision FROM page_catalogs WHERE page_id='p'").first()).toMatchObject({ revision: 1 });

    // The page's own ids are free to save again (the save replaces its own rows).
    const own = await put({ expectedRevision: 1, products: [{ ...product, id: "own-item" }] });
    expect(own.status).toBe(200);
    expect((await put({ expectedRevision: 2, products: [{ ...product, id: "own-item" }] })).status).toBe(200);
  });

  it("lets the owner pick an active palette once on any tier, then only staff change it", async () => {
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO profile_palettes
        (id,name_en,name_ar,primary_color,secondary_color,status,revision,created_at,created_by,updated_at,updated_by)
        VALUES ('owner-choice','Choice','اختيار','#112233','#AABBCC','active',1,'now','staff','now','staff')`),
      env.DB.prepare(`INSERT INTO profile_palettes
        (id,name_en,name_ar,primary_color,secondary_color,status,revision,created_at,created_by,updated_at,updated_by)
        VALUES ('old-choice','Old','قديم','#445566','#DDEEFF','archived',1,'now','staff','now','staff')`),
      env.DB.prepare("UPDATE businesses SET plan_tier='T1' WHERE id='b'"),
    ]);
    const put = (paletteId: string, expectedRevision: number) => app.request("/owner/businesses/b/palette", { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision, paletteId }) }, env);
    const choices = await app.request("/owner/businesses/b/profile-palettes", { headers }, env);
    expect(choices.status).toBe(200);
    expect(await choices.json()).toMatchObject({ canChoose: true, brand: { ownerPaletteChosenAt: null },
      palettes: expect.arrayContaining([expect.objectContaining({ id: "owner-choice" })]) });

    const archived = await put("old-choice", 1);
    expect(archived.status).toBe(409);
    expect(await archived.json()).toMatchObject({ error: "palette_not_available" });

    const first = await put("owner-choice", 1);
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ paletteId: "owner-choice", revision: 2, ownerPaletteChosenAt: expect.any(String) });
    await expect(env.DB.prepare("SELECT operation,entity_id FROM audit_events WHERE operation='business.palette.owner_choose'").first())
      .resolves.toMatchObject({ entity_id: "b" });
    expect(await (await app.request("/owner/businesses/b/profile-palettes", { headers }, env)).json())
      .toMatchObject({ canChoose: false, brand: { paletteId: "owner-choice", ownerPaletteChosenAt: expect.any(String) } });

    const second = await put("default", 2);
    expect(second.status).toBe(409);
    expect(await second.json()).toMatchObject({ error: "palette_already_chosen" });

    const staffChange = await updateBusinessBrandSettings(env.DB, { businessId: "b", expectedRevision: 2, paletteId: "default",
      logoAssetId: null, coverAssetId: null, actorId: "staff" });
    expect(staffChange).toMatchObject({ paletteId: "default", revision: 3, ownerPaletteChosenAt: expect.any(String) });
    expect((await put("owner-choice", 3)).status).toBe(409);
  });

  it("keeps blank, copied, linked, and unlinked branch catalogs behind revision fences", async () => {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO business_pages(id,business_id,parent_page_id,page_kind,title,slug,language,created_at,updated_at) VALUES('branch','b','p','branch','Branch','branch','en','now','now')"),
      env.DB.prepare("INSERT INTO page_catalogs(page_id,revision,updated_at) VALUES('branch',1,'now')"),
      env.DB.prepare("INSERT INTO owner_page_assignment_state(page_id,revision,updated_at) VALUES('branch',1,'now')"),
      env.DB.prepare("INSERT INTO owner_page_module_assignments(page_id,module_id,assigned,revision,updated_at) VALUES('branch','catalog',1,1,'now')"),
    ]);
    const base = (page: string) => `/owner/businesses/b/pages/${page}/catalog`;
    const product = { id: "tea", productCode: "tea", title: { en: "Tea", ar: "شاي" }, options: [], priceMinor: 125,
      visible: true, priceVisible: true };
    const saved = await app.request(base("p"), { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 1, categories: [{ id: "drinks", title: { en: "Drinks", ar: "مشروبات" } }],
        products: [{ ...product, categoryIds: ["drinks"] }] }) }, env);
    expect(saved.status).toBe(200);
    expect(await (await app.request(base("branch"), { headers }, env)).json()).toMatchObject({ revision: 1, products: [], categories: [] });

    const copy = await app.request(`${base("branch")}/branch-mode`, { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 1, mode: "copy", sourcePageId: "p" }) }, env);
    expect(copy.status).toBe(200);
    const copied = await (await app.request(base("branch"), { headers }, env)).json() as { revision: number; products: Array<{ id: string; imageAssetId: string | null; categoryIds: string[] }> };
    expect(copied).toMatchObject({ revision: 2, products: [{ productCode: "tea", categoryIds: expect.any(Array), imageAssetId: null }] });
    expect(copied.products[0]?.id).not.toBe("tea");

    const link = await app.request(`${base("branch")}/branch-mode`, { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 2, mode: "link", sourcePageId: "p" }) }, env);
    expect(link.status).toBe(200);
    expect(await env.DB.prepare("SELECT revision FROM page_catalogs WHERE page_id='branch'").first()).toMatchObject({ revision: 3 });
    expect(await env.DB.prepare("SELECT source_page_id AS sourcePageId FROM branch_catalog_links WHERE page_id='branch'").first()).toMatchObject({ sourcePageId: "p" });
    const sourceUpdate = await app.request(base("p"), { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 2, products: [{ ...product, title: { en: "Tea updated", ar: "شاي" } }] }) }, env);
    expect(sourceUpdate.status).toBe(200);
    expect(await (await app.request(base("branch"), { headers }, env)).json()).toMatchObject({ products: [{ title: { en: "Tea updated" } }] });

    const unlink = await app.request(`${base("branch")}/branch-mode`, { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 3, mode: "unlink" }) }, env);
    expect(unlink.status).toBe(200);
    expect(await env.DB.prepare("SELECT revision FROM page_catalogs WHERE page_id='branch'").first()).toMatchObject({ revision: 4 });
    expect(await env.DB.prepare("SELECT COUNT(*) AS count FROM branch_catalog_links WHERE page_id='branch'").first()).toMatchObject({ count: 0 });
    expect(await (await app.request(base("branch"), { headers }, env)).json()).toMatchObject({ revision: 4,
      products: [{ title: { en: "Tea updated" }, imageAssetId: null }] });
    const stale = await app.request(`${base("branch")}/branch-mode`, { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 3, mode: "blank" }) }, env);
    expect(stale.status).toBe(409);
  });
});
