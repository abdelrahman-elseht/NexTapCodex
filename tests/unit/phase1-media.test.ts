import { describe, expect, it, vi } from "vitest";
import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import { Hono } from "hono";
import { deletePrivateMedia, uploadOwnerPhoto, uploadPrivateMedia } from "../../workers/phase1-foundation/src/domain/media";
import { DomainError } from "../../workers/phase1-foundation/src/domain/errors";
import { OWNER_PHOTO_MAX_BYTES, SHARE_IMAGE_MAX_BYTES, SHARE_IMAGE_PIXELS } from "../../workers/phase1-foundation/src/domain/media-slots";
import { validateShareJpeg } from "../../workers/phase1-foundation/src/domain/image-processing";
import { shareSourceRect } from "../../workers/phase1-foundation/src/browser-media/share-image";
import ownerRoutes from "../../workers/phase1-foundation/src/routes/owner";
import { opaqueAvif } from "../fixtures/phase1-d1/avif-fixtures";

vi.mock(import("../../workers/phase1-foundation/src/security/identity"), async (load) => ({
  ...await load(),
  authenticateOwner: async (context, next) => {
    context.set("ownerActor", { identityId: "staff-1", subject: "owner", issuer: "test", email: "owner@example.test" });
    await next();
  },
}));
vi.mock(import("../../workers/phase1-foundation/src/routes/owner-route-helpers"), async (load) => ({
  ...await load(),
  authorizeOwnerRoute: async () => null,
}));

const validAvif = Uint8Array.from(atob(opaqueAvif), (character) => character.charCodeAt(0));
const validWebp = Uint8Array.from([..."RIFF"].map((char) => char.charCodeAt(0)).concat([18,0,0,0,...[..."WEBP"].map((char)=>char.charCodeAt(0)),...[..."VP8L"].map((char)=>char.charCodeAt(0)),5,0,0,0,0x2f,2,0x40,0,0,0]));

function mediaEnv(pageExists = true) {
  const stored = new Map<string, Uint8Array>();
  const metadata = new Map<string, Record<string, unknown>>();
  const first = vi.fn(async (query: string, values: unknown[]): Promise<Record<string, unknown> | null> => {
    if (query.includes("FROM business_pages") && pageExists) return { id: "page-1" };
    const media = [...metadata.values()].find((row) => row.object_key && values.includes(row.object_key));
    return media ?? null;
  });
  const run = vi.fn(async (query: string, values: unknown[]) => {
    if (query.includes("INSERT INTO media_assets")) {
      const [id, business_id, page_id, object_key, content_type, byte_length, sha256, created_at, width, height] = values;
      metadata.set(String(id), { id, business_id, page_id, privacy: "private", media_role: "original", object_key,
        content_type, byte_length, sha256, created_at, width, height, deleted_at: null });
    }
    if (query.includes("UPDATE media_assets SET deleted_at")) {
      const row = metadata.get(String(values[1]));
      if (row) row.deleted_at = values[0];
    }
    return { success: true, meta: { changes: 1 } };
  });
  const db = {
    prepare: vi.fn((query: string) => {
      let values: unknown[] = [];
      const statement = {
        bind(...bound: unknown[]) { values = bound; return statement; },
        first: () => first(query, values),
        run: () => run(query, values),
        all: async () => ({ results: [] }),
      };
      return statement;
    }),
  } as unknown as D1Database;
  const bucket = {
    put: vi.fn(async (key: string, value: Uint8Array) => { stored.set(key, value); }),
    get: vi.fn(async (key: string) => {
      const value = stored.get(key);
      return value ? { arrayBuffer: async () => value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength) } : null;
    }),
    delete: vi.fn(async (key: string) => { stored.delete(key); }),
  } as unknown as R2Bucket;
  return { env: { DB: db, PRIVATE_MEDIA: bucket }, bucket, db, first, run, stored, metadata };
}

const scope = { actorId: "staff-1", businessId: "biz-1", pageId: "page-1" };
const imageInput = { bytes: validAvif, contentType: "image/avif" };

