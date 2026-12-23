// Owns the day groups the wizard's hours screen shows: days with equal times are one group, a day in no group is closed. Groups are only a
// view of the seven day rows (hours-week.ts), which stay the storage, so moving, closing or re-timing days changes those days and no other.
// Also the readable day ranges and times in both languages and each language's week order. Excludes the screen (steps/hours-field.tsx)
// and writing the draft (hours-week.ts). Pure: no DOM, no network.
import { DAY_NAMES } from "@/apps/owner/screens/live-editor/editors/hours-model";
import { DAY_CHIP_NAMES, type DayRow, type DayTimes } from "./hours-week";
import type { Locale } from "./types";

/** Saturday first in Arabic (the week the page's guests start on), Monday first in English; rows are numbered Monday first. */
export const WEEK_ORDER: Record<Locale, readonly number[]> = { ar: [5, 6, 0, 1, 2, 3, 4], en: [0, 1, 2, 3, 4, 5, 6] };

export type DayGroup = DayTimes & { days: number[] };

export const completeTimes = (times: DayTimes): boolean => Boolean(times.start && times.end);

/** The open days grouped by equal times, each group's days in the week's order, the groups by their first day. `except` leaves days out (the ones being edited). */
export function groupRows(rows: readonly DayRow[], order: readonly number[], except: readonly number[] = []): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const index of order) {
    const row = rows[index]!;
    if (!row.open || except.includes(index)) continue;
    const group = groups.find((item) => item.start === row.start && item.end === row.end);
    if (group) group.days.push(index); else groups.push({ start: row.start, end: row.end, days: [index] });
  }
  return groups;
}

export const closedDays = (rows: readonly DayRow[], order: readonly number[], except: readonly number[] = []): number[] =>
  order.filter((index) => !rows[index]!.open && !except.includes(index));

/** These days open with these times (a day in another group moves here); every other day is untouched. */
export const openDays = (rows: readonly DayRow[], days: readonly number[], times: DayTimes): DayRow[] =>
  rows.map((row, index) => (days.includes(index) ? { open: true, start: times.start, end: times.end } : row));

/** These days closed; every other day is untouched. */
export const closeDays = (rows: readonly DayRow[], days: readonly number[]): DayRow[] => rows.map((row, index) => (days.includes(index) ? { ...row, open: false } : row));

/** "Sat to Wed", "Fri and Sat", "Every day": runs of three or more days read as a range, shorter ones day by day. */
export function dayRangeLabel(days: readonly number[], locale: Locale): string {
  const order = WEEK_ORDER[locale];
  if (days.length === 7) return locale === "ar" ? "كل يوم" : "Every day";
  const names = locale === "ar" ? DAY_CHIP_NAMES.ar : days.length === 1 ? DAY_NAMES.en : DAY_CHIP_NAMES.en;
  const positions = days.map((day) => order.indexOf(day)).sort((a, b) => a - b);
  const runs: number[][] = [];
  for (const position of positions) {
    const run = runs.at(-1);
    if (run && run.at(-1) === position - 1) run.push(position); else runs.push([position]);
  }
  const name = (position: number) => names[order[position]!]!;
  const parts = runs.flatMap((run) => (run.length >= 3 ? [`${name(run[0]!)} ${locale === "ar" ? "لـ" : "to"} ${name(run.at(-1)!)}`] : run.map(name)));
  if (parts.length === 1) return parts[0]!;
  const last = parts.pop()!;
  return locale === "ar" ? `${parts.join("، ")} و${last}` : `${parts.join(", ")} and ${last}`;
}

function clock(time: string, locale: Locale): string {
  const hour = Number(time.slice(0, 2)), minute = time.slice(3, 5);
  const suffix = hour < 12 ? (locale === "ar" ? "ص" : "AM") : locale === "ar" ? "م" : "PM";
  return `${hour % 12 || 12}${minute === "00" ? "" : `:${minute}`} ${suffix}`;
}

/** "8 AM to 11 PM"; the same time twice is open 24 hours. */
export function timeRangeLabel({ start, end }: DayTimes, locale: Locale): string {
  if (start === end) return locale === "ar" ? "24 ساعة" : "24 hours";
  return `${clock(start, locale)} ${locale === "ar" ? "لـ" : "to"} ${clock(end, locale)}`;
}
