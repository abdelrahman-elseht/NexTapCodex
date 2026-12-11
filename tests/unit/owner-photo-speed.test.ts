import { describe, expect, it, vi } from "vitest";
import { searchQuality, sweepQuality, type QualityTrial } from "../../workers/phase1-foundation/src/browser-media/quality-search";
import { importConcurrency } from "../../apps/owner/screens/live-editor/editors/catalog-import-editor";
import { prepareOwnerPhoto, PHOTO_SLOT_PIXELS } from "../../apps/owner/media-upload";

const GRID = [35, 40, 45, 50, 55, 60, 65, 70];
type Ladder = Record<number, { bytes: number; ssim: number }>;

function trials(ladder: Ladder) {
  const asked: number[] = [];
  const trial = async (quality: number): Promise<QualityTrial<number>> => { asked.push(quality); return { quality, ...ladder[quality]!, value: quality }; };
  return { asked, trial };
}

async function both(ladder: Ladder, start = 50, cap = 16_384) {
  const fast = trials(ladder);
  const full = trials(ladder);
  const found = await searchQuality(GRID, start, cap, fast.trial);
  const swept = await sweepQuality(GRID, start, cap, full.trial);
  return { found, swept, asked: fast.asked, sweptAsked: full.asked };
}

const ladder = (ssim: (q: number) => number, bytes: (q: number) => number = (q) => q * 200): Ladder =>
  Object.fromEntries(GRID.map((q) => [q, { bytes: bytes(q), ssim: ssim(q) }]));

describe("early-stop quality search", () => {
  it("keeps the sweep's file when the start level passes, and stops after two levels below fail", async () => {
    const { found, swept, asked, sweptAsked } = await both(ladder((q) => (q >= 45 ? 0.96 : 0.93)));
    expect(found).toEqual(swept);
    expect(found?.quality).toBe(45);
    expect(asked).toEqual([50, 45, 40, 35]);
    expect(sweptAsked).toHaveLength(8);
  });

  it("walks up from a start level that fails SSIM and stops at the first level that passes", async () => {
    const { found, swept, asked } = await both(ladder((q) => (q >= 60 ? 0.955 : 0.94)));
    expect(found).toEqual(swept);
    expect(found?.quality).toBe(60);
    expect(asked).toEqual([50, 45, 55, 60]);
  });

  it("walks down from a start level over the cap while its SSIM holds", async () => {
    const { found, swept } = await both(ladder(() => 0.97, (q) => q * 400), 50, 16_384);
    expect(found).toEqual(swept);
    expect(found?.quality).toBe(35);
  });

  it("does not stop at one level whose SSIM dips below the floor", async () => {
    const { found, swept } = await both(ladder((q) => (q === 45 ? 0.948 : 0.96)));
    expect(found).toEqual(swept);
    expect(found?.quality).toBe(35);
  });

  it("finds nothing exactly when the sweep finds nothing", async () => {
    const { found, swept } = await both(ladder(() => 0.9));
    expect(found).toBeUndefined();
    expect(swept).toBeUndefined();
  });

  it("matches the sweep on 2,000 random ladders whose size and SSIM grow with quality", async () => {
    let seed = 42;
    const random = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32);
    for (let run = 0; run < 2_000; run += 1) {
      let bytes = 2_000 + random() * 8_000, ssim = 0.85 + random() * 0.1;
      const rows: Ladder = {};
      for (const q of GRID) { bytes += 300 + random() * 3_000; ssim = Math.min(0.999, ssim + random() * 0.02); rows[q] = { bytes: Math.round(bytes), ssim }; }
      const start = random() < 0.5 ? 50 : 45;
      const { found, swept } = await both(rows, start, 8_000 + Math.round(random() * 20_000));
      expect(found).toEqual(swept);
    }
  });
});

describe("bulk import concurrency", () => {
  it("prepares two photos at once only on a device that reports 8 GB and at least 4 cores", () => {
    expect(importConcurrency({ deviceMemory: 8, hardwareConcurrency: 8 })).toBe(2);
    expect(importConcurrency({ deviceMemory: 4, hardwareConcurrency: 8 })).toBe(1);
    expect(importConcurrency({ deviceMemory: 8, hardwareConcurrency: 2 })).toBe(1);
    expect(importConcurrency({ hardwareConcurrency: 8 })).toBe(1);
  });
});

describe("compression worker reuse", () => {
  it("reuses the workers of one photo for the next instead of starting new ones", async () => {
    let created = 0, terminated = 0;
    class MockWorker {
      onmessage: ((event: MessageEvent<unknown>) => void) | null = null;
      onerror: (() => void) | null = null;
      onmessageerror: (() => void) | null = null;
      constructor() { created += 1; }
      postMessage(value: { slot: keyof typeof PHOTO_SLOT_PIXELS }) {
        const size = PHOTO_SLOT_PIXELS[value.slot];
        queueMicrotask(() => this.onmessage?.({ data: { type: "complete", buffer: new Uint8Array(9_000).buffer, width: size.width, height: size.height, quality: 60, format: "image/avif" } } as MessageEvent<unknown>));
      }
      terminate() { terminated += 1; }
    }
    vi.stubGlobal("Worker", MockWorker);
    try {
      const file = new File([new Uint8Array([1, 2, 3])], "a.jpeg", { type: "image/jpeg" });
      await prepareOwnerPhoto(file, "catalog");
      await prepareOwnerPhoto(file, "catalog");
      await prepareOwnerPhoto(file, "gallery");
      expect(created).toBe(2);
      expect(terminated).toBe(0);
    } finally { vi.unstubAllGlobals(); }
  });
});
