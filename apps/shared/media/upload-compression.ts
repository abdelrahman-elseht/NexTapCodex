// Owns shared browser media preprocessing for bounded AVIF/WebP uploads.
import { compressForUpload } from "@/workers/phase1-foundation/src/browser-media/compress-for-upload";
import { photoSlotByteCap, type PhotoSlot } from "@/workers/phase1-foundation/src/domain/media-slots";

const MAX_NATIVE_FALLBACK_PIXELS = 12_000_000;

type NativeWebpEncoder = (file: File, maxBytes: number) => Promise<Blob | null>;
type UploadRendition = { slot?: PhotoSlot; density?: "1x" | "2x"; kind?: "photo" | "logo"; focus?: { x: number; y: number } };
type UploadType = "image/avif" | "image/webp";

export class MediaUploadError extends Error {
  constructor(readonly reason: "too_large" | "compression_failed" | "unsupported") {
    super(reason === "too_large" ? "Image cannot be compressed below the photo size limit." : reason === "unsupported" ? "Image processing is not supported by this browser." : "Image compression failed.");
    this.name = "MediaUploadError";
  }
}

export async function prepareMediaUpload(
  file: File,
  compress: typeof compressForUpload = compressForUpload,
  encodeWebp: NativeWebpEncoder = encodeNativeWebp,
  rendition: UploadRendition = {},
): Promise<File> {
  const slot = rendition.slot ?? "gallery";
  const density = rendition.density ?? "1x";
  const maxBytes = photoSlotByteCap(slot, density);
  if (isUploadType(file.type) && file.size <= maxBytes) return file;

  let compressed: Awaited<ReturnType<typeof compressForUpload>> | undefined;
  try {
    compressed = await compress(file, slot, density, rendition.kind ?? "photo", rendition.focus);
  } catch {
    // The browser-native encoder is a bounded fallback for worker/WASM failures.
  }
  if (compressed && isUploadType(compressed.blob.type) && compressed.format === compressed.blob.type && compressed.blob.size <= maxBytes) {
    return new File([compressed.blob], compressed.fileName, { type: compressed.blob.type, lastModified: file.lastModified });
  }

  let webp: Blob | null = null;
  let webpUnsupported = encodeWebp === encodeNativeWebp && (typeof Worker !== "function" || typeof OffscreenCanvas !== "function");
  try {
    webp = await encodeWebp(file, maxBytes);
  } catch {
    webpUnsupported ||= encodeWebp === encodeNativeWebp && (typeof Worker !== "function" || typeof OffscreenCanvas !== "function");
  }
  if (webp?.type === "image/webp" && webp.size <= maxBytes) {
    return new File([webp], `${file.name.replace(/(?<=.)\.[^.]+$/, "")}.webp`, { type: "image/webp", lastModified: file.lastModified });
  }
  const oversized = (compressed && isUploadType(compressed.blob.type) && compressed.blob.size > maxBytes) || (webp?.type === "image/webp" && webp.size > maxBytes);
  throw new MediaUploadError(oversized ? "too_large" : webpUnsupported ? "unsupported" : "compression_failed");
}

function isUploadType(type: string): type is UploadType {
  return type === "image/avif" || type === "image/webp";
}

async function encodeNativeWebp(file: File, maxBytes: number): Promise<Blob | null> {
  if (typeof Worker !== "function" || typeof OffscreenCanvas !== "function") return null;
  const worker = new Worker(new URL("./webp-encoder.worker.ts", import.meta.url), { type: "module" });
  return new Promise<Blob | null>((resolve, reject) => {
    worker.onmessage = (event: MessageEvent<{ blob: Blob | null }>) => {
      worker.terminate();
      resolve(event.data.blob);
    };
    worker.onerror = () => {
      worker.terminate();
      reject(new Error("Native WebP worker failed"));
    };
    worker.postMessage({ file, maxBytes, maxPixels: MAX_NATIVE_FALLBACK_PIXELS });
  });
}
