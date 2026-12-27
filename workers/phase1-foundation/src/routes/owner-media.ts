// Owns the owner's private photo routes for one page: list assets (or with `?counted`, the ones the plan's limit counts), upload (multipart photo + companion + share + preview, or raw bytes; several photos at once
// at `/media/batch`) and delete.
// Excludes storage rules and slot limits (domain/media.ts, domain/media-slots.ts), authorization helpers (owner-route-helpers.ts) and
// the draft/preview media read (owner.ts). Mounted from owner.ts under its /owner/businesses/:businessId auth middleware.
import { Hono, type Context } from "hono";
import type { AppVariables, Env } from "../env";
import { countedPagePhotos } from "../domain/counted-photos";
import { DomainError } from "../domain/errors";
import { deletePrivateMedia, ON_LIVE_PAGE_SQL, uploadOwnerPhoto, uploadPrivateMedia } from "../domain/media";
import { OWNER_PHOTO_MAX_BYTES, SHARE_IMAGE_MAX_BYTES } from "../domain/media-slots";
import { authorizeOwnerRoute } from "./owner-route-helpers";

type App = { Bindings: Env; Variables: AppVariables };
const owner = "/owner/businesses/:businessId/pages/:pageId";
const router = new Hono<App>();

router.get(owner + "/media", async (context) => {
  const denied = await authorizeOwnerRoute(context, "page:read");
  if (denied) return denied;
  // `?counted` (Plan & usage, over the photo limit) answers only the photos the limit counts, with where each is used.
  if (context.req.query("counted") !== undefined) {
    return context.json({ photos: await countedPagePhotos(context.env.DB, context.req.param("businessId") ?? "", context.req.param("pageId") ?? "") });
  }
  const rows = await context.env.DB.prepare(`SELECT m.id,m.content_type AS contentType,m.byte_length AS byteLength,m.sha256,
    (SELECT rendition_asset_id FROM media_asset_renditions WHERE media_asset_id=m.id) AS companionAssetId,
    m.width,m.height,m.created_at AS createdAt,(SELECT COUNT(*) FROM page_media_references r WHERE r.media_asset_id=m.id)+(SELECT COUNT(*) FROM business_brand_settings b WHERE b.business_id=m.business_id AND (b.logo_media_asset_id=m.id OR b.cover_media_asset_id=m.id)) AS referencesCount,
    COALESCE((SELECT p.title_json FROM page_media_references r CROSS JOIN catalog_products p ON p.id=substr(r.reference_key,9) AND p.page_id=r.page_id
        WHERE r.page_id=m.page_id AND r.media_asset_id=m.id AND r.reference_key LIKE 'catalog:%' ORDER BY p.position LIMIT 1),
      (SELECT c.title_json FROM page_media_references r CROSS JOIN catalog_categories c ON c.id=substr(r.reference_key,18) AND c.page_id=r.page_id
        WHERE r.page_id=m.page_id AND r.media_asset_id=m.id AND r.reference_key LIKE 'catalog:category:%' ORDER BY c.position LIMIT 1)) AS itemTitle,
    ${ON_LIVE_PAGE_SQL} AS onLivePage
    FROM media_assets m WHERE m.business_id=? AND m.page_id=? AND m.privacy='private' AND m.deleted_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM media_asset_renditions r WHERE r.rendition_asset_id=m.id)
      AND NOT EXISTS (SELECT 1 FROM media_asset_share_images s WHERE s.share_asset_id=m.id) ORDER BY m.created_at DESC LIMIT 500`)
    .bind(context.req.param("businessId"), context.req.param("pageId")).all();
  return context.json({ assets: rows.results ?? [] });
});

router.post(owner + "/media", async (context) => {
  const denied = await authorizeOwnerRoute(context, "media:upload");
  if (denied) return denied;
  const contentType = context.req.header("content-type") ?? "";
  if (contentType.toLowerCase().startsWith("multipart/form-data")) {
    // photo + companion + the cover's or logo's JPEG share copy + form overhead
    const maxBodyBytes = OWNER_PHOTO_MAX_BYTES * 2 + SHARE_IMAGE_MAX_BYTES + 8_192;
    const declaredLength = Number(context.req.header("content-length"));
    if (Number.isFinite(declaredLength) && declaredLength > maxBodyBytes) throw new DomainError("invalid_media_size", 413);
    const body = await readBodyWithLimit(context.req.raw, maxBodyBytes);
    const form = await new Request(context.req.raw.url, { method: "POST", headers: context.req.raw.headers,
      body: body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer }).formData().catch(() => {
      throw new DomainError("media_photo_required", 400);
    });
    const stored = await storeFormPhoto(context, form, "");
    return context.json(stored, 201);
  }
  if (!contentType) throw new DomainError("media_type_required", 415);
  // the size is checked while reading, so an oversized body is refused before it is all in memory
  const bytes = await readBodyWithLimit(context.req.raw, OWNER_PHOTO_MAX_BYTES);
  const asset = await uploadPrivateMedia(context.env, { actorId: context.get("ownerActor")!.identityId,
    businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "" }, { bytes, contentType });
  return context.json({ id: asset.id, contentType: asset.contentType, byteLength: asset.byteLength, sha256: asset.sha256 }, 201);
});

