// Owns the loyalty program and cards: settings, looking a card up by phone, stamping, undoing the last stamp, giving the
// free item, renaming, removing a guest, the owner's daily view and the event cleanup. Cards are per business (any branch
// stamps the same card). Phone keys come from loyalty-keys.ts; cashier identity from counter.ts; the daily totals, reward
// claims, flags and round dates each batch also writes from loyalty-history.ts.
import type { D1Database } from "@cloudflare/workers-types";
import { requireMinimum } from "./loyalty-minimum";
import { DomainError } from "./errors";
import { pruneOldest } from "./prune-oldest";
import { cardTarget, cardTargetSql, stampCountSet } from "./loyalty-target";
import { addToDaily, claimFromEvent, EVENT_RETENTION_DAYS, flagIfFrequent, givenTodaySql, historySummary, keepNewest, keyTooOld, pruneHistory, stampMark, stampMarksSet,
  undoInDaily } from "./loyalty-history";

export { EVENT_RETENTION_DAYS };
export type { LoyaltyCashierTotal, LoyaltyDay } from "./loyalty-history";

export type LoyaltyProgram = { enabled: boolean; stampsNeeded: number; rewardEn: string; rewardAr: string; cooldownMinutes: number; cashierDailyCap: number; undoMinutes: number;
  /** The line under the optional number at checkout: built from the program, the owner's own text (lineEn, lineAr), or none. */
  lineMode: "default" | "custom" | "off"; lineEn: string; lineAr: string;
  /** A group order (guests' items sent by QR to one phone): "owner" stamps only the guest who placed it, "members" also
   * stamps each guest in the group who added a number (loyalty-guest.ts groupMembersJson). */
  groupStamps: "owner" | "members";
  /** The smallest order that earns a stamp, in minor units of the page's currency; 0 is off (domain/loyalty-minimum.ts). */
  minOrderMinor: number };
export type LoyaltyCardView = { last3: string; firstName: string | null; stamps: number; stampsNeeded: number; rewardsReady: number;
  rewardsRedeemed: number; nextStampAt: string | null; lastStampEventId: string | null };
/** cashierId is null for a stamp from the owner app (no cashier signed in): the per-cashier daily cap does not apply. */
export type StampActor = { businessId: string; pageId: string; cashierId: string | null; cashierName: string };

export const defaultProgram: LoyaltyProgram = { enabled: false, stampsNeeded: 8, rewardEn: "A free drink", rewardAr: "مشروب مجاني", cooldownMinutes: 30, cashierDailyCap: 200, undoMinutes: 10,
  lineMode: "default", lineEn: "", lineAr: "", groupStamps: "owner", minOrderMinor: 0 };
/** Default minutes a stamp can be undone (the owner sets 1 to 120, migration 0036). */
export const UNDO_MINUTES = 10;

export type ProgramRow = { enabled: number; stamps_needed: number; reward_en: string; reward_ar: string; cooldown_minutes: number; cashier_daily_cap: number; undo_minutes: number;
  phone_line_mode: LoyaltyProgram["lineMode"]; phone_line_en: string; phone_line_ar: string; group_stamps: LoyaltyProgram["groupStamps"];
  min_order_minor: number | null };
type CardRow = { id: string; phone_last3: string; first_name: string | null; stamps: number; rewards_redeemed: number; last_stamp_at: string | null; stamps_target: number | null };

/** The program row's SELECT, shared with batched reads (loyalty-order-stamp.ts); read it with programFromRow. */
export const PROGRAM_SELECT = "SELECT enabled,stamps_needed,reward_en,reward_ar,cooldown_minutes,cashier_daily_cap,undo_minutes,phone_line_mode,phone_line_en,phone_line_ar,group_stamps,min_order_minor FROM loyalty_programs WHERE business_id=?";

export async function getProgram(db: D1Database, businessId: string): Promise<LoyaltyProgram> {
  return programFromRow(await db.prepare(PROGRAM_SELECT).bind(businessId).first<ProgramRow>());
}

export function programFromRow(row: ProgramRow | null | undefined): LoyaltyProgram {
  return row ? { enabled: row.enabled === 1, stampsNeeded: row.stamps_needed, rewardEn: row.reward_en, rewardAr: row.reward_ar,
    cooldownMinutes: row.cooldown_minutes, cashierDailyCap: row.cashier_daily_cap, undoMinutes: row.undo_minutes,
    lineMode: row.phone_line_mode, lineEn: row.phone_line_en, lineAr: row.phone_line_ar, groupStamps: row.group_stamps === "members" ? "members" : "owner",
    minOrderMinor: Number(row.min_order_minor ?? 0) } : { ...defaultProgram };
}

