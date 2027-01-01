// Owns the guests' gifts on one order, for both ways an order comes (routes/pager.ts, and the waiter's scan in owner-counter.ts): what the request
// says of them, pricing the order with the gifts the phones' codes stand for, holding them for that order, and why one could not be used.
// The guest's cart shows the total with the gifts, so an order whose gift is gone stops at the total check, as for any changed price. Excludes the
// money (gift-pricing.ts), the card's own rules (loyalty-gift-hold.ts) and what staff's answer does to it (loyalty-gift-settle.ts).
import type { D1Database } from "@cloudflare/workers-types";
import { z } from "zod";
import { giftOnMenu } from "./loyalty-gift";
import { giftOfCode, holdGifts, holdUntil, type BookOf, type CodeGift, type GiftProblem } from "./loyalty-gift-hold";
import { MAX_GROUP_MEMBERS } from "./loyalty-guest";
import { WIN_CODE, winCodeParts } from "./loyalty-win";
import { giftsOf, type GiftPart, type OrderGift } from "./order-book-gift";
import type { GiftForPricing, PricedOrder, PricingSource } from "./order-pricing";

const code = z.string().regex(WIN_CODE), own = z.array(z.number().int().min(0).max(99));
/** An order's gifts as both routes take them. gift: the one-time code on the sender's own phone; own: in a shared cart, how many units of each
 * line are the sender's, the only ones it works on (without it, all); friendGifts: the same of each friend (gift-pricing.ts ownFits checks the units). */
export const giftFields = { gift: code.optional(), own: own.optional(), friendGifts: z.array(z.object({ code, own }).strict()).max(MAX_GROUP_MEMBERS).optional() };
export type AskedGifts = z.infer<z.ZodObject<typeof giftFields>>;

/** "cart": the gift is ready, but this order has nothing for it, or the offers already do more. */
export type GiftMissed = GiftProblem | "cart";
/** Why asked gifts are not on the order: the sender's, and friends' by their place in friendGifts. */
export type MissedGifts = { missed?: GiftMissed; friendGifts?: Array<{ at: number; why: GiftMissed }> };
/** `gift`: what to hold and write with the order; `without`: the order again when some of them could not be held. */
export type GiftedOrder<T> = MissedGifts & { priced: T; gift?: OrderGift; without?: (gone: readonly GiftPart[]) => GiftedOrder<T> };
/** Where the asked codes are checked. `enabled`: loyalty is on and in the business's plan. */
export type GiftPlace = { db: D1Database; books: BookOf; secret: () => string; businessId: string; enabled: boolean };

/** `at`: the friend's place in friendGifts, or -1 for the sender. */
type Asked = { code: string; own?: number[] | undefined; at: number };
/** Each card once: one code twice, or two codes of a card, is one gift on the units of both. */
function askedGifts({ gift, own, friendGifts }: AskedGifts): Asked[] {
  const cards = new Map<string, Asked>();
  for (const one of [...(gift ? [{ code: gift, own, at: -1 }] : []), ...(friendGifts ?? []).map((friend, at) => ({ ...friend, at }))]) {
    const card = winCodeParts(one.code)?.cardId ?? one.code, before = cards.get(card);
    cards.set(card, before ? { ...before, own: before.own?.map((units, line) => units + one.own![line]!) } : one);
  }
  return [...cards.values()];
}

/** Prices an order with the gifts it asks for. `price` prices it with them; without a code it runs once, as before. One read a card. */
export async function priceWithGifts<T extends Omit<PricedOrder, "lines" | "detail">>(place: GiftPlace, order: AskedGifts, orderId: string, source: PricingSource | null,
  language: "en" | "ar", price: (gifts: GiftForPricing[]) => T | null, now: Date): Promise<GiftedOrder<T | null>> {
  const asked = askedGifts(order);
  if (!asked.length) return { priced: price([]) };
  let secret: string | null = null;
  try { secret = place.enabled ? place.secret() : null; } catch { /* no secret: gifts are off */ }
  const found = await Promise.all(asked.map(async (one): Promise<Ready | Lacking> => {
    if (!source) return { ...one, why: "cart" };
    const card: CodeGift | { problem: GiftProblem } = secret === null ? { problem: "off" } : await giftOfCode(place.db, place.books, secret, place.businessId, one.code, orderId, now);
    if ("problem" in card) return { ...one, why: card.problem };
    const on = giftOnMenu(card.row.gift, source);
    return on ? { ...one, card, pricing: { on, name: card.row[language] || card.row.en || card.row.ar, own: one.own } } : { ...one, why: "words" };
  }));
  return withReady(found, price);
}

type Lacking = Asked & { why: GiftMissed };
type Ready = Asked & { card: CodeGift; pricing: GiftForPricing };
function withReady<T extends Omit<PricedOrder, "lines" | "detail">>(found: Array<Ready | Lacking>, price: (gifts: GiftForPricing[]) => T | null): GiftedOrder<T | null> {
  const ready = found.filter((one) => "card" in one), priced = price(ready.map(({ pricing }) => pricing)), { minors = [], charges = {}, without: plain } = priced?.gift ?? {};
  const why = new Map(found.map((one) => [one.at, "why" in one ? one.why : minors[ready.indexOf(one)] ? null : "cart" as const]));
  const sender = why.get(-1), friendGifts = [...why].flatMap(([at, reason]) => at >= 0 && reason ? [{ at, why: reason }] : []);
  const missed: MissedGifts = { ...(sender ? { missed: sender } : {}), ...(friendGifts.length ? { friendGifts } : {}) };
  const parts = ready.flatMap(({ at, card, pricing }, index): GiftPart[] => minors[index] ? [{ c: card.cardId, g: card.row.id, u: card.used, m: minors[index], n: [card.row.en, card.row.ar],
    ...(at >= 0 ? { f: 1 } : {}), ...("deal" in pricing.on && pricing.on.deal.kind === "free_delivery" ? { d: 1 } : {}) }] : []);
  const [first, ...more] = parts;
  if (!priced || !plain || !first) return { priced, ...missed };
  return { priced, ...missed, without: (gone) => withReady(found.map((one): Ready | Lacking => "card" in one && gone.some(({ c }) => c === one.card.cardId) ? { code: one.code, own: one.own, at: one.at, why: "held" } : one), price),
    gift: { ...first, x: {
      ...(plain.offers.length ? { offers: plain.offers.map((offer) => offer.label), offerIds: plain.offers.map((offer) => offer.id), offerMinors: plain.offers.map((offer) => offer.minor) } : {}),
      prices: { subtotal: priced.subtotalMinor, service: plain.serviceMinor, tax: plain.taxMinor, delivery: priced.deliveryFeeMinor, total: plain.totalMinor, currency: priced.currency } },
    ...(more.length ? { more, b: { net: priced.subtotalMinor - plain.discountMinor, charges } } : {}) } };
}

/** Holds the order's gifts before the order is written, in one call. The answer is those another phone, order or cashier has: with any, the order does not go,
 * and the caller frees the rest. `at`: the time the guest chose for the order. */
export const holdForOrder = (place: Pick<GiftPlace, "db" | "businessId">, gift: OrderGift, order: { id: string; pageId: string; where: string; name?: string | undefined; at?: number | null }, now: number): Promise<GiftPart[]> =>
  holdGifts(place.db, place.businessId, giftsOf(gift), order.id, { p: order.pageId, t: order.where, ...(order.name ? { n: order.name.split(/\s+/)[0]!.slice(0, 40) } : {}), a: now }, holdUntil(now, order.at), now);
