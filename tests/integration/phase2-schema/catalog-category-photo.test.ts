// Covers a menu category's own chip photo (owner decision 2026-12-16, migration 0048): saved as an uploaded photo or as a
// product photo of the same page, counted toward the page image limit once when a product uses the same photo, and carried
// into the published catalog with its public file. Excludes the owner UI (tests/ui/owner/category-photo.test.tsx) and the
// guest chip choice (tests/unit/category-chip-photo.test.ts).
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { addPageMediaReference, countDistinctPageImages } from "../../../workers/phase1-foundation/src/domain/media";
import { prepareCatalogPublication, saveCatalog } from "../../../workers/phase1-foundation/src/domain/catalog";
import { loadPublicationMedia, transformCatalogMedia } from "../../../workers/phase1-foundation/src/domain/publication-media";
import { siteCatalogData } from "../../../workers/phase1-foundation/src/profile-ui/site/site-data";

const migrationDirectory = resolve("infra/cloudflare/d1/migrations");

describe("a category's own photo", () => {
  let miniflare: Miniflare;
  let db: D1Database;
  const scope = { actorId: "owner-1", businessId: "cat-biz", pageId: "cat-page" };
  const env = () => ({ DB: db, PRIVATE_MEDIA: {} }) as unknown as Parameters<typeof addPageMediaReference>[0];
  const product = (id: string, imageAssetId: string | null, categoryIds = ["drinks"]) => ({ id, productCode: id, title: { en: id }, options: [],
    priceMinor: 100, visible: true, priceVisible: true, imageAssetId, categoryIds });
  const category = (id: string, imageAssetId?: string) => ({ id, title: { en: id }, ...(imageAssetId ? { imageAssetId } : {}) });
  const save = (expectedRevision: number, categories: ReturnType<typeof category>[], products: ReturnType<typeof product>[]) =>
    saveCatalog(db, { businessId: "cat-biz", pageId: "cat-page", expectedRevision, categories, products, updatedAt: "now" }, "en");

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({
      script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "catalog-category-photo" }, cache: false,
    }));
    db = await miniflare.getD1Database("DB");
    for (const name of (await readdir(migrationDirectory)).filter((file) => file.endsWith(".sql")).sort()) {
      const migration = (await readFile(resolve(migrationDirectory, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of migration.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await db.prepare(statement).run();
      }
    }
    await db.prepare(`INSERT INTO businesses (id,name,status,plan_tier,created_at,updated_at)
      VALUES ('cat-biz','Cafe','active','T2','now','now')`).run();
    await db.prepare(`INSERT INTO business_pages (id,business_id,page_kind,title,slug,created_at,updated_at)
      VALUES ('cat-page','cat-biz','main','Main','cat-page','now','now')`).run();
    await db.prepare("INSERT INTO page_catalogs(page_id,revision,updated_at) VALUES('cat-page',1,'now')").run();
    const insert = db.prepare(`INSERT INTO media_assets
      (id,business_id,page_id,privacy,media_role,object_key,content_type,byte_length,sha256,created_at)
      VALUES (?,'cat-biz','cat-page','private','original',?,?,1,?,'now')`);
    await db.batch(Array.from({ length: 123 }, (_, i) => insert.bind(`photo-${i}`, `private/cat-biz/cat-page/photo-${i}`, i === 67 ? "image/webp" : "image/avif", "a".repeat(64))));
  });

  afterEach(async () => { await miniflare?.dispose(); });

  it("saves an uploaded photo and a product photo on categories, and reads them back", async () => {
    const saved = await save(1, [category("drinks", "photo-67"), category("food", "photo-0")],
      [product("tea", "photo-0"), product("toast", null, ["food"])]);
    expect(saved.categories.map(({ id, imageAssetId }) => ({ id, imageAssetId }))).toEqual([
      { id: "drinks", imageAssetId: "photo-67" }, { id: "food", imageAssetId: "photo-0" }]);
    // the product photo the food category reuses counts once
    expect(await countDistinctPageImages(db, "cat-page")).toBe(2);
    // a category saved without a photo has none (the next save replaces the whole menu)
    const cleared = await save(2, [category("drinks"), category("food", "photo-0")], [product("tea", "photo-0"), product("toast", null, ["food"])]);
    expect(cleared.categories[0]).toEqual({ id: "drinks", title: { en: "drinks" }, position: 0 });
    expect(await countDistinctPageImages(db, "cat-page")).toBe(1);
  });

  it("refuses a photo of another page or an empty id", async () => {
    await db.prepare(`INSERT INTO business_pages (id,business_id,page_kind,parent_page_id,title,slug,created_at,updated_at)
      VALUES ('other-page','cat-biz','branch','cat-page','Other','other-page','now','now')`).run();
    await db.prepare(`INSERT INTO media_assets (id,business_id,page_id,privacy,media_role,object_key,content_type,byte_length,sha256,created_at)
      VALUES ('elsewhere','cat-biz','other-page','private','original','private/cat-biz/other-page/elsewhere','image/avif',1,?,'now')`).bind("b".repeat(64)).run();
    await expect(save(1, [category("drinks", "elsewhere")], [product("tea", null)])).rejects.toMatchObject({ code: "invalid_catalog_media" });
    await expect(save(1, [{ id: "drinks", title: { en: "drinks" }, imageAssetId: " " }], [product("tea", null)])).rejects.toMatchObject({ code: "invalid_catalog_media" });
  });

  it("counts a category's own photo toward the image limit, and a reused product photo once", async () => {
    // 118 other photos (1 to 63 and 68 to 122); tier 2 allows 120
    const others = [...Array.from({ length: 63 }, (_, i) => i + 1), ...Array.from({ length: 55 }, (_, i) => i + 68)];
    for (const i of others) await addPageMediaReference(env(), scope, `photo-${i}`, `section:extra:${i}`);
    await save(1, [category("drinks")], [product("tea", "photo-0")]);
    expect(await countDistinctPageImages(db, "cat-page")).toBe(119);
    // the product's photo on its category too: still 119
    await save(2, [category("drinks", "photo-0")], [product("tea", "photo-0")]);
    expect(await countDistinctPageImages(db, "cat-page")).toBe(119);
    // an uploaded photo on a second category: 120, the limit
    await save(3, [category("drinks", "photo-0"), category("food", "photo-64")], [product("tea", "photo-0")]);
    expect(await countDistinctPageImages(db, "cat-page")).toBe(120);
    // a third, new photo is refused, and the saved menu stays
    await expect(save(4, [category("drinks", "photo-65"), category("food", "photo-64")], [product("tea", "photo-0")]))
      .rejects.toMatchObject({ code: "image_count_limit_exceeded", status: 409 });
    expect(await countDistinctPageImages(db, "cat-page")).toBe(120);
  });

  it("is published with its public file and type, and the guest page gets its address", async () => {
    await save(1, [category("drinks", "photo-67")], [product("tea", "photo-0")]);
    const candidate = await prepareCatalogPublication(db, { businessId: "cat-biz", pageId: "cat-page", expectedRevision: 2, actorId: "owner-1", publishedAt: "now" });
    expect(candidate.categories[0]?.imageAssetId).toBe("photo-67");
    const media = await loadPublicationMedia(db, "cat-page", "cat-biz", []);
    expect(media.map((asset) => asset.id).sort()).toEqual(["photo-0", "photo-67"]);
    const published = transformCatalogMedia(candidate, new Map(media.map((asset) => [asset.id, asset])));
    const publicId = `media_photo-67_${"a".repeat(64)}`;
    expect(published.categories[0]).toMatchObject({ id: "drinks", imageAssetId: publicId, imageContentType: "image/webp" });
    const site = siteCatalogData(published, undefined);
    expect(site.catalog.categories[0]).toEqual({ id: "drinks", title: { en: "drinks" }, position: 0, imageAssetId: publicId });
    expect(site.media[publicId]).toBe(`/media/${publicId}.webp`);
    const productPublicId = `media_photo-0_${"a".repeat(64)}`;
    expect(site.catalog.products[0]).toMatchObject({ imageAssetId: productPublicId });
    // a category photo that is not published is left off rather than failing the page
    expect(transformCatalogMedia(candidate, new Map(media.filter((asset) => asset.id === "photo-0").map((asset) => [asset.id, asset]))).categories[0]).not.toHaveProperty("imageAssetId");
  });
});
