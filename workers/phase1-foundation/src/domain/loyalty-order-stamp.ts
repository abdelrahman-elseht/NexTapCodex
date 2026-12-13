// The one-tap stamp for an order with one guest's number (no group guests): the same rules as stampOrder plus stampCard
// (claim the order once, program on, gap between stamps, the cashier's daily cap, one stamp per idempotency key, the
// order marked done), done in two D1 round trips instead of about eleven. The rules that guard the card are written into
// the second batch's statements, so two taps at once still give one stamp; refusals cost a few extra reads.
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { localDay, PROGRAM_SELECT, programFromRow, type LoyaltyCardView, type LoyaltyProgram, type ProgramRow, type StampActor } from "./loyalty";
import { cardToken } from "./loyalty-keys";
import { lab, labStub, uuidv7 } from "../costlab/hook";

type ClaimRow = { phone_key: string; phone_last3: string; first_name: string | null; stamped_at: string | null };
type CardRow = { id: string; phone_last3: string; first_name: string | null; stamps: number; rewards_redeemed: number; last_stamp_at: string | null };

const CARD_SELECT = "SELECT id,phone_last3,first_name,stamps,rewards_redeemed,last_stamp_at FROM loyalty_cards WHERE business_id=? AND phone_key=?";
// The card's latest stamp that can still be undone (no free item given after it), as loyalty.ts view() reads it.
const LAST_UNDOABLE = `SELECT e.id FROM loyalty_events e JOIN loyalty_cards c ON c.id=e.card_id WHERE c.business_id=? AND c.phone_key=?
  AND e.kind='stamp' AND e.undone_at IS NULL AND e.created_at>=?
  AND NOT EXISTS (SELECT 1 FROM loyalty_events r WHERE r.card_id=e.card_id AND r.kind='redeem' AND r.created_at>=e.created_at)
  ORDER BY e.created_at DESC LIMIT 1`;

function cardView(card: CardRow, program: LoyaltyProgram, lastStampEventId: string | null, now: Date): LoyaltyCardView {
  const next = card.last_stamp_at && program.cooldownMinutes > 0 ? new Date(Date.parse(card.last_stamp_at) + program.cooldownMinutes * 60_000) : null;
  return { last3: card.phone_last3, firstName: card.first_name, stamps: card.stamps, stampsNeeded: program.stampsNeeded,
    rewardsReady: Math.floor(card.stamps / program.stampsNeeded), rewardsRedeemed: card.rewards_redeemed,
    nextStampAt: next && next > now ? next.toISOString() : null, lastStampEventId };
}

async function viewOf(db: D1Database, businessId: string, key: string, card: CardRow, program: LoyaltyProgram, now: Date): Promise<LoyaltyCardView> {
  const last = await db.prepare(LAST_UNDOABLE).bind(businessId, key, new Date(now.getTime() - program.undoMinutes * 60_000).toISOString()).first<{ id: string }>();
  return cardView(card, program, last?.id ?? null, now);
}

export type OrderStampResult = { card: LoyaltyCardView; last3: string; shareToken: string; rewardEn: string; rewardAr: string; groupStamped: number };

/**
 * Stamps one order's guest. `since` is the oldest claim that can still be stamped (ORDER_STAMP_HOURS). Errors are the
 * same as stampOrder's: order_not_found, already_stamped, loyalty_off, too_soon, cashier_daily_cap.
 */
