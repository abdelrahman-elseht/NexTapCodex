// Owns what the report page counts for one day, 7 days or 30: the Sales page's own sums (../order-history/sales.ts), the late and
// lost orders of each hour and one by one, gifts, orders waiting now, and the hours in the order a café's day runs. Pure; the places draw it.
import type { CustomerCount, LateOrder, LostOrder, NextDay, Quiet, ReportPageAnswer, WeekBefore } from "@/workers/phase1-foundation/src/domain/report-page";
import { activeSteps, addDays, arabicNames, daysIn, neverSold, summarise, summaryBefore, type Money, type SalesData, type ServerSalesDay, type Summary } from "../order-history/sales";
import type { Locale } from "../order-history/sales-copy";

/** The id gifts have among an order's offers (GIFT_OFFER in the Worker's order-pricing.ts). */
const GIFT_OFFER = "loyalty-gift";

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

/** The address asks for a real day from before the days held, so yesterday is shown instead of it. A future day or no day at all is not that. */
export function tooOld(answer: ReportPageAnswer, search: string): boolean {
  const asked = new URLSearchParams(search), day = asked.get("day") ?? "", at = Date.parse(`${day}T00:00:00Z`);
  return !isRange(asked.get("range") ?? "") && !Number.isNaN(at) && new Date(at).toISOString().slice(0, 10) === day && day < dayList(answer)[0]!;
}

export type View = {
  period: Period; today: string; currency: string; days: ServerSalesDay[]; sum: Summary;
  /** The same weekday a week before; null for a range or when there is none. */
  week: WeekBefore | null;
  /** The range before, for 7 and 30 days. */
  before: Summary | null;
  best: Array<{ key: string; name: string; quantity: number; minor: number }>; unsold: string[];
  lost: { orders: number; cancelled: number; waiting: number; money: Money; byHour: number[];
    /** One by one: a day's from its start, a range's newest first. Empty when an older server did not send them. */
    list: Array<LostOrder & { day: string }> };
  late: { orders: number; minutes: number; byHour: number[]; list: Array<LateOrder & { day: string }> };
  /** False when the times of these days were not kept: then nothing is said about late orders. */
  timed: boolean;
  quiet: Quiet | null;
  /** Of today only: orders nobody has answered yet. They are not lost. */
  pending: { orders: number; money: Money };
  /** Offers used, without the gifts. */
  offers: Summary["offers"];
  gifts: { orders: number; money: Money };
  /** Names of what was sold out on this day and the day before it; only today and yesterday have it. */
  soldOut: string[];
  /** What the coming day holds, for the newest finished day and for today; null when it holds nothing. */
  next: NextDay | null;
  /** Who came back, and the stamp card; null when the answer has nothing on customers, and then the page has no such place. `count`: null when
   *  these days' orders were not kept. `used`: stamps given and gifts used in these days. `near` is of now, so only today and yesterday have it. */
  customers: { count: CustomerCount | null; stamps: { on: boolean; used: [stamps: number, gifts: number] | null; near: number | null } | null } | null;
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
  const open = period === data.today ? days[0] : undefined;
  // a day's offers hold its gifts too, under one id, so they are taken from there first and never counted twice
  const given = sum.offers.find((offer) => offer.key === GIFT_OFFER), currency = data.days.flatMap((day) => Object.keys(day.sales?.total ?? {}))[0] ?? "EGP";
  const gifts = { orders: given?.orders ?? 0, money: (given?.offMinor ? { [currency]: given.offMinor } : {}) as Money };
  if (!given) for (const { gifts: used } of times) if (used) { gifts.orders += used.orders; gifts.money[used.currency] = (gifts.money[used.currency] ?? 0) + used.offMinor; }
  const names = new Map(data.menu.map(([id, en, ar]) => [id, locale === "ar" ? ar : en]));
  const soldOut = range ? [] : (answer.soldOut[period] ?? []).flatMap((id) => names.get(id) ?? []);
  // a sale keeps the offer's name in the guest's language; the offer itself has the owner's
  const ownName = new Map(answer.advice.offers.map((deal) => [deal.id, deal.i18n?.[locale]?.name]));
  const coming = period === data.today || period === addDays(data.today, -1) ? answer.next : null;
  return {
    period, today: data.today, days, sum, quiet, timed: times.length > 0,
    currency, offers: sum.offers.filter((offer) => offer.key !== GIFT_OFFER).map((offer) => ({ ...offer, name: ownName.get(offer.key) || offer.name })),
    week: range ? null : answer.week[period] ?? null, before: range ? summaryBefore(data, period, null) : null,
    best: [...sum.items.values()].sort((a, b) => b.quantity - a.quantity || b.minor - a.minor || a.name.localeCompare(b.name)),
    // sold out says why, so it is not said twice
    unsold: sum.items.size ? neverSold(data.menu, sum, locale).filter((name) => !soldOut.includes(name)) : [],
    customers: customersOf(answer, period), soldOut, gifts, next: coming && (coming.booked || coming.ending.length) ? coming : null,
    pending: { orders: open ? Math.max(0, open.orders - open.confirmed - open.cancelled - open.ignored) : 0, money: open?.sales?.lost.waiting[1] ?? {} },
    lost: { orders: sum.lost.cancelled.orders + sum.lost.waiting.orders, cancelled: sum.lost.cancelled.orders, waiting: sum.lost.waiting.orders, money: lostMoney, byHour: lost,
      list: times.flatMap((day) => (day.lostList ?? []).map((order) => ({ ...order, day: day.day }))).sort((a, b) => range ? b.at - a.at : a.at - b.at) },
    late: { orders: total(late), minutes: answer.times.minutes, byHour: late,
      list: times.flatMap((day) => day.list.map((order) => ({ ...order, day: day.day }))).sort((a, b) => b.seconds - a.seconds) },
    hours: activeSteps(sum.byHour.map((count, hour) => count + lost[hour]! + late[hour]! + (shut.has(hour) ? 1 : 0))),
  };
}

