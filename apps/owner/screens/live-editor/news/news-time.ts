// Owns the clock sums of "Today's news": what the page follows today (special date, else the week), whether last night's
// hours still run, when "until we close today" and "until a day I pick" end, and which planned changes are running now.
// "Today" is the calendar date in the café's time zone. Excludes the screen and reading or writing schedules (news-api.ts).
import { announcementText } from "@/workers/phase1-foundation/src/domain/schedule-validation";
import { localInputToUtc, utcToLocalInput } from "@/apps/owner/schedule-time";
import type { OpeningException, ProfileModel } from "../profile-model";
import { minuteOf, rowsFrom, timeOf } from "../editors/hours-model";

export type PlannedChange = {
  id: string; kind: string; revision: number; generation: number; state: string; cancelledAt?: string | null;
  startsAtUtc?: string | null; endsAtUtc?: string | null; published?: unknown; draft?: unknown;
};

/** The café's clock, in the order publishing picks it (domain/publication.ts): the owner's pick, the hours', the page's. */
export function cafeZone(model: ProfileModel, pageZone?: string): string {
  return model.cafeTimeZone || model.openingWeek?.timezone || pageZone || "Africa/Cairo";
}

const DAY = 86_400_000;
export const addDays = (date: string, days: number): string => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

const span = (entry: OpeningException) => Date.parse(entry.to || entry.from) - Date.parse(entry.from);

/** The special date the page follows on `date`: the shortest range, and between equal ones the one added last. */
function winning(entries: OpeningException[], date: string): OpeningException | undefined {
  return entries.filter((entry) => entry.from <= date && date <= (entry.to || entry.from))
    .reduce<OpeningException | undefined>((best, entry) => (!best || span(entry) <= span(best) ? entry : best), undefined);
}

/** The usual hours of a date's weekday, as [start, end] in minutes. */
function weeklyRanges(model: ProfileModel, date: string): Array<[number, number]> {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  if (model.openingWeek) {
    return model.openingWeek.intervals.filter((interval) => interval.weekday === weekday)
      .map((interval): [number, number] => (interval.allDay ? [0, 1440] : [interval.startMinute, interval.endMinute]));
  }
  const row = model.openingHours.length ? rowsFrom(model)[(weekday + 6) % 7] : undefined;
  return row?.open ? [[minuteOf(row.start), minuteOf(row.end)]] : [];
}

/** The hours the page follows on a date: its special date, else the weekday's. Earliest first. */
export function rangesOn(model: ProfileModel, date: string): Array<[number, number]> {
  const special = winning(model.openingExceptions ?? [], date);
  const ranges: Array<[number, number]> = special ? special.hours.map((range) => [range.startMinute, range.endMinute]) : weeklyRanges(model, date);
  return [...ranges].sort((a, b) => a[0] - b[0]);
}

/** Whether the page has hours it can follow: a week, or rows it can read (opening-schedule.ts). */
export function hasHours(model: ProfileModel): boolean {
  if (model.openingWeek) return model.openingWeek.intervals.length > 0 || Boolean(model.openingExceptions?.length);
  return model.openingHours.length > 0 && model.openingHours.every((row) =>
    ["closed", "مغلق"].includes(row.hours.trim().toLowerCase()) || /^\d{1,2}:\d{2}\s*[–—-]\s*\d{1,2}:\d{2}$/.test(row.hours.trim()));
}

/** The date and "HH:MM" on the café's clock. */
export function wallNow(zone: string, now: Date): { date: string; time: string } {
  const local = utcToLocalInput(now.toISOString(), zone) || now.toISOString().slice(0, 16);
  return { date: local.slice(0, 10), time: local.slice(11, 16) };
}

/** "HH:MM" when yesterday's hours run past midnight and have not ended yet, else null. */
export function lastNightUntil(model: ProfileModel, zone: string, now: Date): string | null {
  const { date, time } = wallNow(zone, now);
  const running = rangesOn(model, addDays(date, -1)).find(([start, end]) => end <= start && minuteOf(time) < end);
  return running ? timeOf(running[1]) : null;
}

/** The end of a day: midnight after it. */
export const endOfDay = (date: string, zone: string): string => localInputToUtc(`${addDays(date, 1)}T00:00`, zone);

export type Closing = { at: string; /** The café's closing time, else midnight: closed today, already closed, or no hours. */ closes: boolean; time: string };

/** When "until we close today" ends. `closedByPlan`: a planned change has the café closed now. */
export function closingToday(model: ProfileModel, zone: string, now: Date, closedByPlan = false): Closing {
  const { date } = wallNow(zone, now);
  const midnight: Closing = { at: endOfDay(date, zone), closes: false, time: "00:00" };
  if (closedByPlan || !hasHours(model)) return midnight;
  const at = (day: string, minute: number): Closing => ({
    at: localInputToUtc(`${day}T${timeOf(minute % 1440)}`, zone), closes: true, time: timeOf(minute % 1440),
  });
  const night = lastNightUntil(model, zone, now);
  if (night) return at(date, minuteOf(night));
  // The latest end of today's hours; one at or before its start is tomorrow morning.
  const ends = rangesOn(model, date).map(([start, end]) => (end <= start ? end + 1440 : end));
  if (!ends.length) return midnight;
  const last = Math.max(...ends);
  if (last === 1440) return midnight;
  const closing = at(last > 1440 ? addDays(date, 1) : date, last);
  return Date.parse(closing.at) > now.getTime() ? closing : midnight;
}

/** Planned changes of one kind that run now, in the order publishing applies them: the last one is what guests see. */
export function running(items: readonly PlannedChange[], kind: string, now: Date): PlannedChange[] {
  const at = now.getTime();
  return items.filter((item) => item.kind === kind && !item.cancelledAt && (item.state === "active" || item.state === "scheduled")
      && item.published != null && (!item.startsAtUtc || Date.parse(item.startsAtUtc) <= at) && (!item.endsAtUtc || Date.parse(item.endsAtUtc) > at))
    .sort((a, b) => (a.startsAtUtc ?? "").localeCompare(b.startsAtUtc ?? "") || a.id.localeCompare(b.id));
}

/** A planned announcement's words as the page shows them (schedule-effects.ts). */
export function newsWords(item: PlannedChange, language: "en" | "ar"): string {
  const text = announcementText(item.published);
  return language === "ar" ? text.ar || text.en : text.en || text.ar;
}

/** The page with a running planned week in place of its own, as publishing draws it. */
export function withPlannedWeek(model: ProfileModel, items: readonly PlannedChange[], zone: string, now: Date): ProfileModel {
  const week = running(items, "weekly_hours", now).at(-1)?.published;
  return Array.isArray(week) ? { ...model, openingWeek: { timezone: zone, intervals: week as NonNullable<ProfileModel["openingWeek"]>["intervals"] } } : model;
}

/** The "how long" card and day that a running news' end stands for. */
export function choiceForEnd(endsAtUtc: string, closingAt: string, zone: string): { howLong: "close" | "day"; day: string } {
  if (Date.parse(endsAtUtc) === Date.parse(closingAt)) return { howLong: "close", day: "" };
  const local = utcToLocalInput(endsAtUtc, zone), date = local.slice(0, 10);
  return { howLong: "day", day: local.slice(11, 16) === "00:00" ? addDays(date, -1) : date };
}
