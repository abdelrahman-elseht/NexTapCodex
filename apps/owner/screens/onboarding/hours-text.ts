// Owns reading opening hours the AI copied from a screenshot or text ("10 AM - 12 AM", "10ص - 12م", "من 10 الصبح لـ 2 بالليل",
// "Sat-Thu 10:00-23:00, Fri closed", "daily 24 hours") into the seven day rows the hours editor writes (live-editor/editors/hours-model.ts).
// Deterministic: no model, no network. Anything it cannot read with certainty is null, so the wizard shows the text as a hint and leaves the week empty.
// Conventions: Arabic-Indic digits count as Latin; 12 AM is midnight; a closing time at or before the opening time closes after midnight;
// an Arabic "12م" or "12 مساء" that would close less than six hours after an earlier opening is midnight (how Egyptian owners write it); a time with
// no AM/PM mark on either side is only read as 24-hour when it has minutes ("10:00-23:00") or an hour above 12. Excludes writing the draft (fields.ts) and the screens.
import type { DayRow } from "@/apps/owner/screens/live-editor/editors/hours-model";

/** The editor's rows, Monday first (hours-model.ts). */
export type WeekRows = DayRow[];

type Period = "am" | "pm" | "night";
type Clock = { hour: number; minute: number; period: Period | null; evening: boolean; /** Written with a leading zero or as 0, which only a 24-hour clock does. */ plain24: boolean };

const DEFAULT_ROW = { start: "09:00", end: "17:00" };
const PERIODS: Array<[RegExp, Period]> = [
  [/^(?:am|ص|صباحا|صباح|الصبح|صبح|الفجر|فجرا)$/, "am"],
  [/^(?:pm|م|مساء|مساءا|المساء|الظهر|ظهرا|الضهر|ضهرا|العصر|عصرا|المغرب)$/, "pm"],
  [/^(?:بالليل|الليل|ليلا|ليل)$/, "night"],
];
const PERIOD_WORDS = "am|pm|ص|م|صباحا|صباح|الصبح|صبح|الفجر|فجرا|مساءا|مساء|المساء|الظهر|ظهرا|الضهر|ضهرا|العصر|عصرا|المغرب|بالليل|الليل|ليلا|ليل";
const TIME = `(\\d{1,2})(?:[:.](\\d{2}))?(?:\\s*(${PERIOD_WORDS})(?![\\p{L}\\d]))?`;
const RANGE = new RegExp(`${TIME}\\s*(?:[-–—~]|to(?![\\p{L}])|until(?![\\p{L}])|till(?![\\p{L}])|الي(?![\\p{L}])|حتي(?![\\p{L}])|لحد(?![\\p{L}])|ل)\\s*${TIME}`, "uy");
const ALL_DAY = /(?:24\s*\/\s*7|24\s*(?:hours?|hrs?|ساعه|ساعات)|round the clock|طول اليوم)(?![\p{L}])/uy;
const CLOSED = /(?:closed|off|مغلق|مقفول|اجازه|عطله)(?![\p{L}])/uy;
const DAILY = /(?:daily|every\s?day|everyday|7\s*\/\s*7|7 days|يوميا|يومي|كل يوم|كل الايام|طول الاسبوع)(?![\p{L}])/uy;
const NOISE = /(?:from|open|opens|opening|hours|hour|at|من|يوم|ايام|مفتوح|ساعات|المواعيد|مواعيد|بنفتح|بنقفل)(?![\p{L}])/uy;
const SKIP = /[\s,،;|/\n()&.:\-–—]+/uy;
const CONNECTOR = /\s*(?:[-–—~]|to(?![\p{L}])|الي(?![\p{L}])|حتي(?![\p{L}])|لحد(?![\p{L}])|ل)\s*/uy;