/** Who changed the program, for its audit row: the owner, or a collaborator holding loyalty:manage (owner, Dec 19). */
export type ProgramAuditActor = { identityId: string; role: "owner" | "collaborator" };

/** Saves the program. With `audit`, the save and an audit row naming who changed what (before and after of each changed
 *  setting, no guest data) commit together; a save that changes nothing writes no audit row. */
export async function saveProgram(db: D1Database, businessId: string, program: LoyaltyProgram, now: string,
  audit?: { actor: ProgramAuditActor; before: LoyaltyProgram }): Promise<void> {
  const save = db.prepare(`INSERT INTO loyalty_programs (business_id,enabled,stamps_needed,reward_en,reward_ar,cooldown_minutes,cashier_daily_cap,undo_minutes,phone_line_mode,phone_line_en,phone_line_ar,group_stamps,min_order_minor,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(business_id) DO UPDATE SET enabled=excluded.enabled, stamps_needed=excluded.stamps_needed,
    reward_en=excluded.reward_en, reward_ar=excluded.reward_ar, cooldown_minutes=excluded.cooldown_minutes,
    cashier_daily_cap=excluded.cashier_daily_cap, undo_minutes=excluded.undo_minutes, phone_line_mode=excluded.phone_line_mode,
    phone_line_en=excluded.phone_line_en, phone_line_ar=excluded.phone_line_ar, group_stamps=excluded.group_stamps, min_order_minor=excluded.min_order_minor,
    updated_at=excluded.updated_at`)
    .bind(businessId, program.enabled ? 1 : 0, program.stampsNeeded, program.rewardEn, program.rewardAr, program.cooldownMinutes, program.cashierDailyCap, program.undoMinutes,
      program.lineMode, program.lineEn, program.lineAr, program.groupStamps === "members" ? "members" : "owner", program.minOrderMinor, now);
  const changed = audit ? (Object.keys(program) as Array<keyof LoyaltyProgram>).filter((key) => program[key] !== audit.before[key]) : [];
  if (!audit || changed.length === 0) { await save.run(); return; }
  const pick = (from: LoyaltyProgram) => Object.fromEntries(changed.map((key) => [key, from[key]]));
  await db.batch([save, db.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
    VALUES (?,?,'loyalty_program_changed',?,'loyalty_program',?,'succeeded',?,?)`)
    .bind(crypto.randomUUID(), audit.actor.identityId, businessId, businessId,
      JSON.stringify({ by: audit.actor.role, before: pick(audit.before), after: pick(program) }), now)]);
}

/** The branch's calendar day (YYYY-MM-DD) for a moment, so the owner's daily view matches the cafe's day. */
export function localDay(at: Date, timezone: string): string {
  try { return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at); }
  catch { return at.toISOString().slice(0, 10); }
}

export async function pageTimezone(db: D1Database, pageId: string): Promise<string> {
  const row = await db.prepare("SELECT timezone FROM business_pages WHERE id=?").bind(pageId).first<{ timezone: string }>();
  return row?.timezone ?? "Africa/Cairo";
}

async function cardRow(db: D1Database, businessId: string, key: string): Promise<CardRow | null> {
  return db.prepare(`SELECT id,phone_last3,first_name,stamps,rewards_redeemed,last_stamp_at,stamps_target FROM loyalty_cards WHERE business_id=? AND phone_key=?`)
    .bind(businessId, key).first<CardRow>();
}

async function view(db: D1Database, card: CardRow, program: LoyaltyProgram, now: Date): Promise<LoyaltyCardView> {
  const next = card.last_stamp_at && program.cooldownMinutes > 0 ? new Date(Date.parse(card.last_stamp_at) + program.cooldownMinutes * 60_000) : null;
  const last = await db.prepare(`SELECT id FROM loyalty_events WHERE card_id=? AND kind='stamp' AND undone_at IS NULL AND created_at>=?
    AND NOT EXISTS (SELECT 1 FROM loyalty_events r WHERE r.card_id=loyalty_events.card_id AND r.kind='redeem' AND r.created_at>=loyalty_events.created_at)
    ORDER BY created_at DESC LIMIT 1`).bind(card.id, new Date(now.getTime() - program.undoMinutes * 60_000).toISOString()).first<{ id: string }>();
  // The card's own number until its next stamp (loyalty-target.ts).
  const needed = cardTarget(card, program.stampsNeeded);
  return { last3: card.phone_last3, firstName: card.first_name, stamps: card.stamps, stampsNeeded: needed,
    rewardsReady: Math.floor(card.stamps / needed), rewardsRedeemed: card.rewards_redeemed,
    nextStampAt: next && next > now ? next.toISOString() : null, lastStampEventId: last?.id ?? null };
}

function requireEnabled(program: LoyaltyProgram) {
  if (!program.enabled) throw new DomainError("loyalty_off", 409);
}

export async function lookupCard(db: D1Database, businessId: string, key: string, now: Date): Promise<{ card: LoyaltyCardView | null; program: LoyaltyProgram }> {
  const program = await getProgram(db, businessId);
  requireEnabled(program);
  const card = await cardRow(db, businessId, key);
  return { card: card ? await view(db, card, program, now) : null, program };
}

/** Owner correction; the card update and its privacy-safe audit record commit together. */
export async function setStampCount(db: D1Database, input: { businessId: string; key: string; stamps: number; from?: number | undefined; actor: string; role?: "owner" | "collaborator" }, now: Date): Promise<{ before: number; after: number; rewardsReady: number }> {
  const program = await getProgram(db, input.businessId);
  const card = await cardRow(db, input.businessId, input.key);
  if (!card) throw new DomainError("card_not_found", 404);
  if (input.from !== undefined && input.from !== card.stamps) throw new DomainError("card_changed", 409);
  if (!Number.isInteger(input.stamps) || input.stamps < 0 || input.stamps > program.stampsNeeded * 10) throw new DomainError("invalid_stamps", 400);
  const at = now.toISOString();
  const auditId = crypto.randomUUID();
  const writes = await db.batch([
    // Stamps the owner adds have no date; lowering keeps the newest dates (loyalty-history.ts).
    db.prepare(`UPDATE loyalty_cards SET stamps=?1, round_marks=${keepNewest("round_marks", "?1")}, updated_at=?2, stamps_target=?5, stamps_from=NULL, target_from=NULL
      WHERE id=?3 AND stamps=?4`).bind(input.stamps, at, card.id, card.stamps, program.stampsNeeded),
    db.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      SELECT ?,?,'loyalty_stamp_count_corrected',?,'loyalty_card',?,'succeeded',?,? WHERE EXISTS (SELECT 1 FROM loyalty_cards WHERE id=? AND stamps=? AND updated_at=?)`)
      .bind(auditId, input.actor, input.businessId, card.id, JSON.stringify({ phone_last3: card.phone_last3, before: card.stamps, after: input.stamps, ...(input.role ? { by: input.role } : {}) }), at, card.id, input.stamps, at),
  ]);
  if ((writes[0]?.meta.changes ?? 0) !== 1 || (writes[1]?.meta.changes ?? 0) !== 1) throw new DomainError("card_changed", 409);
  return { before: card.stamps, after: input.stamps, rewardsReady: Math.floor(input.stamps / program.stampsNeeded) };
}

