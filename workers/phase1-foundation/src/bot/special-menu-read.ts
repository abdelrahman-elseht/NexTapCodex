// Owns reading a wish for a special menu with patterns only, in Egyptian Arabic and English: that it asks for one, its occasion, week days,
// dates, and typed hours. `strict` is a message whose every word is known, which needs no model; what is not clearly said is asked
// (special-menu.ts). Its days, dates and times are the opening hours reader's too (hours-read.ts). Pure. Excludes the calendar (domain/occasion-dates.ts) and item names (item-search.ts).
import { nextYearly } from "../domain/occasion-dates";
import { normaliseName } from "./item-search";
import { westernDigits } from "./numbers";
import type { SpecialWhen } from "./special-menu-draft";

const PRE = "(?:و ?)?(?:لل|[بل])?(?:ال)?";
export const word = (source: string, flags = "") => new RegExp(`(?<= )(?:${source})(?= )`, flags);
export const MENU = word(`${PRE}(?:منيو|مينيو|منيوهات|قايمه)|menus?`);
const SPECIAL = word(`${PRE}(?:خاص|خاصه|مخصوص|مخصوصه|سبيشيال)|special`, "g");
/** Words about a menu there is, by what they ask (special-menu-manage-read.ts). */
export const ABOUT = { end: "وقف|وقفي|وقفلي|اوقف|الغي|شيل|انهي|اقفل|stop|end|cancel|remove", delete: "امسح|امسحي|امسحلي|احذف|delete", see: "وريني|ورينا|ايه|ايش|امتي|هل|show|what|which|when", change: "عدل|عدلي|غير|غيرلي|change|edit" } as const;
const OTHER = word(Object.values(ABOUT).join("|"));
const OF_RAMADAN = `(?: (?:(?:من|في|of|in) )?(?:رمضان|ramadan))?`;
const OCCASIONS: ReadonlyArray<[NonNullable<SpecialWhen["occasion"]>, RegExp]> = [
  ["last_ten", word(`${PRE}عشر(?:ه)? (?:ال)?اواخر${OF_RAMADAN}|${PRE}اخر عشر(?:ه)?(?: (?:ايام|ليالي))?${OF_RAMADAN}|last (?:ten|10)(?: (?:days|nights))?${OF_RAMADAN}`)],
  ["christmas", word(`${PRE}(?:كريسماس|كريسمس|كرسمس)|christmas|xmas|${PRE}عيد (?:ال)?ميلاد`)],
  ["fitr", word(`${PRE}عيد (?:ال)?(?:فطر|صغير)|(?:eid )?(?:al |el )?fitr|small eid`)],
  ["adha", word(`${PRE}عيد (?:ال)?(?:اضحي|كبير)|(?:eid )?(?:al |el )?adha|big eid`)],
  ["ramadan", word(`${PRE}رمضان|ramadan`)],
  ["eid", word(`${PRE}عيد|eid`)],
];
const WEEKEND = word(`${PRE}(?:ويك ?اند|ويكند|ويكندز|نهايه (?:ال)?اسبوع)|week ?ends?`);
const DAY_NAMES = ["حد|احد|sundays?|sun", "اتنين|اثنين|mondays?|mon", "تلات|تلاتاء|ثلاثاء|ثلاثا|tuesdays?|tue", "اربع|اربعاء|wednesdays?|wed", "خميس|thursdays?|thu", "جمعه|جمع|fridays?|fri", "سبت|saturdays?|sat"]
  .map((names) => new RegExp(`^(و)?(لل|[بل])?(ال)?(?:${names})$`));
const UNTIL = new Set(["ل", "لحد", "الي", "لغايه", "to", "until", "till", "through"]);
const EVERY = new Set(["كل", "اسبوعيا", "اسبوعي", "every", "each", "weekly"]);
const NEXT = new Set(["الجاي", "الجايه", "جايه", "القادم", "القادمه", "next", "coming"]);
const PLAIN = new Set(`و ل ب في من يوم ليوم ايام لايام اسبوع عايز عايزه عاوز عاوزه محتاج محتاجه نفسي اعمل اعملي اعمللي نعمل عمل تعمل تعملي ضيف ضيفلي جديد جديده تاني كمان بس فقط لو سمحت من فضلك ممكن عشان علشان بتاع بتاعه
  i we want need would like make create add set up please a an the new for on of in from and only just our my can you me us day days week`.split(/\s+/));

