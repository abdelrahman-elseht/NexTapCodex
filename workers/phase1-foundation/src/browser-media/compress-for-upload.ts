type CompressedImage = {
  blob: Blob;
  fileName: string;
  width: number;
  height: number;
  quality: number;
  format: string;
};

export type CompressionResponse =
  | { type: "complete"; buffer: ArrayBuffer; width: number; height: number; quality: number; format?: "image/avif" | "image/webp" | "image/jpeg" | "image/png"; ssim?: number; preview?: string; fallback?: { buffer: ArrayBuffer; quality: number; ssim: number } }
  | { type: "error"; message: string; code?: "no_fit" };

import { PHOTO_SLOT_PIXELS, companionSlotOf, photoSlotByteCap, photoSlotRescueCap, type PhotoSlot } from "../domain/media-slots";
import { makeShareImage, type ShareImage } from "./share-image";
export { COMPANION_SLOTS, PHOTO_SLOT_PIXELS, type PhotoSlot } from "../domain/media-slots";

type Crop = { x: number; y: number; w: number; h: number };
export type PhotoRendition = { blob: Blob; fileName: string; width: number; height: number; quality: number; contentType: "image/avif" | "image/webp" | "image/jpeg" | "image/png"; /** Blurred preview data URI (blur-preview.ts); absent when the browser made none. */ preview?: string;
  /** The WebP twin of an AVIF file (same pixels, at most the slot's cap) for guests whose phones cannot show AVIF; absent when
   *  the file is not AVIF or the browser made none (automatic-compression-worker.ts searchWebpTwin). */
  fallback?: { blob: Blob; fileName: string; quality: number } };
// companion is the second file cut from the same source: a product photo's item-window file (slot "catalog") and a logo's
// larger logo-view file (slot "logo"). Other slots have none. share is the JPEG copy of a cover or logo for link previews
// (share-image.ts); absent for other slots or when the browser could not make it (the photo uploads without it).
export type PreparedPhoto = { photo: PhotoRendition; companion?: PhotoRendition; share?: ShareImage; slot: PhotoSlot };

/** One stored file for a slot from the owner's crop, plus the companion file for a product photo or a logo.
 * The logo-view file uses the logo's own crop. Without a window crop, a product's item window is centred on the card crop
 * (or on the photo when there is no crop). */
export async function preparePhoto(file: File, slot: PhotoSlot, crop?: Crop, windowCrop?: Crop): Promise<PreparedPhoto> {
  const companionSlot = companionSlotOf(slot);
  // The share copy (cover and logo only) never fails the photo: makeShareImage answers undefined instead.
  const sharing = makeShareImage(file, slot, crop);
  if (!companionSlot) {
    const [photo, share] = await Promise.all([slotRendition(file, slot, crop), sharing]);
    return { photo, ...(share ? { share } : {}), slot };
  }
  // The two files come from separate workers, so they are made at the same time instead of one after the other.
  const [photo, companion, share] = await Promise.all([
    slotRendition(file, slot, crop),
    companionSlot === "logo-view"
      ? slotRendition(file, companionSlot, crop)
      : slotRendition(file, companionSlot, windowCrop, crop ? { x: crop.x + crop.w / 2, y: crop.y + crop.h / 2 } : undefined),
    sharing,
  ]);
  return { photo, companion, ...(share ? { share } : {}), slot };
}

/** The upload form of a prepared photo (routes/owner-media.ts): the slot file, its companion and their WebP twins, the
 *  blurred preview and the cover's or logo's JPEG share copy (WhatsApp shows no AVIF or WebP). Absent parts are left out. */
export function photoUploadForm(prepared: PreparedPhoto): FormData {
  const form = new FormData();
  form.set("slot", prepared.slot);
  form.set("photo", prepared.photo.blob, prepared.photo.fileName);
  if (prepared.photo.preview) form.set("preview", prepared.photo.preview);
  if (prepared.photo.fallback) form.set("photoWebp", prepared.photo.fallback.blob, prepared.photo.fallback.fileName);
  if (prepared.companion) form.set("companion", prepared.companion.blob, prepared.companion.fileName);
  if (prepared.companion?.fallback) form.set("companionWebp", prepared.companion.fallback.blob, prepared.companion.fallback.fileName);
  if (prepared.share) form.set("share", prepared.share.blob, prepared.share.fileName);
  return form;
}

