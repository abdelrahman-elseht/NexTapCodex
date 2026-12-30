// Owns the Sales page's numbers in the app (docs/specs/ui-refactor/SALES_SCREEN.md): what the Worker's two sales reads
// answer (domain/order-sales.ts), and every range, week day, chart and list added up from the daily totals, so a press
// asks the server nothing. Money is confirmed orders only. Pure but for the two loads; screens/sales.tsx draws it.
import type { ShortSalesAnswer } from "@/workers/phase1-foundation/src/domain/plan-sales-view";
import { ownerGet } from "../api";

export type Money = Record<string, number>;
type Lost = [orders: number, money: Money];
type ModeTotals = [confirmed: number, priced: number, money: Money];
export type ServerSales = { total: Money; unpriced: number; hours: Record<string, Money>; count: Record<string, number>;
  lost: { cancelled: Lost; ignored: Lost; waiting: Lost };
  modes: { dine_in: ModeTotals; delivery: ModeTotals; pickup: ModeTotals }; tables: Record<string, number>;
  offers: Array<[key: string, name: string, orders: number, money: Money, offMinor: number]>; pairs: Array<[number, number, number]> };
type ItemExtra = { id?: string; meal?: 1; members?: string[]; money: Record<string, number>; options?: Array<[string, number, number]> };
export type ServerItem = [name: string, quantity: number, minor: number, hours: Record<string, number>, extra?: ItemExtra];
export type ServerSalesDay = { day: string; orders: number; confirmed: number; cancelled: number; ignored: number; byHour: number[]; confirmSeconds: number | null;
  sales: ServerSales | null; items: ServerItem[] };
/** `1`: hidden from guests. */
export type MenuItem = [id: string, en: string, ar: string, hidden?: 1];
export type SalesData = { today: string; hour: number; since: string | null; days: ServerSalesDay[]; menu: MenuItem[] };
/** Without Pro: 7 days of money and orders and the 3 items that sold most. Nothing else is in it, so nothing else can be shown. */
export type ShortSales = ShortSalesAnswer;
export type SalesAnswer = SalesData | ShortSales;
export const isShort = (answer: SalesAnswer): answer is ShortSales => "locked" in answer;
export type Regular = { name: string; phone: string; orders: number; money: Money };
/** `failed`: days whose saved orders could not be read. */
export type Regulars = { count: number; customers: Regular[]; failed?: string[];
  /** Without Pro: always over all the kept days, whatever days were asked for. */
  locked?: { pro: true } };

export const loadSales = (businessId: string, pageId: string, all: boolean) => ownerGet<SalesAnswer>(businessId, pageId, `/pager/sales${all ? "?all=1" : ""}`);
export const loadRegulars = (businessId: string, pageId: string, from: string, weekday: number | null) =>
  ownerGet<Regulars>(businessId, pageId,
    `/pager/sales/regulars${from || weekday !== null ? `?${new URLSearchParams({ ...(from ? { from } : {}), ...(weekday === null ? {} : { weekday: String(weekday) }) })}` : ""}`);

export type SalesRange = "today" | "7" | "30" | "all";
export const SALES_RANGES: readonly SalesRange[] = ["today", "7", "30", "all"];
/** Week days as `Date.getUTCDay` counts them (0 Sunday), in the order the page shows them: Saturday first. */
export const WEEK: readonly number[] = [6, 0, 1, 2, 3, 4, 5];
/** The grid's rows are two hours each. */
export const SLOT_HOURS = 2;

const DAY_MS = 86_400_000;
const time = (day: string) => Date.parse(`${day}T00:00:00Z`);
export const addDays = (day: string, by: number): string => new Date(time(day) + by * DAY_MS).toISOString().slice(0, 10);
export const weekdayOf = (day: string): number => new Date(time(day)).getUTCDay();
/** The first day of a range ending today; empty for "all". */
export const salesFrom = (range: SalesRange, today: string): string => range === "all" ? "" : addDays(today, range === "today" ? 0 : 1 - Number(range));

