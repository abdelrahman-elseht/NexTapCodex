// Owns the "ways" screen's rules over the order times: the one answer every way shares, the margin before closing, and a
// chosen week as groups of days with the same times. The stored shape is domain/order-times.ts's; a day's times that are
// not touched are kept exactly. Excludes what is drawn and the saving. Pure: no DOM, no network.
import type { OwnInterval, OrderTimes } from "@/workers/phase1-foundation/src/domain/order-times";
import { typeTimes, weekFromHours, type OrderMode, type TimesKind } from "../../live-editor/editors/order-times-model";
import { rangesName } from "../../live-editor/editors/hours-days";
import { DAY_NAMES, minuteOf, timeOf } from "../../live-editor/editors/hours-model";
import type { OwnerOrderModes } from "@/workers/phase1-foundation/src/domain/order-modes";
import type { Locale } from "../../onboarding/types";

/** Weekdays (0 is Sunday) in the order they are shown, Saturday first. */
export const WEEK: readonly number[] = [6, 0, 1, 2, 3, 4, 5];
export const dayName = (weekday: number, locale: Locale): string => DAY_NAMES[locale][(weekday + 6) % 7]!;

/** The kind every one of these ways has; null when they differ. */
export function sharedKind(times: OrderTimes, ways: readonly OrderMode[]): TimesKind | null {
  const kinds = new Set(ways.map((way) => times[way]?.kind ?? "hours"));
  return kinds.size === 1 ? [...kinds][0]! : null;
}

/** `times` with every one of these ways set to `kind`; a way already of that kind keeps its details. */
export function withKind(times: OrderTimes, ways: readonly OrderMode[], kind: TimesKind, hours: OwnerOrderModes["hours"]): OrderTimes {
  const next: OrderTimes = { ...times };
  // the week a way already chose, so "all ways" start from the same one
  const chosen = ways.map((way) => times[way]).find((choice) => choice?.kind === "own");
  for (const way of ways) {
    if ((next[way]?.kind ?? "hours") === kind) continue;
    if (kind === "hours") delete next[way];
    else if (kind === "always") next[way] = { kind: "always" };
    else next[way] = { kind: "own", week: chosen?.kind === "own" ? chosen.week : weekFromHours(hours) };
  }
  return next;
}

/** Minutes after closing that the ways following the hours still take orders (negative: they stop before); null when
 *  they differ. */
export function sharedClose(times: OrderTimes, ways: readonly OrderMode[]): number | null {
  const values = new Set(ways.map((way) => times[way]).filter((choice) => !choice || choice.kind === "hours").map((choice) => (choice?.kind === "hours" ? choice.close : 0)));
  return values.size > 1 ? null : [...values][0] ?? 0;
}

/** Every way following the hours stops `minutes` before closing (0: at closing). A margin after opening is kept. */
export function withStop(times: OrderTimes, ways: readonly OrderMode[], minutes: number): OrderTimes {
  const next: OrderTimes = { ...times };
  for (const way of ways) {
    const choice = next[way];
    if (choice && choice.kind !== "hours") continue;
    const open = choice?.open ?? 0;
    if (!open && !minutes) delete next[way]; else next[way] = { kind: "hours", open, close: 0 - minutes };
  }
  return next;
}

export const weekOfWay = (times: OrderTimes, way: OrderMode): OwnInterval[] => {
  const form = typeTimes(times[way]);
  return form.kind === "own" ? form.week ?? [] : [];
};

const rangesOf = (week: readonly OwnInterval[], weekday: number) => week.filter((each) => each.weekday === weekday)
  .sort((a, b) => a.startMinute - b.startMinute)
  .map((each) => (each.allDay ? { start: "00:00", end: "00:00" } : { start: timeOf(each.startMinute), end: timeOf(each.endMinute % 1440) }));

export type DayGroup = { days: number[]; name: string; times: string; open: boolean; start: string; end: string };

/** The week from Saturday, days next to each other with the same times as one line. */
export function dayGroups(week: readonly OwnInterval[], locale: Locale): DayGroup[] {
  const groups: Array<{ days: number[]; ranges: ReturnType<typeof rangesOf> }> = [];
  for (const weekday of WEEK) {
    const ranges = rangesOf(week, weekday);
    const last = groups.at(-1);
    if (last && JSON.stringify(last.ranges) === JSON.stringify(ranges)) last.days.push(weekday); else groups.push({ days: [weekday], ranges });
  }
  const ar = locale === "ar";
  return groups.map(({ days, ranges }) => {
    const first = dayName(days[0]!, locale), lastName = dayName(days.at(-1)!, locale);
    const name = days.length === 7 ? (ar ? "كل يوم" : "Every day") : days.length === 1 ? first
      : days.length === 2 ? (ar ? `${first} و${lastName}` : `${first} and ${lastName}`) : ar ? `${first} إلى ${lastName}` : `${first} to ${lastName}`;
    return { days, name, times: rangesName(ranges, locale), open: ranges.length > 0, start: ranges[0]?.start ?? "09:00", end: ranges[0]?.end ?? "17:00" };
  });
}

/** `week` with these days given one time, or closed; the other days stay as they were. */
export function setDays(week: readonly OwnInterval[], days: readonly number[], value: { open: boolean; start: string; end: string }): OwnInterval[] {
  const rest = week.filter((each) => !days.includes(each.weekday));
  const mine = value.open ? days.map((weekday) => ({ weekday, startMinute: minuteOf(value.start), endMinute: minuteOf(value.end), allDay: false })) : [];
  return [...rest, ...mine].sort((a, b) => a.weekday - b.weekday || a.startMinute - b.startMinute);
}

/** The chosen week in one line, for the row under the choice. */
export const weekWords = (week: readonly OwnInterval[], locale: Locale): string =>
  week.length ? dayGroups(week, locale).map((group) => `${group.name}${locale === "ar" ? "، " : ", "}${group.times}`).join(locale === "ar" ? "؛ " : "; ")
    : (locale === "ar" ? "مغلق كل الأيام" : "Closed every day");
