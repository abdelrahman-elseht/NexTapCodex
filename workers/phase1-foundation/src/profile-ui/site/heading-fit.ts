// Owns the size of the guest page's big words (owner, Dec 29): the name on top, each section's title and the name across the footer are
// fitted to the 390px page when it is published, from the letter widths measured once per heading face (heading-widths-data.ts), so no
// phone measures text and nothing jumps when a font arrives. Pure. Excludes the markup (site-profile-top.ts, site-profile-bands.ts,
// site-profile-frame.ts) and the look (site.css). Map: textWidth, fitName, fitTitle, footerLines.
import { siteTemplate } from "../../domain/site-templates";
import { headingFaces, headingWidthTables } from "./heading-widths-data";
import type { SiteCopyLanguage } from "./site-copy";

/** Whose letters: the page's template and language. */
export interface HeadingFace { template: string; language: SiteCopyLanguage }
export const headingFace = (language: string | undefined, template = "classic"): HeadingFace => ({ template, language: language === "ar" ? "ar" : "en" });

const ARABIC = 95, JOINED = 43, DIGITS = ARABIC + 4 * JOINED;
const ends = "اآأإدذرزوؤةىء";
const isLetter = (char: string | undefined) => char !== undefined && char >= "\u0621" && char <= "\u064A" && char !== "\u0640";
const at = (table: string, index: number) => { const code = table.charCodeAt(index); return (code - (code < 63 ? 33 : 34)) / 50; };   // no "?" in a table

/** The width of `text` in ems of its face, before any letter spacing. A letter the table does not hold counts as a wide one. */
export function textWidth(text: string, face: HeadingFace, footer = false): number {
  const table = headingWidthTables[headingFaces[siteTemplate(face.template).id]![face.language][footer ? 1 : 0]]!;
  // é is as wide as e; Arabic marks take no room of their own
  const chars = [...text.normalize("NFKD").replace(/[\u0300-\u036f\u064b-\u065f\u0670]/g, "")];
  let width = 0, joined = false;
  for (let i = 0; i < chars.length; i += 1) {
    const char = chars[i]!, code = char.codePointAt(0)!;
    if (code >= 32 && code < 127) { width += at(table, code - 32); joined = false; continue; }
    if (table.length <= ARABIC) { width += 0.62; continue; }
    if (code >= 0x660 && code <= 0x669) { width += at(table, DIGITS + code - 0x660); joined = false; continue; }
    if (!isLetter(char)) { width += code === 0x640 ? 0.2 : 0.8; joined = code === 0x640; continue; }
    const lamAlef = char === "ل" && "اآأإ".includes(chars[i + 1] ?? "?");
    if (lamAlef) i += 1;
    const on = !lamAlef && !ends.includes(char) && (isLetter(chars[i + 1]) || chars[i + 1] === "\u0640") && chars[i + 1] !== "ء";
    width += at(table, ARABIC + 4 * (lamAlef ? JOINED - 1 : code - 0x621) + (joined ? (on ? 2 : 3) : on ? 1 : 0));
    joined = on;
  }
  return width;
}

/** How closely big Latin letters are set, in em: site.css's --pull. Arabic letters are never moved: they join. */
const pull = (face: HeadingFace) => face.language === "ar" ? 0 : siteTemplate(face.template).latin ? -0.02 : -0.05;
/** A template with capitals writes its big words in capitals (English pages only). */
const written = (text: string, face: HeadingFace) => face.language === "en" && siteTemplate(face.template).touches.caps ? text.toUpperCase() : text;
const lineWidth = (text: string, face: HeadingFace) => textWidth(written(text, face), face) + [...text].length * pull(face);
/** Names are laid out a little under the room they have: the widths are rounded and kerning is not counted. */
const SAFE = 0.985;
const px = (size: number) => Math.floor(size * 10) / 10;

export interface NameFit { size: number; lines: string[] }

/** The name on top: on one to three lines, whichever lets it be the largest within 360px and the room above the photo. */
export function fitName(name: string, face: HeadingFace): NameFit {
  const words = name.trim().split(/\s+/).filter(Boolean), arabic = face.language === "ar";
  const lineHeight = arabic ? 1.2 : 0.9, most = arabic ? 78 : 84, room = arabic ? 196 : 178;
  let best: NameFit = { size: 0, lines: words };
  const tryLines = (lines: string[]) => {
    const size = Math.min(most, (360 * SAFE) / Math.max(...lines.map((line) => lineWidth(line, face)), 0.1), room / (lines.length * lineHeight));
    if (size > best.size + 1) best = { size, lines };
  };
  const join = (from: number, to?: number) => words.slice(from, to).join(" ");
  if (words.length) tryLines([join(0)]);
  for (let i = 1; i < words.length; i += 1) {
    tryLines([join(0, i), join(i)]);
    for (let j = i + 1; j < words.length; j += 1) tryLines([join(0, i), join(i, j), join(j)]);
  }
  return { size: Math.max(20, px(best.size)), lines: best.lines };
}

/** A section's title: as large as its room allows, up to `most`; one that would come out small goes on two lines instead. */
export function fitTitle(title: string, face: HeadingFace, room = 358, most?: number): { size: number; wraps: boolean } {
  const arabic = face.language === "ar", cap = most ?? (arabic ? 66 : 76), words = title.trim().split(/\s+/).filter(Boolean);
  const size = Math.min(cap, (room * SAFE) / Math.max(lineWidth(title.trim(), face), 0.1));
  if (size >= 44 || words.length < 2 || most !== undefined) return { size: px(size), wraps: false };
  // a whole sentence for a title stays within about three lines
  const three = Math.max(28, (room * 2.5) / Math.max(lineWidth(title.trim(), face), 0.1));
  return { size: px(Math.min(52, three, (room * SAFE) / Math.max(...words.map((word) => lineWidth(word, face))))), wraps: true };
}

export interface FooterLine { text: string; width: number }

/** The name across the footer: one or two words share one line, a longer name takes the two most even lines. `width` is in ems, for the
 * line's drawing box; the browser then sets the line to the exact width (textLength). */
export function footerLines(word: string, face: HeadingFace): FooterLine[] {
  const words = word.trim().split(/\s+/).filter(Boolean);
  const wide = (text: string) => textWidth(text, face, true);
  let lines = [words.join(" ")];
  if (words.length > 2) {
    const cuts = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")]);
    lines = cuts.sort((a, b) => Math.max(...a.map(wide)) - Math.max(...b.map(wide)))[0]!;
  }
  return lines.filter(Boolean).map((text) => ({ text, width: Math.max(0.3, wide(text)) }));
}
