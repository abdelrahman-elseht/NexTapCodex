// Owns the owner app's one QR reader for a live camera picture (free-code-scan.tsx, both scans): the browser's
// BarcodeDetector, or else (iPhone Safari, Firefox) the guest page's reader worker,
// public/profile-assets/site/assets/vendor/qr-reader-worker.js. The worker gets the middle square of the video (the part
// the screen shows), in turn at the sizes in PASSES, most with the dark parts thickened: the guest's codes are dots, with
// corner eyes drawn one dot gap small, and the worker reads a three-line order's code far more often that way (read per
// modelled camera frame: about 1 in 20 as drawn, 1 in 3 thickened). Order codes are drawn at error level M with
// wider dots (gold-qr-swarm.js), which the densest ones need to read at all. The worker is fetched only when a reader is made (on Scan, once the camera is open) and ends with end().

type Detector = { detect(source: HTMLVideoElement): Promise<Array<{ rawValue: string }>> };
type DetectorClass = new (options: { formats: string[] }) => Detector;

export const QR_WORKER = "/profile-assets/site/assets/vendor/qr-reader-worker.js";

/** The frames the worker gets, one after another: [longest side in pixels, thickening window (1: as drawn)]. */
export const PASSES = [[720, 2], [1080, 2], [720, 3], [480, 1]] as const;

/** The texts of the codes in the video's current picture (none found: empty). */
export type QrReader = { read(video: HTMLVideoElement): Promise<string[]>; end(): void };

/** Turns the frame grey and thickens its dark parts: each pixel takes the darkest of the window × window pixels around it. */
export function thicken(px: Uint8ClampedArray, width: number, window: number) {
  const all = px.length / 4, grey = new Uint8ClampedArray(all), across = new Uint8ClampedArray(all);
  for (let i = 0; i < all; i++) grey[i] = (px[i * 4]! * 77 + px[i * 4 + 1]! * 150 + px[i * 4 + 2]! * 29) >> 8;
  const from = -((window - 1) >> 1), to = window >> 1;
  for (let i = 0; i < all; i++) {
    const x = i % width;
    let dark = grey[i]!;
    for (let k = from; k <= to; k++) if (x + k >= 0 && x + k < width && grey[i + k]! < dark) dark = grey[i + k]!;
    across[i] = dark;
  }
  for (let i = 0; i < all; i++) {
    let dark = across[i]!;
    for (let k = from; k <= to; k++) { const j = i + k * width; if (j >= 0 && j < all && across[j]! < dark) dark = across[j]!; }
    px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = dark;
  }
  return px;
}

/** failed() runs when the worker cannot load (no connection before its first fetch). */
export function qrReader(failed: () => void): QrReader {
  const Native = (window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  if (Native) {
    const detector = new Native({ formats: ["qr_code"] });
    return { read: async (video) => (await detector.detect(video)).map((code) => code.rawValue), end() {} };
  }
  const worker = new Worker(QR_WORKER), canvas = document.createElement("canvas");
  const pen = canvas.getContext("2d", { willReadFrequently: true })!;
  // an error after the first answer is one bad frame; before it, the worker never loaded
  let id = 0, heard = false, turn = 0, answer: (codes: string[]) => void = () => {};
  worker.onmessage = (event: MessageEvent<{ id?: number; data?: string | null }>) => { heard = true; if (event.data?.id === id) answer(event.data.data ? [event.data.data] : []); };
  worker.onerror = () => { answer([]); if (!heard) failed(); };
  return {
    read: (video) => new Promise((done) => {
      const width = video.videoWidth, height = video.videoHeight;
      if (!width || !height) { done([]); return; }
      const [longest, thickening] = PASSES[turn++ % PASSES.length]!, side = Math.min(width, height), size = Math.min(longest, side);
      canvas.width = canvas.height = size;
      pen.drawImage(video, (width - side) / 2, (height - side) / 2, side, side, 0, 0, size, size);
      const frame = pen.getImageData(0, 0, size, size);
      if (thickening > 1) thicken(frame.data, size, thickening);
      answer = done;
      worker.postMessage({ id: ++id, type: "decode", data: frame }, [frame.data.buffer]);
    }),
    end: () => worker.terminate(),
  };
}