export function daysIn(data: SalesData, range: SalesRange, weekday: number | null): ServerSalesDay[] {
  const from = salesFrom(range, data.today);
  return data.days.filter((day) => day.day >= from && (weekday === null || weekdayOf(day.day) === weekday));
}

export type Item = { key: string; name: string; id?: string | undefined; meal: boolean; members: string[]; quantity: number; minor: number;
  hours: number[]; money: number[]; options: Array<{ label: string; quantity: number; minor: number }>;
  /** How many sold in each week day and two hour slot (`weekday * 12 + slot`). */
  when: number[] };
export type Offer = { key: string; name: string; orders: number; money: Money; offMinor: number };
export type Summary = {
  orders: number; priced: number; unpriced: number; money: Money; byHour: number[]; moneyByHour: Money[];
  items: Map<string, Item>; pairs: Array<{ first: string; second: string; orders: number }>; offers: Offer[];
  lost: { cancelled: { orders: number; money: Money }; waiting: { orders: number; money: Money } };
  /** Orders staff marked fake: not lost money, so only counted, apart. */
  fake: number;
  modes: Record<"dine_in" | "delivery" | "pickup", { orders: number; priced: number; money: Money }>;
  tables: Array<[string, number]>; confirmSeconds: number | null;
};

const addMoney = (into: Money, from: Money) => { for (const [currency, minor] of Object.entries(from)) into[currency] = (into[currency] ?? 0) + minor; };
export const moneySum = (money: Money) => Object.values(money).reduce((sum, minor) => sum + minor, 0);
export const hourOrders = (day: ServerSalesDay, hour: number): number => day.sales ? day.sales.count[hour] ?? 0 : day.byHour[hour] ?? 0;
const itemKey = ([name, , , , extra]: ServerItem) => extra?.meal ? `m:${name}` : extra?.id ? `i:${extra.id}` : `n:${name}`;

