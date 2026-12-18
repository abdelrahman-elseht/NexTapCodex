// Owns the owner's private photo routes for one page: list assets, upload (multipart photo + companion + their WebP twins + share + preview, or raw bytes),
// a WebP twin sent after its AVIF (POST /media/:assetId/webp) and delete.
// Excludes storage rules and slot limits (domain/media.ts, domain/media-slots.ts), authorization helpers (owner-route-helpers.ts) and
// the draft/preview media read (owner.ts). Mounted from owner.ts under its /owner/businesses/:businessId auth middleware.
import { Hono } from "hono";
import type { AppVariables, Env } from "../env";
import { DomainError } from "../domain/errors";
import { attachWebpTwin, deletePrivateMedia, uploadOwnerPhoto, uploadPrivateMedia } from "../domain/media";
import { OWNER_PHOTO_MAX_BYTES, SHARE_IMAGE_MAX_BYTES } from "../domain/media-slots";
import { authorizeOwnerRoute } from "./owner-route-helpers";

type App = { Bindings: Env; Variables: AppVariables };
const owner = "/owner/businesses/:businessId/pages/:pageId";
const router = new Hono<App>();

router.get(owner + "/media", async (context) => {
  const denied = await authorizeOwnerRoute(context, "page:read");
  if (denied) return denied;
  const rows = await context.env.DB.prepare(`SELECT m.id,m.content_type AS contentType,m.byte_length AS byteLength,m.sha256,
    (SELECT rendition_asset_id FROM media_asset_renditions WHERE media_asset_id=m.id) AS companionAssetId,
    m.width,m.height,m.created_at AS createdAt,(SELECT COUNT(*) FROM page_media_references r WHERE r.media_asset_id=m.id)+(SELECT COUNT(*) FROM business_brand_settings b WHERE b.business_id=m.business_id AND (b.logo_media_asset_id=m.id OR b.cover_media_asset_id=m.id)) AS referencesCount
    FROM media_assets m WHERE m.business_id=? AND m.page_id=? AND m.privacy='private' AND m.deleted_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM media_asset_renditions r WHERE r.rendition_asset_id=m.id)
      AND NOT EXISTS (SELECT 1 FROM media_asset_share_images s WHERE s.share_asset_id=m.id) AND m.source_asset_id IS NULL ORDER BY m.created_at DESC LIMIT 500`)
    .bind(context.req.param("businessId"), context.req.param("pageId")).all();
  return context.json({ assets: rows.results ?? [] });
});

router.post(owner + "/media", async (context) => {
  const denied = await authorizeOwnerRoute(context, "media:upload");
  if (denied) return denied;
  const contentType = context.req.header("content-type") ?? "";
  if (contentType.toLowerCase().startsWith("multipart/form-data")) {
    // photo + companion + their WebP twins + the cover's or logo's JPEG share copy + form overhead
    const maxBodyBytes = OWNER_PHOTO_MAX_BYTES * 4 + SHARE_IMAGE_MAX_BYTES + 8_192;
    const declaredLength = Number(context.req.header("content-length"));
    if (Number.isFinite(declaredLength) && declaredLength > maxBodyBytes) throw new DomainError("invalid_media_size", 413);
    const body = await readBodyWithLimit(context.req.raw, maxBodyBytes);
    const form = await new Request(context.req.raw.url, { method: "POST", headers: context.req.raw.headers,
      body: body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer }).formData().catch(() => {
      throw new DomainError("media_photo_required", 400);
    });
    const photo = form.get("photo");
    const companion = form.get("companion");
    const share = form.get("share");
    const photoWebp = form.get("photoWebp");
    const companionWebp = form.get("companionWebp");
    const slot = form.get("slot");
    if (!(photo instanceof File) || typeof slot !== "string" || [companion, share, photoWebp, companionWebp].some((part) => part !== null && !(part instanceof File))) {
      throw new DomainError("media_photo_required", 400);
    }
    if ([photo, companion, photoWebp, companionWebp].some((part) => part instanceof File && part.size > OWNER_PHOTO_MAX_BYTES)
      || (share instanceof File && share.size > SHARE_IMAGE_MAX_BYTES)) throw new DomainError("invalid_media_size", 413);
    const file = async (part: File) => ({ bytes: new Uint8Array(await part.arrayBuffer()), contentType: part.type });
    const stored = await uploadOwnerPhoto(context.env, { actorId: context.get("ownerActor")!.identityId,
      businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "" }, {
      slot, preview: form.get("preview"),
      photo: await file(photo),
      ...(companion instanceof File ? { companion: await file(companion) } : {}),
      ...(share instanceof File ? { share: await file(share) } : {}),
      ...(photoWebp instanceof File ? { photoWebp: await file(photoWebp) } : {}),
      ...(companionWebp instanceof File ? { companionWebp: await file(companionWebp) } : {}),
    });
    return context.json({ id: stored.photo.id, companionAssetId: stored.companion?.id ?? null, shareAssetId: stored.share?.id ?? null, contentType: stored.photo.contentType,
      byteLength: stored.photo.byteLength, sha256: stored.photo.sha256, width: stored.photo.width, height: stored.photo.height }, 201);
  }
  if (!contentType) throw new DomainError("media_type_required", 415);
  // the size is checked while reading, so an oversized body is refused before it is all in memory
  const bytes = await readBodyWithLimit(context.req.raw, OWNER_PHOTO_MAX_BYTES);
  const asset = await uploadPrivateMedia(context.env, { actorId: context.get("ownerActor")!.identityId,
    businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "" }, { bytes, contentType });
  return context.json({ id: asset.id, contentType: asset.contentType, byteLength: asset.byteLength, sha256: asset.sha256 }, 201);
});

/** The request body, refused with invalid_media_size (413) as soon as it passes maxBytes, so it is never all read first. */
/** A photo upload body, refused with 413 as soon as it passes the owner photo limit. */
export const readOwnerPhotoBody = (request: Request) => readBodyWithLimit(request, OWNER_PHOTO_MAX_BYTES);

export async function readBodyWithLimit(request: Request, maxBytes: number): Promise<Uint8Array> {
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new DomainError("invalid_media_size", 413);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

// The WebP twin of a stored AVIF photo or companion, sent by the owner's browser after that upload (raw image/webp body,
// ?slot= the file's slot). Same checks as a twin sent with its AVIF (domain/media.ts attachWebpTwin).
router.post(owner + "/media/:assetId/webp", async (context) => {
  const denied = await authorizeOwnerRoute(context, "media:upload");
  if (denied) return denied;
  const bytes = await readBodyWithLimit(context.req.raw, OWNER_PHOTO_MAX_BYTES);
  const twin = await attachWebpTwin(context.env, { actorId: context.get("ownerActor")!.identityId,
    businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "" }, {
    assetId: context.req.param("assetId") ?? "", slot: context.req.query("slot") ?? "",
    webp: { bytes, contentType: (context.req.header("content-type") ?? "").split(";")[0]!.trim().toLowerCase() },
  });
  return context.json({ id: twin.id, contentType: twin.contentType, byteLength: twin.byteLength }, 201);
});

router.delete(owner + "/media/:assetId", async (context) => {
  const denied = await authorizeOwnerRoute(context, "media:upload");
  if (denied) return denied;
  await deletePrivateMedia(context.env, { actorId: context.get("ownerActor")!.identityId,
    businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "" }, context.req.param("assetId") ?? "");
  return context.body(null, 204);
});

export default router;
