// The one-tap stamp for an order with one guest's number (no group guests): the same rules as stampOrder plus stampCard
// (claim the order once, program on, gap between stamps, the cashier's daily cap, one stamp per idempotency key, the
// order marked done), done in two D1 round trips instead of about eleven, between taking the order's claim and closing the
// order in the page's order book (domain/order-book.ts). The rules that guard the card are written into the second
// batch's statements, so two taps at once still give one stamp; refusals cost a few extra reads.
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { localDay, PROGRAM_SELECT, programFromRow, type LoyaltyCardView, type LoyaltyProgram, type ProgramRow, type StampActor } from "./loyalty";
import { addToDaily, flagIfFrequent, givenTodaySql, stampMark, stampMarksSet } from "./loyalty-history";
import { stampGifts } from "./loyalty-gift-list";
import { cardTarget, stampCountSet } from "./loyalty-target";
import { requireMinimum } from "./loyalty-minimum";
import { shareCode, stampNote } from "./loyalty-win";
import type { OrderBookApi, TakeClaimResult } from "./order-book";

type CardRow = { id: string; phone_last3: string; first_name: string | null; stamps: number; rewards_redeemed: number; last_stamp_at: string | null; stamps_target: number | null };

const CARD_SELECT = "SELECT id,phone_last3,first_name,stamps,rewards_redeemed,last_stamp_at,stamps_target FROM loyalty_cards WHERE business_id=? AND phone_key=?";
// The card's latest stamp that can still be undone (no free item given after it), as loyalty.ts view() reads it.
const LAST_UNDOABLE = `SELECT e.id FROM loyalty_events e JOIN loyalty_cards c ON c.id=e.card_id WHERE c.business_id=? AND c.phone_key=?
  AND e.kind='stamp' AND e.undone_at IS NULL AND e.created_at>=?
  AND NOT EXISTS (SELECT 1 FROM loyalty_events r WHERE r.card_id=e.card_id AND r.kind='redeem' AND r.undone_at IS NULL AND r.created_at>=e.created_at)
  ORDER BY e.created_at DESC LIMIT 1`;

function cardView(card: CardRow, program: LoyaltyProgram, lastStampEventId: string | null, now: Date): LoyaltyCardView {
  const next = card.last_stamp_at && program.cooldownMinutes > 0 ? new Date(Date.parse(card.last_stamp_at) + program.cooldownMinutes * 60_000) : null;
  return { last3: card.phone_last3, firstName: card.first_name, stamps: card.stamps, stampsNeeded: cardTarget(card, program.stampsNeeded),
    rewardsReady: Math.floor(card.stamps / cardTarget(card, program.stampsNeeded)), rewardsRedeemed: card.rewards_redeemed,
    nextStampAt: next && next > now ? next.toISOString() : null, lastStampEventId };
}

async function viewOf(db: D1Database, businessId: string, key: string, card: CardRow, program: LoyaltyProgram, now: Date): Promise<LoyaltyCardView> {
  const last = await db.prepare(LAST_UNDOABLE).bind(businessId, key, new Date(now.getTime() - program.undoMinutes * 60_000).toISOString()).first<{ id: string }>();
  return cardView(card, program, last?.id ?? null, now);
}

/** Why an order could not be taken for a stamp (domain/order-book.ts takeClaim): stamped already, cancelled by the guest
 * (the cancel removed its claims), or unknown or too old. */
export function stampRefusal(reason: "already_stamped" | "order_cancelled" | "order_not_found" | "no_number"): DomainError {
  return reason === "order_not_found" ? new DomainError(reason, 404) : new DomainError(reason, 409);
}

/** eventId: the stamp, so staff can undo exactly that one (loyalty-confirm.ts undoOrderStamp). pageSlug: the page's address for
 * the answer's card link when it was read with the rules (null: no live page of this business); never sent to the app. */
export type OrderStampResult = { card: LoyaltyCardView; eventId: string; last3: string; shareToken: string; rewardEn: string; rewardAr: string; groupStamped: number; pageSlug?: string | null };

