import type { CompressionResponse } from "./compress-for-upload.js";
import type encodeAvif from "@jsquash/avif/encode.js";
import { PHOTO_SLOT_PIXELS, PHOTO_SLOT_POLICY, OWNER_PHOTO_MAX_BYTES, type PhotoSlot } from "../domain/media-slots.js";
import { structuralSimilarity } from "./compress-for-upload.js";

type Kind = "photo" | "logo";
type Density = "1x" | "2x";
type Focus = { x: number; y: number };
type CropRect = { x: number; y: number; w: number; h: number };
type Rendition = { buffer: ArrayBuffer; width: number; height: number; quality: number; format: "image/avif" | "image/webp" | "image/jpeg" | "image/png"; ssim: number; degraded?: boolean };
type Request = { type: "single" | "photo-pair"; file: File; slot: PhotoSlot; density?: Density; kind?: Kind; focus?: Focus; crop?: CropRect };
type Candidate = Rendition;
let encoderPromise: Promise<typeof encodeAvif> | undefined;
const worker = self as DedicatedWorkerGlobalScope;

worker.onmessage = async (event: MessageEvent<Request | File>) => {
  try {
    const request: Request = event.data instanceof File ? { type: "single", file: event.data, slot: "gallery", density: "1x", kind: "photo" } : event.data;
    const bitmap = await createImageBitmap(request.file, { imageOrientation: "from-image" });
    try {
      const policy = PHOTO_SLOT_POLICY[request.slot];
      const densities: Density[] = request.type === "single" ? [request.density ?? "1x"] : policy.densities.map((value) => value === 1 ? "1x" : "2x");
      const results: Rendition[] = [];
      for (const density of densities) {
        const scale = density === "2x" ? 2 : 1;
        const { width, height } = PHOTO_SLOT_PIXELS[request.slot];
        if (density === "2x" && (bitmap.width < width * 2 || bitmap.height < height * 2)) continue;
        const reference = cropAndResize(bitmap, width * scale, height * scale, request.focus, request.crop);
        const kind = request.kind ?? policy.kind;
        const soft = 1024 * policy.softKiB[scale - 1]!;
        const cap = Math.min(OWNER_PHOTO_MAX_BYTES, 1024 * policy.capKiB[scale - 1]!);
        let selected: Candidate | undefined;
        try { selected = await search(reference, kind, density, soft, cap, 10, false, request.slot); } catch { /* Codec failure is eligible for WebP fallback. */ }
        if (!selected && (density === "1x" || kind === "logo")) {
          selected = await search(reference, kind, density, soft, cap, 6, true, request.slot).catch(() => undefined);
        }
        if (!selected && density === "1x") selected = await searchWebp(reference, cap).catch(() => undefined);
        // Never block the owner on size: if nothing passed the SSIM gate, take the first AVIF under the cap.
        if (!selected && density === "1x") selected = await searchDegraded(reference, kind, cap).catch(() => undefined);
        const original = await keepOriginal(request.file, bitmap, reference, density, cap, selected, request.focus, request.crop);
        if (original) selected = original;
        if (selected) results.push(selected);
        else if (density === "1x") throw Object.assign(new Error("No eligible rendition. Crop or replace this image."), { code: "no_fit" });
      }
      if (request.type === "single") {
        const selected = results[0];
        if (!selected) throw Object.assign(new Error("No 2x rendition is available."), { code: "no_2x" });
        worker.postMessage({ type: "complete", ...selected }, [selected.buffer]);
      } else worker.postMessage({ type: "photo-pair-complete", renditions: results }, results.map((result) => result.buffer));
    } finally { bitmap.close(); }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Image compression failed. Try a different image.";
    const code = (error as { code?: "no_fit" | "no_2x" })?.code;
    const response: CompressionResponse = code ? { type: "error", message, code } : { type: "error", message };
    worker.postMessage(response);
  }
};

async function search(reference: ImageData, kind: Kind, density: Density, soft: number, cap: number, speed: number, rescue: boolean, slot: PhotoSlot): Promise<Candidate | undefined> {
  const logo = kind === "logo";
  const start = rescue ? logo ? 30 : 45 : logo ? 40 : density === "2x" && slot === "cover" ? 45 : 50;
  const floor = rescue ? logo ? 20 : 30 : logo ? 20 : 35;
  const ceiling = rescue ? start : logo ? 70 : 70;
  const encode = await getEncoder();
  const qualities = [start, ...Array.from({ length: Math.floor((ceiling - floor) / 5) + 1 }, (_, index) => floor + index * 5).filter((q) => q !== start)];
  const attempts: Candidate[] = [];
  let first: Candidate | undefined;
  for (const quality of qualities) {
    const buffer = await encode(reference, { quality, speed, qualityAlpha: -1, bitDepth: 8, subsample: logo ? 3 : 1, enableSharpYUV: true, tune: 2 });
    const ssim = structuralSimilarity(reference, await decodePixels(buffer));
    const attempt: Candidate = { buffer, width: reference.width, height: reference.height, quality, format: "image/avif", ssim };
    if (!first) first = attempt;
    if (buffer.byteLength <= cap && ssim >= 0.95) attempts.push(attempt);
    if (quality === start && ssim < 0.95 && buffer.byteLength <= cap) {
      for (const next of qualities.filter((q) => q > start)) {
        const nextBuffer = await encode(reference, { quality: next, speed, qualityAlpha: -1, bitDepth: 8, subsample: logo ? 3 : 1, enableSharpYUV: true, tune: 2 });
        const nextSsim = structuralSimilarity(reference, await decodePixels(nextBuffer));
        if (nextBuffer.byteLength <= cap && nextSsim >= 0.95) attempts.push({ buffer: nextBuffer, width: reference.width, height: reference.height, quality: next, format: "image/avif", ssim: nextSsim });
      }
    }
  }
  if (first && first.ssim >= 0.95 && first.buffer.byteLength > soft) {
    for (const attempt of attempts) if (attempt.buffer.byteLength <= soft) return attempts.sort((a, b) => a.buffer.byteLength - b.buffer.byteLength)[0];
  }
  return attempts.sort((a, b) => a.buffer.byteLength - b.buffer.byteLength)[0];
}

