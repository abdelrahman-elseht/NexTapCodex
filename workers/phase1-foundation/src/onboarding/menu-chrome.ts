// Owns dropping what a menu screenshot shows that is not a menu item, from the rows the vision model returned (pure, no model): the phone's
// status bar (time, battery, network), a viewer's page counter ("11 of 20"), its "Ask Gemini" bar, Instagram's buttons and highlight labels,
// rows with no name or a name of only digits and symbols, and the red "NEW" badge fused onto the first letters of a name (stripped; the item
// stays). A chrome label is dropped only when the row prints no price: an item always has one, so a priced row is never chrome. Excludes
// repeats and section headings read as rows (menu-dedupe.ts) and the model call (bot/openrouter.ts).
import { digits } from "./import-rows";
import type { RawMenuRow } from "./models";

export type ChromeReason = "chrome" | "no_name" | "not_a_name";
export interface DroppedRow { name: string; reason: ChromeReason | "repeat" | "heading" }

const STATUS_TOKEN = /^(?:\d{1,2}[:.]\d{2}(?:[ap]m)?|\d{1,3}%|[2-5]g|lte|wi-?fi|battery|charging|[ap]m)$/i;
const COUNTER = /^\d{1,3}\s*(?:of|\/|من)\s*\d{1,3}$/i;
const ASK = /^ask\s+(?:gemini|ai|chatgpt|claude|copilot|meta ai|google|about this\b.*)$/i;
/** Whole names (folded to lower case, marks removed) of the buttons and labels of a social app or image viewer. */
const LABELS = new Set(["follow", "following", "followers", "message", "messages", "edit profile", "share profile", "view insights", "professional dashboard", "promotions",
  "contact", "email", "call", "directions", "book now", "posts", "reels", "tagged", "highlights", "story", "stories", "add to story", "new", "instagram", "gemini",
  "menu", "offers", "reviews", "branches", "share", "save", "done", "cancel", "back", "close", "search", "more", "see all", "translate", "search with google lens", "lens",
  "متابعة", "متابعه", "رسالة", "تعديل الملف الشخصي", "مشاركة الملف الشخصي", "منشورات", "ريلز", "القصص"]);
/** The fold the labels are compared in: letters and digits only, one space between words. */
const labelKey = (name: string) => name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** "NEW" before a place or a person ("NEW YORK", "NEWCASTLE", "NEWPORT") is part of the name, not a badge; fused words are matched more widely because a badge sits on the first letter. */
const PLACE = /^(?:york|zealand|orleans|delhi|jersey|england|mexico|hampshire|castle|haven)\b/i;
const FUSED_PLACE = /^(?:york|zealand|orleans|delhi|jersey|england|mexico|hampshire|castle|haven|port|ark|ton|town|man|s)\b/i;

const isStatus = (name: string) => {
  const tokens = name.trim().split(/\s+/);
  return tokens.some((token) => STATUS_TOKEN.test(token)) && tokens.every((token) => STATUS_TOKEN.test(token) || !/[\p{L}\p{N}]/u.test(token));
};
const isChrome = (name: string): boolean => {
  const plain = digits(name).trim();
  return isStatus(plain) || COUNTER.test(plain) || ASK.test(plain) || LABELS.has(labelKey(plain));
};

/** A name without the "NEW" badge read onto it: the capitals "NEW" (fused or apart) or "جديد" before a name that goes on. A mixed-case "New Potatoes" is an item. */
export function stripNewBadge(name: string): string {
  const english = /^NEW(\s*[!:.\-–—]+\s*|\s+|(?=[A-Z]))(?=\S)/.exec(name);
  if (english) {
    const rest = name.slice(english[0].length).trim();
    const fused = english[1] === "";
    return /\p{L}/u.test(rest) && !(fused ? FUSED_PLACE : PLACE).test(rest) ? rest : name;
  }
  const arabic = /^جديد\s+(?=\S)/.exec(name);
  return arabic ? name.slice(arabic[0].length).trim() : name;
}

type Field = "nameEn" | "nameAr";
const FIELDS: readonly Field[] = ["nameEn", "nameAr"];

/**
 * The rows with the chrome taken out. A name of only digits and symbols, or (on a row with no price) a status bar, counter, viewer or Instagram
 * label, is not a name: when no name remains the row is dropped and named in `dropped` with the reason; when the other language's name is
 * fine the row stays without the bad one. The badge is stripped from the names that stay.
 */
export function dropChrome<T extends { row: RawMenuRow }>(entries: readonly T[]): { kept: T[]; dropped: DroppedRow[] } {
  const kept: T[] = [], dropped: DroppedRow[] = [];
  for (const entry of entries) {
    const priced = entry.row.priceMinor !== undefined || Boolean(entry.row.sizes?.length);
    const row: RawMenuRow = { ...entry.row };
    let reason: ChromeReason = "no_name";
    for (const field of FIELDS) {
      const name = row[field]?.replace(/\s+/g, " ").trim();
      if (!name) { delete row[field]; continue; }
      if (!priced && isChrome(name)) { reason = "chrome"; delete row[field]; continue; }
      const clean = stripNewBadge(name);
      if (!/\p{L}/u.test(clean)) { if (reason === "no_name") reason = "not_a_name"; delete row[field]; continue; }
      row[field] = clean;
    }
    if (row.nameEn || row.nameAr) kept.push(row.nameEn === entry.row.nameEn && row.nameAr === entry.row.nameAr ? entry : { ...entry, row });
    else dropped.push({ name: entry.row.nameEn ?? entry.row.nameAr ?? "", reason });
  }
  return { kept, dropped };
}