export async function stampSingleOrder(db: D1Database, secret: string, actor: StampActor, orderId: string, idempotencyKey: string, now: Date, since: string): Promise<OrderStampResult> {
  if (lab.ns) return labStampSingleOrder(db, secret, actor, orderId, idempotencyKey, now, since);
  const at = now.toISOString();
  const claimKey = "(SELECT phone_key FROM loyalty_order_claims WHERE order_id=? AND business_id=? AND page_id=?)";
  // Round trip 1: take the order (one write, so a second tap at once finds it taken), and read what the rules need.
  const [claimed, programRead, pageRead, cardRead] = await db.batch([
    db.prepare(`UPDATE loyalty_order_claims SET stamped_at=? WHERE order_id=? AND business_id=? AND page_id=? AND created_at>=?
      AND stamped_at IS NULL RETURNING phone_key,phone_last3,first_name,stamped_at`).bind(at, orderId, actor.businessId, actor.pageId, since),
    db.prepare(PROGRAM_SELECT).bind(actor.businessId),
    db.prepare("SELECT timezone FROM business_pages WHERE id=?").bind(actor.pageId),
    db.prepare(`SELECT id,phone_last3,first_name,stamps,rewards_redeemed,last_stamp_at FROM loyalty_cards WHERE business_id=? AND phone_key=${claimKey}`)
      .bind(actor.businessId, orderId, actor.businessId, actor.pageId),
  ]);
  const claim = (claimed?.results?.[0] as ClaimRow | undefined) ?? null;
  if (!claim) {
    const known = await db.prepare("SELECT 1 AS ok FROM loyalty_order_claims WHERE order_id=? AND business_id=? AND page_id=? AND created_at>=?")
      .bind(orderId, actor.businessId, actor.pageId, since).first();
    throw known ? new DomainError("already_stamped", 409) : new DomainError("order_not_found", 404);
  }
  const handBack = () => db.prepare("UPDATE loyalty_order_claims SET stamped_at=NULL WHERE order_id=? AND stamped_at=?").bind(orderId, at).run();
  const program = programFromRow(programRead?.results?.[0] as ProgramRow | undefined);
  if (!program.enabled) { await handBack(); throw new DomainError("loyalty_off", 409); }
  const existing = (cardRead?.results?.[0] as CardRow | undefined) ?? null;
  const cutoff = new Date(now.getTime() - program.cooldownMinutes * 60_000).toISOString();
  if (existing?.last_stamp_at && program.cooldownMinutes > 0 && existing.last_stamp_at > cutoff) {
    await handBack();
    throw new DomainError("too_soon", 409, undefined, { card: await viewOf(db, actor.businessId, claim.phone_key, existing, program, now) });
  }
  const day = localDay(now, (pageRead?.results?.[0] as { timezone?: string } | undefined)?.timezone ?? "Africa/Cairo");
  const eventId = crypto.randomUUID();
  const key = claim.phone_key;
  const name = claim.first_name ?? null;
  // The cashier's daily cap, checked inside each write (owner app stamps have no cashier and no cap).
  const capOk = `(?1 IS NULL OR (SELECT COUNT(*) FROM loyalty_events WHERE business_id=?2 AND local_day=?3 AND cashier_id=?1 AND kind='stamp' AND undone_at IS NULL) < ?4)`;
  const capArgs = [actor.cashierId, actor.businessId, day, program.cashierDailyCap] as const;
  const written = "EXISTS (SELECT 1 FROM loyalty_events WHERE id=?)";
  // Round trip 2: the stamp, guarded as in stampCard, then the order's follow-ups only if the stamp was written, and the
  // claim handed back if it was not.
  const results = await db.batch([
    db.prepare(`INSERT INTO loyalty_cards (id,business_id,phone_key,phone_last3,first_name,stamps,rewards_redeemed,created_at,updated_at)
      SELECT ?5,?2,?6,?7,?8,0,0,?9,?9 WHERE ${capOk} ON CONFLICT(business_id,phone_key) DO NOTHING`)
      .bind(...capArgs, crypto.randomUUID(), key, claim.phone_last3, name, at),
    db.prepare(`UPDATE loyalty_cards SET stamps=stamps+1, last_stamp_at=?5, updated_at=?5, first_name=COALESCE(first_name,?6)
      WHERE business_id=?2 AND phone_key=?7 AND (last_stamp_at IS NULL OR ?8=0 OR last_stamp_at<=?9)
      AND NOT EXISTS (SELECT 1 FROM loyalty_events WHERE business_id=?2 AND idempotency_key=?10) AND ${capOk}`)
      .bind(...capArgs, at, name, key, program.cooldownMinutes, cutoff, idempotencyKey),
    db.prepare(`INSERT INTO loyalty_events (id,business_id,page_id,card_id,kind,cashier_id,cashier_name,idempotency_key,local_day,created_at)
      SELECT ?,?,?,id,'stamp',?,?,?,?,? FROM loyalty_cards WHERE business_id=? AND phone_key=? AND last_stamp_at=?
      AND NOT EXISTS (SELECT 1 FROM loyalty_events WHERE business_id=? AND idempotency_key=?)`)
      .bind(eventId, actor.businessId, actor.pageId, actor.cashierId, actor.cashierName, idempotencyKey, day, at, actor.businessId, key, at, actor.businessId, idempotencyKey),
    db.prepare(`UPDATE loyalty_order_claims SET stamped_at=NULL WHERE order_id=? AND stamped_at=? AND NOT ${written}`).bind(orderId, at, eventId),
    // no group guests were approved: any group claims on the order are closed with no stamp, so no later tap stamps them
    db.prepare(`UPDATE loyalty_group_claims SET stamped_at=? WHERE order_id=? AND stamped_at IS NULL AND ${written}`).bind(at, orderId, eventId),
    db.prepare(`UPDATE pager_order_guard SET state='done',closed_by=? WHERE id=? AND page_id=? AND state='waiting' AND ${written}`)
      .bind(actor.cashierName.slice(0, 40), orderId, actor.pageId, eventId),
    db.prepare(CARD_SELECT).bind(actor.businessId, key),
    db.prepare("SELECT id FROM loyalty_events WHERE id=?").bind(eventId),
    db.prepare(LAST_UNDOABLE).bind(actor.businessId, key, new Date(now.getTime() - program.undoMinutes * 60_000).toISOString()),
  ]);
  const card = (results[6]?.results?.[0] as CardRow | undefined) ?? null;
  if (card && results[7]?.results?.length) {
    const last = (results[8]?.results?.[0] as { id: string } | undefined)?.id ?? null;
    return { card: cardView(card, program, last, now), last3: claim.phone_last3, shareToken: await cardToken(secret, actor.businessId, key),
      rewardEn: program.rewardEn, rewardAr: program.rewardAr, groupStamped: 0 };
  }
  // Not stamped; the claim was handed back above. Find out why, with the same answers stampCard gives. A stamp already
  // given with this key (a retry) answers with that stamp, and the order stays taken.
  const replay = await db.prepare(`SELECT e.id FROM loyalty_events e JOIN loyalty_cards c ON c.id=e.card_id
    WHERE e.business_id=? AND e.idempotency_key=? AND e.kind='stamp' AND c.phone_key=?`).bind(actor.businessId, idempotencyKey, key).first<{ id: string }>();
  if (replay && card) {
    await db.prepare("UPDATE loyalty_order_claims SET stamped_at=? WHERE order_id=? AND stamped_at IS NULL").bind(at, orderId).run();
    return { card: await viewOf(db, actor.businessId, key, card, program, now), last3: claim.phone_last3, shareToken: await cardToken(secret, actor.businessId, key),
      rewardEn: program.rewardEn, rewardAr: program.rewardAr, groupStamped: 0 };
  }
  if (actor.cashierId) {
    const given = await db.prepare("SELECT COUNT(*) AS n FROM loyalty_events WHERE business_id=? AND local_day=? AND cashier_id=? AND kind='stamp' AND undone_at IS NULL")
      .bind(actor.businessId, day, actor.cashierId).first<{ n: number }>();
    if ((given?.n ?? 0) >= program.cashierDailyCap) throw new DomainError("cashier_daily_cap", 409, undefined, { cap: program.cashierDailyCap });
  }
  if (!card) throw new DomainError("too_soon", 409);
  throw new DomainError("too_soon", 409, undefined, { card: await viewOf(db, actor.businessId, key, card, program, now) });
}

