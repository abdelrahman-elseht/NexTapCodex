// Owns the throwaway copy of an onboarding photo that is sent to the AI models to be read (menu and brand routes,
// routes/owner-onboarding.ts): a JPEG made in the owner's browser from the owner's original file, at most AI_IMAGE_MAX_SIDE
// pixels on its long side and at most AI_IMAGE_MAX_BYTES, encoded with the canvas at falling quality. It is never stored.
// The menu read also gets a larger copy (makeMenuCopies: capped by pixels and its own byte cap) for the vision model; the d1 copy above stays small.
// Excludes the page's own slot compression (automatic-compression-worker.ts, compress-for-upload.ts) and the limits
// themselves (domain/ai-image-limits.ts).
import { AI_IMAGE_MAX_BYTES, AI_IMAGE_MAX_SIDE, AI_MENU_READ_MAX_BYTES, AI_MENU_READ_MAX_PIXELS } from "../domain/ai-image-limits";

export type AiReadingCopy = { blob: Blob; width: number; height: number; contentType: "image/jpeg" };

const QUALITIES = [0.85, 0.75, 0.65, 0.5, 0.4, 0.3];
/** Smaller sizes tried, as fractions of the first, when even the lowest quality is over the byte cap. */
const SHRINK_STEPS = [1, 0.8, 0.64, 0.5];

/** The copy's size: the long side cut to AI_IMAGE_MAX_SIDE (times `shrink`), the shape kept, never upscaled, at least 1 px. */
export function readingCopySize(width: number, height: number, shrink = 1): { width: number; height: number } {
  const scale = Math.min(1, AI_IMAGE_MAX_SIDE / Math.max(width, height)) * shrink;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** The menu read copy's size: at most AI_MENU_READ_MAX_PIXELS pixels (times `shrink`), the shape kept, never upscaled, at least 1 px; no limit on the long side. */
export function menuReadCopySize(width: number, height: number, shrink = 1): { width: number; height: number } {
  const scale = Math.min(1, Math.sqrt(AI_MENU_READ_MAX_PIXELS / Math.max(1, width * height))) * shrink;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

type CopyPlan = { size: (width: number, height: number, shrink: number) => { width: number; height: number }; maxBytes: number };
const GUARD_PLAN: CopyPlan = { size: readingCopySize, maxBytes: AI_IMAGE_MAX_BYTES };
const MENU_READ_PLAN: CopyPlan = { size: menuReadCopySize, maxBytes: AI_MENU_READ_MAX_BYTES };

async function encode(bitmap: ImageBitmap, plan: CopyPlan): Promise<AiReadingCopy> {
  for (const shrink of SHRINK_STEPS) {
    const { width, height } = plan.size(bitmap.width, bitmap.height, shrink);
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("ai_reading_copy_unsupported");
    // JPEG has no transparency: a clear background shows white, as on a printed menu.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, width, height);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, width, height);
    for (const quality of QUALITIES) {
      const blob = await canvas.convertToBlob({ type: "image/jpeg", quality });
      if (blob.type !== "image/jpeg") throw new Error("ai_reading_copy_unsupported");
      if (blob.size > 0 && blob.size <= plan.maxBytes) return { blob, width, height, contentType: "image/jpeg" };
    }
  }
  throw new Error("ai_reading_copy_too_large");
}

async function decode(file: Blob): Promise<ImageBitmap> {
  if (typeof OffscreenCanvas === "undefined" || typeof createImageBitmap === "undefined") throw new Error("ai_reading_copy_unsupported");
  return createImageBitmap(file, { imageOrientation: "from-image" });
}

/** The reading copy of the owner's original photo (the d1 limits). Throws when the browser cannot decode or encode it, or no size and quality fit the cap. */
export async function makeAiReadingCopy(file: Blob): Promise<AiReadingCopy> {
  const bitmap = await decode(file);
  try { return await encode(bitmap, GUARD_PLAN); } finally { bitmap.close(); }
}

/** A menu photo's two copies: `guard` (d1's limits, sent as the photo) and `read` (larger, for the vision model), null when it would not be bigger than `guard`. */
export async function makeMenuCopies(file: Blob): Promise<{ guard: AiReadingCopy; read: AiReadingCopy | null }> {
  const bitmap = await decode(file);
  try {
    const guard = await encode(bitmap, GUARD_PLAN);
    const wanted = menuReadCopySize(bitmap.width, bitmap.height);
    if (wanted.width * wanted.height <= guard.width * guard.height) return { guard, read: null };
    // A failure of the larger copy never loses the page: the vision model then reads the guard copy.
    return { guard, read: await encode(bitmap, MENU_READ_PLAN).catch(() => null) };
  } finally { bitmap.close(); }
}
