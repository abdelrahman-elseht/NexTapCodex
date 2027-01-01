// Owns a day's totals, as page_order_days keeps them and the Sales page reads them (docs/specs/ui-refactor/SALES_SCREEN.md):
// money and counts by hour, lost orders, offers, how people ordered, tables, and each sold item with its options and what
// was bought with it. A day row is kept after its full orders are deleted, so nothing here may say who ordered: items,
// options, offers, table numbers, counts and money only. Every list is capped, so a row stays far below D1's 2 MB.
// Excludes the order record itself (order-records.ts) and the database (order-history-store.ts).
import { isItemNote } from "./order-pricing";
import { pricesOf, type SavedOrder } from "./order-records";

const ITEMS_MAX = 300;
const OPTIONS_MAX = 30;
const PAIRS_MAX = 500;
/** An order's pairs are counted over at most this many different items. */
const PAIR_ITEMS_MAX = 20;
const OFFERS_MAX = 100;
const TABLES_MAX = 200;

/** Money by currency, in minor units. */
export type Money = Record<string, number>;
export type Lost = [orders: number, money: Money];
/** `confirmed`: orders of this type; `priced`: those with a price; `money`: what they paid. */
export type ModeTotals = [confirmed: number, priced: number, money: Money];
export type DayOffer = [key: string, name: string, orders: number, money: Money, offMinor: number];
/** Two items (their places in the day's `items`) bought in the same order, and in how many orders. */
export type DayPair = [first: number, second: number, orders: number];

/** `total`: confirmed orders' money (delivery fee, service and tax included); `unpriced`: confirmed orders that came with no
 * price; `hours`: the money of each local hour; `count`: confirmed orders of each hour. `lost.waiting`: never answered. */
export type DaySales = { total: Money; unpriced: number; hours: Record<string, Money>; count: Record<string, number>;
  lost: { cancelled: Lost; ignored: Lost; waiting: Lost };
  modes: { dine_in: ModeTotals; delivery: ModeTotals; pickup: ModeTotals }; tables: Record<string, number>; offers: DayOffer[]; pairs: DayPair[] };

/** `id`: the menu item's, so a renamed item stays one item; `meal`: a meal offer, `members` the items in it; `money`: its
 * money of each hour; `options`: each chosen option, how many units had it and what it added; `paid`: on a meal offer, on a
 * day paid in more than one currency only, how many and their money in each. */
export type DayItemExtra = { id?: string; meal?: 1; members?: string[]; money: Record<string, number>; options?: Array<[label: string, quantity: number, minor: number]>;
  paid?: Record<string, [quantity: number, minor: number]> };
/** A sold item: its name as it was last sold, how many, their price (minor units), and how many in each local hour. */
export type DayItem = [name: string, quantity: number, minor: number, hours: Record<string, number>, extra?: DayItemExtra];

export type DaySummary = { orders: number; confirmed: number; cancelled: number; ignored: number; dineIn: number; delivery: number; pickup: number; stamped: number;
  byHour: number[]; medianConfirmSeconds: number | null; sales: DaySales; items: DayItem[] };

const add = (money: Money, currency: string, minor: number) => { money[currency] = (money[currency] ?? 0) + minor; };
const bump = (record: Record<string, number>, key: string | number, by = 1) => { record[key] = (record[key] ?? 0) + by; };

type Building = { name: string; quantity: number; minor: number; hours: Record<string, number>; id?: string; meal?: 1; members?: Set<string>; paid: Record<string, [number, number]>;
  money: Record<string, number>; options: Map<string, [string, number, number]> };

