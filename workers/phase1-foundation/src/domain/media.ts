import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { sha256Hex } from "./digests";
import { COUNTED_IMAGE_SQL, getEntitlements } from "./entitlements";
import { validateCompressedImage, validateShareJpeg, type VerifiedImage } from "./image-processing";
import { validMediaPreview } from "./media-preview";
import { verifyR2Object } from "./operations";
import { mediaFileExtension } from "./public-static-host";
import { OWNER_PHOTO_MAX_BYTES, PHOTO_SLOT_PIXELS, SHARE_IMAGE_MAX_BYTES, companionSlotOf, isCompanionSlot, isPhotoSlot, photoSlotByteCap, photoSlotRescueCap, shareImageSizeOf, type PhotoSlot } from "./media-slots";

export interface MediaScope {
  actorId: string;
  businessId: string;
  pageId: string;
}

export interface MediaAsset {
  id: string;
  businessId: string;
  pageId: string;
  objectKey: string;
  /** image/jpeg only for a cover's or logo's share copy (media_asset_share_images). */
  contentType: "image/avif" | "image/webp" | "image/jpeg";
  byteLength: number;
  width: number;
  height: number;
  sha256: string;
}

interface MediaEnvironment {
  DB: D1Database;
  PRIVATE_MEDIA: R2Bucket;
}

interface MediaRow {
  id: string;
  business_id: string;
  page_id: string;
  privacy: string;
  media_role: string;
  object_key: string;
  content_type: string;
  byte_length: number;
  sha256: string;
  width: number | null;
  height: number | null;
  deleted_at: string | null;
  preview?: string | null;
}

export async function uploadPrivateMedia(
  env: MediaEnvironment,
  scope: MediaScope,
  input: { bytes: Uint8Array; contentType: string },
): Promise<MediaAsset> {
  assertScope(scope);
  const image = await validatePrivatePhoto(input);
  return storePrivateMedia(env, scope, image);
}

function validatePrivatePhoto(input: { bytes: Uint8Array; contentType: string }) {
  return validateCompressedImage({ bytes: input.bytes, declaredContentType: input.contentType }, { maxUploadBytes: OWNER_PHOTO_MAX_BYTES });
}

