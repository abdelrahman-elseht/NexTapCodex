// Owns reading a photo's width and height from its header (PNG IHDR, JPEG start-of-frame) without decoding it, and what
// that means for the decision model: Liquid d1 reads a photo in 32 by 32 pixel patches, allows 10,000 patches per request
// and bills 1.5 input tokens per patch once per call, however many questions it asks (measured: a 1200x1600 photo with several
// questions cost 3,127 prompt tokens in all). Excludes resizing; photos are made smaller in the browser.

export interface ImageSize { width: number; height: number }

export const D1_PATCH_PIXELS = 32;
export const D1_MAX_PATCHES = 10_000;
export const D1_TOKENS_PER_PATCH = 1.5;

/** The photo's size from its header, or null when the bytes are not a PNG or JPEG this can read. */
/** The photo types d1 reads (PNG and JPEG); anything else is not sent to it. */
export const isD1ImageType = (mimeType: string): boolean => /^image\/(png|jpe?g)$/i.test(mimeType);

export function imageSize(bytes: ArrayBuffer): ImageSize | null {
  const view = new DataView(bytes);
  if (view.byteLength >= 24 && view.getUint32(0) === 0x89504e47 && view.getUint32(12) === 0x49484452) {
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return null;
  let offset = 2;
  while (offset + 9 < view.byteLength) {
    if (view.getUint8(offset) !== 0xff) return null;
    const marker = view.getUint8(offset + 1);
    if (marker === 0xff) { offset += 1; continue; }
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { offset += 2; continue; }
    const length = view.getUint16(offset + 2);
    // Start-of-frame markers (baseline, progressive and the rest), but not DHT (c4), JPG (c8) or DAC (cc).
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: view.getUint16(offset + 5), width: view.getUint16(offset + 7) };
    }
    if (length < 2) return null;
    offset += 2 + length;
  }
  return null;
}

export function d1Patches(size: ImageSize): number {
  return Math.ceil(size.width / D1_PATCH_PIXELS) * Math.ceil(size.height / D1_PATCH_PIXELS);
}

/** The input tokens the photo alone should add to a d1 call: billed once, not per question. */
export function d1ImageTokens(size: ImageSize): number {
  return Math.ceil(d1Patches(size) * D1_TOKENS_PER_PATCH);
}