/** Weekday numbers, Sunday 0 (the opening week's own numbering). */
const DAY_NAMES: Record<string, number> = {
  sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, wednesday: 3, thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6,
  الاحد: 0, احد: 0, الحد: 0, الاثنين: 1, اثنين: 1, الاتنين: 1, اتنين: 1, الثلاثاء: 2, ثلاثاء: 2, التلات: 2, التلاتاء: 2, الاربعاء: 3, اربعاء: 3, الاربع: 3,
  الخميس: 4, خميس: 4, الجمعه: 5, جمعه: 5, السبت: 6, سبت: 6,
};
const DAY = new RegExp(`(${Object.keys(DAY_NAMES).sort((a, b) => b.length - a.length).join("|")})(?![\\p{L}])`, "uy");
const rowOfWeekday = (weekday: number) => (weekday + 6) % 7;

/** Lower case, Latin digits, no vowel marks or tatweel, the Arabic letter variants folded, "a.m." as "am". */
export function normalizeHoursText(value: string): string {
  return value.toLowerCase()
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit))).replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
    .replace(/\b([ap])\.\s?m\b\.?/g, "$1m")
    // "للخميس" is ل + الخميس with the alif dropped
    .replace(/(^|[^\p{L}])لل(خميس|سبت|احد|اثنين|اتنين|ثلاثاء|اربعاء|اربع|جمعه|تلات)/gu, "$1ل ال$2");
}

const periodOf = (word: string | undefined): Period | null => (word ? PERIODS.find(([pattern]) => pattern.test(word))?.[1] ?? null : null);
const clockOf = (hour: string | undefined, minute: string | undefined, word: string | undefined): Clock | null => {
  const h = Number(hour), m = Number(minute ?? 0);
  if (!Number.isInteger(h) || h > 24 || m > 59) return null;
  const period = periodOf(word);
  if (period && (h < 1 || h > 12)) return null;
  return { hour: h, minute: m, period, evening: word === "م" || /^(?:ال)?مساء/.test(word ?? ""), plain24: h > 12 || /^0/.test(hour ?? "") };
};

/** Minutes after midnight for a clock with a period; 12 AM is 0, 12 PM is 720; at night 12 is midnight, 1 to 5 are after it and 6 to 11 are the evening. */
function minutesWith(clock: Clock, period: Period): number {
  const { hour, minute } = clock;
  const base = period === "am" ? hour % 12 : period === "pm" ? (hour % 12) + 12 : hour === 12 ? 0 : hour >= 6 ? hour + 12 : hour;
  return base * 60 + minute;
}
const opposite = (period: Period): Period => (period === "am" ? "pm" : "am");

/** The opening and closing minutes of one range, or null when it is ambiguous (no AM/PM anywhere and no 24-hour sign). */
function minutesOfRange(from: Clock, to: Clock): { start: number; end: number } | null {
  if (!from.period && !to.period) {
    return from.plain24 || to.plain24 ? { start: (from.hour % 24) * 60 + from.minute, end: (to.hour % 24) * 60 + to.minute } : null;
  }
  const start = from.period ? minutesWith(from, from.period) : null;
  const end = to.period ? minutesWith(to, to.period) : null;
  if (start !== null && end !== null) {
    // "10ص - 12م" or "10 صباحا - 12 مساء": an Arabic 12 in the evening that would close under six hours after opening is midnight (written that way in Egypt).
    if (to.evening && to.hour === 12 && end > start && end - start < 360) return { start, end: 0 };
    return { start, end };
  }
  if (start !== null) {
    // the closing time has no mark: the first reading after the opening time ("10 AM - 2" is 2 PM)
    const period = from.period!;
    const same = minutesWith(to, period);
    return { start, end: same > start ? same : minutesWith(to, opposite(period)) };
  }
  const closing = to.period!;
  const first = minutesWith(from, closing === "night" ? "pm" : closing);
  // the opening time has no mark: it shares the closing time's, unless that puts it after closing ("9 - 5 PM" opens at 9 AM)
  const end2 = minutesWith(to, closing);
  const start2 = first >= end2 && closing === "pm" ? minutesWith(from, "am") : first;
  return { start: start2, end: end2 };
}

