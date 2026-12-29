// Owns staff's Confirm that also stamps the guest's card, and its Undo (owner, Dec 22: Confirm gives the stamp by itself when
// the loyalty conditions are met). The order always confirms first (domain/order-book.ts confirm); whatever stops the stamp is
// only a reason in the answer. The stamp's key comes from the order's id, so two staff phones, a retry or a lost answer give one
// stamp. Undo takes the stamp back (and with it the free item it made), leaves the order confirmed, and forgets the order's
// number, so staff can type the right one. Used by routes/owner-pager.ts and routes/owner-counter.ts. The stamping rules stay
// in loyalty.ts and loyalty-order-stamp.ts; group guests are stamped with it, as many as staff left in the count (loyalty-guest.ts).
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { lookupCard, undoStamp, type StampActor } from "./loyalty";
import { MAX_GROUP_MEMBERS, ORDER_STAMP_HOURS, stampOrder } from "./loyalty-guest";
import { settleConfirmed, type GiftAnswer } from "./loyalty-gift-settle";
import { shareCode } from "./loyalty-win";
import type { OrderBookApi } from "./order-book";
import type { MarkResult } from "./pager-order-guard";

/** The stamp key of an order: the same from every staff phone. */
export const orderStampKey = (orderId: string) => `order-${orderId}`;

/** The stamp keys of a group order's other guests (loyalty-guest.ts stampTakenGroup). */
const groupKeys = (key: string) => Array.from({ length: MAX_GROUP_MEMBERS }, (_, index) => `${key.slice(0, 60)}:g${index + 1}`);

export type OrderStamp = Awaited<ReturnType<typeof stampOrder>>;
/** `groupStamped` of a refusal: the group guests' cards that were stamped although the order's own was not. */
export type ConfirmStamp = { ok: true; result: OrderStamp } | { ok: false; error: string; nextStampAt?: string | null; groupStamped?: number };
/** `claim` puts a typed number on an order without one (loyalty-guest.ts claimOrderByPhone); `secret` signs the guest's card
 * token. Both are calls, so a missing key or a wrong number is a reason there is no stamp and never stops the confirm. */
export type StampRequest = { actor: StampActor; secret: () => string; claim?: (() => Promise<void>) | undefined; group: number; meetsMinimum: boolean };

const reasonOf = (error: unknown): ConfirmStamp => {
  if (error instanceof DomainError) return { ok: false, error: error.code, nextStampAt: (error.details?.card as { nextStampAt?: string | null } | undefined)?.nextStampAt ?? null,
    ...(typeof error.details?.groupStamped === "number" ? { groupStamped: error.details.groupStamped } : {}) };
  console.error("confirm_stamp_failed", error instanceof Error ? error.name : "unknown");
  return { ok: false, error: "stamp_failed" };
};

export async function confirmWithStamp(db: D1Database, orders: OrderBookApi, orderId: string, by: string, stamp: StampRequest, now: Date): Promise<{ mark: MarkResult; stamp?: ConfirmStamp; gift?: GiftAnswer | undefined }> {
  let typed: ConfirmStamp | null = null;
  if (stamp.claim) await stamp.claim().catch((error: unknown) => { typed = reasonOf(error); });
  const at = now.toISOString();
  const { mark, taken } = await orders.confirm(orderId, by, now.getTime() - ORDER_STAMP_HOURS * 3_600_000, at, now.getTime());
  // the gift this order uses, before its stamp: the stamp then counts on the card as it is after it
  const gift = await settleConfirmed(db, orders, stamp.secret, stamp.actor, orderId, mark, now);
  if (!mark.ok || !taken) return { mark, gift };
  if ("refused" in taken) {
    if (taken.refused === "no_number") return { mark, gift, stamp: typed ?? { ok: false, error: "no_number" } };
    // stamped before: by this order's own Confirm (its answer was lost, or another phone was first), or by hand
    const before = taken.refused === "already_stamped" ? await stampGiven(db, stamp, orderId, now).catch(() => null) : null;
    return { mark, gift, stamp: before ? { ok: true, result: before } : { ok: false, error: taken.refused } };
  }
  try {
    return { mark, gift, stamp: { ok: true, result: await stampOrder(db, orders, stamp.secret(), stamp.actor, orderId, orderStampKey(orderId), now, stamp.group, stamp.meetsMinimum, taken) } };
  } catch (error) {
    // a refusal handed the claim back; after anything else it goes back here, and the order's own key still gives one stamp
    if (!(error instanceof DomainError) || error.code === "loyalty_not_configured") await orders.handBack(orderId, at).catch(() => undefined);
    return { mark, gift, stamp: reasonOf(error) };
  }
}

