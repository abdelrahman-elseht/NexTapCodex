import { MAX_TRANSPORT_BYTES } from "../../../../../src/lib/media/limits";
import { inspectStillRaster } from "../../../../../src/lib/media/inspect";
import type { ImageTransformer, ImageTransformerInput, ImageTransformerOutput, OwnedPrivateMediaReference, PublicationArtifactScope, PublicationMediaKey } from "../../publication-contracts";

const VARIANT_WIDTHS = [320, 640, 1280] as const;
const MAX_DERIVATIVE_BYTES = 1024 * 1024;
const MAX_TOTAL_DERIVATIVE_BYTES = 3 * MAX_DERIVATIVE_BYTES;
const MAX_SOURCE_PIXELS = 4_000_000;
const MAX_SOURCE_DIMENSION = 4096;
const SHA256 = /^[a-f0-9]{64}$/;

export type PrivateMediaObject = {
  key: string;
  size: number;
  body: ReadableStream<Uint8Array>;
};

export type PublicationMediaBucket = {
  get(key: string): Promise<PrivateMediaObject | null>;
  put(key: string, value: Uint8Array, options?: { httpMetadata?: { contentType?: string; cacheControl?: string } }): Promise<unknown>;
};

export type PreparedMediaVariant = {
  sourceMediaId: string;
  width: number;
  height: number;
  key: PublicationMediaKey;
  stagingKey: string;
  byteLength: number;
  contentType: "image/webp";
  sha256: string;
};

export type MediaPreparationError =
  | { code: "media_missing"; mediaId: string }
  | { code: "media_owner_mismatch"; mediaId: string; expectedBusinessId: string; actualBusinessId: string }
  | { code: "media_hash_mismatch"; mediaId: string }
  | { code: "media_invalid"; mediaId: string; reason: string }
  | { code: "avif_decode_unavailable"; mediaId: string; reason: "entitlement_required" | "decoder_unavailable" }
  | { code: "media_transform_failed"; mediaId: string; reason: string }
  | { code: "artifact_upload_failed"; key: string; reason: string }
  | { code: "manifest_verification_failed"; key: string; reason: string };

export class MediaPreparationFailure extends Error {
  constructor(readonly detail: MediaPreparationError) {
    super(detail.code);
    this.name = "MediaPreparationFailure";
  }
}

/** Reads only the private R2 key in trusted metadata; no source URL is fetched. */
export async function preparePublicationMedia(
  source: OwnedPrivateMediaReference,
  expectedBusinessId: string,
  scope: PublicationArtifactScope,
  privateMedia: Pick<PublicationMediaBucket, "get">,
  stagingMedia: PublicationMediaBucket,
  transformer: ImageTransformer,
): Promise<PreparedMediaVariant[]> {
  if (source.businessId !== expectedBusinessId) {
    throw new MediaPreparationFailure({ code: "media_owner_mismatch", mediaId: source.mediaId, expectedBusinessId, actualBusinessId: source.businessId });
  }
  if (!source.privateObjectKey.startsWith(`pending/${expectedBusinessId}/`)
      || !Number.isSafeInteger(source.byteLength) || source.byteLength < 1 || source.byteLength > MAX_TRANSPORT_BYTES
      || !SHA256.test(source.sha256)) {
    throw new MediaPreparationFailure({ code: "media_invalid", mediaId: source.mediaId, reason: "invalid_private_metadata" });
  }
  const object = await privateMedia.get(source.privateObjectKey);
  if (!object || object.key !== source.privateObjectKey || object.size !== source.byteLength) {
    throw new MediaPreparationFailure({ code: "media_missing", mediaId: source.mediaId });
  }
  const bytes = await readBounded(object.body, MAX_TRANSPORT_BYTES);
  if (bytes.byteLength !== source.byteLength || await sha256(bytes) !== source.sha256) {
    throw new MediaPreparationFailure({ code: "media_hash_mismatch", mediaId: source.mediaId });
  }
  const contentType = sniffContentType(bytes);
  if (!contentType || contentType !== source.contentType) {
    throw new MediaPreparationFailure({ code: "media_invalid", mediaId: source.mediaId, reason: "content_type_mismatch" });
  }
  const dimensions = inspectStillRaster(bytes);
  if (!dimensions || dimensions.width < 1 || dimensions.height < 1 || dimensions.width > MAX_SOURCE_DIMENSION
      || dimensions.height > MAX_SOURCE_DIMENSION || dimensions.width * dimensions.height > MAX_SOURCE_PIXELS) {
    throw new MediaPreparationFailure({ code: "media_invalid", mediaId: source.mediaId, reason: "image_dimensions_exceeded_or_invalid" });
  }

  const widths: number[] = VARIANT_WIDTHS.filter((width) => width <= dimensions.width);
  if (widths.length === 0) widths.push(dimensions.width);
  const results: PreparedMediaVariant[] = [];
  let totalBytes = 0;
  for (const width of widths) {
    const maxHeight = Math.min(MAX_SOURCE_DIMENSION, Math.ceil(width * dimensions.height / dimensions.width));
    let output: ImageTransformerOutput;
    try {
      output = await transformer.transform({
        source,
        bytes,
        outputFormat: "webp",
        maxWidth: width,
        maxHeight,
      } satisfies ImageTransformerInput);
    } catch (error) {
      if (error instanceof MediaPreparationFailure) throw error;
      throw new MediaPreparationFailure({ code: "media_transform_failed", mediaId: source.mediaId, reason: safeReason(error) });
    }
    const outputDimensions = inspectStillRaster(output.bytes);
    if (output.format !== "webp" || output.contentType !== "image/webp" || output.extension !== "webp"
        || output.bytes.byteLength < 1 || output.bytes.byteLength > MAX_DERIVATIVE_BYTES
        || !isWebp(output.bytes) || !outputDimensions
        || outputDimensions.width !== width || outputDimensions.height < 1 || outputDimensions.height > maxHeight) {
      throw new MediaPreparationFailure({ code: "media_transform_failed", mediaId: source.mediaId, reason: "invalid_or_oversized_webp_output" });
    }
    totalBytes += output.bytes.byteLength;
    if (totalBytes > MAX_TOTAL_DERIVATIVE_BYTES) {
      throw new MediaPreparationFailure({ code: "media_transform_failed", mediaId: source.mediaId, reason: "derivative_budget_exceeded" });
    }
    const digest = await sha256(output.bytes);
    const key = `public/media/${scope.candidateId}/${scope.attemptId}/${digest}-${width}.webp` as PublicationMediaKey;
    const stagingKey = `staging/publications/${scope.candidateId}/${scope.attemptId}/media/${digest}-${width}.webp`;
    try {
      await stagingMedia.put(stagingKey, output.bytes, { httpMetadata: { contentType: "image/webp", cacheControl: "private, no-store" } });
    } catch (error) {
      throw new MediaPreparationFailure({ code: "artifact_upload_failed", key: stagingKey, reason: safeReason(error) });
    }
    const saved = await stagingMedia.get(stagingKey);
    if (!saved || saved.key !== stagingKey || saved.size !== output.bytes.byteLength) {
      throw new MediaPreparationFailure({ code: "manifest_verification_failed", key: stagingKey, reason: "stored_object_missing_or_wrong_length" });
    }
    const savedBytes = await readBounded(saved.body, MAX_DERIVATIVE_BYTES);
    if (await sha256(savedBytes) !== digest) {
      throw new MediaPreparationFailure({ code: "manifest_verification_failed", key: stagingKey, reason: "stored_object_hash_mismatch" });
    }
    results.push({ sourceMediaId: source.mediaId, width: outputDimensions.width, height: outputDimensions.height, key, stagingKey, byteLength: savedBytes.byteLength, contentType: "image/webp", sha256: digest });
  }
  return results;
}

