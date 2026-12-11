// Owns the Wi-Fi QR as an SVG, drawn in the owner's browser from the code's modules: gold dots and finder eyes, a centre N logo on a clear pad, a four-module white quiet zone.
// Excludes saving (wifi-form-editor.tsx), publication (publication.ts writes the file), the customer page (windows.js) and the logo artwork (wifi-qr-logo.ts).
import qrcode from "qrcode-generator";
import { buildWifiPayload } from "@/workers/phase1-foundation/src/domain/wifi-payload";
import { N_LOGO } from "./wifi-qr-logo";

type TypeNumber = Parameters<typeof qrcode>[0];

const QUIET = 4;
const DOT = 0.9;
/** Gap between neighbouring dots, in modules. */
const GAP = 0.1;
/** The logo and its one-module white pad cover at most this share of the symbol's modules. */
const LOGO_AREA_SHARE = 0.09;
/** The smallest logo, in modules, that still reads as the N mark. */
const MIN_LOGO_MODULES = 3;
/** Codes from this version up drop the logo: at 176 CSS px their modules are too small to read reliably. */
export const LOGO_MAX_VERSION = 13;
const GRADIENT = '<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#B88A32"/><stop offset=".5" stop-color="#F6DEA0"/><stop offset="1" stop-color="#C9A34E"/></linearGradient>';

