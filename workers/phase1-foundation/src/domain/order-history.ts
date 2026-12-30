// Owns the owner's read of a page's order history (docs/specs/ui-refactor/HISTORY_SCREEN.md): the orders still on the order
// book's rows (today, and a day not written yet) together with D1's day packs and daily totals, so no order shows twice or is
// missed while a day is being written. Money and counts for every day; full orders for the last 45 (order-records.ts). With
// `lastDays` (a plan without Pro) both stop at that many days, and nothing older is read.
// Excludes who may ask (routes/owner-order-history.ts) and the screen.
import type { D1Database } from "@cloudflare/workers-types";
import { dayIn, hourIn } from "./order-book";
import { allStoredDays, packedDays, readPacks, storedDays, type StoredDay } from "./order-history-store";
import { summarise, type DaySales } from "./order-day-summary";
import { mergeDays, ORDER_RECORD_DAYS, oldestKeptDay, shiftDay, type SavedOrder } from "./order-records";

/** `money`: confirmed orders' totals by currency; `unpriced`: confirmed orders with no price. */
export type HistoryDay = { day: string; orders: number; confirmed: number; cancelled: number; ignored: number; money: Record<string, number>; unpriced: number };
export type HistoryOrder = SavedOrder & { day: string };
/** `days` and `since` come with the first read only. `since`: the oldest day that has full orders, null when none has.
 * `more`: ask again with `before` set to it for older orders; null: none are left. */
/** `timeZone`: the café's, whose calendar every day here is on. */
export type HistoryAnswer = { today: string; timeZone: string; keptDays: number; days?: HistoryDay[]; since?: string | null; orders: HistoryOrder[]; more: string | null;
  /** Days whose saved orders could not be read; their totals still count. Absent when every day was read. */
  failed?: string[] };
/** A read brings whole days until it has at least this many orders. */
export const HISTORY_CHUNK = 60;

const storedDay = (row: StoredDay): HistoryDay => {
  let sales: Partial<DaySales> = {};
  try { sales = row.sales ? JSON.parse(row.sales) as DaySales : {}; } catch { /* counts still stand */ }
  return { day: row.day, orders: Number(row.orders), confirmed: Number(row.confirmed), cancelled: Number(row.cancelled), ignored: Number(row.ignored),
    // counted before money was saved: its confirmed orders have no price on record
    money: sales.total ?? {}, unpriced: row.sales ? Number(sales.unpriced ?? 0) : Number(row.confirmed) };
};

export async function readHistory(db: D1Database, book: { history(): Promise<SavedOrder[]> }, pageId: string,
  input: { timeZone: string; before?: string | undefined; lastDays?: number | undefined; now?: number; chunk?: number }): Promise<HistoryAnswer> {
  const now = input.now ?? Date.now(), zone = input.timeZone, chunk = input.chunk ?? HISTORY_CHUNK;
  const dayOf = (at: number) => dayIn(at, zone);
  const today = dayOf(now), oldest = input.lastDays ? shiftDay(today, 1 - input.lastDays) : oldestKeptDay(today);
  const first = !input.before;
  // tomorrow: a day written before the café's time zone moved back may sit one day ahead
  const end = first ? shiftDay(today, 2) : input.before!;
  // The book first, then D1: the nightly run writes D1 before it removes a row, so an order is in one of them or in both
  // (matched by its id), never in neither. Older reads need no book: the first one brought every day a row falls on.
  const live = first ? await book.history() : [];
  const liveFrom = live.length ? shiftDay(live.map((order) => dayOf(order.at)).sort()[0]!, -1) : null;
  let from: string | null = null, total = 0, more = false;
  const packedList = await packedDays(db, pageId, oldest, end);
  for (const packed of packedList) {
    if (total >= chunk && (liveFrom === null || packed.day < liveFrom)) { more = true; break; }
    total += Number(packed.orders);
    from = packed.day;
  }
  const broken = new Set<string>();
  const saved = from === null ? new Map<string, SavedOrder[]>() : await readPacks(db, pageId, from, shiftDay(end, -1), broken);
  const merged = mergeDays(saved, live, dayOf);
  const all = new Map([...saved, ...merged]);
  const orders = [...all].filter(([day]) => day >= oldest)
    .flatMap(([day, list]) => list.map((order): HistoryOrder => ({ ...order, day })))
    // an order from before history was saved has no record: it counts, and there is nothing to show of it
    .filter((order) => order.sale)
    .sort((a, b) => b.day.localeCompare(a.day) || b.at - a.at || b.id.localeCompare(a.id));
  const failed = [...broken].filter((day) => day >= oldest).sort();
  const answer: HistoryAnswer = { today, timeZone: zone, keptDays: input.lastDays ?? ORDER_RECORD_DAYS, orders, more: more ? from : null, ...(failed.length ? { failed } : {}) };
  if (!first) return answer;
  const stored = input.lastDays ? (await storedDays(db, pageId, oldest, end)).values() : await allStoredDays(db, pageId);
  const days = new Map([...stored].map((row) => [row.day, storedDay(row)]));
  for (const [day, list] of merged) {
    if (input.lastDays && day < oldest) continue;
    // counted before orders were saved, or its pack cannot be read: the stored counts are whole, the rows may not be
    if (days.has(day) && (!saved.has(day) || broken.has(day))) continue;
    const summary = summarise(list, (at) => hourIn(at, zone));
    days.set(day, { day, orders: summary.orders, confirmed: summary.confirmed, cancelled: summary.cancelled, ignored: summary.ignored,
      money: summary.sales.total, unpriced: summary.sales.unpriced });
  }
  const since = [packedList[packedList.length - 1]?.day, orders[orders.length - 1]?.day].filter((day) => day !== undefined).sort()[0] ?? null;
  return { ...answer, since, days: [...days.values()].sort((a, b) => b.day.localeCompare(a.day)) };
}
