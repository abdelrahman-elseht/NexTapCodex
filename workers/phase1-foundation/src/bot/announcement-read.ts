// Owns reading a message about announcements with patterns only, in Egyptian Arabic and English: whether it posts one (the words exactly as
// written), asks what there is or removes one, and until when. Dates and days are read by special-menu-read.ts. Pure. Excludes the steps
// (announcement.ts) and what the text model writes (announcement-words.ts).
import { shiftDay, weekdayOf } from "../domain/cafe-day";
import { normaliseName } from "./item-search";
import { COUNTS, plain } from "./number-words";
import type { AnnouncementDraft } from "./session";
import { plainDates, readDates, readDays, word } from "./special-menu-read";

/** An announcement with no end. */
export const UNTIL_REMOVED = "remove";
const NOUN = "(?:ال)?[اأإآ]علان(?:ات)?(?:ي|نا)?|announcements?";
const POLITE = "(?:(?:لو سمحت|من فضلك|ممكن|عايز(?:ة|ه|ين)?|عاوز(?:ة|ه|ين)?|محتاج(?:ة|ه)?|please|can you|i want to|i would like to|i'd like to)\\s+)*";
const POST = new RegExp(`^\\s*(${POLITE})((?:ن|[اأإآ])?(?:نز[ّ]?ل|حط|عمل|كتب|نشر|ضيف|ضف)(?:ي|لي|لنا|وا)?\\s+(?:لي\\s+)?|(?:post|add|put(?: up)?|make|create|publish|write)\\s+)?(?:an?\\s+|the\\s+|new\\s+)*(?:${NOUN})(?![\\p{L}\\p{M}])(\\s+(?:جديدة?|new))?(?:\\s+(?:على|علي|في)\\s+(?:ال)?صفح(?:ة|ه|تي|تنا)|\\s+on\\s+(?:my|the|our)\\s+page)?(.*)$`, "isu");
const SAYS = /^\s*(?:[:：\-–—،,.\n]+|(?:ب?[اأإ]ن|بيقول|يقول|مكتوب فيه|saying|that says|that)(?=[\s:]))\s*[:：]?\s*/iu;
const REMOVE = new RegExp(`^(?:(?:لو سمحت|من فضلك|ممكن|عايز(?:ه|ين)?|عاوز(?:ه|ين)?|please|can you|i want to) )*(?:[ان]?(?:شيل|مسح|حذف|وقف|لغي|نهي|خفي)(?:ي|لي|وا)?|remove|delete|stop|end|hide|take down) (?:(?:كل|the|my|this|all) )*(?:${NOUN})(?: (.*))?$`, "u");
const FILLER = new Set("ده دي دا بتاع بتاعه عن من علي الصفحه صفحتي القديم دلوقتي الي اللي this about from on the my page old now please".split(" "));
const ASKS = /(?:^| )(?:ايه|وريني|ورينا|قولي|هل|فيه|اعرف|اشوف|عندي|عندنا|show|what|which|list|see|any)(?= |$)/;
const SHOW_WORDS = new RegExp(`^(?:(?:لو سمحت|عايز(?:ه)?|عاوز(?:ه)?|ممكن|ايه|هي|هو|وريني|ورينا|قولي|هل|في|فيه|اعرف|اشوف|عندي|عندنا|اي|اللي|الي|شغاله?|موجوده?|دلوقتي|حاليا|علي|الصفحه|صفحتي|show|what|which|list|see|are|is|there|me|my|the|any|current|on|page|our|have|do|we|i|now|${NOUN})(?: |$))+$`);

export interface AnnouncementRead {
  act?: "post" | "show" | "remove" | undefined;
  words?: string | undefined;
  until?: string | undefined;
  /** To remove: the words that say which one. */
  which?: string[] | undefined;
}

