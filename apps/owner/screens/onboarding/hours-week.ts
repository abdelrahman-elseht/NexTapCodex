// Owns how the wizard's opening hours live in the profile-view draft: the week the page works "Open now" out from (`openingWeek`) with its day
// rows (`openingHours`), written by the live editor's own mapping (live-editor/editors/hours-model.ts), plus the wizard's small view of it:
// the same hours every day, which days are open, and a day's own hours. Excludes the screen (steps/hours-field.tsx), the reading of AI text
// (hours-text.ts) and the other fields (fields.ts). Pure: no DOM, no network.
import { DAY_NAMES, DEFAULT_TIMEZONE, rowsFrom, withRows, type DayRow } from "@/apps/owner/screens/live-editor/editors/hours-model";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { parseHoursText } from "./hours-text";
import type { Locale } from "./types";

export type { DayRow };
export type DayTimes = { start: string; end: string };
export const DEFAULT_TIMES: DayTimes = { start: "09:00", end: "17:00" };

/** The day chips' names, Monday first like the rows: the existing Arabic day names, and three-letter English ones so no chip clips ("Wednesday" did). */
export const DAY_CHIP_NAMES: Record<Locale, string[]> = { en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], ar: DAY_NAMES.ar };

const hasWeek = (model: ProfileModel): boolean => Boolean(model.openingWeek?.intervals?.length);

/** Whether the page holds any opening hours, as a week or as written rows. */
export const hasHours = (model: ProfileModel): boolean => hasWeek(model) || model.openingHours.some((row) => `${row.day}${row.hours}`.trim() !== "");

/** The seven rows (Monday first) the page's hours stand for, or null when it has none the editor can show. Text rows an earlier build wrote are read like AI text. */
export function weekOf(model: ProfileModel): DayRow[] | null {
  if (hasWeek(model)) return rowsFrom(model);
  const written = model.openingHours.map((row) => [row.day, row.hours].filter(Boolean).join(" ")).join(", ");
  return written.trim() ? parseHoursText(written) : null;
}

/** Removes every opening hour: no rows, no week, no special dates. */
export function clearHours(model: ProfileModel): ProfileModel {
  const next: ProfileModel = { ...model, openingHours: [] };
  delete next.openingWeek; delete next.openingExceptions;
  return next;
}

/** Writes the rows as the page's text rows and week; a week with no open day is no hours at all. The week keeps the time zone it was saved with (Cairo for a new one: the live editor's time zone picker changes it). */
export function withWeek(model: ProfileModel, rows: readonly DayRow[]): ProfileModel {
  if (!rows.some((row) => row.open)) return clearHours(model);
  return withRows(model, [...rows], model.openingWeek?.timezone ?? DEFAULT_TIMEZONE);
}

const sameTimes = (a: DayTimes, b: DayTimes) => a.start === b.start && a.end === b.end;

/** The hours most open days share (the first one wins a tie); the default when no day is open. */
export function mainTimes(rows: readonly DayRow[]): DayTimes {
  const open = rows.filter((row) => row.open);
  const counts = open.map((row) => open.filter((other) => sameTimes(other, row)).length);
  const best = counts.indexOf(Math.max(...counts));
  return open[best] ? { start: open[best]!.start, end: open[best]!.end } : DEFAULT_TIMES;
}

/** A week with no open day, ready for the owner to switch days on. */
export const emptyWeek = (times: DayTimes = DEFAULT_TIMES): DayRow[] => Array.from({ length: 7 }, () => ({ open: false, ...times }));

/** Every day open with the same hours. */
export const everyDay = (times: DayTimes): DayRow[] => Array.from({ length: 7 }, () => ({ open: true, ...times }));

/** One day switched on (with the main hours) or off; its own hours are kept for when it is switched on again. */
export const withDayOpen = (rows: readonly DayRow[], index: number, open: boolean, times: DayTimes): DayRow[] =>
  rows.map((row, position) => (position !== index ? row : open ? { open: true, ...times } : { ...row, open: false }));

/** One day's own hours. */
export const withDayTimes = (rows: readonly DayRow[], index: number, patch: Partial<DayTimes>): DayRow[] =>
  rows.map((row, position) => (position === index ? { ...row, ...patch } : row));

/** New main hours: every open day that had the old main hours takes them; a day with its own hours keeps them. */
export const withMainTimes = (rows: readonly DayRow[], from: DayTimes, to: DayTimes): DayRow[] =>
  rows.map((row) => (row.open && sameTimes(row, from) ? { ...row, ...to } : row));

/** Whether some open days have hours of their own (so the per-day list opens by itself). */
export const hasOwnHours = (rows: readonly DayRow[]): boolean => {
  const main = mainTimes(rows);
  return rows.some((row) => row.open && !sameTimes(row, main));
};