/**
 * Stamps one order's guest. `sinceMs` is the oldest order that can still be stamped (ORDER_STAMP_HOURS). Errors are the
 * same as stampOrder's: order_not_found, already_stamped, loyalty_off, too_soon, cashier_daily_cap. `taken`: the claim, when
 * Confirm took it already at `now` (loyalty-confirm.ts).
 */
export async function stampSingleOrder(db: D1Database, orders: OrderBookApi, secret: string, actor: StampActor, orderId: string, idempotencyKey: string,
  now: Date, sinceMs: number, meetsMinimum = false, claimed?: TakeClaimResult): Promise<OrderStampResult> {
  const at = now.toISOString();
  // Take the order (one write in the page's order book, so a second tap at once finds it taken).
  const taken = claimed ?? await orders.takeClaim(orderId, sinceMs, at);
  if ("refused" in taken) throw stampRefusal(taken.refused);
  const claim = { phone_key: taken.claim.key, phone_last3: taken.claim.last3, first_name: taken.claim.firstName };
  // Round trip 1: what the rules need.
  const [programRead, pageRead, cardRead] = await db.batch([
    db.prepare(PROGRAM_SELECT).bind(actor.businessId),
    // with the page's address for the card link (public-page-url.ts publicPageUrl's own conditions), so it costs no call
    db.prepare("SELECT timezone,CASE WHEN business_id=? AND deleted_at IS NULL THEN slug END AS slug FROM business_pages WHERE id=?").bind(actor.businessId, actor.pageId),
    db.prepare(CARD_SELECT).bind(actor.businessId, claim.phone_key),
  ]);
  const handBack = () => orders.handBack(orderId, at);
  const program = programFromRow(programRead?.results?.[0] as ProgramRow | undefined);
  if (!program.enabled) { await handBack(); throw new DomainError("loyalty_off", 409); }
  // the owner's minimum: the order's own total when it had a server price, else staff's word (loyalty-minimum.ts)
  try { requireMinimum(program, taken.totalMinor, meetsMinimum); } catch (error) { await handBack(); throw error; }
  const existing = (cardRead?.results?.[0] as CardRow | undefined) ?? null;
  const cutoff = new Date(now.getTime() - program.cooldownMinutes * 60_000).toISOString();
  if (existing?.last_stamp_at && program.cooldownMinutes > 0 && existing.last_stamp_at > cutoff) {
    await handBack();
    throw new DomainError("too_soon", 409, undefined, { card: await viewOf(db, actor.businessId, claim.phone_key, existing, program, now) });
  }
  const page = pageRead?.results?.[0] as { timezone?: string; slug: string | null } | undefined, pageSlug = page?.slug ?? null;
  const day = localDay(now, page?.timezone ?? "Africa/Cairo");
  const eventId = crypto.randomUUID();
  const key = claim.phone_key;
  const name = claim.first_name ?? null;
  // The cashier's daily cap, checked inside each write (owner app stamps have no cashier and no cap).
  // ?13 is the cashier's name in both statements that use it.
  const capOk = `(?1 IS NULL OR ${givenTodaySql("?2", "?3", "?13")} < ?4)`;
  const capArgs = [actor.cashierId, actor.businessId, day, program.cashierDailyCap] as const;
  // Round trip 2: the stamp, guarded as in stampCard, then the order's follow-ups only if the stamp was written, and the
  // claim handed back if it was not.
  const results = await db.batch([
    db.prepare(`INSERT INTO loyalty_cards (id,business_id,phone_key,phone_last3,first_name,stamps,rewards_redeemed,created_at,updated_at)
      SELECT ?5,?2,?6,?7,?8,0,0,?9,?9 WHERE ${capOk} ON CONFLICT(business_id,phone_key) DO NOTHING`)
      .bind(...capArgs, crypto.randomUUID(), key, claim.phone_last3, name, at, null, null, null, actor.cashierName),
    db.prepare(`UPDATE loyalty_cards SET ${stampCountSet("?12")}, ${stampGifts("?12")}, last_stamp_at=?5, updated_at=?5, first_name=COALESCE(first_name,?6), ${stampMarksSet("?11", "?12", "?13")}
      WHERE business_id=?2 AND phone_key=?7 AND (last_stamp_at IS NULL OR ?8=0 OR last_stamp_at<=?9)
      AND NOT EXISTS (SELECT 1 FROM loyalty_events WHERE business_id=?2 AND idempotency_key=?10) AND ${capOk}`)
      .bind(...capArgs, at, name, key, program.cooldownMinutes, cutoff, idempotencyKey, stampMark(now), program.stampsNeeded, actor.cashierName),
    db.prepare(`INSERT INTO loyalty_events (id,business_id,page_id,card_id,kind,cashier_id,cashier_name,idempotency_key,local_day,created_at)
      SELECT ?,?,?,id,'stamp',?,?,?,?,? FROM loyalty_cards WHERE business_id=? AND phone_key=? AND last_stamp_at=?
      AND NOT EXISTS (SELECT 1 FROM loyalty_events WHERE business_id=? AND idempotency_key=?)`)
      .bind(eventId, actor.businessId, actor.pageId, actor.cashierId, actor.cashierName, idempotencyKey, day, at, actor.businessId, key, at, actor.businessId, idempotencyKey),
    db.prepare(CARD_SELECT).bind(actor.businessId, key),
    db.prepare("SELECT id FROM loyalty_events WHERE id=?").bind(eventId),
    db.prepare(LAST_UNDOABLE).bind(actor.businessId, key, new Date(now.getTime() - program.undoMinutes * 60_000).toISOString()),
    // The day's totals and a flag for too many stamps, only if the event above was written (loyalty-history.ts).
    addToDaily(db, [eventId], "stamps"),
    flagIfFrequent(db, eventId, now),
  ]);
  const card = (results[3]?.results?.[0] as CardRow | undefined) ?? null;
  if (card && results[4]?.results?.length) {
    const last = (results[5]?.results?.[0] as { id: string } | undefined)?.id ?? null;
    // Stamped: the order is done, its group guests' claims go (no group was asked) and the guest's page can read the
    // count, in one write.
    const view = cardView(card, program, last, now);
    const readyBefore = existing ? Math.floor(existing.stamps / cardTarget(existing, program.stampsNeeded)) : 0;
    await orders.finishStamp(orderId, actor.cashierName, now.getTime(),
      await stampNote(secret, actor.businessId, { card: view, cardId: card.id, eventId, readyBefore, giftCard: taken.giftCard, program }));
    return { card: view, eventId, last3: claim.phone_last3, shareToken: await shareCode(secret, actor.businessId, key),
      rewardEn: program.rewardEn, rewardAr: program.rewardAr, groupStamped: 0, pageSlug };
  }
  // Not stamped. Find out why, with the same answers stampCard gives. A stamp already given with this key (a retry)
  // answers with that stamp, and the order stays taken; otherwise the claim goes back.
  const replay = await db.prepare(`SELECT e.id FROM loyalty_events e JOIN loyalty_cards c ON c.id=e.card_id
    WHERE e.business_id=? AND e.idempotency_key=? AND e.kind='stamp' AND c.phone_key=?`).bind(actor.businessId, idempotencyKey, key).first<{ id: string }>();
  // (its note may be missing on the order's row, when the first try stopped before finishStamp: the guest's page then reads
  // the count at its next cart visit)
  if (replay && card) {
    const view = await viewOf(db, actor.businessId, key, card, program, now);
    return { card: view, eventId: replay.id, last3: claim.phone_last3, shareToken: await shareCode(secret, actor.businessId, key),
      rewardEn: program.rewardEn, rewardAr: program.rewardAr, groupStamped: 0, pageSlug };
  }
  await handBack();
  if (actor.cashierId) {
    const given = await db.prepare(`SELECT ${givenTodaySql("?", "?", "?")} AS n`).bind(actor.businessId, day, actor.cashierName).first<{ n: number }>();
    if ((given?.n ?? 0) >= program.cashierDailyCap) throw new DomainError("cashier_daily_cap", 409, undefined, { cap: program.cashierDailyCap });
  }
  if (!card) throw new DomainError("too_soon", 409);
  throw new DomainError("too_soon", 409, undefined, { card: await viewOf(db, actor.businessId, key, card, program, now) });
}
