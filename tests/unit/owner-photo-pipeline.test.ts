// Drives the real owner photo worker (automatic-compression-worker.ts) in Node by polyfilling the browser image APIs it calls.
// Only the browser plumbing is replaced (createImageBitmap, OffscreenCanvas, ImageData, self); the crop, AVIF search, WebP fallback and keep-original code runs unmodified.
// Sharp (transitive dependency, used for PNG/AVIF/WebP codecs) backs the polyfill; the canvas resampler is a box filter, so pixel values differ slightly from Chromium.
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createRequire } from "node:module";
import type SharpType from "sharp";
import type * as AvifEncodeModule from "@jsquash/avif/encode.js";
import type * as WorkerModule from "../../workers/phase1-foundation/src/browser-media/automatic-compression-worker";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { OWNER_PHOTO_MAX_BYTES, PHOTO_SLOT_PIXELS, PHOTO_SLOT_POLICY, type PhotoSlot } from "../../workers/phase1-foundation/src/domain/media-slots";
import { structuralSimilarity } from "../../workers/phase1-foundation/src/browser-media/compress-for-upload";

type Raster = { width: number; height: number; data: Uint8ClampedArray };
type WorkerReply = { type: string; buffer?: ArrayBuffer; width?: number; height?: number; quality?: number; format?: string; degraded?: boolean; code?: string; message?: string; renditions?: Array<{ buffer: ArrayBuffer; width: number; height: number; format: string }> };

const hooks = vi.hoisted(() => ({
  failEncode: false,
  encodeOptions: [] as Array<Record<string, unknown>>,
}));

// Wraps the real AVIF encoder: records each option set and can be switched to throw on init failure.
vi.mock("@jsquash/avif/encode.js", async (importOriginal) => {
  const actual = await importOriginal<typeof AvifEncodeModule>();
  return {
    ...actual,
    default: async (image: ImageData, options: Record<string, unknown>) => {
      hooks.encodeOptions.push(options);
      if (hooks.failEncode) throw new Error("AVIF encoder failed to initialise");
      return actual.default(image, options as never);
    },
  };
});

const require = createRequire(import.meta.url);
const assetFolder = "F:/projects/Components/receipt-printer/confirm-bottom-up/assets";
const evidenceFolder = "E:/nextap-tmp/evidence/photo-pipeline-5";

const globalsToRestore = ["self", "createImageBitmap", "OffscreenCanvas", "ImageData"] as const;
const previousGlobals = new Map<string, unknown>();
const fakeSelf: { onmessage: ((event: { data: unknown }) => Promise<void>) | null; postMessage: (message: unknown) => void } = {
  onmessage: null,
  postMessage: () => undefined,
};
let worker: typeof WorkerModule;
let sharp: typeof SharpType;

async function decodeRaster(bytes: Uint8Array): Promise<Raster> {
  const { data, info } = await sharp(Buffer.from(bytes)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength) };
}

// Box-filter resample of a source rectangle into a destination size. Synchronous, as the worker expects drawImage to be.
function resampleInto(source: Raster, sx: number, sy: number, sw: number, sh: number, target: Raster, dx: number, dy: number, dw: number, dh: number): void {
  const scaleX = sw / dw;
  const scaleY = sh / dh;
  for (let oy = 0; oy < dh; oy += 1) {
    const y0 = Math.floor(sy + oy * scaleY);
    const y1 = Math.max(y0 + 1, Math.min(source.height, Math.floor(sy + (oy + 1) * scaleY)));
    for (let ox = 0; ox < dw; ox += 1) {
      const x0 = Math.floor(sx + ox * scaleX);
      const x1 = Math.max(x0 + 1, Math.min(source.width, Math.floor(sx + (ox + 1) * scaleX)));
      let red = 0; let green = 0; let blue = 0; let alpha = 0; let count = 0;
      for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) {
        const index = (y * source.width + x) * 4;
        const a = source.data[index + 3]!;
        red += source.data[index]! * a; green += source.data[index + 1]! * a; blue += source.data[index + 2]! * a; alpha += a; count += 1;
      }
      const target4 = ((dy + oy) * target.width + dx + ox) * 4;
      const weight = alpha || 1;
      target.data[target4] = red / weight; target.data[target4 + 1] = green / weight; target.data[target4 + 2] = blue / weight;
      target.data[target4 + 3] = alpha / count;
    }
  }
}

