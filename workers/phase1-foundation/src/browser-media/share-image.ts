// Owns the JPEG share copy of a cover or logo, made in the owner's browser at upload for link previews (WhatsApp shows no
// AVIF or WebP preview): cover 1200x630 and logo 600x600 (SHARE_IMAGE_PIXELS), cut from the owner's crop and encoded with the
// canvas at falling quality until it fits SHARE_IMAGE_MAX_BYTES. Excludes the slot photo's own compression
// (automatic-compression-worker.ts) and the server's check and storage (domain/media.ts, media_asset_share_images).
import { SHARE_IMAGE_MAX_BYTES, shareImageSizeOf, type PhotoSlot } from "../domain/media-slots";

type Crop = { x: number; y: number; w: number; h: number };
export type ShareImage = { blob: Blob; fileName: string; width: number; height: number; contentType: "image/jpeg" };

const QUALITIES = [0.85, 0.78, 0.7, 0.6, 0.5, 0.4, 0.3];

/** The share-copy box inside the owner's crop (fractions of the photo), at the share copy's shape and centred on the crop:
 * the cover crop is a little wider than the 1200x630 card, so its sides are trimmed. Without a crop, the photo's centre. */
export function shareSourceRect(source: { width: number; height: number }, target: { width: number; height: number }, crop?: Crop): { x: number; y: number; w: number; h: number } {
  const box = crop
    ? { x: crop.x * source.width, y: crop.y * source.height, w: crop.w * source.width, h: crop.h * source.height }
    : { x: 0, y: 0, w: source.width, h: source.height };
  const ratio = target.width / target.height;
  const w = Math.min(box.w, box.h * ratio);
  const h = w / ratio;
  const x = Math.max(0, Math.min(source.width - w, box.x + (box.w - w) / 2));
  const y = Math.max(0, Math.min(source.height - h, box.y + (box.h - h) / 2));
  return { x, y, w, h };
}

/** The share copy of a cover or logo, or undefined for any other slot or when this browser cannot make one in time.
 * Never throws: the photo uploads without it, and the page then shares the photo itself. */
export async function makeShareImage(file: Blob & { name?: string }, slot: PhotoSlot, crop?: Crop): Promise<ShareImage | undefined> {
  const size = shareImageSizeOf(slot);
  if (!size || typeof OffscreenCanvas === "undefined" || typeof createImageBitmap === "undefined") return undefined;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    let canvas: OffscreenCanvas;
    try {
      const rect = shareSourceRect(bitmap, size, crop);
      canvas = new OffscreenCanvas(size.width, size.height);
      const context = canvas.getContext("2d", { alpha: false });
      if (!context) return undefined;
      // JPEG has no transparency: a logo's clear background shows white, as on a light preview card.
      context.fillStyle = "#fff";
      context.fillRect(0, 0, size.width, size.height);
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.drawImage(bitmap, rect.x, rect.y, rect.w, rect.h, 0, 0, size.width, size.height);
    } finally { bitmap.close(); }
    for (const quality of QUALITIES) {
      const blob = await canvas.convertToBlob({ type: "image/jpeg", quality });
      if (blob.type !== "image/jpeg") return undefined;
      if (blob.size > 0 && blob.size <= SHARE_IMAGE_MAX_BYTES) {
        const base = (file.name ?? "photo").replace(/(?<=.)\.[^.]+$/, "");
        return { blob, fileName: `${base}-${slot}-share.jpg`, width: size.width, height: size.height, contentType: "image/jpeg" };
      }
    }
    return undefined;
  } catch {
    return undefined;
  }
}
