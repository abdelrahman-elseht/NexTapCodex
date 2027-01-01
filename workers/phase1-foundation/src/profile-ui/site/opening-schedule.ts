// Builds the café's hours in the compact form the page's open-status.js reads (the hero line's data-hours), so the guest's
// phone works out "Open now · until 5:00 PM" or "Closed now · opens tomorrow at 8:00 AM" by itself, with no server call.
// Source order: the structured week (openingWeek, from the owner's hours editor or a weekly-hours schedule), else the
// hours rows when every row is a plain weekday with "HH:MM–HH:MM" or Closed. Special dates (openingExceptions) replace a
// day's hours. Returns null, and the page shows the owner's own status text, when there are no usable hours or a
// published open or closed schedule is live (openOverride).
import type { BusinessProfileViewModel } from "../profile-view-model";
import { weekdayOf } from "./opening-hours-groups";

/** tz: IANA time zone; w: [weekday (0 Sunday), start minute, end minute]; x: [from, to, [[start, end]]], YYYY-MM-DD, the most specific first. */
export interface OpeningScheduleData {
  tz: string;
  w: Array<[number, number, number]>;
  x: Array<[string, string, Array<[number, number]>]>;
}

/** Used when hours exist but no time zone was saved with them (hours written before the editor saved one). */
export const DEFAULT_OPENING_TIMEZONE = "Africa/Cairo";
export const MAX_SPECIAL_DATES = 60;
const DAY = 1440;
const isoDate = /^\d{4}-\d{2}-\d{2}$/;
const hoursText = /^(\d{1,2}):(\d{2})\s*[–—-]\s*(\d{1,2}):(\d{2})$/;
/** A day's hours row when it is closed. */
export const CLOSED_ROW = { en: "Closed", ar: "مغلق" } as const;
const closedText = new Set<string>(Object.values(CLOSED_ROW).map((text) => text.toLowerCase()));

const isMinute = (value: unknown, max = DAY): value is number => Number.isInteger(value) && Number(value) >= 0 && Number(value) <= max;

export function isTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function weekFromStructured(week: NonNullable<BusinessProfileViewModel["openingWeek"]>): OpeningScheduleData["w"] | null {
  if (!Array.isArray(week.intervals)) return null;
  const rows: OpeningScheduleData["w"] = [];
  for (const interval of week.intervals) {
    if (!interval || !Number.isInteger(interval.weekday) || interval.weekday < 0 || interval.weekday > 6) return null;
    if (interval.allDay) { rows.push([interval.weekday, 0, DAY]); continue; }
    if (!isMinute(interval.startMinute, DAY - 1) || !isMinute(interval.endMinute, DAY)) return null;
    rows.push([interval.weekday, interval.startMinute, interval.endMinute]);
  }
  return rows;
}

/** The week from the hours rows, or null when any row is not a plain weekday with hours or Closed. */
function weekFromRows(rows: BusinessProfileViewModel["openingHours"]): OpeningScheduleData["w"] | null {
  if (!rows.length) return null;
  const week: OpeningScheduleData["w"] = [];
  for (const row of rows) {
    const weekday = weekdayOf(row.day);
    if (weekday === undefined) return null;
    const hours = row.hours.trim();
    if (closedText.has(hours.toLowerCase())) continue;
    const match = hoursText.exec(hours);
    if (!match) return null;
    const start = Number(match[1]) * 60 + Number(match[2]);
    const end = Number(match[3]) * 60 + Number(match[4]);
    if (start >= DAY || end > DAY) return null;
    week.push([weekday, start, end]);
  }
  return week;
}

const daysBetween = (from: string, to: string) => Date.parse(to) - Date.parse(from);

/** Special dates still to come (or today), at most 60: the nearest are kept. The most specific comes first, since
 *  open-status.js takes the first entry that covers a date: the shortest range, and between equal ranges the one the owner
 *  added last (a day off inside Ramadan hours closes that day). A malformed entry is left out. */
function specialDates(entries: BusinessProfileViewModel["openingExceptions"], today: string): OpeningScheduleData["x"] {
  if (!Array.isArray(entries)) return [];
  const lastAddedFirst = entries.flatMap((entry): OpeningScheduleData["x"] => {
    if (!entry || typeof entry.from !== "string" || !isoDate.test(entry.from)) return [];
    const to = typeof entry.to === "string" && isoDate.test(entry.to) && entry.to >= entry.from ? entry.to : entry.from;
    if (to < today || !Array.isArray(entry.hours)) return [];
    const hours = entry.hours.filter((range) => range && isMinute(range.startMinute, DAY - 1) && isMinute(range.endMinute))
      .map((range): [number, number] => [range.startMinute, range.endMinute]);
    return [[entry.from, to, hours]];
  }).reverse();
  const nearest = new Set([...lastAddedFirst].sort((a, b) => a[0].localeCompare(b[0])).slice(0, MAX_SPECIAL_DATES));
  // The sort is stable, so ranges of the same length stay in last-added-first order.
  return lastAddedFirst.filter((row) => nearest.has(row)).sort((a, b) => daysBetween(a[0], a[1]) - daysBetween(b[0], b[1]));
}

/** The hours as stored, read once: the time zone, the week (null when none is usable) and the coming special dates. Also
 *  what the ordering times are compiled from (domain/order-times.ts), so hours are never read a second way.
 *  now: the render time; special dates that ended more than a day before it (any time zone) are dropped. */
export function openingParts(model: BusinessProfileViewModel, now: Date = new Date()):
  { tz: string; week: OpeningScheduleData["w"] | null; x: OpeningScheduleData["x"] } {
  const week = model.openingWeek ? weekFromStructured(model.openingWeek) : weekFromRows(model.openingHours);
  const tz = isTimeZone(model.openingWeek?.timezone) ? model.openingWeek.timezone : DEFAULT_OPENING_TIMEZONE;
  const yesterday = new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10);
  return { tz, week, x: specialDates(model.openingExceptions, yesterday) };
}

/** What the hero's status line carries; null when the page shows the owner's status text instead. */
export function openingScheduleData(model: BusinessProfileViewModel, now: Date = new Date()): OpeningScheduleData | null {
  if (model.openOverride) return null;
  const { tz, week, x } = openingParts(model, now);
  // No open hour at all reads as "hours not set", not as closed for good.
  return week && (week.length || x.length) ? { tz, w: week, x } : null;
}