class PolyfillCanvas {
  readonly store: Raster;
  constructor(readonly width: number, readonly height: number) {
    this.store = { width, height, data: new Uint8ClampedArray(width * height * 4) };
  }
  getContext(): PolyfillContext { return new PolyfillContext(this); }
  async convertToBlob(options: { type?: string; quality?: number }): Promise<Blob> {
    const encoded = await sharp(Buffer.from(this.store.data.buffer), { raw: { width: this.width, height: this.height, channels: 4 } })
      .webp({ quality: Math.round((options.quality ?? 0.8) * 100) }).toBuffer();
    return new Blob([new Uint8Array(encoded)], { type: "image/webp" });
  }
}

class PolyfillContext {
  imageSmoothingEnabled = true;
  imageSmoothingQuality: "low" | "medium" | "high" = "low";
  constructor(private readonly canvas: PolyfillCanvas) {}
  drawImage(source: Raster, ...rest: number[]): void {
    const [sx, sy, sw, sh, dx, dy, dw, dh] = rest.length === 8 ? rest : [0, 0, source.width, source.height, rest[0] ?? 0, rest[1] ?? 0, source.width, source.height];
    resampleInto(source, sx!, sy!, sw!, sh!, this.canvas.store, dx!, dy!, dw!, dh!);
  }
  getImageData(x: number, y: number, width: number, height: number): ImageData {
    const out = new Uint8ClampedArray(width * height * 4);
    for (let row = 0; row < height; row += 1) {
      const from = ((y + row) * this.canvas.width + x) * 4;
      out.set(this.canvas.store.data.subarray(from, from + width * 4), row * width * 4);
    }
    return { width, height, data: out, colorSpace: "srgb" } as ImageData;
  }
  putImageData(image: ImageData, dx: number, dy: number): void {
    for (let row = 0; row < image.height; row += 1) {
      const to = ((dy + row) * this.canvas.width + dx) * 4;
      this.canvas.store.data.set(image.data.subarray(row * image.width * 4, (row + 1) * image.width * 4), to);
    }
  }
}

beforeAll(async () => {
  sharp = require("sharp") as typeof SharpType;
  for (const name of globalsToRestore) previousGlobals.set(name, (globalThis as Record<string, unknown>)[name]);
  const g = globalThis as Record<string, unknown>;
  g.self = fakeSelf;
  g.OffscreenCanvas = PolyfillCanvas;
  g.createImageBitmap = async (source: Blob) => {
    const raster = await decodeRaster(new Uint8Array(await source.arrayBuffer()));
    return { ...raster, close: () => undefined };
  };
  if (!g.ImageData) {
    g.ImageData = class { constructor(public width: number, public height: number, public data: Uint8ClampedArray) {} };
  }
  const encode = await import("@jsquash/avif/encode.js");
  const decode = await import("@jsquash/avif/decode.js");
  const wasm = async (codec: "enc" | "dec", name: string) => {
    const bytes = await readFile(`node_modules/@jsquash/avif/codec/${codec}/${name}.wasm`);
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  };
  await encode.init({ wasmBinary: await wasm("enc", "avif_enc") } as never);
  await decode.init({ wasmBinary: await wasm("dec", "avif_dec") } as never);
  worker = await import("../../workers/phase1-foundation/src/browser-media/automatic-compression-worker");
});

afterAll(() => {
  for (const name of globalsToRestore) {
    const value = previousGlobals.get(name);
    if (value === undefined) delete (globalThis as Record<string, unknown>)[name];
    else (globalThis as Record<string, unknown>)[name] = value;
  }
});

beforeEach(() => {
  hooks.failEncode = false;
  hooks.encodeOptions.length = 0;
});

async function runWorker(request: Record<string, unknown>): Promise<WorkerReply> {
  const messages: WorkerReply[] = [];
  fakeSelf.postMessage = (message) => { messages.push(message as WorkerReply); };
  await fakeSelf.onmessage!({ data: request });
  expect(messages).toHaveLength(1);
  return messages[0]!;
}

async function solidOrPatternPng(width: number, height: number, pixel: (x: number, y: number) => [number, number, number, number]): Promise<Uint8Array> {
  const raw = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) raw.set(pixel(x, y), (y * width + x) * 4);
  return new Uint8Array(await sharp(raw, { raw: { width, height, channels: 4 } }).png().toBuffer());
}

function asFile(bytes: Uint8Array | ArrayBuffer, name: string, type: string): File {
  return new File([bytes as BlobPart], name, { type });
}

async function decodedOf(buffer: ArrayBuffer): Promise<Raster> {
  return decodeRaster(new Uint8Array(buffer));
}