async function storePrivateMedia(
  env: MediaEnvironment,
  scope: MediaScope,
  image: VerifiedImage,
  pairKey?: string,
  preview?: string | null,
  /** Only for a WebP twin: the AVIF file it is the twin of (see storeWebpTwin). */
  sourceAssetId?: string,
): Promise<MediaAsset> {
  const page = await env.DB.prepare(`SELECT id FROM business_pages WHERE id = ? AND business_id = ? AND deleted_at IS NULL`)
    .bind(scope.pageId, scope.businessId).first<{ id: string }>();
  if (!page) throw new DomainError("page_scope_not_found", 404);
  const extension = mediaFileExtension(image.contentType);
  const objectName = pairKey ? `${pairKey}-${image.sha256}` : image.sha256;
  const objectKey = `private/${scope.businessId}/${scope.pageId}/${objectName}.${extension}`;
  const assetId = scopedMediaId("original", scope, objectName);
  const existing = await env.DB.prepare(`SELECT id, business_id, page_id, privacy, media_role, object_key,
    content_type, byte_length, sha256, width, height, deleted_at, preview FROM media_assets
    WHERE business_id = ? AND page_id = ? AND object_key = ?`)
    .bind(scope.businessId, scope.pageId, objectKey).first<MediaRow>();

  if (existing && existing.deleted_at === null) {
    const checked = await verifyR2Object(env.PRIVATE_MEDIA, existing.object_key, {
      sha256: existing.sha256, byteLength: existing.byte_length,
    });
    if (!checked.matches) throw new DomainError("media_object_integrity_failed", 502);
    // The same photo uploaded again by a browser that made a preview gives an older photo its preview.
    if (preview && !existing.preview) await env.DB.prepare(`UPDATE media_assets SET preview = ? WHERE id = ? AND preview IS NULL`).bind(preview, existing.id).run();
    return toAsset(existing);
  }

  const priorObject = await env.PRIVATE_MEDIA.get(objectKey);
  if (priorObject) {
    const checked = await verifyR2Object(env.PRIVATE_MEDIA, objectKey, {
      sha256: image.sha256, byteLength: image.byteLength,
    });
    if (!checked.matches) throw new DomainError("media_object_integrity_failed", 502);
  } else {
    await env.PRIVATE_MEDIA.put(objectKey, image.bytes, {
      httpMetadata: { contentType: image.contentType, cacheControl: "private, no-store" },
    customMetadata: { businessId: scope.businessId, pageId: scope.pageId, sha256: image.sha256, contentType: image.contentType },
    });
    const checked = await verifyR2Object(env.PRIVATE_MEDIA, objectKey, {
      sha256: image.sha256, byteLength: image.byteLength,
    });
    if (!checked.matches) throw new DomainError("media_object_integrity_failed", 502);
  }

  const now = new Date().toISOString();
  const result = existing
    ? await env.DB.prepare(`UPDATE media_assets SET deleted_at = NULL, content_type = ?, byte_length = ?,
        width = ?, height = ?, created_at = ?, preview = ? WHERE id = ? AND deleted_at IS NOT NULL`)
      .bind(image.contentType, image.byteLength, image.width, image.height, now, preview ?? null, existing.id).run()
    : await env.DB.prepare(`INSERT INTO media_assets
        (id, business_id, page_id, privacy, media_role, object_key, content_type, byte_length, sha256, created_at, width, height, preview, source_asset_id)
        VALUES (?, ?, ?, 'private', 'original', ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(assetId, scope.businessId, scope.pageId, objectKey, image.contentType, image.byteLength, image.sha256, now, image.width, image.height, preview ?? null, sourceAssetId ?? null).run();
  if (!result.success || result.meta.changes !== 1) {
    const concurrent = await env.DB.prepare(`SELECT id, business_id, page_id, privacy, media_role, object_key,
      content_type, byte_length, sha256, width, height, deleted_at FROM media_assets
      WHERE business_id = ? AND page_id = ? AND object_key = ? AND deleted_at IS NULL`)
      .bind(scope.businessId, scope.pageId, objectKey).first<MediaRow>();
    if (!concurrent) throw new DomainError("media_metadata_write_failed", 503);
    const checked = await verifyR2Object(env.PRIVATE_MEDIA, concurrent.object_key, {
      sha256: concurrent.sha256, byteLength: concurrent.byte_length,
    });
    if (!checked.matches) throw new DomainError("media_object_integrity_failed", 502);
    return toAsset(concurrent);
  }
  return {
    id: existing?.id ?? assetId, businessId: scope.businessId, pageId: scope.pageId, objectKey,
    contentType: image.contentType, byteLength: image.byteLength, width: image.width,
    height: image.height, sha256: image.sha256,
  };
}

/** Stores one owner photo for a slot, checked against the slot's exact size and byte cap. A product photo (slot "catalog")
 * or a logo may bring its companion file (item-window or logo-view), which is stored too and linked to the slot file
 * (media_asset_renditions, the role is the companion slot). A cover or a logo may also bring its JPEG share copy for link
 * previews (SHARE_IMAGE_PIXELS, at most SHARE_IMAGE_MAX_BYTES), linked in media_asset_share_images. An AVIF photo and an
 * AVIF companion may each bring their WebP twin (storeWebpTwin), for guests whose phones cannot show AVIF. Every file is checked
 * before any is stored. */
export async function uploadOwnerPhoto(
  env: MediaEnvironment,
  scope: MediaScope,
  input: { photo: UploadFile; companion?: UploadFile; share?: UploadFile; slot: string; /** The browser's blurred preview of the photo (not its companion); stored only when it passes validMediaPreview. */ preview?: unknown;
    /** WebP twins of the photo and of its companion (owner decision 2026-12-18): same size, at most the slot's cap, only next to an AVIF file. */
    photoWebp?: UploadFile; companionWebp?: UploadFile },
): Promise<{ photo: MediaAsset; companion?: MediaAsset; share?: MediaAsset; photoWebp?: MediaAsset; companionWebp?: MediaAsset }> {
  assertScope(scope);
  if (!isPhotoSlot(input.slot) || isCompanionSlot(input.slot)) throw new DomainError("unsupported_media_slot", 400);
  const slot = input.slot;
  const companionSlot = companionSlotOf(slot);
  if (input.companion && !companionSlot) throw new DomainError("unexpected_media_companion", 400);
  const shareSize = shareImageSizeOf(slot);
  if (input.share && !shareSize) throw new DomainError("unexpected_media_share", 400);
  const files = [{ file: input.photo, slot }, ...(input.companion && companionSlot ? [{ file: input.companion, slot: companionSlot }] : [])];
  if (files.some(({ file }) => !(file.contentType === "image/avif" || file.contentType === "image/webp"))) {
    throw new DomainError("unsupported_or_mismatched_media_type", 415);
  }
  if (files.some(({ file, slot: fileSlot }) => file.bytes.byteLength > photoSlotRescueCap(fileSlot))) throw new DomainError("invalid_media_size", 413);
  const images = await Promise.all(files.map(({ file }) => validatePrivatePhoto(file)));
  if (images.some((image, index) => {
    const size = PHOTO_SLOT_PIXELS[files[index]!.slot];
    return image.width !== size.width || image.height !== size.height;
  })) throw new DomainError("media_dimensions_mismatch", 400);
  if (input.companionWebp && !input.companion) throw new DomainError("unexpected_media_companion", 400);
  const twins = await Promise.all([
    validateWebpTwin(input.photoWebp, images[0]!, slot),
    validateWebpTwin(input.companionWebp, images[1], companionSlot),
  ]);
  const shareImage = input.share && shareSize ? await validateShareJpeg({ bytes: input.share.bytes, declaredContentType: input.share.contentType }, SHARE_IMAGE_MAX_BYTES) : undefined;
  if (shareImage && shareSize && (shareImage.width !== shareSize.width || shareImage.height !== shareSize.height)) throw new DomainError("media_dimensions_mismatch", 400);
  const [first, second] = images;
  // The pair key keeps a slot file with a different companion a separate asset from the same slot file alone.
  const pairKey = second ? await sha256Hex(new TextEncoder().encode(first!.sha256 + second.sha256)) : undefined;
  const photo = await storePrivateMedia(env, scope, first!, pairKey, validMediaPreview(input.preview));
  let companion: MediaAsset | undefined;
  if (second && companionSlot) {
    companion = await storePrivateMedia(env, scope, second, pairKey);
    const linked = await env.DB.prepare(`INSERT INTO media_asset_renditions (media_asset_id, role, rendition_asset_id)
      VALUES (?, ?, ?) ON CONFLICT(media_asset_id) DO UPDATE SET role = excluded.role, rendition_asset_id = excluded.rendition_asset_id`)
      .bind(photo.id, companionSlot, companion.id).run();
    if (!linked.success) throw new DomainError("media_rendition_link_failed", 503);
  }
  const photoWebp = twins[0] ? await storeWebpTwin(env, scope, photo, twins[0]) : undefined;
  const companionWebp = twins[1] && companion ? await storeWebpTwin(env, scope, companion, twins[1]) : undefined;
  const stored = { photo, ...(companion ? { companion } : {}), ...(photoWebp ? { photoWebp } : {}), ...(companionWebp ? { companionWebp } : {}) };
  if (!shareImage) return stored;
  // Keyed by the photo too, so one share file always belongs to one photo (share_asset_id is UNIQUE).
  const share = await storePrivateMedia(env, scope, shareImage, await sha256Hex(new TextEncoder().encode(`share:${photo.id}`)));
  // A photo uploaded again with a new share copy points at the new one; the replaced copy is retired like a deleted photo's.
  const prior = await env.DB.prepare(`SELECT m.id, m.object_key FROM media_asset_share_images s JOIN media_assets m ON m.id = s.share_asset_id
    WHERE s.media_asset_id = ? AND m.id <> ? AND m.deleted_at IS NULL`).bind(photo.id, share.id).first<{ id: string; object_key: string }>();
  const linked = await env.DB.prepare(`INSERT INTO media_asset_share_images (media_asset_id, share_asset_id)
    VALUES (?, ?) ON CONFLICT(media_asset_id) DO UPDATE SET share_asset_id = excluded.share_asset_id`)
    .bind(photo.id, share.id).run();
  if (!linked.success) throw new DomainError("media_share_link_failed", 503);
  if (prior) await retirePrivateFile(env, prior);
  return { ...stored, share };
}

type UploadFile = { bytes: Uint8Array; contentType: string };

/** Checks a WebP twin before anything is stored: a still WebP of exactly its slot's size, at most the slot's cap (not the
 *  rescue size), only for an AVIF file (sent with it, or later through attachWebpTwin). undefined when none was sent. */
async function validateWebpTwin(file: UploadFile | undefined, main: Pick<VerifiedImage, "contentType" | "width" | "height"> | undefined, slot: PhotoSlot | undefined): Promise<VerifiedImage | undefined> {
  if (!file) return undefined;
  if (!main || !slot || main.contentType !== "image/avif") throw new DomainError("unexpected_media_fallback", 400);
  if (file.contentType !== "image/webp") throw new DomainError("unsupported_or_mismatched_media_type", 415);
  if (file.bytes.byteLength > photoSlotByteCap(slot)) throw new DomainError("invalid_media_size", 413);
  const image = await validatePrivatePhoto(file);
  if (image.contentType !== "image/webp") throw new DomainError("unsupported_or_mismatched_media_type", 415);
  if (image.width !== main.width || image.height !== main.height) throw new DomainError("media_dimensions_mismatch", 400);
  return image;
}

/**
 * Stores the WebP twin of an AVIF file: a private row whose source_asset_id is the AVIF file (no other private row sets
 * source_asset_id). Publication copies it next to the AVIF as /media/<the AVIF's public id>.webp, which the guest page uses
 * only on phones that cannot show AVIF. The first twin of a file is kept: that address is cached for a year, so a later
 * upload of the same AVIF file (another browser's WebP) never changes it. Keyed by the AVIF file's id, so one twin file
 * belongs to one AVIF file.
 */
async function storeWebpTwin(env: MediaEnvironment, scope: MediaScope, main: MediaAsset, image: VerifiedImage): Promise<MediaAsset> {
  const kept = await env.DB.prepare(`SELECT id, business_id, page_id, privacy, media_role, object_key, content_type, byte_length, sha256,
      width, height, deleted_at FROM media_assets WHERE source_asset_id = ? AND business_id = ? AND privacy = 'private' AND deleted_at IS NULL
    ORDER BY created_at, id LIMIT 1`).bind(main.id, scope.businessId).first<MediaRow>();
  if (kept) return toAsset(kept);
  return storePrivateMedia(env, scope, image, await sha256Hex(new TextEncoder().encode(`webp:${main.id}`)), null, main.id);
}

/**
 * Stores the WebP twin of an owner photo or companion that is already stored as AVIF (owner decision 2026-12-18: the owner's
 * browser makes it once the AVIF upload has started, so the owner never waits for it). Checked exactly as a twin sent with
 * its AVIF (validateWebpTwin): the slot must be a photo slot of the AVIF's size, and the file a still WebP of that size within
 * the slot's cap. The AVIF must be this page's live private photo, not itself a twin. The first twin of a file is kept.
 */
export async function attachWebpTwin(env: MediaEnvironment, scope: MediaScope, input: { assetId: string; slot: string; webp: UploadFile }): Promise<MediaAsset> {
  assertScope(scope);
  if (!isPhotoSlot(input.slot)) throw new DomainError("unsupported_media_slot", 400);
  const row = await env.DB.prepare(`SELECT id, business_id, page_id, privacy, media_role, object_key, content_type, byte_length, sha256,
      width, height, deleted_at FROM media_assets WHERE id = ? AND business_id = ? AND page_id = ? AND privacy = 'private'
      AND deleted_at IS NULL AND source_asset_id IS NULL`).bind(input.assetId, scope.businessId, scope.pageId).first<MediaRow>();
  if (!row) throw new DomainError("media_not_found", 404);
  const main = toAsset(row);
  const size = PHOTO_SLOT_PIXELS[input.slot];
  if (main.width !== size.width || main.height !== size.height) throw new DomainError("media_dimensions_mismatch", 400);
  const image = await validateWebpTwin(input.webp, main, input.slot);
  return storeWebpTwin(env, scope, main, image!);
}

/** Soft-deletes a private companion or share file that nothing links any more, and removes its stored bytes. */
async function retirePrivateFile(env: MediaEnvironment, file: { id: string; object_key: string }): Promise<void> {
  await env.DB.prepare("UPDATE media_assets SET deleted_at=? WHERE id=? AND deleted_at IS NULL").bind(new Date().toISOString(), file.id).run();
  await env.PRIVATE_MEDIA.delete(file.object_key);
}

export async function addPageMediaReference(
  env: MediaEnvironment,
  scope: MediaScope,
  assetId: string,
  referenceKey: string,
): Promise<{ distinctImageCount: number; imageLimit: number | null }> {
  assertScope(scope);
  if (!referenceKey.trim() || referenceKey.length > 200) throw new DomainError("invalid_media_reference", 400);
  const business = await env.DB.prepare("SELECT plan_tier FROM businesses WHERE id = ? AND status = 'active'")
    .bind(scope.businessId).first<{ plan_tier: string | null }>();
  const imageLimit = getEntitlements(business?.plan_tier).maxPageImages;

  const media = await env.DB.prepare(`SELECT id FROM media_assets WHERE id = ? AND page_id = ? AND business_id = ?
    AND privacy = 'private' AND media_role IN ('original','draft') AND deleted_at IS NULL`)
    .bind(assetId, scope.pageId, scope.businessId).first<{ id: string }>();
  if (!media) throw new DomainError("media_not_found", 404);

  const now = new Date().toISOString();
  const write = await env.DB.prepare(`INSERT INTO page_media_references (page_id, media_asset_id, reference_key, created_at)
    SELECT ?, ?, ?, ? WHERE EXISTS (
      SELECT 1 FROM businesses b WHERE b.id = ? AND b.plan_tier = ?
    ) AND (
      EXISTS (SELECT 1 FROM page_media_references WHERE page_id = ? AND media_asset_id = ? AND reference_key = ?)
      OR ? IS NULL OR (SELECT COUNT(DISTINCT media_asset_id) FROM page_media_references WHERE page_id = ? AND ${COUNTED_IMAGE_SQL}) < ?
    ) ON CONFLICT DO NOTHING`)
    .bind(scope.pageId, assetId, referenceKey, now, scope.businessId, business?.plan_tier,
      scope.pageId, assetId, referenceKey, imageLimit, scope.pageId, imageLimit).run();
  if (!write.success) throw new DomainError("media_reference_write_failed", 503);
  const reference = await env.DB.prepare("SELECT 1 AS found FROM page_media_references WHERE page_id = ? AND media_asset_id = ? AND reference_key = ?")
    .bind(scope.pageId, assetId, referenceKey).first<{ found: number }>();
  if (!reference) throw new DomainError("image_count_limit_exceeded", 409);
  const count = await countDistinctPageImages(env.DB, scope.pageId);
  return { distinctImageCount: count, imageLimit };
}

export async function removePageMediaReference(
  db: D1Database,
  scope: MediaScope,
  assetId: string,
  referenceKey: string,
): Promise<void> {
  assertScope(scope);
  await db.prepare(`DELETE FROM page_media_references WHERE page_id = ? AND media_asset_id = ? AND reference_key = ?
    AND EXISTS (SELECT 1 FROM business_pages WHERE id = ? AND business_id = ?)`)
    .bind(scope.pageId, assetId, referenceKey, scope.pageId, scope.businessId).run();
}

export async function countDistinctPageImages(db: D1Database, pageId: string): Promise<number> {
  const result = await db.prepare(`SELECT COUNT(DISTINCT media_asset_id) AS count FROM page_media_references WHERE page_id = ? AND ${COUNTED_IMAGE_SQL}`)
    .bind(pageId).first<{ count: number }>();
  return result?.count ?? 0;
}

export async function deletePrivateMedia(
  env: MediaEnvironment,
  scope: MediaScope,
  assetId: string,
): Promise<void> {
  assertScope(scope);
  const row = await env.DB.prepare(`SELECT id, business_id, page_id, privacy, media_role, object_key, deleted_at
    FROM media_assets WHERE id = ? AND business_id = ? AND page_id = ?`)
    .bind(assetId, scope.businessId, scope.pageId).first<Pick<MediaRow, "id" | "business_id" | "page_id" | "privacy" | "media_role" | "object_key" | "deleted_at">>();
  if (!row) return;
  if (row.privacy !== "private" || !["original", "draft"].includes(row.media_role) ||
    !row.object_key.startsWith(`private/${scope.businessId}/${scope.pageId}/`)) {
    throw new DomainError("media_scope_mismatch", 403);
  }
  // The business logo and cover are references too: deleting one left brand settings pointing at a missing file, and every
  // later publish of the business failed with publication_media_reference_missing.
  const ref = await env.DB.prepare(`SELECT 1 AS used FROM page_media_references WHERE page_id = ? AND media_asset_id = ?
    UNION SELECT 1 FROM media_asset_renditions WHERE rendition_asset_id = ?
    UNION SELECT 1 FROM media_asset_share_images WHERE share_asset_id = ?
    UNION SELECT 1 FROM business_brand_settings WHERE business_id = ? AND (logo_media_asset_id = ? OR cover_media_asset_id = ?) LIMIT 1`)
    .bind(scope.pageId, assetId, assetId, assetId, scope.businessId, assetId, assetId).first<{ used: number }>();
  if (ref) throw new DomainError("media_still_referenced", 409);
  const rendition = await env.DB.prepare(`SELECT m.id,m.object_key FROM media_asset_renditions r JOIN media_assets m ON m.id=r.rendition_asset_id
    WHERE r.media_asset_id=? AND m.business_id=? AND m.page_id=? AND m.privacy='private' AND m.deleted_at IS NULL`)
    .bind(assetId, scope.businessId, scope.pageId).first<{ id: string; object_key: string }>();
  if (rendition) {
    await retireWebpTwins(env, scope, rendition.id);
    const variantRef = await env.DB.prepare("SELECT 1 AS used FROM page_media_references WHERE page_id=? AND media_asset_id=? LIMIT 1")
      .bind(scope.pageId, rendition.id).first<{ used: number }>();
    if (variantRef) throw new DomainError("media_still_referenced", 409);
    await env.DB.prepare("DELETE FROM media_asset_renditions WHERE media_asset_id=?").bind(assetId).run();
    await retirePrivateFile(env, rendition);
  }
  await retireWebpTwins(env, scope, assetId);
  // The share copy goes with its photo, as the companion does (nothing else ever references it).
  const share = await env.DB.prepare(`SELECT m.id,m.object_key FROM media_asset_share_images s JOIN media_assets m ON m.id=s.share_asset_id
    WHERE s.media_asset_id=? AND m.business_id=? AND m.page_id=? AND m.privacy='private' AND m.deleted_at IS NULL`)
    .bind(assetId, scope.businessId, scope.pageId).first<{ id: string; object_key: string }>();
  if (share) {
    await env.DB.prepare("DELETE FROM media_asset_share_images WHERE media_asset_id=?").bind(assetId).run();
    await retirePrivateFile(env, share);
  }
  if (!row.deleted_at) {
    await env.DB.prepare("UPDATE media_assets SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL")
      .bind(new Date().toISOString(), assetId).run();
  }
  await env.PRIVATE_MEDIA.delete(row.object_key);
}

/** Retires the WebP twins of a file that is being deleted (storeWebpTwin); nothing else references them. */
async function retireWebpTwins(env: MediaEnvironment, scope: MediaScope, assetId: string): Promise<void> {
  const twins = await env.DB.prepare(`SELECT id, object_key FROM media_assets WHERE source_asset_id = ? AND business_id = ? AND page_id = ?
    AND privacy = 'private' AND deleted_at IS NULL`).bind(assetId, scope.businessId, scope.pageId).all<{ id: string; object_key: string }>();
  for (const twin of twins.results ?? []) await retirePrivateFile(env, twin);
}

function assertScope(scope: MediaScope): void {
  if (!scope.actorId || !scope.businessId || !scope.pageId) throw new DomainError("invalid_scope", 400);
}

function scopedMediaId(role: "original", scope: MediaScope, objectName: string): string {
  return `${role}_${encodeURIComponent(scope.businessId)}_${encodeURIComponent(scope.pageId)}_${objectName}`;
}

function toAsset(row: MediaRow): MediaAsset {
  if (!(row.content_type === "image/avif" || row.content_type === "image/webp" || row.content_type === "image/jpeg") || row.width === null || row.height === null) {
    throw new DomainError("media_metadata_invalid", 409);
  }
  return {
    id: row.id, businessId: row.business_id, pageId: row.page_id, objectKey: row.object_key,
    contentType: row.content_type, byteLength: row.byte_length, width: row.width, height: row.height, sha256: row.sha256,
  };
}
