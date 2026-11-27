import decodeAvif, { init as initAvifDecoder } from "@jsquash/avif/decode.js";
import resize, { initResize } from "@jsquash/resize/index.js";
import { init as initWebpEncoder, default as encodeWebp } from "@jsquash/webp/encode.js";
import { simd } from "wasm-feature-detect";
import { MAX_TRANSPORT_BYTES } from "../../../../../src/lib/media/limits";
import { inspectStillRaster } from "../../../../../src/lib/media/inspect";
import type { ImageTransformer, ImageTransformerOutput } from "../../publication-contracts";

export const MAX_AVIF_DECODE_PIXELS = 4_000_000;
export const MAX_AVIF_DECODE_DIMENSION = 4096;

export type JsquashWasmModules = {
  avifDecoder: WebAssembly.Module;
  resize: WebAssembly.Module;
  webpEncoder: WebAssembly.Module;
  webpEncoderSimd: WebAssembly.Module;
};

export function createJsquashAvifTransformer(wasm: JsquashWasmModules): ImageTransformer {
  let initialized: Promise<void> | undefined;
  const initialize = () => {
    initialized ??= (async () => {
      initAvifDecoder(wasm.avifDecoder);
      await initResize(wasm.resize);
      const hasSimd = await simd();
      await initWebpEncoder(hasSimd ? wasm.webpEncoderSimd : wasm.webpEncoder);
    })();
    return initialized;
  };

  return {
    async transform({ bytes, maxWidth = 1280, maxHeight = 1280 }): Promise<ImageTransformerOutput> {
      const declaredDimensions = inspectStillRaster(bytes);
      if (bytes.byteLength > MAX_TRANSPORT_BYTES || !declaredDimensions
          || declaredDimensions.width > MAX_AVIF_DECODE_DIMENSION || declaredDimensions.height > MAX_AVIF_DECODE_DIMENSION
          || declaredDimensions.width * declaredDimensions.height > MAX_AVIF_DECODE_PIXELS) {
        throw new Error("avif_input_exceeds_decode_budget_or_is_invalid");
      }
      await initialize();
      const sourceBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      const decoded = await decodeAvif(sourceBuffer);
      if (!decoded || !decoded.width || !decoded.height || decoded.width > MAX_AVIF_DECODE_DIMENSION
          || decoded.height > MAX_AVIF_DECODE_DIMENSION || decoded.width * decoded.height > MAX_AVIF_DECODE_PIXELS
          || decoded.data.byteLength !== decoded.width * decoded.height * 4) {
        throw new Error("avif_decoded_image_exceeds_pixel_budget_or_is_invalid");
      }
      const scale = Math.min(1, maxWidth / decoded.width, maxHeight / decoded.height);
      const width = Math.max(1, Math.round(decoded.width * scale));
      const height = Math.max(1, Math.round(decoded.height * scale));
      const image = await resize(decoded, { width, height, method: "lanczos3" });
      const encoded = await encodeWebp(image, { quality: 82, method: 4 });
      return { bytes: new Uint8Array(encoded), format: "webp", contentType: "image/webp", extension: "webp" };
    },
  };
}