function meanLuma(raster: Raster): number {
  let total = 0;
  for (let index = 0; index < raster.data.length; index += 4) total += 0.2126 * raster.data[index]! + 0.7152 * raster.data[index + 1]! + 0.0722 * raster.data[index + 2]!;
  return total / (raster.data.length / 4);
}

// Reference pixels come from the worker's own cropAndResize at the requested density scale.
async function referenceFor(file: File, slot: PhotoSlot, scale = 1, focus?: { x: number; y: number }): Promise<Raster> {
  const bitmap = await (globalThis as unknown as { createImageBitmap: (b: Blob) => Promise<Raster> }).createImageBitmap(file);
  const size = PHOTO_SLOT_PIXELS[slot];
  return worker.cropAndResize(bitmap as never, size.width * scale, size.height * scale, focus) as unknown as Raster;
}

describe("owner photo pipeline through the real worker", () => {
  it("keeps the alpha channel for a transparent PNG in the logo slot and encodes the logo at 4:4:4", async () => {
    const png = await solidOrPatternPng(198, 198, (x) => (x < 99 ? [20, 20, 20, 0] : [240, 40, 40, 255]));
    const reply = await runWorker({ type: "single", file: asFile(png, "logo.png", "image/png"), slot: "logo", density: "1x" });

    expect(reply.type).toBe("complete");
    expect(reply.format).toBe("image/avif");
    expect(hooks.encodeOptions.length).toBeGreaterThan(0);
    expect(hooks.encodeOptions.every((options) => options.subsample === 3)).toBe(true);

    const decoded = await decodedOf(reply.buffer!);
    expect(decoded.width).toBe(99);
    expect(decoded.height).toBe(99);
    const alphaAt = (xFrom: number, xTo: number) => {
      let total = 0; let count = 0;
      for (let y = 0; y < decoded.height; y += 1) for (let x = xFrom; x < xTo; x += 1) { total += decoded.data[(y * decoded.width + x) * 4 + 3]!; count += 1; }
      return total / count;
    };
    expect(alphaAt(0, 30)).toBeLessThan(32);
    expect(alphaAt(70, 99)).toBeGreaterThan(223);
  });

  it("keeps the alpha channel for a transparent sticker and encodes it with the logo rules", async () => {
    const png = await solidOrPatternPng(192, 192, (x) => (x < 96 ? [20, 20, 20, 0] : [240, 40, 40, 255]));
    const reply = await runWorker({ type: "single", file: asFile(png, "sticker.png", "image/png"), slot: "sticker", density: "1x" });

    expect(reply.type).toBe("complete");
    expect(reply.format).toBe("image/avif");
    expect(PHOTO_SLOT_POLICY.sticker.kind).toBe("logo");
    expect(hooks.encodeOptions.every((options) => options.subsample === 3)).toBe(true);

    const decoded = await decodedOf(reply.buffer!);
    expect(decoded.width).toBe(96);
    expect(decoded.height).toBe(96);
    const alphaAt = (xFrom: number, xTo: number) => {
      let total = 0; let count = 0;
      for (let y = 0; y < decoded.height; y += 1) for (let x = xFrom; x < xTo; x += 1) { total += decoded.data[(y * decoded.width + x) * 4 + 3]!; count += 1; }
      return total / count;
    };
    expect(alphaAt(0, 28)).toBeLessThan(32);
    expect(alphaAt(68, 96)).toBeGreaterThan(223);
  });

  it("falls back to WebP within the same cap and SSIM 0.95 when the AVIF encoder fails on init", async () => {
    const photo = new Uint8Array(await readFile(join(assetFolder, "coffee.png")));
    const file = asFile(photo, "coffee.png", "image/png");
    hooks.failEncode = true;
    const reply = await runWorker({ type: "single", file, slot: "gallery", density: "1x" });

    expect(reply.type).toBe("complete");
    expect(reply.format).toBe("image/webp");
    const cap = Math.min(OWNER_PHOTO_MAX_BYTES, PHOTO_SLOT_POLICY.gallery.capKiB[0] * 1024);
    expect(reply.buffer!.byteLength).toBeLessThanOrEqual(cap);
    expect(reply.buffer!.byteLength).toBeGreaterThan(0);

    const reference = await referenceFor(file, "gallery");
    const ssim = structuralSimilarity(reference as unknown as ImageData, (await decodedOf(reply.buffer!)) as unknown as ImageData);
    expect(ssim).toBeGreaterThanOrEqual(0.95);
  });

  it("never blocks on a high-noise photo: the cover slot returns a degraded AVIF under the cap instead of no_fit", async () => {
    // Seeded per-pixel noise defeats every SSIM-gated search, so only the last-resort AVIF search can fit it.
    let seed = 0x9e3779b9;
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed & 0xff; };
    const png = await solidOrPatternPng(900, 600, () => [random(), random(), random(), 255]);
    const file = asFile(png, "noise.png", "image/png");
    const reply = await runWorker({ type: "single", file, slot: "cover", density: "1x" });

    expect(reply.type).toBe("complete");
    expect(reply.degraded).toBe(true);
    const cap = Math.min(OWNER_PHOTO_MAX_BYTES, PHOTO_SLOT_POLICY.cover.capKiB[0] * 1024);
    expect(reply.buffer!.byteLength).toBeLessThanOrEqual(cap);
    expect(reply.buffer!.byteLength).toBeGreaterThan(0);
    expect(reply.width).toBe(PHOTO_SLOT_PIXELS.cover.width);
    expect(reply.height).toBe(PHOTO_SLOT_PIXELS.cover.height);
  });

  it("crops to the slot aspect ratio from the chosen focus, so left and right focus give different outputs", async () => {
    // Dark on the left, bright on the right, on a wider-than-slot source.
    const png = await solidOrPatternPng(400, 200, (x) => { const v = Math.round((x / 399) * 255); return [v, v, v, 255]; });
    const file = asFile(png, "gradient.png", "image/png");
    const left = await runWorker({ type: "single", file, slot: "gallery", density: "1x", focus: { x: 0.1, y: 0.5 } });
    const right = await runWorker({ type: "single", file, slot: "gallery", density: "1x", focus: { x: 0.9, y: 0.5 } });

    expect(left.type).toBe("complete");
    expect(right.type).toBe("complete");
    for (const reply of [left, right]) {
      expect(reply.width).toBe(230);
      expect(reply.height).toBe(132);
      expect(reply.width! / reply.height!).toBe(230 / 132);
    }
    expect(Buffer.compare(Buffer.from(left.buffer!), Buffer.from(right.buffer!))).not.toBe(0);
    expect(meanLuma(await decodedOf(left.buffer!))).toBeLessThan(meanLuma(await decodedOf(right.buffer!)));
  });

  it("returns the original bytes unchanged when a slot-sized supported file is smaller than the AVIF encode", async () => {
    // A one-colour palette PNG at slot size is smaller than the AVIF encode of the same pixels (RGBA PNG is not).
    const rgb = Buffer.alloc(230 * 132 * 3);
    for (let index = 0; index < rgb.length; index += 3) rgb.set([120, 80, 200], index);
    const flat = await sharp(rgb, { raw: { width: 230, height: 132, channels: 3 } }).png({ palette: true, colours: 2 }).toBuffer();
    const png = new Uint8Array(flat);
    const file = asFile(png, "flat.png", "image/png");
    const encode = (await import("@jsquash/avif/encode.js")).default;
    const solid = new Uint8ClampedArray(230 * 132 * 4);
    for (let index = 0; index < solid.length; index += 4) solid.set([120, 80, 200, 255], index);
    const probe = await encode({ width: 230, height: 132, data: solid, colorSpace: "srgb" } as ImageData,{ quality: 50, speed: 10, bitDepth: 8, qualityAlpha: -1, enableSharpYUV: true, tune: 2, subsample: 1 });
    expect(png.byteLength).toBeLessThan(probe.byteLength);

    const reply = await runWorker({ type: "single", file, slot: "gallery", density: "1x" });
    expect(reply.type).toBe("complete");
    expect(reply.format).toBe("image/png");
    expect(Buffer.compare(Buffer.from(reply.buffer!), Buffer.from(png))).toBe(0);
    expect(reply.width).toBe(230);
    expect(reply.height).toBe(132);
  });

  it("does not keep a slot-sized original that is larger than the encode", async () => {
    // A smooth gradient with light dither stays under the 16 KiB gallery cap as PNG but encodes much smaller as AVIF.
    const png = await solidOrPatternPng(230, 132, (x, y) => { const v = Math.round((x / 229) * 200) + ((x * 7 + y * 13) % 5); return [v, v, v, 255]; });
    expect(png.byteLength).toBeLessThanOrEqual(16 * 1024);
    const reply = await runWorker({ type: "single", file: asFile(png, "dither.png", "image/png"), slot: "gallery", density: "1x" });
    expect(reply.type).toBe("complete");
    expect(reply.format).toBe("image/avif");
    expect(reply.buffer!.byteLength).toBeLessThan(png.byteLength);
  });

  // automatic-compression-worker.ts skips a 2x density the source cannot supply, so the reply carries only the 1x rendition.
  // compress-for-upload.ts keeps that as a 1x-only pair (no twoX) instead of reusing the 1x bytes as 2x.
  it("photo-pair with a source too small for 2x replies with the 1x rendition only", async () => {
    // Gallery 2x needs 460x264; a 400x300 source cannot supply it.
    const png = await solidOrPatternPng(400, 300, (x, y) => [x % 256, y % 256, 90, 255]);
    const reply = await runWorker({ type: "photo-pair", file: asFile(png, "small.png", "image/png"), slot: "gallery" });
    expect(reply.type).toBe("photo-pair-complete");
    expect(reply.renditions).toHaveLength(1);
    expect(reply.renditions?.[0]).toMatchObject(PHOTO_SLOT_PIXELS.gallery);
  });
});

