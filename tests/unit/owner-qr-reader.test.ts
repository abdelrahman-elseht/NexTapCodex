import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import qrcode from "qrcode-generator";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PASSES, qrReader, QR_WORKER, readPhoto, thicken } from "../../apps/owner/screens/counter/qr-reader";
import { canScanFreeCodes } from "../../apps/owner/screens/counter/free-code-scan";
import { OrderCodeScan } from "../../apps/owner/screens/counter/order-code-scan";

// The cashier's two Scan buttons on a phone without BarcodeDetector (iPhone Safari, Firefox): they show, and read through
// the guest page's reader worker. The worker here is the vendored file itself, run in a vm; only the camera and canvas are stand-ins.
const CODE = "NXO2:ABC123 $%*+-./:";
const camera = { mediaDevices: { getUserMedia: () => undefined } };

// an order's code as long as a three-line order with a note
const LONG = `NXO2:${"3D4$S*QF+7:K0Z/B9.A %X-".repeat(13)}`;

/** A frame of the given size with `text`'s code in the middle (no text: an empty frame). `dots`: drawn as the guest's page
 * draws it, each module a dot one pixel small and the three corner eyes one dot gap under their seven modules. */
function frame(width: number, height: number, text: string | null, dots = false) {
  const data = new Uint8ClampedArray(width * height * 4).fill(230);
  if (!text) return data;
  const qr = qrcode(0, dots ? "H" : "M");
  qr.addData(text, dots ? "Alphanumeric" : "Byte");
  qr.make();
  const count = qr.getModuleCount(), cell = Math.floor(Math.min(width, height) / (count + 8)), left = (width - count * cell) >> 1, top = (height - count * cell) >> 1;
  const square = (x: number, y: number, size: number, colour = [61, 10, 28, 255]) => {
    for (let j = 0; j < size; j += 1) for (let i = 0; i < size; i += 1) data.set(colour, ((top + y + j) * width + left + x + i) * 4);
  };
  const eyes = [[0, 0], [count - 7, 0], [0, count - 7]] as const;
  for (let y = 0; y < count; y += 1) for (let x = 0; x < count; x += 1) {
    const inEye = dots && eyes.some(([ex, ey]) => x >= ex && x < ex + 7 && y >= ey && y < ey + 7);
    if (!inEye && qr.isDark(y, x)) square(x * cell, y * cell, dots ? cell - 1 : cell);
  }
  if (dots) for (const [x, y] of eyes) {
    const outer = 7 * cell - 1;
    square(x * cell, y * cell, outer);
    square(x * cell + cell, y * cell + cell, outer - 2 * cell, [230, 230, 230, 230]);
    square((x + 2) * cell, (y + 2) * cell, outer - 4 * cell);
  }
  return data;
}

function phone(shown: string | null, load: "ok" | "missing" = "ok", dots = false) {
  const made: Array<{ url: string; ended: boolean; onerror?: () => void }> = [], frames: Array<{ width: number; height: number; grey: boolean }> = [], cuts: number[][] = [];
  class FakeWorker {
    onmessage?: (event: { data: unknown }) => void;
    onerror?: () => void;
    ended = false;
    private self: { onmessage?: (e: { data: unknown }) => void; postMessage: (m: unknown) => void; close: () => void };
    constructor(public url: string) {
      made.push(this);
      this.self = { postMessage: (m) => this.onmessage?.({ data: m }), close: () => undefined };
      if (load === "ok") runInContext(readFileSync(new URL(`../../workers/phase1-foundation/public${url}`, import.meta.url), "utf8"),
        createContext({ self: this.self, Uint8ClampedArray, Math, Error, Array, Object, Number, String }));
    }
    postMessage(message: unknown) { queueMicrotask(() => (load === "ok" ? this.self.onmessage!({ data: message }) : this.onerror?.())); }
    terminate() { this.ended = true; }
  }
  const canvas = { width: 0, height: 0, getContext: () => ({
    drawImage: (_video: unknown, x: number, y: number, side: number) => { cuts.push([x, y, side]); },
    getImageData: () => {
      const data = frame(canvas.width, canvas.height, shown, dots);
      const sent = { data, width: canvas.width, height: canvas.height };
      // grey: the frame was thickened (every pixel's three colours equal) before it went to the worker
      queueMicrotask(() => frames.push({ width: sent.width, height: sent.height, grey: data.every((v, i) => i % 4 === 3 || v === data[i - (i % 4)]) }));
      return sent;
    },
  }) };
  vi.stubGlobal("window", { Worker: FakeWorker });
  vi.stubGlobal("Worker", FakeWorker);
  vi.stubGlobal("navigator", camera);
  vi.stubGlobal("document", { createElement: () => canvas });
  return { made, frames, cuts };
}

const video = { videoWidth: 1280, videoHeight: 960 } as HTMLVideoElement;

afterEach(() => vi.unstubAllGlobals());

