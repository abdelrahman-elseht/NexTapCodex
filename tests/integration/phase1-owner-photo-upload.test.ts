// Owner photo upload and delete routes (POST/DELETE /owner/businesses/:b/pages/:p/media) through the real Worker app
// with Miniflare D1/R2. Covers the two-rendition multipart upload, its size/type/dimension/scope guards and delete.
// Excludes: single-file (non-multipart) uploads and the browser-side compression (see tests/unit/owner-media-upload.test.ts).
import { readFile, readdir } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import encodeAvif, { init as initEncodeAvif } from "@jsquash/avif/encode.js";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";

const migrations = resolve("infra/cloudflare/d1/migrations");
const staff = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const owner = { "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "owner@example.test",
  "x-owner-grant-revision": "3", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1",
  "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" };
const gallerySize = { width: 230, height: 132 };
const MAX_PHOTO_BYTES = 20_480;

// Solid-colour AVIF encoded in the test itself, so no binary fixtures are committed.
function encoderWasm(): ArrayBuffer {
  const bytes = readFileSync(new URL("../../node_modules/@jsquash/avif/codec/enc/avif_enc.wasm", import.meta.url));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

async function solidAvif(width: number, height: number): Promise<Uint8Array> {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let offset = 0; offset < data.length; offset += 4) data.set([40, 120, 200, 255], offset);
  const encoded = await encodeAvif({ data, width, height, colorSpace: "srgb" } as ImageData,
    { quality: 50, speed: 10, qualityAlpha: -1, bitDepth: 8, subsample: 2, enableSharpYUV: true });
  return new Uint8Array(encoded);
}

const avifBlob = (bytes: Uint8Array) => new Blob([bytes as BlobPart], { type: "image/avif" });

function photoForm(parts: { oneX?: Blob; twoX?: Blob; slot?: string }): FormData {
  const body = new FormData();
  if (parts.oneX) body.append("oneX", parts.oneX, "one.avif");
  if (parts.twoX) body.append("twoX", parts.twoX, "two.avif");
  if (parts.slot !== undefined) body.append("slot", parts.slot);
  return body;
}

