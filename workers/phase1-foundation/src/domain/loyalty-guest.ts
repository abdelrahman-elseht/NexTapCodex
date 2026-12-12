// Owns loyalty for guest orders and the guest's private stamp card: the order claim made when a delivery, pickup or
// table order sent through NexTap carries a phone number (so staff stamp it with one tap, which also marks the order
// done), and the card a guest's signed card token shows (domain/loyalty-keys.ts cardToken; nothing is stored for a
// token). There is no lookup by phone number from the public page. Stamping rules (gap between stamps, caps, loyalty
// off) stay in loyalty.ts.
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { stampCard, type LoyaltyCardView, type StampActor } from "./loyalty";
import { cardToken, cardTokenKey, cardTokenValid } from "./loyalty-keys";

/** Staff can stamp an order this long after it arrived. */
export const ORDER_STAMP_HOURS = 24;

/** A token as the guest's phone sends it back: base64url, the length of a signed card token or an older random one. */
export const isCardToken = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{40,64}$/.test(value);

export type OrderClaimInput = { orderId: string; businessId: string; pageId: string; key: string; last3: string; firstName: string | null };

/**
 * Records the order's phone for a one-tap stamp, only when the business has loyalty on, and returns the guest's card
 * token (null when loyalty is off). One write: the program check is inside the insert.
 */
export async function createOrderClaim(db: D1Database, secret: string, input: OrderClaimInput, now: Date): Promise<string | null> {
  const row = await db.prepare(`INSERT INTO loyalty_order_claims (order_id,business_id,page_id,phone_key,phone_last3,first_name,created_at)
    SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM loyalty_programs WHERE business_id=? AND enabled=1) RETURNING order_id`)
    .bind(input.orderId, input.businessId, input.pageId, input.key, input.last3, input.firstName, now.toISOString(), input.businessId).first();
  return row ? cardToken(secret, input.businessId, input.key) : null;
}

/**
 * A table order carries no number: staff type the guest's WhatsApp number on its card to stamp it. The claim is made
 * only for an order that reached this page's staff in the last ORDER_STAMP_HOURS (not one a limit stopped or staff
 * marked fake), with loyalty on, and only when the order has none yet, so one order still gives one stamp. Then
 * stampOrder stamps it as for a delivery order.
 */
export async function claimOrderByPhone(db: D1Database, input: OrderClaimInput, now: Date): Promise<void> {
  await db.prepare(`INSERT INTO loyalty_order_claims (order_id,business_id,page_id,phone_key,phone_last3,first_name,created_at)
    SELECT ?1,?2,?3,?4,?5,?6,?7 WHERE EXISTS (SELECT 1 FROM loyalty_programs WHERE business_id=?2 AND enabled=1)
      AND EXISTS (SELECT 1 FROM pager_order_guard WHERE id=?1 AND page_id=?3 AND state IN ('waiting','done') AND created_at>=?8)
      AND NOT EXISTS (SELECT 1 FROM loyalty_order_claims WHERE order_id=?1)`)
    .bind(input.orderId, input.businessId, input.pageId, input.key, input.last3, input.firstName, now.toISOString(), now.getTime() - ORDER_STAMP_HOURS * 3_600_000).run();
}

/** The order never reached staff: its claim goes too. */
export async function deleteOrderClaim(db: D1Database, orderId: string): Promise<void> {
  await db.prepare("DELETE FROM loyalty_order_claims WHERE order_id=? AND stamped_at IS NULL").bind(orderId).run();
}

type ClaimRow = { phone_key: string; phone_last3: string; first_name: string | null; stamped_at: string | null };

/**
 * One stamp for one order, with the order's phone number. Refused when the order is unknown, older than
 * ORDER_STAMP_HOURS or already stamped; otherwise stampCard's rules apply. The stamp also marks a waiting order done
 * (domain/pager-order-guard.ts), so staff need no second tap. `shareToken` is the guest's card token, for the WhatsApp
 * message with the count.
 */
