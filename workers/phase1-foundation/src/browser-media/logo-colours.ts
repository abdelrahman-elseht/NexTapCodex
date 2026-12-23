// Owns reading a logo's dominant colours from its pixels (owner request 2026-12-20, colour-first template choice): pure, no DOM, no model, no clock, so
// it runs the same in a unit test and in the owner's browser (logo-colours-canvas.ts draws the image and hands the pixels here). The result is
// `#rrggbb` strings, most dominant first, at most 6: the `logoColors` of the owner brand route (onboarding/brand.ts). Excludes ranking templates
// (onboarding/template-rank.ts) and the server's own reading of a logo through the decision model (onboarding/logo-colours.ts).
//
// Method (deterministic: the same pixels always give the same list).
//   1. Pixels with alpha under ALPHA_MIN are ignored (a transparent logo background is no colour).
//   2. Each remaining pixel goes into a bin of a coarse OKLab grid (L step 0.08, a and b step 0.05), so equal steps look about equally different.
//   3. Bins are merged greedily, heaviest first, into the first cluster whose centre is within MERGE_DISTANCE (OKLab); a cluster's colour is the mean sRGB of
//      its heaviest bin (a true colour of the logo, not a blend of two neighbours).
//   4. The background: when most border pixels are opaque and one cluster holds most of them, and that cluster is near-white or near-black (a plain page behind
//      the logo), the cluster is dropped. A coloured tile (white text on a brand-colour square) keeps its colour; so does a near-white or near-black
//      colour that is not the border majority. If nothing else is left (a one-colour image) the background colour itself is returned.
//   5. Clusters under MIN_SHARE of the kept pixels (anti-aliasing fringes) are dropped; the rest are sorted by pixel count, ties by first appearance, top 6.
import { rgbToOklab, type Oklab } from "../onboarding/template-rank";

export const LOGO_COLOUR_MAX = 6;
/** Pixels with less alpha than this are transparent enough to ignore. */
export const ALPHA_MIN = 128;
/** The longest side the canvas wrapper draws the logo at; the quantiser itself accepts any size. */
export const LOGO_SAMPLE_SIDE = 64;
export const MERGE_DISTANCE = 0.07;
export const MIN_SHARE = 0.02;
const L_STEP = 0.08, AB_STEP = 0.05;
/** A near-white or near-black colour has little chroma and an extreme lightness. */
const NEUTRAL_CHROMA = 0.04, NEAR_WHITE = 0.9, NEAR_BLACK = 0.2;

export interface PixelGrid { data: ArrayLike<number>; width: number; height: number }
interface Bin { count: number; border: number; red: number; green: number; blue: number; lab: Oklab }
interface Cluster { count: number; border: number; lab: Oklab; hex: string; first: number }

const hex2 = (value: number) => Math.round(Math.min(255, Math.max(0, value))).toString(16).padStart(2, "0");
const distance = (a: Oklab, b: Oklab) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const isNeutralExtreme = ([l, a, b]: Oklab) => Math.hypot(a, b) <= NEUTRAL_CHROMA && (l >= NEAR_WHITE || l <= NEAR_BLACK);

/** The dominant colours of RGBA pixels (row by row, 4 numbers each: red, green, blue, alpha; 0 to 255), most dominant first. Empty when no pixel is visible or the grid is not valid. */
export function dominantLogoColours(pixels: PixelGrid, limit = LOGO_COLOUR_MAX): string[] {
  const { data, width, height } = pixels;
  if (!(width > 0 && height > 0) || data.length < width * height * 4) return [];
  const bins = new Map<string, Bin & { first: number }>();
  let visible = 0, borderPixels = 0, borderVisible = 0;
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const at = (y * width + x) * 4;
    const onBorder = x === 0 || y === 0 || x === width - 1 || y === height - 1;
    if (onBorder) borderPixels += 1;
    if ((data[at + 3] ?? 0) < ALPHA_MIN) continue;
    const red = data[at] ?? 0, green = data[at + 1] ?? 0, blue = data[at + 2] ?? 0;
    visible += 1;
    if (onBorder) borderVisible += 1;
    const lab = rgbToOklab(red, green, blue);
    const key = `${Math.round(lab[0] / L_STEP)}|${Math.round(lab[1] / AB_STEP)}|${Math.round(lab[2] / AB_STEP)}`;
    const bin = bins.get(key) ?? { count: 0, border: 0, red: 0, green: 0, blue: 0, lab, first: bins.size };
    bin.count += 1; bin.red += red; bin.green += green; bin.blue += blue;
    if (onBorder) bin.border += 1;
    bins.set(key, bin);
  }
  if (!visible) return [];

  const clusters: Cluster[] = [];
  for (const bin of [...bins.values()].sort((a, b) => b.count - a.count || a.first - b.first)) {
    const near = clusters.find((cluster) => distance(cluster.lab, bin.lab) <= MERGE_DISTANCE);
    if (near) { near.count += bin.count; near.border += bin.border; continue; }
    clusters.push({ count: bin.count, border: bin.border, first: bin.first, lab: rgbToOklab(bin.red / bin.count, bin.green / bin.count, bin.blue / bin.count),
      hex: `#${hex2(bin.red / bin.count)}${hex2(bin.green / bin.count)}${hex2(bin.blue / bin.count)}` });
  }

  const background = borderVisible * 2 > borderPixels
    ? clusters.reduce<Cluster | null>((best, cluster) => (!best || cluster.border > best.border ? cluster : best), null) : null;
  const dropBackground = background !== null && background.border * 2 > borderVisible && isNeutralExtreme(background.lab);
  const kept = clusters.filter((cluster) => !(dropBackground && cluster === background));
  const keptPixels = kept.reduce((sum, cluster) => sum + cluster.count, 0);
  const order = (a: Cluster, b: Cluster) => b.count - a.count || a.first - b.first;
  const real = kept.filter((cluster) => cluster.count >= keptPixels * MIN_SHARE).sort(order);
  const pool = real.length ? real : kept.sort(order); // a busy image where no cluster reaches MIN_SHARE still gives its biggest ones
  if (pool.length) return pool.slice(0, Math.min(limit, LOGO_COLOUR_MAX)).map((cluster) => cluster.hex);
  return dropBackground && background ? [background.hex] : [];
}
