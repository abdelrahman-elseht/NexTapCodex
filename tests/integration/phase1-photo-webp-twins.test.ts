// A photo's WebP twin (owner decision 2026-12-18) through the real Worker app with Miniflare D1/R2: the owner upload (or a
// later POST /media/:assetId/webp) stores it as a private row whose source_asset_id is its AVIF file (checked against the slot's size and cap, first twin kept),
// the library hides it, publication copies it next to the AVIF as /media/<the AVIF's public id>.webp with the same
// immutable cache policy, the page offers it in <picture>, a photo without a twin keeps its plain AVIF img, and a deleted
// photo takes its twins with it. Excludes the browser encoder (tests/unit/owner-photo-pipeline.test.ts) and the scripts'
// choice (tests/unit/site-webp-twins.test.ts).
import { readFile, readdir } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import type SharpType from "sharp";
import encodeAvif, { init as initEncodeAvif } from "@jsquash/avif/encode.js";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { photoSlotByteCap } from "../../workers/phase1-foundation/src/domain/media-slots";

const sharp = createRequire(import.meta.url)("sharp") as typeof SharpType;
const migrations = resolve("infra/cloudflare/d1/migrations");
const staff = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const owner = { "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "owner@example.test",
  "x-owner-grant-revision": "3", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1",
  "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" };
const gallery = { width: 460, height: 264 };

function encoderWasm(): ArrayBuffer {
  const bytes = readFileSync(new URL("../../node_modules/@jsquash/avif/codec/enc/avif_enc.wasm", import.meta.url));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}
async function solidAvif(width: number, height: number, blue = 200): Promise<Uint8Array> {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let offset = 0; offset < data.length; offset += 4) data.set([40, 120, blue, 255], offset);
  return new Uint8Array(await encodeAvif({ data, width, height, colorSpace: "srgb" } as ImageData,
    { quality: 50, speed: 10, qualityAlpha: -1, bitDepth: 8, subsample: 2, enableSharpYUV: true }));
}
async function solidWebp(width: number, height: number, quality = 50, noise = false): Promise<Uint8Array> {
  const raw = Buffer.alloc(width * height * 3);
  for (let index = 0; index < raw.length; index += 3) raw.set(noise ? [Math.random() * 255, Math.random() * 255, Math.random() * 255] : [40, 120, 200 - quality], index);
  return new Uint8Array(await sharp(raw, { raw: { width, height, channels: 3 } }).webp({ quality }).toBuffer());
}
const blob = (bytes: Uint8Array, type: string) => new Blob([bytes as BlobPart], { type });

