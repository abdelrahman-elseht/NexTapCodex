// Owns the guest site's 37 owner-approved visual templates and their copied font metadata.
// Converted from docs/mockups/guest-templates/data/templates-v2.json; rendering lives in profile-ui/site/site-template.ts.
// The template data itself is in site-templates-data-1.ts (templates 1 to 13), site-templates-data-2.ts (14 to 25) and site-templates-data-3.ts (26 to 37).
import { siteTemplatesPart1 } from "./site-templates-data-1";
import { siteTemplatesPart2 } from "./site-templates-data-2";
import { siteTemplatesPart3 } from "./site-templates-data-3";
import type { SiteTemplateBody } from "./site-template-body-fonts";
export type SiteTemplateGroup = "calm" | "bold" | "street" | "bright";
// The one trim line under the news band; the first five were the original templates', the last five came with the Dec 19 set.
export type SiteTemplateStrip = "stripes" | "checker" | "rule" | "ticket" | "tape" | "zigzag" | "scallop" | "wave" | "drip" | "dots";
// Design touches beyond the tokens: `caps` and `scriptFont` are flags (1), the radii are px; each omitted touch keeps the page's own value.
export interface SiteTemplateTouches { strip?: SiteTemplateStrip; caps?: 1; scriptFont?: 1; radiusCard?: number; radiusButton?: number; radiusTile?: number }
// Heading faces are content-hashed files in /profile-assets/fonts/templates/ (file names only, shared when two templates use the same bytes).
// `capRatio` is the heading face's cap height after `sizeAdjust`, relative to the page's own heading face.
export interface SiteTemplateLatinFont { file: string; sizeAdjust: number; ascent: number; descent: number; capRatio: number }
export interface SiteTemplate {
  id: string; group: SiteTemplateGroup;
  // English only in every language (owner decision): pickers and settings show it as it is.
  nameEn: string;
  colors: { main: string; onMain: string; page: string; accent: string; ink: string; muted: string };
  // Family of the body text (siteTemplateBodyFonts); null for classic, which keeps the page's own body fonts.
  body: SiteTemplateBody | null;
  // All CSS variables the template sets: palette, --ink-dark, --primary, --accent, the --g-* hero gradient and --tint-* shades, radii.
  tokens: Record<string, string>;
  touches: SiteTemplateTouches;
  latin: SiteTemplateLatinFont | null;
  // Null: the Arabic page has no heading face of its own, so all its Arabic text, headings too, is the body face (classic, and `candy` by owner decision).
  arabic: { file: string; sizeAdjust: number } | null;
  // The same Latin file again for buttons and labels, at its own size-adjust (10 templates); `uiPlain` keeps those labels in the page's plain face instead.
  ui?: { sizeAdjust: number; ascent: number; descent: number };
  uiPlain?: boolean;
  // Arabic pages: item names, prices, the table label, totals, buttons, badges and the café name use the page's plain body face, because the Arabic heading
  // face cannot be read at their size. Section headings keep it.
  arabicPlain?: boolean;
  // Welcome intro: `scale` shrinks the intro word (1 = unchanged) so it stays within 4.4 em; `digits` are the em offsets of the hundreds, tens and ones counting columns (null for classic).
  intro: { scale: number; digits: [number, number, number] | null };
  contrast: Record<string, number>;
}
export const siteTemplates: SiteTemplate[] = [...siteTemplatesPart1, ...siteTemplatesPart2, ...siteTemplatesPart3];
const classic = siteTemplates.find((item) => item.id === "classic")!;
export function siteTemplate(id?: string | null): SiteTemplate { return siteTemplates.find((item) => item.id === id) ?? classic; }
