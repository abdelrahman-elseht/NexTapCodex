// Covers the AI reading copy's sizing (browser-media/ai-reading-copy.ts): the long side is cut to the shared limit, the
// shape is kept and a small photo is never upscaled. Canvas encoding runs in the browser and is not tested here.
import { describe, expect, it, vi } from "vitest";
import { AI_IMAGE_MAX_BYTES, AI_IMAGE_MAX_SIDE, AI_IMAGE_TYPES, AI_MENU_READ_MAX_BYTES, AI_MENU_READ_MAX_PIXELS, AI_MENU_READ_TOTAL_BYTES } from "../../workers/phase1-foundation/src/domain/ai-image-limits";
import { menuReadCopySize, readingCopySize } from "../../workers/phase1-foundation/src/browser-media/ai-reading-copy";
import { D1_MAX_PATCHES, d1Patches } from "../../workers/phase1-foundation/src/bot/image-size";

describe("AI reading copy size", () => {
  it("cuts the long side to the limit and keeps the shape", () => {
    expect(readingCopySize(4032, 3024)).toEqual({ width: 1568, height: 1176 });
    expect(readingCopySize(3024, 4032)).toEqual({ width: 1176, height: 1568 });
    expect(readingCopySize(8000, 100)).toEqual({ width: 1568, height: 20 });
  });

  it("never upscales, never reaches zero, and shrinks further on request", () => {
    expect(readingCopySize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(readingCopySize(10_000, 1)).toEqual({ width: 1568, height: 1 });
    expect(readingCopySize(4000, 4000, 0.5)).toEqual({ width: 784, height: 784 });
  });

  it("always fits d1's patch limit and the shared byte cap and types", () => {
    for (const [width, height] of [[1568, 1568], [12_000, 12_000], [9000, 4000]] as const) {
      expect(d1Patches(readingCopySize(width, height))).toBeLessThanOrEqual(D1_MAX_PATCHES);
    }
    expect(AI_IMAGE_MAX_SIDE).toBe(1568);
    expect(AI_IMAGE_MAX_BYTES).toBe(600_000);
    expect(AI_IMAGE_TYPES).toEqual(["image/jpeg", "image/png"]);
  });
});

describe("AI menu read copy size (browser-media/ai-reading-copy.ts)", () => {
  it("keeps the native width of a tall phone screenshot (1125x2436 is 2.74 MP) while the d1 copy is cut to 1568", () => {
    expect(menuReadCopySize(1125, 2436)).toEqual({ width: 1125, height: 2436 });
    expect(readingCopySize(1125, 2436)).toEqual({ width: 724, height: 1568 });
  });

  it("caps the pixels, keeps the shape, never upscales, shrinks on request", () => {
    const { width, height } = menuReadCopySize(4000, 6000);
    expect(width * height).toBeLessThanOrEqual(AI_MENU_READ_MAX_PIXELS);
    expect(width * height).toBeGreaterThan(AI_MENU_READ_MAX_PIXELS * 0.99);
    expect(Math.abs(width / height - 4000 / 6000)).toBeLessThan(0.002);
    expect(menuReadCopySize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(menuReadCopySize(10_000, 1)).toEqual({ width: 10_000, height: 1 });
    expect(menuReadCopySize(1000, 1000, 0.5)).toEqual({ width: 500, height: 500 });
  });

  it("has byte caps that keep a 20-photo request small enough", () => {
    expect(AI_MENU_READ_MAX_BYTES).toBe(800_000);
    expect(AI_MENU_READ_TOTAL_BYTES).toBeLessThanOrEqual(12_000_000);
    expect(20 * (AI_IMAGE_MAX_BYTES + 0) + AI_MENU_READ_TOTAL_BYTES).toBeLessThan(25_000_000);
  });
});

describe("AI PDF pages (browser-media/ai-pdf-pages.ts)", () => {
  it("draws a PDF page with its long side at the AI limit, small or large, and keeps the shape", async () => {
    const { pdfRenderScale } = await import("../../workers/phase1-foundation/src/browser-media/ai-pdf-pages");
    for (const [width, height] of [[595, 842], [842, 595], [200, 100], [3000, 4000]] as const) {
      const scale = pdfRenderScale(width, height);
      expect(Math.round(Math.max(width, height) * scale)).toBe(AI_IMAGE_MAX_SIDE);
      expect(d1Patches({ width: Math.floor(width * scale), height: Math.floor(height * scale) })).toBeLessThanOrEqual(D1_MAX_PATCHES);
    }
  });

  it("reads at most 20 pages and says when it left some out", async () => {
    const { pdfPagesToRead, AI_PDF_MAX_PAGES } = await import("../../workers/phase1-foundation/src/browser-media/ai-pdf-pages");
    expect(AI_PDF_MAX_PAGES).toBe(20);
    expect(pdfPagesToRead(3)).toEqual({ count: 3, truncated: false });
    expect(pdfPagesToRead(20)).toEqual({ count: 20, truncated: false });
    expect(pdfPagesToRead(35)).toEqual({ count: 20, truncated: true });
    expect(pdfPagesToRead(35, 5)).toEqual({ count: 5, truncated: true });
    expect(pdfPagesToRead(0)).toEqual({ count: 0, truncated: false });
  });
});

// pdf.js places each letter itself: a canvas left to take the page's direction garbles a PDF menu on an Arabic screen.
describe("AI PDF pages on a right-to-left screen", () => {
  it("draws left to right on every canvas, also after a resize", async () => {
    const { LeftToRightCanvases } = await import("../../workers/phase1-foundation/src/browser-media/ai-pdf-pages");
    const fakeCanvas = () => {
      const context = { direction: "inherit" };
      return { width: 0, height: 0, getContext: () => context };
    };
    vi.stubGlobal("document", { createElement: fakeCanvas });
    try {
      const canvases = new LeftToRightCanvases();
      const surface = canvases.create(10, 10);
      expect(surface.context?.direction).toBe("ltr");
      surface.context!.direction = "inherit"; // what a browser does when the size changes
      canvases.reset(surface, 20, 20);
      expect(surface.context?.direction).toBe("ltr");
      expect(canvases.getNoAlphaContext(fakeCanvas() as unknown as HTMLCanvasElement)?.direction).toBe("ltr");
    } finally { vi.unstubAllGlobals(); }
  });
});
