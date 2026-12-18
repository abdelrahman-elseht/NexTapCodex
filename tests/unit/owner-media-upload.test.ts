import { describe, expect, it, vi } from "vitest";
import { prepareOwnerMediaUpload } from "../../apps/owner/media-upload";
import type { OwnerMediaUploadError } from "../../apps/owner/media-upload";
import { photoUploadForm, prepareOwnerPhoto, PHOTO_SLOT_PIXELS } from "../../apps/owner/media-upload";
import decodeAvif, { init as initDecodeAvif } from "@jsquash/avif/decode.js";
import encodeAvif, { init as initEncodeAvif } from "@jsquash/avif/encode.js";
import { validateCompressedImage } from "../../workers/phase1-foundation/src/domain/image-processing";
import { OWNER_PHOTO_MAX_BYTES, photoSlotByteCap, photoSlotRescueCap } from "../../workers/phase1-foundation/src/domain/media-slots";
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
    for (const [fixture, slot] of [["catering-gallery", "gallery"], ["espresso-bar-card", "logo"]] as const) {
      const path = `../../workers/phase1-foundation/public/profile-assets/site/assets/${fixture}.avif`;
      const source = await decodeFixture(readBinary(path));
      const largeSource = resizePixels(source, 4000, 3000);
      const started = performance.now();
      {
        // One stored file per slot, at the slot's exact size.
        const { width, height } = PHOTO_SLOT_PIXELS[slot];
        const reference = resizePixels(largeSource, width, height);
        const cap = photoSlotByteCap(slot);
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
        console.info(`[photo-quality] ${fixture} ${slot} ${width}x${height} ${buffer.byteLength} bytes SSIM=${ssim.toFixed(5)} quality=${best?.quality}`);
      }
      console.info(`[photo-quality] ${fixture} 4000x3000 Node resize + encode + verify ${Math.round(performance.now() - started)} ms`);
    }
  }, 30_000);

  // Each worker run answers for the slot it was asked about, so a product photo gets its card file and its item-window file.
  function slotWorker(sent: unknown[], override?: (slot: string) => { bytes: number; width: number; height: number }) {
    return class MockWorker {
      onmessage: ((event: MessageEvent<unknown>) => void) | null = null;
      onerror: ((event: ErrorEvent) => void) | null = null;
      onmessageerror: (() => void) | null = null;
      constructor(_url: URL, options: unknown) { expect(options).toEqual({ type: "module" }); }
      postMessage(value: { slot: keyof typeof PHOTO_SLOT_PIXELS }) {
        sent.push(value);
        const size = PHOTO_SLOT_PIXELS[value.slot];
        const out = override?.(value.slot) ?? { bytes: 9_000, width: size.width, height: size.height };
        queueMicrotask(() => this.onmessage?.({ data: { type: "complete", buffer: new Uint8Array(out.bytes).buffer, width: out.width, height: out.height, quality: 60, format: "image/avif" } } as MessageEvent<unknown>));
      }
      terminate() {}
    };
  }

  it("prepares a product photo as one card file plus an item-window file centred on the card crop", async () => {
    const sent: unknown[] = [];
    vi.stubGlobal("Worker", slotWorker(sent));
    try {
      const crop = { x: 100, y: 50, w: 350, h: 440 };
      const prepared = await prepareOwnerPhoto(jpeg(), "catalog", crop);
      expect(sent).toEqual([
        expect.objectContaining({ type: "photo", slot: "catalog", crop }),
        expect.objectContaining({ type: "photo", slot: "item-window", focus: { x: 275, y: 270 } }),
      ]);
      expect(prepared.photo).toMatchObject({ width: 350, height: 440, contentType: "image/avif" });
      expect(prepared.companion).toMatchObject({ width: 604, height: 302, contentType: "image/avif" });
    } finally { vi.unstubAllGlobals(); }
  });

  it("prepares a logo with a larger logo-view file cut from the same crop", async () => {
    const sent: unknown[] = [];
    vi.stubGlobal("Worker", slotWorker(sent));
    try {
      const crop = { x: 0, y: 0, w: 960, h: 960 };
      const prepared = await prepareOwnerPhoto(jpeg(), "logo", crop);
      expect(sent).toEqual([
        expect.objectContaining({ slot: "logo", crop }),
        expect.objectContaining({ slot: "logo-view", crop }),
      ]);
      expect(prepared.photo).toMatchObject({ width: 222, height: 222 });
      expect(prepared.companion).toMatchObject({ width: 480, height: 480 });
    } finally { vi.unstubAllGlobals(); }
  });

  it("prepares a single file with no companion for other slots", async () => {
    const sent: unknown[] = [];
    vi.stubGlobal("Worker", slotWorker(sent));
    try {
      const prepared = await prepareOwnerPhoto(jpeg(), "gallery");
      expect(sent).toHaveLength(1);
      expect(prepared.photo).toMatchObject({ width: 460, height: 264 });
      expect(prepared).not.toHaveProperty("companion");
    } finally { vi.unstubAllGlobals(); }
  });

  // Owner decision 2026-12-18: each AVIF slot file comes with a WebP twin of the same pixels (automatic-compression-worker.ts).
  function twinWorker(twinBytes: (slot: string) => number | undefined, format = "image/avif") {
    return class TwinWorker {
      onmessage: ((event: MessageEvent<unknown>) => void) | null = null;
      onerror: ((event: ErrorEvent) => void) | null = null;
      onmessageerror: (() => void) | null = null;
      postMessage(value: { slot: keyof typeof PHOTO_SLOT_PIXELS }) {
        const size = PHOTO_SLOT_PIXELS[value.slot];
        const twin = twinBytes(value.slot);
        queueMicrotask(() => this.onmessage?.({ data: { type: "complete", buffer: new Uint8Array(9_000).buffer, width: size.width, height: size.height, quality: 60, format,
          ...(twin === undefined ? {} : { fallback: { buffer: new Uint8Array(twin).buffer, quality: 55, ssim: 0.96 } }) } } as MessageEvent<unknown>));
      }
      terminate() {}
    };
  }

  it("keeps the WebP twin of an AVIF slot file and its companion, and sends both in the upload form", async () => {
    vi.stubGlobal("Worker", twinWorker(() => 11_000));
    try {
      const prepared = await prepareOwnerPhoto(new File([new Uint8Array([1, 2, 3])], "latte.jpeg", { type: "image/jpeg" }), "catalog");
      expect(prepared.photo.fallback).toMatchObject({ fileName: "latte-catalog.webp", quality: 55 });
      expect(prepared.photo.fallback?.blob).toMatchObject({ size: 11_000, type: "image/webp" });
      expect(prepared.companion?.fallback).toMatchObject({ fileName: "latte-item-window.webp" });
      const form = photoUploadForm(prepared);
      expect([...form.keys()]).toEqual(["slot", "photo", "photoWebp", "companion", "companionWebp"]);
      expect((form.get("photoWebp") as File).type).toBe("image/webp");
    } finally { vi.unstubAllGlobals(); }
  });

  it("leaves the twin out when it is over the slot's cap, missing, or next to a file that is not AVIF", async () => {
    vi.stubGlobal("Worker", twinWorker((slot) => slot === "catalog" ? photoSlotByteCap("catalog") + 1 : undefined));
    try {
      const prepared = await prepareOwnerPhoto(jpeg(), "catalog");
      expect(prepared.photo).not.toHaveProperty("fallback");
      expect(prepared.companion).not.toHaveProperty("fallback");
      expect([...photoUploadForm(prepared).keys()]).toEqual(["slot", "photo", "companion"]);
    } finally { vi.unstubAllGlobals(); }
    vi.stubGlobal("Worker", twinWorker(() => 5_000, "image/webp"));
    try { expect((await prepareOwnerPhoto(jpeg(), "gallery")).photo).not.toHaveProperty("fallback"); }
    finally { vi.unstubAllGlobals(); }
  });

  it("rejects a prepared file over its slot's rescue size or off the slot size", async () => {
    vi.stubGlobal("Worker", slotWorker([], () => ({ bytes: photoSlotRescueCap("logo") + 1, width: 222, height: 222 })));
    try { await expect(prepareOwnerPhoto(jpeg(), "logo")).rejects.toThrow("size or dimensions"); }
    finally { vi.unstubAllGlobals(); }
    vi.stubGlobal("Worker", slotWorker([], () => ({ bytes: 100, width: 99, height: 99 })));
    try { await expect(prepareOwnerPhoto(jpeg(), "sticker")).rejects.toThrow("size or dimensions"); }
    finally { vi.unstubAllGlobals(); }
  });

  it("uploads the highest-fit AVIF response within the gallery slot cap", async () => {
    const compress = vi.fn().mockResolvedValue(encoded(12_000));
    const result = await prepareOwnerMediaUpload(jpeg(), compress);
    expect(compress).toHaveBeenCalledOnce();
    expect(result.name).toBe("portrait.avif");
    expect(result.type).toBe("image/avif");
    expect(result.size).toBeLessThanOrEqual(photoSlotByteCap("gallery"));
  });

  it("rejects a 14,000-byte AVIF result above the gallery cap, and a result above the server max", async () => {
    // The gallery cap is 12 KiB (12,288 B); the server max is 25 KiB (25,600 B). The owner path never accepts above the slot cap.
    expect(photoSlotByteCap("gallery")).toBe(12_288);
    expect(OWNER_PHOTO_MAX_BYTES).toBe(25_600);
    await expect(prepareOwnerMediaUpload(jpeg(), async () => encoded(14_000), async () => null))
      .rejects.toMatchObject({ reason: "too_large" });
    await expect(prepareOwnerMediaUpload(jpeg(), async () => encoded(OWNER_PHOTO_MAX_BYTES + 1), async () => null))
      .rejects.toMatchObject({ reason: "too_large" });
  });

  it("accepts the largest AVIF result within the slot cap and never sends bytes above it", async () => {
    const result = await prepareOwnerMediaUpload(jpeg(), async () => encoded(photoSlotByteCap("gallery")), async () => null);
    expect(result.size).toBe(photoSlotByteCap("gallery"));
  });

  it("accepts a WebP compressor result, not only AVIF", async () => {
    const webp = { blob: new Blob([new Uint8Array(11_000)], { type: "image/webp" }), fileName: "portrait.webp", width: 32, height: 24, quality: 50, format: "image/webp" as const };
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
    await expect(prepareOwnerMediaUpload(jpeg(), async () => encoded(photoSlotByteCap("gallery") + 1), async () => null))
      .rejects.toMatchObject<Partial<OwnerMediaUploadError>>({ reason: "too_large" });
    await expect(prepareOwnerMediaUpload(jpeg(), async () => ({ ...encoded(100), format: "image/png" as "image/avif" }), async () => null))
      .rejects.toMatchObject<Partial<OwnerMediaUploadError>>({ reason: "compression_failed" });
  });

  it("falls back to bounded native WebP only when AVIF is unusable", async () => {
    const webp = new Blob([new Uint8Array(11_000)], { type: "image/webp" });
    const result = await prepareOwnerMediaUpload(jpeg(), async () => { throw new Error("worker failed"); }, async () => webp);
    expect(result.name).toBe("portrait.webp");
    expect(result.type).toBe("image/webp");
    expect(result.size).toBeLessThanOrEqual(photoSlotByteCap("gallery"));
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
      expect(message).toMatchObject({ maxBytes: photoSlotByteCap("gallery"), maxPixels: 12_000_000 });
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
