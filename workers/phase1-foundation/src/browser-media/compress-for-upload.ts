type CompressedImage = {
  blob: Blob;
  fileName: string;
  width: number;
  height: number;
  quality: number;
  format: string;
};

export type CompressionResponse =
  | { type: "complete"; buffer: ArrayBuffer; width: number; height: number; quality: number; format?: "image/avif" | "image/webp" | "image/jpeg" | "image/png"; ssim?: number; preview?: string }
  // The answer to a "webp-twin" request: no buffer when no WebP fits the slot's cap or the browser cannot encode WebP.
  | { type: "twin"; buffer?: ArrayBuffer; quality?: number; ssim?: number }
  | { type: "error"; message: string; code?: "no_fit" };

import { PHOTO_SLOT_PIXELS, companionSlotOf, photoSlotByteCap, photoSlotRescueCap, type PhotoSlot } from "../domain/media-slots";
import { makeShareImage, type ShareImage } from "./share-image";
export { COMPANION_SLOTS, PHOTO_SLOT_PIXELS, type PhotoSlot } from "../domain/media-slots";

type Crop = { x: number; y: number; w: number; h: number };
export type PhotoRendition = { blob: Blob; fileName: string; width: number; height: number; quality: number; contentType: "image/avif" | "image/webp" | "image/jpeg" | "image/png"; /** Blurred preview data URI (blur-preview.ts); absent when the browser made none. */ preview?: string;
  /** What the WebP twin of an AVIF file is made from, later (sendWebpTwinsAfter); absent when the file is not AVIF. */
  twinSource?: { file: File; slot: PhotoSlot; crop?: Crop; focus?: { x: number; y: number } } };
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

/** The upload form of a prepared photo (routes/owner-media.ts): the slot file, its companion, the blurred preview and the
 *  cover's or logo's JPEG share copy (WhatsApp shows no AVIF or WebP). Absent parts are left out. The WebP twins follow in
 *  their own requests (sendWebpTwinsAfter). */
export function photoUploadForm(prepared: PreparedPhoto): FormData {
  const form = new FormData();
  form.set("slot", prepared.slot);
  form.set("photo", prepared.photo.blob, prepared.photo.fileName);
  if (prepared.photo.preview) form.set("preview", prepared.photo.preview);
  if (prepared.companion) form.set("companion", prepared.companion.blob, prepared.companion.fileName);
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
    if (format === "image/avif") rendition.twinSource = { file, slot, ...(crop ? { crop } : {}), ...(focus ? { focus } : {}) };
    // Up to the rescue size: only a photo that cannot reach the quality floor within the slot's cap goes above the cap.
    if (rendition.blob.size === 0 || rendition.blob.size > photoSlotRescueCap(slot) || rendition.width !== size.width || rendition.height !== size.height) {
      throw new Error("Photo rendition failed its size or dimensions check.");
    }
    return rendition;
  } finally { if (reusable) returnWorker(worker); else worker.terminate(); }
}

/**
 * The WebP twins of a prepared photo (owner decision 2026-12-18): guests whose phones cannot show AVIF get them. Called
 * once the AVIF upload has been sent, so the owner waits exactly as long as for the AVIF alone: the twins are encoded in
 * workers while that upload travels, then each goes to its own file through send (routes/owner-media.ts, POST
 * /media/:assetId/webp). Never fails: a twin that cannot be made or sent, a failed upload or a closed page leaves the photo
 * AVIF-only, with nothing shown to the owner. Resolves with the number of twins sent.
 */
export async function sendWebpTwinsAfter(prepared: PreparedPhoto, uploading: Promise<{ id: string; companionAssetId?: string | null }>,
  send: (assetId: string, slot: PhotoSlot, webp: Blob) => Promise<unknown>): Promise<number> {
  const twins = Promise.all([prepared.photo, prepared.companion].map((rendition) => rendition ? webpTwinOf(rendition).catch(() => undefined) : undefined));
  const uploaded = await uploading.catch(() => undefined);
  if (!uploaded) return 0;
  const [photoTwin, companionTwin] = await twins;
  const parts = [
    { assetId: uploaded.id, slot: prepared.photo.twinSource?.slot, webp: photoTwin },
    { assetId: uploaded.companionAssetId, slot: prepared.companion?.twinSource?.slot, webp: companionTwin },
  ];
  let sent = 0;
  for (const { assetId, slot, webp } of parts) {
    if (!assetId || !slot || !webp) continue;
    if (await send(assetId, slot, webp).then(() => true, () => false)) sent += 1;
  }
  return sent;
}

/** One rendition's WebP twin from its worker (automatic-compression-worker.ts "webp-twin"), or undefined when none fits. */
async function webpTwinOf(rendition: PhotoRendition): Promise<Blob | undefined> {
  const source = rendition.twinSource;
  if (!source) return undefined;
  const worker = takeWorker();
  let reusable = false;
  try {
    const buffer = await new Promise<ArrayBuffer | undefined>((resolve, reject) => {
      worker.onmessage = (event: MessageEvent<CompressionResponse>) => {
        reusable = event.data?.type === "twin" || event.data?.type === "error";
        resolve(event.data?.type === "twin" && event.data.buffer instanceof ArrayBuffer ? event.data.buffer : undefined);
      };
      worker.onerror = () => reject(new Error("WebP twin could not run."));
      worker.onmessageerror = () => reject(new Error("WebP twin data could not be read."));
      worker.postMessage({ type: "webp-twin", ...source });
    });
    // A twin that is not what the worker promises is left out: guests on old phones just miss it.
    return buffer && buffer.byteLength > 0 && buffer.byteLength <= photoSlotByteCap(source.slot) ? new Blob([buffer], { type: "image/webp" }) : undefined;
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