export async function stampOrder(db: D1Database, secret: string, actor: StampActor, orderId: string, idempotencyKey: string, now: Date):
  Promise<{ card: LoyaltyCardView; last3: string; shareToken: string; rewardEn: string; rewardAr: string }> {
  const since = new Date(now.getTime() - ORDER_STAMP_HOURS * 3_600_000).toISOString();
  const claim = await db.prepare(`SELECT phone_key,phone_last3,first_name,stamped_at FROM loyalty_order_claims
    WHERE order_id=? AND business_id=? AND page_id=? AND created_at>=?`).bind(orderId, actor.businessId, actor.pageId, since).first<ClaimRow>();
  if (!claim) throw new DomainError("order_not_found", 404);
  if (claim.stamped_at) throw new DomainError("already_stamped", 409);
  const result = await stampCard(db, actor, { key: claim.phone_key, last3: claim.phone_last3, idempotencyKey, ...(claim.first_name ? { firstName: claim.first_name } : {}) }, now);
  await db.batch([
    db.prepare("UPDATE loyalty_order_claims SET stamped_at=? WHERE order_id=? AND stamped_at IS NULL").bind(now.toISOString(), orderId),
    db.prepare("UPDATE pager_order_guard SET state='done',closed_by=? WHERE id=? AND page_id=? AND state='waiting'").bind(actor.cashierName.slice(0, 40), orderId, actor.pageId),
  ]);
  return { card: result.card, last3: claim.phone_last3, shareToken: await cardToken(secret, actor.businessId, claim.phone_key),
    rewardEn: result.program.rewardEn, rewardAr: result.program.rewardAr };
}

/** The card token of an existing card, for the WhatsApp message with the count. Reads one row, writes nothing. */
export async function createCardLink(db: D1Database, secret: string, businessId: string, key: string): Promise<string> {
  const row = await db.prepare("SELECT 1 AS ok FROM loyalty_cards WHERE business_id=? AND phone_key=?").bind(businessId, key).first();
  if (!row) throw new DomainError("card_not_found", 404);
  return cardToken(secret, businessId, key);
}

/** What the guest's page shows. `pending`: no stamp yet on this card (the order's stamp may still come), keep the token. */
export type GuestCard = { state: "card"; stamps: number; stampsNeeded: number; rewardsReady: number; rewardEn: string; rewardAr: string }
  | { state: "pending" } | { state: "off" } | { state: "none" };

type CardRow = { business_id: string; stamps: number | null; enabled: number | null; stamps_needed: number | null; reward_en: string | null; reward_ar: string | null };

/**
 * The card a signed token opens on this public page (its slug), one D1 read. `none` when the token is malformed, was
 * signed for another business or with an older key: the guest's phone then forgets it.
 */
export async function guestCard(db: D1Database, secret: string, slug: string, token: string): Promise<GuestCard> {
  const key = cardTokenKey(token);
  if (!key) return { state: "none" };
  const card = await db.prepare(`SELECT bp.business_id, c.stamps, p.enabled, p.stamps_needed, p.reward_en, p.reward_ar
    FROM slug_registry s JOIN business_pages bp ON bp.id=s.page_id
    LEFT JOIN loyalty_cards c ON c.business_id=bp.business_id AND c.phone_key=?
    LEFT JOIN loyalty_programs p ON p.business_id=bp.business_id
    WHERE s.slug=? LIMIT 1`).bind(key, slug).first<CardRow>();
  if (!card || !await cardTokenValid(secret, card.business_id, token)) return { state: "none" };
  if (card.enabled !== 1 || !card.stamps_needed) return { state: "off" };
  if (card.stamps === null) return { state: "pending" };
  return { state: "card", stamps: card.stamps % card.stamps_needed, stampsNeeded: card.stamps_needed,
    rewardsReady: Math.floor(card.stamps / card.stamps_needed), rewardEn: card.reward_en ?? "", rewardAr: card.reward_ar ?? "" };
}
