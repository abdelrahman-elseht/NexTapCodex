// Owns the signed-in cashier putting a customer's ready gift on an order already sent (routes/owner-counter-gift.ts): which orders may take
// one, the card (the one of the order's own number, never one the request names), and the order's new money, from the lines and prices it
// was accepted with. The page's offers and charges must still give those same amounts, so the difference is only the gift. A cashier
// alone cannot put it on (GiftApproval).
// Excludes the price rules (order-pricing.ts priceLines), the card's hold and use (loyalty-gift-hold.ts, -settle.ts) and the row's
// writes (order-book-gift.ts).
import type { D1Database } from "@cloudflare/workers-types";
import type { StampActor } from "./loyalty";
import { giftOfRow, giftOnMenu, type GiftDbRow, type GiftRow } from "./loyalty-gift";
import { nextGift } from "./loyalty-gift-list";
import { freeGift, heldBy, HOLD_SELECT, settleLapsed, type BookOf, type HoldColumns } from "./loyalty-gift-hold";
import { holdForOrder } from "./loyalty-gift-order";
import { settleConfirmed } from "./loyalty-gift-settle";
import { ORDER_STAMP_HOURS } from "./loyalty-guest";
import { cardTarget } from "./loyalty-target";
import { usedMark, winCodeCard, type StampNote } from "./loyalty-win";
import type { OrderBookApi } from "./order-book";
import { itemsOff, standingRecord, type CounterOrder, type GiftRowValues, type OrderGift } from "./order-book-gift";
import { PRICING_PATHS, priceLines, pricingSource, stampTotalMinor, type PricingSource } from "./order-pricing";
import { readRecord, recordText, type OrderRecord, type OrderSale, type RecordPrices } from "./order-records";

/** Why a gift cannot go on this order. by_hand: it is words only, given with Give; no_effect: it takes nothing off this order, or the
 * offers already do more; earned_here: this order's own stamp won it; stamp_pending: that stamp is not finished; unpriced: the order has
 * a line without a price; rules_changed: the page's offers or charges no longer give the amounts it was accepted with. */
export type GiftRefusal = "off" | "order_not_found" | "order_cancelled" | "order_ignored" | "order_closed" | "too_old" | "group_order" | "has_gift"
  | "no_number" | "no_card" | "no_gift" | "held" | "earned_here" | "stamp_pending" | "by_hand" | "unpriced" | "rules_changed" | "no_effect";
type Name = { en: string; ar: string };
/** totalMinor: the order's total now; withGiftMinor, offMinor: with the gift and what that takes off. `stamped`: the order already gave
 * its stamp, which stays. */
export type GiftPreview = { usable: boolean; reason?: GiftRefusal; gift?: Name; totalMinor?: number; withGiftMinor?: number; offMinor?: number; currency?: string; stamped?: true };
export type GiftApplied = { ok: true; state: "held" | "used"; already?: true; gift: Name; totalMinor: number; beforeMinor: number; offMinor: number; currency: string;
  /** As in order-book-ask.ts StaffGift. */ itemsOffMinor?: number };
export type GiftApply = GiftApplied | { ok: false; error: GiftRefusal | "prices_changed" | "gift_failed" | "customer_needed" | "card_code_invalid"; preview?: GiftPreview };
/** Who lets the gift be used (owner, Dec 30), so a cashier cannot use it for themselves: `manager`, a signed-in one; `code`, the
 * one-time code of the card from the customer's phone, scanned now; `pinCard`, the card whose PIN the customer just typed on their
 * own phone (loyalty-gift-ask.ts). */
export type GiftApproval = { manager?: boolean; code?: string | undefined; pinCard?: string };

/** `actor`: the signed-in cashier and their page. `orders`: that page's book; `books`: any page's, for a hold whose time ran out. */
export type CounterPlace = { db: D1Database; orders: OrderBookApi; books: BookOf; secret: () => string; actor: StampActor; now: Date };
type Plan = { order: CounterOrder; gift: OrderGift; next: GiftRowValues };

const since = (now: Date) => now.getTime() - ORDER_STAMP_HOURS * 3_600_000;
const refuse = (reason: GiftRefusal, more: Omit<GiftPreview, "usable" | "reason"> = {}) => ({ preview: { usable: false, reason, ...more } as GiftPreview, plan: undefined });

type CardRow = HoldColumns & GiftDbRow & { enabled: number; stamps_needed: number; reward_en: string; reward_ar: string;
  cardId: string | null; stamps: number; stamps_target: number | null; rewards_redeemed: number; ready_gifts: string | null };

