import type { CompressionResponse } from "./compress-for-upload.js";
import type encodeAvif from "@jsquash/avif/encode.js";
import { PHOTO_SLOT_PIXELS, PHOTO_SLOT_POLICY, photoSlotByteCap, photoSlotRescueCap, type PhotoSlot } from "../domain/media-slots.js";
import { structuralSimilarity } from "./compress-for-upload.js";
import { SSIM_FLOOR, searchQuality } from "./quality-search.js";
import { makeBlurPreview } from "./blur-preview.js";

type Kind = "photo" | "logo";
type Focus = { x: number; y: number };
type CropRect = { x: number; y: number; w: number; h: number };
type Rendition = { buffer: ArrayBuffer; width: number; height: number; quality: number; format: "image/avif" | "image/webp" | "image/jpeg" | "image/png"; ssim: number; degraded?: boolean };
// "photo": one slot file from the owner's crop. "single": the shared upload path (no crop, optional focus point).
type Request = { type: "single" | "photo"; file: File; slot: PhotoSlot; kind?: Kind; focus?: Focus; crop?: CropRect };
type Candidate = Rendition;
let encoderPromise: Promise<typeof encodeAvif> | undefined;
const worker = self as DedicatedWorkerGlobalScope;

worker.onmessage = async (event: MessageEvent<Request | File>) => {
  try {
    const request: Request = event.data instanceof File ? { type: "single", file: event.data, slot: "gallery", kind: "photo" } : event.data;
    const bitmap = await createImageBitmap(request.file, { imageOrientation: "from-image" });
    try {
      const policy = PHOTO_SLOT_POLICY[request.slot];
      const { width, height } = PHOTO_SLOT_PIXELS[request.slot];
      // A source smaller than the slot is scaled up: the slot file always has the slot's exact size.
      const reference = cropAndResize(bitmap, width, height, request.focus, request.crop);
      const kind = request.kind ?? policy.kind;
      const cap = photoSlotByteCap(request.slot);
      let selected: Candidate | undefined;
      try { selected = await search(reference, kind, cap, 10, false, request.slot); } catch { /* Codec failure is eligible for WebP fallback. */ }
      if (!selected) selected = await search(reference, kind, cap, 6, true, request.slot).catch(() => undefined);
      if (!selected) selected = await searchWebp(reference, cap).catch(() => undefined);
      // An owner slot photo that cannot reach 0.95 within its cap may use up to the rescue cap instead of losing quality.
      if (!selected && request.type === "photo") selected = await searchRescue(reference, kind, photoSlotRescueCap(request.slot)).catch(() => undefined);
      // Never block the owner on size: if nothing passed the SSIM gate, take the first AVIF under the cap.
      if (!selected) selected = await searchDegraded(reference, kind, cap).catch(() => undefined);
      const original = await keepOriginal(request.file, bitmap, reference, cap, selected, request.focus, request.crop);
      if (original) selected = original;
      if (!selected) throw Object.assign(new Error("No eligible rendition. Crop or replace this image."), { code: "no_fit" });
      // The blurred preview comes from the same decoded pixels; a browser that cannot make one sends none (never blocks the photo).
      const preview = await makeBlurPreview(reference).catch(() => undefined);
      worker.postMessage({ type: "complete", ...selected, ...(preview ? { preview } : {}) }, [selected.buffer]);
    } finally { bitmap.close(); }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Image compression failed. Try a different image.";
    const code = (error as { code?: "no_fit" })?.code;
    const response: CompressionResponse = code ? { type: "error", message, code } : { type: "error", message };
    worker.postMessage(response);
  }
};

async function search(reference: ImageData, kind: Kind, cap: number, speed: number, rescue: boolean, slot: PhotoSlot): Promise<Candidate | undefined> {
  const logo = kind === "logo";
  const start = rescue ? logo ? 30 : 45 : logo ? 40 : slot === "cover" ? 45 : 50;
  const floor = rescue ? logo ? 20 : 30 : logo ? 20 : 35;
  const ceiling = rescue ? start : logo ? 70 : 70;
  const encode = await getEncoder();
  const grid = Array.from({ length: Math.floor((ceiling - floor) / 5) + 1 }, (_, index) => floor + index * 5);
  // Encodes only the levels around the answer: the same file as encoding every level of the grid (see quality-search.ts).
  const found = await searchQuality(grid, start, cap, async (quality) => {
    const buffer = await encode(reference, { quality, speed, qualityAlpha: -1, bitDepth: 8, subsample: logo ? 3 : 1, enableSharpYUV: true, tune: 2 });
    const ssim = structuralSimilarity(reference, await decodePixels(buffer));
    return { quality, bytes: buffer.byteLength, ssim, value: buffer };
  });
  return found && { buffer: found.value, width: reference.width, height: reference.height, quality: found.quality, format: "image/avif", ssim: found.ssim };
}

// Only for a photo that cannot reach SSIM 0.95 within its slot's cap: the smallest AVIF that reaches 0.95 up to the
// rescue cap (25 KB), or, when none does, the best AVIF that fits it. Every other photo never gets here.
async function searchRescue(reference: ImageData, kind: Kind, cap: number): Promise<Candidate | undefined> {
  const encode = await getEncoder();
  let low = 0, high = 90, best: Candidate | undefined, fit: Candidate | undefined;
  while (low <= high) {
    const quality = (low + high) >> 1;
    const buffer = await encode(reference, { quality, speed: 6, qualityAlpha: -1, bitDepth: 8, subsample: kind === "logo" ? 3 : 1, enableSharpYUV: true, tune: 2 });
    if (buffer.byteLength > cap) { high = quality - 1; continue; }
    const ssim = structuralSimilarity(reference, await decodePixels(buffer));
    const attempt: Candidate = { buffer, width: reference.width, height: reference.height, quality, format: "image/avif", ssim };
    if (ssim >= SSIM_FLOOR) { best = attempt; high = quality - 1; } else { if (!fit || quality > fit.quality) fit = attempt; low = quality + 1; }
  }
  return best ?? (fit && { ...fit, degraded: true });
}

// Last resort: ignores the SSIM gate and steps quality down from the floor until an AVIF fits the cap.
async function searchDegraded(reference: ImageData, kind: Kind, cap: number): Promise<Candidate | undefined> {
  const encode = await getEncoder();
  // Down to quality 0, so even a pure-noise photo at the largest slot (cover 780x378) fits its cap.
  for (const quality of [30, 25, 20, 15, 10, 5, 0]) {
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

async function keepOriginal(file: File, bitmap: ImageBitmap, reference: ImageData, cap: number, selected?: Candidate, focus?: Focus, rect?: CropRect): Promise<Candidate | undefined> {
  const supported = ["image/jpeg", "image/png", "image/webp", "image/avif"].includes(file.type);
  if (!supported || file.size > cap || bitmap.width !== reference.width || bitmap.height !== reference.height) return undefined;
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
