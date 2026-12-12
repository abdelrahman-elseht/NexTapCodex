// Owns the blurred preview of an owner photo, made in the owner's browser from the photo's decoded pixels (about 16 px on
// the long side, WebP, a data URI of at most MEDIA_PREVIEW_TARGET_CHARS characters). Excludes validation and storage
// (domain/media-preview.ts, domain/media.ts) and the photo's own compression (automatic-compression-worker.ts).
import { MEDIA_PREVIEW_TARGET_CHARS } from "../domain/media-preview";

const LONG_SIDE = 16;
const QUALITIES = [0.5, 0.3, 0.15, 0.05];

/** A tiny WebP data URI of the pixels, or undefined when the browser cannot encode WebP or no quality fits the size. */
export async function makeBlurPreview(pixels: ImageData): Promise<string | undefined> {
  const scale = Math.min(1, LONG_SIDE / Math.max(pixels.width, pixels.height));
  const width = Math.max(1, Math.round(pixels.width * scale));
  const height = Math.max(1, Math.round(pixels.height * scale));
  let source = new OffscreenCanvas(pixels.width, pixels.height);
  source.getContext("2d")?.putImageData(pixels, 0, 0);
  // Halving steps keep the colours of the whole photo; one big step would sample a few pixels only.
  while (source.width > width * 2 || source.height > height * 2) {
    const next = new OffscreenCanvas(Math.max(width, Math.ceil(source.width / 2)), Math.max(height, Math.ceil(source.height / 2)));
    const context = next.getContext("2d");
    if (!context) return undefined;
    context.imageSmoothingQuality = "high";
    context.drawImage(source, 0, 0, next.width, next.height);
    source = next;
  }
  const small = new OffscreenCanvas(width, height);
  // No alpha channel: the preview is opaque, and the WebP without alpha is smaller.
  const context = small.getContext("2d", { alpha: false });
  if (!context) return undefined;
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, width, height);
  for (const quality of QUALITIES) {
    const blob = await small.convertToBlob({ type: "image/webp", quality });
    if (blob.type !== "image/webp") return undefined;
    const uri = `data:image/webp;base64,${toBase64(bareWebp(new Uint8Array(await blob.arrayBuffer())))}`;
    if (uri.length <= MEDIA_PREVIEW_TARGET_CHARS) return uri;
  }
  return undefined;
}

// Chrome writes an extended WebP: the picture plus about 500 bytes of colour profile, which is more than the picture itself at
// 16 px. The picture chunk alone in a plain RIFF container shows the same (sRGB assumed) and is a fifth of the size. A file
// with an alpha chunk, or one that is not an extended WebP, is returned as it is.
function bareWebp(file: Uint8Array): Uint8Array {
  const text = (at: number) => String.fromCharCode(...file.subarray(at, at + 4));
  if (file.length < 30 || text(12) !== "VP8X") return file;
  let picture: Uint8Array | undefined;
  for (let at = 12; at + 8 <= file.length;) {
    const id = text(at);
    const size = file[at + 4]! | file[at + 5]! << 8 | file[at + 6]! << 16 | file[at + 7]! << 24;
    const end = at + 8 + size + (size & 1);
    if (id === "ALPH" || end > file.length + 1) return file;
    if (id === "VP8 " || id === "VP8L") picture = file.subarray(at, Math.min(end, file.length));
    at = end;
  }
  if (!picture) return file;
  const out = new Uint8Array(12 + picture.length + (picture.length & 1));
  out.set(file.subarray(0, 4), 0);
  new DataView(out.buffer).setUint32(4, out.length - 8, true);
  out.set(file.subarray(8, 12), 8);
  out.set(picture, 12);
  return out;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
