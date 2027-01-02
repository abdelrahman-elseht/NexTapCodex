// Owns what the report page counts for one day, 7 days or 30: the Sales page's own sums (../order-history/sales.ts), the late and
// lost orders of each hour, and the hours in the order a café's day runs. Pure; the sections draw it.
import type { LateOrder, Quiet, ReportPageAnswer, WeekBefore } from "@/workers/phase1-foundation/src/domain/report-page";
import { activeSteps, addDays, arabicNames, daysIn, neverSold, summarise, summaryBefore, type Money, type SalesData, type ServerSalesDay, type Summary } from "../order-history/sales";
import type { Locale } from "../order-history/sales-copy";

/** A day ("2026-11-13"), or the last 7 or 30 days. */
export type Period = string;
export const isRange = (period: Period): period is "7" | "30" => period === "7" || period === "30";

/** How many days back can be opened one by one, today included (the Worker's REPORT_DAYS). */
const DAYS = 14;
export const dayList = (answer: ReportPageAnswer): string[] => Array.from({ length: DAYS }, (_, at) => addDays(answer.sales.today, at + 1 - DAYS));

/** What the address asks for: ?range=7, ?range=30 or ?day=2026-11-13; a day that cannot be opened is yesterday. With neither,
 *  the day that just ended: yesterday until noon. */
export function firstPeriod(answer: ReportPageAnswer, search: string): Period {
  const asked = new URLSearchParams(search), range = asked.get("range") ?? "", day = asked.get("day"), yesterday = addDays(answer.sales.today, -1);
  if (isRange(range)) return range;
  if (day !== null) return dayList(answer).includes(day) ? day : yesterday;
  return answer.sales.hour < 12 ? yesterday : answer.sales.today;
}

export type View = {
  period: Period; today: string; currency: string; days: ServerSalesDay[]; sum: Summary;
  /** The same weekday a week before; null for a range or when there is none. */
  week: WeekBefore | null;
  /** The range before, for 7 and 30 days. */
  before: Summary | null;
  best: Array<{ key: string; name: string; quantity: number; minor: number }>; unsold: string[];
  lost: { orders: number; cancelled: number; waiting: number; money: Money; byHour: number[] };
  late: { orders: number; minutes: number; byHour: number[]; list: Array<LateOrder & { day: string }> };
  /** False when the times of these days were not kept: then nothing is said about late orders. */
  timed: boolean;
  quiet: Quiet | null;
  /** The hours to draw, in the café's order, the quiet ones included. */
  hours: number[];
};

const byHourOf = (days: ReadonlyArray<Record<string, number>>) => {
  const hours = new Array<number>(24).fill(0);
  for (const day of days) for (const [hour, count] of Object.entries(day)) hours[Number(hour)]! += count;
  return hours;
};
const total = (counts: readonly number[]) => counts.reduce((sum, count) => sum + count, 0);

export function viewOf(answer: ReportPageAnswer, period: Period, locale: Locale): View {
  const data: SalesData = locale === "ar" ? arabicNames(answer.sales) : answer.sales;
  const range = isRange(period);
  const days = range ? daysIn(data, period, null) : data.days.filter((day) => day.day === period);
  const sum = summarise(days, data.today), held = new Set(days.map((day) => day.day));
  const times = answer.times.days.filter((day) => held.has(day.day));
  const lostMoney: Money = {};
  for (const each of [sum.lost.cancelled.money, sum.lost.waiting.money]) for (const [code, minor] of Object.entries(each)) if (minor > 0) lostMoney[code] = (lostMoney[code] ?? 0) + minor;
  const late = byHourOf(times.map((day) => day.late)), lost = byHourOf(times.map((day) => day.lost));
  const quiet = range ? answer.quiet[period] : answer.quiet.days[period] ?? null;
  const shut = new Set(quiet?.quiet ?? []);
  return {
    period, today: data.today, days, sum, quiet, timed: times.length > 0,
    currency: data.days.flatMap((day) => Object.keys(day.sales?.total ?? {}))[0] ?? "EGP",
    week: range ? null : answer.week[period] ?? null, before: range ? summaryBefore(data, period, null) : null,
    best: [...sum.items.values()].sort((a, b) => b.quantity - a.quantity || b.minor - a.minor || a.name.localeCompare(b.name)),
    unsold: sum.items.size ? neverSold(data.menu, sum, locale) : [],
    lost: { orders: sum.lost.cancelled.orders + sum.lost.waiting.orders, cancelled: sum.lost.cancelled.orders, waiting: sum.lost.waiting.orders, money: lostMoney, byHour: lost },
    late: { orders: total(late), minutes: answer.times.minutes, byHour: late,
      list: times.flatMap((day) => day.list.map((order) => ({ ...order, day: day.day }))).sort((a, b) => b.seconds - a.seconds) },
    hours: activeSteps(sum.byHour.map((count, hour) => count + lost[hour]! + late[hour]! + (shut.has(hour) ? 1 : 0))),
  };
}

/** Where most of them came: one hour, two hours in a row, or null when they are spread over the day. */
export function peakOf(byHour: readonly number[]): { from: number; to: number; orders: number } | null {
  const all = total(byHour);
  if (!all) return null;
  const top = byHour.indexOf(Math.max(...byHour));
  if (byHour[top] === all) return { from: top, to: top, orders: all };
  let best = { from: 0, orders: 0 };
  for (let hour = 0; hour < 24; hour += 1) {
    const orders = byHour[hour]! + byHour[(hour + 1) % 24]!;
    if (orders > best.orders) best = { from: hour, orders };
  }
  return best.orders >= 2 && best.orders > all / 2 ? { from: best.from, to: (best.from + 2) % 24, orders: best.orders } : null;
}

/** The quiet hours as stretches: 15 and 16 are one, 3 PM to 5 PM. In the order the day is drawn. */
export function stretches(hours: readonly number[], quiet: readonly number[]): Array<[from: number, to: number]> {
  const shut = new Set(quiet), found: Array<[number, number]> = [];
  let open = false;
  for (const hour of hours) {
    if (!shut.has(hour)) { open = false; continue; }
    const last = found[found.length - 1];
    if (open && last && last[1] === hour) last[1] = (hour + 1) % 24; else found.push([hour, (hour + 1) % 24]);
    open = true;
  }
  return found;
}
