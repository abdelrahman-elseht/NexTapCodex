// Owns staff cancelling an order they confirmed (owner, Dec 20: a delivery the guest never took, an order that never
// happened) and taking back the stamps it gave: the order's own stamp and its group guests' stamps, found by the order's
// stamp key (domain/order-book.ts staffCancel). A stamp is taken back with undoStamp's rule (loyalty.ts) but with no time
// limit: only while it is still the card's latest stamp and no free item was given after it. Otherwise it stays, and the
// owner fixes the card's count (Loyalty, fix count). The order keeps its place in the nightly totals and busiest hours.
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { undoneStampStatements } from "./loyalty";
import { ORDER_STAMP_HOURS } from "./loyalty-guest";
import type { CancelledStamp, OrderBookApi } from "./order-book";

/** How long after it came an order can be cancelled by staff: as long as it can be stamped (a café day and then some). */
export const STAFF_CANCEL_HOURS = ORDER_STAMP_HOURS;

export type StaffCancelAnswer = { cancelled: true; again: boolean; stampsRemoved: number; stampsKept: number };

/**
 * Cancels a confirmed order of this page and takes back its stamps. Refuses (409) an order not confirmed yet
 * (`order_not_confirmed`: staff ignore a waiting one instead) or one the guest cancelled (`order_cancelled`), and (404) one
 * unknown or older than STAFF_CANCEL_HOURS. A second cancel of the same order tries its stamps again and answers again: true.
 */
export async function cancelConfirmedOrder(db: D1Database, orders: OrderBookApi, businessId: string, orderId: string, by: string, now: Date): Promise<StaffCancelAnswer> {
  const result = await orders.staffCancel(orderId, by || "Staff", now.getTime() - STAFF_CANCEL_HOURS * 3_600_000, now.getTime());
  if (!result.ok) {
    if (result.reason === "order_not_found") throw new DomainError("order_not_found", 404);
    throw new DomainError(result.reason === "guest_cancelled" ? "order_cancelled" : "order_not_confirmed", 409);
  }
  if (!result.stamp) return { cancelled: true, again: result.again, stampsRemoved: 0, stampsKept: 0 };
  const { removed, kept } = await takeBackOrderStamps(db, businessId, result.stamp, now);
  // every stamp is gone: the order no longer counts as stamped in the nightly totals
  if (kept === 0) await orders.stampRemoved(orderId);
  return { cancelled: true, again: result.again, stampsRemoved: removed, stampsKept: kept };
}

/** The order's stamps still standing, newest first: by its stamp key (its own, and its group guests' with ":g<n>"), or, for
 * an order stamped before stamp keys were kept, the stamp on its claim's card at the time it was stamped. */
async function orderStampEvents(db: D1Database, businessId: string, stamp: CancelledStamp): Promise<string[]> {
  if (stamp.key) {
    const prefix = `${stamp.key.slice(0, 60)}:g`;
    const rows = await db.prepare(`SELECT id FROM loyalty_events WHERE business_id=? AND kind='stamp' AND undone_at IS NULL
      AND (idempotency_key=? OR (idempotency_key>=? AND idempotency_key<?)) ORDER BY created_at DESC`)
      .bind(businessId, stamp.key, prefix, `${prefix.slice(0, -1)}h`).all<{ id: string }>();
    return (rows.results ?? []).map((row) => row.id);
  }
  if (!stamp.claimKey) return [];
  const rows = await db.prepare(`SELECT e.id FROM loyalty_events e JOIN loyalty_cards c ON c.id=e.card_id WHERE c.business_id=? AND c.phone_key=?
    AND e.kind='stamp' AND e.undone_at IS NULL AND e.created_at=?`).bind(businessId, stamp.claimKey, stamp.at).all<{ id: string }>();
  return (rows.results ?? []).map((row) => row.id);
}

/** Takes back each of the order's stamps that is still its card's latest and has no free item after it, in one batch. */
export async function takeBackOrderStamps(db: D1Database, businessId: string, stamp: CancelledStamp, now: Date): Promise<{ removed: number; kept: number }> {
  const events = await orderStampEvents(db, businessId, stamp);
  if (!events.length) return { removed: 0, kept: 0 };
  const at = now.toISOString();
  await db.batch(events.flatMap((eventId) => [
    db.prepare(`UPDATE loyalty_events SET undone_at=? WHERE id=? AND business_id=? AND kind='stamp' AND undone_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM loyalty_events l WHERE l.card_id=loyalty_events.card_id AND l.id!=loyalty_events.id AND l.created_at>=loyalty_events.created_at
        AND (l.kind='redeem' OR l.undone_at IS NULL))`).bind(at, eventId, businessId),
    ...undoneStampStatements(db, eventId, at),
  ]));
  const marks = events.map(() => "?").join(",");
  const undone = await db.prepare(`SELECT COUNT(*) AS n FROM loyalty_events WHERE id IN (${marks}) AND undone_at=?`).bind(...events, at).first<{ n: number }>();
  const removed = Number(undone?.n ?? 0);
  return { removed, kept: events.length - removed };
}
