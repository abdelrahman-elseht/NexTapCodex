import { readFile, readdir } from "node:fs/promises";
import { afterEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../../workers/phase1-foundation/src/index";
import type { Env } from "../../../workers/phase1-foundation/src/env";
import { opaqueAvif } from "../../fixtures/phase1-d1/avif-fixtures";
import { resolveProfilePresentation } from "../../../workers/phase1-foundation/src/domain/profile-presentation";

const headers = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const profile = {
  language: "en", direction: "ltr", brandName: "Shared Brand", businessName: "Shared Brand",
  logo: { src: "/profile-assets/site/assets/logo.svg", alt: "Business logo" },
  cover: { src: "profile_cover.webp", alt: "Business cover" },
  location: "Local", openStatus: "Open", rating: "5.0", contact: { phone: "+15551234567" },
  actions: { directions: "https://example.test/map" }, services: [], topPicks: [], testimonials: [],
  about: { heading: "About", body: "Synthetic" }, gallery: [], socialLinks: [], openingHours: [],
  branches: [], faqs: [], payments: [], footerLogo: { src: "/profile-assets/site/assets/logo.svg", alt: "Business logo" },
};

describe("business brand hydration in preview and publication", () => {
  let runtime: Miniflare | undefined;

  afterEach(async () => runtime?.dispose());

  it("uses one business brand in previews and static snapshots for pages in separate branches", async () => {
    runtime = new Miniflare(convertV4MiniflareOptions({
      script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "phase2-brand-publication" },
      r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false,
    }));
    const DB = await runtime.getD1Database("DB");
    const migrationFiles = (await readdir("infra/cloudflare/d1/migrations"))
      .filter((name) => name.endsWith(".sql")).sort();
    for (const name of migrationFiles) {
      const source = await readFile(`infra/cloudflare/d1/migrations/${name}`, "utf8");
      for (const statement of source.replace(/^\s*--.*$/gm, "").split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    await DB.prepare(`INSERT INTO staff_identities (subject, role, active, created_at, updated_at)
      VALUES ('test-admin', 'administrator', 1, '2026-11-30T00:00:00Z', '2026-11-30T00:00:00Z')`).run();
    const PRIVATE_MEDIA = await runtime.getR2Bucket("PRIVATE_MEDIA");
    const PUBLIC_OUTPUT = await runtime.getR2Bucket("PUBLIC_OUTPUT");
    const env = {
      APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false",
      DB, PUBLIC_OUTPUT, PRIVATE_MEDIA, LOOKUP_CACHE: await runtime.getKVNamespace("LOOKUP_CACHE"),
      ASSETS: { fetch: async () => new Response("missing", { status: 404 }) },
    } as unknown as Env;
    const request = (path: string, method: string, body?: unknown) => app.request(path, {
      method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }, env);

    expect((await request("/admin/businesses", "POST", {
      businessId: "brand-business", name: "Shared Brand", imagePlanTier: "T2",
    })).status).toBe(201);
    for (const [pageId, parentPageId] of [["brand-main", undefined], ["brand-branch", "brand-main"]] as const) {
      const created = await request("/admin/businesses/brand-business/pages", "POST", {
        pageId, ...(parentPageId ? { parentPageId } : {}), title: pageId, slug: pageId, language: "en",
        templateId: "profile-default", initialProfile: profile,
      });
      expect(created.status).toBe(201);
      const preset = await request(`/admin/businesses/brand-business/pages/${pageId}/business-type-preset`, "PUT", {
        expectedRevision: 1, presetId: "restaurant",
      });
      expect(preset.status).toBe(200);
    }
    expect((await request("/admin/businesses/brand-business/brand", "GET")).status).toBe(200);

    const sourceBytes = Uint8Array.from(atob(opaqueAvif), (character) => character.charCodeAt(0));
    const uploadedAssets: Array<{ id: string; key: string; sha256: string }> = [];
    for (const pageId of ["brand-main", "brand-branch"] as const) {
      const upload = await app.request(`/admin/businesses/brand-business/pages/${pageId}/media`, {
        method: "PUT", headers: { ...headers, "content-type": "image/avif" }, body: sourceBytes,
      }, env);
      expect(upload.status).toBe(201);
      const metadata = await upload.json() as { id: string; sha256: string };
      uploadedAssets.push({ id: metadata.id, key: `private/brand-business/${pageId}/${metadata.sha256}.avif`, sha256: metadata.sha256 });
      expect(await PRIVATE_MEDIA.get(uploadedAssets.at(-1)!.key)).not.toBeNull();
    }
    await DB.prepare(`UPDATE business_brand_settings SET palette_id = 'berry', logo_media_asset_id = ?,
      cover_media_asset_id = ?, revision = revision + 1, updated_at = '2026-12-05T00:00:00Z'
      WHERE business_id = 'brand-business'`).bind(uploadedAssets[0]!.id, uploadedAssets[1]!.id).run();
    expect(await DB.prepare("SELECT palette_id, logo_media_asset_id, cover_media_asset_id FROM business_brand_settings WHERE business_id = ?")
      .bind("brand-business").first()).toMatchObject({ palette_id: "berry", logo_media_asset_id: uploadedAssets[0]!.id,
        cover_media_asset_id: uploadedAssets[1]!.id });

    for (const pageId of ["brand-main", "brand-branch"]) {
      const preview = await app.request(`/local/preview/${pageId}`, { headers }, env);
      expect(preview.status).toBe(200);
      const previewHtml = await preview.text();
      expect(previewHtml).toContain('id="page-home"');
      expect(previewHtml).toContain(`/local/preview/${pageId}/media/${encodeURIComponent(uploadedAssets[0]!.id)}.avif`);
      expect(previewHtml).toContain(`/local/preview/${pageId}/media/${encodeURIComponent(uploadedAssets[1]!.id)}.avif`);
      for (const asset of uploadedAssets) {
        const privatePreview = await app.request(`/local/preview/${pageId}/media/${encodeURIComponent(asset.id)}.avif`, { headers }, env);
        expect(privatePreview.status).toBe(200);
        expect(privatePreview.headers.get("cache-control")).toBe("private, no-store");
        expect(new Uint8Array(await privatePreview.arrayBuffer())).toEqual(sourceBytes);
      }

      const publish = await request(`/admin/businesses/brand-business/pages/${pageId}/publish`, "POST", {
        expectedDraftRevision: 2, operationId: `publish-${pageId}`, idempotencyKey: `publish-${pageId}`,
      });
      expect(publish.status, await publish.clone().text()).toBe(200);
      const result = await publish.json() as { manifestKey: string; htmlKey: string };
      const snapshotRow = await DB.prepare("SELECT snapshot_json FROM page_publications WHERE html_key = ?")
        .bind(result.htmlKey).first<{ snapshot_json: string }>();
      const snapshot = JSON.parse(snapshotRow!.snapshot_json) as {
        brand: { paletteId: string; logoAssetId: string; coverAssetId: string; revision: number };
        profile: { paletteId: string; presentation: unknown; logo: { mediaAssetId?: string }; cover: { mediaAssetId?: string } };
        presentation: { preset: { id: string; vocabulary: { catalog: { en: string; ar: string } } }; palette: { primary: string; secondary: string } };
      };
      expect(snapshot.brand).toMatchObject({ paletteId: "berry", logoAssetId: uploadedAssets[0]!.id,
        coverAssetId: uploadedAssets[1]!.id, revision: 2 });
      expect(snapshot.profile.paletteId).toBe("berry");
      const expectedPresentation = await resolveProfilePresentation(DB, { businessTypePresetId: "restaurant" }, { paletteId: "berry" });
      expect(snapshot.presentation).toEqual(expectedPresentation);
      expect(snapshot.presentation.preset.vocabulary.catalog).toEqual({ en: "Menu", ar: "القائمة" });
      expect(snapshot.profile.presentation).toEqual(snapshot.presentation);
      expect(snapshot.profile.logo.mediaAssetId).toContain(encodeURIComponent(uploadedAssets[0]!.id));
      expect(snapshot.profile.cover.mediaAssetId).toContain(encodeURIComponent(uploadedAssets[1]!.id));
      const manifestObject = await PUBLIC_OUTPUT.get(result.manifestKey);
      const manifest = JSON.parse(await manifestObject!.text()) as { media: Array<{ key: string }> };
      expect(manifest.media).toHaveLength(2);
      const html = await PUBLIC_OUTPUT.get(result.htmlKey);
      const publishedHtml = await html!.text();
      expect(publishedHtml).toContain('id="page-home"');
      expect(publishedHtml).toContain(`/media/${snapshot.profile.logo.mediaAssetId}.avif`);
      expect(publishedHtml).toContain(`/media/${snapshot.profile.cover.mediaAssetId}.avif`);
    }

    const publicKeys = await PUBLIC_OUTPUT.list();
    for (const asset of uploadedAssets) {
      expect(await PUBLIC_OUTPUT.get(asset.key)).toBeNull();
      expect(publicKeys.objects.some((object) => object.key === asset.key)).toBe(false);
      expect(await PRIVATE_MEDIA.get(asset.key)).not.toBeNull();
    }
  });
});
