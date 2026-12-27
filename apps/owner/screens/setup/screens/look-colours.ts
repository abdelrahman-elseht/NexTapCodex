// Owns the colour rules of the "look" screen: the colours of the café's own posts, read from the pixels of its screenshots
// without the social app's own white, black, grey and button colours; the few colours offered as dots; and the page styles
// nearest a colour. A colour never repaints a style: it picks which styles are shown. Pure: no DOM, no network, no AI.
import { dominantLogoColours, type PixelGrid } from "@/workers/phase1-foundation/src/browser-media/logo-colours";
import { hexToOklab, oklabDistance, rankTemplatesByColour, rgbToOklab } from "@/workers/phase1-foundation/src/onboarding/template-rank";
import { siteTemplates } from "@/workers/phase1-foundation/src/domain/site-templates";
import { forYouStyles } from "../../onboarding/style-colours";

/** Buttons and links of the social apps themselves. */
const APP_COLOURS = ["#0095f6", "#3897f0", "#1877f2", "#0866ff", "#00376b", "#25d366", "#fe2c55"].map((hex) => hexToOklab(hex)!);
const NEAR_APP = 0.06;
/** Less chroma than this is the app's page, its text or its dark mode, not a colour of the café. */
const GREY_CHROMA = 0.022;
/** The phone's status bar and the app's header, and its bottom bar. */
const CUT_TOP = 0.07;
const CUT_BOTTOM = 0.09;
/** Two colours nearer than this look like one dot twice. */
const SAME = 0.1;
const BLEND = 0.04;
/** Screenshots with less colour than this share of their pixels have no colour worth offering. */
const MIN_COLOURED = 0.02;

/** Colours that differ to the eye, in the order given. */
export function distinct(colours: readonly string[], limit: number): string[] {
  const kept: string[] = [];
  for (const colour of colours) {
    const point = hexToOklab(colour);
    if (!point || kept.some((other) => oklabDistance(point, hexToOklab(other)!) < SAME)) continue;
    kept.push(colour);
    if (kept.length === limit) break;
  }
  return kept;
}

/** The main colours of the pictures in screenshots, at most three. Each sample is one screenshot, all of one width. */
export function postColoursOf(samples: readonly PixelGrid[]): string[] {
  const width = samples[0]?.width ?? 0;
  if (!width) return [];
  const rows: number[] = [];
  let coloured = 0;
  let looked = 0;
  for (const sample of samples) {
    if (sample.width !== width) continue;
    for (let y = Math.floor(sample.height * CUT_TOP); y < Math.ceil(sample.height * (1 - CUT_BOTTOM)); y += 1) {
      for (let x = 0; x < width; x += 1) {
        const at = (y * width + x) * 4;
        const red = sample.data[at] ?? 0, green = sample.data[at + 1] ?? 0, blue = sample.data[at + 2] ?? 0;
        const point = rgbToOklab(red, green, blue);
        const own = Math.hypot(point[1], point[2]) >= GREY_CHROMA && !APP_COLOURS.some((colour) => oklabDistance(colour, point) < NEAR_APP);
        looked += 1;
        if (own) coloured += 1;
        rows.push(red, green, blue, own ? 255 : 0);
      }
    }
  }
  if (!looked || coloured < looked * MIN_COLOURED) return [];
  return distinct(dominantLogoColours({ data: rows, width, height: rows.length / 4 / width }), 3);
}

export type Dot = { key: string; colours: string[] };

/** Whether a colour is only the soft edge between two others: it lies on the line from one to the other. */
function isBlend(colour: string, one: string, other: string): boolean {
  const [c, a, b] = [colour, one, other].map((hex) => hexToOklab(hex)!);
  return oklabDistance(c!, a!) + oklabDistance(c!, b!) - oklabDistance(a!, b!) < BLEND;
}

/** The logo's dots: its two main colours together, then each further one; a one-colour logo has one dot. */
export function logoDots(logo: readonly string[]): Dot[] {
  const [first, second, ...rest] = distinct(logo, 6);
  const third = second ? rest.find((colour) => !isBlend(colour, first!, second)) : undefined;
  if (!first) return [];
  if (!second) return [{ key: "logo-0", colours: [first] }];
  return [{ key: "logo-0", colours: [first, second] }, { key: "logo-1", colours: [second] }, ...(third ? [{ key: "logo-2", colours: [third] }] : [])];
}

export const postDots = (posts: readonly string[]): Dot[] => posts.slice(0, 3).map((colour, index) => ({ key: `post-${index}`, colours: [colour] }));

/** "Any other colour". */
export const OTHER_COLOURS = [
  { hex: "#aa1f2e", en: "Red", ar: "أحمر" }, { hex: "#7a3b16", en: "Brown", ar: "بني" }, { hex: "#343d1f", en: "Olive", ar: "زيتوني" },
  { hex: "#0b3b32", en: "Dark green", ar: "أخضر غامق" }, { hex: "#1f3db8", en: "Blue", ar: "أزرق" }, { hex: "#1e1d1b", en: "Black", ar: "أسود" },
  { hex: "#c2477a", en: "Pink", ar: "وردي" },
] as const;

export const SHOWN = 5;
const nearest = (colours: readonly string[], limit: number) => rankTemplatesByColour(colours, siteTemplates, limit).map((entry) => entry.id);

/** The styles shown after a colour is pressed. */
export const stylesNear = (colours: readonly string[]): string[] => nearest(colours, SHOWN);

/** The styles shown before any press: what the reader suggested, then those nearest the logo's and the posts' colours. */
export function firstStyles(input: { suggested: readonly string[]; closest: string | null; logo: readonly string[]; posts: readonly string[] }): string[] {
  const known = new Set(siteTemplates.map((template) => template.id));
  const suggested = [...(input.closest ? [input.closest] : []), ...input.suggested];
  const logo = input.logo.length ? nearest(distinct(input.logo, 2), suggested.length ? 2 : 3) : [];
  const posts = input.posts.length ? nearest(input.posts, 2) : [];
  const list = [...new Set([...suggested, ...logo, ...posts])].filter((id) => known.has(id));
  if (!list.length) return forYouStyles([], null);
  const more = input.logo.length || input.posts.length ? nearest(input.logo.length ? input.logo : input.posts, SHOWN * 2) : forYouStyles(list, null);
  return [...new Set([...list, ...more])].slice(0, Math.max(SHOWN, Math.min(list.length, SHOWN + 2)));
}