type OwnerContext = Context<App>;

/** One photo of a multipart form (fields `slot`, `photo`, `companion`, `share` and `preview`, each with `suffix`), checked and stored; the upload's answer. */
async function storeFormPhoto(context: OwnerContext, form: FormData, suffix: string) {
  const photo = form.get(`photo${suffix}`);
  const companion = form.get(`companion${suffix}`);
  const share = form.get(`share${suffix}`);
  const slot = form.get(`slot${suffix}`);
  if (!(photo instanceof File) || typeof slot !== "string" || (companion !== null && !(companion instanceof File)) || (share !== null && !(share instanceof File))) {
    throw new DomainError("media_photo_required", 400);
  }
  if (photo.size > OWNER_PHOTO_MAX_BYTES || (companion instanceof File && companion.size > OWNER_PHOTO_MAX_BYTES)
    || (share instanceof File && share.size > SHARE_IMAGE_MAX_BYTES)) throw new DomainError("invalid_media_size", 413);
  const stored = await uploadOwnerPhoto(context.env, { actorId: context.get("ownerActor")!.identityId,
    businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "" }, {
    slot, preview: form.get(`preview${suffix}`),
    photo: { bytes: new Uint8Array(await photo.arrayBuffer()), contentType: photo.type },
    ...(companion instanceof File ? { companion: { bytes: new Uint8Array(await companion.arrayBuffer()), contentType: companion.type } } : {}),
    ...(share instanceof File ? { share: { bytes: new Uint8Array(await share.arrayBuffer()), contentType: share.type } } : {}),
  });
  return { id: stored.photo.id, companionAssetId: stored.companion?.id ?? null, shareAssetId: stored.share?.id ?? null, contentType: stored.photo.contentType,
    byteLength: stored.photo.byteLength, sha256: stored.photo.sha256, width: stored.photo.width, height: stored.photo.height };
}

/** Most photos in one batch upload: the setup wizard sends a menu section's matched photos together. */
export const MEDIA_BATCH_MAX = 8;

// Several photos in one request (the setup wizard's matched photos): fields as the single upload's, each name ending in `_<n>` from 0, with
// `count`. Each photo is checked and stored on its own; the answer lists, in order, each one's asset or its error code, so one bad photo fails only itself.
router.post(owner + "/media/batch", async (context) => {
  const denied = await authorizeOwnerRoute(context, "media:upload");
  if (denied) return denied;
  if (!(context.req.header("content-type") ?? "").toLowerCase().startsWith("multipart/form-data")) throw new DomainError("media_photo_required", 400);
  const maxBodyBytes = MEDIA_BATCH_MAX * (OWNER_PHOTO_MAX_BYTES * 2 + SHARE_IMAGE_MAX_BYTES + 8_192);
  const declaredLength = Number(context.req.header("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBodyBytes) throw new DomainError("invalid_media_size", 413);
  const body = await readBodyWithLimit(context.req.raw, maxBodyBytes);
  const form = await new Request(context.req.raw.url, { method: "POST", headers: context.req.raw.headers,
    body: body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer }).formData().catch(() => {
    throw new DomainError("media_photo_required", 400);
  });
  const count = Number(form.get("count"));
  if (!Number.isInteger(count) || count < 1 || count > MEDIA_BATCH_MAX) throw new DomainError("media_photo_required", 400);
  const photos: Array<Record<string, unknown>> = [];
  for (let index = 0; index < count; index += 1) {
    try { photos.push({ ok: true, ...await storeFormPhoto(context, form, `_${index}`) }); }
    catch (error) { photos.push({ ok: false, error: error instanceof DomainError ? error.code : "media_upload_failed" }); }
  }
  return context.json({ photos });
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

router.delete(owner + "/media/:assetId", async (context) => {
  const denied = await authorizeOwnerRoute(context, "media:upload");
  if (denied) return denied;
  await deletePrivateMedia(context.env, { actorId: context.get("ownerActor")!.identityId,
    businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "" }, context.req.param("assetId") ?? "");
  return context.body(null, 204);
});

export default router;