/** The card of the order's number with its oldest ready gift, and whether loyalty is on. */
const cardOf = (db: D1Database, businessId: string, key: string) => db.prepare(`SELECT p.enabled,p.stamps_needed,p.reward_en,p.reward_ar,c.id AS cardId,c.stamps,c.stamps_target,
    c.rewards_redeemed,c.ready_gifts,${HOLD_SELECT.split(",").map((column) => `c.${column}`).join(",")},g.id,g.name_en,g.name_ar,g.gift_json
  FROM loyalty_programs p LEFT JOIN loyalty_cards c ON c.business_id=p.business_id AND c.phone_key=?
  LEFT JOIN loyalty_gifts g ON g.id=substr(c.ready_gifts,1,8) WHERE p.business_id=?`).bind(key, businessId).first<CardRow>();

/** A card the order's own stamp completed gives this order only a gift that was ready before that stamp, and not given since. */
async function ownStamp(db: D1Database, order: CounterOrder, cardId: string): Promise<"earned_here" | "stamp_pending" | null> {
  if (!order.stampedAt) return null;
  if (!order.stampNote) return "stamp_pending";
  const note = JSON.parse(order.stampNote) as StampNote;
  if (!note.w) return null;
  const given = await db.prepare("SELECT COUNT(*) AS n FROM loyalty_events WHERE card_id=? AND kind='redeem' AND undone_at IS NULL AND created_at>=?")
    .bind(cardId, order.stampedAt).first<number>("n");
  return (note.b ?? note.r - 1) > Number(given) ? null : "earned_here";
}

type Priced = { gift: OrderGift; next: GiftRowValues; total: number } | "rules_changed" | "no_effect";

/** The order's record with the gift on it, priced from its own lines on the offers and charges of the time it was accepted. */
async function priceRecord(place: CounterPlace, orderId: string, order: CounterOrder, record: OrderRecord & { sale: OrderSale & { prices: RecordPrices } },
  row: GiftRow, cardId: string, used: number): Promise<Priced> {
  const { db, actor } = place, { sale } = record, prices = sale.prices;
  const page = await db.prepare(`SELECT p.timezone,p.language,(SELECT json_extract(pp.snapshot_json,${PRICING_PATHS.map((path) => `'${path}'`).join(",")})
      FROM page_publications pp WHERE pp.id=p.published_publication_id) AS pricing FROM business_pages p WHERE p.id=? AND p.business_id=?`)
    .bind(actor.pageId, actor.businessId).first<{ timezone: string | null; language: string | null; pricing: string | null }>();
  const source: PricingSource | null = pricingSource(page?.pricing);
  if (!source) return "rules_changed";
  const language = page!.language === "ar" ? "ar" as const : "en" as const;
  const when = { mode: sale.mode ?? "dine_in" as const, now: new Date(order.createdAt), timeZone: page!.timezone ?? "Africa/Cairo", language };
  // a meal offer's line (`m`) has no item id, so no offer and no gift takes a unit of it, as when the order was priced
  const lines = sale.items.map((line, at) => ({ productId: line.k ?? `record-line-${at}`, priceMinor: line.p! / line.q, qty: line.q }));
  const plain = priceLines(lines, source, when);
  const offersNow = plain.offers.map((offer) => `${offer.id}:${offer.minor}`).join();
  const offersThen = (sale.offerMinors ?? []).map((minor, at) => `${sale.offerIds?.[at]}:${minor}`).join();
  if (offersNow !== offersThen || plain.currency !== prices.currency || plain.subtotalMinor !== prices.subtotal || plain.serviceMinor !== prices.service
    || plain.taxMinor !== prices.tax || plain.deliveryFeeMinor !== prices.delivery || plain.totalMinor !== prices.total) return "rules_changed";
  // an item of the gift that has left the menu since is still on this order
  const stubs = row.gift.kind === "text" ? [] : row.gift.items.filter((item) => !source.products.some((product) => product.id === item.id) && lines.some((line) => line.productId === item.id))
    .map((item) => ({ id: item.id, title: { en: item.en, ar: item.ar }, ...(item.code ? { productCode: item.code } : {}) }));
  const on = giftOnMenu(row.gift, { products: [...source.products, ...stubs], categories: source.categories });
  const priced = on ? priceLines(lines, source, { ...when, gift: { on, name: row[language] || row.en || row.ar } }) : null;
  if (!priced?.gift) return "no_effect";
  const stamped = order.stampedAt !== null, earning = stampTotalMinor(priced);
  // as for an order sent with a gift (routes/pager.ts): one the gift makes free earns no stamp
  const free = !stamped && earning <= 0;
  const { stamp, stampByPhone, ...rest } = sale;
  // an offer the order already had keeps the words it was accepted with
  const label = (offer: { id: string; label: string }) => sale.offers?.[sale.offerIds?.indexOf(offer.id) ?? -1] ?? offer.label;
  const next: OrderSale = { ...rest, ...(free ? {} : { ...(stamp ? { stamp } : {}), ...(stampByPhone ? { stampByPhone } : {}) }),
    offers: priced.offers.map(label), offerIds: priced.offers.map((offer) => offer.id), offerMinors: priced.offers.map((offer) => offer.minor),
    prices: { subtotal: priced.subtotalMinor, service: priced.serviceMinor, tax: priced.taxMinor, delivery: priced.deliveryFeeMinor, total: priced.totalMinor, currency: priced.currency } };
  return { total: priced.totalMinor,
    gift: { c: cardId, g: row.id, u: used, m: priced.gift.minor, n: [row.en, row.ar], k: { i: actor.cashierId!, n: actor.cashierName, t: priced.totalMinor },
      x: { ...(sale.offers ? { offers: sale.offers, ...(sale.offerIds ? { offerIds: sale.offerIds } : {}), ...(sale.offerMinors ? { offerMinors: sale.offerMinors } : {}) } : {}), prices } },
    next: { record: recordText(orderId, { sale: next, ...(record.who ? { who: record.who } : {}) }), stampTotalMinor: stamped ? order.stampTotalMinor : earning,
      claimKey: free ? null : order.claimKey } };
}