/**
 * Adds one stamp, creating the card on its first stamp. Refused while the card waits out the program's gap between
 * stamps and once this cashier reached today's cap. The same idempotency key returns the first result again. The checks
 * are repeated inside the write batch, so two phones stamping the same card at once give one stamp.
 */
/** `meetsMinimum`: staff confirmed the bill reached the program's minimum (a stamp by number has no order total).
 *  `minimumChecked`: the caller already checked the minimum on the order (loyalty-guest.ts stampOrder). */
export async function stampCard(db: D1Database, actor: StampActor, input: { key: string; last3: string; firstName?: string | null; idempotencyKey: string;
  meetsMinimum?: boolean; minimumChecked?: boolean }, now: Date): Promise<{ card: LoyaltyCardView; eventId: string; replayed: boolean; program: LoyaltyProgram;
  /** For the order's note (loyalty-win.ts): the card's id and the free items ready before this stamp. */ cardId?: string; readyBefore?: number }> {
  const findReplay = () => db.prepare(`SELECT e.id,e.card_id FROM loyalty_events e JOIN loyalty_cards c ON c.id=e.card_id
    WHERE e.business_id=? AND e.idempotency_key=? AND e.kind='stamp' AND c.phone_key=?`).bind(actor.businessId, input.idempotencyKey, input.key).first<{ id: string }>();
  // read together, as none needs another; what each refuses comes in the order below
  const [program, replay, timezone, existing] = await Promise.all([getProgram(db, actor.businessId), findReplay(), pageTimezone(db, actor.pageId), cardRow(db, actor.businessId, input.key)]);
  requireEnabled(program);
  if (replay) return { card: await view(db, (await cardRow(db, actor.businessId, input.key))!, program, now), eventId: replay.id, replayed: true, program };
  if (keyTooOld(input.idempotencyKey, now)) throw new DomainError("stamp_too_old", 409);
  if (!input.minimumChecked) requireMinimum(program, null, input.meetsMinimum);
  const day = localDay(now, timezone);
  // Counted from the day's totals (loyalty-history.ts), so the log needs no index for it.
  const given = actor.cashierId ? await db.prepare(`SELECT ${givenTodaySql("?", "?", "?")} AS n`).bind(actor.businessId, day, actor.cashierName).first<{ n: number }>() : null;
  if (actor.cashierId && (given?.n ?? 0) >= program.cashierDailyCap) throw new DomainError("cashier_daily_cap", 409, undefined, { cap: program.cashierDailyCap });
  const at = now.toISOString();
  const cutoff = new Date(now.getTime() - program.cooldownMinutes * 60_000).toISOString();
  if (existing?.last_stamp_at && program.cooldownMinutes > 0 && existing.last_stamp_at > cutoff) {
    throw new DomainError("too_soon", 409, undefined, { card: await view(db, existing, program, now) });
  }
  const eventId = crypto.randomUUID();
  const name = input.firstName === undefined ? null : input.firstName;
  await db.batch([
    db.prepare(`INSERT INTO loyalty_cards (id,business_id,phone_key,phone_last3,first_name,stamps,rewards_redeemed,created_at,updated_at)
      VALUES (?,?,?,?,?,0,0,?,?) ON CONFLICT(business_id,phone_key) DO NOTHING`).bind(crypto.randomUUID(), actor.businessId, input.key, input.last3, name, at, at),
    // The key is checked here too: with no gap between stamps, a retry racing its first send would otherwise add a
    // second stamp with no event of its own.
    db.prepare(`UPDATE loyalty_cards SET ${stampCountSet("?9")}, last_stamp_at=?1, updated_at=?1, first_name=COALESCE(first_name,?2), ${stampMarksSet("?8", "?9", "?10")}
      WHERE business_id=?3 AND phone_key=?4 AND (last_stamp_at IS NULL OR ?5=0 OR last_stamp_at<=?6)
      AND NOT EXISTS (SELECT 1 FROM loyalty_events WHERE business_id=?3 AND idempotency_key=?7)`)
      .bind(at, name, actor.businessId, input.key, program.cooldownMinutes, cutoff, input.idempotencyKey, stampMark(now), program.stampsNeeded, actor.cashierName),
    db.prepare(`INSERT INTO loyalty_events (id,business_id,page_id,card_id,kind,cashier_id,cashier_name,idempotency_key,local_day,created_at)
      SELECT ?,?,?,id,'stamp',?,?,?,?,? FROM loyalty_cards WHERE business_id=? AND phone_key=? AND last_stamp_at=?
      AND NOT EXISTS (SELECT 1 FROM loyalty_events WHERE business_id=? AND idempotency_key=?)`)
      .bind(eventId, actor.businessId, actor.pageId, actor.cashierId, actor.cashierName, input.idempotencyKey, day, at, actor.businessId, input.key, at, actor.businessId, input.idempotencyKey),
    addToDaily(db, [eventId], "stamps"),
    flagIfFrequent(db, eventId, now),
  ]);
  const [stamped, written] = await Promise.all([cardRow(db, actor.businessId, input.key), db.prepare("SELECT id FROM loyalty_events WHERE id=?").bind(eventId).first()]);
  const card = stamped!;
  if (!written) {
    // A retry that raced its first send: answer with the first send's stamp.
    const raced = await findReplay();
    if (raced) return { card: await view(db, card, program, now), eventId: raced.id, replayed: true, program };
    throw new DomainError("too_soon", 409, undefined, { card: await view(db, card, program, now) });
  }
  return { card: await view(db, card, program, now), eventId, replayed: false, program, cardId: card.id,
    readyBefore: existing ? Math.floor(existing.stamps / cardTarget(existing, program.stampsNeeded)) : 0 };
}

