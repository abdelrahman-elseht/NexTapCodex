// Owns the owner app's one QR reader for a live camera picture (free-code-scan.tsx, both scans): the browser's
// BarcodeDetector, or else (iPhone Safari, Firefox) the guest page's reader worker,
// public/profile-assets/site/assets/vendor/qr-reader-worker.js. The worker gets the middle square of the video (the part
// the screen shows), in turn at the sizes in PASSES, most with the dark parts thickened: the guest's codes are dots, with
// corner eyes drawn one dot gap small, and the worker reads a three-line order's code far more often that way (read per
// modelled camera frame: about 1 in 20 as drawn, 1 in 3 thickened). Order codes are drawn at error level M with
// wider dots (gold-qr-swarm.js), which the densest ones need to read at all. The worker is fetched only when a reader is made (on Scan, once the camera is open) and ends with end().
// readPhoto() reads one still photo instead, for a phone where the camera was refused (the photo is taken by the phone's
// own camera app through a file field, which needs no permission for this site).

type Detector = { detect(source: HTMLVideoElement | ImageBitmap): Promise<Array<{ rawValue: string }>> };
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

type Box = { x: number; y: number; width: number; height: number };

/** The worker with one canvas: asks for one part of a picture at a time, no longer than `longest` pixels a side. */
function workerReader(failed: () => void) {
  const worker = new Worker(QR_WORKER), canvas = document.createElement("canvas");
  const pen = canvas.getContext("2d", { willReadFrequently: true })!;
  // an error after the first answer is one bad frame; before it, the worker never loaded
  let id = 0, heard = false, answer: (codes: string[]) => void = () => {};
  worker.onmessage = (event: MessageEvent<{ id?: number; data?: string | null }>) => { heard = true; if (event.data?.id === id) answer(event.data.data ? [event.data.data] : []); };
  worker.onerror = () => { answer([]); if (!heard) failed(); };
  return {
    ask: (source: CanvasImageSource, box: Box, longest: number, thickening: number) => new Promise<string[]>((done) => {
      const scale = Math.min(1, longest / Math.max(box.width, box.height));
      const width = Math.round(box.width * scale), height = Math.round(box.height * scale);
      canvas.width = width;
      canvas.height = height;
      pen.drawImage(source, box.x, box.y, box.width, box.height, 0, 0, width, height);
      const frame = pen.getImageData(0, 0, width, height);
      if (thickening > 1) thicken(frame.data, width, thickening);
      answer = done;
      worker.postMessage({ id: ++id, type: "decode", data: frame }, [frame.data.buffer]);
    }),
    end: () => worker.terminate(),
  };
}

/** The middle square of a picture, `part` of its shorter side. */
function middle(width: number, height: number, part = 1): Box {
  const side = Math.round(Math.min(width, height) * part);
  return { x: (width - side) / 2, y: (height - side) / 2, width: side, height: side };
}

const nativeDetector = () => {
  const Native = (window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  return Native ? new Native({ formats: ["qr_code"] }) : null;
};

/** failed() runs when the worker cannot load (no connection before its first fetch). */
export function qrReader(failed: () => void): QrReader {
  const detector = nativeDetector();
  if (detector) return { read: async (video) => (await detector.detect(video)).map((code) => code.rawValue), end() {} };
  const worker = workerReader(failed);
  let turn = 0;
  return {
    read: async (video) => {
      const width = video.videoWidth, height = video.videoHeight;
      if (!width || !height) return [];
      const [longest, thickening] = PASSES[turn++ % PASSES.length]!;
      return worker.ask(video, middle(width, height), longest, thickening);
    },
    end: () => worker.end(),
  };
}

/** The texts of the codes in one photo (none found: empty). A photo is not aimed as well as a live picture, so after the
 * phone's own detector the worker tries the middle square, the middle of that, then the whole photo. */
export async function readPhoto(file: Blob, failed: () => void): Promise<string[]> {
  const photo = await createImageBitmap(file);
  try {
    const detector = nativeDetector();
    if (detector) {
      const found = await detector.detect(photo).catch(() => []);
      if (found.length) return found.map((code) => code.rawValue);
    }
    let broken = false;
    const worker = workerReader(() => { broken = true; failed(); });
    try {
      const whole = { x: 0, y: 0, width: photo.width, height: photo.height };
      for (const box of [middle(photo.width, photo.height), middle(photo.width, photo.height, 0.6), whole]) {
        for (const [longest, thickening] of PASSES) {
          const codes = await worker.ask(photo, box, longest, thickening);
          if (codes.length || broken) return codes;
        }
      }
      return [];
    } finally { worker.end(); }
  } finally { photo.close(); }
}
