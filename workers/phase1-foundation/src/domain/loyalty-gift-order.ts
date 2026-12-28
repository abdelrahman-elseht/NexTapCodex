// Owns a guest's gift on one order, for both ways an order comes (routes/pager.ts, and the waiter's scan in owner-counter.ts): prices the order
// with the gift the phone's code stands for, holds it for that order, and says why when it could not be used. The guest's cart shows
// the total with the gift, so an order whose gift is gone stops at the total check, as for any changed price. Excludes the
// money (gift-pricing.ts), the card's own rules (loyalty-gift-hold.ts) and what staff's answer does to it (loyalty-gift-settle.ts).
import type { D1Database } from "@cloudflare/workers-types";
import { giftOnMenu, type MenuGift } from "./loyalty-gift";
import { giftOfCode, holdGift, holdUntil, type BookOf, type CodeGift, type GiftProblem } from "./loyalty-gift-hold";
import type { OrderGift } from "./order-book-gift";
import type { PricedOrder, PricingSource } from "./order-pricing";

/** "cart": the gift is ready, but this order has nothing for it, or the offers already do more. */
export type GiftMissed = GiftProblem | "cart";
export type GiftForPricing = { on: MenuGift; name: string };
/** `gift`: what to hold and write with the order; `missed`: why the asked gift is not on it. */
export type GiftedOrder<T> = { priced: T; gift?: OrderGift; missed?: GiftMissed };
/** Where the asked code is checked. `enabled`: loyalty is on and in the business's plan. */
export type GiftPlace = { db: D1Database; books: BookOf; secret: () => string; businessId: string; enabled: boolean };

/** Prices an order with the gift of `code`. `price` prices it with a gift or without one; without a code it runs once, as before. */
export async function priceWithGift<T extends Omit<PricedOrder, "lines" | "detail">>(place: GiftPlace, code: string | undefined, orderId: string, source: PricingSource,
  language: "en" | "ar", price: (gift: GiftForPricing | null) => T | null, now: Date): Promise<GiftedOrder<T | null>> {
  if (!code) return { priced: price(null) };
  const without = (missed: GiftMissed) => ({ priced: price(null), missed });
  if (!place.enabled) return without("off");
  let secret: string;
  try { secret = place.secret(); } catch { return without("off"); }
  const found: CodeGift | { problem: GiftProblem } = await giftOfCode(place.db, place.books, secret, place.businessId, code, orderId, now);
  if ("problem" in found) return without(found.problem);
  const on = giftOnMenu(found.row.gift, source);
  if (!on) return without("words");
  const { row } = found, priced = price({ on, name: row[language] || row.en || row.ar });
  if (!priced?.gift) return { priced, missed: "cart" };
  const { without: plain, minor } = priced.gift;
  return { priced, gift: { c: found.cardId, g: row.id, u: found.used, m: minor, n: [row.en, row.ar], x: {
    ...(plain.offers.length ? { offers: plain.offers.map((offer) => offer.label), offerIds: plain.offers.map((offer) => offer.id), offerMinors: plain.offers.map((offer) => offer.minor) } : {}),
    prices: { subtotal: priced.subtotalMinor, service: plain.serviceMinor, tax: plain.taxMinor, delivery: priced.deliveryFeeMinor, total: plain.totalMinor, currency: priced.currency } } } };
}

/** Holds the order's gift before the order is written. False when another phone, order or cashier was first. `at`: the time the guest chose for the order. */
export const holdForOrder = (place: Pick<GiftPlace, "db" | "businessId">, gift: OrderGift, order: { id: string; pageId: string; where: string; name?: string | undefined; at?: number | null }, now: number): Promise<boolean> =>
  holdGift(place.db, place.businessId, gift, order.id, { p: order.pageId, t: order.where, ...(order.name ? { n: order.name.split(/\s+/)[0]!.slice(0, 40) } : {}), a: now }, holdUntil(now, order.at), now);
