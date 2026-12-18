// Owns the guest page's colours from the café's palette (owner OK 2026-12-15): the template is drawn in burgundy and gold
// (site.css tokens, site-page-color.ts); a café with another palette gets the same tokens overridden on the html tag
// (inline custom properties beat site.css's :root) and its icons recoloured by one small rule. A café on the default palette
// gets nothing extra, so its page is byte-for-byte as before. Excludes the waiter and free-item pages (their own :root rule)
// and the colour maths (domain/palette-colors.ts: derived tones, contrast pairs and the fix every palette goes through).
import { hexOf, isHexColor, qrStops, readablePalette, readableTokens, rgbOf, type Rgb } from "../../domain/palette-colors";
import { sitePageColor } from "./site-page-color";

export { contrastRatio } from "../../domain/palette-colors";

/** The template's own pair: the default palette (#491024 / #D7AD58) and site.css's --primary (#490f24) / --accent. */
const TEMPLATE_PRIMARIES = new Set(["#490f24", "#491024"]);
const TEMPLATE_ACCENT = "#d7ad58";

const triplet = (rgb: Rgb) => rgb.join(" ");

export interface SitePalette {
  /** The colour for the html background, the browser bar and the first paint. */
  pageColor: string;
  /** Custom properties for the html tag's style ("" on the template's own palette). */
  vars: string;
  /** One rule that recolours the template's burgundy and gold icons ("" on the template's own palette). */
  css: string;
  /**
   * The Wi-Fi QR's colours on the main colour (qrStops, accent and cream), for the box's data-qr: the swarm QR reads it
   * (gold-qr-swarm.js) and the page skips the stored gold SVG ("" on the template's own palette, which keeps the gold).
   */
  wifiQr: string;
}

const templatePalette: SitePalette = { pageColor: sitePageColor, vars: "", css: "", wifiQr: "" };

/**
 * The palette's primary takes --primary (headers, bars, buttons) and its secondary takes --accent (the gold lines, dots and
 * highlights), as the default palette pairs them. Every other burgundy tone of site.css (glass, announcement, dark ink,
 * tints, see-through shadows) is derived from the primary. A stored palette that misses a contrast pair is shown as its
 * nearest readable version (readablePalette); one that passes is shown exactly as stored.
 */
export function sitePalette(palette: { primary?: string | null; secondary?: string | null } | null | undefined): SitePalette {
  const primary = palette?.primary?.trim().toLowerCase() ?? "";
  const accent = palette?.secondary?.trim().toLowerCase() ?? "";
  if (!isHexColor(primary) || !isHexColor(accent)) return templatePalette;
  if (TEMPLATE_PRIMARIES.has(primary) && accent === TEMPLATE_ACCENT) return templatePalette;
  const readable = readablePalette(primary, accent);
  const t = readableTokens(rgbOf(readable.primary), rgbOf(readable.accent));
  const vars = [
    `--primary:${readable.primary}`,
    `--accent:${readable.accent}`,
    `--announcement:${hexOf(t.announcement)}`,
    `--g-deep:${triplet(t.gDeep)}`,
    `--g-lift:${triplet(t.gLift)}`,
    `--g-shade:${triplet(t.gShade)}`,
    `--g-base:${triplet(t.gBase)}`,
    `--g-sheen:${triplet(t.gSheen)}`,
    `--ink:${hexOf(t.ink)}`,
    `--ink-dark:${hexOf(t.inkDark)}`,
    // the dark tints over the hero and card photos and under the offer text (site.css --tint-*)
    `--tint-deep:${triplet(t.tint)}`,
    `--tint-panel:${triplet(t.panel)}`,
    `--tint-hero:${triplet(t.heroTint)}`,
    `--tint-shade:${triplet(t.shade)}`,
  ].join(";");
  const css = "<style>[fill=\"#490F24\" i]{fill:var(--primary)}[stroke=\"#490F24\" i]{stroke:var(--primary)}"
    + "[fill=\"#D7AD58\" i]{fill:var(--accent)}[stroke=\"#D7AD58\" i]{stroke:var(--accent)}"
    // the menu card's plus (catalog.js) is drawn in the template's dark ink
    + "[stroke=\"#2D0917\" i]{stroke:var(--ink)}"
    // the bottom bar's raised bubble draws its own gold and wine, so it follows the palette too
    + ".tab-bubble circle{fill:var(--accent)}.tab-bubble g{stroke:var(--primary)}</style>";
  return { pageColor: readable.primary, vars, css, wifiQr: qrStops(readable.primary, readable.accent, "main")?.join(",") ?? "" };
}