describe("private AVIF media service", () => {
  it.each([
    { type: "image/avif", size: OWNER_PHOTO_MAX_BYTES + 1, status: 413, error: "invalid_media_size" },
    { type: "image/png", size: 100, status: 415, error: "unsupported_or_mismatched_media_type" },
    { type: "image/avif", size: validAvif.byteLength, status: 400, error: "media_dimensions_mismatch" },
  ])("rejects bad multipart photo uploads with HTTP $status", async ({ type, size, status, error }) => {
    const { env, bucket } = mediaEnv();
    const app = new Hono();
    app.onError((err, context) => {
      if (!(err instanceof DomainError)) throw err;
      return context.json({ error: err.code }, err.status === 413 ? 413 : err.status === 415 ? 415 : 400);
    });
    app.route("/", ownerRoutes);
    const body = new FormData();
    body.set("slot", "logo");
    body.set("photo", new Blob([size === validAvif.byteLength ? validAvif : new Uint8Array(size)], { type }), "logo.avif");
    const response = await app.request("/owner/businesses/biz-1/pages/page-1/media", { method: "POST", body }, env);
    expect(response.status).toBe(status);
    await expect(response.json()).resolves.toEqual({ error });
    expect(bucket.put).not.toHaveBeenCalled();
  });

  it("persists verified WebP bytes under a WebP key with WebP MIME metadata", async () => {
    const fixture = mediaEnv();
    const image = await uploadPrivateMedia(fixture.env, scope, { bytes: validWebp, contentType: "image/webp" });
    expect(image).toMatchObject({ contentType: "image/webp", width: 3, height: 2 });
    expect(image.objectKey).toMatch(/^private\/biz-1\/page-1\/[a-f0-9]{64}\.webp$/);
    expect(fixture.metadata.get(image.id)).toMatchObject({ content_type: "image/webp" });
    expect(fixture.bucket.put).toHaveBeenCalledWith(image.objectKey, validWebp, expect.objectContaining({ httpMetadata: expect.objectContaining({ contentType: "image/webp", cacheControl: "private, no-store" }) }));
  });
  it("rejects a page outside the requested business/page scope before writing", async () => {
    const fixture = mediaEnv(false);
    await expect(uploadPrivateMedia(fixture.env, scope, imageInput)).rejects.toMatchObject({ code: "page_scope_not_found" });
    expect(fixture.bucket.put).not.toHaveBeenCalled();
  });

  it("validates AVIF bytes, verifies the private object and reuses an identical upload", async () => {
    const fixture = mediaEnv();
    const first = await uploadPrivateMedia(fixture.env, scope, imageInput);
    const second = await uploadPrivateMedia(fixture.env, scope, imageInput);
    expect(first).toMatchObject({ contentType: "image/avif", width: 3, height: 2 });
    expect(first.objectKey).toMatch(/^private\/biz-1\/page-1\/[a-f0-9]{64}\.avif$/);
    expect(second.objectKey).toBe(first.objectKey);
    expect(fixture.bucket.put).toHaveBeenCalledTimes(1);
    expect(fixture.bucket.get).toHaveBeenCalled();
  });

  it("rejects spoofed or structurally invalid image payloads", async () => {
    const fixture = mediaEnv();
    await expect(uploadPrivateMedia(fixture.env, scope, { bytes: validAvif, contentType: "image/png" }))
      .rejects.toMatchObject({ code: "unsupported_or_mismatched_media_type" });
    await expect(uploadPrivateMedia(fixture.env, scope, { bytes: new Uint8Array(0), contentType: "image/avif" }))
      .rejects.toMatchObject({ code: "invalid_media_size" });
    await expect(uploadPrivateMedia(fixture.env, scope, { bytes: new Uint8Array(64), contentType: "image/avif" }))
      .rejects.toMatchObject({ code: "invalid_avif_image" });
    await expect(uploadPrivateMedia(fixture.env, scope, { bytes: new Uint8Array(OWNER_PHOTO_MAX_BYTES + 1), contentType: "image/avif" }))
      .rejects.toMatchObject({ code: "invalid_media_size" });
    expect(fixture.bucket.put).not.toHaveBeenCalled();
  });

  it("validates slot photo MIME, per-slot byte cap, exact slot size and companion rules at the server boundary", async () => {
    const fixture = mediaEnv();
    await expect(uploadOwnerPhoto(fixture.env, scope, { slot: "logo", photo: { bytes: validAvif, contentType: "image/png" } }))
      .rejects.toMatchObject({ code: "unsupported_or_mismatched_media_type" });
    // A logo above its 12 KiB cap is accepted up to the 25 KiB rescue size (for a logo that cannot reach the quality floor), never above it.
    await expect(uploadOwnerPhoto(fixture.env, scope, { slot: "logo", photo: { bytes: new Uint8Array(25 * 1024 + 1), contentType: "image/avif" } }))
      .rejects.toMatchObject({ code: "invalid_media_size" });
    await expect(uploadOwnerPhoto(fixture.env, scope, { slot: "logo", photo: imageInput }))
      .rejects.toMatchObject({ code: "media_dimensions_mismatch" });
    await expect(uploadOwnerPhoto(fixture.env, scope, { slot: "logo", photo: imageInput, companion: { bytes: validAvif, contentType: "image/png" } }))
      .rejects.toMatchObject({ code: "unsupported_or_mismatched_media_type" });
    await expect(uploadOwnerPhoto(fixture.env, scope, { slot: "gallery", photo: imageInput, companion: imageInput }))
      .rejects.toMatchObject({ code: "unexpected_media_companion" });
    // A companion slot is never uploaded on its own.
    await expect(uploadOwnerPhoto(fixture.env, scope, { slot: "item-window", photo: imageInput }))
      .rejects.toMatchObject({ code: "unsupported_media_slot" });
    await expect(uploadOwnerPhoto(fixture.env, scope, { slot: "top-pick", photo: imageInput }))
      .rejects.toMatchObject({ code: "unsupported_media_slot" });
    expect(fixture.bucket.put).not.toHaveBeenCalled();
  });

  it("tombstones only private originals after their references have been removed", async () => {
    const fixture = mediaEnv();
    fixture.first.mockResolvedValueOnce({ id: "media-1", business_id: "biz-1", page_id: "page-1", privacy: "private",
      media_role: "original", object_key: "private/biz-1/page-1/hash", deleted_at: null });
    fixture.first.mockResolvedValueOnce(null);
    await deletePrivateMedia(fixture.env, scope, "media-1");
    expect(fixture.bucket.delete).toHaveBeenCalledWith("private/biz-1/page-1/hash");

    fixture.first.mockResolvedValueOnce({ id: "media-2", business_id: "biz-1", page_id: "page-1", privacy: "public",
      media_role: "derivative", object_key: "public/biz-1/page-1/hash", deleted_at: null });
    await expect(deletePrivateMedia(fixture.env, scope, "media-2")).rejects.toMatchObject({ code: "media_scope_mismatch" });
  });
});