describe("owner photo upload and delete routes", () => {
  let miniflare: Miniflare;
  let env: Env;
  let DB: Env["DB"];

  beforeAll(async () => {
    await initEncodeAvif({ wasmBinary: encoderWasm() } as never);
  });

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "owner-photo-upload" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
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
    for (const businessId of ["nb", "nb2"]) {
      await app.request("/admin/businesses", { method: "POST", headers: staff,
        body: JSON.stringify({ businessId, name: businessId, imagePlanTier: "T2" }) }, env);
    }
    await app.request("/admin/businesses/nb/pages", { method: "POST", headers: staff, body: JSON.stringify({ pageId: "np", title: "Main", slug: "main", language: "en",
      templateId: "profile-default", initialProfile: northsideDemoProfile }) }, env);
    await app.request("/admin/businesses/nb2/pages", { method: "POST", headers: staff, body: JSON.stringify({ pageId: "np2", title: "Other", slug: "other", language: "en",
      templateId: "profile-default", initialProfile: northsideDemoProfile }) }, env);
    await DB.batch([
      DB.prepare(`INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES ('oi','https://owner.cloudflareaccess.com','owner-subject','owner@example.test','owner@example.test','now','now')`),
      DB.prepare(`INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at)
        VALUES ('om','oi','nb','owner',3,'now','now')`),
    ]);
  });

  afterEach(async () => miniflare?.dispose());

  const postMedia = (businessId: string, pageId: string, body: FormData) =>
    app.request(`/owner/businesses/${businessId}/pages/${pageId}/media`, { method: "POST", headers: owner, body }, env);

  async function mediaRowCount(pageId: string): Promise<number> {
    const row = await env.DB.prepare("SELECT COUNT(*) AS count FROM media_assets WHERE page_id=?").bind(pageId).first<{ count: number }>();
    return row?.count ?? 0;
  }

  async function r2ObjectCount(prefix: string): Promise<number> {
    const listed = await env.PRIVATE_MEDIA.list({ prefix });
    return listed.objects.length;
  }

  it("stores both renditions of a valid 1x and 2x AVIF pair for the owner's own page", async () => {
    const oneX = await solidAvif(gallerySize.width, gallerySize.height);
    const twoX = await solidAvif(gallerySize.width * 2, gallerySize.height * 2);
    const response = await postMedia("nb", "np", photoForm({ oneX: avifBlob(oneX), twoX: avifBlob(twoX), slot: "gallery" }));

    expect(response.status).toBe(201);
    const body = await response.json() as { id: string; rendition2xId: string; contentType: string; byteLength: number; sha256: string };
    expect(body).toMatchObject({ contentType: "image/avif", byteLength: oneX.byteLength });
    expect(body.rendition2xId).toEqual(expect.any(String));
    expect(body.rendition2xId).not.toBe(body.id);

    const rows = await env.DB.prepare(`SELECT id, object_key, width, height, deleted_at FROM media_assets WHERE id IN (?, ?)`)
      .bind(body.id, body.rendition2xId).all<{ id: string; object_key: string; width: number; height: number; deleted_at: string | null }>();
    const byId = new Map((rows.results ?? []).map((row) => [row.id, row]));
    expect(byId.get(body.id)).toMatchObject({ width: gallerySize.width, height: gallerySize.height, deleted_at: null });
    expect(byId.get(body.rendition2xId)).toMatchObject({ width: gallerySize.width * 2, height: gallerySize.height * 2, deleted_at: null });
    for (const row of byId.values()) expect(await env.PRIVATE_MEDIA.get(row.object_key)).not.toBeNull();

    const link = await env.DB.prepare("SELECT rendition_asset_id FROM media_asset_renditions WHERE media_asset_id=?").bind(body.id).first();
    expect(link).toEqual({ rendition_asset_id: body.rendition2xId });
  });

  it("rejects a rendition larger than the 20,480-byte photo cap before validating it", async () => {
    const valid2x = await solidAvif(gallerySize.width * 2, gallerySize.height * 2);
    const oversized = new Uint8Array(MAX_PHOTO_BYTES + 1);
    const response = await postMedia("nb", "np", photoForm({ oneX: avifBlob(oversized), twoX: avifBlob(valid2x), slot: "gallery" }));

    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: "invalid_media_size" });
    expect(await mediaRowCount("np")).toBe(0);
    expect(await r2ObjectCount("private/nb/np/")).toBe(0);
  });

  it("rejects an oversized multipart body from its declared content-length before buffering it", async () => {
    const response = await app.request("/owner/businesses/nb/pages/np/media", {
      method: "POST",
      headers: { ...owner, "content-type": "multipart/form-data; boundary=photo", "content-length": String(1_048_576) },
      body: "--photo--\r\n",
    }, env);

    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: "invalid_media_size" });
    expect(await mediaRowCount("np")).toBe(0);
  });

  it("stops reading a chunked multipart body at the limit when no content-length is declared", async () => {
    const chunkSize = 64 * 1024;
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (pulled >= 1_048_576) { controller.close(); return; }
        pulled += chunkSize;
        controller.enqueue(new Uint8Array(chunkSize));
      },
    });
    const request = new Request("http://localhost/owner/businesses/nb/pages/np/media", {
      method: "POST", headers: { ...owner, "content-type": "multipart/form-data; boundary=photo" },
      body: stream, duplex: "half",
    } as RequestInit);
    const response = await app.request(request, undefined, env);

    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: "invalid_media_size" });
    expect(pulled).toBeLessThan(1_048_576);
    expect(await mediaRowCount("np")).toBe(0);
  });

  it("rejects a PNG payload or plain text labelled as AVIF", async () => {
    const valid2x = await solidAvif(gallerySize.width * 2, gallerySize.height * 2);
    const png = new Uint8Array(300);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const pngResponse = await postMedia("nb", "np", photoForm({ oneX: avifBlob(png), twoX: avifBlob(valid2x), slot: "gallery" }));
    expect(pngResponse.status).toBe(415);

    const text = new TextEncoder().encode("this is not an image at all");
    const textResponse = await postMedia("nb", "np", photoForm({ oneX: avifBlob(text), twoX: avifBlob(valid2x), slot: "gallery" }));
    expect(textResponse.status).toBe(415);

    expect(await mediaRowCount("np")).toBe(0);
  });

  it("rejects a valid AVIF whose 1x size does not match the slot", async () => {
    const wrongOneX = await solidAvif(99, 99);
    const twoX = await solidAvif(gallerySize.width * 2, gallerySize.height * 2);
    const response = await postMedia("nb", "np", photoForm({ oneX: avifBlob(wrongOneX), twoX: avifBlob(twoX), slot: "gallery" }));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "media_dimensions_mismatch" });
    expect(await mediaRowCount("np")).toBe(0);
  });

  it("rejects a 2x rendition that is not exactly double the slot size", async () => {
    const oneX = await solidAvif(gallerySize.width, gallerySize.height);
    const wrongTwoX = await solidAvif(gallerySize.width * 2, gallerySize.height * 2 - 2);
    const response = await postMedia("nb", "np", photoForm({ oneX: avifBlob(oneX), twoX: avifBlob(wrongTwoX), slot: "gallery" }));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "media_dimensions_mismatch" });
    expect(await mediaRowCount("np")).toBe(0);
  });

  it("refuses a page id that belongs to another business and stores nothing", async () => {
    const oneX = await solidAvif(gallerySize.width, gallerySize.height);
    const twoX = await solidAvif(gallerySize.width * 2, gallerySize.height * 2);
    const form = () => photoForm({ oneX: avifBlob(oneX), twoX: avifBlob(twoX), slot: "gallery" });

    // The route's owner authorization denies both before the domain's page_scope_not_found (404) check is reached.
    const crossPage = await postMedia("nb", "np2", form());
    expect(crossPage.status).toBe(403);

    const otherBusiness = await postMedia("nb2", "np2", form());
    expect(otherBusiness.status).toBe(403);

    expect(await mediaRowCount("np2")).toBe(0);
    expect(await r2ObjectCount("private/nb2/np2/")).toBe(0);
    expect(await r2ObjectCount("private/nb/np2/")).toBe(0);
  });

  it("deletes both renditions from R2 and marks their D1 rows deleted", async () => {
    const oneX = await solidAvif(gallerySize.width, gallerySize.height);
    const twoX = await solidAvif(gallerySize.width * 2, gallerySize.height * 2);
    const uploaded = await postMedia("nb", "np", photoForm({ oneX: avifBlob(oneX), twoX: avifBlob(twoX), slot: "gallery" }));
    const { id, rendition2xId } = await uploaded.json() as { id: string; rendition2xId: string };

    const removed = await app.request(`/owner/businesses/nb/pages/np/media/${id}`, { method: "DELETE", headers: owner }, env);
    expect(removed.status).toBe(204);

    const rows = await env.DB.prepare("SELECT id, object_key, deleted_at FROM media_assets WHERE id IN (?, ?)")
      .bind(id, rendition2xId).all<{ id: string; object_key: string; deleted_at: string | null }>();
    expect(rows.results).toHaveLength(2);
    for (const row of rows.results ?? []) {
      expect(row.deleted_at).not.toBeNull();
      expect(await env.PRIVATE_MEDIA.get(row.object_key)).toBeNull();
    }
    const link = await env.DB.prepare("SELECT 1 AS linked FROM media_asset_renditions WHERE media_asset_id=?").bind(id).first();
    expect(link).toBeNull();

    const listed = await app.request("/owner/businesses/nb/pages/np/media", { headers: owner }, env);
    expect((await listed.json() as { assets: unknown[] }).assets).toHaveLength(0);
  });

  it("stores a 1x-only upload with no 2x rendition, then deletes it from R2", async () => {
    const oneX = await solidAvif(gallerySize.width, gallerySize.height);
    const response = await postMedia("nb", "np", photoForm({ oneX: avifBlob(oneX), slot: "gallery" }));

    expect(response.status).toBe(201);
    const body = await response.json() as { id: string; rendition2xId: string | null };
    expect(body.rendition2xId).toBeNull();
    expect(await r2ObjectCount("private/nb/np/")).toBe(1);

    const link = await env.DB.prepare("SELECT 1 AS linked FROM media_asset_renditions WHERE media_asset_id=?").bind(body.id).first();
    expect(link).toBeNull();

    const removed = await app.request(`/owner/businesses/nb/pages/np/media/${body.id}`, { method: "DELETE", headers: owner }, env);
    expect(removed.status).toBe(204);
    expect(await r2ObjectCount("private/nb/np/")).toBe(0);
    const row = await env.DB.prepare("SELECT deleted_at FROM media_assets WHERE id=?").bind(body.id).first<{ deleted_at: string | null }>();
    expect(row?.deleted_at).not.toBeNull();
  });

  it("refuses to delete a 2x rendition id directly while it is still linked to its 1x", async () => {
    const oneX = await solidAvif(gallerySize.width, gallerySize.height);
    const twoX = await solidAvif(gallerySize.width * 2, gallerySize.height * 2);
    const uploaded = await postMedia("nb", "np", photoForm({ oneX: avifBlob(oneX), twoX: avifBlob(twoX), slot: "gallery" }));
    const { rendition2xId } = await uploaded.json() as { rendition2xId: string };

    const response = await app.request(`/owner/businesses/nb/pages/np/media/${rendition2xId}`, { method: "DELETE", headers: owner }, env);
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "media_still_referenced" });
  });
});
