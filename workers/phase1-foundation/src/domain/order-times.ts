// Owns the ordering times' compile step: checks the owner's choice (`profile.orderTimes`, per order type) and works it out,
// with the opening hours, the special dates and a live open or closed schedule, into the plan the one rule reads
// (order-rule.ts has the plan's shape). Buffers, own times and closed days are all applied here, so the guest's phone and
// the order route only run open-status.js's hours logic. Hours are read by profile-ui/site/opening-schedule.ts alone.
// Excludes the rule itself (public/profile-assets/site/order-times.js), publishing (publication.ts) and every screen.
// No server-only imports, so the owner app can use it too.
//
// Map: OrderTimeChoice, OrderTimes, parseOrderTimes, compileOrderPlan.
import "../../public/profile-assets/site/open-status.js";
import type { BusinessProfileViewModel } from "../profile-ui/profile-view-model";
import { isTimeZone, openingParts, type OpeningScheduleData } from "../profile-ui/site/opening-schedule";
import { DomainError } from "./errors";
import type { OrderPlan, OrderType } from "./order-rule";
import type { OrderModeId } from "./profile-presentation";

export type OwnInterval = NonNullable<BusinessProfileViewModel["openingWeek"]>["intervals"][number];
/**
 * When one order type can be sent. "hours": the opening hours, `open` and `close` minutes added to each opening and each
 * closing (-120 to 120; negative is earlier). "own": its own week, in openingWeek's interval form. "always": any time.
 * "Off" is not stored here: the type is left out of orderModes.
 */
export type OrderTimeChoice =
  | { kind: "hours"; open: number; close: number }
  | { kind: "own"; week: OwnInterval[] }
  | { kind: "always" };
/** A type left out follows the opening hours with no buffer. */
export type OrderTimes = Partial<Record<OrderModeId, OrderTimeChoice>>;

const PLAN_TYPES: ReadonlyArray<[OrderModeId, OrderType]> = [["onsite", "dine_in"], ["delivery", "delivery"], ["pickup", "pickup"]];
const BUFFER_LIMIT = 120;
const OWN_INTERVAL_LIMIT = 14;
const DAY = 1440;
const WEEK = 7 * DAY;
/** Most single dates written for one "other hours" range inside a closed range. */
const SPLIT_DATE_LIMIT = 62;
const DAY_MS = 86_400_000;

type Range = [number, number];
type Windows = NonNullable<OrderPlan["m"]["delivery"]>;

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
const onlyKeys = (value: Record<string, unknown>, keys: string[]) => Object.keys(value).every((key) => keys.includes(key));
const wholeBetween = (value: unknown, min: number, max: number): value is number => Number.isInteger(value) && Number(value) >= min && Number(value) <= max;

function ownInterval(value: unknown): OwnInterval | null {
  const entry = record(value);
  if (!entry || !onlyKeys(entry, ["weekday", "startMinute", "endMinute", "allDay"]) || typeof entry.allDay !== "boolean" ||
      !wholeBetween(entry.weekday, 0, 6) || !wholeBetween(entry.startMinute, 0, DAY - 1) || !wholeBetween(entry.endMinute, 0, DAY)) return null;
  return { weekday: entry.weekday, startMinute: entry.startMinute, endMinute: entry.endMinute, allDay: entry.allDay };
}

function choiceOf(value: unknown): OrderTimeChoice | null {
  const choice = record(value);
  if (choice?.kind === "always" && onlyKeys(choice, ["kind"])) return { kind: "always" };
  if (choice?.kind === "hours" && onlyKeys(choice, ["kind", "open", "close"]) &&
      wholeBetween(choice.open, -BUFFER_LIMIT, BUFFER_LIMIT) && wholeBetween(choice.close, -BUFFER_LIMIT, BUFFER_LIMIT)) {
    return { kind: "hours", open: choice.open, close: choice.close };
  }
  if (choice?.kind === "own" && onlyKeys(choice, ["kind", "week"]) && Array.isArray(choice.week) && choice.week.length <= OWN_INTERVAL_LIMIT) {
    const week = choice.week.map(ownInterval);
    if (week.every((entry) => entry !== null)) return { kind: "own", week };
  }
  return null;
}