/** Every rule, with no write of its own but settling a hold whose time ran out, as any read of a code does. */
async function look(place: CounterPlace, orderId: string): Promise<{ preview: GiftPreview; plan?: Plan | undefined }> {
  const { db, actor, now } = place;
  const order = await place.orders.counterOrder(orderId);
  if (!order) return refuse("order_not_found");
  // a refusal names what the order costs now: a gift gone from it takes nothing off
  const record = readRecord(orderId, standingRecord(order.record, order.gift, order.off || order.state === "ignored")), prices = record?.sale.prices;
  const money = prices ? { totalMinor: prices.total, currency: prices.currency } : {};
  if (order.off) return refuse("order_cancelled", money);
  if (order.state === "ignored") return refuse("order_ignored", money);
  if (order.got) return refuse("order_closed", money);
  if (order.createdAt < since(now) && !(order.dueAt !== null && order.dueAt >= since(now))) return refuse("too_old", money);
  if (order.gift) return refuse("has_gift", { ...money, gift: { en: order.gift.n[0], ar: order.gift.n[1] } });
  if (order.group || record?.sale.groupStamps) return refuse("group_order", money);
  if (!order.claimKey) return refuse("no_number", money);
  let card = await cardOf(db, actor.businessId, order.claimKey);
  if (card?.cardId && await settleLapsed(db, place.books, actor.businessId, card.cardId, card, now)) card = await cardOf(db, actor.businessId, order.claimKey);
  if (!card || card.enabled !== 1) return refuse("off", money);
  if (!card.cardId) return refuse("no_card", money);
  if (card.stamps < cardTarget(card, card.stamps_needed)) return refuse("no_gift", money);
  const row = giftOfRow(card);
  // a card with no list (or no row for it) has the program's words as its gift
  const gift = row ? { en: row.en, ar: row.ar } : { en: card.reward_en, ar: card.reward_ar };
  const about = { ...money, gift };
  const holder = heldBy(card, now.getTime());
  if (holder && holder.orderId !== orderId) return refuse("held", about);
  const own = await ownStamp(db, order, card.cardId);
  if (own) return refuse(own, about);
  if (!row || row.id !== nextGift(card.ready_gifts) || row.gift.kind === "text") return refuse("by_hand", about);
  const { sale } = record ?? {};
  if (!sale || !prices || !sale.items.length || sale.items.some((line) => line.x || line.p === undefined || !(line.q > 0))) return refuse("unpriced", about);
  const priced = await priceRecord(place, orderId, order, { ...record!, sale: { ...sale, prices } }, row, card.cardId, usedMark(card.rewards_redeemed));
  if (typeof priced === "string") return refuse(priced, about);
  return { preview: { usable: true, ...about, withGiftMinor: priced.total, offMinor: prices.total - priced.total, ...(order.stampedAt ? { stamped: true as const } : {}) },
    plan: { order, gift: priced.gift, next: priced.next } };
}

export const previewCounterGift = async (place: CounterPlace, orderId: string): Promise<GiftPreview> => (await look(place, orderId)).preview;

/** A gift staff put on the order that still stands there. */
const standing = (gift: OrderGift | undefined): boolean => Boolean(gift?.k) && gift!.s !== "lost" && gift!.s !== "back";
const changed = async (place: CounterPlace, orderId: string): Promise<GiftApply> => {
  const { preview } = await look(place, orderId);
  return { ok: false, error: preview.reason ?? "prices_changed", preview };
};

