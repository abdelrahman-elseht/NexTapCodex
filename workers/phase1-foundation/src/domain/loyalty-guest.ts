// Owns loyalty for guest orders and the guest's private stamp card: the order claim made when a delivery, pickup or
// table order sent through NexTap carries a phone number (so staff stamp it with one tap, which also marks the order
// done), and the card a guest's signed card token shows (domain/loyalty-keys.ts cardToken; nothing is stored for a
// token). There is no lookup by phone number from the public page. Also the business-level facts the free-item page
// shows (freeItemPage: name, logo, colours, reward wording; never guest data). Stamping rules (gap between stamps, caps,
// loyalty off) stay in loyalty.ts.
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { stampCard, type LoyaltyCardView, type StampActor } from "./loyalty";
import { cardToken, cardTokenKey, cardTokenValid } from "./loyalty-keys";
import type { ProfileImage } from "../profile-ui/profile-view-model";

/** Staff can stamp an order this long after it arrived. */
export const ORDER_STAMP_HOURS = 24;

/** A token as the guest's phone sends it back: base64url, the length of a signed card token or an older random one. */
export const isCardToken = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{40,64}$/.test(value);

export type OrderClaimInput = { orderId: string; businessId: string; pageId: string; key: string; last3: string; firstName: string | null };

/**
 * Records the order's phone for a one-tap stamp, only when the business has loyalty on, and returns a view-only card
 * token (null when loyalty is off): anyone can type any number, so this token shows the count and never redeems the free
 * item; the redeeming token reaches the guest only through staff's WhatsApp message. One write: the program check is
 * inside the insert.
 */
