// Owns the style screen's colour grouping of the guest page's 38 styles (design docs/designs/onboarding-first-screens), the five colour
// circles' swatches, the "for you" row and the style search. Moods are the existing template groups (domain/site-templates.ts). Excludes
// the screen (steps/style.tsx) and the choice itself (chooseOwnerTemplate). Pure: no DOM, no network.
import { siteTemplate, siteTemplates, type SiteTemplateGroup } from "@/workers/phase1-foundation/src/domain/site-templates";

export const STYLE_COLOURS = ["red", "brown", "green", "blue", "black"] as const;
export type StyleColour = (typeof STYLE_COLOURS)[number];
export type StyleFilter = "forYou" | StyleColour;

/** The circles' own colours; the only colours this screen adds. */
export const SWATCHES: Record<StyleColour, string> = { red: "#a81930", brown: "#7a3d17", green: "#1d5a34", blue: "#2b49b8", black: "#141414" };
/** The "for you" circle: the five together. */
export const FOR_YOU_SWATCH = `conic-gradient(${STYLE_COLOURS.map((colour, index) => `${SWATCHES[colour]} ${index * 20}% ${(index + 1) * 20}%`).join(", ")})`;

const ids = (list: string) => list.split(" ");
export const COLOUR_STYLES: Record<StyleColour, readonly string[]> = {
  red: ids("classic velvet satori candycart bakesale doughy checker paprika crimson sweetshop cherrypink"),
  brown: ids("espresso crumbs honey chocorange records bunday"),
  green: ids("olive chefgreen ember garden sprout freshprep"),
  blue: ids("menublue plum sky cobalt grape softserve cookieblue"),
  black: ids("clay neon riot night streetyellow tangerine candy fiesta"),
};
export const MOODS: readonly SiteTemplateGroup[] = ["calm", "bold", "street", "bright"];

export const colourOf = (id: string): StyleColour => STYLE_COLOURS.find((colour) => COLOUR_STYLES[colour].includes(id)) ?? "red";

/** A colour's styles, one mood of them or all, in the moods' order. */
export const stylesIn = (colour: StyleColour, mood: SiteTemplateGroup | null = null): string[] =>
  MOODS.filter((group) => !mood || group === mood).flatMap((group) => COLOUR_STYLES[colour].filter((id) => siteTemplate(id).group === group));
/** The moods a colour has at least one style in. */
export const moodsIn = (colour: StyleColour): SiteTemplateGroup[] => MOODS.filter((mood) => stylesIn(colour, mood).length > 0);

const channels = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
const distance = (a: string, b: string) => channels(a).reduce((sum, value, index) => sum + (value - channels(b)[index]!) ** 2, 0);

export const FOR_YOU_COUNT = 5;
/** The suggested styles (closest to the logo first), filled to five with those nearest the closest one's main colour; with no suggestion, from classic. */
export function forYouStyles(suggested: readonly string[], closest: string | null): string[] {
  const known = new Set(siteTemplates.map((template) => template.id));
  const first = [...new Set([...(closest ? [closest] : []), ...suggested])].filter((id) => known.has(id));
  const from = first.length ? first : ["classic"];
  const main = siteTemplate(from[0]).colors.main;
  const near = siteTemplates.filter((template) => !from.includes(template.id)).sort((a, b) => distance(a.colors.main, main) - distance(b.colors.main, main)).map((template) => template.id);
  return [...from, ...near].slice(0, Math.max(FOR_YOU_COUNT, from.length));
}

const COLOUR_WORDS: Record<StyleColour, string> = {
  red: "red pink أحمر وردي بمبي", brown: "brown orange بني برتقالي", green: "green أخضر", blue: "blue purple أزرق بنفسجي موف", black: "black أسود",
};
const MOOD_WORDS: Record<SiteTemplateGroup, string> = {
  calm: "calm classic هادئ كلاسيكي", bold: "playful bold مرح جريء", street: "street poster شارع ملصق", bright: "bright مشرق",
};
const fold = (text: string) => text.toLowerCase().replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/[\u064B-\u065F\u0640]/g, "");

/** Styles whose name, colour words or mood words hold every typed word, in either language; nothing typed finds nothing. */
export function searchStyles(query: string): string[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return STYLE_COLOURS.flatMap((colour) => stylesIn(colour).filter((id) => {
    const template = siteTemplate(id);
    const text = fold(`${template.nameEn} ${COLOUR_WORDS[colour]} ${MOOD_WORDS[template.group]}`);
    return words.every((word) => text.includes(word));
  }));
}