// A worker that finished a slot file waits here for the next one, so the encoder loads once per session instead of once per
// file. Each worker runs one file at a time; idle workers close after 30 seconds. An idle worker keeps its encoder memory
// (about 120 MB), so only two wait, or four on a device that reports 8 GB of memory. A worker made by another Worker class
// (a test stub) is never reused.
const IDLE_WORKER_MS = 30_000;
const maxIdleWorkers = () => ((globalThis.navigator as { deviceMemory?: number } | undefined)?.deviceMemory ?? 0) >= 8 ? 4 : 2;
const idleWorkers: Array<{ worker: Worker; maker: typeof Worker }> = [];
let idleTimer: ReturnType<typeof setTimeout> | undefined;

function takeWorker(): Worker {
  for (let entry = idleWorkers.pop(); entry; entry = idleWorkers.pop()) {
    if (entry.maker === Worker) return entry.worker;
    entry.worker.terminate();
  }
  return new Worker(new URL("./automatic-compression-worker.js", import.meta.url), { type: "module" });
}

function returnWorker(worker: Worker) {
  worker.onmessage = null; worker.onerror = null; worker.onmessageerror = null;
  if (idleWorkers.length >= maxIdleWorkers()) { worker.terminate(); return; }
  idleWorkers.push({ worker, maker: Worker });
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => { for (const entry of idleWorkers.splice(0)) entry.worker.terminate(); }, IDLE_WORKER_MS);
}

async function slotRendition(file: File, slot: PhotoSlot, crop?: Crop, focus?: { x: number; y: number }): Promise<PhotoRendition> {
  const size = PHOTO_SLOT_PIXELS[slot];
  const worker = takeWorker();
  let reusable = false;
  try {
    const value = await new Promise<Extract<CompressionResponse, { type: "complete" }>>((resolve, reject) => {
      worker.onmessage = (event: MessageEvent<CompressionResponse>) => {
        // A worker that answered, even with an error, is still healthy and can take the next file.
        reusable = event.data?.type === "error" || event.data?.type === "complete";
        if (event.data?.type === "error") reject(Object.assign(new Error(event.data.message), { code: event.data.code }));
        else if (event.data?.type === "complete" && event.data.buffer instanceof ArrayBuffer && event.data.buffer.byteLength > 0) resolve(event.data);
        else reject(new Error("Photo preparation returned an invalid response."));
      };
      worker.onerror = (event) => reject(new Error("Photo preparation could not run. Reload the page and try again.", { cause: event.message }));
      worker.onmessageerror = () => reject(new Error("Prepared photo data could not be read."));
      worker.postMessage({ type: "photo", file, slot, crop, focus });
    });
    const format = value.format ?? "image/avif";
    const rendition: PhotoRendition = {
      blob: new Blob([value.buffer], { type: format }),
      fileName: `${file.name.replace(/(?<=.)\.[^.]+$/, "")}-${slot}.${format.split("/")[1]}`,
      width: value.width, height: value.height, quality: value.quality, contentType: format,
      ...(value.preview ? { preview: value.preview } : {}),
    };
    const twin = value.fallback;
    // A twin that is not what the worker promises is left out: the photo still uploads, guests on old phones just miss it.
    if (format === "image/avif" && twin?.buffer instanceof ArrayBuffer && twin.buffer.byteLength > 0 && twin.buffer.byteLength <= photoSlotByteCap(slot)) {
      rendition.fallback = { blob: new Blob([twin.buffer], { type: "image/webp" }), fileName: rendition.fileName.replace(/\.avif$/, ".webp"), quality: twin.quality };
    }
    // Up to the rescue size: only a photo that cannot reach the quality floor within the slot's cap goes above the cap.
    if (rendition.blob.size === 0 || rendition.blob.size > photoSlotRescueCap(slot) || rendition.width !== size.width || rendition.height !== size.height) {
      throw new Error("Photo rendition failed its size or dimensions check.");
    }
    return rendition;
  } finally { if (reusable) returnWorker(worker); else worker.terminate(); }
}

