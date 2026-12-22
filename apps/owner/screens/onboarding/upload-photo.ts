// Owns putting one browser photo into the page's media library for the wizard: the owner's existing slot preparation
// (apps/owner/media-upload.ts, which sits on apps/shared/media/upload-compression.ts's compressor), then POST .../media; several photos go
// together to POST .../media/batch (up to MEDIA_BATCH photos a request, each prepared one after another so a weak phone does one at a time).
// Excludes picking, cropping and the profile model (the photo is returned as the profile's image shape).
import { OwnerAccessError, ownerPath, ownerRequest } from "@/apps/owner/api";
import { ApiRequestError } from "@/apps/shared/api-client";
import { prepareOwnerPhoto, type PhotoSlot, type PreparedPhoto } from "@/apps/owner/media-upload";
import type { ProfileImage } from "@/apps/owner/screens/live-editor/profile-model";

export type UploadedAsset = { id: string; contentType: string };

// Photos are prepared (the two AVIF files of a catalog photo) one at a time in a lane, ahead of their upload: every photo of a section as soon as its
// reading copies are made, while the AI matches them over the network (browser check 2026-12-22: the first Confirm waited 54 s to 70 s on a 4x slower
// CPU, all of it the preparation: on a slow line mostly the encoder's download, and a hard photo takes about 20 encodes; the CPU is idle while the matching waits). The files are the
// same as at the tap (same slot, no crop), so quality and size do not change. An upload or the card on screen moves its photo to the front of the lane;
// one photo is prepared at a time, as before, so a weak phone never runs more than the two encoder workers of one photo.
type Entry = { slot: PhotoSlot; ready: Promise<PreparedPhoto>; begun: boolean; begin: () => void };
const ahead = new WeakMap<File, Entry>();
const lane: File[] = [];
let running = false;
/** How long a preparation and an upload took, for a browser check to read (performance.getEntriesByName("nextap photo prepare ahead")). */
const measure = (name: string, start: number) => { try { performance.measure(name, { start, end: performance.now() }); } catch { /* an older browser: no entry */ } };
function next(): void {
  if (running) return;
  for (let file = lane.shift(); file; file = lane.shift()) {
    const entry = ahead.get(file);
    if (!entry || entry.begun) continue;
    running = true;
    entry.begin();
    void entry.ready.catch(() => undefined).finally(() => { running = false; next(); });
    return;
  }
}
function entryFor(file: File, slot: PhotoSlot): Entry {
  const known = ahead.get(file);
  if (known?.slot === slot) return known;
  let begin = () => undefined as void;
  const ready = new Promise<PreparedPhoto>((resolve, reject) => {
    begin = () => {
      if (entry.begun) return;
      entry.begun = true;
      const at = performance.now();
      prepareOwnerPhoto(file, slot).then((photo) => { measure("nextap photo prepare ahead", at); resolve(photo); }, reject);
    };
  });
  const entry: Entry = { slot, ready, begun: false, begin: () => begin() };
  ahead.set(file, entry);
  ready.catch(() => { if (ahead.get(file) === entry) ahead.delete(file); });
  return entry;
}
/** Queues `file` to be prepared for `slot`, at the front with `first` (the card on screen); resolves when it is ready, or failed (the upload then prepares it again). */
export function prepareAhead(file: File, slot: PhotoSlot, first = false): Promise<unknown> {
  const entry = entryFor(file, slot);
  if (!entry.begun) {
    const at = lane.indexOf(file);
    if (first) { if (at >= 0) lane.splice(at, 1); lane.unshift(file); } else if (at < 0) lane.push(file);
    next();
  }
  return entry.ready.catch(() => undefined);
}
/** The prepared photo for an upload: the lane's, or made now. `now`: the owner's own Confirm, which begins a waiting photo at once beside the lane
 *  (the owner is waiting on it); a placement's batch takes the front of the lane instead, so the phone still prepares one photo at a time. */
async function preparedPhoto(file: File, slot: PhotoSlot, now: boolean): Promise<PreparedPhoto> {
  const entry = ahead.get(file);
  if (entry?.slot !== slot) return prepareOwnerPhoto(file, slot);
  if (now) entry.begin(); else await prepareAhead(file, slot, true);
  ahead.delete(file);
  return entry.ready.catch(() => prepareOwnerPhoto(file, slot));
}

/** Compresses `file` in the browser for `slot` (centred crop) and uploads it; resolves to the stored asset. A photo prepared ahead is not prepared again. */
export async function uploadSlotPhoto(businessId: string, pageId: string, file: File, slot: PhotoSlot): Promise<UploadedAsset> {
  const begun = performance.now();
  const photo = await preparedPhoto(file, slot, true);
  measure("nextap photo prepare", begun);
  const sending = performance.now();
  const body = new FormData();
  body.set("slot", photo.slot);
  body.set("photo", photo.photo.blob, photo.photo.fileName);
  if (photo.photo.preview) body.set("preview", photo.photo.preview);
  if (photo.companion) body.set("companion", photo.companion.blob, photo.companion.fileName);
  if (photo.share) body.set("share", photo.share.blob, photo.share.fileName);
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
        const photo = await preparedPhoto(item.file, item.slot, false);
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