/** The owner's choice as stored on the profile draft; anything else is refused with invalid_order_times. */
export function parseOrderTimes(value: unknown): OrderTimes {
  if (value === undefined || value === null) return {};
  const source = record(value);
  if (!source || !onlyKeys(source, PLAN_TYPES.map(([mode]) => mode))) throw new DomainError("invalid_order_times", 422);
  return Object.fromEntries(Object.entries(source).map(([mode, entry]) => {
    const choice = choiceOf(entry);
    if (!choice) throw new DomainError("invalid_order_times", 422);
    return [mode, choice];
  }));
}

/** One day's windows, joined where they overlap or touch; an end at or before its start is after midnight. */
function joined(windows: Range[]): Range[] {
  const out: Range[] = [];
  for (const [start, end] of windows.map(([start, end]): Range => [start, end > start ? end : end + DAY]).sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1];
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else out.push([start, end]);
  }
  return out;
}

const byWeekday = (week: OpeningScheduleData["w"]): Range[][] =>
  Array.from({ length: 7 }, (_, weekday) => joined(week.filter((row) => row[0] === weekday).map((row): Range => [row[1], row[2]])));
const weekRows = (days: Range[][]): OpeningScheduleData["w"] =>
  days.flatMap((windows, weekday) => windows.map(([start, end]): [number, number, number] => [weekday, start, end]));
const ALL_DAY: Range[][] = Array.from({ length: 7 }, (): Range[] => [[0, DAY]]);

/**
 * The buffers on each window of a pattern that repeats every `period` minutes (null: it does not repeat). A 24-hour window
 * keeps its times. So does an edge another window runs across (the midnight between two touching days is not an opening or
 * a closing). A window the buffers empty is null.
 */
function buffered(windows: Range[], period: number | null, open: number, close: number): Array<Range | null> {
  const around = period === null ? [0] : [-period, 0, period];
  return windows.map(([start, end], index) => {
    if (end - start >= DAY) return [start, end];
    const touched = (test: (from: number, to: number) => boolean) => around.some((shift) =>
      windows.some(([from, to], other) => (shift !== 0 || other !== index) && test(from + shift, to + shift)));
    const from = touched((a, b) => a < start && start <= b) ? start : start + open;
    const to = touched((a, b) => a <= end && end < b) ? end : end + close;
    return to > from ? [from, to] : null;
  });
}

/** The opening hours with a type's buffers, and the weekdays they leave with no time. */
function followHours(week: OpeningScheduleData["w"], x: OpeningScheduleData["x"], open: number, close: number): { windows: Windows; emptied: number[] } {
  const days = byWeekday(week);
  const flat = days.flatMap((windows, weekday) => windows.map(([start, end]): Range => [weekday * DAY + start, weekday * DAY + end]));
  const moved = buffered(flat, WEEK, open, close);
  let next = 0;
  const after = days.map((windows, weekday) => windows.flatMap((): Range[] => {
    const window = moved[next++];
    return window ? [[window[0] - weekday * DAY, window[1] - weekday * DAY]] : [];
  }));
  return {
    windows: {
      w: weekRows(after),
      x: x.map(([from, to, hours]) => [from, to, buffered(joined(hours), from < to ? DAY : null, open, close).filter((window) => window !== null)]),
    },
    emptied: days.flatMap((windows, weekday) => windows.length && !after[weekday]!.length ? [weekday] : []),
  };
}

/**
 * The special dates of a type whose times they do not move (its own times, always on, or a cafe with no hours): only the
 * closed ones count. A more specific "other hours" date inside a closed range is not closed, so it gets the type's own
 * windows for that weekday, date by date.
 */
function closedDatesOnly(x: OpeningScheduleData["x"], days: Range[][], yesterday: string): OpeningScheduleData["x"] {
  return x.flatMap((entry, index): OpeningScheduleData["x"] => {
    const [from, to, hours] = entry;
    if (!hours.length) return [entry];
    const wider = x.slice(index + 1).filter((other) => !other[2].length && other[0] <= to && other[1] >= from);
    const out: OpeningScheduleData["x"] = [];
    if (!wider.length) return out;
    for (let ms = Date.parse(from > yesterday ? from : yesterday); ms <= Date.parse(to) && out.length < SPLIT_DATE_LIMIT; ms += DAY_MS) {
      const date = new Date(ms).toISOString().slice(0, 10);
      if (wider.some((other) => other[0] <= date && date <= other[1])) out.push([date, date, days[new Date(ms).getUTCDay()]!]);
    }
    return out;
  });
}

