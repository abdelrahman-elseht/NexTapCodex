// Owns the kept contents on the order book's rows and the list of orders still waiting that a staff phone reads: how long the
// contents are given out (the write that answers an order empties them, domain/order-book.ts; nothing is written for one
// nobody answers, whose hour key is destroyed instead) and which waiting orders one read returns. Sealing and the keys are
// order-content.ts, the answer's shape and the access rule order-waiting.ts.
import { marksFrom, type MarkRow, type OrderMarks } from "./order-book-made";
import type { OrderSql } from "./order-book-schema";
import { ringsTable, type Sections } from "./pager-tables";

/** An unanswered order's contents are returned for this long after it came, never later. */
export const KEPT_MS = 60 * 60_000;
/** The most waiting orders one read returns. */
const WAITING_MAX = 50;

/** The row's `contents`: two digits for the push's "flagged" and "possible repeat", then the sealed order. */
export const storedContents = (sealed: string | null, flagged = false, repeat = false): string | null =>
  sealed ? `${Number(flagged)}${Number(repeat)}${sealed}` : null;

/** What a phone asks: the ids it has a whole copy of, and its waiter section (pager-tables.ts). */
export type Ask = Sections & { have: string[] };
/** `order`: the push's JSON with its flags, null when the contents are not there or cannot be opened any more. */
export type WaitingRow = { id: string; at: number; table: string; order: Record<string, unknown> | null };
export type MarksAndWaiting = OrderMarks & { waiting?: WaitingRow[] };

/** The marks (order-book-made.ts) and the waiting orders in one read of the rows' time-ordered key: the orders of the last
 * KEPT_MS that nobody answered, that this phone's alerts cover and that it has no copy of, oldest first. */
export async function marksAndWaiting(sql: OrderSql, pageId: string, sinceMs: number, ask: Ask, now: number,
  open: (orderId: string, sealed: string) => Promise<Record<string, unknown> | null>): Promise<MarksAndWaiting> {
  const rows = await sql.all<MarkRow & { k: number; created_at: number; state: string; table_key: string; contents: string | null }>(`SELECT k,id,state,table_key,created_at,contents,
    guest_got_at AS got,guest_cancelled AS off,ready_at AS ready,staff_cancelled_at AS staff FROM order_book WHERE k>=? AND page_id=?`,
  Math.min(sinceMs, now - KEPT_MS) * 1000, pageId);
  const have = new Set(ask.have);
  const lacking = rows.filter((row) => row.state === "waiting" && Number(row.created_at) > now - KEPT_MS && !have.has(row.id) && ringsTable(row.table_key, ask))
    .sort((a, b) => Number(a.k) - Number(b.k)).slice(0, WAITING_MAX);
  const waiting = await Promise.all(lacking.map(async ({ id, created_at, table_key, contents }): Promise<WaitingRow> => {
    const opened = contents ? await open(id, contents.slice(2)) : null;
    const flags = { ...(contents?.[0] === "1" ? { f: 1 } : {}), ...(contents?.[1] === "1" ? { r: 1 } : {}) };
    return { id, at: Number(created_at), table: table_key, order: opened && { ...opened, ...flags } };
  }));
  return { ...marksFrom(rows.filter((row) => Number(row.k) >= sinceMs * 1000)), waiting };
}