/** After a stamp's event was marked undone at `at`, in the same batch: its card as it was before that stamp, and the day's totals.
 * Shared by undoStamp and a staff cancel (order-staff-cancel.ts). */
export function undoneStampStatements(db: D1Database, eventId: string, at: string) {
  return [
    // A stamp that moved the card to a new stamps needed puts back the card as it was (loyalty-target.ts).
    db.prepare(`UPDATE loyalty_cards SET stamps=COALESCE(stamps_from, stamps-1), stamps_target=COALESCE(target_from, stamps_target), stamps_from=NULL, target_from=NULL,
      updated_at=?1, last_stamp_at=(SELECT MAX(created_at) FROM loyalty_events
      WHERE card_id=loyalty_cards.id AND kind='stamp' AND undone_at IS NULL), round_marks=${keepNewest("round_marks", "length(coalesce(round_marks,''))/5-1")},
      last_stamp_by=(SELECT cashier_name FROM loyalty_events WHERE card_id=loyalty_cards.id AND kind='stamp' AND undone_at IS NULL ORDER BY created_at DESC LIMIT 1)
      WHERE id=(SELECT card_id FROM loyalty_events WHERE id=?2 AND undone_at=?1) AND stamps>0`).bind(at, eventId),
    undoInDaily(db, eventId, at),
  ];
}