export function summarise(orders: readonly SavedOrder[], hourOf: (at: number) => number): DaySummary {
  const sales: DaySales = { total: {}, unpriced: 0, hours: {}, count: {}, lost: { cancelled: [0, {}], ignored: [0, {}], waiting: [0, {}] },
    modes: { dine_in: [0, 0, {}], delivery: [0, 0, {}], pickup: [0, 0, {}] }, tables: {}, offers: [], pairs: [] };
  const day: DaySummary = { orders: 0, confirmed: 0, cancelled: 0, ignored: 0, dineIn: 0, delivery: 0, pickup: 0, stamped: 0, byHour: new Array<number>(24).fill(0),
    medianConfirmSeconds: null, sales, items: [] };
  const waits: number[] = [], items = new Map<string, Building>(), offers = new Map<string, DayOffer>(), baskets: string[][] = [];
  for (const order of orders) {
    const hour = hourOf(order.at);
    day.orders += 1;
    day.byHour[hour]! += 1;
    day[order.kind === "dine_in" ? "dineIn" : order.kind] += 1;
    if (order.stamped) day.stamped += 1;
    const prices = pricesOf(order.sale);
    if (order.state !== "confirmed") {
      const lost = sales.lost[order.state];
      lost[0] += 1;
      if (prices) add(lost[1], prices.currency, prices.total);
      if (order.state === "ignored") day.ignored += 1;
      if (order.state === "cancelled") day.cancelled += 1;
      continue;
    }
    day.confirmed += 1;
    bump(sales.count, hour);
    if (order.doneAt !== undefined) waits.push(order.doneAt - order.at);
    const mode = sales.modes[order.kind];
    mode[0] += 1;
    if (order.kind === "dine_in" && order.sale?.table && (order.sale.table in sales.tables || Object.keys(sales.tables).length < TABLES_MAX)) bump(sales.tables, order.sale.table);
    if (prices) {
      add(sales.total, prices.currency, prices.total);
      add(sales.hours[prices.currency] ??= {}, String(hour), prices.total);
      mode[1] += 1;
      add(mode[2], prices.currency, prices.total);
    } else sales.unpriced += 1;
    const used = new Set<string>();
    (order.sale?.offers ?? []).forEach((name, index) => {
      // by the offer's id, so a renamed offer stays one offer; an order with no ids (unpriced) by its words
      const key = order.sale?.offerIds?.[index] ?? name;
      let offer = offers.get(key);
      if (!offer) offers.set(key, offer = [key, name, 0, {}, 0]);
      offer[1] = name;
      offer[4] += order.sale?.offerMinors?.[index] ?? 0;
      if (used.has(key)) return;
      used.add(key);
      offer[2] += 1;
      if (prices) add(offer[3], prices.currency, prices.total);
    });
    const basket = new Set<string>();
    for (const line of order.sale?.items ?? []) {
      if (line.x && line.x !== "unchecked") continue;   // left out of the total: not sold (an unchecked line was ordered, only not priced)
      // by the menu item's id; a meal offer (its place in the menu can change) and a line with no id by name
      const key = line.m ? `m:${line.n}` : line.k ? `i:${line.k}` : `n:${line.n}`;
      let item = items.get(key);
      if (!item) items.set(key, item = { name: line.n, quantity: 0, minor: 0, hours: {}, money: {}, paid: {}, options: new Map(),
        ...(line.m ? { meal: 1 as const, members: new Set<string>() } : line.k ? { id: line.k } : {}) });
      item.name = line.n;
      item.quantity += line.q;
      item.minor += line.p ?? 0;
      bump(item.hours, hour, line.q);
      if (line.p) bump(item.money, hour, line.p);
      for (const id of line.m ?? []) item.members?.add(id);
      if (line.m && prices) {
        const part = item.paid[prices.currency] ??= [0, 0];
        part[0] += line.q;
        part[1] += line.p ?? 0;
      }
      (line.o ?? []).forEach((label, index) => {
        if (isItemNote(label)) return;   // a guest's own words, not a choice of the menu
        let option = item.options.get(label);
        if (!option) item.options.set(label, option = [label, 0, 0]);
        option[1] += line.q;
        option[2] += line.om?.[index] ?? 0;
      });
      basket.add(key);
    }
    if (basket.size > 1) baskets.push([...basket].slice(0, PAIR_ITEMS_MAX));
  }
  waits.sort((a, b) => a - b);
  day.medianConfirmSeconds = waits.length ? Math.round(waits[Math.floor(waits.length / 2)]! / 1000) : null;
  const kept = [...items].sort(([, a], [, b]) => b.quantity - a.quantity || a.name.localeCompare(b.name)).slice(0, ITEMS_MAX);
  const mixed = Object.keys(sales.total).length > 1;
  day.items = kept.map(([, item]): DayItem => [item.name, item.quantity, item.minor, item.hours, {
    ...(item.id ? { id: item.id } : {}), ...(item.meal ? { meal: item.meal } : {}), ...(item.members?.size ? { members: [...item.members] } : {}), money: item.money, ...(mixed && item.meal ? { paid: item.paid } : {}),
    ...(item.options.size ? { options: [...item.options.values()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, OPTIONS_MAX) } : {}) }]);
  sales.offers = [...offers.values()].sort((a, b) => b[2] - a[2] || a[1].localeCompare(b[1])).slice(0, OFFERS_MAX);
  const place = new Map(kept.map(([key], index) => [key, index]));
  const pairs = new Map<string, DayPair>();
  for (const basket of baskets) {
    const places = basket.map((key) => place.get(key)).filter((index) => index !== undefined).sort((a, b) => a - b);
    for (let i = 0; i < places.length; i += 1) for (let j = i + 1; j < places.length; j += 1) {
      const key = `${places[i]},${places[j]}`;
      const pair = pairs.get(key);
      if (pair) pair[2] += 1; else pairs.set(key, [places[i]!, places[j]!, 1]);
    }
  }
  sales.pairs = [...pairs.values()].sort((a, b) => b[2] - a[2] || a[0] - b[0] || a[1] - b[1]).slice(0, PAIRS_MAX);
  return day;
}
