// Owns the one use of a loyalty gift on an order. The order that carries it holds it on the card (one row; the card is per
// business, so one statement covers phones, tabs and branches); staff's Confirm uses it, and a cancel, a refusal or no answer frees it. A gift
// used by an order that staff cancel later goes back. Two ways put a gift on an order: the guest's own cart, proved by the one-time code
// on their phone (loyalty-win.ts), never by a phone number; and the signed-in cashier, for the card of the order's own number
// (loyalty-gift-counter.ts). Every rule stands inside the write's WHERE, so two taps at once still give one use. Excludes what the gift takes
// off (gift-pricing.ts), the order's own row (order-book-gift.ts) and the counter's Give (loyalty-redeem.ts).
import type { D1Database } from "@cloudflare/workers-types";
import { localDay, pageTimezone, type StampActor } from "./loyalty";
import { claimFromEvent, keepNewest, addToDaily } from "./loyalty-history";
import { giftOfRow, type GiftDbRow, type GiftRow } from "./loyalty-gift";
import { givenGift, returnedGift } from "./loyalty-gift-list";
import { cardTarget, cardTargetSql } from "./loyalty-target";
import { cardCode, usedMark, winCodeParts, winCodeSigned, type StampNote } from "./loyalty-win";
import type { OrderBookApi } from "./order-book";
import { giftsOf, type GiftPart, type OrderGift } from "./order-book-gift";

/** An order nobody answers keeps the gift this long, as long as it stays on the guest's phone; a chosen later time adds to it. */
export const HOLD_MS = 3_600_000;
const LATEST_MS = 8 * 86_400_000;
export const holdUntil = (now: number, at?: number | null): number => Math.min(Math.max(now, at && Number.isFinite(at) ? at : now), now + LATEST_MS) + HOLD_MS;

/** Where the order that holds a gift is, for staff: its page, its table or "delivery" or "pickup", the guest's first name, when it came. */
export type HoldRef = { p: string; t: string; n?: string; a: number };
export type HeldBy = { orderId: string; ref: HoldRef };
export type HoldColumns = { gift_hold_order: string | null; gift_hold_until: number | null; gift_hold_ref: string | null };
export const HOLD_SELECT = "gift_hold_order,gift_hold_until,gift_hold_ref";
const holdOf = (row: HoldColumns): HeldBy | null => {
  if (!row.gift_hold_order) return null;
  try { return { orderId: row.gift_hold_order, ref: JSON.parse(row.gift_hold_ref ?? "") as HoldRef }; } catch { return { orderId: row.gift_hold_order, ref: { p: "", t: "", a: 0 } }; }
};
/** The waiting order that holds the card's gift now, or null. */
export const heldBy = (row: HoldColumns, now: number): HeldBy | null => row.gift_hold_order && Number(row.gift_hold_until) > now ? holdOf(row) : null;
/** SQL: no order holds the gift. Takes the SQL of the time and, for that order's own writes, its id. */
export const freeSql = (now: string, orderId?: string): string => `(gift_hold_order IS NULL OR gift_hold_until<=${now}${orderId ? ` OR gift_hold_order=${orderId}` : ""})`;

const NEEDED = "(SELECT stamps_needed FROM loyalty_programs WHERE business_id=loyalty_cards.business_id)";
const OWN = cardTargetSql(NEEDED);
/** The event key of an order's gift: one use whatever is repeated. A friend's gift on the same order has its card in it,
 * cut to the 64 characters a key may have. */
export const orderGiftKey = (orderId: string, gift?: Pick<GiftPart, "c" | "f">) => `gift-${orderId}${gift?.f ? `-${gift.c.replaceAll("-", "").slice(0, 22)}` : ""}`;

/** invalid: no such code here, or its stamp was undone; used: given or used already; held: another waiting order has it; off: loyalty is off;
 * words: a gift with no effect on an order, or one that this menu does not have. */
export type GiftProblem = "invalid" | "used" | "held" | "off" | "words";
export type CodeGift = { cardId: string; used: number; row: GiftRow };
type CodeRow = HoldColumns & { stamps: number; stamps_target: number | null; rewards_redeemed: number; enabled: number | null; stamps_needed: number | null; undone: string | null; id: string | null } & Omit<GiftDbRow, "id">;

