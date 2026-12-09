// Owns shared browser media preprocessing for bounded AVIF/WebP uploads.
import { compressForUpload } from "@/workers/phase1-foundation/src/browser-media/compress-for-upload";

export const MEDIA_UPLOAD_MAX_BYTES = 16_000;
const MAX_NATIVE_FALLBACK_PIXELS = 12_000_000;

type NativeWebpEncoder = (file: File) => Promise<Blob | null>;

export class MediaUploadError extends Error {
  constructor(readonly reason: "too_large" | "compression_failed" | "unsupported") {
    super(reason === "too_large" ? "Image cannot be compressed below 16,000 bytes." : reason === "unsupported" ? "Image processing is not supported by this browser." : "Image compression failed.");
    this.name = "MediaUploadError";
  }
}

export async function prepareMediaUpload(
  file: File,
  compress: typeof compressForUpload = compressForUpload,
  encodeWebp: NativeWebpEncoder = encodeNativeWebp,
): Promise<File> {
  if (file.type === "image/avif" && file.size <= MEDIA_UPLOAD_MAX_BYTES) return file;

  let compressed: Awaited<ReturnType<typeof compressForUpload>> | undefined;
  try {
    compressed = await compress(file);
  } catch {
    // The browser-native encoder is a bounded fallback for worker/WASM failures.
  }
  if (compressed?.format === "image/avif" && compressed.blob.type === "image/avif" && compressed.blob.size <= MEDIA_UPLOAD_MAX_BYTES) {
    return new File([compressed.blob], compressed.fileName, { type: "image/avif", lastModified: file.lastModified });
  }

  let webp: Blob | null = null;
  let webpUnsupported = encodeWebp === encodeNativeWebp && (typeof Worker !== "function" || typeof OffscreenCanvas !== "function");
  try {
    webp = await encodeWebp(file);
  } catch {
    webpUnsupported ||= encodeWebp === encodeNativeWebp && (typeof Worker !== "function" || typeof OffscreenCanvas !== "function");
  }
  if (webp?.type === "image/webp" && webp.size <= MEDIA_UPLOAD_MAX_BYTES) {
    return new File([webp], `${file.name.replace(/(?<=.)\.[^.]+$/, "")}.webp`, { type: "image/webp", lastModified: file.lastModified });
  }
  throw new MediaUploadError((compressed?.blob?.type === "image/avif" && compressed.blob.size > MEDIA_UPLOAD_MAX_BYTES) || (webp?.type === "image/webp" && webp.size > MEDIA_UPLOAD_MAX_BYTES) ? "too_large" : webpUnsupported ? "unsupported" : "compression_failed");
}

async function encodeNativeWebp(file: File): Promise<Blob | null> {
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
    worker.postMessage({ file, maxBytes: MEDIA_UPLOAD_MAX_BYTES, maxPixels: MAX_NATIVE_FALLBACK_PIXELS });
  });
}
