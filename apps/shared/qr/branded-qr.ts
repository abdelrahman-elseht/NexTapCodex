// Owns NexTap's branded QR as an SVG string, drawn in the browser from the code's modules: gradient dots and finder eyes, a
// centre logo (the N mark, an image, or none) on a clear pad of whole modules, and a four-module white quiet zone.
// The Wi-Fi QR (owner editor) and the profile QR (owner Share, staff style editor) both draw here; the default style draws
// exactly what the Wi-Fi QR always drew. Excludes the style's rules and storage (domain/qr-style.ts), the Wi-Fi payload and
// saving (wifi-qr-svg.ts), and downloads (profile-qr-files.ts).
import qrcode from "qrcode-generator";
import { DEFAULT_QR_STYLE, QR_LOGO_SIZE_STEPS, type QrStyle } from "@/workers/phase1-foundation/src/domain/qr-style";
import { N_LOGO } from "./n-logo";
import { padDamage, padIsReadable } from "./qr-damage";

type TypeNumber = Parameters<typeof qrcode>[0];

const QUIET = 4;
const DOT = 0.9;
/** Gap between neighbouring dots, in modules. */
const GAP = 0.1;
/** The smallest logo, in modules, that still reads as a mark. */
const MIN_LOGO_MODULES = 3;
/** Codes from this version up drop the logo: at 176 CSS px their modules are too small to read reliably. */
export const LOGO_MAX_VERSION = 13;

/** A raster logo already shrunk and encoded by the caller (a PNG data URL), with its pixel size for the aspect ratio. */
export type QrLogoImage = { href: string; width: number; height: number };
export type QrLogoPlacement = { start: number; pad: number; size: number; circle: boolean };
export type QrSymbol = { qr: ReturnType<typeof qrcode>; version: number; n: number; logo: QrLogoPlacement | null };
/**
 * coverCentreAlignment: from version 7 a code has an alignment pattern in its very centre, so a centred logo can only fit by
 * covering it. Readers find the code by its three corner eyes and the other alignment patterns, so the profile QR lets the
 * logo cover that one pattern (its data blocks are still checked). The Wi-Fi QR keeps its original rule (false), so its
 * codes stay exactly as they were.
 */
export type QrDrawOptions = { coverCentreAlignment?: boolean };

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
export function isFunctionModule(row: number, col: number, n: number, version: number): boolean {
  const centres = ALIGNMENT_CENTRES[version - 1] ?? [];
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

/** True when the logo's pad clears this module: the whole square, or, for a circle, the modules whose centre lies inside it. */
export function inLogoPad(logo: QrLogoPlacement | null, row: number, col: number): boolean {
  if (!logo || row < logo.start || row >= logo.start + logo.pad || col < logo.start || col >= logo.start + logo.pad) return false;
  if (!logo.circle) return true;
  const middle = logo.start + logo.pad / 2;
  return (row + 0.5 - middle) ** 2 + (col + 0.5 - middle) ** 2 <= (logo.pad / 2) ** 2;
}

/**
 * Where the logo and its pad sit: a centred square of whole modules (odd size, so it centres exactly on the odd module grid).
 * The largest size inside the area share is tried first, then smaller ones, since a smaller pad can fit between alignment
 * patterns where the larger one cannot, and covers fewer codewords (qr-damage.ts keeps a fifth of every block's correction
 * free). Returns null when no size fits, so the caller moves to the next version.
 */
function logoPlacement(n: number, version: number, share: number, circle: boolean, coverCentre: boolean): QrLogoPlacement | null {
  let size = Math.floor(Math.sqrt(share) * n) - 2;
  if (size % 2 === 0) size -= 1;
  for (; size >= MIN_LOGO_MODULES; size -= 2) {
    const pad = size + 2;
    const placement = { start: (n - pad) / 2, pad, size, circle };
    if (padIsFree(placement, n, version, coverCentre) && padIsReadable(padDamage(version, coveredModules(placement), (row, col) => isFunctionModule(row, col, n, version)))) return placement;
  }
  return null;
}

export function coveredModules(logo: QrLogoPlacement): Array<[number, number]> {
  const covered: Array<[number, number]> = [];
  for (let row = logo.start; row < logo.start + logo.pad; row++) {
    for (let col = logo.start; col < logo.start + logo.pad; col++) if (inLogoPad(logo, row, col)) covered.push([row, col]);
  }
  return covered;
}

/** True for the five-by-five alignment pattern in the exact centre of the code (versions with an odd number of centres). */
function inCentreAlignment(row: number, col: number, version: number): boolean {
  const centres = ALIGNMENT_CENTRES[version - 1] ?? [];
  if (centres.length < 3 || centres.length % 2 === 0) return false;
  const middle = centres[(centres.length - 1) / 2]!;
  return Math.abs(row - middle) <= 2 && Math.abs(col - middle) <= 2;
}

function padIsFree(logo: QrLogoPlacement, n: number, version: number, coverCentre: boolean): boolean {
  for (let row = logo.start; row < logo.start + logo.pad; row++) {
    for (let col = logo.start; col < logo.start + logo.pad; col++) {
      if (!inLogoPad(logo, row, col) || (coverCentre && inCentreAlignment(row, col, version))) continue;
      if (isFunctionModule(row, col, n, version)) return false;
    }
  }
  return true;
}

/**
 * Picks the code and logo placement at error correction level H. The logo is kept only when it fits a version up to
 * LOGO_MAX_VERSION; otherwise (or with no logo) the code is the smallest version that holds the payload.
 */
export function qrSymbol(payload: string, style: Pick<QrStyle, "logo" | "logoSize" | "logoShape"> = DEFAULT_QR_STYLE,
  options: QrDrawOptions = {}): QrSymbol {
  const coverCentre = options.coverCentreAlignment ?? true;
  const share = QR_LOGO_SIZE_STEPS[style.logoSize - 1] ?? QR_LOGO_SIZE_STEPS[2];
  let smallest: QrSymbol | null = null;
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
    if (style.logo === "none" || version > LOGO_MAX_VERSION) break;
    const logo = logoPlacement(n, version, share, style.logoShape === "circle", coverCentre);
    if (logo) return { qr, version, n, logo };
  }
  if (!smallest) throw new Error("No QR version holds the payload.");
  return smallest;
}