/** Takes back the card's latest stamp within the program's undo minutes, unless a free item was given after it. */
export async function undoStamp(db: D1Database, businessId: string, key: string, eventId: string, now: Date): Promise<LoyaltyCardView> {
  const program = await getProgram(db, businessId);
  const at = now.toISOString();
  const cutoff = new Date(now.getTime() - program.undoMinutes * 60_000).toISOString();
  await db.batch([
    db.prepare(`UPDATE loyalty_events SET undone_at=? WHERE id=? AND business_id=? AND kind='stamp' AND undone_at IS NULL AND created_at>=?
      AND card_id=(SELECT id FROM loyalty_cards WHERE business_id=? AND phone_key=?)
      AND NOT EXISTS (SELECT 1 FROM loyalty_events l WHERE l.card_id=loyalty_events.card_id AND l.id!=loyalty_events.id AND l.created_at>=loyalty_events.created_at
        AND (l.kind='redeem' OR l.undone_at IS NULL))`).bind(at, eventId, businessId, cutoff, businessId, key),
    ...undoneStampStatements(db, eventId, at),
  ]);
  const undone = await db.prepare("SELECT 1 AS ok FROM loyalty_events WHERE id=? AND undone_at=?").bind(eventId, at).first();
  if (!undone) throw new DomainError("undo_unavailable", 409);
  return view(db, (await cardRow(db, businessId, key))!, program, now);
}

