// Owner photo upload and delete routes (POST/DELETE /owner/businesses/:b/pages/:p/media) through the real Worker app
// with Miniflare D1/R2. Covers the one-file-per-slot multipart upload, the product photo's item-window companion file,
// the cover's and logo's JPEG share copy (media_asset_share_images), the per-slot size/type/dimension/scope guards and delete.
// Single-file (non-multipart) uploads are covered only for the size limit. Excludes: the browser-side compression (see tests/unit/owner-media-upload.test.ts).
import { readFile, readdir } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import encodeAvif, { init as initEncodeAvif } from "@jsquash/avif/encode.js";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { demoPhotoPreviews } from "../../workers/phase1-foundation/src/profile-ui/site/demo-photo-previews";
import { OWNER_PHOTO_MAX_BYTES } from "../../workers/phase1-foundation/src/domain/media-slots";

const migrations = resolve("infra/cloudflare/d1/migrations");
const staff = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const owner = { "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "owner@example.test",
  "x-owner-grant-revision": "3", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1",
  "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" };
const gallerySize = { width: 460, height: 264 };
const cardSize = { width: 350, height: 440 };
const windowSize = { width: 604, height: 302 };
// A gallery photo is capped at 12 KiB, but one that cannot reach the quality floor there may use the 25 KiB rescue size.
const GALLERY_RESCUE_CAP_BYTES = 25 * 1024;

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
const coverSize = { width: 780, height: 378 };

/** A JPEG's framing as the server reads it: start marker, a baseline frame header with the size, filler, end marker.
 * The server never decodes the picture, so no real scan data is needed. */
