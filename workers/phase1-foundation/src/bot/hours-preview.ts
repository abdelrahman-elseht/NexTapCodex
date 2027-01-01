// Owns working out a change of the opening hours and saying it before a yes: each changed day's old and new hours, menu times left outside the
// new ones, a café that would be closed now, and when it opens again by itself. Also the list of the hours as they are. Writes nothing.
import { weekdayOf } from "../domain/cafe-day";
import { DomainError } from "../domain/errors";
import { siteMenuTimes, type MenuTime } from "../domain/menu-times";
import { hoursOn, neverSet, withChange, type DayHours, type Hours, type HoursChange } from "../domain/opening-hours-edit";
import { activeStops, ORDER_STOP_TYPES } from "../domain/order-stops";
import { localDay } from "../domain/loyalty";
import { isOver, isWholeDay } from "../domain/special-menu-days";
import { isSkip } from "../domain/special-menu-change";
import { dayName, openingHoursRows } from "../profile-ui/site/opening-hours-groups";
import { stateWith, unreadable, type HoursPage } from "./hours-page";
import { hoursText as words } from "./hours-texts";
import type { HoursDraft } from "./session";
import { shownName } from "./special-menu-preview";
import { specialText } from "./special-menu-texts";

/** Days in a row that say the same are one line. */
const grouped = (days: ReadonlyArray<{ weekday: number; text: string }>, line: (day: string, text: string) => string) =>
  openingHoursRows(days.map(({ weekday, text }) => ({ day: dayName(weekday, "ar"), hours: text })), "ar").map(({ row }) => line(row.day, row.hours));
const WEEK = [6, 0, 1, 2, 3, 4, 5];

/** A day's new hours, or the side that is still to be asked. */
function hoursOf(wish: HoursDraft, old: DayHours): DayHours | "open" | "close" {
  if (wish.closed) return [];
  if (wish.allDay) return [[0, 1440]];
  const times = wish.times!.map(({ minute }) => minute);
  if (times.length > 1) return Array.from({ length: times.length / 2 }, (_, at): [number, number] => [times[at * 2]!, times[at * 2 + 1]!]);
  const [range] = old, other = wish.only === "close" ? "open" : "close";
  if (old.length !== 1 || !range || range[1] - range[0] === 1440) return other;
  const next: [number, number] = other === "open" ? [range[0], times[0]!] : [times[0]!, range[1]];
  return next[0] === next[1] ? other : [next];
}

const until = (state: { at: number | null; wd: number } | null) => state?.at === null || !state ? null : words.when(state.at, state.wd);

const inside = (hours: DayHours, [from, to]: [number, number]) => hours.some(([start, end]) => start <= from && to <= (end > start ? end : end + 1440));
const meets = (hours: DayHours, [from, to]: [number, number]) => hours.some(([start, end]) => start < to && from < (end > start ? end : end + 1440));
/** Menu times and special menus that run on one of these days and do not fit its new hours. */
function outside(times: readonly MenuTime[], days: ReadonlyArray<{ weekday: number; date?: string; now: DayHours }>, today: string): string[] {
  return times.filter((time) => !isSkip(time) && !isOver(time, today) && !isWholeDay(time)).flatMap((time) => {
    const on = days.filter(({ weekday, date }) => (!time.days || time.days.includes(weekday)) && (!date || (!(time.from && date < time.from) && !(time.to && date > time.to)))
      && (date || !time.from || !time.to || Array.from({ length: Math.min(7, (Date.parse(time.to) - Date.parse(time.from)) / 86_400_000 + 1) }, (_, at) => weekdayOf(new Date(Date.parse(time.from!) + at * 86_400_000).toISOString())).includes(weekday)));
    const ranges = siteMenuTimes.hours(time, 0).map(([from, to]): [number, number] => [from, to]);
    if (!on.some(({ now }) => ranges.some((range) => !inside(now, range)))) return [];
    return [words.menuOutside(shownName(time), specialText.hoursOf(time.hours), !on.some(({ now }) => ranges.some((range) => meets(now, range))))];
  });
}

export type HoursPlan = { ask: "open" | "close" } | { same: true } | { change: HoursChange; shown: string; done: string };

