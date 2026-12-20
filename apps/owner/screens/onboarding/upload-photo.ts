// Owns putting one browser photo into the page's media library for the wizard: the owner's existing slot preparation
// (apps/owner/media-upload.ts, which sits on apps/shared/media/upload-compression.ts's compressor), then POST .../media.
// Excludes picking, cropping and the profile model (the photo is returned as the profile's image shape).
import { ownerPath, ownerRequest } from "@/apps/owner/api";
import { prepareOwnerPhoto, type PhotoSlot } from "@/apps/owner/media-upload";
import type { ProfileImage } from "@/apps/owner/screens/live-editor/profile-model";

export type UploadedAsset = { id: string; contentType: string };

/** Compresses `file` in the browser for `slot` (centred crop) and uploads it; resolves to the stored asset. */
export async function uploadSlotPhoto(businessId: string, pageId: string, file: File, slot: PhotoSlot): Promise<UploadedAsset> {
  const prepared = await prepareOwnerPhoto(file, slot);
  const body = new FormData();
  body.set("slot", prepared.slot);
  body.set("photo", prepared.photo.blob, prepared.photo.fileName);
  if (prepared.photo.preview) body.set("preview", prepared.photo.preview);
  if (prepared.companion) body.set("companion", prepared.companion.blob, prepared.companion.fileName);
  if (prepared.share) body.set("share", prepared.share.blob, prepared.share.fileName);
  return ownerRequest<UploadedAsset>(ownerPath(businessId, pageId, "/media"), { method: "POST", body });
}

export function profileImageOf(asset: UploadedAsset, alt: string): ProfileImage {
  return { src: "", alt, mediaAssetId: asset.id, mediaContentType: asset.contentType === "image/webp" ? "image/webp" : "image/avif" };
}

export const hasImage = (image: ProfileImage | undefined): boolean => Boolean(image && (image.mediaAssetId || image.src));
