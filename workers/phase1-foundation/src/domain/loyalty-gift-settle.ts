// Owns what staff's answer to an order does to the gift it holds: Confirm uses it (before the order's own stamp), a refusal or a guest's
// cancel frees it, and a cancel after the confirm puts it back. Every confirm path ends here (routes/owner-pager.ts, owner-counter.ts, and
// loyalty-confirm.ts for one with a stamp). The order is always answered first: a gift that could not be written is said in the answer and
// tried again by the next Confirm, which uses the same event. A gift staff applied, on an order cancelled while it was being spent, goes back. The card's own rules are loyalty-gift-hold.ts.
import type { D1Database } from "@cloudflare/workers-types";
import type { StampActor } from "./loyalty";
import { freeGift, giftNote, returnGift, useGift } from "./loyalty-gift-hold";
import type { OrderBookApi } from "./order-book";
import type { OrderGift } from "./order-book-gift";
import type { MarkResult } from "./pager-order-guard";

/** For staff: used; lost, with what to charge instead (minor units); failed: not written yet, so Confirm again. `en`, `ar`: its name. */
export type GiftAnswer = { state: "used" | "lost" | "failed"; en: string; ar: string; totalMinor?: number; currency?: string };

const answerOf = (gift: OrderGift, state: GiftAnswer["state"]): GiftAnswer => ({ state, en: gift.n[0], ar: gift.n[1],
  ...(state === "lost" && gift.x.prices ? { totalMinor: gift.x.prices.total, currency: gift.x.prices.currency } : {}) });

/** After an order was confirmed (now or before): its gift is used, once. Undefined for an order without one, or one cancelled since. */
export async function settleConfirmed(db: D1Database, orders: OrderBookApi, secret: () => string, actor: StampActor, orderId: string, mark: MarkResult, now: Date): Promise<GiftAnswer | undefined> {
  if (!mark.ok || !mark.gift || ("already" in mark && (mark.already.guestCancelled || mark.already.staffCancelled))) return undefined;
  const { gift } = mark;
  if (gift.s) return gift.s === "back" ? undefined : answerOf(gift, gift.s);
  try {
    const used = await useGift(db, { ...actor, cashierName: actor.cashierName || "Staff" }, orderId, gift, now);
    if (!await orders.settleGift(orderId, used ? "used" : "lost", used ? await giftNote(db, secret(), actor.businessId, gift.c, !gift.k) : null)) {
      // staff cancelled the order meanwhile, perhaps before the card was written: it goes back here
      await settleCancelled(db, orders, secret, actor.businessId, orderId, gift, now);
      return undefined;
    }
    // the card may have a later gift by now: this order holds none of them
    if (!used) await freeGift(db, gift, orderId);
    return answerOf(gift, used ? "used" : "lost");
  } catch (error) {
    console.error("order_gift_failed", error instanceof Error ? error.name : "unknown");
    return answerOf(gift, "failed");
  }
}

/** Staff stamped the order without Confirm: its gift is used first, as Confirm would, so the order is confirmed here. */
export async function settleBeforeStamp(db: D1Database, orders: OrderBookApi, secret: () => string, actor: StampActor, orderId: string, now: Date): Promise<GiftAnswer | undefined> {
  const found = await orders.gift(orderId);
  return found && !found.gift.s ? settleConfirmed(db, orders, secret, actor, orderId, await orders.mark(orderId, "done", actor.cashierName), now) : undefined;
}

/** The order will not be made: cancelled by the guest, or refused by staff. A failure is only logged, as the hold ends by itself. */
export async function settleRefused(db: D1Database, orderId: string, gift: OrderGift | undefined): Promise<void> {
  try { await freeGift(db, gift, orderId); } catch (error) { console.error("order_gift_kept", error instanceof Error ? error.name : "unknown"); }
}

/** Staff cancelled a confirmed order, after its stamps were taken back. True when its gift went back to the guest. */
export async function settleCancelled(db: D1Database, orders: OrderBookApi, secret: () => string, businessId: string, orderId: string, gift: OrderGift | undefined, now: Date): Promise<boolean> {
  if (!gift || gift.s === "lost") return false;
  const returned = await returnGift(db, businessId, orderId, now);
  if (!returned) await freeGift(db, gift, orderId);
  if (gift.s !== "back") await orders.settleGift(orderId, "back", await giftNote(db, secret(), businessId, gift.c, !gift.k));
  return returned;
}