const hold = async (place: CounterPlace, orderId: string, gift: OrderGift, order: CounterOrder): Promise<boolean> => {
  const record = readRecord(orderId, order.record);
  const gone = await holdForOrder({ db: place.db, businessId: place.actor.businessId }, gift, { id: orderId, pageId: place.actor.pageId, where: record?.sale.mode ?? record?.sale.table ?? "",
    name: record?.who?.name, at: order.dueAt }, place.now.getTime());
  return !gone.length;
};

/** For the gift now on the order's row: an order already confirmed spends it. `already`: put by an earlier call, which may have stopped
 * anywhere after that write, so it is held again first. Safe to repeat. */
async function finish(place: CounterPlace, orderId: string, already: boolean): Promise<GiftApply> {
  const { db, orders, actor, now } = place;
  const order = await orders.counterOrder(orderId), gift = order?.gift;
  if (!order || !gift?.k) return changed(place, orderId);
  const { total, currency } = gift.x.prices!, taken = itemsOff(gift, readRecord(orderId, order.record)?.sale);
  const done = (state: "held" | "used"): GiftApply => ({ ok: true, state, ...(already ? { already: true as const } : {}), gift: { en: gift.n[0], ar: gift.n[1] },
    totalMinor: gift.k!.t, beforeMinor: total, offMinor: total - gift.k!.t, currency, ...(taken ? { itemsOffMinor: taken } : {}) });
  if (gift.s === "used") return done("used");
  if (gift.s || order.off || order.state === "ignored") {
    await freeGift(db, gift, orderId);
    return changed(place, orderId);
  }
  if (order.state !== "done") {
    if (!already) return done("held");
    // not free: another order or the counter took it since. Staff's Confirm then says so, as for a guest's gift
    if (!await hold(place, orderId, gift, order)) return changed(place, orderId);
    // cancelled or ignored while it was being held: it is free again
    const after = await orders.counterOrder(orderId);
    if (after && !after.off && after.state !== "ignored") return done("held");
    await freeGift(db, gift, orderId);
    return changed(place, orderId);
  }
  if (already) await hold(place, orderId, gift, order);
  const answer = await settleConfirmed(db, orders, place.secret, actor, orderId, { ok: true, gift }, now);
  if (answer?.state === "used") return done("used");
  // no answer: the order was cancelled meanwhile
  return !answer || answer.state === "lost" ? changed(place, orderId) : { ok: false, error: "gift_failed" };
}

async function unapproved(place: CounterPlace, { manager, code, pinCard }: GiftApproval, order: CounterOrder, gift: OrderGift): Promise<"customer_needed" | "card_code_invalid" | null> {
  if (manager || pinCard === gift.c) return null;
  if (code === undefined) return "customer_needed";
  const scanned = await winCodeCard(place.db, place.secret(), place.actor.businessId, code);
  return scanned && scanned.key === order.claimKey && scanned.used === gift.u ? null : "card_code_invalid";
}

/** Puts the card's gift on the order when its total with it is still `expectTotalMinor`: an order still to be confirmed holds it (the
 * Confirm spends it), a confirmed one spends it now. A second call for the same order answers `already` and uses nothing more. */
export async function applyCounterGift(place: CounterPlace, orderId: string, expectTotalMinor: number, approval: GiftApproval): Promise<GiftApply> {
  const found = await place.orders.counterOrder(orderId);
  // the same tap again, or another phone's a moment earlier: what is there is finished, never put twice
  if (found && !found.off && standing(found.gift)) return finish(place, orderId, true);
  // a second try when the row changed under the first (a Confirm landed), so that is not told as a changed price
  for (let again = false; ; again = true) {
    const { preview, plan } = await look(place, orderId);
    if (!plan) return { ok: false, error: preview.reason!, preview };
    if (preview.withGiftMinor !== expectTotalMinor) return { ok: false, error: "prices_changed", preview };
    // Nothing above holds, spends or puts this order's gift.
    const refused = await unapproved(place, approval, plan.order, plan.gift);
    if (refused) return { ok: false, error: refused, preview };
    // The hold comes first, as when a guest sends an order: one card, one order.
    if (!await hold(place, orderId, plan.gift, plan.order)) return changed(place, orderId);
    if (await place.orders.putGift(orderId, plan.gift, plan.next, plan.order, since(place.now))) return finish(place, orderId, false);
    const now = await place.orders.counterOrder(orderId);
    if (now && !now.off && standing(now.gift)) return finish(place, orderId, true);
    await freeGift(place.db, plan.gift, orderId);
    if (again) return changed(place, orderId);
  }
}
