import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import {
  getBusinessBrandSettings,
  updateBusinessBrandSettings,
} from "../../../workers/phase1-foundation/src/domain/staff-brand";

const migrationDirectory = resolve("infra/cloudflare/d1/migrations");

describe("business brand settings and branch timezone schema", () => {
  let miniflare: Miniflare;
  let db: D1Database;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({
      script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase2-schema" }, cache: false,
    }));
    db = await miniflare.getD1Database("DB");
    const names = (await readdir(migrationDirectory)).filter((name) => name.endsWith(".sql")).sort();
    for (const name of names) {
      if (name === "0011_business_brand_and_branch_timezone.sql") {
        await db.prepare(`INSERT INTO businesses (id,name,status,created_at,updated_at)
          VALUES ('migration-backfill','Before migration','active','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z')`).run();
      }
      const migration = (await readFile(resolve(migrationDirectory, name), "utf8"))
        .replace(/^\s*--.*$/gm, "");
      for (const statement of migration.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await db.prepare(statement).run();
      }
    }
    await db.prepare(`INSERT INTO businesses (id,name,status,created_at,updated_at)
      VALUES ('brand-biz','Brand Biz','active','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z'),
             ('other-biz','Other Biz','active','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z')`).run();
    await db.prepare(`INSERT INTO business_pages
      (id,business_id,parent_page_id,page_kind,title,slug,created_at,updated_at)
      VALUES ('brand-main','brand-biz',NULL,'main','Main','brand-main','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z'),
             ('other-main','other-biz',NULL,'main','Main','other-main','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z'),
             ('branch-one','brand-biz','brand-main','branch','Branch','branch-one','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z'),
             ('branch-two','other-biz','other-main','branch','Branch','branch-two','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z')`).run();
    await db.prepare(`INSERT INTO media_assets
      (id,business_id,page_id,privacy,media_role,object_key,content_type,byte_length,sha256,created_at)
      VALUES ('brand-logo','brand-biz','branch-one','private','original','private/brand-biz/branch-one/logo','image/avif',1,?,?),
             ('other-logo','other-biz','branch-two','private','original','private/other-biz/branch-two/logo','image/avif',1,?,?)`)
      .bind("a".repeat(64), "2026-01-01T00:00:00Z", "b".repeat(64), "2026-01-01T00:00:00Z").run();
  });

  afterEach(async () => { await miniflare?.dispose(); });

  it("defaults branch timezone and backfills one brand row per existing business", async () => {
    const branch = await db.prepare("SELECT timezone FROM business_pages WHERE id='branch-one'")
      .first<{ timezone: string }>();
    expect(branch?.timezone).toBe("Africa/Cairo");
    const brands = await db.prepare("SELECT business_id,palette_id,revision FROM business_brand_settings ORDER BY business_id")
      .all<{ business_id: string; palette_id: string; revision: number }>();
    expect(brands.results).toContainEqual({ business_id: "migration-backfill", palette_id: "olive-ink", revision: 1 });
    expect(brands.results).toHaveLength(1);
  });

  it("idempotently initializes settings and updates registered palette/assets with revision and audit", async () => {
    await db.prepare("INSERT INTO businesses (id,name,status,created_at,updated_at) VALUES ('new-biz','New','active',?,?)")
      .bind("2026-01-01T00:00:00Z", "2026-01-01T00:00:00Z").run();
    const initial = await getBusinessBrandSettings(db, "new-biz");
    expect(await getBusinessBrandSettings(db, "new-biz")).toEqual(initial);
    await db.prepare(`INSERT INTO business_pages (id,business_id,page_kind,title,slug,created_at,updated_at)
      VALUES ('new-page','new-biz','main','New','new-page',?,?)`).bind("now", "now").run();
    await db.prepare(`INSERT INTO media_assets
      (id,business_id,page_id,privacy,media_role,object_key,content_type,byte_length,sha256,created_at)
      VALUES ('new-logo','new-biz','new-page','private','draft','private/new-biz/new-page/logo','image/avif',1,?,?)`)
      .bind("c".repeat(64), "2026-01-01T00:00:00Z").run();
    const updated = await updateBusinessBrandSettings(db, {
      businessId: "new-biz", expectedRevision: initial.revision, paletteId: "harbor",
      logoAssetId: "new-logo", coverAssetId: null, actorId: "staff-1",
    });
    expect(updated).toMatchObject({ revision: 2, paletteId: "harbor", logoAssetId: "new-logo", coverAssetId: null });
    const audit = await db.prepare("SELECT operation,entity_type FROM audit_events WHERE business_id='new-biz'")
      .first<{ operation: string; entity_type: string }>();
    expect(audit).toEqual({ operation: "business.brand.update", entity_type: "business_brand_settings" });
  });

  it("rejects cross-business assets and stale revisions without audit writes", async () => {
    await expect(updateBusinessBrandSettings(db, {
      businessId: "brand-biz", expectedRevision: 1, paletteId: "berry",
      logoAssetId: "other-logo", coverAssetId: null, actorId: "staff-1",
    })).rejects.toMatchObject({ code: "brand_asset_not_found" });
    const stale = await updateBusinessBrandSettings(db, {
      businessId: "brand-biz", expectedRevision: 1, paletteId: "terracotta",
      logoAssetId: "brand-logo", coverAssetId: null, actorId: "staff-1",
    });
    expect(stale.revision).toBe(2);
    await expect(updateBusinessBrandSettings(db, {
      businessId: "brand-biz", expectedRevision: 1, paletteId: "berry",
      logoAssetId: null, coverAssetId: null, actorId: "staff-2",
    })).rejects.toMatchObject({ code: "revision_conflict" });
    const audits = await db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE business_id='brand-biz'")
      .first<{ count: number }>();
    expect(audits?.count).toBe(1);
  });
});