/**
 * Cost lab only: the same stamp with the claim and the order's state in the page's Durable Object (costlab/guard-object.ts).
 * The object takes the claim and closes the order in one write while D1 reads the program; D1 then writes only the card and
 * the event (a time-ordered id). Refusals hand the claim back and answer too_soon or the cap without the detailed card.
 */
async function labStampSingleOrder(db: D1Database, secret: string, actor: StampActor, orderId: string, idempotencyKey: string, now: Date, since: string): Promise<OrderStampResult> {
  const at = now.toISOString();
  const stub = labStub(actor.pageId);
  const [taken, reads] = await Promise.all([
    stub.takeClaim(orderId, Date.parse(since), at, actor.cashierName),
    db.batch([db.prepare(PROGRAM_SELECT).bind(actor.businessId), db.prepare("SELECT timezone FROM business_pages WHERE id=?").bind(actor.pageId)]),
  ]);
  if (taken === "known") throw new DomainError("already_stamped", 409);
  if (!taken) throw new DomainError("order_not_found", 404);
  const handBack = () => stub.handBack(orderId, at, taken.prevState);
  const program = programFromRow(reads[0]?.results?.[0] as ProgramRow | undefined);
  if (!program.enabled) { await handBack(); throw new DomainError("loyalty_off", 409); }
  const cutoff = new Date(now.getTime() - program.cooldownMinutes * 60_000).toISOString();
  const day = localDay(now, (reads[1]?.results?.[0] as { timezone?: string } | undefined)?.timezone ?? "Africa/Cairo");
  const eventId = uuidv7(now.getTime());
  const { phoneKey: key, last3, firstName: name } = taken.claim;
  const capOk = `(?1 IS NULL OR (SELECT COUNT(*) FROM loyalty_events WHERE business_id=?2 AND local_day=?3 AND cashier_id=?1 AND kind='stamp' AND undone_at IS NULL) < ?4)`;
  const capArgs = [actor.cashierId, actor.businessId, day, program.cashierDailyCap] as const;
  const results = await db.batch([
    db.prepare(`INSERT INTO loyalty_cards (id,business_id,phone_key,phone_last3,first_name,stamps,rewards_redeemed,created_at,updated_at)
      SELECT ?5,?2,?6,?7,?8,0,0,?9,?9 WHERE ${capOk} ON CONFLICT(business_id,phone_key) DO NOTHING`)
      .bind(...capArgs, crypto.randomUUID(), key, last3, name, at),
    db.prepare(`UPDATE loyalty_cards SET stamps=stamps+1, last_stamp_at=?5, updated_at=?5, first_name=COALESCE(first_name,?6)
      WHERE business_id=?2 AND phone_key=?7 AND (last_stamp_at IS NULL OR ?8=0 OR last_stamp_at<=?9)
      AND NOT EXISTS (SELECT 1 FROM loyalty_events WHERE business_id=?2 AND idempotency_key=?10) AND ${capOk}`)
      .bind(...capArgs, at, name, key, program.cooldownMinutes, cutoff, idempotencyKey),
    db.prepare(`INSERT INTO loyalty_events (id,business_id,page_id,card_id,kind,cashier_id,cashier_name,idempotency_key,local_day,created_at)
      SELECT ?,?,?,id,'stamp',?,?,?,?,? FROM loyalty_cards WHERE business_id=? AND phone_key=? AND last_stamp_at=?
      AND NOT EXISTS (SELECT 1 FROM loyalty_events WHERE business_id=? AND idempotency_key=?)`)
      .bind(eventId, actor.businessId, actor.pageId, actor.cashierId, actor.cashierName, idempotencyKey, day, at, actor.businessId, key, at, actor.businessId, idempotencyKey),
    db.prepare(CARD_SELECT).bind(actor.businessId, key),
    db.prepare("SELECT id FROM loyalty_events WHERE id=?").bind(eventId),
    db.prepare(LAST_UNDOABLE).bind(actor.businessId, key, new Date(now.getTime() - program.undoMinutes * 60_000).toISOString()),
  ]);
  const card = (results[3]?.results?.[0] as CardRow | undefined) ?? null;
  if (card && results[4]?.results?.length) {
    const last = (results[5]?.results?.[0] as { id: string } | undefined)?.id ?? null;
    return { card: cardView(card, program, last, now), last3, shareToken: await cardToken(secret, actor.businessId, key),
      rewardEn: program.rewardEn, rewardAr: program.rewardAr, groupStamped: 0 };
  }
  await handBack();
  throw new DomainError("too_soon", 409);
}