const timeText = (minutes: number): string => `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** Reads the first thing at `position`; returns what it was and where it ended. */
function matchAt(pattern: RegExp, text: string, position: number): RegExpExecArray | null {
  pattern.lastIndex = position;
  return pattern.exec(text);
}

/** A run of consecutive weekdays, wrapping past Saturday ("Sat-Thu" is Sat, Sun, Mon, Tue, Wed, Thu). */
function daysBetween(first: number, last: number): number[] {
  const days = [first];
  for (let day = first; day !== last; ) { day = (day + 1) % 7; days.push(day); }
  return days;
}

/**
 * The week the text describes as the editor's rows (Monday first), or null when it is not something this reader is sure of.
 * Days named before a range get that range; a range with no days gets every day (only when it is the one range); later ranges
 * replace earlier ones for the same day; a day no range names is closed once any range names its days.
 */
export function parseHoursText(raw: string): WeekRows | null {
  const text = normalizeHoursText(raw).trim();
  if (!text || text.length > 400) return null;
  const rows: Array<{ start: string; end: string } | null | undefined> = Array.from({ length: 7 }, () => undefined);
  let pending: number[] = [];
  let fresh = true;
  let ranges = 0, dayless = false, last: { start: string; end: string } | null = null;
  const apply = (days: number[], value: { start: string; end: string } | null): boolean => {
    ranges += 1;
    if (!days.length && ranges > 1) return false;
    for (const weekday of days.length ? days : [0, 1, 2, 3, 4, 5, 6]) rows[rowOfWeekday(weekday)] = value;
    dayless = days.length === 0; last = value;
    pending = []; fresh = true;
    return true;
  };
  let position = 0;
  while (position < text.length) {
    const skip = matchAt(SKIP, text, position);
    if (skip) { position = SKIP.lastIndex; continue; }
    const range = matchAt(RANGE, text, position);
    if (range) {
      const from = clockOf(range[1], range[2], range[3]), to = clockOf(range[4], range[5], range[6]);
      const minutes = from && to ? minutesOfRange(from, to) : null;
      if (!minutes || !apply(pending, { start: timeText(minutes.start), end: timeText(minutes.end) })) return null;
      position = RANGE.lastIndex; continue;
    }
    if (matchAt(ALL_DAY, text, position)) { if (!apply(pending, { start: "00:00", end: "00:00" })) return null; position = ALL_DAY.lastIndex; continue; }
    if (matchAt(CLOSED, text, position)) { if (!pending.length || !apply(pending, null)) return null; position = CLOSED.lastIndex; continue; }
    if (matchAt(DAILY, text, position)) { pending = [0, 1, 2, 3, 4, 5, 6]; fresh = false; position = DAILY.lastIndex; continue; }
    const day = matchAt(DAY, text, position);
    if (day) {
      if (fresh) pending = [];
      fresh = false;
      const first = DAY_NAMES[day[1]!]!;
      position = DAY.lastIndex;
      const link = matchAt(CONNECTOR, text, position);
      const second = link ? matchAt(DAY, text, CONNECTOR.lastIndex) : null;
      if (second) { pending = [...new Set([...pending, ...daysBetween(first, DAY_NAMES[second[1]!]!)])]; position = DAY.lastIndex; } else pending = [...new Set([...pending, first])];
      continue;
    }
    if (matchAt(NOISE, text, position)) { position = NOISE.lastIndex; continue; }
    return null;
  }
  if (pending.length && !fresh) {
    // the days after the one range ("10 AM - 12 AM Sat-Thu") belong to it; after more than one they have nothing to name
    if (ranges !== 1 || !dayless || !last) return null;
    rows.fill(undefined);
    for (const weekday of pending) rows[rowOfWeekday(weekday)] = last;
  }
  if (ranges === 0) return null;
  const week = rows.map((row): { open: boolean; start: string; end: string } => (row ? { open: true, ...row } : { open: false, ...DEFAULT_ROW }));
  return week.some((row) => row.open) ? week : null;
}
