import { createJsquashAvifTransformer } from "./avif-fallback";
import { cloudflareImagesTransformer, type CloudflareImagesBinding } from "./prepare";

function createLazyAvifFallback() {
  let fallback: ReturnType<typeof createJsquashAvifTransformer> | undefined;
  let loading: Promise<ReturnType<typeof createJsquashAvifTransformer>> | undefined;
  return {
    async transform(input: Parameters<ReturnType<typeof createJsquashAvifTransformer>["transform"]>[0]) {
      fallback ??= await (loading ??= Promise.all([
        import("@jsquash/avif/codec/dec/avif_dec.wasm"),
        import("@jsquash/resize/lib/resize/pkg/squoosh_resize_bg.wasm"),
        import("@jsquash/webp/codec/enc/webp_enc.wasm"),
        import("@jsquash/webp/codec/enc/webp_enc_simd.wasm"),
      ]).then(([avifDecoder, resize, webpEncoder, webpEncoderSimd]) => createJsquashAvifTransformer({
        avifDecoder: avifDecoder.default,
        resize: resize.default,
        webpEncoder: webpEncoder.default,
        webpEncoderSimd: webpEncoderSimd.default,
      })));
      return fallback.transform(input);
    },
  };
}

export function createWorkerImageTransformer(binding: CloudflareImagesBinding) {
  return cloudflareImagesTransformer(binding, createLazyAvifFallback());
}