export function summarise(days: readonly ServerSalesDay[], today: string): Summary {
  const sum: Summary = { orders: 0, priced: 0, unpriced: 0, money: {}, byHour: new Array<number>(24).fill(0), moneyByHour: Array.from({ length: 24 }, () => ({})),
    items: new Map(), pairs: [], offers: [], lost: { cancelled: { orders: 0, money: {} }, waiting: { orders: 0, money: {} } }, fake: 0,
    modes: { dine_in: { orders: 0, priced: 0, money: {} }, delivery: { orders: 0, priced: 0, money: {} }, pickup: { orders: 0, priced: 0, money: {} } }, tables: [], confirmSeconds: null };
  const tables = new Map<string, number>(), offers = new Map<string, Offer>(), pairs = new Map<string, number>();
  const waits: Array<[number, number]> = [];
  for (const day of days) {   // oldest first, so a renamed item or offer ends with its newest name
    const sales = day.sales;
    sum.orders += day.confirmed;
    sum.lost.cancelled.orders += day.cancelled;
    sum.fake += day.ignored;
    // an order still waiting today is not lost yet
    if (day.day < today) sum.lost.waiting.orders += Math.max(0, day.orders - day.confirmed - day.cancelled - day.ignored);
    if (day.confirmSeconds !== null && day.confirmed) waits.push([day.confirmSeconds, day.confirmed]);
    for (let hour = 0; hour < 24; hour += 1) sum.byHour[hour]! += hourOrders(day, hour);
    if (!sales) { sum.unpriced += day.confirmed; continue; }
    sum.unpriced += sales.unpriced;
    sum.priced += Math.max(0, day.confirmed - sales.unpriced);
    addMoney(sum.money, sales.total);
    for (const [currency, hours] of Object.entries(sales.hours)) for (const [hour, minor] of Object.entries(hours)) addMoney(sum.moneyByHour[Number(hour)]!, { [currency]: minor });
    addMoney(sum.lost.cancelled.money, sales.lost.cancelled[1]);
    if (day.day < today) addMoney(sum.lost.waiting.money, sales.lost.waiting[1]);
    for (const kind of ["dine_in", "delivery", "pickup"] as const) {
      const [orders, priced, money] = sales.modes[kind];
      sum.modes[kind].orders += orders; sum.modes[kind].priced += priced; addMoney(sum.modes[kind].money, money);
    }
    for (const [table, count] of Object.entries(sales.tables)) tables.set(table, (tables.get(table) ?? 0) + count);
    for (const [key, name, orders, money, offMinor] of sales.offers) {
      let offer = offers.get(key);
      if (!offer) offers.set(key, offer = { key, name, orders: 0, money: {}, offMinor: 0 });
      offer.name = name; offer.orders += orders; offer.offMinor += offMinor; addMoney(offer.money, money);
    }
    const weekday = weekdayOf(day.day);
    for (const row of day.items) {
      const [name, quantity, minor, hours, extra] = row, key = itemKey(row);
      let item = sum.items.get(key);
      if (!item) sum.items.set(key, item = { key, name, id: extra?.id, meal: Boolean(extra?.meal), members: [], quantity: 0, minor: 0,
        hours: new Array<number>(24).fill(0), money: new Array<number>(24).fill(0), options: [], when: new Array<number>(84).fill(0) });
      item.name = name; item.quantity += quantity; item.minor += minor;
      for (const [hour, count] of Object.entries(hours)) { item.hours[Number(hour)]! += count; item.when[weekday * 12 + Math.floor(Number(hour) / SLOT_HOURS)]! += count; }
      for (const [hour, value] of Object.entries(extra?.money ?? {})) item.money[Number(hour)]! += value;
      for (const id of extra?.members ?? []) if (!item.members.includes(id)) item.members.push(id);
      for (const [label, count, added] of extra?.options ?? []) {
        let option = item.options.find((entry) => entry.label === label);
        if (!option) item.options.push(option = { label, quantity: 0, minor: 0 });
        option.quantity += count; option.minor += added;
      }
    }
    for (const [first, second, orders] of sales.pairs) {
      const a = day.items[first], b = day.items[second];
      if (!a || !b) continue;
      const key = [itemKey(a), itemKey(b)].sort().join("\n");
      pairs.set(key, (pairs.get(key) ?? 0) + orders);
    }
  }
  // lines from an order with no menu ids join the item of the same name
  const byName = new Map([...sum.items.values()].filter((item) => item.id).map((item) => [item.name, item]));
  const renamed = new Map<string, string>();
  for (const item of [...sum.items.values()]) {
    const same = !item.id && !item.meal ? byName.get(item.name) : undefined;
    if (!same) continue;
    same.quantity += item.quantity; same.minor += item.minor;
    item.hours.forEach((count, hour) => { same.hours[hour]! += count; same.money[hour]! += item.money[hour]!; });
    item.when.forEach((count, at) => { same.when[at]! += count; });
    sum.items.delete(item.key);
    renamed.set(item.key, same.key);
  }
  for (const item of sum.items.values()) item.options.sort((a, b) => b.quantity - a.quantity || a.label.localeCompare(b.label));
  sum.pairs = [...pairs].map(([key, orders]) => {
    const [first, second] = key.split("\n").map((one) => renamed.get(one) ?? one) as [string, string];
    return { first, second, orders };
  }).filter((pair) => pair.first !== pair.second).sort((a, b) => b.orders - a.orders || a.first.localeCompare(b.first));
  sum.offers = [...offers.values()].sort((a, b) => b.orders - a.orders || a.name.localeCompare(b.name));
  sum.tables = [...tables].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], undefined, { numeric: true }));
  // the middle day's usual time, each day weighed by its confirmed orders
  waits.sort((a, b) => a[0] - b[0]);
  let half = waits.reduce((total, [, orders]) => total + orders, 0) / 2;
  for (const [seconds, orders] of waits) { half -= orders; if (half <= 0) { sum.confirmSeconds = seconds; break; } }
  return sum;
}

