// Owns drawing the owner's logo file small in the browser and handing its pixels to the pure quantiser (logo-colours.ts): the thin DOM side of reading a
// logo's dominant colours. The result is the `logoColors` the owner brand route takes; never stored, and never needed: any failure (no canvas support,
// a file the browser cannot decode) gives an empty list, and the brand step then ranks templates without colours or lets the server ask the decision model.
import { dominantLogoColours, LOGO_SAMPLE_SIDE } from "./logo-colours";

/** The sample's size: the long side at most LOGO_SAMPLE_SIDE, the shape kept, never upscaled, at least 1 px. */
export function logoSampleSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, LOGO_SAMPLE_SIDE / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** The logo's dominant `#rrggbb` colours, most dominant first (at most 6); empty when the browser cannot read the file. */
export async function logoColoursOf(file: Blob): Promise<string[]> {
  if (typeof OffscreenCanvas === "undefined" || typeof createImageBitmap === "undefined") return [];
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    try {
      const { width, height } = logoSampleSize(bitmap.width, bitmap.height);
      const context = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true });
      if (!context) return [];
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.drawImage(bitmap, 0, 0, width, height); // the canvas starts transparent: a logo with no background keeps its transparency
      return dominantLogoColours({ data: context.getImageData(0, 0, width, height).data, width, height });
    } finally { bitmap.close(); }
  } catch { return []; }
}
