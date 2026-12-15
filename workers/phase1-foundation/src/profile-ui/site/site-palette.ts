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
  const rgb = rgbOf(primary);
  const vars = [
    `--primary:${primary}`,
    `--accent:${accent}`,
    `--announcement:${hexOf(scale(rgb, 1.42))}`,
    `--g-deep:${triplet(scale(rgb, 0.8))}`,
    `--g-lift:${triplet(lighten(rgb, 0.03))}`,
    `--g-shade:${triplet(scale(rgb, 0.73))}`,
    `--g-base:${triplet(scale(rgb, 0.47))}`,
    `--g-sheen:${triplet(lighten(rgb, 0.33))}`,
  ].join(";");
  const css = "<style>[fill=\"#490F24\" i]{fill:var(--primary)}[stroke=\"#490F24\" i]{stroke:var(--primary)}"
    + "[fill=\"#D7AD58\" i]{fill:var(--accent)}[stroke=\"#D7AD58\" i]{stroke:var(--accent)}</style>";
  return { pageColor: primary, vars, css };
}