describe("owner photo slot measurement through the real worker", () => {
  it("runs every slot, default density and bundled PNG, and writes quality evidence", async () => {
    const pngNames = (await readdir(assetFolder)).filter((name) => name.endsWith(".png")).sort();
    expect(pngNames).toHaveLength(14);
    const photos = await Promise.all(pngNames.map(async (name) => ({ name, bytes: new Uint8Array(await readFile(join(assetFolder, name))) })));

    const rows: string[] = ["slot\tdensity\tphoto\tbytes\ttier\tq\tSSIM\tms"];
    const totals = { low: 0, mid: 0, high: 0, noFit: 0, no2x: 0 };
    const violations: string[] = [];

    for (const [slot, policy] of Object.entries(PHOTO_SLOT_POLICY) as Array<[PhotoSlot, (typeof PHOTO_SLOT_POLICY)[PhotoSlot]]>) {
      for (const densityValue of policy.densities) {
        const density = densityValue === 1 ? "1x" : "2x";
        const cap = Math.min(OWNER_PHOTO_MAX_BYTES, policy.capKiB[densityValue - 1]! * 1024);
        const size = PHOTO_SLOT_PIXELS[slot];
        for (const photo of photos) {
          const file = asFile(photo.bytes, photo.name, "image/png");
          const started = performance.now();
          const reply = await runWorker({ type: "single", file, slot, density });
          const ms = Math.round(performance.now() - started);

          if (reply.type === "error") {
            const code = reply.code ?? "untyped";
            if (code === "no_fit") totals.noFit += 1;
            else if (code === "no_2x") totals.no2x += 1;
            else violations.push(`${slot} ${density} ${photo.name}: untyped error "${reply.message}"`);
            rows.push(`${slot}\t${density}\t${photo.name}\t${code}\t${code}\t-\t-\t${ms}`);
            continue;
          }

          const bytes = reply.buffer!.byteLength;
          const reference = await referenceFor(file, slot, densityValue);
          const decoded = await decodedOf(reply.buffer!);
          const ssim = structuralSimilarity(reference as unknown as ImageData, decoded as unknown as ImageData);
          const tier = bytes <= 8192 ? "<=8" : bytes <= 16384 ? "8-16" : "16-20";
          if (tier === "<=8") totals.low += 1; else if (tier === "8-16") totals.mid += 1; else totals.high += 1;
          rows.push(`${slot}\t${density}\t${photo.name}\t${bytes}\t${tier}\t${reply.quality}\t${ssim.toFixed(5)}\t${ms}`);
          if (reply.width !== size.width * densityValue || reply.height !== size.height * densityValue) violations.push(`${slot} ${density} ${photo.name}: dimensions ${reply.width}x${reply.height}`);
          if (bytes > cap) violations.push(`${slot} ${density} ${photo.name}: ${bytes} bytes over cap ${cap}`);
          if (ssim < 0.95) violations.push(`${slot} ${density} ${photo.name}: SSIM ${ssim.toFixed(5)} below 0.95`);
        }
      }
    }

    const total = totals.low + totals.mid + totals.high + totals.noFit + totals.no2x;
    rows.push(`counts\t<=8 ${totals.low}\t8-16 ${totals.mid}\t16-20 ${totals.high}\tno-fit ${totals.noFit}\tno-2x ${totals.no2x}\ttotal ${total}`);
    await mkdir(evidenceFolder, { recursive: true });
    await writeFile(join(evidenceFolder, "quality.txt"), `${rows.join("\n")}\n`, "utf8");
    expect(violations).toEqual([]);
    // Every slot/density pair runs once per photo, so the expected count follows the policy (sticker adds one pair).
    const pairsPerPhoto = Object.values(PHOTO_SLOT_POLICY).reduce((sum, policy) => sum + policy.densities.length, 0);
    expect(total).toBe(photos.length * pairsPerPhoto);
  }, 900_000);
});
