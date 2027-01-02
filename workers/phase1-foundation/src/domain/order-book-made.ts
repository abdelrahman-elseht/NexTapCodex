// Owns what happens to one order after staff confirm it (owner, Dec 20 and 22): marked ready by staff, received by the guest (their "I got
// it", a state of its own after ready), the guest's Web Push subscription, and a staff cancel that also closes its stamp. Statements over the page's order book for domain/order-book.ts, which has the class and
// every rule up to the confirm; the push itself is domain/guest-pager.ts and the stamps on the cards order-staff-cancel.ts.
import { GIFT_RECORD, staffGift, type StaffGift } from "./order-book-ask";
import { withOrderGift, type OrderGift } from "./order-book-gift";
import type { OrderSql } from "./order-book-schema";

/** The longest countdown an order keeps: 4 hours of preparation and buffer together. */
const MAX_READY_MINUTES = 240;
export const readyMinutesOrNull = (value: number | null | undefined): number | null =>
  Number.isInteger(value) && value! > 0 && value! <= MAX_READY_MINUTES ? value! : null;

/** Ready: `push` is the guest's subscription to notify, `table` the order's table key; `already` when it was ready before, or
 * `received`, the guest has it (nothing is written, nobody is told again). Not ok: not confirmed, cancelled or unknown. `open` is the object's word on the guest's
 * page (order-book-object.ts): it answered in the last minute; absent on D1, which has no live connections. */
export type ReadyResult = { ok: true; push: string | null; table: string; already?: true; received?: true; receivedAge?: number; open?: boolean } | { ok: false };

/** How long ago, in ms, the guest said "I got it". An age, not a time, is what a staff phone is told: it counts back on its own
 * clock, so a wrong one never shows more than the five minutes such an order stays, nor drops it early. */
const gotAge = (got: number | null, now: number) => Math.max(0, now - Number(got));

export async function ready(sql: OrderSql, pageId: string, orderId: string, now: number): Promise<ReadyResult> {
  const row = (await sql.all<{ push: string | null; table_key: string }>(`UPDATE order_book SET ready_at=? WHERE id=? AND page_id=? AND state='done'
    AND guest_cancelled=0 AND staff_cancelled_at IS NULL AND ready_at IS NULL AND guest_got_at IS NULL RETURNING guest_push AS push,table_key`, now, orderId, pageId))[0];
  if (row) return { ok: true, push: row.push, table: row.table_key };
  const before = (await sql.all<{ table_key: string; got: number | null }>(`SELECT table_key,guest_got_at AS got FROM order_book WHERE id=? AND page_id=?
    AND state='done' AND staff_cancelled_at IS NULL AND (ready_at IS NOT NULL OR guest_got_at IS NOT NULL)`, orderId, pageId))[0];
  return before ? { ok: true, push: null, table: before.table_key, already: true, ...(before.got ? { received: true as const, receivedAge: gotAge(before.got, now) } : {}) } : { ok: false };
}

/** The answer to "I got it". `got` names the order; alone, the phone is done with it: recorded now or before, or there is no such
 * order in this book. `later`: refused for a reason that may pass (another cookie, not confirmed), so the phone keeps the tap.
 * State 'cancelled': the cancel won, said in the status answer's words, so the page says so. */
export type ReceivedAnswer = { got: string; later?: true; state?: "cancelled"; by?: "staff"; held?: true };

/** The guest's "I got it", on a confirmed order whether staff marked it ready or not. The first one wins: a second send
 * writes nothing. Taken from the phone that sent the order (its device key); an order a waiter scanned in (`scanned`, its key the
 * staff phone's) from whoever holds its id, a random one only the guest's page and the café have. Before Ready it also closes the
 * order: a later Ready answers `already`. A cancelled order is never marked. `stored` runs when this send is the one recorded. */