describe("cover and logo JPEG share copy", () => {
  // SOI, an APP0 segment, a frame header (SOF0 baseline or SOF2 progressive) with the size, filler, EOI.
  const jpeg = (width: number, height: number, sof = 0xc0) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46,
    0xff, sof, 0x00, 0x11, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0x55, 0x55, 0xff, 0xd9]);

  it("reads the real size of a baseline or progressive JPEG and hashes it", async () => {
    for (const sof of [0xc0, 0xc2]) {
      const image = await validateShareJpeg({ bytes: jpeg(1200, 630, sof), declaredContentType: "image/jpeg" }, SHARE_IMAGE_MAX_BYTES);
      expect(image).toMatchObject({ contentType: "image/jpeg", width: 1200, height: 630, sha256: expect.stringMatching(/^[a-f0-9]{64}$/) });
    }
  });

  it("rejects another declared type, a missing end marker, no frame header, an empty file and one over the cap", async () => {
    const bytes = jpeg(600, 600);
    await expect(validateShareJpeg({ bytes, declaredContentType: "image/png" }, SHARE_IMAGE_MAX_BYTES)).rejects.toMatchObject({ code: "unsupported_or_mismatched_media_type" });
    await expect(validateShareJpeg({ bytes: bytes.subarray(0, -2), declaredContentType: "image/jpeg" }, SHARE_IMAGE_MAX_BYTES)).rejects.toMatchObject({ code: "invalid_jpeg_image" });
    await expect(validateShareJpeg({ bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2, 0, 0, 0xff, 0xd9]), declaredContentType: "image/jpeg" }, SHARE_IMAGE_MAX_BYTES)).rejects.toMatchObject({ code: "invalid_jpeg_image" });
    await expect(validateShareJpeg({ bytes: new Uint8Array(), declaredContentType: "image/jpeg" }, SHARE_IMAGE_MAX_BYTES)).rejects.toMatchObject({ code: "invalid_media_size" });
    await expect(validateShareJpeg({ bytes, declaredContentType: "image/jpeg" }, bytes.byteLength - 1)).rejects.toMatchObject({ code: "invalid_media_size" });
  });

  it("cuts the share box from the owner's crop at the share shape, centred and inside the photo", () => {
    // A 2000x1000 photo with the cover crop over its full width: the 1200x630 box trims the sides.
    const cover = shareSourceRect({ width: 2000, height: 1000 }, SHARE_IMAGE_PIXELS.cover, { x: 0, y: 0.1, w: 1, h: 0.8 });
    expect(cover.h).toBeCloseTo(800);
    expect(cover.w / cover.h).toBeCloseTo(1200 / 630);
    expect(cover.x).toBeCloseTo((2000 - cover.w) / 2);
    expect(cover.y).toBeCloseTo(100);
    // A logo with no crop: the photo's centre square.
    expect(shareSourceRect({ width: 900, height: 600 }, SHARE_IMAGE_PIXELS.logo)).toEqual({ x: 150, y: 0, w: 600, h: 600 });
  });
});