function customersOf({ customers, sales: { today } }: ReportPageAnswer, period: Period): View["customers"] {
  if (!customers) return null;
  const { counts, stamps } = customers, from = isRange(period) ? addDays(today, 1 - Number(period)) : period, to = isRange(period) ? today : period;
  const used = stamps?.days && Object.entries(stamps.days).reduce<[number, number]>((sum, [day, [given, gifts]]) => day >= from && day <= to ? [sum[0] + given, sum[1] + gifts] : sum, [0, 0]);
  const now = period === today || period === addDays(today, -1);
  return { count: counts[period] ?? null, stamps: stamps ? { on: stamps.on, used: used ?? null, near: now ? stamps.near ?? null : null } : null };
}

/** How a sentence names the days: a whole day, today so far, or a range. */
export type Span = "today" | "yesterday" | "day" | "7" | "30";
export const spanOf = ({ period, today }: Pick<View, "period" | "today">): Span =>
  isRange(period) ? period : period === today ? "today" : period === addDays(today, -1) ? "yesterday" : "day";

/** The hour with most orders; null when none came. */
export const busiest = ({ sum }: View): number | null => sum.byHour.some(Boolean) ? sum.byHour.indexOf(Math.max(...sum.byHour)) : null;

/** The one or two hours in a row that hold all of these orders, or else most of them; null when they are spread out. */
export function together(byHour: readonly number[]): { from: number; to: number; all: boolean } | null {
  const all = total(byHour);
  for (const size of [1, 2]) {
    const held = byHour.map((count, hour) => size === 1 ? count : count + byHour[(hour + 1) % 24]!), most = Math.max(...held), from = held.indexOf(most);
    if (most > 0 && most === all) return { from, to: (from + size) % 24, all: true };
    if (size === 2 && most > 2 && most * 2 > all) return { from, to: (from + size) % 24, all: false };
  }
  return null;
}

/** Why a day has nothing to show. `new`: no order has ever come. `closed`: its opening hours say so. Null when it has something. */
export function emptyOf(answer: ReportPageAnswer, view: View): "new" | "range" | "today" | "closed" | "none" | null {
  if (answer.sales.since === null && answer.sales.days.every((day) => !day.orders)) return "new";
  if (view.sum.orders || view.lost.orders || view.pending.orders) return null;
  if (isRange(view.period)) return "range";
  // today's hours count only once they have passed, so "no open hour" does not mean closed
  if (view.period === view.today) return "today";
  return view.quiet?.by === "hours" && !view.quiet.open ? "closed" : "none";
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
