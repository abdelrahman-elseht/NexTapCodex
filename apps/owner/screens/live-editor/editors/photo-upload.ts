// Owns sending one chosen photo to the page's library: the slot's files made in the browser, then the media POST.
// Excludes choosing and cropping (photo-picker.tsx, photo-crop-screen.tsx) and saving the page that uses the photo.
import { ownerPath, ownerRequest } from "@/apps/owner/api";
import { prepareOwnerPhoto, type PhotoSlot } from "@/apps/owner/media-upload";
import type { CropRect } from "./photo-crop-screen";

export type UploadedPhoto = { id: string; contentType: string; companionAssetId?: string | null; width?: number | null; height?: number | null };

/** `onSending` is told when the files are made and the send starts. */
export async function uploadPhoto(ids: { businessId: string; pageId: string }, file: File, slot: PhotoSlot, crop: CropRect, windowCrop?: CropRect, onSending?: () => void): Promise<UploadedPhoto> {
  const prepared = await prepareOwnerPhoto(file, slot, crop, windowCrop);
  onSending?.();
  const payload = new FormData();
  payload.set("slot", prepared.slot);
  payload.set("photo", prepared.photo.blob, prepared.photo.fileName);
  if (prepared.photo.preview) payload.set("preview", prepared.photo.preview);
  if (prepared.companion) payload.set("companion", prepared.companion.blob, prepared.companion.fileName);
  // The cover's or logo's JPEG copy for link previews (WhatsApp shows no AVIF or WebP); absent when the browser made none.
  if (prepared.share) payload.set("share", prepared.share.blob, prepared.share.fileName);
  return ownerRequest<UploadedPhoto>(ownerPath(ids.businessId, ids.pageId, "/media"), { method: "POST", body: payload });
}
