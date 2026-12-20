// Owns the throwaway copy of an onboarding photo that is sent to the AI models to be read (menu and brand routes,
// routes/owner-onboarding.ts): a JPEG made in the owner's browser from the owner's original file, at most AI_IMAGE_MAX_SIDE
// pixels on its long side and at most AI_IMAGE_MAX_BYTES, encoded with the canvas at falling quality. It is never stored.
// Excludes the page's own slot compression (automatic-compression-worker.ts, compress-for-upload.ts) and the limits
// themselves (domain/ai-image-limits.ts).
import { AI_IMAGE_MAX_BYTES, AI_IMAGE_MAX_SIDE } from "../domain/ai-image-limits";

export type AiReadingCopy = { blob: Blob; width: number; height: number; contentType: "image/jpeg" };

const QUALITIES = [0.85, 0.75, 0.65, 0.5, 0.4, 0.3];
/** Smaller sizes tried, as fractions of the first, when even the lowest quality is over the byte cap. */
const SHRINK_STEPS = [1, 0.8, 0.64, 0.5];

/** The copy's size: the long side cut to AI_IMAGE_MAX_SIDE (times `shrink`), the shape kept, never upscaled, at least 1 px. */
export function readingCopySize(width: number, height: number, shrink = 1): { width: number; height: number } {
  const scale = Math.min(1, AI_IMAGE_MAX_SIDE / Math.max(width, height)) * shrink;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** The reading copy of the owner's original photo. Throws when the browser cannot decode or encode it, or no size and quality fit the cap. */
export async function makeAiReadingCopy(file: Blob): Promise<AiReadingCopy> {
  if (typeof OffscreenCanvas === "undefined" || typeof createImageBitmap === "undefined") throw new Error("ai_reading_copy_unsupported");
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    for (const shrink of SHRINK_STEPS) {
      const { width, height } = readingCopySize(bitmap.width, bitmap.height, shrink);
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
        if (blob.size > 0 && blob.size <= AI_IMAGE_MAX_BYTES) return { blob, width, height, contentType: "image/jpeg" };
      }
    }
    throw new Error("ai_reading_copy_too_large");
  } finally { bitmap.close(); }
}
