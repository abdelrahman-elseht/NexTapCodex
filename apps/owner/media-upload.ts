// Compatibility exports for owner media callers.
export {
  MediaUploadError as OwnerMediaUploadError,
  prepareMediaUpload as prepareOwnerMediaUpload,
} from "@/apps/shared/media/upload-compression";
export { preparePhoto as prepareOwnerPhoto, warmPhotoEncoder, COMPANION_SLOTS, PHOTO_SLOT_PIXELS, type PhotoSlot, type PreparedPhoto } from "@/workers/phase1-foundation/src/browser-media/compress-for-upload";
