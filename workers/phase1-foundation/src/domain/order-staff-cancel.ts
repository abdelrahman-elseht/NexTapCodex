// Owns staff cancelling an order they confirmed (owner, Dec 20: not received, or it never happened) and taking back the stamps it
// gave: its own and its group guests'. Each goes back by undoStamp's rule (loyalty.ts) without its time limit: only while it is still
// its card's latest stamp and no free item was given after it. Otherwise it stays, the answer counts it, and the owner fixes the card's
// count. A free item's one-time code stops with its stamp (loyalty-win.ts). The order keeps its place in the nightly totals.
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { undoneStampStatements } from "./loyalty";
import { orderStampKey } from "./loyalty-confirm";
import { MAX_GROUP_MEMBERS, ORDER_STAMP_HOURS } from "./loyalty-guest";
import type { OrderBookApi } from "./order-book";
import type { HeldStamp } from "./order-book-made";

/** `kept`: stamps that could not go back. `push`: the guest's subscription to tell, when the order was still being made. */
export type StaffCancel = { stampsRemoved: number; stampsKept: number; push: string | null };

/** Refuses order_not_confirmed and order_cancelled (by the guest) with 409, an unknown order or one older than a stamp can be with 404.
 * Safe to repeat after a lost answer. */
export async function cancelConfirmedOrder(db: D1Database, orders: OrderBookApi, businessId: string, orderId: string, by: string, now: Date): Promise<StaffCancel> {
  const result = await orders.staffCancel(orderId, by, now.getTime() - ORDER_STAMP_HOURS * 3_600_000, now.getTime());
  if (!result.ok) {
    if (result.reason === "order_not_found") throw new DomainError("order_not_found", 404);
    throw new DomainError(result.reason === "order_cancelled" ? "order_cancelled" : "order_not_confirmed", 409);
  }
  if (!result.stamp) return { stampsRemoved: 0, stampsKept: 0, push: result.push };
  const { removed, kept } = await takeBack(db, businessId, orderId, result.stamp, now);
  if (!kept) await orders.stampRemoved(orderId);
  return { stampsRemoved: removed, stampsKept: kept, push: result.push };
}

async function takeBack(db: D1Database, businessId: string, orderId: string, stamp: HeldStamp, now: Date): Promise<{ removed: number; kept: number }> {
  // the order's own stamp: by the order's key (Confirm), or by its card and time (a stamp given again by hand after an Undo)
  const own = await db.prepare(`SELECT e.id,e.idempotency_key AS k FROM loyalty_events e JOIN loyalty_cards c ON c.id=e.card_id WHERE c.business_id=? AND c.phone_key=?
    AND e.kind='stamp' AND e.undone_at IS NULL AND (e.idempotency_key=? OR e.created_at=?) ORDER BY e.idempotency_key=? DESC LIMIT 1`)
    .bind(businessId, stamp.cardKey, orderStampKey(orderId), stamp.at, orderStampKey(orderId)).first<{ id: string; k: string }>();
  // the order says it was stamped but no such stamp stands: staff are told to look at the count
  if (!own) return { removed: 0, kept: 1 };
  // the group guests' stamps carry the order's key or the own stamp's, with ":g<n>" (loyalty-guest.ts)
  const bases = [...new Set([orderStampKey(orderId), own.k])].map((key) => `${key.slice(0, 60)}:g`);
  const keys = bases.flatMap((base) => Array.from({ length: MAX_GROUP_MEMBERS }, (_, index) => `${base}${index + 1}`));
  const group = (await db.prepare(`SELECT id FROM loyalty_events WHERE business_id=? AND kind='stamp' AND undone_at IS NULL
    AND idempotency_key IN (${keys.map(() => "?").join(",")})`).bind(businessId, ...keys).all<{ id: string }>()).results ?? [];
  const ids = [own.id, ...group.map((row) => row.id)], at = now.toISOString();
  await db.batch(ids.flatMap((id) => [
    db.prepare(`UPDATE loyalty_events SET undone_at=? WHERE id=? AND undone_at IS NULL AND NOT EXISTS (SELECT 1 FROM loyalty_events l
      WHERE l.card_id=loyalty_events.card_id AND l.id!=loyalty_events.id AND l.created_at>=loyalty_events.created_at AND (l.kind='redeem' OR l.undone_at IS NULL))`).bind(at, id),
    ...undoneStampStatements(db, id, at),
  ]));
  const removed = Number((await db.prepare(`SELECT COUNT(*) AS n FROM loyalty_events WHERE undone_at=? AND id IN (${ids.map(() => "?").join(",")})`)
    .bind(at, ...ids).first<{ n: number }>())?.n ?? 0);
  return { removed, kept: ids.length - removed };
}
