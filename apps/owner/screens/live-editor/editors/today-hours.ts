// Owns the update editor's "Does this change today's hours?": which special date (openingExceptions) is today's, writing and
// removing it, and whether last night's hours are still running. "Today" is the calendar date in the café's time zone, as the
// hours editor's "Closed today" button: after midnight it is the day that starts, not last night's shift.
// It only touches one-day entries for today; longer special dates that cover today stay as they are, and a one-day entry
// wins over them (opening-schedule.ts). Rows and times are mapped by hours-model.ts.
import type { OpeningException, ProfileModel } from "../profile-model";
import { MAX_SPECIAL_DATES, minuteOf, newSpecialRow, rowsFrom, specialRowsFrom, timeOf, withSpecialRows, type SpecialRow } from "./hours-model";

export type TodayAnswer = "none" | "closed" | "hours";

const isToday = (entry: OpeningException, today: string) => entry.from === today && (entry.to || entry.from) === today;
const span = (entry: OpeningException) => Date.parse(entry.to || entry.from) - Date.parse(entry.from);
const rowOf = (model: ProfileModel, entry: OpeningException): SpecialRow => specialRowsFrom({ ...model, openingExceptions: [entry] })[0]!;

/** The special date the page follows on `date`: the shortest range, and between equal ones the one added last. */
function winning(entries: OpeningException[], date: string): OpeningException | undefined {
  return entries.filter((entry) => entry.from <= date && date <= (entry.to || entry.from))
    .reduce<OpeningException | undefined>((best, entry) => (!best || span(entry) <= span(best) ? entry : best), undefined);
}

/** Today's own special date (one day, the last added), or null. */
export function todayRow(model: ProfileModel, today: string): SpecialRow | null {
  const entry = (model.openingExceptions ?? []).filter((each) => isToday(each, today)).at(-1);
  return entry ? rowOf(model, entry) : null;
}

/** A longer special date that also covers today, or null. */
export function rangeAroundToday(model: ProfileModel, today: string): SpecialRow | null {
  const entry = winning((model.openingExceptions ?? []).filter((each) => !isToday(each, today)), today);
  return entry ? rowOf(model, entry) : null;
}

export function answerOf(row: SpecialRow | null): TodayAnswer {
  return !row ? "none" : row.open ? "hours" : "closed";
}

/** The usual hours of a date's weekday, as [start, end] in minutes. */
function weeklyRanges(model: ProfileModel, date: string): Array<[number, number]> {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  if (model.openingWeek) {
    return model.openingWeek.intervals.filter((interval) => interval.weekday === weekday)
      .map((interval) => (interval.allDay ? [0, 1440] : [interval.startMinute, interval.endMinute]));
  }
  const row = model.openingHours.length ? rowsFrom(model)[(weekday + 6) % 7] : undefined;
  return row?.open ? [[minuteOf(row.start), minuteOf(row.end)]] : [];
}

/** The hours the page follows on a date: its special date, else the weekday's. */
function rangesOn(model: ProfileModel, date: string): Array<[number, number]> {
  const special = winning(model.openingExceptions ?? [], date);
  return special ? special.hours.map((range) => [range.startMinute, range.endMinute]) : weeklyRanges(model, date);
}

/** The times a "Different hours" row starts from: what a longer special date or the week has today, else 09:00 to 17:00. */
export function startingRow(model: ProfileModel, today: string, timezone: string, now: Date): SpecialRow {
  const base = { ...newSpecialRow(timezone, now), from: today, to: today, open: true };
  const first = rangesOn({ ...model, openingExceptions: (model.openingExceptions ?? []).filter((each) => !isToday(each, today)) }, today)[0];
  return first ? { ...base, start: timeOf(first[0]), end: timeOf(first[1]) } : base;
}

/** Writes today's row over today's own special date, or adds it; null when the list is full. */
export function withToday(model: ProfileModel, row: SpecialRow): ProfileModel | null {
  const list = model.openingExceptions ?? [];
  const entry = withSpecialRows(model, [row]).openingExceptions![0]!;
  const last = list.filter((each) => isToday(each, row.from)).at(-1);
  const index = last ? list.lastIndexOf(last) : -1;
  if (index < 0 && list.length >= MAX_SPECIAL_DATES) return null;
  return { ...model, openingExceptions: index < 0 ? [...list, entry] : list.map((each, position) => (position === index ? entry : each)) };
}

export function withoutToday(model: ProfileModel, today: string): ProfileModel {
  return { ...model, openingExceptions: (model.openingExceptions ?? []).filter((each) => !isToday(each, today)) };
}

/** The special dates exactly as they were (no list stays no list). */
export function withDates(model: ProfileModel, dates: OpeningException[] | undefined): ProfileModel {
  const next = { ...model };
  if (dates) next.openingExceptions = dates;
  else delete next.openingExceptions;
  return next;
}

function minuteNow(timezone: string, now: Date): number {
  try {
    return minuteOf(new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now));
  } catch {
    return now.getUTCHours() * 60 + now.getUTCMinutes();
  }
}

/** "HH:MM" when yesterday's hours run past midnight and have not ended yet, else null. */
export function lastNightUntil(model: ProfileModel, today: string, timezone: string, now: Date): string | null {
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const minute = minuteNow(timezone, now);
  const running = rangesOn(model, yesterday).find(([start, end]) => end <= start && minute < end);
  return running ? timeOf(running[1]) : null;
}

/** Whether the guest page can show a special date at all: it needs a week, or hours rows it can read (opening-schedule.ts). */
export function pageShowsSpecialDates(model: ProfileModel): boolean {
  if (model.openingWeek) return true;
  return model.openingHours.length > 0 && model.openingHours.every((row) =>
    ["closed", "مغلق"].includes(row.hours.trim().toLowerCase()) || /^\d{1,2}:\d{2}\s*[–—-]\s*\d{1,2}:\d{2}$/.test(row.hours.trim()));
}
