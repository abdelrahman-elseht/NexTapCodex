type CompressedImage = {
  blob: Blob;
  fileName: string;
  width: number;
  height: number;
  quality: number;
  format: string;
};

export type CompressionResponse =
  | { type: "complete"; buffer: ArrayBuffer; width: number; height: number; quality: number; format?: "image/avif" | "image/webp" | "image/jpeg" | "image/png"; ssim?: number }
  | { type: "photo-pair-complete"; renditions: Array<{ buffer: ArrayBuffer; width: number; height: number; quality: number; format: "image/avif" | "image/webp" | "image/jpeg" | "image/png"; ssim: number }> }
  | { type: "error"; message: string; code?: "no_fit" | "no_2x" };

import { PHOTO_SLOT_PIXELS, photoSlotByteCap, type PhotoSlot } from "../domain/media-slots";
export { PHOTO_SLOT_PIXELS, type PhotoSlot } from "../domain/media-slots";

export type PhotoRendition = { blob: Blob; fileName: string; width: number; height: number; quality: number; contentType: "image/avif" | "image/webp" | "image/jpeg" | "image/png" };
// twoX is absent when the source is too small for a 2x rendition; the 1x is then uploaded alone.
export type PhotoRenditionPair = { oneX: PhotoRendition; twoX?: PhotoRendition; slot: PhotoSlot };

export async function compressPhotoPair(file: File, slot: PhotoSlot, crop?: { x: number; y: number; w: number; h: number }): Promise<PhotoRenditionPair> {
  const size = PHOTO_SLOT_PIXELS[slot];
  const worker = new Worker(new URL("./automatic-compression-worker.js", import.meta.url), { type: "module" });
  try {
    const widths: [number, number] = [size.width, size.width * 2];
    const { renditions } = await new Promise<Extract<CompressionResponse, { type: "photo-pair-complete" }>>((resolve, reject) => {
      worker.onmessage = (event: MessageEvent<CompressionResponse>) => {
        if (event.data?.type === "error") reject(Object.assign(new Error(event.data.message), { code: event.data.code }));
        else if (event.data?.type === "photo-pair-complete" && event.data.renditions.length) resolve(event.data);
        else reject(new Error("Photo preparation returned an invalid response."));
      };
      worker.onerror = (event) => reject(new Error("Photo preparation could not run. Reload the page and try again.", { cause: event.message }));
      worker.onmessageerror = () => reject(new Error("Prepared photo data could not be read."));
      worker.postMessage({ type: "photo-pair", file, slot, crop });
    });
    if (!renditions[0]) throw new Error("Photo preparation returned no 1x rendition.");
    const rendition = (value: (typeof renditions)[number], density: "1x" | "2x"): PhotoRendition => ({
      blob: new Blob([value.buffer], { type: value.format }),
      fileName: `${file.name.replace(/(?<=.)\.[^.]+$/, "")}-${slot}-${density}.${value.format.split("/")[1]}`,
      width: value.width, height: value.height, quality: value.quality, contentType: value.format,
    });
    const oneX = rendition(renditions[0], "1x");
    const twoX = renditions[1] ? rendition(renditions[1], "2x") : undefined;
    if ([oneX, twoX].filter((item): item is PhotoRendition => Boolean(item)).some((item, index) => {
      const density = index + 1;
      const cap = photoSlotByteCap(slot, density === 1 ? "1x" : "2x");
      return item.blob.size === 0 || item.blob.size > cap || item.width !== widths[index] || item.height !== size.height * density;
    })) {
      throw new Error("Photo rendition failed its size or dimensions check.");
    }
    return twoX ? { oneX, twoX, slot } : { oneX, slot };
  } finally { worker.terminate(); }
}

export async function compressForUpload(file: File, slot: PhotoSlot = "gallery", density: "1x" | "2x" = "1x", kind: "photo" | "logo" = "photo", focus?: { x: number; y: number }): Promise<CompressedImage> {
  const worker = new Worker(new URL("./automatic-compression-worker.js", import.meta.url), { type: "module" });
  try {
    const { buffer, width, height, quality, format = "image/avif" } = await encodeInWorker(worker, file, slot, density, kind, focus);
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

function encodeInWorker(worker: Worker, file: File, slot: PhotoSlot, density: "1x" | "2x", kind: "photo" | "logo", focus?: { x: number; y: number }): Promise<Extract<CompressionResponse, { type: "complete" }>> {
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
      worker.postMessage({ type: "single", file, slot, density, kind, focus });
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