export type CloudflareImagesBinding = {
  input(stream: ReadableStream<Uint8Array>): {
    transform(options: { width: number; height: number }): {
      output(options: { format: "image/webp"; quality: number; anim: false }): Promise<{ response(): Promise<Response> }>;
    };
  };
};

/** Adapter for the Cloudflare Images binding; WebP output strips image metadata. */
export function cloudflareImagesTransformer(binding: CloudflareImagesBinding, avifFallback?: ImageTransformer): ImageTransformer {
  return {
    async transform(input): Promise<ImageTransformerOutput> {
      const { bytes, maxWidth = 1280, maxHeight = 1280 } = input;
      if (input.source.contentType === "image/avif") {
        if (!avifFallback) throw new MediaPreparationFailure({ code: "avif_decode_unavailable", mediaId: input.source.mediaId, reason: "decoder_unavailable" });
        return avifFallback.transform(input);
      }
      const source = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(bytes); controller.close(); } });
      const transformed = await binding.input(source)
        .transform({ width: maxWidth, height: maxHeight })
        .output({ format: "image/webp", quality: 82, anim: false });
      const response = await transformed.response();
      if (!response.ok || response.headers.get("content-type")?.split(";", 1)[0] !== "image/webp") {
        throw new Error("images_binding_rejected_input_or_output");
      }
      const output = new Uint8Array(await response.arrayBuffer());
      if (output.byteLength > MAX_DERIVATIVE_BYTES) throw new Error("images_binding_output_too_large");
      return { bytes: output, format: "webp", contentType: "image/webp", extension: "webp" };
    },
  };
}

function sniffContentType(bytes: Uint8Array): string | null {
  const ascii = (offset: number, length: number) => String.fromCharCode(...bytes.subarray(offset, offset + length));
  if (ascii(0, 8) === "\x89PNG\r\n\x1a\n") return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  if (ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") return "image/webp";
  if (ascii(4, 4) === "ftyp" && bytes.includes(0x61) && (ascii(8, 4) === "avif" || ascii(16, 4) === "avif")) return "image/avif";
  return null;
}

function isWebp(bytes: Uint8Array): boolean {
  return bytes.length >= 12 && String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF"
    && String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP";
}

async function readBounded(stream: ReadableStream<Uint8Array>, limit: number): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new Error("object_exceeds_size_limit");
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const result = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.byteLength; }
  return result;
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const digest = await crypto.subtle.digest("SHA-256", copy);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function safeReason(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 160) : "unknown";
}