/** The days one range earlier, the last one as it stood at this hour; null when they cannot be compared fairly. */
function earlier(data: SalesData, range: SalesRange, weekday: number | null): ServerSalesDay[] | null {
  if (range !== "7" && range !== "30") return null;
  const size = Number(range), from = addDays(data.today, 1 - 2 * size), to = addDays(data.today, -size);
  if (data.since === null || data.since > from) return null;
  const days: ServerSalesDay[] = [];
  for (const day of data.days) {
    if (day.day < from || day.day > to || (weekday !== null && weekdayOf(day.day) !== weekday)) continue;
    // a day in it with no saved money would make any comparison wrong
    if (!day.sales) { if (day.confirmed) return null; continue; }
    days.push(day.day < to ? day : upTo(day, data.hour));
  }
  return days;
}
/** A day as it stood at the end of that hour: what was confirmed, paid and sold by then. */
function upTo(day: ServerSalesDay, last: number): ServerSalesDay {
  const sales = day.sales!, by = <T,>(hours: Record<string, T>) => Object.fromEntries(Object.entries(hours).filter(([hour]) => Number(hour) <= last)) as Record<string, T>;
  const sumOf = (hours: Record<string, number>) => Object.values(hours).reduce((total, value) => total + value, 0);
  const hours = Object.fromEntries(Object.entries(sales.hours).map(([currency, each]) => [currency, by(each)]));
  const count = by(sales.count);
  const items = day.items.flatMap(([name, , minor, sold, extra]): ServerItem[] => {
    const quantity = sumOf(by(sold));
    const after = Object.entries(extra?.money ?? {}).reduce((total, [hour, value]) => total + (Number(hour) > last ? value : 0), 0);
    return quantity ? [[name, quantity, minor - after, by(sold), ...(extra ? [{ ...extra, money: by(extra.money) }] : [])] as ServerItem] : [];
  });
  return { ...day, confirmed: sumOf(count), items,
    sales: { ...sales, count, hours, total: Object.fromEntries(Object.entries(hours).map(([currency, each]) => [currency, sumOf(each)])), pairs: [] } };
}
/**
 * The money of the same days one range earlier, for "12% more than the 30 days before". Its last day is counted only up to
 * the hour it is now, as today is not over. Null for Today and All, and when the café's sales do not reach back that far.
 */
export function moneyBefore(data: SalesData, range: SalesRange, weekday: number | null): Money | null {
  const days = earlier(data, range, weekday);
  return days && summarise(days, data.today).money;
}
/** The same earlier days added up, to compare orders, what each paid and items; null as above. */
export function summaryBefore(data: SalesData, range: SalesRange, weekday: number | null): Summary | null {
  const days = earlier(data, range, weekday);
  return days && summarise(days, data.today);
}
/** One item's money in the same earlier days; null as above, or when it did not sell then. */
export function itemMoneyBefore(data: SalesData, range: SalesRange, weekday: number | null, key: string): number | null {
  return summaryBefore(data, range, weekday)?.items.get(key)?.minor ?? null;
}
/** Orders that did not go through, in whole days up to yesterday and in as many days before them: 7, or 4 weeks when the
 * page shows 30 days, as the read holds 60. Null for Today and All, or when the café's sales do not reach back that far. */
export function lostCompared(data: SalesData, range: SalesRange, weekday: number | null): { now: number; before: number; days: number } | null {
  if (range !== "7" && range !== "30") return null;
  const size = range === "7" ? 7 : 28, middle = addDays(data.today, -size), from = addDays(data.today, -2 * size);
  if (data.since === null || data.since > from) return null;
  const count = (first: string, past: string) => {
    const lost = summarise(data.days.filter((day) => day.day >= first && day.day < past && (weekday === null || weekdayOf(day.day) === weekday)), data.today).lost;
    return lost.cancelled.orders + lost.waiting.orders;
  };
  return { now: count(middle, data.today), before: count(from, middle), days: size };
}
/** The change in whole percent; null when there is nothing to compare with, or in more than one currency. */
export function change(now: Money, before: Money | null): number | null {
  const currencies = new Set([...Object.keys(now), ...Object.keys(before ?? {})]);
  const was = moneySum(before ?? {});
  return currencies.size === 1 && was > 0 ? Math.round((moneySum(now) - was) / was * 100) : null;
}