export async function received(sql: OrderSql, pageId: string, orderId: string, device: string, now: number, stored?: () => void): Promise<ReceivedAnswer> {
  if (await sql.run(`UPDATE order_book SET guest_got_at=? WHERE id=? AND page_id=? AND (device_key=? OR scanned=1) AND state='done'
    AND guest_cancelled=0 AND staff_cancelled_at IS NULL AND guest_got_at IS NULL`, now, orderId, pageId, device) > 0) { stored?.(); return { got: orderId }; }
  const row = (await sql.all<{ mine: number | null; got: number | null; off: number; staff: number | null; stamped: string | null }>(
    `SELECT (device_key=? OR scanned=1) AS mine,guest_got_at AS got,guest_cancelled AS off,staff_cancelled_at AS staff,claim_stamped_at AS stamped
    FROM order_book WHERE id=? AND page_id=? AND state<>'blocked'`, device, orderId, pageId))[0];
  if (!row) return { got: orderId };
  if (Number(row.mine) !== 1) return { got: orderId, later: true };
  if (row.staff) return { got: orderId, state: "cancelled", by: "staff", ...(row.stamped ? { held: true as const } : {}) };
  if (Number(row.off) === 1) return { got: orderId, state: "cancelled" };
  return row.got ? { got: orderId } : { got: orderId, later: true };
}

/** `receivedAges`: by id, how long ago each of `received` said so (gotAge); left out when there is none. */
export type OrderMarks = { ready: string[]; received: string[]; receivedAges?: Record<string, number>; cancelled: string[] };

/** For a staff phone that opens the screen its list is on: one call for the whole list, inside the late-minutes read. Reads the rows since `sinceMs` by their
 * time-ordered key, so its cost is the number of orders in that window. */
export async function marks(sql: OrderSql, pageId: string, sinceMs: number, now: number): Promise<OrderMarks> {
  const marked = "page_id=? AND (ready_at IS NOT NULL OR guest_got_at IS NOT NULL OR guest_cancelled=1) AND staff_cancelled_at IS NULL";
  // a booked order may have come days ago: found by its due time (the order_book_due index)
  const rows = await sql.all<{ id: string; got: number | null; off: number }>(`SELECT id,guest_got_at AS got,guest_cancelled AS off FROM order_book WHERE k>=? AND ${marked}
    UNION SELECT id,guest_got_at,guest_cancelled FROM order_book WHERE due_at IS NOT NULL AND due_at>=? AND k<? AND ${marked}`, sinceMs * 1000, pageId, sinceMs, sinceMs * 1000, pageId);
  const made = rows.filter((row) => Number(row.off) !== 1);
  const got = made.filter((row) => row.got);
  return { ready: made.filter((row) => !row.got).map((row) => row.id), received: got.map((row) => row.id),
    ...(got.length ? { receivedAges: Object.fromEntries(got.map((row) => [row.id, gotAge(row.got, now)])) } : {}),
    cancelled: rows.filter((row) => Number(row.off) === 1).map((row) => row.id) };
}

/** What a staff order card shows of an order it opens, the same facts its buttons and the late-minutes read already tell that
 * phone: `by`, who confirmed it (as Confirm's "already" answer names them); `stamped`, its stamp was given. */
/** Who cancelled a booked order its guest took back after staff confirmed it (routes/pager.ts). */
export const BY_GUEST = "guest";
export type StaffView = { state: "waiting" | "confirmed" | "ignored" | "cancelled"; by?: string; cancelledBy?: "guest" | "staff";
  stamped?: true; ready?: true; received?: true; receivedAge?: number } & StaffGift;

export async function staffView(sql: OrderSql, pageId: string, orderId: string, now: number): Promise<StaffView | null> {
  const row = (await sql.all<{ state: string; off: number; staff: number | null; staffBy: string | null; by: string | null; ready: number | null; got: number | null; stamped: string | null; gift: string | null; ask: string | null; record: string | null }>(
    `SELECT state,guest_cancelled AS off,staff_cancelled_at AS staff,staff_cancelled_by AS "staffBy",closed_by AS "by",ready_at AS ready,guest_got_at AS got,claim_stamped_at AS stamped,gift,gift_ask AS ask,${GIFT_RECORD}
    FROM order_book WHERE id=? AND page_id=? AND state<>'blocked'`, orderId, pageId))[0];
  if (!row) return null;
  // an order called off says what became of its gift, with no request: nothing is left to approve
  const offGift = () => staffGift(row.gift, null, now, true);
  if (row.state === "ignored") return { state: "ignored", ...offGift() };
  if (row.state !== "done") return { state: "waiting", ...staffGift(row.gift, row.ask, now, false, { id: orderId, text: row.record }) };
  if (Number(row.off) === 1) return { state: "cancelled", cancelledBy: "guest", ...offGift() };
  if (row.staff) return { state: "cancelled", cancelledBy: row.staffBy === BY_GUEST ? "guest" : "staff", ...offGift() };
  return { state: "confirmed", by: row.by ?? "", ...(row.stamped ? { stamped: true as const } : {}), ...(row.ready ? { ready: true as const } : {}),
    ...(row.got ? { received: true as const, receivedAge: gotAge(row.got, now) } : {}), ...staffGift(row.gift, row.ask, now, false, { id: orderId, text: row.record }) };
}