/** Gives one free item. expectedRewardsRedeemed comes from the card the cashier confirmed, so a second tap does nothing. */
export async function redeemReward(db: D1Database, actor: StampActor, input: { key: string; expectedRewardsRedeemed: number; idempotencyKey: string }, now: Date): Promise<LoyaltyCardView> {
  const [program, card, timezone] = await Promise.all([getProgram(db, actor.businessId), cardRow(db, actor.businessId, input.key), pageTimezone(db, actor.pageId)]);
  requireEnabled(program);
  if (!card) throw new DomainError("card_not_found", 404);
  const at = now.toISOString();
  const day = localDay(now, timezone);
  const eventId = crypto.randomUUID();
  await db.batch([
    // The free item uses the oldest stamps, so their dates go and the newest stay.
    // A card still on an older stamps needed spends that number (loyalty-target.ts).
    db.prepare(`UPDATE loyalty_cards SET stamps=stamps-${cardTargetSql("?1")}, round_marks=${keepNewest("round_marks", `stamps-${cardTargetSql("?1")}`)}, rewards_redeemed=rewards_redeemed+1, updated_at=?2
      WHERE id=?3 AND stamps>=${cardTargetSql("?1")} AND rewards_redeemed=?4`).bind(program.stampsNeeded, at, card.id, input.expectedRewardsRedeemed),
    db.prepare(`INSERT INTO loyalty_events (id,business_id,page_id,card_id,kind,cashier_id,cashier_name,idempotency_key,local_day,created_at)
      SELECT ?,?,?,id,'redeem',?,?,?,?,? FROM loyalty_cards WHERE id=? AND rewards_redeemed=? AND updated_at=?
      AND NOT EXISTS (SELECT 1 FROM loyalty_events WHERE business_id=? AND idempotency_key=?)`)
      .bind(eventId, actor.businessId, actor.pageId, actor.cashierId, actor.cashierName, input.idempotencyKey, day, at, card.id,
        input.expectedRewardsRedeemed + 1, at, actor.businessId, input.idempotencyKey),
    addToDaily(db, [eventId], "rewards"),
    claimFromEvent(db, eventId),
  ]);
  const after = (await cardRow(db, actor.businessId, input.key))!;
  const done = await db.prepare("SELECT 1 AS ok FROM loyalty_events WHERE business_id=? AND idempotency_key=? AND kind='redeem'").bind(actor.businessId, input.idempotencyKey).first();
  if (!done) {
    const reason = after.rewards_redeemed !== input.expectedRewardsRedeemed ? "already_redeemed" : "not_enough_stamps";
    throw new DomainError(reason, 409, undefined, { card: await view(db, after, program, now) });
  }
  return view(db, after, program, now);
}

export async function renameCard(db: D1Database, businessId: string, key: string, firstName: string | null, now: Date): Promise<boolean> {
  const result = await db.prepare("UPDATE loyalty_cards SET first_name=?, updated_at=? WHERE business_id=? AND phone_key=?")
    .bind(firstName, now.toISOString(), businessId, key).run();
  return (result.meta.changes ?? 0) > 0;
}

/** A guest's request to be forgotten: the card and its history (log, reward claims, flags) go; the daily totals hold no
 * card. A card token the guest's phone kept then shows nothing. */
export async function removeCard(db: D1Database, businessId: string, key: string): Promise<boolean> {
  const card = await db.prepare("SELECT id FROM loyalty_cards WHERE business_id=? AND phone_key=?").bind(businessId, key).first<{ id: string }>();
  if (!card) return false;
  await db.batch([
    db.prepare("DELETE FROM loyalty_events WHERE card_id=?").bind(card.id),
    db.prepare("DELETE FROM loyalty_reward_claims WHERE card_id=?").bind(card.id),
    db.prepare("DELETE FROM loyalty_flags WHERE card_id=?").bind(card.id),
    db.prepare("DELETE FROM loyalty_cards WHERE id=?").bind(card.id),
  ]);
  return true;
}

/** Stamps and free items per branch-local day for the last `days` days, per cashier, the number of cards and the
 * flags, from the daily totals (loyalty-history.ts). */
export async function loyaltySummary(db: D1Database, businessId: string, pageId: string, days: number, now: Date) {
  return historySummary(db, businessId, localDay(new Date(now.getTime() - (days - 1) * 86_400_000), await pageTimezone(db, pageId)));
}

/** Order claims (loyalty-guest.ts) are kept this long; an order is stamped within a day. */
export const ORDER_CLAIM_RETENTION_DAYS = 2;

/** Cron: deletes events older than EVENT_RETENTION_DAYS (cards keep their counts; the daily totals keep the history),
 * order claims older than ORDER_CLAIM_RETENTION_DAYS, and the old history (loyalty-history.ts pruneHistory), each until
 * caught up or 20 rounds of 1,000 (20,000 an hour, far above what 2,000 busy businesses write). Returns the events deleted. */
export async function pruneLoyaltyEvents(db: D1Database, now: Date, limit = 1000, maxRounds = 20): Promise<number> {
  const events = await pruneOldest(db, "loyalty_events", new Date(now.getTime() - EVENT_RETENTION_DAYS * 86_400_000).toISOString(), limit, maxRounds);
  const claimsBefore = new Date(now.getTime() - ORDER_CLAIM_RETENTION_DAYS * 86_400_000).toISOString();
  await pruneOldest(db, "loyalty_order_claims", claimsBefore, limit, maxRounds);
  await pruneHistory(db, now, limit, maxRounds);
  return events;
}
