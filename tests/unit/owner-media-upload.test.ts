import { describe, expect, it, vi } from "vitest";
import { prepareOwnerMediaUpload } from "../../apps/owner/media-upload";
import type { OwnerMediaUploadError } from "../../apps/owner/media-upload";
import { prepareOwnerMediaRenditions, PHOTO_SLOT_PIXELS } from "../../apps/owner/media-upload";
import decodeAvif, { init as initDecodeAvif } from "@jsquash/avif/decode.js";
import encodeAvif, { init as initEncodeAvif } from "@jsquash/avif/encode.js";
import { validateCompressedImage } from "../../workers/phase1-foundation/src/domain/image-processing";
import { OWNER_PHOTO_MAX_BYTES, photoSlotByteCap } from "../../workers/phase1-foundation/src/domain/media-slots";
import { readFileSync } from "node:fs";

const jpeg = () => new File([new Uint8Array([1, 2, 3])], "portrait.jpeg", { type: "image/jpeg" });
const encoded = (size: number, fileName = "portrait.avif") => ({
  blob: new Blob([new Uint8Array(size)], { type: "image/avif" }),
  fileName, width: 32, height: 24, quality: 38, format: "image/avif" as const,
});

function structuralSimilarity(a: ImageData, b: ImageData): number {
  if (a.width !== b.width || a.height !== b.height) throw new Error("SSIM inputs must have matching dimensions.");
  let total = 0; let windows = 0;
  for (let top = 0; top < a.height; top += 8) for (let left = 0; left < a.width; left += 8) {
    const width = Math.min(8, a.width - left); const height = Math.min(8, a.height - top); const count = width * height;
    const values: Array<[number, number]> = [];
    for (let y = top; y < top + height; y += 1) for (let x = left; x < left + width; x += 1) {
      const index = (y * a.width + x) * 4;
      values.push([luma(a.data, index), luma(b.data, index)]);
    }
    const meanA = values.reduce((sum, value) => sum + value[0], 0) / count;
    const meanB = values.reduce((sum, value) => sum + value[1], 0) / count;
    let varianceA = 0; let varianceB = 0; let covariance = 0;
    for (const [valueA, valueB] of values) {
      varianceA += (valueA - meanA) ** 2; varianceB += (valueB - meanB) ** 2;
      covariance += (valueA - meanA) * (valueB - meanB);
    }
    const divisor = Math.max(1, count - 1); varianceA /= divisor; varianceB /= divisor; covariance /= divisor;
    total += ((2 * meanA * meanB + 6.5025) * (2 * covariance + 58.5225)) /
      ((meanA ** 2 + meanB ** 2 + 6.5025) * (varianceA + varianceB + 58.5225));
    windows += 1;
  }
  return total / windows;
}

function luma(data: Uint8ClampedArray, index: number): number {
  return 0.2126 * data[index]! + 0.7152 * data[index + 1]! + 0.0722 * data[index + 2]!;
}

