// Owns loyalty for guest orders and the guest's private stamp card: the order claim made when a delivery, pickup or
// table order sent through NexTap carries a phone number (so staff stamp it with one tap, which also marks the order
// done), and the card a guest's signed card token shows (domain/loyalty-keys.ts cardToken; nothing is stored for a
// token). There is no lookup by phone number from the public page. Also the business-level facts the free-item page
// shows (freeItemPage: name, logo, colours; never guest data). Stamping rules (gap between stamps, caps,
// loyalty off) stay in loyalty.ts.
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { getProgram, stampCard, type LoyaltyCardView, type StampActor } from "./loyalty";
import { requireMinimum } from "./loyalty-minimum";
import { stampGroupCards } from "./loyalty-group-stamps";
import { friendNews } from "./loyalty-friend-news";
import { cardToken, cardTokenKey, cardTokenValid } from "./loyalty-keys";
import { cardTarget } from "./loyalty-target";
import { stampRefusal, stampSingleOrder } from "./loyalty-order-stamp";
import { giftOfRow, giftOnMenu, type GiftDbRow, type GiftMenu, type MenuGift, type SavedGift } from "./loyalty-gift";
import { HOLD_SELECT, heldBy, type HoldColumns } from "./loyalty-gift-hold";
import { linkCode, shareCode, stampNote, usedMark, winCodeParts, winCodeSigned } from "./loyalty-win";
import { FRIEND_CODE } from "./order-book-friends";
import type { OrderBookApi, OrderClaim, TakeClaimResult } from "./order-book";
import type { ProfileImage } from "../profile-ui/profile-view-model";
import { tierHasFeature } from "./entitlements";

/** Staff can stamp an order this long after it arrived. */
export const ORDER_STAMP_HOURS = 24;

/** A token as the guest's phone sends it back: base64url, the length of a signed card token or an older random one. */
export const isCardToken = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{40,64}$/.test(value);

/** The view-only card token for an order's phone: anyone can type any number, so it shows the count and never redeems the
 * free item; the redeeming token reaches the guest only through staff's WhatsApp message. The order route gives it only
 * when the business has loyalty on, and the order's claim rides on the order's own row (domain/order-book.ts guard). */
export const orderCardToken = (secret: string, businessId: string, key: string) => cardToken(secret, businessId, key, "view");

/**
 * A table order carries no number: staff type the guest's WhatsApp number on its card to stamp it. The claim is made
 * only with loyalty on (one D1 read), and only for an order that reached this page's staff in the last ORDER_STAMP_HOURS
 * (not one a limit stopped or staff marked fake, and not one the guest cancelled) and has none yet, so one order still
 * gives one stamp (domain/order-book.ts claimByPhone). Then stampOrder stamps it as for a delivery order.
 */
export async function claimOrderByPhone(db: D1Database, orders: OrderBookApi, input: { orderId: string; businessId: string } & OrderClaim, now: Date): Promise<void> {
  const on = await db.prepare("SELECT 1 AS ok FROM loyalty_programs WHERE business_id=? AND enabled=1").bind(input.businessId).first();
  if (!on) return;
  await orders.claimByPhone(input.orderId, { key: input.key, last3: input.last3, firstName: input.firstName }, now.getTime() - ORDER_STAMP_HOURS * 3_600_000);
}

/** `code`: the id of the code the guest showed (order-book-friends.ts), so its phone hears of the stamp; none from an older page. */
export type GroupMemberClaim = { key: string; last3: string; firstName: string | null; code?: string | undefined };
/** One group guest's claim as the order's row keeps it: [seq, keyed phone hash, last 3 digits, first name or null, code id if any]. */
type StoredMember = [number, string, string, string | null, string?];

/**
 * A group order (guests at one table sent their items by QR to one phone): the other guests who added a number get a
 * claim each, so the order's one stamp tap stamps their cards too. The route calls this only when the business has
 * loyalty on and the owner chose "members" for group orders. The claims ride on the order's own row
 * (group_members, written by the order's insert, domain/order-book.ts guard), so they cost no written row of their
 * own and go with the order's cleanup and with a cancel. At most MAX_GROUP_MEMBERS (NexTap's ceiling, no business cap).
 * null when there is none. The caller passes distinct numbers that are not the order owner's, at most one per item
 * ordered beyond the owner's.
 */
