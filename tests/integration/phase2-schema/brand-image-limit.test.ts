// Covers which photos meet the tier image limit (Dec 15 checks): the limit counts the distinct photos a page uses
// (page_media_references), gallery and location (branch) photos and offer photos included; offer stickers and the logo and
// cover (business_brand_settings, and the page's own logo and cover; owner 2026-12-15) add nothing; Plan & usage shows the fullest page's count. Excludes the upload itself
// (R2), which only reaches this through addPageMediaReference.
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { updateBusinessBrandSettings, getBusinessBrandSettings } from "../../../workers/phase1-foundation/src/domain/staff-brand";
import { addPageMediaReference, countDistinctPageImages } from "../../../workers/phase1-foundation/src/domain/media";
import { getBusinessPlanUsage } from "../../../workers/phase1-foundation/src/domain/entitlements";
import { createSection, updateSection } from "../../../workers/phase1-foundation/src/domain/drafts";
import { cancelSchedule, saveScheduleDraft } from "../../../workers/phase1-foundation/src/domain/schedules";
import { saveCatalog } from "../../../workers/phase1-foundation/src/domain/catalog";

const migrationDirectory = resolve("infra/cloudflare/d1/migrations");

describe("photos against the tier image limit", () => {
  let miniflare: Miniflare;
  let db: D1Database;
  const scope = { actorId: "owner-1", businessId: "limit-biz", pageId: "limit-page" };
  const env = () => ({ DB: db, PRIVATE_MEDIA: {} }) as unknown as Parameters<typeof addPageMediaReference>[0];

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({
      script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "brand-image-limit" }, cache: false,
    }));
    db = await miniflare.getD1Database("DB");
    for (const name of (await readdir(migrationDirectory)).filter((file) => file.endsWith(".sql")).sort()) {
      const migration = (await readFile(resolve(migrationDirectory, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of migration.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await db.prepare(statement).run();
      }
    }
    await db.prepare(`INSERT INTO businesses (id,name,status,plan_tier,created_at,updated_at)
      VALUES ('limit-biz','Limit','active','T1','now','now')`).run();
    await db.prepare(`INSERT INTO business_pages (id,business_id,page_kind,title,slug,created_at,updated_at)
      VALUES ('limit-page','limit-biz','main','Main','limit-page','now','now')`).run();
    const insert = db.prepare(`INSERT INTO media_assets
      (id,business_id,page_id,privacy,media_role,object_key,content_type,byte_length,sha256,created_at)
      VALUES (?,'limit-biz','limit-page','private','original',?,'image/avif',1,?,'now')`);
    await db.batch(Array.from({ length: 38 }, (_, i) => insert.bind(`photo-${i}`, `private/limit-biz/limit-page/photo-${i}`, "a".repeat(64))));
  });

  afterEach(async () => { await miniflare?.dispose(); });

  it("lets a tier 1 page use 35 photos, and a logo and cover add none to the count", async () => {
    for (let i = 0; i < 35; i += 1) await addPageMediaReference(env(), scope, `photo-${i}`, `section:profile:${i}`);
    expect(await countDistinctPageImages(db, "limit-page")).toBe(35);
    await expect(addPageMediaReference(env(), scope, "photo-35", "section:profile:35")).rejects.toMatchObject({ code: "image_count_limit_exceeded" });

    // A logo and cover that the page itself does not use: allowed, and neither the page nor the plan total grows.
    const brand = await getBusinessBrandSettings(db, "limit-biz");
    await updateBusinessBrandSettings(db, { businessId: "limit-biz", expectedRevision: brand.revision, paletteId: brand.paletteId,
      logoAssetId: "photo-36", coverAssetId: "photo-37", actorId: "staff-1" });
    expect(await countDistinctPageImages(db, "limit-page")).toBe(35);
    expect(await getBusinessPlanUsage(db, "limit-biz")).toMatchObject({ imageUsage: 35, imageLimit: 35 });

    // Using the logo photo on the page too is a 36th photo, so the limit refuses it like any other.
    await expect(addPageMediaReference(env(), scope, "photo-36", "section:profile:logo")).rejects.toMatchObject({ code: "image_count_limit_exceeded" });
    // A photo the page already uses can also be the logo, and still counts once.
    await updateBusinessBrandSettings(db, { businessId: "limit-biz", expectedRevision: brand.revision + 1, paletteId: brand.paletteId,
      logoAssetId: "photo-0", coverAssetId: null, actorId: "staff-1" });
    expect(await countDistinctPageImages(db, "limit-page")).toBe(35);
  });

  it("counts gallery and location photos saved in the page sections", async () => {
    await createSection(db, { pageId: "limit-page", businessId: "limit-biz", sectionKind: "profile-view", position: 0, expectedRevision: 1,
      actorId: "owner-1", content: {
        gallery: [{ src: "", alt: "Room", mediaAssetId: "photo-0", extras: [{ src: "", alt: "Bar", mediaAssetId: "photo-1" }] }],
        branches: [{ id: "main", name: "Main", address: "Street", image: { src: "", alt: "Front", mediaAssetId: "photo-2" } }],
      } });
    expect(await countDistinctPageImages(db, "limit-page")).toBe(3);
    expect(await getBusinessPlanUsage(db, "limit-biz")).toMatchObject({ imageUsage: 3 });
  });

  it("leaves the page's own logo and cover out of the count, but still counts a gallery photo that is also the logo", async () => {
    for (let i = 0; i < 35; i += 1) await addPageMediaReference(env(), scope, `photo-${i}`, `section:extra:${i}`);
    // Full at 35; the logo and cover photos are new to the page and still save, and the count stays 35.
    await createSection(db, { pageId: "limit-page", businessId: "limit-biz", sectionKind: "profile-view", position: 0, expectedRevision: 1,
      actorId: "owner-1", content: {
        logo: { src: "", alt: "Logo", mediaAssetId: "photo-35" }, cover: { src: "", alt: "Cover", mediaAssetId: "photo-36" },
      } });
    expect(await countDistinctPageImages(db, "limit-page")).toBe(35);
    expect(await getBusinessPlanUsage(db, "limit-biz")).toMatchObject({ imageUsage: 35 });
    // The references stay, so a logo in use is still protected from deletion.
    const logoRef = await db.prepare("SELECT 1 AS found FROM page_media_references WHERE media_asset_id = 'photo-35'").first();
    expect(logoRef).toMatchObject({ found: 1 });
    // The same logo photo used in a gallery counts like any other photo, so a full page refuses it.
    await expect(addPageMediaReference(env(), scope, "photo-35", "section:extra:logo-again")).rejects.toMatchObject({ code: "image_count_limit_exceeded" });
  });

  it("counts an offer's photo but not its sticker, refuses a photo over the limit and frees it when the offer is cancelled", async () => {
    await db.batch([
      db.prepare("INSERT INTO page_catalogs(page_id,revision,updated_at) VALUES('limit-page',1,'now')"),
      db.prepare(`INSERT INTO catalog_products(id,page_id,product_code,title_json,options_json,price_minor,visible,price_visible,position)
        VALUES ('tea','limit-page','tea',?,'[]',100,1,1,0)`).bind(JSON.stringify({ en: "Tea", ar: "شاي" })),
    ]);
    // Offers start at tier 2 (120 photos): 34 gallery photos and 85 more make 119.
    await db.prepare("UPDATE businesses SET plan_tier='T2' WHERE id='limit-biz'").run();
    const insert = db.prepare(`INSERT INTO media_assets
      (id,business_id,page_id,privacy,media_role,object_key,content_type,byte_length,sha256,created_at)
      VALUES (?,'limit-biz','limit-page','private','original',?,'image/avif',1,?,'now')`);
    await db.batch(Array.from({ length: 85 }, (_, i) => insert.bind(`more-${i}`, `private/limit-biz/limit-page/more-${i}`, "d".repeat(64))));
    for (let i = 0; i < 34; i += 1) await addPageMediaReference(env(), scope, `photo-${i}`, `section:profile:${i}`);
    for (let i = 0; i < 85; i += 1) await addPageMediaReference(env(), scope, `more-${i}`, `section:extra:more-${i}`);
    const offer = (id: string, draft: Record<string, unknown>, expectedRevision = 0, expectedGeneration = 0) => saveScheduleDraft(db, {
      businessId: "limit-biz", pageId: "limit-page", actorId: "owner-1", id, kind: "offer", expectedRevision, expectedGeneration,
      timezone: "Africa/Cairo", allDay: false, startsAtUtc: "2030-01-01T08:00:00.000Z", endsAtUtc: "2030-01-02T08:00:00.000Z",
      draft: { productIds: ["tea"], discount: { type: "percent", value: 10 }, ...draft }, updatedAt: new Date().toISOString(),
      idempotencyKey: `${id}-${expectedRevision}-${JSON.stringify(draft)}` });
    // The photo is the 120th page photo; the sticker (owner 2026-12-15: stickers don't count) adds nothing.
    const saved = await offer("breakfast", { imageAssetId: "photo-34", stickerAssetId: "photo-35" });
    expect(await countDistinctPageImages(db, "limit-page")).toBe(120);
    // Saving again with the same photo is not counted twice, and a different sticker still adds nothing at the limit.
    const again = await offer("breakfast", { imageAssetId: "photo-34", stickerAssetId: "photo-36", description: "Same photo" }, saved.revision, saved.generation);
    expect(await countDistinctPageImages(db, "limit-page")).toBe(120);
    await expect(offer("lunch", { imageAssetId: "photo-36" })).rejects.toMatchObject({ code: "image_count_limit_exceeded" });
    await expect(offer("dinner", { imageAssetId: "someone-else" })).rejects.toMatchObject({ code: "media_reference_invalid" });

    await cancelSchedule(db, { businessId: "limit-biz", pageId: "limit-page", actorId: "owner-1", id: "breakfast",
      expectedRevision: again.revision, expectedGeneration: again.generation, cancelledAt: new Date().toISOString(), idempotencyKey: "cancel-breakfast" });
    expect(await countDistinctPageImages(db, "limit-page")).toBe(119);
  });

  it("lets a page over its limit after a move to a lower tier save its text and swap photos, but never add one (job 7 item 3)", async () => {
    await db.prepare("UPDATE businesses SET plan_tier='T2' WHERE id='limit-biz'").run();
    const gallery = (ids: number[], title = "Cafe") => ({ title, gallery: ids.map((i) => ({ src: "", alt: `Photo ${i}`, mediaAssetId: `photo-${i}` })) });
    // 30 photos elsewhere on the page and 7 in the gallery
    for (let i = 0; i < 30; i += 1) await addPageMediaReference(env(), scope, `photo-${i}`, `section:extra:${i}`);
    const first = Array.from({ length: 7 }, (_, i) => 30 + i);
    const base = { pageId: "limit-page", businessId: "limit-biz", sectionKind: "profile-view", actorId: "owner-1" };
    let revision = await createSection(db, { ...base, position: 0, expectedRevision: 1, content: gallery(first) });
    expect(await countDistinctPageImages(db, "limit-page")).toBe(37);
    // the staff moved the page to tier 1 (35 photos): 37 stay
    await db.prepare("UPDATE businesses SET plan_tier='T1' WHERE id='limit-biz'").run();
    // a text change saves; so does a photo swapped for another (still 37), and one taken out (36)
    revision = await updateSection(db, { ...base, expectedRevision: revision, content: gallery(first, "New name") });
    revision = await updateSection(db, { ...base, expectedRevision: revision, content: gallery([...first.slice(0, 6), 37]) });
    expect(await countDistinctPageImages(db, "limit-page")).toBe(37);
    revision = await updateSection(db, { ...base, expectedRevision: revision, content: gallery(first.slice(0, 6)) });
    expect(await countDistinctPageImages(db, "limit-page")).toBe(36);
    // a photo added back over the limit is refused, and nothing changed
    await expect(updateSection(db, { ...base, expectedRevision: revision, content: gallery(first) })).rejects.toMatchObject({ code: "image_count_limit_exceeded" });
    expect(await countDistinctPageImages(db, "limit-page")).toBe(36);
  });

  it("saves About or hours on a page at its limit when a photo only that section holds is kept (job 8: was a 500)", async () => {
    // 36 other photos, so the page is over the tier 1 limit of 35 with the gallery-only photo-36 on top (37 in all)
    await db.prepare("UPDATE businesses SET plan_tier='T2' WHERE id='limit-biz'").run();
    await db.prepare("INSERT INTO page_catalogs(page_id,revision,updated_at) VALUES('limit-page',1,'now')").run();
    for (let i = 0; i < 36; i += 1) await addPageMediaReference(env(), scope, `photo-${i}`, `section:extra:${i}`);
    const gallery = (ids: number[], title = "Cafe") => ({ title, gallery: ids.map((i) => ({ src: "", alt: `Photo ${i}`, mediaAssetId: `photo-${i}` })) });
    const base = { pageId: "limit-page", businessId: "limit-biz", sectionKind: "profile-view", actorId: "owner-1" };
    let revision = await createSection(db, { ...base, position: 0, expectedRevision: 1, content: gallery([36]) });
    await db.prepare("UPDATE businesses SET plan_tier='T1' WHERE id='limit-biz'").run();
    expect(await countDistinctPageImages(db, "limit-page")).toBe(37);
    // text changes with the gallery-only photo kept: both save
    revision = await updateSection(db, { ...base, expectedRevision: revision, content: gallery([36], "New name") });
    revision = await updateSection(db, { ...base, expectedRevision: revision, content: gallery([36], "Newer name") });
    expect(await countDistinctPageImages(db, "limit-page")).toBe(37);
    // a photo swapped for one the page does not use yet: still 37, so it saves
    revision = await updateSection(db, { ...base, expectedRevision: revision, content: gallery([37]) });
    expect(await countDistinctPageImages(db, "limit-page")).toBe(37);
    // a second new photo grows the page, so it is refused with 409 and nothing changed
    await expect(updateSection(db, { ...base, expectedRevision: revision, content: gallery([37, 36]) })).rejects.toMatchObject({ code: "image_count_limit_exceeded", status: 409 });
    expect(await countDistinctPageImages(db, "limit-page")).toBe(37);
  });

  it("saves a menu on a page at its limit when only a catalog photo is kept, and refuses a menu that grows it (job 8: was a 500)", async () => {
    const insert = db.prepare(`INSERT INTO media_assets
      (id,business_id,page_id,privacy,media_role,object_key,content_type,byte_length,sha256,created_at)
      VALUES (?,'limit-biz','limit-page','private','original',?,'image/avif',1,?,'now')`);
    await db.batch(Array.from({ length: 85 }, (_, i) => insert.bind(`more-${i}`, `private/limit-biz/limit-page/more-${i}`, "d".repeat(64))));
    await db.prepare("UPDATE businesses SET plan_tier='T3' WHERE id='limit-biz'").run();
    await db.prepare("INSERT INTO page_catalogs(page_id,revision,updated_at) VALUES('limit-page',1,'now')").run();
    // 120 other photos fill tier 2 (120), and the menu's own photo makes 121 once the page has moved down from tier 3
    for (let i = 0; i < 35; i += 1) await addPageMediaReference(env(), scope, `photo-${i}`, `section:extra:${i}`);
    for (let i = 0; i < 85; i += 1) await addPageMediaReference(env(), scope, `more-${i}`, `section:extra:more-${i}`);
    const product = (id: string, imageAssetId: string, en = "Item") => ({ id, productCode: id, title: { en }, options: [], priceMinor: 100,
      visible: true, priceVisible: true, imageAssetId });
    const save = (expectedRevision: number, products: ReturnType<typeof product>[]) =>
      saveCatalog(db, { businessId: "limit-biz", pageId: "limit-page", expectedRevision, products, updatedAt: "now" } as never, "en");
    await save(1, [product("a", "photo-35")]);
    await db.prepare("UPDATE businesses SET plan_tier='T2' WHERE id='limit-biz'").run();
    expect(await countDistinctPageImages(db, "limit-page")).toBe(121);
    // a title change and a photo swap (121 stays 121) both save
    const renamed = await save(2, [product("a", "photo-35", "Renamed")]);
    expect(renamed.products[0]?.title).toEqual({ en: "Renamed" });
    await save(3, [product("a", "photo-36")]);
    expect(await countDistinctPageImages(db, "limit-page")).toBe(121);
    // a second menu photo grows the page: 409, and the saved menu is untouched
    await expect(save(4, [product("a", "photo-36"), product("b", "photo-37")])).rejects.toMatchObject({ code: "image_count_limit_exceeded", status: 409 });
    expect(await countDistinctPageImages(db, "limit-page")).toBe(121);
  });

  it("never lets a menu save and an About save that run together take the page past its limit", async () => {
    const insert = db.prepare(`INSERT INTO media_assets
      (id,business_id,page_id,privacy,media_role,object_key,content_type,byte_length,sha256,created_at)
      VALUES (?,'limit-biz','limit-page','private','original',?,'image/avif',1,?,'now')`);
    await db.batch(Array.from({ length: 85 }, (_, i) => insert.bind(`more-${i}`, `private/limit-biz/limit-page/more-${i}`, "d".repeat(64))));
    await db.prepare("UPDATE businesses SET plan_tier='T2' WHERE id='limit-biz'").run();
    await db.prepare("INSERT INTO page_catalogs(page_id,revision,updated_at) VALUES('limit-page',1,'now')").run();
    const base = { pageId: "limit-page", businessId: "limit-biz", sectionKind: "profile-view", actorId: "owner-1" };
    const revision = await createSection(db, { ...base, position: 0, expectedRevision: 1, content: { title: "Cafe" } });
    // 119 photos on the page: one more fits, two do not
    for (let i = 0; i < 34; i += 1) await addPageMediaReference(env(), scope, `photo-${i}`, `section:extra:${i}`);
    for (let i = 0; i < 85; i += 1) await addPageMediaReference(env(), scope, `more-${i}`, `section:extra:more-${i}`);
    const menu = saveCatalog(db, { businessId: "limit-biz", pageId: "limit-page", expectedRevision: 1, updatedAt: "now",
      products: [{ id: "a", productCode: "a", title: { en: "Item" }, options: [], priceMinor: 100, visible: true, priceVisible: true, imageAssetId: "photo-35" }] } as never, "en");
    const about = updateSection(db, { ...base, expectedRevision: revision, content: { title: "Cafe", gallery: [{ src: "", alt: "Room", mediaAssetId: "photo-36" }] } });
    const outcomes = await Promise.allSettled([menu, about]);
    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    expect(await countDistinctPageImages(db, "limit-page")).toBe(120);
  });

  it("saves a menu with 99 photos (D1 takes 100 values per statement), and a page logo does not count (job 7 MED)", async () => {
    await db.prepare("UPDATE businesses SET plan_tier='T2' WHERE id='limit-biz'").run();
    await db.prepare("INSERT INTO page_catalogs(page_id,revision,updated_at) VALUES('limit-page',1,'now')").run();
    const insert = db.prepare(`INSERT INTO media_assets
      (id,business_id,page_id,privacy,media_role,object_key,content_type,byte_length,sha256,created_at)
      VALUES (?,'limit-biz','limit-page','private','original',?,'image/avif',1,?,'now')`);
    await db.batch(Array.from({ length: 99 }, (_, i) => insert.bind(`menu-${i}`, `private/limit-biz/limit-page/menu-${i}`, "c".repeat(64))));
    // 21 other page photos and a logo: 21 + 99 = 120, the tier 2 limit exactly
    for (let i = 0; i < 21; i += 1) await addPageMediaReference(env(), scope, `photo-${i}`, `section:extra:${i}`);
    await addPageMediaReference(env(), scope, "photo-36", "section:profile-view:root.logo");
    // 33 items with three photos each: tier 2 holds 60 items at most
    const products = Array.from({ length: 33 }, (_, i) => ({ id: `p${i}`, productCode: `p${i}`, title: { en: `Item ${i}` },
      options: [], priceMinor: 100, visible: true, priceVisible: true, imageAssetId: `menu-${3 * i}`,
      details: { photos: [{ imageAssetId: `menu-${3 * i + 1}` }, { imageAssetId: `menu-${3 * i + 2}` }] } }));
    const saved = await saveCatalog(db, { businessId: "limit-biz", pageId: "limit-page", expectedRevision: 1, products, updatedAt: "now" } as never, "en");
    expect(saved.products).toHaveLength(33);
    expect(await countDistinctPageImages(db, "limit-page")).toBe(120);
  });

  it("shows the fullest page's count in Plan & usage, not all pages added up", async () => {
    await db.prepare(`INSERT INTO business_pages (id,business_id,page_kind,parent_page_id,title,slug,created_at,updated_at)
      VALUES ('second-page','limit-biz','branch','limit-page','Second','second-page','now','now')`).run();
    const insert = db.prepare(`INSERT INTO media_assets
      (id,business_id,page_id,privacy,media_role,object_key,content_type,byte_length,sha256,created_at)
      VALUES (?,'limit-biz','second-page','private','original',?,'image/avif',1,?,'now')`);
    await db.batch(Array.from({ length: 10 }, (_, i) => insert.bind(`second-${i}`, `private/limit-biz/second-page/second-${i}`, "b".repeat(64))));
    for (let i = 0; i < 35; i += 1) await addPageMediaReference(env(), scope, `photo-${i}`, `section:profile:${i}`);
    for (let i = 0; i < 10; i += 1) {
      await addPageMediaReference(env(), { ...scope, pageId: "second-page" }, `second-${i}`, `section:profile:${i}`);
    }
    expect(await getBusinessPlanUsage(db, "limit-biz")).toMatchObject({ imageUsage: 35, imageLimit: 35 });
  });
});