describe("which phones get the Scan buttons", () => {
  it("shows them with BarcodeDetector, or with a camera and a Worker, and hides them with neither", () => {
    vi.stubGlobal("window", { BarcodeDetector: class {} });
    expect(canScanFreeCodes()).toBe(true);
    phone(null);
    expect(canScanFreeCodes()).toBe(true);
    vi.stubGlobal("navigator", {});
    expect(canScanFreeCodes()).toBe(false);
    vi.stubGlobal("navigator", camera);
    vi.stubGlobal("Worker", undefined);
    expect(canScanFreeCodes()).toBe(false);
  });

  it("draws the order scan's button on an iPhone without starting the worker", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { made } = phone(null);
    const html = renderToStaticMarkup(createElement(OrderCodeScan, { ar: false, base: "/b", onSignedOut: () => undefined }));
    expect(html).toContain("Scan order");
    expect(made).toEqual([]);
  });
});

describe("the owner app's QR reader", () => {
  it("reads through the guest page's worker file, on the middle square of the video, at each pass's size in turn, and ends it", async () => {
    const { made, frames, cuts } = phone(CODE);
    const reader = qrReader(() => { throw new Error("the worker did not load"); });
    for (let i = 0; i < 5; i += 1) expect(await reader.read(video)).toEqual([CODE]);
    expect(made.map((w) => w.url)).toEqual([QR_WORKER]);
    const square = (side: number, grey: boolean) => ({ width: side, height: side, grey });
    // the 1080 pass is capped at the video's short side; only the last pass goes as drawn
    expect(PASSES.map(([side, window]) => [side, window > 1])).toEqual([[720, true], [1080, true], [720, true], [480, false]]);
    expect(frames).toEqual([square(720, true), square(960, true), square(720, true), square(480, false), square(720, true)]);
    expect(cuts[0]).toEqual([160, 0, 960]);
    reader.end();
    expect(made[0]!.ended).toBe(true);
  });

  it("reads a long code drawn as the guest's dots, which the worker misses as drawn", async () => {
    phone(LONG, "ok", true);
    const reader = qrReader(() => undefined), small = { videoWidth: 260, videoHeight: 260 } as HTMLVideoElement;
    const read: string[][] = [];
    for (let i = 0; i < PASSES.length; i += 1) read.push(await reader.read(small));
    expect(read[0]).toEqual([LONG]);
    expect(read[PASSES.findIndex(([, window]) => window === 1)]).toEqual([]);
  });

  it("answers nothing for a frame with no code or a camera not ready yet", async () => {
    const { frames } = phone(null);
    const reader = qrReader(() => undefined);
    expect(await reader.read({ videoWidth: 0, videoHeight: 0 } as HTMLVideoElement)).toEqual([]);
    expect(await reader.read(video)).toEqual([]);
    expect(frames).toHaveLength(1);
  });

  it("says so once when the worker cannot load", async () => {
    phone(CODE, "missing");
    const failed = vi.fn();
    expect(await qrReader(failed).read(video)).toEqual([]);
    expect(failed).toHaveBeenCalledTimes(1);
  });

  it("uses BarcodeDetector where the browser has it, with no worker", async () => {
    const { made } = phone(null);
    vi.stubGlobal("window", { BarcodeDetector: class { detect = async () => [{ rawValue: "one" }, { rawValue: "two" }]; } });
    const reader = qrReader(() => undefined);
    expect(await reader.read(video)).toEqual(["one", "two"]);
    reader.end();
    expect(made).toEqual([]);
  });

  it("reads a code from one photo, for a phone where the camera was refused, and frees the photo and the worker", async () => {
    const { made } = phone(CODE);
    const close = vi.fn();
    vi.stubGlobal("createImageBitmap", async () => ({ width: 3000, height: 4000, close }));
    expect(await readPhoto(new Blob(), () => undefined)).toEqual([CODE]);
    expect(made[0]!.ended).toBe(true);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("answers nothing for a photo with no code, after trying the middle, its middle and the whole photo", async () => {
    const { frames, cuts } = phone(null);
    vi.stubGlobal("createImageBitmap", async () => ({ width: 1000, height: 2000, close: () => undefined }));
    expect(await readPhoto(new Blob(), () => undefined)).toEqual([]);
    expect(frames).toHaveLength(3 * PASSES.length);
    expect([cuts[0], cuts[PASSES.length], cuts[2 * PASSES.length]]).toEqual([[0, 500, 1000], [200, 700, 600], [0, 0, 1000]]);
  });

  it("thickens a dark dot by the window's pixels, in grey", () => {
    // a 3 x 3 frame, dark in the middle only
    const dot = () => Uint8ClampedArray.from(Array.from({ length: 9 }, (_, i) => (i === 4 ? [0, 0, 0, 255] : [255, 255, 255, 255])).flat());
    const shades = (px: Uint8ClampedArray) => Array.from({ length: 9 }, (_, i) => px[i * 4]);
    expect(shades(thicken(dot(), 3, 2))).toEqual([0, 0, 255, 0, 0, 255, 255, 255, 255]);
    expect(shades(thicken(dot(), 3, 3))).toEqual(Array(9).fill(0));
  });
});
