// Owns putting one browser photo into the page's media library for the wizard: the owner's existing slot preparation
// (apps/owner/media-upload.ts, which sits on apps/shared/media/upload-compression.ts's compressor), then POST .../media; several photos go
// together to POST .../media/batch (up to MEDIA_BATCH photos a request, each prepared one after another so a weak phone does one at a time).
// Excludes picking, cropping and the profile model (the photo is returned as the profile's image shape).
import { OwnerAccessError, ownerPath, ownerRequest } from "@/apps/owner/api";
import { ApiRequestError } from "@/apps/shared/api-client";
import { prepareOwnerPhoto, type PhotoSlot, type PreparedPhoto } from "@/apps/owner/media-upload";
import type { ProfileImage } from "@/apps/owner/screens/live-editor/profile-model";

export type UploadedAsset = { id: string; contentType: string };

// A photo the owner is looking at in the one-tap check is prepared while they look, so Confirm only uploads it (browser check 2026-12-22: the
// first Confirm waited about 70 s on a 4x slower CPU with no network: the two AVIF files of a catalog photo are encoded at the tap). The files are
// the same as at the tap (same slot, no crop), so quality and size do not change. One file at a time, and only the photos the check shows.
const ahead = new WeakMap<File, { slot: PhotoSlot; ready: Promise<PreparedPhoto> }>();
/** Starts preparing `file` for `slot` unless it already is; resolves when it is ready (or failed: the upload then prepares it again). */
export function prepareAhead(file: File, slot: PhotoSlot): Promise<unknown> {
  const known = ahead.get(file);
  if (known?.slot === slot) return known.ready.catch(() => undefined);
  const ready = prepareOwnerPhoto(file, slot);
  ahead.set(file, { slot, ready });
  return ready.catch(() => { if (ahead.get(file)?.ready === ready) ahead.delete(file); });
}
/** How long the photo's preparation and its upload took, for a browser check to read (performance.getEntriesByName("nextap photo prepare")). */
const measure = (name: string, start: number) => { try { performance.measure(name, { start, end: performance.now() }); } catch { /* an older browser: no entry */ } };

/** Compresses `file` in the browser for `slot` (centred crop) and uploads it; resolves to the stored asset. A photo prepared ahead is not prepared again. */
export async function uploadSlotPhoto(businessId: string, pageId: string, file: File, slot: PhotoSlot): Promise<UploadedAsset> {
  const started = performance.now();
  const early = ahead.get(file);
  const prepared = early?.slot === slot ? await early.ready.catch(() => prepareOwnerPhoto(file, slot)) : await prepareOwnerPhoto(file, slot);
  ahead.delete(file);
  measure("nextap photo prepare", started);
  const sending = performance.now();
  const body = new FormData();
  body.set("slot", prepared.slot);
  body.set("photo", prepared.photo.blob, prepared.photo.fileName);
  if (prepared.photo.preview) body.set("preview", prepared.photo.preview);
  if (prepared.companion) body.set("companion", prepared.companion.blob, prepared.companion.fileName);
  if (prepared.share) body.set("share", prepared.share.blob, prepared.share.fileName);
  try { return await ownerRequest<UploadedAsset>(ownerPath(businessId, pageId, "/media"), { method: "POST", body }); }
  finally { measure("nextap photo upload", sending); }
}

/** Photos per batch upload (the Worker's MEDIA_BATCH_MAX). */
export const MEDIA_BATCH = 8;
let batchRouteMissing = false;

/** Compresses each file in the browser for its slot and uploads them together, MEDIA_BATCH a request; each result is the stored asset or
 *  the Error for that photo alone. A Worker without the batch route gets them one by one. */
export async function uploadSlotPhotos(businessId: string, pageId: string, items: ReadonlyArray<{ file: File; slot: PhotoSlot }>): Promise<Array<UploadedAsset | Error>> {
  const results: Array<UploadedAsset | Error> = [];
  for (let start = 0; start < items.length; start += MEDIA_BATCH) {
    const chunk = items.slice(start, start + MEDIA_BATCH);
    if (batchRouteMissing || chunk.length === 1) {
      for (const item of chunk) results.push(await uploadSlotPhoto(businessId, pageId, item.file, item.slot).catch((error: unknown) => (error instanceof Error ? error : new Error(String(error)))));
      continue;
    }
    const body = new FormData();
    const prepared: Array<number> = [];
    const chunkResults: Array<UploadedAsset | Error | null> = chunk.map(() => null);
    for (const [index, item] of chunk.entries()) {
      try {
        const photo = await prepareOwnerPhoto(item.file, item.slot);
        const n = prepared.length;
        body.set(`slot_${n}`, photo.slot);
        body.set(`photo_${n}`, photo.photo.blob, photo.photo.fileName);
        if (photo.photo.preview) body.set(`preview_${n}`, photo.photo.preview);
        if (photo.companion) body.set(`companion_${n}`, photo.companion.blob, photo.companion.fileName);
        if (photo.share) body.set(`share_${n}`, photo.share.blob, photo.share.fileName);
        prepared.push(index);
      } catch (error) { chunkResults[index] = error instanceof Error ? error : new Error(String(error)); }
    }
    if (prepared.length) {
      body.set("count", String(prepared.length));
      try {
        const answer = await ownerRequest<{ photos: Array<{ ok: boolean; id?: string; contentType?: string; error?: string }> }>(ownerPath(businessId, pageId, "/media/batch"), { method: "POST", body });
        prepared.forEach((index, n) => {
          const photo = answer.photos[n];
          chunkResults[index] = photo?.ok && photo.id ? { id: photo.id, contentType: photo.contentType ?? "image/avif" } : new Error(photo?.error ?? "media_upload_failed");
        });
      } catch (error) {
        if (error instanceof ApiRequestError && error.status === 404 && !(error instanceof OwnerAccessError)) {
          // a Worker from before the batch route: these and later photos go one by one
          batchRouteMissing = true;
          for (const index of prepared) chunkResults[index] = await uploadSlotPhoto(businessId, pageId, chunk[index]!.file, chunk[index]!.slot).catch((failure: unknown) => (failure instanceof Error ? failure : new Error(String(failure))));
        } else for (const index of prepared) chunkResults[index] = error instanceof Error ? error : new Error(String(error));
      }
    }
    results.push(...chunkResults.map((result) => result ?? new Error("media_upload_failed")));
  }
  return results;
}

export function profileImageOf(asset: UploadedAsset, alt: string): ProfileImage {
  return { src: "", alt, mediaAssetId: asset.id, mediaContentType: asset.contentType === "image/webp" ? "image/webp" : "image/avif" };
}

export const hasImage = (image: ProfileImage | undefined): boolean => Boolean(image && (image.mediaAssetId || image.src));
