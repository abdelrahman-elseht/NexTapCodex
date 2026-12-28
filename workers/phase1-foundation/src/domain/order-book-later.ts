// Owns booked orders on the page's order book (owner, Dec 28): what the guest wanted (due_at), when staff must start (start_at), when they
// started (started_at) and when they are next reminded (remind_at). Statements for domain/order-book.ts and the object's alarm
// (order-book-object.ts), which sends the reminder. The times come from domain/order-later.ts.
// An order is booked while it has a due time and nobody started it: `BOOKED` names the order_book_due index's condition, so the reads
// touch booked orders only. A due time counts only when it is after the order came: a Worker rolled back to a release without these
// columns can leave an old one on a row a new order took over.
import type { OrderSql } from "./order-book-schema";
import type { LaterTimes } from "./order-later";
import { HISTORY_COLUMNS, savedOrder, type HistoryRow, type SavedOrder } from "./order-records";

const BOOKED = "due_at IS NOT NULL AND started_at IS NULL";
/** Still to be made: not cancelled, ignored, ready or received. */
const OPEN = "due_at>created_at AND state IN ('waiting','done') AND guest_cancelled=0 AND staff_cancelled_at IS NULL AND ready_at IS NULL AND guest_got_at IS NULL";
/** Nobody pressed "Start making": told again this often, until this long after the order was due. */
export const REMIND_EVERY_MS = 5 * 60_000;
export const REMIND_PAST_DUE_MS = 30 * 60_000;

/** In a Confirm's own write: an order confirmed at or after its start time is being made at once. Takes `now` twice. */
export const STARTED_ON_CONFIRM = "started_at=CASE WHEN start_at<=? AND started_at IS NULL THEN ? ELSE started_at END";

/** `due` and `start` are times on the server's clock (ms); `remind`: it is time to start. */
export type BookedOrder = SavedOrder & { due: number; start: number; remind: boolean };

export async function booked(sql: OrderSql, pageId: string, now: number): Promise<BookedOrder[]> {
  const rows = await sql.all<HistoryRow & { due: number; start: number; told: number | null }>(`SELECT ${HISTORY_COLUMNS},due_at AS due,start_at AS start,told_at AS told
    FROM order_book WHERE ${BOOKED} AND page_id=? AND ${OPEN} ORDER BY start_at`, pageId);
  return rows.map((row) => ({ ...savedOrder(row), due: Number(row.due), start: Number(row.start), remind: row.told !== null || Number(row.start) <= now }));
}

export type StartResult = { ok: true; already?: true } | { ok: false };
/** "Start making", from a confirmed or a still waiting order (which it confirms). The first press counts; a second answers `already`. */
export async function start(sql: OrderSql, pageId: string, orderId: string, by: string, now: number): Promise<StartResult> {
  const changed = await sql.run(`UPDATE order_book SET started_at=?,remind_at=NULL,closed_by=CASE WHEN state='waiting' THEN ? ELSE closed_by END,
      closed_at=CASE WHEN state='waiting' THEN ? ELSE closed_at END,state='done'
    WHERE id=? AND page_id=? AND ${BOOKED} AND ${OPEN}`, now, by.slice(0, 40), now, orderId, pageId);
  if (changed > 0) return { ok: true };
  const row = (await sql.all("SELECT 1 AS x FROM order_book WHERE id=? AND page_id=? AND started_at IS NOT NULL AND state='done' AND guest_cancelled=0 AND staff_cancelled_at IS NULL", orderId, pageId))[0];
  return row ? { ok: true, already: true } : { ok: false };
}

/** Whether the page has a booked order nobody started on: the index's rows only. */
export const anyBooked = async (sql: OrderSql, pageId: string) => (await sql.all(`SELECT 1 AS x FROM order_book WHERE ${BOOKED} AND page_id=? AND ${OPEN} LIMIT 1`, pageId)).length > 0;

/** The next reminder of the page, or null. */
export async function nextReminder(sql: OrderSql, pageId: string): Promise<number | null> {
  const row = (await sql.all<{ at: number | null }>(`SELECT MIN(remind_at) AS at FROM order_book WHERE ${BOOKED} AND page_id=? AND remind_at IS NOT NULL AND ${OPEN}`, pageId))[0];
  return row?.at == null ? null : Number(row.at);
}

const FULL_RUN = "full_run_at";
/** The object has one alarm. When a reminder comes before the nightly work, the time that work was set for is kept here, so a reminder
 * does not run it early. Written for booked orders only. */
export async function fullRunAt(sql: OrderSql): Promise<number | null> {
  const row = (await sql.all<{ value: string }>("SELECT value FROM order_book_meta WHERE name=?", FULL_RUN))[0];
  return row ? Number(row.value) : null;
}
export async function keepFullRun(sql: OrderSql, at: number | null): Promise<void> {
  if (at === null) await sql.run("DELETE FROM order_book_meta WHERE name=?", FULL_RUN);
  else await sql.run("INSERT INTO order_book_meta (name,value) VALUES (?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value", FULL_RUN, String(at));
}

export type Reminder = { id: string; order: SavedOrder; due: number; start: number; again: boolean };
/** The orders to remind of now; each is set to be told again, or no more once long past due. */
export async function takeReminders(sql: OrderSql, pageId: string, now: number): Promise<Reminder[]> {
  const rows = await sql.all<HistoryRow & { due: number; start: number; told: number | null }>(`SELECT ${HISTORY_COLUMNS},due_at AS due,start_at AS start,told_at AS told
    FROM order_book WHERE ${BOOKED} AND page_id=? AND remind_at<=? AND ${OPEN} ORDER BY start_at`, pageId, now);
  for (const row of rows) {
    const next = now + REMIND_EVERY_MS;
    await sql.run("UPDATE order_book SET told_at=?,remind_at=? WHERE id=? AND page_id=?", now, next <= Number(row.due) + REMIND_PAST_DUE_MS ? next : null, row.id, pageId);
  }
  return rows.map((row) => ({ id: row.id, order: savedOrder(row), due: Number(row.due), start: Number(row.start), again: row.told !== null }));
}

export type GuestLater = { due: number; booked?: true };
/** What the guest's page is told of a booked order: when it is due, and that nobody started it yet. */
export const guestLater = (row: { due: number | null; created_at: number; started: number | null; ready: number | null }): GuestLater | null =>
  row.due !== null && row.due !== undefined && Number(row.due) > Number(row.created_at) ? { due: Number(row.due), ...(row.started || row.ready ? {} : { booked: true as const }) } : null;

export const laterColumns = (later: LaterTimes | null | undefined) => later ? { due_at: later.due, start_at: later.start, remind_at: later.remind } : {};