/** Alignment pattern centres per version (ISO/IEC 18004, Annex E). Index is version minus one. */
const ALIGNMENT_CENTRES: number[][] = [
  [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
  [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66], [6, 26, 48, 70], [6, 26, 50, 74], [6, 30, 54, 78], [6, 30, 56, 82], [6, 30, 58, 86], [6, 34, 62, 90],
  [6, 28, 50, 72, 94], [6, 26, 50, 74, 98], [6, 30, 54, 78, 102], [6, 28, 54, 80, 106], [6, 32, 58, 84, 110], [6, 30, 58, 86, 114], [6, 34, 62, 90, 118], [6, 26, 50, 74, 98, 122],
  [6, 30, 54, 78, 102, 126], [6, 26, 52, 78, 104, 130], [6, 30, 56, 82, 108, 134], [6, 34, 60, 86, 112, 138], [6, 30, 58, 86, 114, 142], [6, 34, 62, 90, 118, 146],
  [6, 30, 54, 78, 102, 126, 150], [6, 24, 50, 76, 102, 128, 154], [6, 28, 54, 80, 106, 132, 158], [6, 32, 58, 84, 110, 136, 162], [6, 26, 54, 82, 110, 138, 166], [6, 30, 58, 86, 114, 142, 170],
];

const num = (value: number) => String(Number(value.toFixed(2))).replace(/^(-?)0\./, "$1.");

/** True for the finder, separator and format areas, timing lines, version blocks and alignment patterns: the logo never covers them. */
function isFunctionModule(row: number, col: number, n: number, centres: number[]): boolean {
  if ((row < 9 && col < 9) || (row < 9 && col >= n - 8) || (row >= n - 8 && col < 9)) return true;
  if (row === 6 || col === 6) return true;
  if ((row < 6 && col >= n - 11 && col < n - 8) || (row >= n - 11 && row < n - 8 && col < 6)) return true;
  const lastCentre = centres.length ? centres[centres.length - 1] : -1;
  for (const r of centres) {
    for (const c of centres) {
      const isFinderCorner = (r === 6 && c === 6) || (r === 6 && c === lastCentre) || (r === lastCentre && c === 6);
      if (!isFinderCorner && Math.abs(row - r) <= 2 && Math.abs(col - c) <= 2) return true;
    }
  }
  return false;
}

/**
 * Where the logo and its pad sit: a centred square of whole modules (odd size, so it centres exactly on the odd module grid).
 * The largest size inside the area share is tried first, then smaller ones, since a smaller pad can fit between alignment
 * patterns where the larger one cannot. Returns null when no size fits, so the caller moves to the next version.
 */
function logoPlacement(n: number, version: number): { start: number; pad: number; size: number } | null {
  let size = Math.floor(Math.sqrt(LOGO_AREA_SHARE) * n) - 2;
  if (size % 2 === 0) size -= 1;
  const centres = ALIGNMENT_CENTRES[version - 1] ?? [];
  for (; size >= MIN_LOGO_MODULES; size -= 2) {
    const pad = size + 2;
    const start = (n - pad) / 2;
    if (padIsFree(start, pad, n, centres)) return { start, pad, size };
  }
  return null;
}

function padIsFree(start: number, pad: number, n: number, centres: number[]): boolean {
  for (let row = start; row < start + pad; row++) {
    for (let col = start; col < start + pad; col++) {
      if (isFunctionModule(row, col, n, centres)) return false;
    }
  }
  return true;
}

export type WifiQrSymbol = { qr: ReturnType<typeof qrcode>; version: number; n: number; logo: { start: number; pad: number; size: number } | null };

/**
 * Picks the code and logo placement. The logo is kept only when it fits a version up to LOGO_MAX_VERSION;
 * otherwise the code is the smallest version that holds the payload, drawn without a logo.
 */
export function symbolFor(payload: string): WifiQrSymbol {
  let smallest: WifiQrSymbol | null = null;
  for (let version = 1; version <= 40; version++) {
    const qr = qrcode(version as TypeNumber, "H");
    try {
      qr.addData(payload, "Byte");
      qr.make();
    } catch {
      continue; // the payload does not fit this version
    }
    const n = qr.getModuleCount();
    smallest ??= { qr, version, n, logo: null };
    if (version > LOGO_MAX_VERSION) break;
    const logo = logoPlacement(n, version);
    if (logo) return { qr, version, n, logo };
  }
  if (!smallest) throw new Error("No QR version holds the Wi-Fi payload.");
  return smallest;
}

/**
 * The Wi-Fi code as an SVG string in module units (viewBox 0 0 n+8 n+8). Each row's dark runs are one rectangle each,
 * and the three finder eyes are one even-odd path. The logo sits on a white pad of whole modules at level H.
 * The payload is sent as UTF-8 bytes so Arabic names survive.
 */
export function renderWifiQrSvg(ssid: string, password: string | null): string {
  const payload = String.fromCharCode(...new TextEncoder().encode(buildWifiPayload(ssid, password)));
  const { qr, n, logo } = symbolFor(payload);
  const inPad = (row: number, col: number) => logo !== null && row >= logo.start && row < logo.start + logo.pad && col >= logo.start && col < logo.start + logo.pad;
  const isEye = (row: number, col: number) => (row < 8 && col < 8) || (row < 8 && col >= n - 8) || (row >= n - 8 && col < 8);
  const isDark = (row: number, col: number) => !inPad(row, col) && qr.isDark(row, col);

  // Relative moves: after "z" the current point is the start of the subpath, so each run moves from the previous run.
  let dots = "";
  let px = 0;
  let py = 0;
  for (let row = 0; row < n; row++) {
    let col = 0;
    while (col < n) {
      if (isEye(row, col) || !isDark(row, col)) { col++; continue; }
      const start = col;
      while (col < n && !isEye(row, col) && isDark(row, col)) col++;
      const width = num(col - start - GAP);
      const x = start + QUIET;
      const y = row + QUIET;
      const move = dots === "" ? `M${num(x)} ${num(y)}` : `m${num(x - px)} ${num(y - py)}`;
      dots += `${move}h${width}v${num(DOT)}h-${width}z`;
      px = x;
      py = y;
    }
  }

  const eyeAt = (row: number, col: number) => {
    const x = col + QUIET;
    const y = row + QUIET;
    return `M${num(x)} ${num(y)}h7v7h-7zM${num(x + 1)} ${num(y + 1)}h5v5h-5zM${num(x + 2)} ${num(y + 2)}h3v3h-3z`;
  };
  const eyes = eyeAt(0, 0) + eyeAt(0, n - 7) + eyeAt(n - 7, 0);
  const side = n + QUIET * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}"><defs>${GRADIENT}${logo ? logoGradients() : ""}</defs>`
    + `<rect width="${side}" height="${side}" fill="#fff"/>`
    + `<path fill="url(#g)" fill-rule="evenodd" d="${eyes}"/>`
    + `<path fill="url(#g)" d="${dots}"/>${logo ? logoArt(logo, n) : ""}</svg>`;
}

/** One gradient per N path, in the artwork's own units, so each path keeps its gold gradient from the swarm source. */
function logoGradients(): string {
  return N_LOGO.paths.map((path, index) => {
    const { x1, y1, x2, y2, stops } = path.gradient;
    const stopTags = stops.map(([offset, color]) => `<stop offset="${offset}" stop-color="${color}"/>`).join("");
    return `<linearGradient id="n${index}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stopTags}</linearGradient>`;
  }).join("");
}

/** The N artwork centred on the code, its width the logo's modules. The pad around it is already left out of the dots. */
function logoArt(logo: { start: number; size: number }, n: number): string {
  const scale = logo.size / N_LOGO.width;
  const height = N_LOGO.height * scale;
  const x = QUIET + logo.start + 1;
  const y = QUIET + n / 2 - height / 2;
  const paths = N_LOGO.paths.map((path, index) => `<path fill="url(#n${index})" d="${path.d}"/>`).join("");
  return `<g transform="translate(${num(x)} ${num(y)}) scale(${Number(scale.toPrecision(6))})">${paths}</g>`;
}
