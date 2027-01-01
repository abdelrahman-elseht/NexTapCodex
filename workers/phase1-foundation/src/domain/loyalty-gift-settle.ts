// Owns what staff's answer to an order does to the gift it holds: Confirm uses it (before the order's own stamp), a refusal or a guest's
// cancel frees it, and a cancel after the confirm puts it back. Every confirm path ends here (routes/owner-pager.ts, owner-counter.ts, and
// loyalty-confirm.ts for one with a stamp). The order is always answered first: a gift that could not be written is said in the answer and
// tried again by the next Confirm, which uses the same event. Friends' gifts on
// one order (order-book-gift.ts giftsOf) are each settled on their own card. A gift on an order cancelled while it was being spent goes back. The card's own rules are loyalty-gift-hold.ts.
import type { D1Database } from "@cloudflare/workers-types";
import type { StampActor } from "./loyalty";
import { freeGift, giftNote, returnGift, useGift } from "./loyalty-gift-hold";
import type { OrderBookApi } from "./order-book";
import { giftNames, giftsOf, pricesWithoutLost, type GiftPart, type OrderGift } from "./order-book-gift";
import type { MarkResult } from "./pager-order-guard";

/** For staff: used; lost, with what to charge instead (minor units), its service and tax, and the places of the lost gifts in the order's
 * offers; failed: not written yet, so Confirm again. `en`, `ar`: its name, or theirs. */
export type GiftAnswer = { state: "used" | "lost" | "failed"; en: string; ar: string; totalMinor?: number; currency?: string; service?: number; tax?: number; at?: number[] };

/** What staff are told of the order's gifts as they stand: of several, the ones not written yet first, else the lost ones. */
function answerOf(gift: OrderGift): GiftAnswer | undefined {
  const parts = giftsOf(gift), of = (end: GiftPart["s"]) => parts.filter(({ s }) => s === end);
  const open = of(undefined), lost = of("lost"), used = of("used"), told = [open, lost, used].find((some) => some.length);
  if (!told) return undefined;
  const [en, ar] = giftNames(told), now = told === lost ? pricesWithoutLost(gift) : undefined;
  return { state: told === open ? "failed" : told === lost ? "lost" : "used", en, ar, ...(now ? { totalMinor: now.total, currency: now.currency, service: now.service, tax: now.tax, at: lost.map((part) => parts.indexOf(part)) } : {}) };
}

/** After an order was confirmed (now or before): each of its gifts is used, once. Undefined for an order without one, or one cancelled since. */
export async function settleConfirmed(db: D1Database, orders: OrderBookApi, secret: () => string, actor: StampActor, orderId: string, mark: MarkResult, now: Date): Promise<GiftAnswer | undefined> {
  if (!mark.ok || !mark.gift || ("already" in mark && (mark.already.guestCancelled || mark.already.staffCancelled))) return undefined;
  const gift = structuredClone(mark.gift);
  for (const part of giftsOf(gift)) {
    if (part.s) continue;
    try {
      const used = await useGift(db, { ...actor, cashierName: actor.cashierName || "Staff" }, orderId, part, now);
      if (!await orders.settleGift(orderId, used ? "used" : "lost", used ? await noteOf(db, secret, actor.businessId, gift, part) : null, part.c)) {
        // staff cancelled the order meanwhile, perhaps before the card was written: it goes back here
        await settleCancelled(db, orders, secret, actor.businessId, orderId, gift, now);
        return undefined;
      }
      // the card may have a later gift by now: this order holds none of them
      if (!used) await freeGift(db, part, orderId);
      part.s = used ? "used" : "lost";
    } catch (error) {
      console.error("order_gift_failed", error instanceof Error ? error.name : "unknown");
    }
  }
  return answerOf(gift);
}
/** The card for the phone that sent the order: never a friend's, whose phone did not. */
const noteOf = async (db: D1Database, secret: () => string, businessId: string, gift: OrderGift, part: GiftPart) => part.f ? null : giftNote(db, secret(), businessId, part.c, !gift.k);

/** Staff stamped the order without Confirm: its gift is used first, as Confirm would, so the order is confirmed here. */
export async function settleBeforeStamp(db: D1Database, orders: OrderBookApi, secret: () => string, actor: StampActor, orderId: string, now: Date): Promise<GiftAnswer | undefined> {
  const found = await orders.gift(orderId);
  return giftsOf(found?.gift).some((part) => !part.s) ? settleConfirmed(db, orders, secret, actor, orderId, await orders.mark(orderId, "done", actor.cashierName), now) : undefined;
}

/** The order will not be made: cancelled by the guest, or refused by staff. A failure is only logged, as the hold ends by itself. */
export async function settleRefused(db: D1Database, orderId: string, gift: OrderGift | undefined): Promise<void> {
  try { for (const part of giftsOf(gift)) await freeGift(db, part, orderId); } catch (error) { console.error("order_gift_kept", error instanceof Error ? error.name : "unknown"); }
}

/** Staff cancelled a confirmed order, after its stamps were taken back. True when a gift went back to its guest. */
export async function settleCancelled(db: D1Database, orders: OrderBookApi, secret: () => string, businessId: string, orderId: string, gift: OrderGift | undefined, now: Date): Promise<boolean> {
  let any = false;
  for (const part of giftsOf(gift)) {
    if (part.s === "lost") continue;
    const returned = await returnGift(db, businessId, orderId, now, part);
    if (!returned) await freeGift(db, part, orderId);
    if (part.s !== "back") await orders.settleGift(orderId, "back", await noteOf(db, secret, businessId, gift!, part), part.c);
    any ||= returned;
  }
  return any;
}
