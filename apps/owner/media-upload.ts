// Owner media upload helpers: compatibility exports for owner media callers, and the prepared-photo upload with its WebP twins.
import { ownerPath, ownerRequest } from "@/apps/owner/api";
import { photoUploadForm, sendWebpTwinsAfter, type PreparedPhoto } from "@/workers/phase1-foundation/src/browser-media/compress-for-upload";
export {
  MediaUploadError as OwnerMediaUploadError,
  prepareMediaUpload as prepareOwnerMediaUpload,
} from "@/apps/shared/media/upload-compression";
export { preparePhoto as prepareOwnerPhoto, photoUploadForm, COMPANION_SLOTS, PHOTO_SLOT_PIXELS, type PhotoSlot, type PreparedPhoto } from "@/workers/phase1-foundation/src/browser-media/compress-for-upload";

/** Uploads a prepared photo (POST /media) and answers with the stored AVIF as soon as that upload is done. The WebP twins
 *  (owner decision 2026-12-18) are encoded while it travels and follow in their own requests (POST /media/:assetId/webp);
 *  they never delay or fail the photo. */
export function uploadPreparedPhoto<T extends { id: string; companionAssetId?: string | null }>(businessId: string, pageId: string, prepared: PreparedPhoto): Promise<T> {
  const uploading = ownerRequest<T>(ownerPath(businessId, pageId, "/media"), { method: "POST", body: photoUploadForm(prepared) });
  void sendWebpTwinsAfter(prepared, uploading, (assetId, slot, webp) => ownerRequest(
    ownerPath(businessId, pageId, `/media/${encodeURIComponent(assetId)}/webp?slot=${encodeURIComponent(slot)}`),
    { method: "POST", body: webp, headers: { "Content-Type": "image/webp" } }));
  return uploading;
}
