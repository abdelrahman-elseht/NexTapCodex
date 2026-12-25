// Owns the opening hours editor's mapping to the profile: the seven day rows and the special dates, read from and written to
// openingHours (the text rows the page lists), openingWeek (the week the page works "Open now" out from, in the café's
// time zone) and openingExceptions. Mirror of the Worker's reader: workers/phase1-foundation/src/profile-ui/site/opening-schedule.ts.
// A closing time at or before the opening time closes after midnight ("18:00–02:00"); the same time twice is open 24 hours.
import type { Locale } from "../copy";
import type { OpeningException, ProfileHours, ProfileModel } from "../profile-model";

export const DAY_NAMES: Record<Locale, string[]> = {
  en: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
  ar: ["الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت", "الأحد"],
};
export const CLOSED: Record<Locale, string> = { en: "Closed", ar: "مغلق" };
export const DEFAULT_TIMEZONE = "Africa/Cairo";
export const MAX_SPECIAL_DATES = 60;
const HOURS_PATTERN = /^(\d{2}:\d{2})–(\d{2}:\d{2})$/;
const DEFAULT_START = "09:00";
const DEFAULT_END = "17:00";

export type DayRow = { open: boolean; start: string; end: string };
export type SpecialRow = { from: string; to: string; open: boolean; start: string; end: string };

const localeOf = (model: ProfileModel): Locale => (model.language === "ar" ? "ar" : "en");
export const minuteOf = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const timeOf = (minute: number): string => `${String(Math.floor(minute / 60) % 24).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
/** Row index (Monday first) to the week's weekday number (0 Sunday). */
const weekdayOfRow = (index: number) => (index + 1) % 7;

/** The café's time zone: the one saved with the hours, else this device's, else Cairo. */
export function timezoneOf(model: ProfileModel): string {
  const saved = model.openingWeek?.timezone || model.cafeTimeZone;
  if (saved) return saved;
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_TIMEZONE;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

function isClosedText(hours: string): boolean {
  return hours.trim() === CLOSED.en || hours.trim() === CLOSED.ar;
}

/** The week as day rows, when each day has at most one stretch of hours; otherwise null. */
function rowsFromWeek(model: ProfileModel): DayRow[] | null {
  const intervals = model.openingWeek?.intervals;
  if (!Array.isArray(intervals) || !intervals.length) return null;
  const rows: DayRow[] = [];
  for (let index = 0; index < 7; index += 1) {
    const day = intervals.filter((interval) => interval.weekday === weekdayOfRow(index));
    if (day.length > 1) return null;
    const interval = day[0];
    if (!interval) rows.push({ open: false, start: DEFAULT_START, end: DEFAULT_END });
    else if (interval.allDay) rows.push({ open: true, start: "00:00", end: "00:00" });
    else rows.push({ open: true, start: timeOf(interval.startMinute), end: timeOf(interval.endMinute % 1440) });
  }
  return rows;
}

export function rowsFrom(model: ProfileModel): DayRow[] {
  const fromWeek = rowsFromWeek(model);
  if (fromWeek) return fromWeek;
  const names = DAY_NAMES[localeOf(model)];
  const hasAny = model.openingHours.length > 0;
  return names.map((name) => {
    const entry = model.openingHours.find((row) => row.day.trim().toLowerCase() === name.toLowerCase());
    if (!entry) return { open: !hasAny, start: DEFAULT_START, end: DEFAULT_END };
    const match = HOURS_PATTERN.exec(entry.hours.trim());
    if (!match) return { open: !isClosedText(entry.hours), start: DEFAULT_START, end: DEFAULT_END };
    return { open: true, start: match[1]!, end: match[2]! };
  });
}

/** Writes the rows as the page's text rows and as the week, in the given time zone. */
export function withRows(model: ProfileModel, rows: DayRow[], timezone: string = timezoneOf(model)): ProfileModel {
  const locale = localeOf(model);
  const openingHours: ProfileHours[] = DAY_NAMES[locale].map((day, index) => {
    const row = rows[index]!;
    return { day, hours: row.open ? `${row.start}–${row.end}` : CLOSED[locale] };
  });
  return { ...model, openingHours, openingWeek: { timezone, intervals: weekOf(rows) } };
}

type Interval = NonNullable<ProfileModel["openingWeek"]>["intervals"][number];

/** Day rows (Monday first) as the week's intervals; a day switched off has none. */
export function weekOf(rows: DayRow[]): Interval[] {
  return rows.flatMap((row, index) => row.open
    ? [{ weekday: weekdayOfRow(index), startMinute: minuteOf(row.start), endMinute: minuteOf(row.end), allDay: false }]
    : []);
}

/** A week as day rows, for a type's own times: a day with no interval is off (a week with none is every day off), and a
 *  day with more than one shows its first. */
export function rowsOfWeek(intervals: Interval[]): DayRow[] {
  return Array.from({ length: 7 }, (_, index) => {
    const interval = intervals.find((entry) => entry.weekday === weekdayOfRow(index));
    if (!interval) return { open: false, start: DEFAULT_START, end: DEFAULT_END };
    return interval.allDay ? { open: true, start: "00:00", end: "00:00" }
      : { open: true, start: timeOf(interval.startMinute), end: timeOf(interval.endMinute % 1440) };
  });
}

export function specialRowsFrom(model: ProfileModel): SpecialRow[] {
  return (model.openingExceptions ?? []).map((entry) => {
    const range = entry.hours[0];
    return { from: entry.from, to: entry.to || entry.from, open: Boolean(range),
      start: range ? timeOf(range.startMinute) : DEFAULT_START, end: range ? timeOf(range.endMinute % 1440) : DEFAULT_END };
  });
}

export function withSpecialRows(model: ProfileModel, rows: SpecialRow[]): ProfileModel {
  const openingExceptions: OpeningException[] = rows.map((row) => ({
    from: row.from, to: row.to && row.to >= row.from ? row.to : row.from,
    hours: row.open ? [{ startMinute: minuteOf(row.start), endMinute: minuteOf(row.end) }] : [],
  }));
  return { ...model, openingExceptions };
}

/** Today's date (YYYY-MM-DD) in the café's time zone. */
export function todayIn(timezone: string, now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

/** A new special date: today, closed all day (the common case, a day off at short notice). */
export function newSpecialRow(timezone: string, now: Date = new Date()): SpecialRow {
  const today = todayIn(timezone, now);
  return { from: today, to: today, open: false, start: DEFAULT_START, end: DEFAULT_END };
}

/** The first problem with the special dates, or null. */
export function specialRowsProblem(rows: SpecialRow[], locale: Locale): string | null {
  const ar = locale === "ar";
  if (rows.length > MAX_SPECIAL_DATES) return ar ? `يمكن إضافة ${MAX_SPECIAL_DATES} تاريخاً خاصاً على الأكثر.` : `Add at most ${MAX_SPECIAL_DATES} special dates.`;
  for (const row of rows) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.from)) return ar ? "اختر تاريخ كل يوم خاص." : "Pick a date for each special date.";
    if (row.to && row.to < row.from) return ar ? "يجب أن يكون تاريخ النهاية بعد تاريخ البداية." : "The end date must be on or after the start date.";
  }
  return null;
}
