// Owns the kept contents on the order book's rows and the list of orders still waiting that a staff phone reads: how long the
// contents stay (the write that answers an order empties them, domain/order-book.ts; this file empties the unanswered ones),
// and which waiting orders one read returns. Sealing is order-content.ts, the answer's shape and the access rule order-waiting.ts.
import { marksFrom, type MarkRow, type OrderMarks } from "./order-book-made";
import type { OrderSql } from "./order-book-schema";
import { ringsTable, type Sections } from "./pager-tables";

/** An unanswered order's contents are kept and returned for this long after it came. */
export const KEPT_MS = 60 * 60_000;
/** The most waiting orders one read returns. */
const WAITING_MAX = 50;
/** How far behind KEPT_MS a read looks for contents to empty: what is older is emptied by the next order or the nightly run. */
const FORGET_BEHIND_MS = 60 * 60_000;

/** The row's `contents`: two digits for the push's "flagged" and "possible repeat", then the sealed order. */
export const storedContents = (sealed: string | null | undefined, flagged = false, repeat = false): string | null =>
  sealed ? `${Number(flagged)}${Number(repeat)}${sealed}` : null;

export type HeldRow = { k: number; created_at: number; kept: number | null };

/** Empties the contents of those of `rows` that are past KEPT_MS: one statement, and none when there is none. */
export async function forgetExpired(sql: OrderSql, pageId: string, rows: readonly HeldRow[], now: number): Promise<void> {
  const old = rows.filter((row) => Number(row.kept) === 1 && Number(row.created_at) <= now - KEPT_MS).map((row) => Number(row.k));
  if (!old.length) return;
  await sql.run("UPDATE order_book SET contents=NULL WHERE k>=? AND k<=? AND page_id=? AND created_at<=? AND contents IS NOT NULL",
    Math.min(...old), Math.max(...old), pageId, now - KEPT_MS);
}

/** The nightly run's share: every row past KEPT_MS. */
export async function forgetAll(sql: OrderSql, pageId: string, now: number): Promise<void> {
  await sql.run("UPDATE order_book SET contents=NULL WHERE page_id=? AND created_at<=? AND contents IS NOT NULL", pageId, now - KEPT_MS);
}

/** What a phone asks: the ids it has a whole copy of, and its waiter section (pager-tables.ts). */
export type Ask = Sections & { have: string[] };
export type WaitingRow = { id: string; at: number; table: string; contents: string | null };
export type MarksAndWaiting = OrderMarks & { waiting?: WaitingRow[] };

/** The marks (order-book-made.ts) and the waiting orders in one read of the rows' time-ordered key: the orders of the last
 * KEPT_MS that nobody answered, that this phone's alerts cover and that it has no copy of, oldest first. */
export async function marksAndWaiting(sql: OrderSql, pageId: string, sinceMs: number, ask: Ask, now: number): Promise<MarksAndWaiting> {
  const rows = await sql.all<MarkRow & HeldRow & { state: string; table_key: string; contents: string | null }>(`SELECT k,id,state,table_key,created_at,contents,contents IS NOT NULL AS kept,
    guest_got_at AS got,guest_cancelled AS off,ready_at AS ready,staff_cancelled_at AS staff FROM order_book WHERE k>=? AND page_id=?`,
  Math.min(sinceMs, now - KEPT_MS - FORGET_BEHIND_MS) * 1000, pageId);
  await forgetExpired(sql, pageId, rows, now);
  const have = new Set(ask.have);
  const waiting = rows.filter((row) => row.state === "waiting" && Number(row.created_at) > now - KEPT_MS && !have.has(row.id) && ringsTable(row.table_key, ask))
    .sort((a, b) => Number(a.k) - Number(b.k)).slice(0, WAITING_MAX)
    .map((row) => ({ id: row.id, at: Number(row.created_at), table: row.table_key, contents: row.contents }));
  return { ...marksFrom(rows.filter((row) => Number(row.k) >= sinceMs * 1000)), waiting };
}