describe("owner media upload preprocessing", () => {
  it("measures the Worker encoder's AVIF size and quality against resized photo fixtures", async () => {
    await initDecodeAvif({ wasmBinary: wasmBytes("dec", "avif_dec") } as never);
    await initEncodeAvif({ wasmBinary: wasmBytes("enc", "avif_enc") } as never);
    for (const [fixture, slot] of [["catering", "gallery"], ["coffee", "logo"]] as const) {
      const path = `../../workers/phase1-foundation/public/profile-assets/site/assets/${fixture}.avif`;
      const source = await decodeFixture(readBinary(path));
      const largeSource = resizePixels(source, 4000, 3000);
      const started = performance.now();
      for (const density of [1, 2]) {
        const width = PHOTO_SLOT_PIXELS[slot].width * density;
        const height = PHOTO_SLOT_PIXELS[slot].height * density;
        const reference = resizePixels(largeSource, width, height);
        const cap = photoSlotByteCap(slot, density === 1 ? "1x" : "2x");
        let low = 25; let high = 85; let best: { buffer: ArrayBuffer; quality: number } | undefined;
        while (low <= high) {
          const quality = Math.ceil((low + high) / 2);
          const candidate = await encodeAvif(reference, { quality, speed: 10, qualityAlpha: -1, bitDepth: 8, subsample: 2, enableSharpYUV: true });
          if (candidate.byteLength <= cap) { best = { buffer: candidate, quality }; low = quality + 1; }
          else high = quality - 1;
        }
        const buffer = best?.buffer;
        expect(buffer).toBeDefined();
        if (!buffer) continue;
        const decoded = await decodeFixture(buffer);
        expect(decoded).toMatchObject({ width, height });
        await expect(validateCompressedImage({ bytes: new Uint8Array(buffer), declaredContentType: "image/avif" }))
          .resolves.toMatchObject({ width, height });
        expect(buffer.byteLength).toBeLessThanOrEqual(cap);
        const ssim = structuralSimilarity(reference, decoded);
        expect(ssim).toBeGreaterThanOrEqual(0.95);
        console.info(`[photo-quality] ${fixture} ${slot} ${density}x ${width}x${height} ${buffer.byteLength} bytes SSIM=${ssim.toFixed(5)} quality=${best?.quality}`);
      }
      console.info(`[photo-quality] ${fixture} 4000x3000 Node resize + encode + verify ${Math.round(performance.now() - started)} ms`);
    }
  }, 30_000);

  it("prepares exact slot widths in a Worker with capped, quality-checked 1x and 2x outputs", async () => {
    const input = jpeg();
    let message: unknown;
    class MockWorker {
      onmessage: ((event: MessageEvent<unknown>) => void) | null = null;
      onerror: ((event: ErrorEvent) => void) | null = null;
      onmessageerror: (() => void) | null = null;
      constructor(_url: URL, options: unknown) { expect(options).toEqual({ type: "module" }); }
      postMessage(value: unknown) {
        message = value;
        const size = PHOTO_SLOT_PIXELS.catalog;
        queueMicrotask(() => this.onmessage?.({ data: { type: "photo-pair-complete", renditions: [
          { buffer: new Uint8Array(15_500).buffer, width: size.width, height: size.height, quality: 72, format: "image/avif" },
          { buffer: new Uint8Array(15_999).buffer, width: size.width * 2, height: size.height * 2, quality: 54, format: "image/avif" },
        ] } } as MessageEvent<unknown>));
      }
      terminate() {}
    }
    vi.stubGlobal("Worker", MockWorker);
    try {
      const pair = await prepareOwnerMediaRenditions(input, "catalog");
      expect(message).toMatchObject({ type: "photo-pair", file: input, slot: "catalog" });
      expect(pair.oneX).toMatchObject({ width: 175, height: 220, quality: 72, contentType: "image/avif" });
      expect(pair.twoX).toMatchObject({ width: 350, height: 440, quality: 54, contentType: "image/avif" });
      expect(pair.oneX.blob.size).toBeLessThanOrEqual(photoSlotByteCap("catalog", "1x"));
      expect(pair.twoX?.blob.size).toBeLessThanOrEqual(photoSlotByteCap("catalog", "2x"));
    } finally { vi.unstubAllGlobals(); }
  });

  it("returns a 1x-only pair with no twoX when the worker supplies one rendition", async () => {
    class MockWorker {
      onmessage: ((event: MessageEvent<unknown>) => void) | null = null;
      onerror: ((event: ErrorEvent) => void) | null = null;
      onmessageerror: (() => void) | null = null;
      postMessage() {
        const size = PHOTO_SLOT_PIXELS.catalog;
        queueMicrotask(() => this.onmessage?.({ data: { type: "photo-pair-complete", renditions: [
          { buffer: new Uint8Array(15_500).buffer, width: size.width, height: size.height, quality: 72, format: "image/avif" },
        ] } } as MessageEvent<unknown>));
      }
      terminate() {}
    }
    vi.stubGlobal("Worker", MockWorker);
    try {
      const pair = await prepareOwnerMediaRenditions(jpeg(), "catalog");
      expect(pair.oneX).toMatchObject({ width: 175, height: 220, contentType: "image/avif" });
      expect(pair).not.toHaveProperty("twoX");
    } finally { vi.unstubAllGlobals(); }
  });

  it("rejects a rendition pair when an output exceeds the byte cap or misses slot dimensions", async () => {
    class MockWorker {
      onmessage: ((event: MessageEvent<unknown>) => void) | null = null;
      onerror: ((event: ErrorEvent) => void) | null = null;
      onmessageerror: (() => void) | null = null;
      postMessage() { queueMicrotask(() => this.onmessage?.({ data: { type: "photo-pair-complete", renditions: [
        { buffer: new Uint8Array(16_001).buffer, width: 99, height: 99, quality: 15, format: "image/avif" },
        { buffer: new Uint8Array(100).buffer, width: 198, height: 198, quality: 50, format: "image/avif" },
      ] } } as MessageEvent<unknown>)); }
      terminate() {}
    }
    vi.stubGlobal("Worker", MockWorker);
    try { await expect(prepareOwnerMediaRenditions(jpeg(), "logo")).rejects.toThrow("size or dimensions"); }
    finally { vi.unstubAllGlobals(); }
  });

  it("uploads the highest-fit AVIF response within the gallery 1x slot cap", async () => {
    const compress = vi.fn().mockResolvedValue(encoded(15_999));
    const result = await prepareOwnerMediaUpload(jpeg(), compress);
    expect(compress).toHaveBeenCalledOnce();
    expect(result.name).toBe("portrait.avif");
    expect(result.type).toBe("image/avif");
    expect(result.size).toBeLessThanOrEqual(photoSlotByteCap("gallery", "1x"));
  });

  it("rejects an 18,000-byte AVIF result above the gallery 1x cap, and a 20,481-byte result above the server max", async () => {
    // The 1x slot cap is 16 KiB (16,384 B); the server max is 20,480 B. The owner path never accepts above the slot cap.
    expect(photoSlotByteCap("gallery", "1x")).toBe(16_384);
    expect(OWNER_PHOTO_MAX_BYTES).toBe(20_480);
    await expect(prepareOwnerMediaUpload(jpeg(), async () => encoded(18_000), async () => null))
      .rejects.toMatchObject({ reason: "too_large" });
    await expect(prepareOwnerMediaUpload(jpeg(), async () => encoded(OWNER_PHOTO_MAX_BYTES + 1), async () => null))
      .rejects.toMatchObject({ reason: "too_large" });
  });

  it("accepts the largest AVIF result within the slot cap and never sends bytes above it", async () => {
    const result = await prepareOwnerMediaUpload(jpeg(), async () => encoded(photoSlotByteCap("gallery", "1x")), async () => null);
    expect(result.size).toBe(photoSlotByteCap("gallery", "1x"));
  });

  it("accepts a WebP compressor result, not only AVIF", async () => {
    const webp = { blob: new Blob([new Uint8Array(12_000)], { type: "image/webp" }), fileName: "portrait.webp", width: 32, height: 24, quality: 50, format: "image/webp" as const };
    const result = await prepareOwnerMediaUpload(jpeg(), async () => webp, async () => null);
    expect(result.name).toBe("portrait.webp");
    expect(result.type).toBe("image/webp");
  });

  it("keeps an already-small WebP without invoking the encoder", async () => {
    const file = new File([new Uint8Array(120)], "badge.webp", { type: "image/webp" });
    const compress = vi.fn();
    await expect(prepareOwnerMediaUpload(file, compress)).resolves.toBe(file);
    expect(compress).not.toHaveBeenCalled();
  });

  it("keeps an already-small AVIF without invoking the encoder", async () => {
    const file = new File([new Uint8Array(120)], "badge.avif", { type: "image/avif" });
    const compress = vi.fn();
    await expect(prepareOwnerMediaUpload(file, compress)).resolves.toBe(file);
    expect(compress).not.toHaveBeenCalled();
  });

  it("reports compressor and worker failures without producing an upload file", async () => {
    await expect(prepareOwnerMediaUpload(jpeg(), async () => { throw new Error("worker failed"); }, async () => null))
      .rejects.toMatchObject<Partial<OwnerMediaUploadError>>({ reason: "compression_failed" });
  });

  it("rejects output over the slot cap and mismatched MIME output", async () => {
    await expect(prepareOwnerMediaUpload(jpeg(), async () => encoded(photoSlotByteCap("gallery", "1x") + 1), async () => null))
      .rejects.toMatchObject<Partial<OwnerMediaUploadError>>({ reason: "too_large" });
    await expect(prepareOwnerMediaUpload(jpeg(), async () => ({ ...encoded(100), format: "image/png" as "image/avif" }), async () => null))
      .rejects.toMatchObject<Partial<OwnerMediaUploadError>>({ reason: "compression_failed" });
  });

  it("falls back to bounded native WebP only when AVIF is unusable", async () => {
    const webp = new Blob([new Uint8Array(15_000)], { type: "image/webp" });
    const result = await prepareOwnerMediaUpload(jpeg(), async () => { throw new Error("worker failed"); }, async () => webp);
    expect(result.name).toBe("portrait.webp");
    expect(result.type).toBe("image/webp");
    expect(result.size).toBeLessThanOrEqual(photoSlotByteCap("gallery", "1x"));
  });

  it("rejects a browser canvas MIME fallback or WebP over the upload cap", async () => {
    const avif = async () => { throw new Error("worker failed"); };
    await expect(prepareOwnerMediaUpload(jpeg(), avif, async () => new Blob(["wrong"], { type: "image/png" })))
      .rejects.toMatchObject<Partial<OwnerMediaUploadError>>({ reason: "compression_failed" });
    await expect(prepareOwnerMediaUpload(jpeg(), avif, async () => new Blob([new Uint8Array(OWNER_PHOTO_MAX_BYTES + 1)], { type: "image/webp" })))
      .rejects.toMatchObject<Partial<OwnerMediaUploadError>>({ reason: "too_large" });
  });

  it("runs the native WebP fallback in a worker with bounded pixel and byte limits", async () => {
    const webp = new Blob([new Uint8Array(100)], { type: "image/webp" });
    let workerOptions: unknown;
    let message: unknown;
    class MockWorker {
      onmessage: ((event: MessageEvent<{ blob: Blob }>) => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(_url: URL, options: unknown) { workerOptions = options; }
      postMessage(value: unknown) {
        message = value;
        queueMicrotask(() => this.onmessage?.({ data: { blob: webp } } as MessageEvent<{ blob: Blob }>));
      }
      terminate() {}
    }
    vi.stubGlobal("Worker", MockWorker);
    vi.stubGlobal("OffscreenCanvas", class {});
    try {
      const result = await prepareOwnerMediaUpload(jpeg(), async () => { throw new Error("AVIF unavailable"); });
      expect(result.type).toBe("image/webp");
      expect(workerOptions).toEqual({ type: "module" });
      expect(message).toMatchObject({ maxBytes: photoSlotByteCap("gallery", "1x"), maxPixels: 12_000_000 });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("returns a clear unsupported error instead of using a main-thread canvas", async () => {
    vi.stubGlobal("Worker", undefined);
    vi.stubGlobal("OffscreenCanvas", undefined);
    try {
      await expect(prepareOwnerMediaUpload(jpeg(), async () => { throw new Error("AVIF unavailable"); }))
        .rejects.toMatchObject<Partial<OwnerMediaUploadError>>({ reason: "unsupported" });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

function resizePixels(source: ImageData, width: number, height: number): ImageData {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const sourceX = Math.floor(x * source.width / width);
    const sourceY = Math.floor(y * source.height / height);
    const sourceOffset = (sourceY * source.width + sourceX) * 4;
    const outputOffset = (y * width + x) * 4;
    for (let channel = 0; channel < 4; channel += 1) data[outputOffset + channel] = source.data[sourceOffset + channel]!;
  }
  return { data, width, height, colorSpace: "srgb" } as ImageData;
}

function wasmBytes(codec: "dec" | "enc", name: string): ArrayBuffer {
  return readBinary(`../../node_modules/@jsquash/avif/codec/${codec}/${name}.wasm`);
}

function readBinary(path: string): ArrayBuffer {
  const bytes = readFileSync(new URL(path, import.meta.url));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

async function decodeFixture(buffer: ArrayBuffer): Promise<ImageData> {
  const decoded = await decodeAvif(buffer);
  if (!decoded) throw new Error("Could not decode the test photo.");
  return decoded;
}