const openStatus = (globalThis as unknown as { SiteOpenStatus: { localNow(ms: number, tz: string): { y: number; m: number; d: number; min: number } } }).SiteOpenStatus;
/** The instant ms as the cafe's clock, "YYYY-MM-DDTHH:MM". */
function cafeTime(ms: number, tz: string): string {
  const now = openStatus.localNow(ms, tz);
  return new Date(Date.UTC(now.y, now.m - 1, now.d, 0, now.min)).toISOString().slice(0, 16);
}

/**
 * The plan of a profile as it is being published: after the schedules' effects (weekly hours, a live open or closed
 * schedule). `on` false is a page the owner has not turned the rule on for: nothing is blocked by hours, and a stop still
 * works. A stored choice that is not valid follows the hours. `emptied` is, per type, the weekdays (0 Sunday) its buffers
 * leave with no time, for the owner's screen.
 */
export function compileOrderPlan(profile: BusinessProfileViewModel, options: { now: Date; on: boolean }):
  { plan: OrderPlan & { at: number }; emptied: Partial<Record<OrderModeId, number[]>> } {
  const { week, x, tz: hoursZone } = openingParts(profile, options.now);
  // The same test as the hero line's: no open hour at all is "hours not set", not closed for good.
  const usable = week !== null && (week.length > 0 || x.some((entry) => entry[2].length > 0));
  const tz = isTimeZone(profile.openingWeek?.timezone) || usable || !isTimeZone(profile.pageTimeZone) ? hoursZone : profile.pageTimeZone;
  const plan: OrderPlan & { at: number } = { on: 1, tz, at: options.now.getTime(), m: {} };
  const emptied: Partial<Record<OrderModeId, number[]>> = {};
  if (!options.on) return { plan, emptied };

  // Only a live schedule's effect sets the end field (schedule-effects.ts); null is a stored schedule with no end.
  const live = profile.openOverrideEndsAtUtc === undefined ? undefined : profile.openOverride;
  const end = live ? Date.parse(profile.openOverrideEndsAtUtc ?? "") : Number.NaN;
  // Closed with no end: never open, until a publish without the schedule.
  if (live === "closed" && Number.isNaN(end)) {
    for (const [, type] of PLAN_TYPES) plan.m[type] = { w: [], x: [] };
    return { plan, emptied };
  }
  if (live && !Number.isNaN(end)) plan.o = [live === "open" ? 1 : 0, end, cafeTime(end, tz)];

  const source = record(profile.orderTimes);
  const yesterday = new Date(options.now.getTime() - DAY_MS).toISOString().slice(0, 10);
  const closedDates = x.some((entry) => !entry[2].length);
  for (const [mode, type] of PLAN_TYPES) {
    const choice = choiceOf(source?.[mode]) ?? { kind: "hours", open: 0, close: 0 };
    if (choice.kind === "own") {
      const days = byWeekday(choice.week.map((entry) => entry.allDay ? [entry.weekday, 0, DAY] : [entry.weekday, entry.startMinute, entry.endMinute]));
      plan.m[type] = { w: weekRows(days), x: closedDatesOnly(x, days, yesterday), own: 1 };
    } else if (live === "open" && Number.isNaN(end)) {
      continue; // open with no end: every type that does not keep its own times
    } else if (choice.kind === "hours" && usable) {
      const followed = followHours(week, x, choice.open, choice.close);
      plan.m[type] = followed.windows;
      if (followed.emptied.length) emptied[mode] = followed.emptied;
    } else if (closedDates) {
      plan.m[type] = { w: weekRows(ALL_DAY), x: closedDatesOnly(x, ALL_DAY, yesterday) };
    }
  }
  return { plan, emptied };
}
