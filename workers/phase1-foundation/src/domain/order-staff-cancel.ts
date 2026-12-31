// Owns staff cancelling an order they confirmed (owner, Dec 20: not received, or it never happened) and taking back the stamps it
// gave: its own and its group guests'. Each goes back by undoStamp's rule (loyalty.ts) without its time limit: only while it is still
// its card's latest stamp and no free item was given after it. Otherwise it stays, the answer counts it, and the owner fixes the card's
// count. A free item's one-time code stops with its stamp (loyalty-win.ts). The nightly totals keep the order, as cancelled.
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { undoneStampStatements } from "./loyalty";
import { orderStampKey } from "./loyalty-confirm";
import { MAX_GROUP_MEMBERS, ORDER_STAMP_HOURS } from "./loyalty-guest";
import { returnGift } from "./loyalty-gift-hold";
import { settleCancelled } from "./loyalty-gift-settle";
import type { OrderBookApi } from "./order-book";
import type { HeldStamp } from "./order-book-made";

/** giftReturned: the loyalty gift the order used is on the guest's card again. `kept`: stamps that could not go back. `push`: the guest's subscription to tell, when the order was still being made. */
export type StaffCancel = { stampsRemoved: number; stampsKept: number; push: string | null; table: string; giftReturned?: true };

/** Refuses order_not_confirmed and order_cancelled (by the guest) with 409, an unknown order or one older than a stamp can be with 404.
 * Safe to repeat after a lost answer. */
export async function cancelConfirmedOrder(db: D1Database, orders: OrderBookApi, businessId: string, orderId: string, by: string, now: Date, secret: () => string): Promise<StaffCancel> {
  const result = await orders.staffCancel(orderId, by, now.getTime() - ORDER_STAMP_HOURS * 3_600_000, now.getTime());
  if (!result.ok) {
    if (result.reason === "order_not_found") throw new DomainError("order_not_found", 404);
    throw new DomainError(result.reason === "order_cancelled" ? "order_cancelled" : "order_not_confirmed", 409);
  }
  const giftBack = () => settleCancelled(db, orders, secret, businessId, orderId, result.gift, now);
  // a gift staff applied may be newer than the order's stamp and would hold it on the card, so it goes back first
  const early = result.gift?.k ? await giftBack() : null;
  // a cashier's apply under way may spend the gift after it went back just above, which holds the stamp: it goes back again
  let late = false;
  const again = result.gift?.k ? async () => { late = await returnGift(db, businessId, orderId, now); } : undefined;
  const { removed, kept } = result.stamp ? await takeBack(db, businessId, orderId, result.stamp, now, again) : { removed: 0, kept: 0 };
  // none removed and none kept: another cancel at the same moment took them back, and tells the order
  if (removed && !kept) await orders.stampRemoved(orderId);
  // else the stamps first: they are newer than the gift, so the gift would not stand in their way, and the guest hears one final count
  const returned = late || (early ?? await giftBack());
  return { stampsRemoved: removed, stampsKept: kept, push: result.push, table: result.table, ...(returned ? { giftReturned: true as const } : {}) };
}

/** `again`: run when a stamp would stay, after which taking back is tried once more. */
async function takeBack(db: D1Database, businessId: string, orderId: string, stamp: HeldStamp, now: Date, again?: () => Promise<void>): Promise<{ removed: number; kept: number }> {
  // the order's own stamp: by the order's key (Confirm), or by its card and time (a stamp given again by hand after an Undo)
  const groupOf = (key: string) => {
    // the group guests' stamps carry the order's key or the own stamp's, with ":g<n>" (loyalty-guest.ts)
    const keys = Array.from({ length: MAX_GROUP_MEMBERS }, (_, index) => `${key.slice(0, 60)}:g${index + 1}`);
    return db.prepare(`SELECT id FROM loyalty_events WHERE business_id=? AND kind='stamp' AND undone_at IS NULL
      AND idempotency_key IN (${keys.map(() => "?").join(",")})`).bind(businessId, ...keys);
  };
  const [ownRows, groupRows] = await db.batch([db.prepare(`SELECT e.id,e.idempotency_key AS k FROM loyalty_events e JOIN loyalty_cards c ON c.id=e.card_id WHERE c.business_id=? AND c.phone_key=?
    AND e.kind='stamp' AND e.undone_at IS NULL AND (e.idempotency_key=? OR e.created_at=?) ORDER BY e.idempotency_key=? DESC LIMIT 1`)
    .bind(businessId, stamp.cardKey, orderStampKey(orderId), stamp.at, orderStampKey(orderId)), groupOf(orderStampKey(orderId))]);
  const own = (ownRows!.results as Array<{ id: string; k: string }>)[0];
  // the order says it was stamped but no such stamp stands: staff are told to look at the count
  if (!own) return { removed: 0, kept: 1 };
  const group = [...groupRows!.results as Array<{ id: string }>, ...(own.k === orderStampKey(orderId) ? [] : (await groupOf(own.k).all<{ id: string }>()).results ?? [])];
  const ids = [...new Set([own.id, ...group.map((row) => row.id)])];
  const attempt = async () => {
    // a time of this attempt alone (digits below the millisecond): of two cancels at once, only the one that marked a stamp takes it off its card
    const at = now.toISOString().replace("Z", `${String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000).padStart(6, "0")}Z`);
    const done = await db.batch([...ids.flatMap((id) => [
      db.prepare(`UPDATE loyalty_events SET undone_at=? WHERE id=? AND undone_at IS NULL AND NOT EXISTS (SELECT 1 FROM loyalty_events l
        WHERE l.card_id=loyalty_events.card_id AND l.id!=loyalty_events.id AND l.created_at>=loyalty_events.created_at AND l.undone_at IS NULL)`).bind(at, id),
      ...undoneStampStatements(db, id, at),
    ]), db.prepare(`SELECT SUM(undone_at=?) AS removed,SUM(undone_at IS NULL) AS kept FROM loyalty_events WHERE id IN (${ids.map(() => "?").join(",")})`).bind(at, ...ids)]);
    const counts = (done.at(-1)?.results as Array<{ removed: number | null; kept: number | null }> | undefined)?.[0];
    return { removed: Number(counts?.removed ?? 0), kept: Number(counts?.kept ?? 0) };
  };
  const first = await attempt();
  if (!first.kept || !again) return first;
  await again();
  const second = await attempt();
  return { removed: first.removed + second.removed, kept: second.kept };
}