export function groupMembersJson(members: GroupMemberClaim[]): string | null {
  const stored: StoredMember[] = members.slice(0, MAX_GROUP_MEMBERS).map(({ key, last3, firstName, code }, index) => code ? [index + 1, key, last3, firstName, code] : [index + 1, key, last3, firstName]);
  return stored.length ? JSON.stringify(stored) : null;
}

function storedMembers(json: string | null | undefined): StoredMember[] {
  try {
    const value: unknown = json ? JSON.parse(json) : [];
    return Array.isArray(value) ? value.filter((member): member is StoredMember => Array.isArray(member) && typeof member[0] === "number"
      && typeof member[1] === "string" && member[1].length === 64 && typeof member[2] === "string" && member[2].length === 3
      && (member[3] === null || typeof member[3] === "string")) : [];
  } catch {
    return [];
  }
}

/**
 * No business cap on a group (owner, Dec 13: a group of 20 is fine): the limits are one stamp per item ordered and the
 * count staff send with Confirm (all of them, unless staff lower it). This is only NexTap's own ceiling on the claim rows and stamp writes one order can cause.
 */
export const MAX_GROUP_MEMBERS = 30;

/**
 * One stamp for one order, with the order's phone number. Refused when the order is unknown, older than
 * ORDER_STAMP_HOURS or already stamped; otherwise stampCard's rules apply. The stamp also marks a waiting order done
 * (domain/order-book.ts finishStamp), so staff need no second tap. `shareToken` is the guest's card token, for the
 * WhatsApp message with the count. `claimed`: the claim, when Confirm took it already (loyalty-confirm.ts).
 */
export async function stampOrder(db: D1Database, orders: OrderBookApi, secret: string, actor: StampActor, orderId: string, idempotencyKey: string, now: Date, group = 0,
  meetsMinimum = false, claimed?: TakeClaimResult):
  Promise<{ card: LoyaltyCardView; eventId: string; last3: string; shareToken: string; rewardEn: string; rewardAr: string; groupStamped: number }> {
  const sinceMs = now.getTime() - ORDER_STAMP_HOURS * 3_600_000;
  // no group guests asked: the order's claim, then the stamp in two D1 round trips (loyalty-order-stamp.ts)
  if (!group) return stampSingleOrder(db, orders, secret, actor, orderId, idempotencyKey, now, sinceMs, meetsMinimum, claimed);
  const at = now.toISOString();
  // The order is taken first, in one write, so two taps at once (owner app and counter, or a double tap with no gap
  // between stamps) give one stamp; a stamp that is then refused hands the order back.
  const taken = claimed ?? await orders.takeClaim(orderId, sinceMs, at);
  if ("refused" in taken) throw stampRefusal(taken.refused);
  const claim = taken.claim;
  let result: Awaited<ReturnType<typeof stampCard>>;
  let groupStamped = 0;
  try {
    // the owner's minimum on the whole group order, before any card is stamped (loyalty-minimum.ts)
    requireMinimum(await getProgram(db, actor.businessId), taken.totalMinor, meetsMinimum);
    // the group guests' cards asked with it (`group`), taken off the order's row as they are stamped, so a second tap
    // never stamps one twice
    const friends = () => stampGroupClaims(db, orders, secret, actor, orderId, idempotencyKey, now, group);
    // The order's own card first, so at a cashier's daily cap the guest who ordered is never passed over for their friends.
    result = await stampCard(db, actor, { key: claim.key, last3: claim.last3, idempotencyKey, minimumChecked: true, ...(claim.firstName ? { firstName: claim.firstName } : {}) }, now)
      .catch(async (error: unknown) => {
        // A guest who had a stamp a short while ago does not hold the friends back: their cards are stamped, staff read both.
        if (!(error instanceof DomainError) || error.code !== "too_soon") throw error;
        const stamped = await friends();
        throw stamped ? new DomainError(error.code, error.status, error.message, { ...error.details, groupStamped: stamped }) : error;
      });
    groupStamped = await friends();
  } catch (error) {
    await orders.handBack(orderId, at);
    throw error;
  }
  // The group guests staff left out can never be stamped now: the order's own claim is stamped, and every later
  // tap stops there. The same write that marks the order done drops them.
  await orders.finishStamp(orderId, actor.cashierName, now.getTime(), result.cardId ? await stampNote(secret, actor.businessId,
    { card: result.card, cardId: result.cardId, eventId: result.eventId, readyBefore: result.readyBefore ?? 0, giftCard: taken.giftCard, program: result.program }) : null);
  // a repeated tap has the stamp but not the card's id, so only that one reads it
  const shareToken = result.cardId ? await shareCode(secret, actor.businessId, claim.key, result.cardId, result.card) : await createCardLink(db, secret, actor.businessId, claim.key);
  return { card: result.card, eventId: result.eventId, last3: claim.last3, shareToken,
    rewardEn: result.program.rewardEn, rewardAr: result.program.rewardAr, groupStamped };
}