const unquoted = (words: string) => words.trim().replace(/^(["'“«])([^"'“”«»]*)["'”»]$/u, "$2").trim();

/** What the message asks; empty when it is not plainly about an announcement. */
export function readAnnouncement(text: string, today: string): AnnouncementRead {
  const simple = normaliseName(text), remove = REMOVE.exec(simple);
  if (remove) return { act: "remove", which: (remove[1] ?? "").split(" ").filter((token) => token && !FILLER.has(token)) };
  if (SHOW_WORDS.test(simple) && (ASKS.test(simple) || new RegExp(`^(?:${NOUN})$`, "u").test(simple))) return { act: "show" };
  const [, polite, verb, fresh, rest = ""] = POST.exec(text) ?? [];
  const says = SAYS.exec(rest);
  if (!POST.test(text) || !(verb || says || ((polite || fresh) && !rest.trim()))) return {};
  if (says) return { act: "post", words: unquoted(rest.slice(says[0].length)) || undefined };
  // "إعلان لحد بكرة", and "إعلان لحد بكرة: ..." with the words after it
  const colon = rest.search(/[:：]/), until = readUntil(colon < 0 ? rest : rest.slice(0, colon), today);
  if (until) return { act: "post", until, words: colon < 0 ? undefined : unquoted(rest.slice(colon + 1)) || undefined };
  return { act: "post", words: unquoted(rest) || undefined };
}

const NO_END = word("(?:(?:لحد|لغايه) )?ما (?:انا )?[اهن]?(?:شيل|لغي|وقف|مسح)(?:ه|ها|و|وه)?|(?:لحد|لغايه) ما [اهن]?(?:شيل|لغي|وقف|مسح)(?:ه|ها|و|وه)?|دايما|علي طول|مفتوح|(?:من غير|بدون) (?:نهايه|ميعاد|وقت|تاريخ)|until (?:i )?remove(?:d)?(?: it)?|forever|always|no end(?: date)?");
const COUNT = Object.entries(COUNTS).filter(([name, count]) => count > 2 && name.length > 2).map(([name]) => name).join("|");
const FOR_DAYS = word(`(?:(?:لمده|for) )?(\\d{1,3}|${COUNT}) (?:ايام|يوم|days)`);
const TWO_DAYS = word("(?:لمده )?يومين"), WEEK = word("(?:(?:لمده|for) )?(?:اسبوع|a week|one week)");
const END_WORDS = new Set("لحد لغايه ل الي يوم اخر نهايه بس بالليل الساعه zdate until till to through the end of for only on day".split(" "));

/** The last day it shows (YYYY-MM-DD) or UNTIL_REMOVED, when the whole text says it; null for anything else or a day that is over. */
export function readUntil(text: string, today: string): string | null {
  const said = plainDates(text);
  if (NO_END.test(said)) return UNTIL_REMOVED;
  const counted = FOR_DAYS.exec(said)?.[1], only = (pattern: RegExp) => said.replace(pattern, " ").trim() === "";
  if (counted && only(FOR_DAYS)) { const days = COUNTS[counted] ?? Number(counted); return days > 0 ? shiftDay(today, days - 1) : null; }
  if (only(TWO_DAYS) && TWO_DAYS.test(said)) return shiftDay(today, 1);
  if (only(WEEK) && WEEK.test(said)) return shiftDay(today, 6);
  const { rest, span } = readDates(said, today), { days, left } = readDays(rest);
  if (left.some((token) => token && !END_WORDS.has(token)) || (span && days.length)) return null;
  if (span) return span.to;
  return days.length === 1 ? shiftDay(today, (days[0]! - weekdayOf(today) + 7) % 7 || 7) : null;
}

/** The announcement the words name, when only one has them all. */
export function namedBy(which: readonly string[], all: ReadonlyArray<{ id: string; text: { ar: string; en: string } }>): string | undefined {
  const bare = (token: string) => token.replace(/^(?:ال|لل)(?=.{2})/, "");
  const found = all.filter(({ text }) => { const words = plain(`${text.ar} ${text.en}`).split(" ").map(bare); return which.length > 0 && which.every((token) => words.includes(bare(token))); });
  return found.length === 1 ? found[0]!.id : undefined;
}

export const languageOf = (words: string): "ar" | "en" => /\p{Script=Arabic}/u.test(words) ? "ar" : "en";
export const startsAnnouncement = (draft: AnnouncementRead): AnnouncementDraft => ({ act: draft.act, words: draft.words, until: draft.until, named: draft.which?.length ? draft.which : undefined });
