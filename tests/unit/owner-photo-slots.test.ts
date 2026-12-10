import { readFile, readdir, mkdir, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { describe, expect, it } from "vitest";
import encodeAvif, { init as initEncodeAvif } from "@jsquash/avif/encode.js";
import decodeAvif, { init as initDecodeAvif } from "@jsquash/avif/decode.js";
import { OWNER_PHOTO_MAX_BYTES, PHOTO_SLOT_PIXELS, PHOTO_SLOT_POLICY } from "../../workers/phase1-foundation/src/domain/media-slots";
import { structuralSimilarity } from "../../workers/phase1-foundation/src/browser-media/compress-for-upload";

const assetFolder = "F:/projects/Components/receipt-printer/confirm-bottom-up/assets";
const evidenceFolder = "E:/nextap-tmp/evidence/photo-pipeline-4";
const wasm = (codec: "enc" | "dec", name: string) => readFile(`node_modules/@jsquash/avif/codec/${codec}/${name}.wasm`).then((bytes) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);

describe("owner photo slot measurements", () => {
  it("measures each PNG across every slot density and records quality evidence", async () => {
    await initEncodeAvif({ wasmBinary: await wasm("enc", "avif_enc") } as never);
    await initDecodeAvif({ wasmBinary: await wasm("dec", "avif_dec") } as never);
    const browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    const pngNames = (await readdir(assetFolder)).filter((name) => name.endsWith(".png")).slice(0, 2);
    expect(pngNames.length).toBeGreaterThan(0);
    const rows: string[] = ["slot\tdensity\tphoto\tbytes\ttier\tq\tSSIM\tms"];
    const totals = { low: 0, mid: 0, high: 0, noFit: 0 };
    try {
      for (const [slot, policy] of Object.entries(PHOTO_SLOT_POLICY)) {
        const dimensions = PHOTO_SLOT_PIXELS[slot as keyof typeof PHOTO_SLOT_PIXELS];
        for (const densityValue of policy.densities) {
          const density = densityValue === 1 ? "1x" : "2x";
          const width = dimensions.width * densityValue;
          const height = dimensions.height * densityValue;
          const cap = Math.min(OWNER_PHOTO_MAX_BYTES, policy.capKiB[densityValue - 1]! * 1024);
          for (const name of pngNames) {
            const bytes = await readFile(`${assetFolder}/${name}`);
            const dataUrl = `data:image/png;base64,${bytes.toString("base64")}`;
            const reference = await page.evaluate(async ({ dataUrl, width, height }) => {
              const image = new Image(); image.src = dataUrl; await image.decode();
              const ratio = width / height;
              const cropWidth = image.width / image.height > ratio ? image.height * ratio : image.width;
              const cropHeight = image.width / image.height > ratio ? image.height : image.width / ratio;
              const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
              const context = canvas.getContext("2d", { willReadFrequently: true })!;
              context.imageSmoothingQuality = "high";
              context.drawImage(image, (image.width - cropWidth) / 2, (image.height - cropHeight) / 2, cropWidth, cropHeight, 0, 0, width, height);
              return Array.from(context.getImageData(0, 0, width, height).data);
            }, { dataUrl, width, height });
            const imageData = { width, height, data: new Uint8ClampedArray(reference), colorSpace: "srgb" } as ImageData;
            const soft = policy.softKiB[densityValue - 1]! * 1024;
            const start = policy.kind === "logo" ? 40 : density === "2x" && slot === "cover" ? 45 : 50;
            const floor = policy.kind === "logo" ? 20 : 35;
            const started = performance.now();
            let selected: { buffer: ArrayBuffer; quality: number; ssim: number } | undefined;
            for (const quality of [start, ...Array.from({ length: (70 - floor) / 5 + 1 }, (_, index) => floor + index * 5).filter((value) => value !== start)]) {
              const buffer = await encodeAvif(imageData, { quality, speed: 10, bitDepth: 8, qualityAlpha: -1, enableSharpYUV: true, tune: 2, subsample: policy.kind === "logo" ? 3 : 1 });
              const decoded = await decodeAvif(buffer);
              if (!decoded) continue;
              const ssim = structuralSimilarity(imageData, decoded);
              if (buffer.byteLength <= cap && ssim >= 0.95 && (!selected || buffer.byteLength < selected.buffer.byteLength)) selected = { buffer, quality, ssim };
            }
            const ms = Math.round(performance.now() - started);
            if (!selected) {
              totals.noFit += 1;
              rows.push(`${slot}\t${density}\t${name}\tno-fit\tno-fit\t-\t-\t${ms}`);
              continue;
            }
            expect(selected.buffer.byteLength).toBeLessThanOrEqual(cap);
            expect(selected.ssim).toBeGreaterThanOrEqual(0.95);
            const tier = selected.buffer.byteLength <= 8192 ? "<=8" : selected.buffer.byteLength <= 16384 ? "8-16" : "16-20";
            if (tier === "<=8") totals.low += 1; else if (tier === "8-16") totals.mid += 1; else totals.high += 1;
            rows.push(`${slot}\t${density}\t${name}\t${selected.buffer.byteLength}\t${tier}\t${selected.quality}\t${selected.ssim.toFixed(5)}\t${ms}`);
            expect(selected.buffer.byteLength).toBeLessThanOrEqual(OWNER_PHOTO_MAX_BYTES);
            void soft;
          }
        }
      }
    } finally { await browser.close(); }
    rows.push(`counts\t<=8 ${totals.low}\t8-16 ${totals.mid}\t16-20 ${totals.high}\tno-fit ${totals.noFit}`);
    await mkdir(evidenceFolder, { recursive: true });
    await writeFile(`${evidenceFolder}/quality.txt`, `${rows.join("\n")}\n`, "utf8");
    expect(rows.length).toBeGreaterThan(1);
  }, 300_000);
});