export async function compressForUpload(file: File, slot: PhotoSlot = "gallery", kind: "photo" | "logo" = "photo", focus?: { x: number; y: number }): Promise<CompressedImage> {
  const worker = new Worker(new URL("./automatic-compression-worker.js", import.meta.url), { type: "module" });
  try {
    const { buffer, width, height, quality, format = "image/avif" } = await encodeInWorker(worker, file, slot, kind, focus);
    return {
      blob: new Blob([buffer], { type: format }),
      fileName: `${file.name.replace(/(?<=.)\.[^.]+$/, "")}.${format.split("/")[1]}`,
      width,
      height,
      quality,
      format,
    };
  } finally {
    worker.terminate();
  }
}

function encodeInWorker(worker: Worker, file: File, slot: PhotoSlot, kind: "photo" | "logo", focus?: { x: number; y: number }): Promise<Extract<CompressionResponse, { type: "complete" }>> {
  return new Promise((resolve, reject) => {
    worker.onmessage = (event: MessageEvent<CompressionResponse>) => {
      const response = event.data;
      if (response?.type === "error") {
        reject(new Error(response.message));
      } else if (response?.type === "complete" && response.buffer instanceof ArrayBuffer && response.buffer.byteLength > 0) {
        resolve(response);
      } else {
        reject(new Error("Image compression returned an invalid response. Try again."));
      }
    };
    worker.onerror = (event) => {
      reject(new Error("Image compression could not run. Reload the page and try again.", { cause: event.message }));
    };
    worker.onmessageerror = () => reject(new Error("The compressed image could not be read. Try again."));
    worker.postMessage({ type: "single", file, slot, kind, focus });
  });
}

export function structuralSimilarity(a: ImageData, b: ImageData): number {
  if (a.width !== b.width || a.height !== b.height) throw new Error("SSIM inputs must have matching dimensions.");
  let total = 0; let windows = 0;
  for (let top = 0; top < a.height; top += 8) for (let left = 0; left < a.width; left += 8) {
    const width = Math.min(8, a.width - left); const height = Math.min(8, a.height - top); const count = width * height;
    let meanA = 0; let meanB = 0;
    for (let y = top; y < top + height; y += 1) for (let x = left; x < left + width; x += 1) {
      const index = (y * a.width + x) * 4;
      meanA += 0.2126 * a.data[index]! + 0.7152 * a.data[index + 1]! + 0.0722 * a.data[index + 2]!;
      meanB += 0.2126 * b.data[index]! + 0.7152 * b.data[index + 1]! + 0.0722 * b.data[index + 2]!;
    }
    meanA /= count; meanB /= count;
    let varianceA = 0; let varianceB = 0; let covariance = 0;
    for (let y = top; y < top + height; y += 1) for (let x = left; x < left + width; x += 1) {
      const index = (y * a.width + x) * 4;
      const va = 0.2126 * a.data[index]! + 0.7152 * a.data[index + 1]! + 0.0722 * a.data[index + 2]!;
      const vb = 0.2126 * b.data[index]! + 0.7152 * b.data[index + 1]! + 0.0722 * b.data[index + 2]!;
      varianceA += (va - meanA) ** 2; varianceB += (vb - meanB) ** 2; covariance += (va - meanA) * (vb - meanB);
    }
    const divisor = Math.max(1, count - 1); varianceA /= divisor; varianceB /= divisor; covariance /= divisor;
    total += ((2 * meanA * meanB + 6.5025) * (2 * covariance + 58.5225)) / ((meanA ** 2 + meanB ** 2 + 6.5025) * (varianceA + varianceB + 58.5225)); windows += 1;
  }
  return total / windows;
}