/** The change as the owner will see it. Throws a DomainError when these hours cannot be saved. */
export function planHours(page: HoursPage, wish: HoursDraft, now: Date): HoursPlan {
  const { today } = page, date = wish.act === "week" ? undefined : wish.act === "date" ? wish.date! : today, stored = page.weekScheduled ? { ...page.shown, orderTimes: page.stored.orderTimes } : page.stored;
  const closing = wish.act === "today", opening = wish.act === "open";
  const days: Array<{ weekday: number; date?: string; was: DayHours | null; now: DayHours }> = [];
  for (const weekday of date ? [weekdayOf(date)] : wish.days!) {
    const read = hoursOn(stored, date ?? weekday, now);
    // a week that cannot be read is replaced whole, or left to the app
    if (!read && !closing && !(wish.days?.length === 7 && !wish.only)) throw unreadable();
    const next = closing ? [] : opening ? hoursOn(stored, weekday) ?? [] : hoursOf(wish, read ?? []);
    if (typeof next === "string") return { ask: next };
    days.push({ weekday, ...(date ? { date } : {}), was: neverSet(stored) && !read?.length ? null : read, now: next });
  }
  const text = words.hours, changed = days.filter(({ was, now: next }) => !was || text(was) !== text(next));
  if (!changed.length) return { same: true };
  const change: HoursChange = date ? { kind: "date", date, hours: opening ? null : changed[0]!.now } : { kind: "week", days: changed.map(({ weekday, now: hours }) => ({ weekday, hours })) };
  const after = withChange<Partial<Hours>>(stored, change, page), state = stateWith(page, after, now), next = until(state);
  // old hours that are not known are not said
  const both = ({ was, now: next }: (typeof days)[number]) => was ? words.change(text(was), text(next)) : text(next);
  const line = date ? [`• ${both(changed[0]!)}`] : grouped(changed.map((day) => ({ weekday: day.weekday, text: both(day) })), words.list);
  const lines = date ? words.list(words.onDate(date, today), text(changed[0]!.now)) : grouped(changed.map((day) => ({ weekday: day.weekday, text: text(day.now) })), words.list).join("\n");
  const menus = outside(page.menuTimes, changed, today), waits = page.draftDiffers ? [words.draftWaits] : [];
  if (closing) {
    const back = words.reopens(next);
    return { change, done: words.closed(words.onDate(today, today), back), shown: [words.confirmToday(words.onDate(today, today)), ...line, state ? words.noNewOrders : words.noNewOrdersOnly, back, words.earlier, words.arriving, ...waits, words.askClose].join("\n") };
  }
  const closes = !state?.open && state && stateWith(page, stored, now)?.open !== false ? [words.closedNow(next)] : [];
  if (opening) return { change, done: words.opened(text(changed[0]!.now)), shown: [words.confirmOpen(words.onDate(today, today)), ...line, ...waits, words.askOpen].join("\n") };
  const modes = { onsite: "dine_in", delivery: "delivery", pickup: "pickup" } as const;
  const own = Object.entries(stored.orderTimes ?? {}).flatMap(([mode, choice]) => choice.kind === "hours" ? [] : [words.typeName(modes[mode as keyof typeof modes])]);
  return { change, done: words.done(lines), shown: [date ? words.confirmDate(words.onDate(date, today)) : words.confirmWeek, ...line, ...(date ? [words.thenUsual] : []), ...menus, ...closes,
    ...(date && wish.closed ? [words.earlier] : []), ...(own.length && !(date && wish.closed) ? [words.ownTimes(own)] : []), ...(page.override ? [words.overridden] : []), ...waits, words.ask].join("\n") };
}

/** Days ahead whose special hours the list names. */
const AHEAD_DAYS = 14;
/** The hours guests see; `onlyNow` leaves out the week. */
export function hoursList(page: HoursPage, stopsJson: string | null, now: Date, onlyNow: boolean): string {
  const { shown, today, override } = page, at = now.getTime(), clockAt = (ms: number) => words.when(minutesFromToday(ms, page, now), weekdayOf(localDay(now, page.timeZone)));
  const week = WEEK.map((weekday) => ({ weekday, hours: hoursOn(shown, weekday, now) })), known = !neverSet(shown);
  const list = !known ? [words.notSet] : week[0]!.hours === null ? [words.yours, ...shown.openingHours.map((row) => words.list(row.day, row.hours))]
    : onlyNow ? [words.list(words.onDate(today, today), words.hours(hoursOn(shown, today, now)!))] : [words.yours, ...grouped(week.map(({ weekday, hours }) => ({ weekday, text: words.hours(hours!) })), words.list)];
  const last = new Date(Date.parse(today) + AHEAD_DAYS * 86_400_000).toISOString().slice(0, 10), dates = (shown.openingExceptions ?? []).filter(({ from, to }) => (to || from) >= today && from <= last);
  const special = onlyNow || !dates.length ? [] : [words.special, ...dates.map(({ from, to, hours }) => words.list(!to || from === to ? words.onDate(from, today) : specialText.range(from, to), words.hours(hours.map(({ startMinute, endMinute }) => [startMinute, endMinute]))))];
  const state = stateWith(page, shown, now), stops = activeStops(stopsJson, at), running = ORDER_STOP_TYPES.filter((type) => stops[type]);
  return [...list, ...special, override ? words.override(override.open, override.until === null ? null : clockAt(override.until)) : state ? (state.open ? words.openUntil : words.closedUntil)(until(state)) : "",
    ...(running.length ? [words.stops, ...running.map((type) => words.stopped(words.typeName(type), stops[type]!.until === null ? null : clockAt(stops[type]!.until!)))] : [])].filter(Boolean).join("\n");
}

/** An instant as minutes from the start of the café's calendar day, as hoursText.when takes it. */
export function minutesFromToday(ms: number, { timeZone }: Pick<HoursPage, "timeZone">, now: Date): number {
  const wall = (at: number) => Date.parse(`${new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short", timeStyle: "medium" }).format(at).replace(" ", "T")}Z`), today = wall(now.getTime());
  return Math.floor((wall(ms) - (today - today % 86_400_000)) / 60_000);
}

export const hoursRefusals: Readonly<Record<string, string>> = { hours_unreadable: words.unreadable, hours_all_closed: words.allClosed, schedule_overlap: words.overlap, invalid_weekly_hours: words.overlap,
  too_many_special_dates: words.tooMany, hours_too_long: words.inApp };
export function hoursRefusal(error: unknown): string {
  if (!(error instanceof DomainError) || !hoursRefusals[error.code]) throw error;
  return hoursRefusals[error.code]!;
}