/** The hours in the order a café's day runs: it starts after the longest quiet stretch, so a late café reads 6 PM to 2 AM.
 * `size`: hours to a step. Only from the first step with anything to the last. */
export function activeSteps(byHour: readonly number[], size = 1): number[] {
  const steps = Array.from({ length: 24 / size }, (_, step) => byHour.slice(step * size, (step + 1) * size).reduce((sum, count) => sum + count, 0));
  if (!steps.some(Boolean)) return [];
  let start = 0, longest = -1;
  steps.forEach((count, step) => {
    if (!count) return;
    let quiet = 0;
    while (quiet < steps.length && !steps[(step - 1 - quiet + steps.length) % steps.length]) quiet += 1;
    if (quiet > longest) { longest = quiet; start = step; }
  });
  const ordered = steps.map((_, index) => (start + index) % steps.length);
  while (!steps[ordered[ordered.length - 1]!]) ordered.pop();
  return ordered.map((step) => step * size);
}

export type Cell = { orders: number; money: Money };
/** Orders and money of one week day's two hour slot, over the days given. */
export function cell(days: readonly ServerSalesDay[], weekday: number, startHour: number): Cell {
  const result: Cell = { orders: 0, money: {} };
  for (const day of days) {
    if (weekdayOf(day.day) !== weekday) continue;
    for (let hour = startHour; hour < startHour + SLOT_HOURS; hour += 1) {
      result.orders += hourOrders(day, hour);
      for (const [currency, hours] of Object.entries(day.sales?.hours ?? {})) if (hours[hour]) addMoney(result.money, { [currency]: hours[hour]! });
    }
  }
  return result;
}
/** What sold in that slot, most first. */
export function soldIn(sum: Summary, startHour: number): Array<{ key: string; name: string; quantity: number; minor: number }> {
  return [...sum.items.values()].map((item) => ({ key: item.key, name: item.name,
    quantity: item.hours.slice(startHour, startHour + SLOT_HOURS).reduce((a, b) => a + b, 0), minor: item.money.slice(startHour, startHour + SLOT_HOURS).reduce((a, b) => a + b, 0) }))
    .filter((item) => item.quantity > 0).sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name));
}

/** The week day that brings most on a usual day, for the page's first sentence. Null until two week days differ; today, not
 * over yet, counts only when there is nothing else. */
export function bestWeekday(days: readonly ServerSalesDay[], today: string): number | null {
  const sold = days.filter((day) => moneySum(day.sales?.total ?? {}) > 0);
  const whole = sold.filter((day) => day.day < today);
  const totals = new Map<number, { money: number; days: number }>();
  for (const day of whole.length ? whole : sold) {
    const found = totals.get(weekdayOf(day.day)) ?? { money: 0, days: 0 };
    totals.set(weekdayOf(day.day), { money: found.money + moneySum(day.sales!.total), days: found.days + 1 });
  }
  const ranked = [...totals].map(([weekday, total]) => [weekday, total.money / total.days] as const).sort((a, b) => b[1] - a[1]);
  return ranked.length > 1 && ranked[0]![1] > ranked[1]![1] ? ranked[0]![0] : null;
}

/** The square of the week grid with the most orders; null with none. */
export function busiestSquare(days: readonly ServerSalesDay[]): { weekday: number; hour: number } | null {
  let best: { weekday: number; hour: number } | null = null, most = 0;
  for (const weekday of WEEK) for (let hour = 0; hour < 24; hour += SLOT_HOURS) {
    const { orders } = cell(days, weekday, hour);
    if (orders > most) { most = orders; best = { weekday, hour }; }
  }
  return best;
}