/** The gift a phone's one-time code stands for, or why it cannot be used now. One read. A hold whose time ran out is settled first (`books`). */
export async function giftOfCode(db: D1Database, books: BookOf, secret: string, businessId: string, code: string, orderId: string, now: Date): Promise<CodeGift | { problem: GiftProblem }> {
  const parts = winCodeParts(code);
  if (!parts || !await winCodeSigned(secret, businessId, code)) return { problem: "invalid" };
  const read = () => db.prepare(`SELECT c.stamps,c.stamps_target,c.rewards_redeemed,${HOLD_SELECT.split(",").map((column) => `c.${column}`).join(",")},p.enabled,p.stamps_needed,
      g.id,g.name_en,g.name_ar,g.gift_json,(SELECT undone_at FROM loyalty_events WHERE id>=? AND id<?) AS undone
    FROM loyalty_cards c LEFT JOIN loyalty_programs p ON p.business_id=c.business_id LEFT JOIN loyalty_gifts g ON g.id=substr(c.ready_gifts,1,8) WHERE c.id=? AND c.business_id=?`)
    .bind(parts.eventFrom, parts.eventTo, parts.cardId, businessId).first<CodeRow>();
  let card = await read();
  if (card && await settleLapsed(db, books, businessId, parts.cardId, card, now)) card = await read();
  if (!card || card.undone) return { problem: "invalid" };
  if (parts.used !== usedMark(card.rewards_redeemed) || card.stamps < cardTarget(card, card.stamps_needed ?? 0)) return { problem: "used" };
  const holder = heldBy(card, now.getTime());
  if (holder && holder.orderId !== orderId) return { problem: "held" };
  if (card.enabled !== 1) return { problem: "off" };
  const row = giftOfRow(card);
  return row && row.gift.kind !== "text" ? { cardId: parts.cardId, used: parts.used, row } : { problem: "words" };
}

/** Holds every gift of this order, each on its own card, in one call. The answer is those no longer free: used, given, held by another
 * order or changed; the caller then frees the rest (freeGift). */
export async function holdGifts(db: D1Database, businessId: string, gifts: readonly GiftPart[], orderId: string, ref: HoldRef, until: number, now: number): Promise<GiftPart[]> {
  const results = await db.batch(gifts.map((gift) => db.prepare(`UPDATE loyalty_cards SET gift_hold_order=?1,gift_hold_until=?2,gift_hold_ref=?3 WHERE id=?4 AND business_id=?5
    AND (rewards_redeemed&65535)=?6 AND stamps>=${OWN} AND substr(ready_gifts,1,8)=?7 AND ${freeSql("?8", "?1")}`)
    .bind(orderId, until, JSON.stringify(ref), gift.c, businessId, gift.u, gift.g, now)));
  return gifts.filter((_, at) => !results[at]?.meta.changes);
}

/** The order is not going ahead (cancelled, refused, or it rang no one): the gift is free again. */
export async function freeGift(db: D1Database, gift: GiftPart, orderId: string): Promise<void> {
  if (gift.s) return;
  await db.prepare("UPDATE loyalty_cards SET gift_hold_order=NULL,gift_hold_until=NULL,gift_hold_ref=NULL WHERE id=? AND gift_hold_order=?").bind(gift.c, orderId).run();
}

/** Takes the gift off the card for a confirmed order, as the counter's Give does. True when this order used it, now or before. The event
 * stands a millisecond before the order's own stamp, so that stamp can still be undone. */
export async function useGift(db: D1Database, actor: StampActor, orderId: string, gift: Pick<OrderGift, "c" | "u" | "g" | "f" | "k">, now: Date): Promise<boolean> {
  // a gift a cashier applied is theirs, whoever's Confirm spends it
  const by = gift.k ? { cashierId: gift.k.i, cashierName: gift.k.n } : actor;
  const at = new Date(now.getTime() - 1).toISOString(), key = orderGiftKey(orderId, gift), eventId = crypto.randomUUID();
  const day = localDay(now, await pageTimezone(db, actor.pageId));
  const results = await db.batch([
    db.prepare(`UPDATE loyalty_cards SET stamps=stamps-${OWN},round_marks=${keepNewest("round_marks", `stamps-${OWN}`)},${givenGift(NEEDED)},rewards_redeemed=rewards_redeemed+1,updated_at=?1,
        gift_hold_order=NULL,gift_hold_until=NULL,gift_hold_ref=NULL
      WHERE id=?2 AND business_id=?3 AND (rewards_redeemed&65535)=?4 AND stamps>=${OWN} AND substr(ready_gifts,1,8)=?5 AND ${freeSql("?6", "?7")}
        AND NOT EXISTS (SELECT 1 FROM loyalty_events WHERE business_id=?3 AND idempotency_key=?8)`)
      .bind(at, gift.c, actor.businessId, gift.u, gift.g, now.getTime(), orderId, key),
    db.prepare(`INSERT INTO loyalty_events (id,business_id,page_id,card_id,kind,cashier_id,cashier_name,idempotency_key,local_day,created_at)
      SELECT ?1,?2,?3,id,'redeem',?4,?5,?6,?7,?8 FROM loyalty_cards WHERE id=?9 AND updated_at=?8 AND (rewards_redeemed&65535)=?10
        AND NOT EXISTS (SELECT 1 FROM loyalty_events WHERE business_id=?2 AND idempotency_key=?6)`)
      .bind(eventId, actor.businessId, actor.pageId, by.cashierId, by.cashierName, key, day, at, gift.c, usedMark(gift.u + 1)),
    addToDaily(db, [eventId], "rewards"),
    claimFromEvent(db, eventId, { orderId, giftId: gift.g }),
    db.prepare("SELECT 1 AS ok FROM loyalty_events WHERE business_id=? AND idempotency_key=?").bind(actor.businessId, key),
  ]);
  return Boolean(results[4]?.results?.length);
}

