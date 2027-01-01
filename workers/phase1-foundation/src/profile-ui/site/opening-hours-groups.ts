// Groups opening-hours rows for the customer page: consecutive days with the same hours become one row ("Mon – Thu").
// Rows whose day is not one plain weekday name (an owner's own label such as "MON — FRI") are left exactly as written.
import type { BusinessProfileViewModel } from "../profile-view-model";

type HoursRow = BusinessProfileViewModel["openingHours"][number];

// Index 0 is Sunday, matching the weekly-hours schedule's weekday numbers.
const FULL_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const SHORT_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const FULL_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

/** A weekday (0 Sunday) as an hours row names it. */
export const dayName = (weekday: number, language: string): string => (language === "ar" ? FULL_AR : FULL_EN)[weekday]!;

const DAY_INDEX = new Map<string, number>();
FULL_EN.forEach((name, index) => DAY_INDEX.set(name.toLowerCase(), index));
SHORT_EN.forEach((name, index) => DAY_INDEX.set(name.toLowerCase(), index));
FULL_AR.forEach((name, index) => DAY_INDEX.set(name, index));
for (const [alias, index] of [["tues", 2], ["wed", 3], ["thur", 4], ["thurs", 4], ["الإثنين", 1], ["الاحد", 0], ["الاربعاء", 3]] as const) {
  DAY_INDEX.set(alias, index);
}

/** The weekday (0 = Sunday) a row's day label names, or undefined for any other label. */
export function weekdayOf(label: string): number | undefined {
  const text = label.trim().replace(/\.$/, "");
  return DAY_INDEX.get(text.toLowerCase()) ?? DAY_INDEX.get(text);
}

// Hours count as the same when they differ only in spacing or letter case ("Closed" and "closed").
const sameHours = (hours: string) => hours.trim().replace(/\s+/g, " ").toLowerCase();

function dayLabel(first: number, last: number, length: number, language: string): string {
  const ar = language === "ar";
  if (length === 7) return ar ? "كل يوم" : "Every day";
  if (length === 1) return ar ? FULL_AR[first]! : FULL_EN[first]!;
  return ar ? `${FULL_AR[first]} – ${FULL_AR[last]}` : `${SHORT_EN[first]} – ${SHORT_EN[last]}`;
}

/** The weekdays of an owner's own range ("MON — FRI", "الأحد - الخميس"); none for any other words. */
function daysBetween(label: string): number[] {
  const [from, to, ...more] = label.split(/\s*[–—-]\s*|\s+(?:to|إلى|الى)\s+/i).map(weekdayOf);
  return from === undefined || to === undefined || more.length ? [] : Array.from({ length: ((to - from + 7) % 7) + 1 }, (_, index) => (from + index) % 7);
}

/** One row as the page shows it, and the weekdays (0 = Sunday) it covers; none for an owner's own label. */
export interface ShownRow { row: HoursRow; days: number[] }

/**
 * Joins runs of consecutive days that share the same hours, keeping the rows' own order (the first row's day starts the
 * week). A run may wrap past the end of the week ("Sat – Mon"). Days with the same hours that are not next to each other
 * stay separate rows. Returns the rows unchanged when any day label is not a plain weekday or a day appears twice.
 */
export function openingHoursRows(rows: readonly HoursRow[], language: string): ShownRow[] {
  const days = rows.map((row) => weekdayOf(row.day));
  const asWritten = () => rows.map((row, index) => ({ row, days: days[index] === undefined ? daysBetween(row.day) : [days[index]!] }));
  if (rows.length < 2 || days.some((day) => day === undefined) || new Set(days).size !== days.length) return asWritten();
  const start = days[0]!;
  // Position in the week counted from the first row's day; rows are placed by their day, so their order need not be sorted.
  const week: Array<HoursRow | undefined> = Array.from({ length: 7 });
  rows.forEach((row, index) => { week[(days[index]! - start + 7) % 7] = row; });

  type Run = { from: number; to: number; hours: string };
  const runs: Run[] = [];
  week.forEach((row, position) => {
    if (!row) return;
    const last = runs[runs.length - 1];
    if (last && last.to === position - 1 && sameHours(week[last.from]!.hours) === sameHours(row.hours)) last.to = position;
    else runs.push({ from: position, to: position, hours: row.hours });
  });
  // A run that ends the week joins the run that starts it when the hours match ("Sat – Mon").
  if (runs.length > 1) {
    const first = runs[0]!;
    const last = runs[runs.length - 1]!;
    if (first.from === 0 && last.to === 6 && sameHours(first.hours) === sameHours(last.hours)) {
      last.to = 7 + first.to;
      runs.shift();
    }
  }
  return runs.map((run) => {
    const length = run.to - run.from + 1;
    const firstDay = (start + run.from) % 7;
    const lastDay = (start + run.to) % 7;
    if (length === 1) return { row: week[run.from]!, days: [firstDay] };
    return { row: { day: dayLabel(firstDay, lastDay, length, language), hours: run.hours }, days: Array.from({ length }, (_, index) => (firstDay + index) % 7) };
  });
}

/** The same rows without their days. */
export const groupOpeningHours = (rows: readonly HoursRow[], language: string): HoursRow[] => openingHoursRows(rows, language).map((shown) => shown.row);
