// Owns the owner's Sales read (docs/specs/ui-refactor/SALES_SCREEN.md): the daily totals of every day asked for, with the
// days still on the order book's rows worked out again, so a late confirm or cancel shows at once; and the regular
// customers, who are counted only from the full orders (45 days), never from the daily totals. One answer holds the Today,
// 7 and 30 day ranges and the days before them, so changing range, week day or part asks nothing more.
// Excludes who may ask (routes/owner-order-history.ts) and every number the screen adds up itself.
import type { D1Database } from "@cloudflare/workers-types";
import { dayIn, hourIn } from "./order-book";
import { summarise, type DayItem, type DaySales, type Money } from "./order-day-summary";
import { readPacks, storedSalesDays, type StoredSalesDay } from "./order-history-store";
import { mergeDays, oldestKeptDay, pricesOf, shiftDay, type SavedOrder } from "./order-records";

/** The days a read brings without `all`: 30 days and the 30 before them. */
export const SALES_DAYS = 60;
export const REGULAR_ORDERS = 3;
const REGULARS_MAX = 30;

/** `sales` is null and `items` empty on a day counted before money was saved. */
export type SalesDay = { day: string; orders: number; confirmed: number; cancelled: number; ignored: number; byHour: number[]; confirmSeconds: number | null;
  sales: DaySales | null; items: DayItem[] };
export type SalesAnswer = { today: string; hour: number; days: SalesDay[] };
export type Regular = { name: string; phone: string; orders: number; money: Money };
export type RegularsAnswer = { count: number; customers: Regular[];
  /** Days whose saved orders could not be read, so the list may be short. Absent when every day was read. */
  failed?: string[] };

type Book = { history(): Promise<SavedOrder[]> };

const parse = <T>(text: string | null, otherwise: T): T => {
  try { return text ? JSON.parse(text) as T : otherwise; } catch { return otherwise; }
};
/** A stored day's money with every part present, whatever wrote it. */
function wholeSales(stored: Partial<DaySales> | null): DaySales | null {
  if (!stored) return null;
  return { total: stored.total ?? {}, unpriced: Number(stored.unpriced ?? 0), hours: stored.hours ?? {}, count: stored.count ?? {},
    lost: stored.lost ?? { cancelled: [0, {}], ignored: [0, {}], waiting: [0, {}] },
    modes: stored.modes ?? { dine_in: [0, 0, {}], delivery: [0, 0, {}], pickup: [0, 0, {}] }, tables: stored.tables ?? {}, offers: stored.offers ?? [], pairs: stored.pairs ?? [] };
}
const storedDay = (row: StoredSalesDay): SalesDay => ({ day: row.day, orders: Number(row.orders), confirmed: Number(row.confirmed), cancelled: Number(row.cancelled),
  ignored: Number(row.ignored), byHour: parse<number[]>(row.byHour, []), confirmSeconds: row.confirmSeconds === null ? null : Number(row.confirmSeconds),
  sales: wholeSales(parse<Partial<DaySales> | null>(row.sales, null)), items: parse<DayItem[]>(row.items, []) });

