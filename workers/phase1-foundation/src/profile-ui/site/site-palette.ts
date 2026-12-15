// Owns the guest page's colours from the café's palette (owner OK 2026-12-15): the template is drawn in burgundy and gold
// (site.css tokens, site-page-color.ts); a café with another palette gets the same tokens overridden on the html tag
// (inline custom properties beat site.css's :root) and its icons recoloured by one small rule. A café on the default palette
// gets nothing extra, so its page is byte-for-byte as before. Excludes the waiter and free-item pages (their own :root rule).
import { sitePageColor } from "./site-page-color";

/** The template's own pair: the default palette (#491024 / #D7AD58) and site.css's --primary (#490f24) / --accent. */
const TEMPLATE_PRIMARIES = new Set(["#490f24", "#491024"]);
const TEMPLATE_ACCENT = "#d7ad58";
const HEX = /^#[0-9a-f]{6}$/i;

type Rgb = [number, number, number];
const rgbOf = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const clamp = (value: number) => Math.max(0, Math.min(255, Math.round(value)));
/** Scales towards black (factor < 1) or brightens (factor > 1). */
const scale = (rgb: Rgb, factor: number): Rgb => rgb.map((c) => clamp(c * factor)) as Rgb;
/** Mixes towards white by share. */
const lighten = (rgb: Rgb, share: number): Rgb => rgb.map((c) => clamp(c + (255 - c) * share)) as Rgb;
const triplet = (rgb: Rgb) => rgb.join(" ");
const hexOf = (rgb: Rgb) => "#" + rgb.map((c) => c.toString(16).padStart(2, "0")).join("");

/** WCAG contrast ratio of two colours. */
const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrastRatio = (a: Rgb, b: Rgb) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m) as [number, number]; return (x + 0.05) / (y + 0.05); };
/** site.css --white: the page's paper and the cream text on bars. */
const PAPER: Rgb = [0xf8, 0xf4, 0xec];
const TEXT_CONTRAST = 4.5;
/** Darkens a colour in small steps until it reads at 4.5:1 against every given colour (or 30 steps pass). */
const darkUntilReadable = (rgb: Rgb, against: Rgb[]): Rgb => {
  let out = rgb;
  for (let step = 0; step < 30 && against.some((other) => contrastRatio(out, other) < TEXT_CONTRAST); step += 1) out = scale(out, 0.95);
  return out;
};

export interface SitePalette {
  /** The colour for the html background, the browser bar and the first paint. */
  pageColor: string;
  /** Custom properties for the html tag's style ("" on the template's own palette). */
  vars: string;
  /** One rule that recolours the template's burgundy and gold icons ("" on the template's own palette). */
  css: string;
}

const templatePalette: SitePalette = { pageColor: sitePageColor, vars: "", css: "" };

/**
 * The palette's primary takes --primary (headers, bars, buttons) and its secondary takes --accent (the gold lines, dots and
 * highlights), as the default palette pairs them. The burgundy glass and the announcement shade are derived from the
 * primary in the same proportions as the template's (they are literal tones in site.css, see its Tokens comment).
 */
export function sitePalette(palette: { primary?: string | null; secondary?: string | null } | null | undefined): SitePalette {
  const primary = palette?.primary?.trim().toLowerCase() ?? "";
  const accent = palette?.secondary?.trim().toLowerCase() ?? "";
  if (!HEX.test(primary) || !HEX.test(accent)) return templatePalette;
  if (TEMPLATE_PRIMARIES.has(primary) && accent === TEMPLATE_ACCENT) return templatePalette;
  // Text must read at 4.5:1 (e2e Dec 15: Terracotta's main on paper was 4.04 and its accent on main 2.85, Olive ink's 4.01):
  // the main colour darkens just enough for paper and accent text on it; palettes that already pass are left as they are.
  const rgb = darkUntilReadable(rgbOf(primary), [PAPER, rgbOf(accent)]);
  const main = hexOf(rgb);
  const vars = [
    `--primary:${main}`,
    `--accent:${accent}`,
    // cream text sits on the announcement bar (Terracotta's was 2.75)
    `--announcement:${hexOf(darkUntilReadable(scale(rgb, 1.42), [PAPER]))}`,
    `--g-deep:${triplet(scale(rgb, 0.8))}`,
    `--g-lift:${triplet(lighten(rgb, 0.03))}`,
    `--g-shade:${triplet(scale(rgb, 0.73))}`,
    `--g-base:${triplet(scale(rgb, 0.47))}`,
    `--g-sheen:${triplet(lighten(rgb, 0.33))}`,
    // the dark tints over the hero and card photos and under the offer text (site.css --tint-*; the template's are
    // about 0.45, 0.62 and 0.44 of its primary)
    `--tint-deep:${triplet(scale(rgb, 0.45))}`,
    `--tint-panel:${triplet(scale(rgb, 0.62))}`,
    `--tint-hero:${triplet(scale(rgb, 0.44))}`,
  ].join(";");
  const css = "<style>[fill=\"#490F24\" i]{fill:var(--primary)}[stroke=\"#490F24\" i]{stroke:var(--primary)}"
    + "[fill=\"#D7AD58\" i]{fill:var(--accent)}[stroke=\"#D7AD58\" i]{stroke:var(--accent)}"
    // the bottom bar's raised bubble draws its own gold and wine, so it follows the palette too
    + ".tab-bubble circle{fill:var(--accent)}.tab-bubble g{stroke:var(--primary)}</style>";
  return { pageColor: main, vars, css };
}
