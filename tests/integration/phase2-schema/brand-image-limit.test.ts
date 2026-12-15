// Covers how the business logo and cover meet the tier image limit (Dec 15 check): the limit counts the distinct photos a
// page uses (page_media_references); the logo and cover live in business_brand_settings and add nothing to a page's count
// or to the plan usage total. Excludes the upload itself (R2), which only reaches this through addPageMediaReference.
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { updateBusinessBrandSettings, getBusinessBrandSettings } from "../../../workers/phase1-foundation/src/domain/staff-brand";
import { addPageMediaReference, countDistinctPageImages } from "../../../workers/phase1-foundation/src/domain/media";
import { getBusinessPlanUsage } from "../../../workers/phase1-foundation/src/domain/entitlements";

const migrationDirectory = resolve("infra/cloudflare/d1/migrations");

describe("logo and cover against the tier image limit", () => {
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
});
