// Owns which orders of the page's order book object have waited too long for a confirm, and which of those the linked owner was
// already told about (order-book-waiting-alert.ts asks, bot/order-waiting.ts sends). The page's Durable Object only.
// Nothing is written for an order: one row of order_book_meta ("waiting_told") holds when the owner was last told, and every
// order that had waited long enough by then is done with. An order is found by its time, never by its state alone (no index).
import type { OrderSql } from "./order-book-schema";
import { HISTORY_COLUMNS, pricesOf, savedOrder, type HistoryRow, type SavedOrder } from "./order-records";

export const WAITING_TOO_LONG_MS = 5 * 60_000;
/** At most one message in this long for a page. */
export const WAITING_GAP_MS = 15 * 60_000;
/** An order is told of within 20 minutes of coming. One older than this was left by a release without the alert, or by an
 * outage: it is no news, and the read stays small. */
const LOOK_BACK_MS = 60 * 60_000;
/** Orders a message names. */
export const WAITING_NAMED = 3;
const TOLD = "waiting_told";

/** One waiting order as the message names it: nothing of who ordered. */
export type WaitingOrderLine = { at: number; kind: SavedOrder["kind"]; table: string; total?: { minor: number; currency: string } };
export type WaitingOrders = { count: number; first: WaitingOrderLine[] };

/** Not a booked order: nobody is waiting for it yet, and from its start time staff are reminded every 5 minutes
 * (order-book-later.ts). A due time before the order came is an old one's, as there. */
const UNTOLD = "k>? AND created_at>? AND state='waiting' AND (due_at IS NULL OR due_at<=created_at)";
const since = (told: number, now: number) => { const at = Math.max(told - WAITING_TOO_LONG_MS, now - LOOK_BACK_MS); return [at * 1000, at] as const; };

/** When the owner was last told; 0 for never. */
export const waitingTold = async (sql: OrderSql): Promise<number> =>
  Number((await sql.all<{ value: string }>("SELECT value FROM order_book_meta WHERE name=?", TOLD))[0]?.value ?? 0);
export const keepWaitingTold = async (sql: OrderSql, at: number): Promise<void> => {
  await sql.run("INSERT INTO order_book_meta (name,value) VALUES (?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value", TOLD, String(at));
};

/** When to look at an order that came at `at`. */
export const waitingDue = (at: number, told: number): number => Math.max(at + WAITING_TOO_LONG_MS, told + WAITING_GAP_MS);

/** When to look next, for the oldest waiting order not told of; null when there is none. */
export async function nextWaiting(sql: OrderSql, told: number, now: number): Promise<number | null> {
  const at = (await sql.all<{ at: number | null }>(`SELECT MIN(created_at) AS at FROM order_book WHERE ${UNTOLD}`, ...since(told, now)))[0]?.at;
  return at === null || at === undefined ? null : waitingDue(Number(at), told);
}

/** The orders to tell of now, oldest first; none while the last message is too recent. */
export async function waitingTooLong(sql: OrderSql, told: number, now: number): Promise<WaitingOrders> {
  if (now < told + WAITING_GAP_MS) return { count: 0, first: [] };
  const rows = await sql.all<HistoryRow & { count: number }>(`SELECT ${HISTORY_COLUMNS},COUNT(*) OVER () AS count FROM order_book
    WHERE ${UNTOLD} AND created_at<=? ORDER BY k LIMIT ?`, ...since(told, now), now - WAITING_TOO_LONG_MS, WAITING_NAMED);
  return { count: Number(rows[0]?.count ?? 0), first: rows.map((row) => {
    const { at, kind, sale } = savedOrder(row), prices = pricesOf(sale);
    return { at, kind, table: sale?.table || row.table_key, ...(prices ? { total: { minor: prices.total, currency: prices.currency } } : {}) };
  }) };
}