/**
 * The group guests' cards for an order (groupMembersJson, on the order's row), stamped after the order owner's with the
 * same rules (loyalty-group-stamps.ts stampGroupCards: a card still inside the gap between stamps, or a cashier at
 * today's cap, is skipped without stopping the others). Only the first `group` claims (the number staff left in the
 * table, at most MAX_GROUP_MEMBERS) leave the row, and go back to it when their stamps could not be written. The caller
 * holds the order's own claim, so no other tap runs this at the same time. Returns the cards stamped.
 */
async function stampGroupClaims(db: D1Database, orders: OrderBookApi, secret: string, actor: StampActor, orderId: string, idempotencyKey: string, now: Date, group: number): Promise<number> {
  const limit = Math.min(Math.max(0, Math.trunc(group)), MAX_GROUP_MEMBERS);
  if (limit === 0) return 0;
  return stampTakenGroup(db, orders, secret, actor, orderId, idempotencyKey, now, await orders.takeGroup(orderId, limit));
}

async function stampTakenGroup(db: D1Database, orders: OrderBookApi, secret: string, actor: StampActor, orderId: string, idempotencyKey: string, now: Date, taken: unknown[]): Promise<number> {
  const claims = storedMembers(JSON.stringify(taken));
  if (!claims.length) return 0;
  const stampKeyOf = (seq: number) => `${idempotencyKey.slice(0, 60)}:g${seq}`;
  let stamped: string[];
  try {
    stamped = await stampGroupCards(db, actor, claims.map(([seq, key, last3, firstName]) => ({ key, last3, firstName, idempotencyKey: stampKeyOf(seq) })), now);
  } catch (error) {
    await orders.putBackGroup(orderId, taken);
    throw error;
  }
  // The stamps are written: their guests' phones hear it. That never undoes a stamp, so a failure is only logged.
  const told = claims.flatMap(([seq, key, , , code]) => code && stamped.includes(key) && FRIEND_CODE.test(code) ? [{ key, code, stamp: stampKeyOf(seq) }] : []);
  if (told.length) {
    try {
      const news = await friendNews(db, secret, actor.businessId, told.map(({ stamp }) => stamp));
      await orders.friendsStamped(orderId, told.flatMap(({ key, code }) => news.has(key) ? [{ code, news: news.get(key)! }] : []));
    } catch (error) { console.error("friends_not_told", error instanceof Error ? error.name : "unknown"); }
  }
  return stamped.length;
}

/**
 * The group guests stamped after Confirm stamped only the order's own card (staff had lowered the count, or an older app sent none).
 * Once per order: the guests not counted then can never be stamped. already_stamped when they were stamped before.
 */
export async function stampGroupLater(db: D1Database, orders: OrderBookApi, secret: string, actor: StampActor, orderId: string, idempotencyKey: string, now: Date, group: number): Promise<number> {
  const taken = await orders.closeGroup(orderId, Math.min(Math.max(0, Math.trunc(group)), MAX_GROUP_MEMBERS));
  if (!taken.length) throw new DomainError("already_stamped", 409);
  return stampTakenGroup(db, orders, secret, actor, orderId, idempotencyKey, now, taken);
}

/** What the WhatsApp message to an existing card's guest links to (loyalty-win.ts shareCode). Reads one row, writes nothing. */
export async function createCardLink(db: D1Database, secret: string, businessId: string, key: string): Promise<string> {
  const row = await db.prepare(`SELECT c.id,c.rewards_redeemed AS used,c.stamps/COALESCE(c.stamps_target,p.stamps_needed) AS ready
    FROM loyalty_cards c LEFT JOIN loyalty_programs p ON p.business_id=c.business_id WHERE c.business_id=? AND c.phone_key=?`).bind(businessId, key).first<{ id: string; used: number; ready: number | null }>();
  if (!row) throw new DomainError("card_not_found", 404);
  return shareCode(secret, businessId, key, row.id, { rewardsReady: row.ready ?? 0, rewardsRedeemed: row.used });
}