describe("WebP twins of owner photos", () => {
  let miniflare: Miniflare;
  let env: Env;

  beforeAll(async () => { await initEncodeAvif({ wasmBinary: encoderWasm() } as never); });

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "photo-webp-twins" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    const DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    await DB.prepare("INSERT INTO staff_identities(subject,role,active,created_at,updated_at) VALUES ('test-admin','administrator',1,'now','now')").run();
    await DB.prepare("INSERT INTO staff_slug_capabilities (subject, granted_by, granted_at) VALUES ('test-admin', 'test-admin', 'now')").run();
    const publicFolder = new URL("../../workers/phase1-foundation/public", import.meta.url);
    env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"],
      PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
      ASSETS: { fetch: async (input: string) => {
        try { return new Response(await readFile(new URL(`.${new URL(input).pathname}`, `${publicFolder.href}/`))); }
        catch { return new Response("missing", { status: 404 }); }
      } } as unknown as Env["ASSETS"],
      OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience" };
    await app.request("/admin/businesses", { method: "POST", headers: staff, body: JSON.stringify({ businessId: "nb", name: "nb", imagePlanTier: "T2" }) }, env);
    await app.request("/admin/businesses/nb/pages", { method: "POST", headers: staff, body: JSON.stringify({ pageId: "np", title: "Main", slug: "main", language: "en",
      templateId: "profile-default", initialProfile: { ...northsideDemoProfile, gallery: [] } }) }, env);
    await DB.batch([
      DB.prepare(`INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES ('oi','https://owner.cloudflareaccess.com','owner-subject','owner@example.test','owner@example.test','now','now')`),
      DB.prepare(`INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at)
        VALUES ('om','oi','nb','owner',3,'now','now')`),
    ]);
  });

  afterEach(async () => miniflare?.dispose());

  const post = (parts: Record<string, Blob | string>) => {
    const body = new FormData();
    for (const [name, value] of Object.entries(parts)) {
      if (typeof value === "string") body.append(name, value); else body.append(name, value, `${name}.${value.type.split("/")[1]}`);
    }
    return app.request("/owner/businesses/nb/pages/np/media", { method: "POST", headers: owner, body }, env);
  };
  const twinOf = (id: string) => env.DB.prepare(`SELECT id, content_type, width, height, object_key, deleted_at FROM media_assets
    WHERE source_asset_id = ? AND privacy = 'private'`).bind(id).all<{ id: string; content_type: string; width: number; height: number; object_key: string; deleted_at: string | null }>()
    .then((result) => result.results ?? []);

  it("stores a twin per AVIF file, linked by source_asset_id, hidden from the library, and keeps the first twin", async () => {
    const card = await solidAvif(350, 440);
    const window = await solidAvif(604, 302);
    const response = await post({ slot: "catalog", photo: blob(card, "image/avif"), photoWebp: blob(await solidWebp(350, 440), "image/webp"),
      companion: blob(window, "image/avif"), companionWebp: blob(await solidWebp(604, 302), "image/webp") });
    expect(response.status).toBe(201);
    const { id, companionAssetId } = await response.json() as { id: string; companionAssetId: string };
    const [photoTwin] = await twinOf(id);
    const [windowTwin] = await twinOf(companionAssetId);
    expect(photoTwin).toMatchObject({ content_type: "image/webp", width: 350, height: 440, deleted_at: null });
    expect(windowTwin).toMatchObject({ content_type: "image/webp", width: 604, height: 302, deleted_at: null });
    expect(await env.PRIVATE_MEDIA.head(photoTwin!.object_key)).not.toBeNull();

    const listed = await app.request("/owner/businesses/nb/pages/np/media", { headers: owner }, env);
    expect((await listed.json() as { assets: Array<{ id: string }> }).assets.map((asset) => asset.id)).toEqual([id]);

    // The same AVIF again with another browser's WebP: the first twin stays (its public address is cached for a year).
    const again = await post({ slot: "catalog", photo: blob(card, "image/avif"), photoWebp: blob(await solidWebp(350, 440, 70), "image/webp"),
      companion: blob(window, "image/avif") });
    expect((await again.json() as { id: string }).id).toBe(id);
    expect((await twinOf(id)).map((row) => row.id)).toEqual([photoTwin!.id]);
  });

  // Owner decision 2026-12-18: the browser makes the twins after the AVIF upload has been sent, so they arrive in their own
  // requests (POST /media/:assetId/webp, raw image/webp, ?slot=) and must pass the same checks as a twin sent with its AVIF.
  it("stores a twin sent after its AVIF, with the same checks, and keeps the first one", async () => {
    const response = await post({ slot: "catalog", photo: blob(await solidAvif(350, 440), "image/avif"), companion: blob(await solidAvif(604, 302), "image/avif") });
    expect(response.status).toBe(201);
    const { id, companionAssetId } = await response.json() as { id: string; companionAssetId: string };
    expect(await twinOf(id)).toEqual([]);
    const later = (assetId: string, slot: string, bytes: Uint8Array, type = "image/webp") => app.request(
      `/owner/businesses/nb/pages/np/media/${encodeURIComponent(assetId)}/webp?slot=${slot}`,
      { method: "POST", headers: { ...owner, "content-type": type }, body: bytes as BodyInit }, env);
    const count = async () => (await env.DB.prepare("SELECT COUNT(*) AS count FROM media_assets WHERE page_id='np'").first<{ count: number }>())?.count;
    const before = await count();
    const refusals: Array<[Response | Promise<Response>, number, string]> = [
      [later(id, "catalog", await solidWebp(350, 400)), 400, "media_dimensions_mismatch"],
      [later(id, "gallery", await solidWebp(460, 264)), 400, "media_dimensions_mismatch"],
      [later(id, "catalog", await solidWebp(350, 440, 100, true)), 413, "invalid_media_size"],
      [later(id, "catalog", await solidAvif(350, 440), "image/avif"), 415, "unsupported_or_mismatched_media_type"],
      [later(id, "poster", await solidWebp(350, 440)), 400, "unsupported_media_slot"],
      [later("original_nb_np_missing", "catalog", await solidWebp(350, 440)), 404, "media_not_found"],
    ];
    for (const [sent, status, error] of refusals) {
      const refused = await sent;
      expect([refused.status, await refused.json()]).toEqual([status, { error }]);
    }
    expect(await count()).toBe(before);

    const photoTwin = await later(id, "catalog", await solidWebp(350, 440));
    expect(photoTwin.status).toBe(201);
    const stored = await photoTwin.json() as { id: string; contentType: string };
    expect(stored.contentType).toBe("image/webp");
    expect((await later(companionAssetId, "item-window", await solidWebp(604, 302))).status).toBe(201);
    expect(await twinOf(id)).toEqual([expect.objectContaining({ id: stored.id, content_type: "image/webp", width: 350, height: 440, deleted_at: null })]);
    expect(await twinOf(companionAssetId)).toEqual([expect.objectContaining({ width: 604, height: 302 })]);
    // A second browser's twin of the same file: the first is kept. A twin is never the main file of another twin.
    expect((await (await later(id, "catalog", await solidWebp(350, 440, 70))).json() as { id: string }).id).toBe(stored.id);
    expect((await later(stored.id, "catalog", await solidWebp(350, 440))).status).toBe(404);
    // A WebP slot file has no twin.
    const webpPhoto = await post({ slot: "gallery", photo: blob(await solidWebp(gallery.width, gallery.height), "image/webp") });
    const refused = await later((await webpPhoto.json() as { id: string }).id, "gallery", await solidWebp(gallery.width, gallery.height));
    expect([refused.status, await refused.json()]).toEqual([400, { error: "unexpected_media_fallback" }]);
    const listed = await app.request("/owner/businesses/nb/pages/np/media", { headers: owner }, env);
    expect((await listed.json() as { assets: Array<{ id: string }> }).assets.map((asset) => asset.id)).toContain(id);
    expect((await (await app.request("/owner/businesses/nb/pages/np/media", { headers: owner }, env)).json() as { assets: Array<{ id: string }> }).assets
      .map((asset) => asset.id)).not.toContain(stored.id);
  });

  it("refuses a twin off its slot's size, over the slot's cap, of another type, or next to a WebP file, before storing anything", async () => {
    const photo = blob(await solidAvif(gallery.width, gallery.height), "image/avif");
    const cases: Array<[Record<string, Blob | string>, number, string]> = [
      [{ slot: "gallery", photo, photoWebp: blob(await solidWebp(460, 260), "image/webp") }, 400, "media_dimensions_mismatch"],
      [{ slot: "gallery", photo, photoWebp: blob(await solidWebp(gallery.width, gallery.height, 100, true), "image/webp") }, 413, "invalid_media_size"],
      [{ slot: "gallery", photo, photoWebp: blob(await solidAvif(gallery.width, gallery.height), "image/avif") }, 415, "unsupported_or_mismatched_media_type"],
      [{ slot: "gallery", photo: blob(await solidWebp(gallery.width, gallery.height), "image/webp"), photoWebp: blob(await solidWebp(gallery.width, gallery.height), "image/webp") }, 400, "unexpected_media_fallback"],
      [{ slot: "gallery", photo, companionWebp: blob(await solidWebp(gallery.width, gallery.height), "image/webp") }, 400, "unexpected_media_companion"],
    ];
    expect((cases[1]![0].photoWebp as Blob).size).toBeGreaterThan(photoSlotByteCap("gallery"));
    for (const [parts, status, error] of cases) {
      const response = await post(parts);
      expect([response.status, await response.json()]).toEqual([status, { error }]);
    }
    const rows = await env.DB.prepare("SELECT COUNT(*) AS count FROM media_assets WHERE page_id='np'").first<{ count: number }>();
    expect(rows?.count).toBe(0);
  });

  it("publishes the twin next to its AVIF, offers both in <picture>, and leaves a photo without a twin as it was", async () => {
    const upload = async (blue: number, twin: boolean) => {
      const parts: Record<string, Blob | string> = { slot: "gallery", photo: blob(await solidAvif(gallery.width, gallery.height, blue), "image/avif") };
      if (twin) parts.photoWebp = blob(await solidWebp(gallery.width, gallery.height), "image/webp");
      const response = await post(parts);
      expect(response.status).toBe(201);
      return (await response.json() as { id: string }).id;
    };
    const twinned = await upload(200, true);
    const older = await upload(100, false);
    const draft = await app.request("/admin/businesses/nb/pages/np/sections/profile-view", { method: "PUT", headers: staff, body: JSON.stringify({ expectedRevision: 1,
      content: { ...northsideDemoProfile, gallery: [{ src: "", alt: "New", mediaAssetId: twinned }, { src: "", alt: "Old", mediaAssetId: older }] } }) }, env);
    expect(draft.status).toBe(200);
    const published = await app.request("/admin/businesses/nb/pages/np/publish", { method: "POST", headers: staff,
      body: JSON.stringify({ expectedDraftRevision: 2, operationId: "twins", idempotencyKey: "twins" }) }, env);
    expect(published.status).toBe(200);
    const html = await (await env.PUBLIC_OUTPUT.get((await published.json() as { htmlKey: string }).htmlKey))!.text();

    const publicId = (id: string) => [...html.matchAll(/\/media\/([A-Za-z0-9_%.-]+)\.avif/g)].map((match) => match[1]!).find((name) => name.includes(encodeURIComponent(encodeURIComponent(id))))!;
    const newId = publicId(twinned);
    const oldId = publicId(older);
    expect(html).toContain(`<picture><source type="image/avif" srcset="/media/${newId}.avif"><img class="product-photo" data-part="image" src="/media/${newId}.webp"`);
    expect(html).toContain(`<img class="product-photo" data-part="image" src="/media/${oldId}.avif"`);
    expect(html).not.toContain(`${oldId}.webp`);

    // Both files of the twinned photo are on the static host under one name, each immutable with its own type.
    const key = (name: string) => `media/${decodeURIComponent(name)}`;
    const avif = await env.PUBLIC_OUTPUT.head(`${key(newId)}.avif`);
    const webp = await env.PUBLIC_OUTPUT.head(`${key(newId)}.webp`);
    for (const [object, type] of [[avif, "image/avif"], [webp, "image/webp"]] as const) {
      expect(object?.httpMetadata).toMatchObject({ contentType: type, cacheControl: "public, max-age=31536000, immutable" });
    }
    expect(await env.PUBLIC_OUTPUT.head(`${key(oldId)}.webp`)).toBeNull();
    const [twin] = await twinOf(twinned);
    const derivative = await env.DB.prepare(`SELECT m.content_type, m.media_role FROM media_assets m JOIN publication_media p ON p.media_asset_id = m.id
      WHERE m.source_asset_id = ? AND m.privacy = 'public'`).bind(twin!.id).first();
    expect(derivative).toEqual({ content_type: "image/webp", media_role: "derivative" });
  });

  it("retires a photo's twins, and its companion's, when the photo is deleted", async () => {
    const response = await post({ slot: "logo", photo: blob(await solidAvif(222, 222), "image/avif"), photoWebp: blob(await solidWebp(222, 222), "image/webp"),
      companion: blob(await solidAvif(480, 480), "image/avif"), companionWebp: blob(await solidWebp(480, 480), "image/webp") });
    const { id, companionAssetId } = await response.json() as { id: string; companionAssetId: string };
    const twins = [...await twinOf(id), ...await twinOf(companionAssetId)];
    expect(twins).toHaveLength(2);
    expect((await app.request(`/owner/businesses/nb/pages/np/media/${id}`, { method: "DELETE", headers: owner }, env)).status).toBe(204);
    for (const twin of [...await twinOf(id), ...await twinOf(companionAssetId)]) {
      expect(twin.deleted_at).not.toBeNull();
      expect(await env.PRIVATE_MEDIA.head(twin.object_key)).toBeNull();
    }
  });
});
