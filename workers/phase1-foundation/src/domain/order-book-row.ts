// Owns writing a new order's row in the page's order book. Rows are the order book's largest cost, so a new order takes over the oldest
// row once that one is past retention and its day is in the nightly totals (owner, Dec 22: the lowest cost at the same quality).
// A new row writes 2 rows (the row and its id's index) and its removal 1; a row taken over writes 2 and is never removed, so an order
// costs 2 in place of 3 (measured in the Workers runtime, tests/integration/phase1-order-book-runtime.test.ts). Every column is written, so
// nothing of the old order stays. The nightly run still removes the rows no order took over.
import type { OrderSql } from "./order-book-schema";
import { guardRetentionMs } from "./pager-order-guard";

/** Every column of order_book, in the order NewRow gives them; those an order does not start with are its defaults. */
const COLUMNS = ["k", "id", "page_id", "table_key", "device_key", "state", "created_at", "repeat_key", "ip_key", "closed_by", "closed_at", "guest_cancelled", "group_members",
  "claim_key", "claim_last3", "claim_first_name", "claim_stamped_at", "stamp_total_minor", "stamp_note", "ready_in_minutes", "ready_at", "guest_push", "staff_cancelled_at", "staff_cancelled_by", "guest_got_at", "scanned", "record", "friends_stamped", "gift", "gift_ask", "ring",
  "due_at", "start_at", "started_at", "remind_at", "told_at"] as const;
export type NewRow = { k: number; id: string; page_id: string; table_key: string; device_key: string; state: "waiting" | "blocked"; created_at: number } & Partial<Record<(typeof COLUMNS)[number], string | number | null>>;

/** `counted`: whether the nightly totals already have the day of an order that came at this time. */
export async function writeRow(sql: OrderSql, row: NewRow, counted: (createdAt: number) => Promise<boolean>): Promise<void> {
  const values = COLUMNS.map((column) => row[column] ?? (column === "guest_cancelled" ? 0 : null));
  // the first row by time is the oldest one: one row read, and one more for each older order still kept for its later time
  const oldest = (await sql.all<{ k: number; created_at: number }>("SELECT k,created_at FROM order_book WHERE page_id=? AND (due_at IS NULL OR due_at<?) ORDER BY k LIMIT 1",
    row.page_id, row.created_at - guardRetentionMs))[0];
  if (oldest && Number(oldest.created_at) < row.created_at - guardRetentionMs && await counted(Number(oldest.created_at))) {
    if (await sql.run(`UPDATE order_book SET ${COLUMNS.map((column) => `${column}=?`).join(",")} WHERE k=?`, ...values, oldest.k)) return;
  }
  await sql.run(`INSERT INTO order_book (${COLUMNS.join(",")}) VALUES (${COLUMNS.map(() => "?").join(",")})`, ...values);
}