/** What the guest's page shows. `pending`: no stamp yet on this card (the order's stamp may still come), keep the token. */
export type GuestCard = { state: "card"; stamps: number; stampsNeeded: number; rewardsReady: number; rewardEn: string; rewardAr: string;
    /** A waiting order holds the ready gift. */ held?: true; /** The link's own gift was used already, by an order or at the counter. */ used?: true;
    /** What the ready gift does on this page's menu, when asked. */ gift?: MenuGift }
  | { state: "pending" } | { state: "off" } | { state: "none" };

type CardRow = { id: string | null; rewards_redeemed: number | null; undone: string | null; business_id: string; plan_tier: string | null; stamps: number | null; stamps_target: number | null; enabled: number | null; stamps_needed: number | null; reward_en: string | null; reward_ar: string | null } & HoldColumns & Omit<GiftDbRow, "id"> & { gift_id: string | null };

/**
 * The card a signed token opens on this public page (its slug), one D1 read. `none` when the token is malformed, was
 * signed for another business or with an older key: the guest's phone then forgets it. `code` is the one-time code the phone keeps
 * (loyalty-win.ts): the answer says whether it still gives a free item. A phone whose number staff typed has only the code, which
 * then opens its card; not once staff undid that stamp, since the number may have been someone else's. A link's code (loyalty-win.ts linkCode)
 * opens only its own gift: once that one is used or an order holds it, the answer has none ready. The ready gift has the name it was earned
 * with. `menu`: also says what the gift does on this page, for its cart (one more row read, only while the code works).
 */
export async function guestCard(db: D1Database, secret: string, slug: string, token: string | undefined, code?: string, now = Date.now(), menu = false): Promise<GuestCard & { code?: boolean }> {
  const link = linkCode(token);
  if (link) {
    const { code: works, ...card } = await guestCard(db, secret, slug, undefined, link, now, menu);
    // no page sends a link and a code, but a code that came with it is still answered for itself
    const own = code === undefined ? {} : { code: (await guestCard(db, secret, slug, undefined, code, now)).code === true };
    return { ...card, ...(card.state !== "card" || (works && !card.held) ? {} : { rewardsReady: 0, ...(works ? {} : { used: true as const }) }), ...own };
  }
  const key = token ? cardTokenKey(token) : null, won = code ? winCodeParts(code) : null;
  if (!key && !won) return { state: "none" };
  const card = await db.prepare(`SELECT bp.business_id, b.plan_tier, c.id, c.stamps, c.stamps_target, c.rewards_redeemed, p.enabled, p.stamps_needed, p.reward_en, p.reward_ar,
      ${HOLD_SELECT}, g.id AS gift_id, g.name_en, g.name_ar, g.gift_json
    ${won ? ", (SELECT undone_at FROM loyalty_events WHERE id>=? AND id<?) AS undone" : ""}
    FROM slug_registry s JOIN business_pages bp ON bp.id=s.page_id JOIN businesses b ON b.id=bp.business_id
    LEFT JOIN loyalty_cards c ON c.business_id=bp.business_id AND c.${key ? "phone_key" : "id"}=?
    LEFT JOIN loyalty_programs p ON p.business_id=bp.business_id LEFT JOIN loyalty_gifts g ON g.id=substr(c.ready_gifts,1,8)
    WHERE s.slug=? LIMIT 1`).bind(...(won ? [won.eventFrom, won.eventTo] : []), key ?? won!.cardId, slug).first<CardRow>();
  const signed = Boolean(card && won && await winCodeSigned(secret, card.business_id, code!));
  if (!card || !(key ? await cardTokenValid(secret, card.business_id, token!, ["card", "view"]) : signed)) return { state: "none" };
  const told = (view: GuestCard, works = false) => won ? { ...view, code: works } : view;
  // Loyalty is tier 4 (domain/entitlements.ts): below it the card reads as off.
  if (card.enabled !== 1 || !card.stamps_needed || !tierHasFeature(card.plan_tier, "loyalty")) return told({ state: "off" });
  if (card.stamps === null || (!key && card.undone)) return told({ state: "pending" });
  // The card's own number until its next stamp (loyalty-target.ts).
  const needed = cardTarget(card, card.stamps_needed), rewardsReady = Math.floor(card.stamps / needed);
  const works = signed && !card.undone && card.id === won!.cardId && rewardsReady > 0 && won!.used === usedMark(card.rewards_redeemed ?? 0);
  const held = rewardsReady > 0 && heldBy(card, now) !== null, earned = rewardsReady > 0 ? giftOfRow({ ...card, id: card.gift_id }) : null;
  const gift = menu && works && earned && earned.gift.kind !== "text" ? await giftForPage(db, slug, earned.gift) : null;
  return told({ state: "card", stamps: card.stamps % needed, stampsNeeded: needed, rewardsReady, rewardEn: earned?.en ?? card.reward_en ?? "", rewardAr: earned?.ar ?? card.reward_ar ?? "",
    ...(held ? { held: true as const } : {}), ...(gift ? { gift } : {}) }, works);
}