export async function createOrderClaim(db: D1Database, secret: string, input: OrderClaimInput, now: Date): Promise<string | null> {
  const row = await db.prepare(`INSERT INTO loyalty_order_claims (order_id,business_id,page_id,phone_key,phone_last3,first_name,created_at)
    SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM loyalty_programs WHERE business_id=? AND enabled=1) RETURNING order_id`)
    .bind(input.orderId, input.businessId, input.pageId, input.key, input.last3, input.firstName, now.toISOString(), input.businessId).first();
  return row ? cardToken(secret, input.businessId, input.key, "view") : null;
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

/** The order never reached staff: its claim goes too, with any group guests' claims. */
export async function deleteOrderClaim(db: D1Database, orderId: string): Promise<void> {
  await db.batch([
    db.prepare("DELETE FROM loyalty_order_claims WHERE order_id=? AND stamped_at IS NULL").bind(orderId),
    db.prepare("DELETE FROM loyalty_group_claims WHERE order_id=? AND stamped_at IS NULL").bind(orderId),
  ]);
}

export type GroupMemberClaim = { key: string; last3: string; firstName: string | null };

/**
 * A group order (guests at one table sent their items by QR to one phone): the other guests who added a number get a
 * claim each, so the order's one stamp tap stamps their cards too. Only when the business has loyalty on and the owner
 * chose "members" for group orders, and only up to the owner's cap (loyalty_programs.group_max); one write. Returns how many claims were made (0 when the owner chose "owner").
 * The caller passes distinct numbers that are not the order owner's, at most one per item ordered beyond the owner's.
 */
export async function createGroupClaims(db: D1Database, input: { orderId: string; businessId: string; pageId: string; members: GroupMemberClaim[] }, now: Date): Promise<number> {
  const members = input.members.slice(0, MAX_GROUP_MEMBERS);
  if (!members.length) return 0;
  // D1 takes at most 100 bound values per statement: 12 guests (96 values) per statement, all in one batch
  const statements = [];
  for (let start = 0; start < members.length; start += 12) {
    const part = members.slice(start, start + 12);
    const values = part.flatMap((member, index) => [input.orderId, start + index + 1, input.businessId, input.pageId, member.key, member.last3, member.firstName, now.toISOString()]);
    statements.push(db.prepare(`INSERT INTO loyalty_group_claims (order_id,seq,business_id,page_id,phone_key,phone_last3,first_name,created_at)
      SELECT * FROM (VALUES ${part.map(() => "(?,?,?,?,?,?,?,?)").join(",")}) WHERE EXISTS (SELECT 1 FROM loyalty_programs WHERE business_id=? AND enabled=1 AND group_stamps='members')`)
      .bind(...values, input.businessId));
  }
  const results = await db.batch(statements);
  return results.reduce((sum, result) => sum + (result.meta.changes ?? 0), 0);
}

/**
 * No business cap on a group (owner, Dec 13: a group of 20 is fine): the limits are one stamp per item ordered and the
 * count staff approve at the table. This is only NexTap's own ceiling on the claim rows and stamp writes one order can cause.
 */
export const MAX_GROUP_MEMBERS = 30;

type ClaimRow = { phone_key: string; phone_last3: string; first_name: string | null; stamped_at: string | null };
type GroupClaimRow = { seq: number; phone_key: string; phone_last3: string; first_name: string | null };

/**
 * One stamp for one order, with the order's phone number. Refused when the order is unknown, older than
 * ORDER_STAMP_HOURS or already stamped; otherwise stampCard's rules apply. The stamp also marks a waiting order done
 * (domain/pager-order-guard.ts), so staff need no second tap. `shareToken` is the guest's card token, for the WhatsApp
 * message with the count.
 */
export async function stampOrder(db: D1Database, secret: string, actor: StampActor, orderId: string, idempotencyKey: string, now: Date, group = 0):
  Promise<{ card: LoyaltyCardView; last3: string; shareToken: string; rewardEn: string; rewardAr: string; groupStamped: number }> {
  const since = new Date(now.getTime() - ORDER_STAMP_HOURS * 3_600_000).toISOString();
  const at = now.toISOString();
  // The order is taken first, in one write, so two taps at once (owner app and counter, or a double tap with no gap
  // between stamps) give one stamp; a stamp that is then refused hands the order back.
  const claim = await db.prepare(`UPDATE loyalty_order_claims SET stamped_at=? WHERE order_id=? AND business_id=? AND page_id=? AND created_at>=?
    AND stamped_at IS NULL RETURNING phone_key,phone_last3,first_name,stamped_at`).bind(at, orderId, actor.businessId, actor.pageId, since).first<ClaimRow>();
  if (!claim) {
    const known = await db.prepare("SELECT 1 AS ok FROM loyalty_order_claims WHERE order_id=? AND business_id=? AND page_id=? AND created_at>=?")
      .bind(orderId, actor.businessId, actor.pageId, since).first();
    throw known ? new DomainError("already_stamped", 409) : new DomainError("order_not_found", 404);
  }
  let result: Awaited<ReturnType<typeof stampCard>>;
  let groupStamped = 0;
  try {
    // the group guests' cards staff approved (`group`, counted at the table) first, each marked as it is stamped, so a
    // second tap never stamps one twice
    groupStamped = await stampGroupClaims(db, actor, orderId, idempotencyKey, since, now, group);
    result = await stampCard(db, actor, { key: claim.phone_key, last3: claim.phone_last3, idempotencyKey, ...(claim.first_name ? { firstName: claim.first_name } : {}) }, now);
  } catch (error) {
    await db.prepare("UPDATE loyalty_order_claims SET stamped_at=NULL WHERE order_id=? AND stamped_at=?").bind(orderId, at).run();
    throw error;
  }
  // the group guests staff did not approve are closed with no stamp, so no later tap can stamp them
  await db.prepare("UPDATE loyalty_group_claims SET stamped_at=? WHERE order_id=? AND stamped_at IS NULL").bind(at, orderId).run();
  await db.prepare("UPDATE pager_order_guard SET state='done',closed_by=? WHERE id=? AND page_id=? AND state='waiting'").bind(actor.cashierName.slice(0, 40), orderId, actor.pageId).run();
  return { card: result.card, last3: claim.phone_last3, shareToken: await cardToken(secret, actor.businessId, claim.phone_key),
    rewardEn: result.program.rewardEn, rewardAr: result.program.rewardAr, groupStamped };
}

/**
 * The group guests' cards for an order (createGroupClaims), stamped before the order owner's with the same rules: a card
 * still inside the gap between stamps, or a cashier at today's cap, is skipped without stopping the others. Each claim is
 * marked as soon as its card is stamped, so a second tap (after the owner's card said "too soon") never stamps it twice.
 * Only the first `group` claims (the number staff counted at the table, at most MAX_GROUP_MEMBERS); 0 reads nothing.
 * Returns the cards stamped.
 */
async function stampGroupClaims(db: D1Database, actor: StampActor, orderId: string, idempotencyKey: string, since: string, now: Date, group: number): Promise<number> {
  const limit = Math.min(Math.max(0, Math.trunc(group)), MAX_GROUP_MEMBERS);
  if (limit === 0) return 0;
  const claims = (await db.prepare(`SELECT seq,phone_key,phone_last3,first_name FROM loyalty_group_claims
    WHERE order_id=? AND business_id=? AND page_id=? AND created_at>=? AND stamped_at IS NULL ORDER BY seq LIMIT ?`)
    .bind(orderId, actor.businessId, actor.pageId, since, limit).all<GroupClaimRow>()).results ?? [];
  let stamped = 0;
  for (const member of claims) {
    try {
      await stampCard(db, actor, { key: member.phone_key, last3: member.phone_last3, idempotencyKey: `${idempotencyKey.slice(0, 60)}:g${member.seq}`,
        ...(member.first_name ? { firstName: member.first_name } : {}) }, now);
      stamped += 1;
    } catch (error) {
      if (!(error instanceof DomainError) || (error.code !== "too_soon" && error.code !== "cashier_daily_cap")) throw error;
    }
    await db.prepare("UPDATE loyalty_group_claims SET stamped_at=? WHERE order_id=? AND seq=? AND stamped_at IS NULL").bind(now.toISOString(), orderId, member.seq).run();
  }
  return stamped;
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
  if (!card || !await cardTokenValid(secret, card.business_id, token, ["card", "view"])) return { state: "none" };
  if (card.enabled !== 1 || !card.stamps_needed) return { state: "off" };
  if (card.stamps === null) return { state: "pending" };
  return { state: "card", stamps: card.stamps % card.stamps_needed, stampsNeeded: card.stamps_needed,
    rewardsReady: Math.floor(card.stamps / card.stamps_needed), rewardEn: card.reward_en ?? "", rewardAr: card.reward_ar ?? "" };
}

/** What the free-item page (`/b/<slug>/free`) shows before it reads the guest's token: business-level facts only. */
export type FreeItemPage = { businessName: string; language: "en" | "ar"; logo: ProfileImage | null; cover: ProfileImage | null;
  mediaBasePath: string | undefined; primary: string | null; secondary: string | null; loyaltyOn: boolean; rewardEn: string; rewardAr: string };

type FreePageRow = { name: string | null; business: string; language: string | null; page_language: string; logo: string | null; cover: string | null;
  media: string | null; primary_color: string | null; secondary_color: string | null; enabled: number | null; reward_en: string | null; reward_ar: string | null };

const imageOf = (json: string | null): ProfileImage | null => {
  if (!json) return null;
  try {
    const value = JSON.parse(json) as Partial<ProfileImage> | null;
    return value && typeof value === "object" && typeof value.src === "string" ? { ...value, src: value.src, alt: typeof value.alt === "string" ? value.alt : "" } : null;
  } catch {
    return null;
  }
};
const hexColor = (value: string | null) => (value && /^#[0-9a-f]{6}$/i.test(value) ? value : null);

/**
 * The live page's name, logo, cover and colours from its published snapshot (as the public page shows them), and the
 * reward wording from loyalty_programs. One D1 read; the snapshot's fields are picked in SQL so the catalog is not parsed.
 * Null when the slug names no live page (unpublishedToo: the local demo page, which is shown unpublished).
 */
export async function freeItemPage(db: D1Database, slug: string, unpublishedToo = false): Promise<FreeItemPage | null> {
  const row = await db.prepare(`SELECT json_extract(pub.snapshot_json,'$.profile.businessName') AS name, b.name AS business,
      json_extract(pub.snapshot_json,'$.profile.language') AS language, bp.language AS page_language,
      json_extract(pub.snapshot_json,'$.profile.logo') AS logo, json_extract(pub.snapshot_json,'$.profile.cover') AS cover,
      json_extract(pub.snapshot_json,'$.profile.mediaBasePath') AS media,
      json_extract(pub.snapshot_json,'$.presentation.palette.primary') AS primary_color,
      json_extract(pub.snapshot_json,'$.presentation.palette.secondary') AS secondary_color,
      p.enabled, p.reward_en, p.reward_ar
    FROM slug_registry s JOIN business_pages bp ON bp.id=s.page_id JOIN businesses b ON b.id=bp.business_id
    LEFT JOIN page_publications pub ON pub.id=bp.published_publication_id
    LEFT JOIN loyalty_programs p ON p.business_id=bp.business_id
    WHERE s.slug=? AND b.status='active' AND bp.availability_state='available' AND bp.deleted_at IS NULL AND (pub.id IS NOT NULL OR ?=1) LIMIT 1`).bind(slug, unpublishedToo ? 1 : 0).first<FreePageRow>();
  if (!row) return null;
  const language = row.language === "ar" || row.language === "en" ? row.language : row.page_language === "ar" ? "ar" : "en";
  return { businessName: (typeof row.name === "string" && row.name.trim()) || row.business, language, logo: imageOf(row.logo), cover: imageOf(row.cover),
    mediaBasePath: typeof row.media === "string" && /^\/[A-Za-z0-9/_-]*$/.test(row.media) ? row.media : undefined,
    primary: hexColor(row.primary_color), secondary: hexColor(row.secondary_color), loyaltyOn: row.enabled === 1,
    rewardEn: row.reward_en ?? "", rewardAr: row.reward_ar ?? "" };
}