export type Bar = { key: string; from: string; to: string; money: number; orders: number };
/** Money by day, quiet days included; by week past 45 days and by month past half a year, so the bars stay readable. */
export function moneyBars(data: SalesData, range: SalesRange): { unit: "day" | "week" | "month"; bars: Bar[] } {
  const days = daysIn(data, range, null);
  if (!days.length) return { unit: "day", bars: [] };
  const from = salesFrom(range, data.today), known = data.since ?? days[0]!.day;
  const first = from > known ? from : known;
  const last = days[days.length - 1]!.day > data.today ? days[days.length - 1]!.day : data.today;
  const length = Math.round((time(last) - time(first)) / DAY_MS) + 1;
  const unit = length <= 45 ? "day" : length <= 182 ? "week" : "month";
  const byDay = new Map(days.map((day) => [day.day, day]));
  const bars = new Map<string, Bar>();
  for (let day = first; day <= last; day = addDays(day, 1)) {
    // a week starts on Saturday, as the page's days do
    const key = unit === "day" ? day : unit === "week" ? addDays(day, -((weekdayOf(day) + 1) % 7)) : day.slice(0, 7);
    let bar = bars.get(key);
    if (!bar) bars.set(key, bar = { key, from: day, to: day, money: 0, orders: 0 });
    bar.to = day;
    const found = byDay.get(day);
    if (found) { bar.money += moneySum(found.sales?.total ?? {}); bar.orders += found.confirmed; }
  }
  return { unit, bars: [...bars.values()] };
}

/** The short Sales added up: its 7 days in a row, quiet ones included. */
export function shortSum(sales: ShortSales): { orders: number; unpriced: number; money: Money; bars: Bar[] } {
  const byDay = new Map(sales.days.map((day) => [day.day, day])), money: Money = {};
  let orders = 0, unpriced = 0;
  const bars = Array.from({ length: 7 }, (_, index): Bar => {
    const day = addDays(sales.today, index - 6), found = byDay.get(day);
    if (found) { orders += found.confirmed; unpriced += found.unpriced; addMoney(money, found.money); }
    return { key: day, from: day, to: day, money: moneySum(found?.money ?? {}), orders: found?.confirmed ?? 0 };
  });
  return { orders, unpriced, money, bars };
}

/** For an Arabic page: every item still on the menu under its Arabic name, a meal offer with no title of its own under its
 * items' Arabic names. A deleted item keeps the name it sold under. Orders keep the name in the guest's language. */
export function arabicNames(data: SalesData): SalesData {
  const menu = new Map(data.menu.map(([id, en, ar]) => [id, { en, ar }]));
  const named = ([name, quantity, minor, hours, extra]: ServerItem): ServerItem => {
    let shown = extra?.id ? menu.get(extra.id)?.ar ?? name : name;
    const members = extra?.meal ? (extra.members ?? []).map((id) => menu.get(id)) : [];
    if (members.length && members.every((member) => member !== undefined) && name === members.map((member) => member!.en).join(" + ")) shown = members.map((member) => member!.ar).join(" + ");
    return extra ? [shown, quantity, minor, hours, extra] : [shown, quantity, minor, hours];
  };
  return { ...data, days: data.days.map((day) => ({ ...day, items: day.items.map(named) })) };
}

/** Menu items with no sale in these days: not by id, not by name, and not inside a meal offer that sold. */
export function neverSold(menu: readonly MenuItem[], sum: Summary, locale: "en" | "ar"): string[] {
  const ids = new Set<string>(), names = new Set<string>();
  for (const item of sum.items.values()) {
    if (item.id) ids.add(item.id);
    names.add(item.name);
    for (const id of item.members) ids.add(id);
  }
  return menu.filter(([id, en, ar, hidden]) => !hidden && !ids.has(id) && !names.has(en) && !names.has(ar)).map(([, en, ar]) => locale === "ar" ? ar : en);
}