/** Puts a used gift back on its card after staff cancelled the order: the card, the day's totals and the claim as before it. False when this order used none. `gift`: which of several. */
export async function returnGift(db: D1Database, businessId: string, orderId: string, now: Date, gift?: Pick<GiftPart, "c" | "f">): Promise<boolean> {
  const event = await db.prepare("SELECT id,card_id AS card FROM loyalty_events WHERE business_id=? AND idempotency_key=? AND undone_at IS NULL").bind(businessId, orderGiftKey(orderId, gift)).first<{ id: string; card: string }>();
  if (!event) return false;
  // the event is marked last: of two returns at once, even in the same millisecond, the second finds it marked and changes nothing
  const at = now.toISOString(), stands = "EXISTS (SELECT 1 FROM loyalty_events WHERE id=?1 AND undone_at IS NULL)";
  const results = await db.batch([
    // the card before its last move to a new number (loyalty-target.ts) gets it too, or undoing that stamp would lose the gift
    db.prepare(`UPDATE loyalty_cards SET stamps=stamps+${OWN},stamps_from=stamps_from+COALESCE(target_from,${OWN}),rewards_redeemed=MAX(0,rewards_redeemed-1),
      ${returnedGift("(SELECT gift_id FROM loyalty_reward_claims WHERE card_id=?3 AND order_id=?4)")},updated_at=?2 WHERE id=?3 AND ${stands}`).bind(event.id, at, event.card, orderId),
    db.prepare(`UPDATE loyalty_daily SET rewards=rewards-1 WHERE (business_id,local_day,page_id,cashier_name)=
      (SELECT business_id,local_day,page_id,cashier_name FROM loyalty_events WHERE id=?1 AND undone_at IS NULL) AND rewards>0`).bind(event.id),
    db.prepare(`DELETE FROM loyalty_reward_claims WHERE card_id=?2 AND order_id=?3 AND ${stands}`).bind(event.id, event.card, orderId),
    db.prepare("UPDATE loyalty_events SET undone_at=?2,idempotency_key='undone-'||id WHERE id=?1 AND undone_at IS NULL").bind(event.id, at),
  ]);
  return (results[3]?.meta.changes ?? 0) > 0;
}

/** Any page's order book by its id (order-book.ts orderBook with the Worker's own env). */
export type BookOf = (pageId: string) => Pick<OrderBookApi, "gift" | "settleGift">;
/** A hold whose time ran out, before its gift counts as free: the order may have been confirmed while its use could not be written, so that
 * order is asked once. True when the card changed. */
export async function settleLapsed(db: D1Database, books: BookOf, businessId: string, cardId: string, row: HoldColumns, now: Date): Promise<boolean> {
  const hold = holdOf(row);
  if (!hold || Number(row.gift_hold_until) > now.getTime()) return false;
  const found = hold.ref.p ? await books(hold.ref.p).gift(hold.orderId) : null;
  const gift = giftsOf(found?.gift).find((part) => part.c === cardId);
  if (found?.confirmed && gift && !gift.s) {
    const used = await useGift(db, { businessId, pageId: hold.ref.p, cashierId: null, cashierName: "Order" }, hold.orderId, gift, now);
    if (!await books(hold.ref.p).settleGift(hold.orderId, used ? "used" : "lost", null, cardId)) {
      // cancelled while the card was being written
      await returnGift(db, businessId, hold.orderId, now, gift);
      await books(hold.ref.p).settleGift(hold.orderId, "back", null, cardId);
    }
    return true;
  }
  await db.prepare("UPDATE loyalty_cards SET gift_hold_order=NULL,gift_hold_until=NULL,gift_hold_ref=NULL WHERE id=? AND gift_hold_order=?").bind(cardId, hold.orderId).run();
  return true;
}

/** The card as the guest's page keeps it after its gift was used or came back, with a fresh code while a gift is ready: only for the phone
 * that proved it holds the card's code (order-book.ts guestView gives it to no other). `code` false: no phone proved it, so none is made. */
export async function giftNote(db: D1Database, secret: string, businessId: string, cardId: string, code = true): Promise<StampNote | null> {
  const card = await db.prepare(`SELECT c.stamps,c.stamps_target,c.rewards_redeemed,p.stamps_needed,COALESCE(g.name_en,p.reward_en) AS en,COALESCE(g.name_ar,p.reward_ar) AS ar,g.id AS gift
    FROM loyalty_cards c JOIN loyalty_programs p ON p.business_id=c.business_id LEFT JOIN loyalty_gifts g ON g.id=substr(c.ready_gifts,1,8) WHERE c.id=?`)
    .bind(cardId).first<{ stamps: number; stamps_target: number | null; rewards_redeemed: number; stamps_needed: number; en: string; ar: string; gift: string | null }>();
  if (!card) return null;
  const needed = cardTarget(card, card.stamps_needed), ready = Math.floor(card.stamps / needed);
  return { s: card.stamps % needed, n: needed, r: ready, en: card.en, ar: card.ar, ...(ready ? { ...(card.gift ? { g: 1 as const } : {}), ...(code ? { c: await cardCode(secret, businessId, cardId, card.rewards_redeemed) } : {}) } : {}) };
}