const MONTHS = ["يناير|january|jan", "فبراير|february|feb", "مارس|march|mar", "ابريل|april|apr", "مايو|may", "يونيو|يونيه|june|jun", "يوليو|يوليه|july|jul", "اغسطس|august|aug", "سبتمبر|september|sep", "اكتوبر|october|oct", "نوفمبر|november|nov", "ديسمبر|december|dec"];
export const MONTH = MONTHS.join("|");
export const monthOf = (name: string) => MONTHS.findIndex((names) => names.split("|").includes(name)) + 1;
/** Plain words, with what joins digits kept as letters: 5/3 is "5sl3", 6:30 is "6c30", 2027-03-05 is "2027iso03iso05". */
export const plainDates = (text: string) => ` ${normaliseName(westernDigits(text).replace(/(\d{4})-(\d{1,2})-(\d{1,2})/g, "$1iso$2iso$3").replace(/(\d)\/(?=\d)/g, "$1sl").replace(/(\d):(?=\d)/g, "$1c")
  .replace(/(\d)\s*[-–—]\s*(?=\d)/g, "$1 ل ").replace(/([\u0600-\u06FF])(?=\d)/g, "$1 "))} `;

type Found = { year?: number | undefined; month: number; day: number };
const real = (year: number, month: number, day: number): string | null => {
  const date = new Date(Date.UTC(year, month - 1, day)), iso = Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
  return iso === `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}` ? iso : null;
};
/** The dates in the text, each replaced by "zdate": one day, or a first and a last one; null when they make no sense or are over. */
export function readDates(text: string, today: string): { rest: string; span?: { from: string; to: string } | null } {
  const found: Found[] = [];
  const keep = (year: string | undefined, month: number, day: string) => { found.push({ year: year ? Number(year.length === 2 ? `20${year}` : year) : undefined, month, day: Number(day) }); return " zdate "; };
  const numbered = (iso: string) => keep(iso.slice(0, 4), Number(iso.slice(5, 7)), iso.slice(8));
  const ahead = (days: number) => new Date(Date.parse(today) + days * 86_400_000).toISOString().slice(0, 10);
  const rest = text.replace(new RegExp(`(?<= )(\\d{1,2}) (?:ل|الي|لحد|to|until) (?=\\d{1,2} (?:${MONTH}) )`, "g"), (all, day: string, at: number) => {
    const month = new RegExp(`^\\d{1,2} (${MONTH}) `).exec(text.slice(at + all.length))?.[1];
    return month ? `${day} ${month} ل ` : all;
  }).replace(new RegExp(`(?<= )(?:(\\d{4})iso(\\d{1,2})iso(\\d{1,2})|(\\d{1,2})sl(\\d{1,2})(?:sl(\\d{4}|\\d{2}))?|(\\d{1,2})(?:st|nd|rd|th)? (?:of )?(${MONTH})(?: (\\d{4}))?|(${MONTH}) (\\d{1,2})(?:st|nd|rd|th)?(?: (\\d{4}))?|(النهارده|انهارده|today)|(بكره|بكرا|tomorrow))(?= )`, "g"),
    (_all, y1, m1, d1, d2, m2, y2, d3, m3, y3, m4, d4, y4, now) => y1 ? keep(y1, Number(m1), d1) : d2 ? keep(y2, Number(m2), d2) : d3 ? keep(y3, monthOf(m3), d3) : d4 ? keep(y4, monthOf(m4), d4) : numbered(now ? today : ahead(1)));
  if (!found.length) return { rest };
  const [first, last = first!] = found, joined = / zdate\s+(?:(?:يوم|ل|لحد|الي|لغايه|to|until|till|through) )+\s*zdate /;
  if (found.length > 2 || (found.length === 2 && !joined.test(rest))) return { rest, span: null };
  // a date without a year is its next one; of two, the last one's next, and the first before it
  const year = last.year ?? Number((real(2028, last.month, last.day) ? nextYearly(last.month, last.day, today) : today).slice(0, 4)), to = real(year, last.month, last.day);
  const near = first!.year ?? year, same = real(near, first!.month, first!.day), from = same && to && same > to && !first!.year ? real(near - 1, first!.month, first!.day) : same;
  return { rest, span: from && to && from <= to && to >= today ? { from, to } : null };
}

/** The week days named, "from ... to" filled in, and the words that were not about days. */
export function readDays(text: string): { days: number[]; weekly?: boolean; left: string[] } {
  const tokens = text.trim().split(/\s+/), days = new Set<number>(), left: string[] = [];
  let weekly: boolean | undefined, last: number | null = null, joins = false;
  tokens.forEach((token, at) => {
    const day = DAY_NAMES.findIndex((name) => name.test(token)), parts = day < 0 ? null : DAY_NAMES[day]!.exec(token)!;
    // "حد" alone is also "someone" and "limit"
    if (parts && (!/حد$/.test(token) || parts[3] || parts[2] === "لل" || ["كل", "يوم"].includes(tokens[at - 1] ?? ""))) {
      if (last !== null && (joins || parts[2] === "لل" || parts[2] === "ل")) for (let next = last; next !== day; next = (next + 1) % 7) days.add(next);
      days.add(day); last = day; joins = false;
      if (/^[a-z]+days$/.test(token)) weekly = true;
    }
    else if (last !== null && UNTIL.has(token)) joins = true;
    else if (EVERY.has(token)) weekly = true;
    else if (NEXT.has(token)) weekly = false;
    else { left.push(token); if (token !== "يوم") joins = false; }
  });
  return { days: [...days].sort((a, b) => a - b), ...(weekly === undefined ? {} : { weekly }), left };
}

