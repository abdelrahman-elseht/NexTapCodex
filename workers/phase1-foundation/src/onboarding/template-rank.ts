// Owns the colour-first template ranking of the brand assistant (owner request 2026-12-20): the logo's dominant colours are compared with every guest
// page template's own colours, deterministically and with no model, and the closest few are the candidates the decision model later picks the mood from
// (brand.ts). Pure: no D1, no model, no clock. Excludes extracting colours from an image (the caller hands them over as #rrggbb) and the choice of the three
// options shown to the owner (template-choice.ts).
//
// Metric. Colours are compared as OKLab points (sRGB, gamma removed, then Björn Ottosson's matrices), distance = Euclidean in OKLab, so equal distances look
// about equally different. A logo palette is a list of colours from most to least dominant; its colour at position i weighs 1/(i+1), normalised to 1.
// A template has three colours that carry its look, weighed MAIN 0.4, ACCENT 0.4 and PAGE 0.2 (ink, muted and onMain follow from those and are ignored).
// The score is the mean of two directions, lower is closer:
//   cover = sum over logo colours of weight x (distance to the nearest template colour, x PAGE_MISMATCH when that colour is the page colour): is every logo colour
//           found in the template? A logo colour that only resembles the page background is a weaker match than one that resembles the main colour or accent.
//   fit   = sum over template colours of role weight x distance to the nearest logo colour: does the template bring colours the logo does not have?
// Ties keep the catalog order.
import type { SiteTemplate } from "../domain/site-templates";

export type Oklab = readonly [number, number, number];
export type TemplateColours = Pick<SiteTemplate, "id" | "colors">;
export interface RankedTemplate { id: string; score: number }

export const ROLE_WEIGHTS = { main: 0.4, accent: 0.4, page: 0.2 } as const;
/** Multiplier on a logo colour's distance when its nearest template colour is the page colour (see `cover` above). */
export const PAGE_MISMATCH = 1.5;
export const MAX_LOGO_COLOURS = 6;
const HEX = /^#?([0-9a-f]{6})$/i;

const linear = (channel: number): number => { const value = channel / 255; return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4; };

/** An sRGB colour (channels 0 to 255) as an OKLab point. */
export function rgbToOklab(red: number, green: number, blue: number): Oklab {
  const r = linear(red), g = linear(green), b = linear(blue);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

/** `#rrggbb` (the `#` optional) as an OKLab point, or null when it is not a six-digit hex colour. */
export function hexToOklab(hex: string): Oklab | null {
  const match = HEX.exec(hex.trim());
  if (!match) return null;
  const value = parseInt(match[1]!, 16);
  return rgbToOklab((value >> 16) & 255, (value >> 8) & 255, value & 255);
}

export const oklabDistance = (a: Oklab, b: Oklab): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The usable colours of a logo palette: valid hex only, normalised to `#rrggbb` lower case, no duplicates, at most MAX_LOGO_COLOURS, order kept (dominant first). */
export function cleanLogoColours(colours: readonly string[] | undefined): string[] {
  const kept: string[] = [];
  for (const colour of colours ?? []) {
    const match = HEX.exec(String(colour).trim());
    const hex = match ? `#${match[1]!.toLowerCase()}` : null;
    if (hex && !kept.includes(hex)) kept.push(hex);
  }
  return kept.slice(0, MAX_LOGO_COLOURS);
}

/** One template's distance to the logo palette (see the file header); null when the palette or the template has no usable colour. */
export function templateScore(logo: readonly string[], template: TemplateColours): number | null {
  const points = cleanLogoColours(logo).flatMap((hex, index) => { const point = hexToOklab(hex); return point ? [{ point, weight: 1 / (index + 1) }] : []; });
  const roles = (Object.keys(ROLE_WEIGHTS) as Array<keyof typeof ROLE_WEIGHTS>).flatMap((role) => { const point = hexToOklab(template.colors[role]); return point ? [{ role, point }] : []; });
  if (!points.length || !roles.length) return null;
  const total = points.reduce((sum, entry) => sum + entry.weight, 0);
  const cover = points.reduce((sum, entry) => {
    const nearest = Math.min(...roles.map((role) => oklabDistance(entry.point, role.point) * (role.role === "page" ? PAGE_MISMATCH : 1)));
    return sum + (entry.weight / total) * nearest;
  }, 0);
  const fit = roles.reduce((sum, role) => sum + ROLE_WEIGHTS[role.role] * Math.min(...points.map((entry) => oklabDistance(role.point, entry.point))), 0);
  return (cover + fit) / 2;
}

/** The templates closest to the logo palette first (all of them, or the first `limit`); empty when the palette has no usable colour. */
export function rankTemplatesByColour(logo: readonly string[], templates: readonly TemplateColours[], limit = templates.length): RankedTemplate[] {
  const scored = templates.flatMap((template, index) => { const score = templateScore(logo, template); return score === null ? [] : [{ id: template.id, score, index }]; });
  return scored.sort((a, b) => a.score - b.score || a.index - b.index).slice(0, limit).map(({ id, score }) => ({ id, score }));
}
