// Owns loyalty for guest orders and the guest's private stamp card: the order claim made when a delivery, pickup or
// table order sent through NexTap carries a phone number (so staff stamp it with one tap), private card links (a random
// token whose SHA-256 is stored; the guest's phone keeps the token), and the card a link shows. There is no lookup by
// phone number from the public page. Stamping rules (gap between stamps, caps, loyalty off) stay in loyalty.ts.
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { getProgram, stampCard, type LoyaltyCardView, type StampActor } from "./loyalty";
import { counterTokenHash, newCounterToken } from "./loyalty-keys";

/** Staff can stamp an order this long after it arrived. */
export const ORDER_STAMP_HOURS = 24;

/** A new private card token and the hash stored for it (same shape as the cashier-mode cookie). */
export const newCardToken = newCounterToken;
export const cardTokenHash = counterTokenHash;
/** A token as the guest's phone sends it back: 43 base64url characters. */
export const isCardToken = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{40,64}$/.test(value);

export type OrderClaimInput = { orderId: string; businessId: string; pageId: string; key: string; last3: string; firstName: string | null };

/**
 * Records the order's phone for a one-tap stamp, only when the business has loyalty on, and returns the private card
 * token for the guest's phone (null when loyalty is off). One write: the program check is inside the insert.
 */
export async function createOrderClaim(db: D1Database, input: OrderClaimInput, now: Date): Promise<string | null> {
  const { token, tokenHash } = await newCardToken();
  const row = await db.prepare(`INSERT INTO loyalty_order_claims (order_id,business_id,page_id,phone_key,phone_last3,first_name,guest_token_hash,created_at)
    SELECT ?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM loyalty_programs WHERE business_id=? AND enabled=1) RETURNING order_id`)
    .bind(input.orderId, input.businessId, input.pageId, input.key, input.last3, input.firstName, tokenHash, now.toISOString(), input.businessId).first();
  return row ? token : null;
}

/** The order never reached staff: its claim goes too, so the token the guest never got cannot be linked. */
export async function deleteOrderClaim(db: D1Database, orderId: string): Promise<void> {
  await db.prepare("DELETE FROM loyalty_order_claims WHERE order_id=? AND stamped_at IS NULL").bind(orderId).run();
}

type ClaimRow = { phone_key: string; phone_last3: string; first_name: string | null; stamped_at: string | null };

/**
 * One stamp for one order, with the order's phone number. Refused when the order is unknown, older than
 * ORDER_STAMP_HOURS or already stamped; otherwise stampCard's rules apply. The guest's private card link becomes live, and
 * a second link (`shareToken`) is made for the WhatsApp message with the count, so staff open WhatsApp with one tap.
 */
export async function stampOrder(db: D1Database, actor: StampActor, orderId: string, idempotencyKey: string, now: Date):
  Promise<{ card: LoyaltyCardView; last3: string; shareToken: string; rewardEn: string; rewardAr: string }> {
  const since = new Date(now.getTime() - ORDER_STAMP_HOURS * 3_600_000).toISOString();
  const claim = await db.prepare(`SELECT phone_key,phone_last3,first_name,stamped_at FROM loyalty_order_claims
    WHERE order_id=? AND business_id=? AND page_id=? AND created_at>=?`).bind(orderId, actor.businessId, actor.pageId, since).first<ClaimRow>();
  if (!claim) throw new DomainError("order_not_found", 404);
  if (claim.stamped_at) throw new DomainError("already_stamped", 409);
  const result = await stampCard(db, actor, { key: claim.phone_key, last3: claim.phone_last3, idempotencyKey, ...(claim.first_name ? { firstName: claim.first_name } : {}) }, now);
  const at = now.toISOString();
  const share = await newCardToken();
  await db.batch([
    db.prepare("UPDATE loyalty_order_claims SET stamped_at=? WHERE order_id=? AND stamped_at IS NULL").bind(at, orderId),
    db.prepare("INSERT INTO loyalty_card_links (token_hash,business_id,card_id,created_at) SELECT ?,business_id,id,? FROM loyalty_cards WHERE business_id=? AND phone_key=?")
      .bind(share.tokenHash, at, actor.businessId, claim.phone_key),
    db.prepare(`INSERT INTO loyalty_card_links (token_hash,business_id,card_id,created_at)
      SELECT cl.guest_token_hash, cl.business_id, c.id, ? FROM loyalty_order_claims cl JOIN loyalty_cards c ON c.business_id=cl.business_id AND c.phone_key=cl.phone_key
      WHERE cl.order_id=? AND cl.guest_token_hash IS NOT NULL ON CONFLICT(token_hash) DO NOTHING`).bind(at, orderId),
  ]);
  const program = await getProgram(db, actor.businessId);
  return { card: result.card, last3: claim.phone_last3, shareToken: share.token, rewardEn: program.rewardEn, rewardAr: program.rewardAr };
}

/** A new private link to an existing card, for the cashier's QR code and the WhatsApp message. */
export async function createCardLink(db: D1Database, businessId: string, key: string, now: Date): Promise<string> {
  const { token, tokenHash } = await newCardToken();
  const row = await db.prepare(`INSERT INTO loyalty_card_links (token_hash,business_id,card_id,created_at)
    SELECT ?,business_id,id,? FROM loyalty_cards WHERE business_id=? AND phone_key=? RETURNING card_id`)
    .bind(tokenHash, now.toISOString(), businessId, key).first();
  if (!row) throw new DomainError("card_not_found", 404);
  return token;
}

/** What the guest's page shows. `pending`: the order's stamp is not given yet, keep the token. */
export type GuestCard = { state: "card"; stamps: number; stampsNeeded: number; rewardsReady: number; rewardEn: string; rewardAr: string }
  | { state: "pending" } | { state: "off" } | { state: "none" };

type CardRow = { stamps: number; enabled: number | null; stamps_needed: number | null; reward_en: string | null; reward_ar: string | null };

/**
 * The card a private token opens on this public page (its slug), one D1 round trip. `none` when the token is unknown or
 * belongs to another business: the guest's phone then forgets it.
 */
export async function guestCard(db: D1Database, slug: string, token: string): Promise<GuestCard> {
  const hash = await cardTokenHash(token);
  const [cards, claims] = await db.batch([
    db.prepare(`SELECT c.stamps, p.enabled, p.stamps_needed, p.reward_en, p.reward_ar FROM loyalty_card_links l
      JOIN loyalty_cards c ON c.id=l.card_id
      JOIN slug_registry s ON s.slug=? JOIN business_pages bp ON bp.id=s.page_id AND bp.business_id=l.business_id
      LEFT JOIN loyalty_programs p ON p.business_id=l.business_id
      WHERE l.token_hash=? LIMIT 1`).bind(slug, hash),
    db.prepare(`SELECT 1 AS ok FROM loyalty_order_claims cl JOIN slug_registry s ON s.slug=? JOIN business_pages bp ON bp.id=s.page_id AND bp.business_id=cl.business_id
      WHERE cl.guest_token_hash=? AND cl.stamped_at IS NULL LIMIT 1`).bind(slug, hash),
  ]);
  const card = (cards?.results?.[0] ?? null) as CardRow | null;
  if (card) {
    if (card.enabled !== 1 || !card.stamps_needed) return { state: "off" };
    return { state: "card", stamps: card.stamps % card.stamps_needed, stampsNeeded: card.stamps_needed,
      rewardsReady: Math.floor(card.stamps / card.stamps_needed), rewardEn: card.reward_en ?? "", rewardAr: card.reward_ar ?? "" };
  }
  return claims?.results?.length ? { state: "pending" } : { state: "none" };
}