// Last resort: ignores the SSIM gate and steps quality down from the floor until an AVIF fits the cap.
async function searchDegraded(reference: ImageData, kind: Kind, cap: number): Promise<Candidate | undefined> {
  const encode = await getEncoder();
  for (const quality of [30, 25, 20, 15, 10]) {
    const buffer = await encode(reference, { quality, speed: 6, qualityAlpha: -1, bitDepth: 8, subsample: kind === "logo" ? 3 : 1, enableSharpYUV: true, tune: 2 });
    if (buffer.byteLength <= cap) {
      const ssim = structuralSimilarity(reference, await decodePixels(buffer));
      return { buffer, width: reference.width, height: reference.height, quality, format: "image/avif", ssim, degraded: true };
    }
  }
  return undefined;
}

async function searchWebp(reference: ImageData, cap: number): Promise<Candidate | undefined> {
  const attempts: Candidate[] = [];
  for (const quality of [60, ...Array.from({ length: 9 }, (_, index) => 40 + index * 5).filter((q) => q !== 60)]) {
    const canvas = new OffscreenCanvas(reference.width, reference.height);
    canvasContext(canvas).putImageData(reference, 0, 0);
    const blob = await canvas.convertToBlob({ type: "image/webp", quality: quality / 100 });
    if (blob.type !== "image/webp") continue;
    const buffer = await blob.arrayBuffer();
    const ssim = structuralSimilarity(reference, await decodePixels(buffer));
    if (buffer.byteLength <= cap && ssim >= 0.95) attempts.push({ buffer, width: reference.width, height: reference.height, quality, format: "image/webp", ssim });
  }
  return attempts.sort((a, b) => a.buffer.byteLength - b.buffer.byteLength)[0];
}

export function cropAndResize(bitmap: ImageBitmap, width: number, height: number, focus: Focus = { x: 0.5, y: 0.5 }, rect?: CropRect): ImageData {
  const ratio = width / height;
  const cropWidth = rect ? rect.w * bitmap.width : bitmap.width / bitmap.height > ratio ? bitmap.height * ratio : bitmap.width;
  const cropHeight = rect ? rect.h * bitmap.height : bitmap.width / bitmap.height > ratio ? bitmap.height : bitmap.width / ratio;
  const x = rect ? Math.max(0, Math.min(bitmap.width-cropWidth, rect.x*bitmap.width)) : Math.max(0, Math.min(bitmap.width - cropWidth, bitmap.width * focus.x - cropWidth / 2));
  const y = rect ? Math.max(0, Math.min(bitmap.height-cropHeight, rect.y*bitmap.height)) : Math.max(0, Math.min(bitmap.height - cropHeight, bitmap.height * focus.y - cropHeight / 2));
  const canvas = new OffscreenCanvas(width, height);
  const context = canvasContext(canvas);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, x, y, cropWidth, cropHeight, 0, 0, width, height);
  return context.getImageData(0, 0, width, height);
}

async function keepOriginal(file: File, bitmap: ImageBitmap, reference: ImageData, density: Density, cap: number, selected?: Candidate, focus?: Focus, rect?: CropRect): Promise<Candidate | undefined> {
  const supported = ["image/jpeg", "image/png", "image/webp", "image/avif"].includes(file.type);
  if (!supported || file.size > cap || bitmap.width !== reference.width || bitmap.height !== reference.height || density !== "1x") return undefined;
  const pixels = cropAndResize(bitmap, reference.width, reference.height, focus, rect);
  const buffer = await file.arrayBuffer();
  const ssim = structuralSimilarity(reference, pixels);
  if (ssim < 0.95 || (selected && file.size >= selected.buffer.byteLength)) return undefined;
  return { buffer, width: bitmap.width, height: bitmap.height, quality: 100, format: file.type as Candidate["format"], ssim };
}

async function decodePixels(buffer: ArrayBuffer): Promise<ImageData> {
  const bitmap = await createImageBitmap(new Blob([buffer]));
  try { const canvas = new OffscreenCanvas(bitmap.width, bitmap.height); const context = canvasContext(canvas); context.drawImage(bitmap, 0, 0); return context.getImageData(0, 0, bitmap.width, bitmap.height); } finally { bitmap.close(); }
}
function getEncoder(): Promise<typeof encodeAvif> { encoderPromise ??= import("@jsquash/avif/encode.js").then(({ default: encode }) => encode); return encoderPromise; }
function canvasContext(canvas: OffscreenCanvas): OffscreenCanvasRenderingContext2D {
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Image processing is unavailable in this browser.");
  return context;
}
