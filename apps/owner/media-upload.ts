// Compatibility exports for owner media callers.
export {
  MediaUploadError as OwnerMediaUploadError,
  prepareMediaUpload as prepareOwnerMediaUpload,
} from "@/apps/shared/media/upload-compression";
export { compressPhotoPair as prepareOwnerMediaRenditions, PHOTO_SLOT_PIXELS, type PhotoSlot, type PhotoRenditionPair } from "@/workers/phase1-foundation/src/browser-media/compress-for-upload";