/** Keeps the guest's subscription on its order until it is ready. From the phone that sent the order (its device key); an order a
 * waiter scanned in from whoever holds its id, as for `received`. */
export async function savePush(sql: OrderSql, pageId: string, orderId: string, device: string, push: string): Promise<boolean> {
  return (await sql.run(`UPDATE order_book SET guest_push=? WHERE id=? AND page_id=? AND (device_key=? OR scanned=1) AND state IN ('waiting','done')
    AND guest_cancelled=0 AND staff_cancelled_at IS NULL AND ready_at IS NULL`, push, orderId, pageId, device)) > 0;
}

/** The stamp a cancelled order still holds: its card's key and when it was given. */
export type HeldStamp = { cardKey: string; at: string };
/** `push`: the guest's subscription, only while the order was still being made. */
export type StaffCancelResult = { ok: true; stamp: HeldStamp | null; push: string | null; table: string; gift?: OrderGift } | { ok: false; reason: "not_confirmed" | "order_cancelled" | "order_not_found" };

/** Staff cancel a confirmed order that came since `sinceMs`. In the same write its claims not stamped yet go (its own and its group
 * guests'), so nothing can stamp it afterwards. A second cancel answers the stamp still held, so taking it back can be tried again. */
export async function staffCancel(sql: OrderSql, pageId: string, orderId: string, by: string, sinceMs: number, now: number): Promise<StaffCancelResult> {
  const row = (await sql.all<{ key: string | null; at: string | null; push: string | null; first: number; ready: number | null; table: string; gift: string | null }>(`UPDATE order_book SET
      staff_cancelled_by=COALESCE(staff_cancelled_by,?),staff_cancelled_at=COALESCE(staff_cancelled_at,?),group_members=NULL,stamp_note=NULL,friends_stamped=NULL,
      claim_key=CASE WHEN claim_stamped_at IS NULL THEN NULL ELSE claim_key END
    WHERE id=? AND page_id=? AND state='done' AND guest_cancelled=0 AND (created_at>=? OR due_at>=?)
    RETURNING claim_key AS key,claim_stamped_at AS at,guest_push AS push,staff_cancelled_at=? AS first,ready_at AS ready,table_key AS "table",gift`,
  by.slice(0, 40), now, orderId, pageId, sinceMs, sinceMs, now))[0];
  if (row) return { ok: true, stamp: row.key && row.at ? { cardKey: row.key, at: row.at } : null, push: row.first && row.ready === null ? row.push : null, table: row.table, ...withOrderGift(row.gift) };
  const found = (await sql.all<{ state: string; cancelled: number; created_at: number }>(
    "SELECT state,guest_cancelled AS cancelled,MAX(created_at,COALESCE(due_at,0)) AS created_at FROM order_book WHERE id=? AND page_id=?", orderId, pageId))[0];
  if (!found || found.state === "blocked" || Number(found.created_at) < sinceMs) return { ok: false, reason: "order_not_found" };
  return { ok: false, reason: Number(found.cancelled) === 1 ? "order_cancelled" : "not_confirmed" };
}

/** The cancelled order's stamp went back: it no longer counts as stamped in the nightly totals. */
export async function stampRemoved(sql: OrderSql, pageId: string, orderId: string): Promise<void> {
  await sql.run("UPDATE order_book SET claim_key=NULL,claim_stamped_at=NULL WHERE id=? AND page_id=? AND staff_cancelled_at IS NOT NULL", orderId, pageId);
}
