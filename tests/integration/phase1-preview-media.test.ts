import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { opaqueAvif } from "../fixtures/phase1-d1/avif-fixtures";

const migrationsDirectory = resolve("infra/cloudflare/d1/migrations");
const headers = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const stillWebp = Uint8Array.from([..."RIFF"].map((char) => char.charCodeAt(0)).concat([18,0,0,0,...[..."WEBP"].map((char)=>char.charCodeAt(0)),...[..."VP8L"].map((char)=>char.charCodeAt(0)),5,0,0,0,0x2f,2,0x40,0,0,0]));
const profile = {
  language: "en", direction: "ltr", brandName: "Synthetic", businessName: "Synthetic",
  logo: { src: "logo.svg", alt: "Synthetic" }, cover: { src: "cover.webp", alt: "Cover" },
  location: "Local", openStatus: "Open", rating: "5.0", contact: { phone: "+15551234567" },
  actions: { directions: "https://example.test/map" }, services: [], topPicks: [], testimonials: [],
  about: { heading: "About", body: "Synthetic" }, gallery: [], socialLinks: [], openingHours: [],
  branches: [], faqs: [], payments: [], footerLogo: { src: "logo.svg", alt: "Synthetic" },
};

describe("authenticated preview media", () => {
  let runtime: Miniflare | undefined;

  afterEach(async () => runtime?.dispose());

  it("serves only the granted page's private source bytes to its preview", async () => {
    runtime = new Miniflare(convertV4MiniflareOptions({
      script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "preview-media" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"],
      kvNamespaces: ["LOOKUP_CACHE"], cache: false,
    }));
    const DB = await runtime.getD1Database("DB");
    const migrationNames = (await readdir(migrationsDirectory)).filter((name) => name.endsWith(".sql")).sort();
    for (const name of migrationNames) {
      const migration = (await readFile(resolve(migrationsDirectory, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of migration.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    await DB.prepare(`INSERT INTO staff_identities (subject, role, active, created_at, updated_at)
      VALUES ('test-admin', 'administrator', 1, '2026-11-30T00:00:00Z', '2026-11-30T00:00:00Z')`).run();
    const env = {
      APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
      PUBLIC_OUTPUT: await runtime.getR2Bucket("PUBLIC_OUTPUT"),
      PRIVATE_MEDIA: await runtime.getR2Bucket("PRIVATE_MEDIA"),
      LOOKUP_CACHE: await runtime.getKVNamespace("LOOKUP_CACHE"),
      ASSETS: { fetch: async () => new Response("missing", { status: 404 }) },
    } as unknown as Env;
    const request = (path: string, method: string, body?: unknown) => app.request(path, {
      method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }, env);

    await request("/admin/businesses", "POST", {
      businessId: "preview-business-1", name: "Preview business", imagePlanTier: "T2",
    });
    await request("/admin/businesses", "POST", {
      businessId: "preview-business-2", name: "Other business", imagePlanTier: "T2",
    });
    for (const [pageId, businessId] of [["preview-page-1", "preview-business-1"], ["preview-page-2", "preview-business-2"]]) {
      await request(`/admin/businesses/${businessId}/pages`, "POST", {
        pageId, title: "Preview page", slug: pageId, language: "en",
        templateId: "profile-default", initialProfile: profile,
      });
    }

    const sourceBytes = Uint8Array.from(atob(opaqueAvif), (character) => character.charCodeAt(0));
    const upload = await app.request("/admin/businesses/preview-business-1/pages/preview-page-1/media", {
      method: "PUT", headers: { ...headers, "content-type": "image/avif" }, body: sourceBytes,
    }, env);
    expect(upload.status).toBe(201);
    const source = await upload.json() as { id: string; sha256: string };
    const webpUpload = await app.request("/admin/businesses/preview-business-1/pages/preview-page-1/media", {
      method: "PUT", headers: { ...headers, "content-type": "image/webp" }, body: stillWebp,
    }, env);
    expect(webpUpload.status).toBe(201);
    const webpSource = await webpUpload.json() as { id: string };
    const draft = await request("/admin/businesses/preview-business-1/pages/preview-page-1/sections/profile-view", "PUT", {
      expectedRevision: 1, content: { ...profile, gallery: [{ src: "", alt: "Preview source", mediaAssetId: source.id }, { src: "", alt: "WebP source", mediaAssetId: webpSource.id }] },
    });
    expect(draft.status).toBe(200);

    const preview = await app.request("/local/preview/preview-page-1", { headers }, env);
    expect(preview.status).toBe(200);
    expect(await preview.text()).toContain(`/local/preview/preview-page-1/media/${source.id}.avif`);
    const mediaPath = `/local/preview/preview-page-1/media/${source.id}.avif`;
    const media = await app.request(mediaPath, { headers }, env);
    expect(media.status).toBe(200);
    expect(media.headers.get("content-type")).toBe("image/avif");
    expect(media.headers.get("cache-control")).toBe("private, max-age=31536000, immutable");
    expect(media.headers.get("etag")).toBe(`"${source.sha256}"`);
    expect(new Uint8Array(await media.arrayBuffer())).toEqual(sourceBytes);
    // a repeat view sends the ETag back and gets a 304 with no body, before R2 is read
    const privateMedia = env.PRIVATE_MEDIA as unknown as { get: (key: string) => Promise<unknown> };
    const realGet = privateMedia.get.bind(privateMedia);
    let r2Reads = 0;
    privateMedia.get = async (key: string) => { r2Reads += 1; return realGet(key); };
    const again = await app.request(mediaPath, { headers: { ...headers, "if-none-match": `"${source.sha256}"` } }, env);
    expect(again.status).toBe(304);
    expect(again.headers.get("etag")).toBe(`"${source.sha256}"`);
    expect(r2Reads).toBe(0);
    privateMedia.get = realGet;
    const webpPath = `/local/preview/preview-page-1/media/${webpSource.id}.webp`;
    const webpMedia = await app.request(webpPath, { headers }, env);
    expect(webpMedia.status).toBe(200);
    expect(webpMedia.headers.get("content-type")).toBe("image/webp");
    expect(webpMedia.headers.get("cache-control")).toBe("private, max-age=31536000, immutable");
    expect(new Uint8Array(await webpMedia.arrayBuffer())).toEqual(stillWebp);

    const unknown = await app.request(`/local/preview/preview-page-1/media/original_${"0".repeat(64)}.avif`, { headers }, env);
    expect(unknown.status).toBe(404);
    await DB.prepare("DELETE FROM staff_business_grants WHERE subject = 'test-admin' AND business_id = 'preview-business-2'").run();
    const crossTenant = await app.request(`/local/preview/preview-page-2/media/${source.id}.avif`, { headers }, env);
    expect(crossTenant.status).toBe(403);

    const publication = await request("/admin/businesses/preview-business-1/pages/preview-page-1/publish", "POST", {
      expectedDraftRevision: 2, operationId: "preview-media-publication", idempotencyKey: "preview-media-publication",
    });
    expect(publication.status).toBe(200);
    const publicMedia = await DB.prepare("SELECT id FROM media_assets WHERE page_id = 'preview-page-1' AND privacy = 'public'")
      .first<{ id: string }>();
    expect(publicMedia).not.toBeNull();
    const publicId = publicMedia!.id;
    const publicDerivative = await app.request(`/local/preview/preview-page-1/media/${publicId}.avif`, { headers }, env);
    expect(publicDerivative.status).toBe(404);

    await DB.prepare("UPDATE business_pages SET archived_at = '2026-12-07' WHERE id = 'preview-page-1'").run();
    expect((await app.request("/local/preview/preview-page-1", { headers }, env)).status).toBe(404);

    // A stored profile that passes the shape check but cannot be rendered is rejected as invalid input, not a 500.
    await request("/admin/businesses", "POST", { businessId: "preview-business-3", name: "Partial business", imagePlanTier: "T2" });
    await request("/admin/businesses/preview-business-3/pages", "POST", {
      pageId: "preview-page-3", title: "Partial page", slug: "preview-page-3", language: "en", templateId: "profile-default",
      initialProfile: { businessName: "Partial" },
    });
    const sparseSave = await request("/admin/businesses/preview-business-3/pages/preview-page-3/sections/profile-view", "PUT", {
      expectedRevision: 1, content: { businessName: "Partial" },
    });
    expect(sparseSave.status).toBe(200);
    const partial = await request("/admin/businesses/preview-business-3/pages/preview-page-3/publish", "POST", {
      expectedDraftRevision: 2, operationId: "preview-partial-publication", idempotencyKey: "preview-partial-publication",
    });
    expect(partial.status).toBe(422);
    expect(await partial.json()).toEqual({ error: "profile_view_invalid", missing: ["contact-actions"] });

    await request("/admin/businesses", "POST", { businessId: "publish-minimum", name: "Publish minimum", imagePlanTier: "T2" });
    await request("/admin/businesses/publish-minimum/pages", "POST", {
      pageId: "publish-minimum-page", title: "Publish minimum", slug: "publish-minimum", language: "en", templateId: "profile-default",
      initialProfile: { businessName: "Publish minimum", contact: { whatsapp: "https://wa.me/15551234567" } },
    });
    const minimum = await request("/admin/businesses/publish-minimum/pages/publish-minimum-page/publish", "POST", {
      expectedDraftRevision: 1, operationId: "minimum-publication", idempotencyKey: "minimum-publication",
    });
    expect(minimum.status).toBe(200);
  });
});
