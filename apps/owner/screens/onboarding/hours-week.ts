// Owns how the wizard's opening hours live in the profile-view draft: the week the page works "Open now" out from (`openingWeek`) with its day
// rows (`openingHours`), written by the live editor's own mapping (live-editor/editors/hours-model.ts), with the seven rows the wizard's day
// groups are a view of (hours-groups.ts). Excludes the screen (steps/hours-field.tsx), the reading of AI text
// (hours-text.ts) and the other fields (fields.ts). Pure: no DOM, no network.
import { DEFAULT_TIMEZONE, rowsFrom, withRows, type DayRow } from "@/apps/owner/screens/live-editor/editors/hours-model";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { parseHoursText } from "./hours-text";
import type { Locale } from "./types";

export type { DayRow };
export type DayTimes = { start: string; end: string };
export const DEFAULT_TIMES: DayTimes = { start: "09:00", end: "17:00" };

/** The day chips' names, Monday first like the rows: the everyday Egyptian short names, and three-letter English ones so no chip clips ("Wednesday" did). */
export const DAY_CHIP_NAMES: Record<Locale, string[]> = { en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], ar: ["اتنين", "تلات", "أربع", "خميس", "جمعة", "سبت", "حد"] };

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

/** A week with no open day, ready for the owner to switch days on. */
export const emptyWeek = (times: DayTimes = DEFAULT_TIMES): DayRow[] => Array.from({ length: 7 }, () => ({ open: false, ...times }));

/** Every day open with the same hours. */
export const everyDay = (times: DayTimes): DayRow[] => Array.from({ length: 7 }, () => ({ open: true, ...times }));