/** The gift with the item ids of this page's live menu, or null when the menu has nothing it can work on. */
async function giftForPage(db: D1Database, slug: string, gift: SavedGift): Promise<MenuGift | null> {
  const row = await db.prepare(`SELECT json_extract(pub.snapshot_json,'$.catalog.products') AS products,json_extract(pub.snapshot_json,'$.catalog.categories') AS categories
    FROM slug_registry s JOIN business_pages bp ON bp.id=s.page_id JOIN page_publications pub ON pub.id=bp.published_publication_id WHERE s.slug=?`).bind(slug).first<{ products: string | null; categories: string | null }>();
  return row?.products ? giftOnMenu(gift, { products: JSON.parse(row.products) as GiftMenu["products"], categories: JSON.parse(row.categories ?? "[]") as GiftMenu["categories"] }) : null;
}

/** What the free-item page (`/b/<slug>/free`) shows before it reads the guest's token: business-level facts only. */
export type FreeItemPage = { businessName: string; language: "en" | "ar"; logo: ProfileImage | null; cover: ProfileImage | null;
  mediaBasePath: string | undefined; primary: string | null; secondary: string | null };

type FreePageRow = { name: string | null; business: string; language: string | null; page_language: string; logo: string | null; cover: string | null;
  media: string | null; primary_color: string | null; secondary_color: string | null };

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
 * The live page's name, logo, cover and colours from its published snapshot (as the public page shows them). The reward's
 * wording is not here: the page reads it from the card call, so the page only changes when the publication does. One D1
 * read; the snapshot's fields are picked in SQL so the catalog is not parsed.
 * Null when the slug names no live page (unpublishedToo: the local demo page, which is shown unpublished).
 */
export async function freeItemPage(db: D1Database, slug: string, unpublishedToo = false): Promise<FreeItemPage | null> {
  const row = await db.prepare(`SELECT json_extract(pub.snapshot_json,'$.profile.businessName') AS name, b.name AS business,
      json_extract(pub.snapshot_json,'$.profile.language') AS language, bp.language AS page_language,
      json_extract(pub.snapshot_json,'$.profile.logo') AS logo, json_extract(pub.snapshot_json,'$.profile.cover') AS cover,
      json_extract(pub.snapshot_json,'$.profile.mediaBasePath') AS media,
      json_extract(pub.snapshot_json,'$.presentation.palette.primary') AS primary_color,
      json_extract(pub.snapshot_json,'$.presentation.palette.secondary') AS secondary_color
    FROM slug_registry s JOIN business_pages bp ON bp.id=s.page_id JOIN businesses b ON b.id=bp.business_id
    LEFT JOIN page_publications pub ON pub.id=bp.published_publication_id
    WHERE s.slug=? AND b.status='active' AND bp.availability_state='available' AND bp.deleted_at IS NULL AND (pub.id IS NOT NULL OR ?=1) LIMIT 1`).bind(slug, unpublishedToo ? 1 : 0).first<FreePageRow>();
  if (!row) return null;
  const language = row.language === "ar" || row.language === "en" ? row.language : row.page_language === "ar" ? "ar" : "en";
  return { businessName: (typeof row.name === "string" && row.name.trim()) || row.business, language, logo: imageOf(row.logo), cover: imageOf(row.cover),
    mediaBasePath: typeof row.media === "string" && /^\/[A-Za-z0-9/_-]*$/.test(row.media) ? row.media : undefined,
    primary: hexColor(row.primary_color), secondary: hexColor(row.secondary_color) };
}