export interface SpecialRead {
  when: SpecialWhen;
  /** Dates were said that are over or make no sense. */
  badDates?: boolean;
  /** It names a menu and something special about it. */
  wish: boolean;
  /** Every word is known. */
  strict: boolean;
  /** It is about a menu there already is. */
  other: boolean;
}

export function readSpecial(text: string, today: string): SpecialRead {
  const dates = readDates(plainDates(text), today);
  const when: SpecialWhen = {};
  let rest = dates.rest;
  const take = (pattern: RegExp) => { const has = pattern.test(rest); if (has) rest = rest.replace(pattern, " "); return has; };
  const menu = take(MENU), special = rest.search(SPECIAL) >= 0;
  rest = rest.replace(SPECIAL, " ");
  for (const [occasion, pattern] of OCCASIONS) if (!when.occasion && take(pattern)) when.occasion = occasion;
  const weekend = take(WEEKEND), { days, weekly, left } = readDays(rest.replace(/zdate/g, " "));
  const named = weekend && !days.length ? [5, 6] : days;
  if (named.length) { when.days = named; when.occasion ??= "days"; }
  if (weekly !== undefined) when.weekly = weekly;
  if (dates.span) { Object.assign(when, dates.span); when.occasion ??= "dates"; }
  return { when, ...(dates.span === null ? { badDates: true } : {}), other: OTHER.test(rest), strict: left.every((token) => PLAIN.has(token) || UNTIL.has(token) || token === ""),
    wish: menu && (special || Boolean(when.occasion) || dates.span === null) };
}

const WHOLE_DAY = word("طول اليوم|اليوم كله|كل اليوم|all day|whole day");
const NIGHT = "بالليل|باليل|بليل|الليل|ليلا|at night|night";
export const HALF_DAYS = `ص|صباحا|الصبح|الفجر|am|م|مساء|الضهر|الظهر|العصر|المغرب|العشا|pm|${NIGHT}`;

/** The times of day in the text in minutes, null for one that is not clear (no morning or evening said; `unsaid` has it as a morning one), and
 *  the text without them. */
export function readTimes(text: string): { minutes: Array<number | null>; unsaid: Array<number | null>; rest: string } {
  const words = plainDates(text).replace(/(\d)(am|pm|ص|م) /g, "$1 $2 ");
  const pattern = new RegExp(`(?<=[ ])(\\d{1,2})(?:c(\\d{2}))?(?: (${HALF_DAYS}))?(?= )`, "g"), found = [...words.matchAll(pattern)];
  const clock24 = found.some(([, hour, , half]) => !half && (Number(hour) > 12 || Number(hour) === 0));
  const minutes = found.map(([, hour, past = "0", half]) => {
    const h = Number(hour), noon = h % 12 + 12, early = h % 12;
    if (Number(past) > 59 || h > 24) return null;
    if (!half) return clock24 ? h % 24 * 60 + Number(past) : null;
    if (h > 12 || h === 0) return null;
    const night = new RegExp(`^(?:${NIGHT})$`).test(half), morning = /^(?:ص|صباحا|الصبح|الفجر|am)$/.test(half) || (night && (early < 6)) || (/^ال[ضظ]هر$/.test(half) && h === 11);
    return (morning ? early : noon) * 60 + Number(past);
  });
  const unsaid = found.map(([, hour, past = "0", half], at) => minutes[at] === null && !half && Number(hour) >= 1 && Number(hour) <= 12 && Number(past) < 60 ? Number(hour) % 12 * 60 + Number(past) : null);
  return { minutes, unsaid, rest: words.replace(pattern, " ") };
}

/** One pair of hours, "day" for the whole day, or null when it is not clear. */
export function readHours(text: string): [number, number] | "day" | null {
  if (WHOLE_DAY.test(plainDates(text))) return "day";
  const { minutes } = readTimes(text);
  return minutes.length === 2 && minutes[0] !== null && minutes[1] !== null && minutes[0] !== minutes[1] ? [minutes[0]!, minutes[1]!] : null;
}
