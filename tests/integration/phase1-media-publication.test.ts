import { readFile } from "node:fs/promises";
import { afterEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { opaqueAvif } from "../fixtures/phase1-d1/avif-fixtures";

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

describe("private upload to immutable public publication", () => {
  let runtime: Miniflare | undefined;

  afterEach(async () => runtime?.dispose());

  it("publishes a verified derivative while preserving the private source", async () => {
    runtime = new Miniflare(convertV4MiniflareOptions({
      script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "media-publication" },
      r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false,
    }));
    const DB = await runtime.getD1Database("DB");
    const migrations = (await (await import("node:fs/promises")).readdir("infra/cloudflare/d1/migrations"))
      .filter((name) => name.endsWith(".sql")).sort();
    for (const name of migrations) {
      const source = await readFile(`infra/cloudflare/d1/migrations/${name}`, "utf8");
      for (const statement of source.replace(/^\s*--.*$/gm, "").split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    await DB.prepare(`INSERT INTO staff_identities (subject, role, active, created_at, updated_at)
      VALUES ('test-admin', 'administrator', 1, '2026-11-30T00:00:00Z', '2026-11-30T00:00:00Z')`).run();
    const env = {
      APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false",
      DIAGNOSTICS_ENABLED: "false", DB, PUBLIC_OUTPUT: await runtime.getR2Bucket("PUBLIC_OUTPUT"),
      PRIVATE_MEDIA: await runtime.getR2Bucket("PRIVATE_MEDIA"), LOOKUP_CACHE: await runtime.getKVNamespace("LOOKUP_CACHE"),
      ASSETS: { fetch: async () => new Response("missing", { status: 404 }) },
    } as unknown as Env;
    const request = (path: string, method: string, body?: unknown) => app.request(path, {
      method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }, env);

    const business = await request("/admin/businesses", "POST", {
      businessId: "media-business", name: "Media business", imagePlanTier: "T2",
    });
    expect(business.status).toBe(201);
    await request("/admin/businesses/media-business/pages", "POST", {
      pageId: "media-page", title: "Media page", slug: "media-page", language: "en",
      templateId: "profile-default", initialProfile: profile,
    });

    const sourceBytes = Uint8Array.from(atob(opaqueAvif), (character) => character.charCodeAt(0));
    const upload = await app.request("/admin/businesses/media-business/pages/media-page/media", {
      method: "PUT", headers: { ...headers, "content-type": "image/avif" }, body: sourceBytes,
    }, env);
    expect(upload.status).toBe(201);
    const uploaded = await upload.json() as { id: string; sha256: string };
    expect(uploaded.id).toContain(`_${uploaded.sha256}`);
    const webpResponse = await app.request("/admin/businesses/media-business/pages/media-page/media", {
      method: "PUT", headers: { ...headers, "content-type": "image/webp" }, body: stillWebp,
    }, env);
    expect(webpResponse.status).toBe(201);
    const webp = await webpResponse.json() as { id: string; sha256: string; contentType: string };
    expect(webp.contentType).toBe("image/webp");

    const updated = { ...profile, cover: { ...profile.cover, mediaAssetId: uploaded.id }, gallery: [{ src: "", alt: "WebP", mediaAssetId: webp.id }] };
    const draft = await request("/admin/businesses/media-business/pages/media-page/sections/profile-view", "PUT", {
      expectedRevision: 1, content: updated,
    });
    expect(draft.status).toBe(200);

    const publish = await request("/admin/businesses/media-business/pages/media-page/publish", "POST", {
      expectedDraftRevision: 2, operationId: "publish-media", idempotencyKey: "publish-media",
    });
    expect(publish.status).toBe(200);
    const publication = await publish.json() as { manifestKey: string; htmlKey: string };
    const manifestObject = await env.PUBLIC_OUTPUT.get(publication.manifestKey);
    expect(manifestObject).not.toBeNull();
    const manifest = JSON.parse(await manifestObject!.text()) as {
      media: Array<{ id: string; key: string; publicKey: string; contentType: string; sha256: string; byteLength: number }>;
    };
    expect(manifest.media).toHaveLength(2);
    const avif = manifest.media.find((entry) => entry.contentType === "image/avif")!;
    expect(avif).toMatchObject({ id: expect.stringContaining(uploaded.id), publicKey: expect.any(String) });
    const derivative = await env.PUBLIC_OUTPUT.get(avif.key);
    expect(derivative).not.toBeNull();
    expect(new Uint8Array(await derivative!.arrayBuffer())).toEqual(sourceBytes);
    const publishedWebp = manifest.media.find((entry) => entry.contentType === "image/webp");
    expect(publishedWebp).toMatchObject({ key: expect.stringMatching(/\.webp$/), publicKey: expect.stringMatching(/\.webp$/) });
    expect(await env.PUBLIC_OUTPUT.get(publishedWebp!.key)).not.toBeNull();
    expect(await env.PRIVATE_MEDIA.get(`private/media-business/media-page/${webp.sha256}.webp`)).not.toBeNull();

    const privateSource = await env.PRIVATE_MEDIA.get(`private/media-business/media-page/${uploaded.sha256}.avif`);
    expect(privateSource).not.toBeNull();
    expect(await DB.prepare("SELECT privacy, media_role FROM media_assets WHERE id = ?")
      .bind(avif.id).first()).toEqual({ privacy: "public", media_role: "derivative" });
    expect(await DB.prepare("SELECT privacy, media_role FROM media_assets WHERE id = ?")
      .bind(uploaded.id).first()).toEqual({ privacy: "private", media_role: "original" });

    // Job 7 item 1: publishing failed above about 70 photos because D1's publish row (64 KB cap) listed every photo. 150
    // more gallery photos (copies of the WebP under new ids) now publish; D1 keeps a slim manifest and R2 the full one.
    await DB.prepare("UPDATE businesses SET plan_tier='T3',plan_pro=1 WHERE id='media-business'").run();
    const webpRow = await DB.prepare("SELECT object_key, byte_length, sha256, created_at FROM media_assets WHERE id = ?").bind(webp.id)
      .first<{ object_key: string; byte_length: number; sha256: string; created_at: string }>();
    const copies = Array.from({ length: 150 }, (_, index) => `many-${String(index).padStart(3, "0")}`);
    for (const id of copies) {
      const key = `private/media-business/media-page/${id}-${webpRow!.sha256}.webp`;
      await env.PRIVATE_MEDIA.put(key, stillWebp);
      await DB.batch([
        DB.prepare(`INSERT INTO media_assets (id,business_id,page_id,privacy,media_role,object_key,content_type,byte_length,sha256,created_at)
          VALUES (?,'media-business','media-page','private','original',?,'image/webp',?,?,?)`).bind(id, key, webpRow!.byte_length, webpRow!.sha256, webpRow!.created_at),
        DB.prepare("INSERT INTO page_media_references (page_id,media_asset_id,reference_key,created_at) VALUES ('media-page',?,?,'now')").bind(id, `gallery:${id}`),
      ]);
    }
    const many = await request("/admin/businesses/media-business/pages/media-page/publish", "POST", {
      expectedDraftRevision: 2, operationId: "publish-many", idempotencyKey: "publish-many",
    });
    expect(many.status).toBe(200);
    const manyResult = await many.json() as { publicationId: string; manifestKey: string; version: number };
    const fullMany = JSON.parse(await (await env.PUBLIC_OUTPUT.get(manyResult.manifestKey))!.text()) as { media: unknown[]; artifacts: unknown[] };
    expect(fullMany.media).toHaveLength(152);
    const row = await DB.prepare("SELECT length(CAST(manifest_json AS BLOB)) AS bytes, manifest_json FROM page_publications WHERE id = ?")
      .bind(manyResult.publicationId).first<{ bytes: number; manifest_json: string }>();
    expect(row!.bytes).toBeLessThan(4096);
    expect(JSON.parse(row!.manifest_json)).toMatchObject({ mediaCount: 152, artifactCount: fullMany.artifacts.length, fullManifestInR2: true });
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM publication_media WHERE publication_id = ?").bind(manyResult.publicationId).first("n")).toBe(152);
    // Rolling back to the first publication reads its full manifest from R2 and checks every file in it.
    const first = await DB.prepare("SELECT id FROM page_publications WHERE id != ? ORDER BY version LIMIT 1").bind(manyResult.publicationId).first<{ id: string }>();
    const rollback = await request("/admin/businesses/media-business/pages/media-page/rollback", "POST", {
      publicationId: first!.id, expectedVersion: manyResult.version, operationId: "rollback-many", idempotencyKey: "rollback-many",
    });
    expect(rollback.status).toBe(200);
  });
});
