import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import qrcode from "qrcode-generator";
import { describe, expect, it } from "vitest";

// The group cart's Scan button reads a friend's code with this worker on browsers without BarcodeDetector (iPhone
// Safari, Firefox). Runs the vendored worker text with a stub `self` and feeds it a drawn code, as a camera frame would.
const worker = new URL("../../workers/phase1-foundation/public/profile-assets/site/assets/vendor/qr-reader-worker.js", import.meta.url);

const decode = (text: string, cell = 4): { id: number; type: string; data: string | null } => {
  const replies: { id: number; type: string; data: string | null }[] = [];
  const self: { onmessage?: (e: { data: unknown }) => void; postMessage: (m: (typeof replies)[number]) => void; close: () => void } = { postMessage: m => replies.push(m), close: () => undefined };
  runInContext(readFileSync(worker, "utf8"), createContext({ self, Uint8ClampedArray, Math, Error, Array, Object, Number, String }));
  const qr = qrcode(0, "M");
  qr.addData(text, "Byte");
  qr.make();
  const modules = qr.getModuleCount(), size = (modules + 8) * cell, data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const mx = Math.floor(x / cell) - 4, my = Math.floor(y / cell) - 4;
    const dark = mx >= 0 && my >= 0 && mx < modules && my < modules && qr.isDark(my, mx);
    // the cart's code: burgundy modules on cream
    data.set(dark ? [61, 10, 28, 255] : [250, 243, 228, 255], (y * size + x) * 4);
  }
  self.onmessage!({ data: { id: 7, type: "decode", data: { data, width: size, height: size } } });
  return replies[0]!;
};

describe("the QR reader worker", () => {
  it("reads a friend's group-cart code drawn burgundy on cream", () => {
    const code = "https://demo.example/b/northside?lang=ar#gc=bAgoLDA1nXv0gAk1lCwEgAQCt4QEAAQIBAQ";
    expect(decode(code)).toMatchObject({ id: 7, type: "qrResult", data: code });
  });

  it("answers null for a frame with no code, so the Scan window keeps looking", () => {
    const replies: unknown[] = [];
    const self: { onmessage?: (e: { data: unknown }) => void; postMessage: (m: unknown) => void } = { postMessage: m => replies.push(m) };
    runInContext(readFileSync(worker, "utf8"), createContext({ self, Uint8ClampedArray, Math, Error, Array, Object, Number, String }));
    self.onmessage!({ data: { id: 1, type: "decode", data: { data: new Uint8ClampedArray(64 * 64 * 4).fill(200), width: 64, height: 64 } } });
    expect(replies).toEqual([{ id: 1, type: "qrResult", data: null }]);
  });
});