/** The dot gradient. The default writes exactly the Wi-Fi QR's original tag. */
function dotGradient(style: QrStyle): string {
  const end = style.direction === "horizontal" ? 'x2="1" y2="0"' : style.direction === "vertical" ? 'x2="0" y2="1"' : 'x2="1" y2="1"';
  const [a, b, c] = style.colors;
  return `<linearGradient id="g" x1="0" y1="0" ${end}><stop offset="0" stop-color="${a}"/><stop offset=".5" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>`;
}

/**
 * The code as an SVG string in module units (viewBox 0 0 n+8 n+8). `payload` is a byte string (one char per byte). Each
 * row's dark runs are one rectangle each, and the three finder eyes are one even-odd path. The logo sits on a white pad
 * of whole modules. A "business" logo needs `image`; without one the code is drawn with no logo.
 */
export function renderBrandedQrSvg(payload: string, style: QrStyle = DEFAULT_QR_STYLE, image: QrLogoImage | null = null,
  options: QrDrawOptions = {}): string {
  const logoKind = style.logo === "business" ? (image ? "image" : "none") : style.logo;
  const { qr, n, logo } = qrSymbol(payload, { ...style, logo: logoKind === "none" ? "none" : "nextap" }, options);
  const isEye = (row: number, col: number) => (row < 8 && col < 8) || (row < 8 && col >= n - 8) || (row >= n - 8 && col < 8);
  const isDark = (row: number, col: number) => !inLogoPad(logo, row, col) && qr.isDark(row, col);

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
  const art = !logo ? "" : logoKind === "image" && image ? imageArt(logo, image) : nLogoArt(logo);
  const defs = dotGradient(style) + (logo && logoKind === "nextap" ? nLogoGradients() : "");
  const xlink = logo && logoKind === "image" ? ' xmlns:xlink="http://www.w3.org/1999/xlink"' : "";
  return `<svg xmlns="http://www.w3.org/2000/svg"${xlink} viewBox="0 0 ${side} ${side}"><defs>${defs}</defs>`
    + `<rect width="${side}" height="${side}" fill="#fff"/>`
    + `<path fill="url(#g)" fill-rule="evenodd" d="${eyes}"/>`
    + `<path fill="url(#g)" d="${dots}"/>${art}</svg>`;
}

/** One gradient per N path, in the artwork's own units, so each path keeps its gold gradient from the swarm source. */
function nLogoGradients(): string {
  return N_LOGO.paths.map((path, index) => {
    const { x1, y1, x2, y2, stops } = path.gradient;
    const stopTags = stops.map(([offset, color]) => `<stop offset="${offset}" stop-color="${color}"/>`).join("");
    return `<linearGradient id="n${index}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stopTags}</linearGradient>`;
  }).join("");
}

/** The N artwork centred on the code. In a square pad its width is the logo's modules; in a circle its corners touch the circle. */
function nLogoArt(logo: QrLogoPlacement): string {
  const fit = logo.circle ? Math.hypot(N_LOGO.width, N_LOGO.height) : N_LOGO.width;
  const scale = logo.size / fit;
  const width = N_LOGO.width * scale;
  const height = N_LOGO.height * scale;
  const middle = QUIET + logo.start + logo.pad / 2;
  const x = logo.circle ? middle - width / 2 : QUIET + logo.start + 1;
  const y = middle - height / 2;
  const paths = N_LOGO.paths.map((path, index) => `<path fill="url(#n${index})" d="${path.d}"/>`).join("");
  return `<g transform="translate(${num(x)} ${num(y)}) scale(${Number(scale.toPrecision(6))})">${paths}</g>`;
}

/** A raster logo fitted inside the logo's square (or the square inside its circle), keeping its aspect ratio. */
function imageArt(logo: QrLogoPlacement, image: QrLogoImage): string {
  const box = logo.circle ? logo.size / Math.SQRT2 : logo.size;
  const ratio = image.width / image.height;
  const width = ratio >= 1 ? box : box * ratio;
  const height = ratio >= 1 ? box / ratio : box;
  const middle = QUIET + logo.start + logo.pad / 2;
  const href = image.href.replace(/"/g, "");
  return `<image x="${num(middle - width / 2)}" y="${num(middle - height / 2)}" width="${num(width)}" height="${num(height)}" `
    + `preserveAspectRatio="xMidYMid meet" href="${href}" xlink:href="${href}"/>`;
}