/** `lastDays` (a plan without Pro) reads only that many days, whatever `all` says. */
export async function readSales(db: D1Database, book: Book, pageId: string, input: { timeZone: string; all?: boolean; lastDays?: number | undefined; now?: number }): Promise<SalesAnswer> {
  const now = input.now ?? Date.now(), zone = input.timeZone;
  const dayOf = (at: number) => dayIn(at, zone);
  const today = dayOf(now);
  const from = input.lastDays ? shiftDay(today, 1 - input.lastDays) : input.all ? null : shiftDay(today, 1 - SALES_DAYS);
  // the book first, then D1, as in order-history.ts: the nightly run writes D1 before it removes a row
  const live = await book.history();
  const days = new Map((await storedSalesDays(db, pageId, from)).map((row) => [row.day, storedDay(row)]));
  if (live.length) {
    const dates = live.map((order) => dayOf(order.at)).sort();
    // the neighbour days too: an order saved under one of them (a changed time zone) stays there
    const broken = new Set<string>();
    const saved = await readPacks(db, pageId, shiftDay(dates[0]!, -1), shiftDay(dates[dates.length - 1]!, 1), broken);
    for (const [day, list] of mergeDays(saved, live, dayOf)) {
      // counted before orders were saved, or its pack cannot be read: the stored totals are whole, the rows may not be
      if ((days.has(day) && (!saved.has(day) || broken.has(day))) || (from !== null && day < from)) continue;
      const summary = summarise(list, (at) => hourIn(at, zone));
      days.set(day, { day, orders: summary.orders, confirmed: summary.confirmed, cancelled: summary.cancelled, ignored: summary.ignored, byHour: summary.byHour,
        confirmSeconds: summary.medianConfirmSeconds, sales: summary.sales, items: summary.items });
    }
  }
  return { today, hour: hourIn(now, zone), days: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)) };
}

/** The full orders from day `from` on, those still on the book's rows included, and the days that could not be read. */
export async function keptOrders(db: D1Database, book: Book, pageId: string, from: string, dayOf: (at: number) => string, today: string): Promise<{ days: Map<string, SavedOrder[]>; broken: Set<string> }> {
  const live = await book.history();
  const broken = new Set<string>();
  const saved = await readPacks(db, pageId, from, shiftDay(today, 1), broken);
  return { days: new Map([...saved, ...mergeDays(saved, live, dayOf)].filter(([day]) => day >= from)), broken };
}

/** Guests with 3 confirmed orders or more from `from` (never more than 45 days back), grouped by the phone number on the order,
 * on one week day when asked (0 is Sunday). Every type counts: a table guest may leave a number for stamps. An order with no
 * number is left out, one whose number staff typed later for a stamp included. */
export async function readRegulars(db: D1Database, book: Book, pageId: string, input: { timeZone: string; from?: string | undefined; weekday?: number | undefined; now?: number }): Promise<RegularsAnswer> {
  const now = input.now ?? Date.now();
  const dayOf = (at: number) => dayIn(at, input.timeZone);
  const today = dayOf(now), oldest = oldestKeptDay(today);
  const from = input.from && input.from > oldest ? input.from : oldest;
  const { days, broken } = await keptOrders(db, book, pageId, from, dayOf, today);
  const asked = (day: string) => day >= from && (input.weekday === undefined || new Date(`${day}T00:00:00Z`).getUTCDay() === input.weekday);
  const people = new Map<string, Regular & { last: number }>();
  for (const [day, list] of days) {
    if (!asked(day)) continue;
    for (const order of list) {
      const phone = order.who?.phone;
      if (!phone || order.state !== "confirmed") continue;
      let person = people.get(phone);
      if (!person) people.set(phone, person = { phone, name: "", orders: 0, money: {}, last: 0 });
      person.orders += 1;
      // the name as they last gave it
      if (order.who?.name && order.at >= person.last) { person.name = order.who.name; person.last = order.at; }
      const prices = pricesOf(order.sale);
      if (prices) person.money[prices.currency] = (person.money[prices.currency] ?? 0) + prices.total;
    }
  }
  const paid = (person: Regular) => Object.values(person.money).reduce((sum, minor) => sum + minor, 0);
  const regulars = [...people.values()].filter((person) => person.orders >= REGULAR_ORDERS).sort((a, b) => b.orders - a.orders || paid(b) - paid(a) || a.phone.localeCompare(b.phone));
  const failed = [...broken].filter(asked).sort();
  return { count: regulars.length, customers: regulars.slice(0, REGULARS_MAX).map(({ name, phone, orders, money }) => ({ name, phone, orders, money })),
    ...(failed.length ? { failed } : {}) };
}
