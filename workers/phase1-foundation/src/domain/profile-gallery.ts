// Owns the gallery's photo limits: each main photo carries at most 14 extra photos (15 with it, so a full set fills
// every row of two in the photo window), and the whole gallery holds at most 30 different photos. A photo used in
// more than one place counts once. The owner editor checks the same numbers (apps/owner live-editor validation.ts).
import { DomainError } from "./errors";

export const MAX_GALLERY_EXTRAS = 14;
export const MAX_GALLERY_PHOTOS = 30;

type Photo = { src?: unknown; mediaAssetId?: unknown };
const photoKey = (photo: unknown): string => {
  if (!photo || typeof photo !== "object") return "";
  const { mediaAssetId, src } = photo as Photo;
  return typeof mediaAssetId === "string" && mediaAssetId ? `m:${mediaAssetId}` : typeof src === "string" && src ? `s:${src}` : "";
};

/** The number of different photos in a gallery: main photos and their extras, each photo once. */
export function galleryPhotoCount(gallery: unknown): number {
  if (!Array.isArray(gallery)) return 0;
  const keys = new Set<string>();
  for (const entry of gallery) {
    keys.add(photoKey(entry));
    const extras = entry && typeof entry === "object" ? (entry as { extras?: unknown }).extras : undefined;
    if (Array.isArray(extras)) extras.forEach((extra) => keys.add(photoKey(extra)));
  }
  keys.delete("");
  return keys.size;
}

export function validateProfileGallery(value: unknown): void {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const gallery = (value as { gallery?: unknown }).gallery;
  if (!Array.isArray(gallery)) return;
  const badExtras = gallery.some((entry) => {
    const extras = entry && typeof entry === "object" ? (entry as { extras?: unknown }).extras : undefined;
    return extras !== undefined && (!Array.isArray(extras) || extras.length > MAX_GALLERY_EXTRAS
      || extras.some((extra) => !extra || typeof extra !== "object" || Array.isArray(extra)));
  });
  if (badExtras || galleryPhotoCount(gallery) > MAX_GALLERY_PHOTOS) {
    throw new DomainError("invalid_profile_gallery", 422, "invalid_profile_gallery", { maxExtras: MAX_GALLERY_EXTRAS, maxPhotos: MAX_GALLERY_PHOTOS });
  }
}