function jpegBytes(width: number, height: number, filler = 256): Uint8Array {
  const frame = [0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
  return new Uint8Array([0xff, 0xd8, ...frame, ...new Array<number>(filler).fill(0x55), 0xff, 0xd9]);
}
const jpegBlob = (bytes: Uint8Array, type = "image/jpeg") => new Blob([bytes as BlobPart], { type });

function photoForm(parts: { photo?: Blob; companion?: Blob; share?: Blob; slot?: string; preview?: string }): FormData {
  const body = new FormData();
  if (parts.photo) body.append("photo", parts.photo, "photo.avif");
  if (parts.companion) body.append("companion", parts.companion, "companion.avif");
  if (parts.share) body.append("share", parts.share, "share.jpg");
  if (parts.slot !== undefined) body.append("slot", parts.slot);
  if (parts.preview !== undefined) body.append("preview", parts.preview);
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

  it("stores a product photo's card file and its item-window file, linked as a companion", async () => {
    const card = await solidAvif(cardSize.width, cardSize.height);
    const window = await solidAvif(windowSize.width, windowSize.height);
    const response = await postMedia("nb", "np", photoForm({ photo: avifBlob(card), companion: avifBlob(window), slot: "catalog" }));

    expect(response.status).toBe(201);
    const body = await response.json() as { id: string; companionAssetId: string; contentType: string; byteLength: number };
    expect(body).toMatchObject({ contentType: "image/avif", byteLength: card.byteLength });
    expect(body.companionAssetId).toEqual(expect.any(String));
    expect(body.companionAssetId).not.toBe(body.id);

    const rows = await env.DB.prepare(`SELECT id, object_key, width, height, deleted_at FROM media_assets WHERE id IN (?, ?)`)
      .bind(body.id, body.companionAssetId).all<{ id: string; object_key: string; width: number; height: number; deleted_at: string | null }>();
    const byId = new Map((rows.results ?? []).map((row) => [row.id, row]));
    expect(byId.get(body.id)).toMatchObject({ width: cardSize.width, height: cardSize.height, deleted_at: null });
    expect(byId.get(body.companionAssetId)).toMatchObject({ width: windowSize.width, height: windowSize.height, deleted_at: null });
    for (const row of byId.values()) expect(await env.PRIVATE_MEDIA.get(row.object_key)).not.toBeNull();

    const link = await env.DB.prepare("SELECT role, rendition_asset_id FROM media_asset_renditions WHERE media_asset_id=?").bind(body.id).first();
    expect(link).toEqual({ role: "item-window", rendition_asset_id: body.companionAssetId });

    // The library lists the card file once, with its companion, and hides the companion as its own entry.
    const listed = await app.request("/owner/businesses/nb/pages/np/media", { headers: owner }, env);
    const assets = (await listed.json() as { assets: Array<{ id: string; companionAssetId: string | null }> }).assets;
    expect(assets).toEqual([expect.objectContaining({ id: body.id, companionAssetId: body.companionAssetId })]);
  });

  it("names a library photo after the item that uses it, else after the category", async () => {
    // three different sizes, so the same bytes are not stored once
    const upload = async (slot: string, width: number, height: number) =>
      (await (await postMedia("nb", "np", photoForm({ photo: avifBlob(await solidAvif(width, height)), slot }))).json() as { id: string }).id;
    const ofItem = await upload("catalog", cardSize.width, cardSize.height);
    const ofCategory = await upload("gallery", gallerySize.width, gallerySize.height);
    const unused = await upload("logo", 222, 222);
    const reference = (media: string, key: string) => env.DB.prepare("INSERT INTO page_media_references(page_id,media_asset_id,reference_key,created_at) VALUES('np',?,?,'now')").bind(media, key);
    await env.DB.batch([
      env.DB.prepare("INSERT OR IGNORE INTO page_catalogs(page_id,revision,updated_at) VALUES('np',1,'now')"),
      env.DB.prepare(`INSERT INTO catalog_products(id,page_id,product_code,title_json,options_json,position) VALUES('latte','np','latte','{"en":"Latte"}','[]',0)`),
      env.DB.prepare(`INSERT INTO catalog_categories(id,page_id,title_json,position) VALUES('coffee','np','{"en":"Coffee"}',0)`),
      reference(ofItem, "catalog:latte"), reference(ofItem, "catalog:category:coffee"), reference(ofCategory, "catalog:category:coffee"),
    ]);
    const listed = await app.request("/owner/businesses/nb/pages/np/media", { headers: owner }, env);
    const assets = (await listed.json() as { assets: Array<{ id: string; itemTitle: string | null }> }).assets;
    expect(Object.fromEntries(assets.map((asset) => [asset.id, asset.itemTitle]))).toEqual({ [ofItem]: '{"en":"Latte"}', [ofCategory]: '{"en":"Coffee"}', [unused]: null });
  });

  it("stores several photos in one request (the wizard's matched photos), each checked on its own so a bad one fails only itself", async () => {
    const card = await solidAvif(cardSize.width, cardSize.height);
    const window = await solidAvif(windowSize.width, windowSize.height);
    const gallery = await solidAvif(gallerySize.width, gallerySize.height);
    const body = new FormData();
    body.append("count", "3");
    body.append("slot_0", "catalog"); body.append("photo_0", avifBlob(card), "a.avif"); body.append("companion_0", avifBlob(window), "a-window.avif");
    body.append("slot_1", "gallery"); body.append("photo_1", avifBlob(card), "wrong-size.avif"); // a card-size file in the gallery slot
    body.append("slot_2", "gallery"); body.append("photo_2", avifBlob(gallery), "b.avif");
    const response = await app.request("/owner/businesses/nb/pages/np/media/batch", { method: "POST", headers: owner, body }, env);
    expect(response.status).toBe(200);
    const { photos } = await response.json() as { photos: Array<{ ok: boolean; id?: string; companionAssetId?: string | null; error?: string }> };
    expect(photos.map((photo) => photo.ok)).toEqual([true, false, true]);
    expect(photos[0]!.companionAssetId).toEqual(expect.any(String));
    expect(photos[1]!.error).toBe("media_dimensions_mismatch");
    expect(await mediaRowCount("np")).toBe(3); // the card, its window file and the gallery photo
    // more than the batch takes, or a missing count, is refused before anything is stored
    const tooMany = new FormData(); tooMany.append("count", "9");
    expect((await app.request("/owner/businesses/nb/pages/np/media/batch", { method: "POST", headers: owner, body: tooMany }, env)).status).toBe(400);
    expect(await mediaRowCount("np")).toBe(3);
  });

  it("stores a logo with its larger logo-view file, linked with the logo-view role", async () => {
    const logo = await solidAvif(222, 222);
    const view = await solidAvif(480, 480);
    const response = await postMedia("nb", "np", photoForm({ photo: avifBlob(logo), companion: avifBlob(view), slot: "logo" }));
    expect(response.status).toBe(201);
    const body = await response.json() as { id: string; companionAssetId: string };
    const link = await env.DB.prepare("SELECT role, rendition_asset_id FROM media_asset_renditions WHERE media_asset_id=?").bind(body.id).first();
    expect(link).toEqual({ role: "logo-view", rendition_asset_id: body.companionAssetId });
  });

  it("stores the blurred preview sent with a photo; a bad or missing one is stored empty and never fails the upload", async () => {
    const good = demoPhotoPreviews["the-bar-gallery"]!;
    const photo = avifBlob(await solidAvif(gallerySize.width, gallerySize.height));
    const preview = async (id: string) => (await env.DB.prepare("SELECT preview FROM media_assets WHERE id=?").bind(id).first<{ preview: string | null }>())?.preview;

    const bad = await postMedia("nb", "np", photoForm({ photo, slot: "gallery", preview: "data:image/png;base64,iVBORw0KGgo=" }));
    expect(bad.status).toBe(201);
    const { id } = await bad.json() as { id: string };
    expect(await preview(id)).toBeNull();

    const missing = await postMedia("nb", "np", photoForm({ photo, slot: "gallery" }));
    expect(missing.status).toBe(201);
    expect(await preview(id)).toBeNull();

    // The same photo sent again with a good preview is the same asset and gains the preview.
    const good201 = await postMedia("nb", "np", photoForm({ photo, slot: "gallery", preview: good }));
    expect(good201.status).toBe(201);
    expect((await good201.json() as { id: string }).id).toBe(id);
    expect(await preview(id)).toBe(good);

    // A new photo with a good preview stores it with the card file only, never on its companion.
    const card = await postMedia("nb", "np", photoForm({ photo: avifBlob(await solidAvif(cardSize.width, cardSize.height)), slot: "catalog",
      companion: avifBlob(await solidAvif(windowSize.width, windowSize.height)), preview: good }));
    const body = await card.json() as { id: string; companionAssetId: string };
    expect(await preview(body.id)).toBe(good);
    expect(await preview(body.companionAssetId)).toBeNull();
  });

  it("rejects a file above its slot's largest size (the rescue size) before validating it", async () => {
    const oversized = new Uint8Array(GALLERY_RESCUE_CAP_BYTES + 1);
    const response = await postMedia("nb", "np", photoForm({ photo: avifBlob(oversized), slot: "gallery" }));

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

  it("stops reading an oversized single-file body at the photo limit, for the owner upload and the staff media PUT", async () => {
    const total = OWNER_PHOTO_MAX_BYTES * 16;
    for (const [path, method, headers] of [
      ["/owner/businesses/nb/pages/np/media", "POST", owner],
      ["/admin/businesses/nb/pages/np/media", "PUT", { "x-local-test-staff": "test-admin" }],
    ] as const) {
      const chunkSize = 16 * 1024;
      let pulled = 0;
      let cancelled = false;
      const stream = new ReadableStream<Uint8Array>({
        pull(controller) {
          if (pulled >= total) { controller.close(); return; }
          pulled += chunkSize;
          controller.enqueue(new Uint8Array(chunkSize));
        },
        cancel() { cancelled = true; },
      });
      const request = new Request(`http://localhost${path}`, {
        method, headers: { ...headers, "content-type": "image/avif" }, body: stream, duplex: "half",
      } as RequestInit);
      const response = await app.request(request, undefined, env);

      expect(response.status, path).toBe(413);
      expect(await response.json()).toEqual({ error: "invalid_media_size" });
      expect(pulled, path).toBeLessThan(total);
      expect(cancelled, path).toBe(true);
    }
    expect(await mediaRowCount("np")).toBe(0);
    expect(await r2ObjectCount("")).toBe(0);
  });

  it("rejects a PNG payload or plain text labelled as AVIF", async () => {
    const png = new Uint8Array(300);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const pngResponse = await postMedia("nb", "np", photoForm({ photo: avifBlob(png), slot: "gallery" }));
    expect(pngResponse.status).toBe(415);

    const text = new TextEncoder().encode("this is not an image at all");
    const textResponse = await postMedia("nb", "np", photoForm({ photo: avifBlob(text), slot: "gallery" }));
    expect(textResponse.status).toBe(415);

    expect(await mediaRowCount("np")).toBe(0);
  });

  it("rejects a valid AVIF whose size does not match the slot", async () => {
    const wrong = await solidAvif(99, 99);
    const response = await postMedia("nb", "np", photoForm({ photo: avifBlob(wrong), slot: "gallery" }));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "media_dimensions_mismatch" });
    expect(await mediaRowCount("np")).toBe(0);
  });

  it("rejects an item-window file that is not the window size, and a companion on a slot that has none", async () => {
    const card = await solidAvif(cardSize.width, cardSize.height);
    const wrongWindow = await solidAvif(windowSize.width, windowSize.height - 2);
    const mismatched = await postMedia("nb", "np", photoForm({ photo: avifBlob(card), companion: avifBlob(wrongWindow), slot: "catalog" }));
    expect(mismatched.status).toBe(400);
    expect(await mismatched.json()).toEqual({ error: "media_dimensions_mismatch" });

    const gallery = await solidAvif(gallerySize.width, gallerySize.height);
    const unexpected = await postMedia("nb", "np", photoForm({ photo: avifBlob(gallery), companion: avifBlob(gallery), slot: "gallery" }));
    expect(unexpected.status).toBe(400);
    expect(await unexpected.json()).toEqual({ error: "unexpected_media_companion" });
    expect(await mediaRowCount("np")).toBe(0);
  });

  it("refuses a page id that belongs to another business and stores nothing", async () => {
    const photo = await solidAvif(gallerySize.width, gallerySize.height);
    const form = () => photoForm({ photo: avifBlob(photo), slot: "gallery" });

    // The route's owner authorization denies both before the domain's page_scope_not_found (404) check is reached.
    const crossPage = await postMedia("nb", "np2", form());
    expect(crossPage.status).toBe(403);

    const otherBusiness = await postMedia("nb2", "np2", form());
    expect(otherBusiness.status).toBe(403);

    expect(await mediaRowCount("np2")).toBe(0);
    expect(await r2ObjectCount("private/nb2/np2/")).toBe(0);
    expect(await r2ObjectCount("private/nb/np2/")).toBe(0);
  });

  it("deletes a product photo and its item-window file from R2 and marks both D1 rows deleted", async () => {
    const card = await solidAvif(cardSize.width, cardSize.height);
    const window = await solidAvif(windowSize.width, windowSize.height);
    const uploaded = await postMedia("nb", "np", photoForm({ photo: avifBlob(card), companion: avifBlob(window), slot: "catalog" }));
    const { id, companionAssetId } = await uploaded.json() as { id: string; companionAssetId: string };

    const removed = await app.request(`/owner/businesses/nb/pages/np/media/${id}`, { method: "DELETE", headers: owner }, env);
    expect(removed.status).toBe(204);

    const rows = await env.DB.prepare("SELECT id, object_key, deleted_at FROM media_assets WHERE id IN (?, ?)")
      .bind(id, companionAssetId).all<{ id: string; object_key: string; deleted_at: string | null }>();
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

  it("stores a gallery photo as one file with no companion, then deletes it from R2", async () => {
    const photo = await solidAvif(gallerySize.width, gallerySize.height);
    const response = await postMedia("nb", "np", photoForm({ photo: avifBlob(photo), slot: "gallery" }));

    expect(response.status).toBe(201);
    const body = await response.json() as { id: string; companionAssetId: string | null };
    expect(body.companionAssetId).toBeNull();
    expect(await r2ObjectCount("private/nb/np/")).toBe(1);

    const link = await env.DB.prepare("SELECT 1 AS linked FROM media_asset_renditions WHERE media_asset_id=?").bind(body.id).first();
    expect(link).toBeNull();

    const removed = await app.request(`/owner/businesses/nb/pages/np/media/${body.id}`, { method: "DELETE", headers: owner }, env);
    expect(removed.status).toBe(204);
    expect(await r2ObjectCount("private/nb/np/")).toBe(0);
    const row = await env.DB.prepare("SELECT deleted_at FROM media_assets WHERE id=?").bind(body.id).first<{ deleted_at: string | null }>();
    expect(row?.deleted_at).not.toBeNull();
  });

  it("refuses to delete a photo that is the business logo or cover", async () => {
    const uploaded = await postMedia("nb", "np", photoForm({ photo: avifBlob(await solidAvif(gallerySize.width, gallerySize.height)), slot: "gallery" }));
    const { id } = await uploaded.json() as { id: string };
    await env.DB.prepare(`INSERT INTO business_brand_settings (business_id, logo_media_asset_id, updated_at) VALUES ('nb', ?, '2026-12-12T00:00:00.000Z')
      ON CONFLICT(business_id) DO UPDATE SET logo_media_asset_id = excluded.logo_media_asset_id`).bind(id).run();

    // The Media library counts the logo as a use, so it offers no Delete for it.
    const library = await app.request("/owner/businesses/nb/pages/np/media", { headers: owner }, env);
    const { assets } = await library.json() as { assets: Array<{ id: string; referencesCount: number }> };
    expect(assets.find((asset) => asset.id === id)?.referencesCount).toBe(1);

    const response = await app.request(`/owner/businesses/nb/pages/np/media/${id}`, { method: "DELETE", headers: owner }, env);
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "media_still_referenced" });
    const row = await env.DB.prepare("SELECT deleted_at FROM media_assets WHERE id=?").bind(id).first<{ deleted_at: string | null }>();
    expect(row?.deleted_at).toBeNull();
  });

  it("refuses to delete an item-window file directly while it is still linked to its card file", async () => {
    const card = await solidAvif(cardSize.width, cardSize.height);
    const window = await solidAvif(windowSize.width, windowSize.height);
    const uploaded = await postMedia("nb", "np", photoForm({ photo: avifBlob(card), companion: avifBlob(window), slot: "catalog" }));
    const { companionAssetId } = await uploaded.json() as { companionAssetId: string };

    const response = await app.request(`/owner/businesses/nb/pages/np/media/${companionAssetId}`, { method: "DELETE", headers: owner }, env);
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "media_still_referenced" });
  });

  it("stores a cover's JPEG share copy, links it, hides it from the library and deletes it with the cover", async () => {
    const response = await postMedia("nb", "np", photoForm({ photo: avifBlob(await solidAvif(coverSize.width, coverSize.height)),
      share: jpegBlob(jpegBytes(1200, 630)), slot: "cover" }));
    expect(response.status).toBe(201);
    const body = await response.json() as { id: string; shareAssetId: string; companionAssetId: string | null };
    expect(body.companionAssetId).toBeNull();
    expect(body.shareAssetId).toEqual(expect.any(String));
    const share = await env.DB.prepare("SELECT content_type, width, height, object_key, deleted_at FROM media_assets WHERE id=?").bind(body.shareAssetId)
      .first<{ content_type: string; width: number; height: number; object_key: string; deleted_at: string | null }>();
    expect(share).toMatchObject({ content_type: "image/jpeg", width: 1200, height: 630, deleted_at: null });
    expect(share!.object_key).toMatch(/^private\/nb\/np\/.+\.jpg$/);
    expect(await env.PRIVATE_MEDIA.get(share!.object_key)).not.toBeNull();
    expect(await env.DB.prepare("SELECT share_asset_id FROM media_asset_share_images WHERE media_asset_id=?").bind(body.id).first())
      .toEqual({ share_asset_id: body.shareAssetId });

    const listed = await app.request("/owner/businesses/nb/pages/np/media", { headers: owner }, env);
    expect((await listed.json() as { assets: Array<{ id: string }> }).assets.map((asset) => asset.id)).toEqual([body.id]);
    // The share copy cannot be deleted on its own while its cover links it.
    const direct = await app.request(`/owner/businesses/nb/pages/np/media/${body.shareAssetId}`, { method: "DELETE", headers: owner }, env);
    expect(direct.status).toBe(409);

    const removed = await app.request(`/owner/businesses/nb/pages/np/media/${body.id}`, { method: "DELETE", headers: owner }, env);
    expect(removed.status).toBe(204);
    expect(await env.PRIVATE_MEDIA.get(share!.object_key)).toBeNull();
    const retired = await env.DB.prepare("SELECT deleted_at FROM media_assets WHERE id=?").bind(body.shareAssetId).first<{ deleted_at: string | null }>();
    expect(retired?.deleted_at).not.toBeNull();
    expect(await env.DB.prepare("SELECT 1 AS linked FROM media_asset_share_images WHERE media_asset_id=?").bind(body.id).first()).toBeNull();
  });

  it("stores a logo with both its logo-view file and its 600x600 share copy", async () => {
    const response = await postMedia("nb", "np", photoForm({ photo: avifBlob(await solidAvif(222, 222)), companion: avifBlob(await solidAvif(480, 480)),
      share: jpegBlob(jpegBytes(600, 600)), slot: "logo" }));
    expect(response.status).toBe(201);
    const body = await response.json() as { id: string; companionAssetId: string; shareAssetId: string };
    expect(await env.DB.prepare("SELECT role FROM media_asset_renditions WHERE media_asset_id=?").bind(body.id).first()).toEqual({ role: "logo-view" });
    expect(await env.DB.prepare("SELECT share_asset_id FROM media_asset_share_images WHERE media_asset_id=?").bind(body.id).first())
      .toEqual({ share_asset_id: body.shareAssetId });
  });

  it("rejects a bad share copy and stores nothing: wrong type, not a JPEG, too big, wrong size, or on a slot that has none", async () => {
    const cover = avifBlob(await solidAvif(coverSize.width, coverSize.height));
    const cases: Array<{ share: Blob; slot?: string; photo?: Blob; status: number; error: string }> = [
      { share: jpegBlob(jpegBytes(1200, 630), "image/webp"), status: 415, error: "unsupported_or_mismatched_media_type" },
      { share: jpegBlob(new TextEncoder().encode("not a jpeg at all, only text")), status: 415, error: "invalid_jpeg_image" },
      { share: jpegBlob(jpegBytes(1200, 630, 150 * 1024)), status: 413, error: "invalid_media_size" },
      { share: jpegBlob(jpegBytes(1200, 600)), status: 400, error: "media_dimensions_mismatch" },
      { share: jpegBlob(jpegBytes(1200, 630)), slot: "gallery", photo: avifBlob(await solidAvif(gallerySize.width, gallerySize.height)), status: 400, error: "unexpected_media_share" },
    ];
    for (const entry of cases) {
      const response = await postMedia("nb", "np", photoForm({ photo: entry.photo ?? cover, share: entry.share, slot: entry.slot ?? "cover" }));
      expect(response.status, entry.error).toBe(entry.status);
      expect(await response.json()).toEqual({ error: entry.error });
    }
    expect(await mediaRowCount("np")).toBe(0);
    expect(await r2ObjectCount("private/nb/np/")).toBe(0);
  });
});