/** The stamp this order already gave, as its first answer read; null when its own key gave none. */
async function stampGiven(db: D1Database, stamp: StampRequest, orderId: string, now: Date): Promise<OrderStamp | null> {
  const { businessId } = stamp.actor;
  const given = await db.prepare(`SELECT e.id,c.id AS cardId,c.phone_key AS key,c.phone_last3 AS last3,
      (SELECT COUNT(*) FROM loyalty_events g WHERE g.business_id=e.business_id AND g.idempotency_key IN (${groupKeys(orderStampKey(orderId)).map(() => "?").join(",")}) AND g.kind='stamp' AND g.undone_at IS NULL) AS friends
    FROM loyalty_events e JOIN loyalty_cards c ON c.id=e.card_id
    WHERE e.business_id=? AND e.idempotency_key=? AND e.kind='stamp' AND e.undone_at IS NULL`)
    .bind(...groupKeys(orderStampKey(orderId)), businessId, orderStampKey(orderId)).first<{ id: string; cardId: string; key: string; last3: string; friends: number }>();
  if (!given) return null;
  const { card, program } = await lookupCard(db, businessId, given.key, now);
  return card && { card, eventId: given.id, last3: given.last3, shareToken: await shareCode(stamp.secret(), businessId, given.key, given.cardId, card), rewardEn: program.rewardEn, rewardAr: program.rewardAr, groupStamped: Number(given.friends) };
}

type UndoRow = { id: string; k: string; undone: string | null; key: string; last3: string; name: string | null };
const UNDO_SELECT = `SELECT e.id,e.idempotency_key AS k,e.undone_at AS undone,c.phone_key AS key,c.phone_last3 AS last3,c.first_name AS name
  FROM loyalty_events e JOIN loyalty_cards c ON c.id=e.card_id WHERE e.business_id=? AND e.page_id=? AND e.kind='stamp' AND`;

/**
 * Takes back everything one Confirm stamped: the order's own card, then the group guests' cards stamped with it (they go back
 * on the order, so staff can count again; one that cannot be undone, because a free item was given since, keeps its stamp).
 * loyalty.ts undoStamp's rules decide (the owner's undo minutes, no later stamp or free item). The undone stamps give up
 * their keys, so the order can be stamped again. Safe to repeat after a lost answer.
 */
export async function undoOrderStamp(db: D1Database, orders: OrderBookApi, at: { businessId: string; pageId: string }, orderId: string, eventId: string, now: Date): Promise<{ groupUndone: number }> {
  const own = await db.prepare(`${UNDO_SELECT} e.id=?`).bind(at.businessId, at.pageId, eventId).first<UndoRow>();
  if (!own) throw new DomainError("undo_unavailable", 409);
  if (!own.undone) await undoStamp(db, at.businessId, own.key, own.id, now);
  await orders.dropClaim(orderId, own.key);
  if (own.k.startsWith("undone-")) return { groupUndone: 0 };
  const keys = groupKeys(own.k);
  const group = (await db.prepare(`${UNDO_SELECT} e.idempotency_key IN (${keys.map(() => "?").join(",")})`).bind(at.businessId, at.pageId, ...keys).all<UndoRow>()).results ?? [];
  const undone: UndoRow[] = [];
  for (const member of group) {
    if (member.undone || await undoStamp(db, at.businessId, member.key, member.id, now).then(() => true, () => false)) undone.push(member);
  }
  await orders.putBackGroup(orderId, undone.map((member) => [Number(member.k.split(":g")[1]), member.key, member.last3, member.name]));
  const ids = [own, ...undone].map((row) => row.id);
  await db.prepare(`UPDATE loyalty_events SET idempotency_key='undone-'||id WHERE id IN (${ids.map(() => "?").join(",")})`).bind(...ids).run();
  return { groupUndone: undone.length };
}
