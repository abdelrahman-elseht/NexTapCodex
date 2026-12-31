// Owns what stays of loyalty after the 14-day stamp log goes (migration 0043, the mixed design): the daily totals per
// branch, day and cashier name, the 90-day reward claims, the flags for a cashier stamping the same card too often, and
// the card's own round dates (round_marks). Each write here is a statement the caller adds to its stamp, free-item or
// undo batch, keyed by the event that batch wrote, so it counts only what the batch really did. Excludes the stamping
// rules themselves (loyalty.ts, loyalty-order-stamp.ts, loyalty-group-stamps.ts).
import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import { pruneOldest } from "./prune-oldest";
import { prunePinStatements } from "./loyalty-pin";

/** The stamp log (loyalty_events) is kept this long: the double-stamp check, undo and the daily cap need far less. */
export const EVENT_RETENTION_DAYS = 14;
export const CLAIM_RETENTION_DAYS = 90;
export const TOTALS_RETENTION_DAYS = 400;
/** A cashier giving the same card more stamps than this within FLAG_WINDOW_DAYS leaves a flag for the owner. */
export const FLAG_STAMPS = 5;
export const FLAG_WINDOW_DAYS = 7;

const MARK = 5;
/** A stamp's minute as 5 base-36 characters (good until 2084), the unit of loyalty_cards.round_marks. */
export function stampMark(at: Date): string {
  return Math.floor(at.getTime() / 60_000).toString(36).padStart(MARK, "0").slice(-MARK);
}

/** The dates of a card's round marks, oldest first. */
export function markDates(marks: string | null | undefined): string[] {
  const out: string[] = [];
  for (let index = 0; index + MARK <= (marks ?? "").length; index += MARK) {
    const minute = parseInt(marks!.slice(index, index + MARK), 36);
    if (Number.isFinite(minute)) out.push(new Date(minute * 60_000).toISOString());
  }
  return out;
}

/** SQL for the newest `count` marks of `marks` (both SQL expressions, evaluated on the row before the update). */
export function keepNewest(marks: string, count: string): string {
  return `CASE WHEN (${count})<=0 THEN NULL ELSE substr(coalesce(${marks},''), -${MARK}*(${count})) END`;
}

/** SET part for a stamp: the new mark goes last and only the stamps one free item needs are kept. Takes the SQL (a
 * parameter or an expression) for the mark, the stamps needed and the cashier name. */
export function stampMarksSet(mark: string, needed: string, cashier: string): string {
  return `round_marks=substr(coalesce(round_marks,'')||${mark}, -${MARK}*${needed}), last_stamp_by=${cashier}`;
}

const DAILY_COLUMNS = "business_id,local_day,page_id,cashier_name";

/** SQL for the stamps a cashier gave today across the business, from the daily totals (undone stamps already left out),
 * for the cashier's daily cap. Takes the SQL for the business, the branch-local day and the cashier's name. Cashier names
 * are unique in a business, so the log needs no index of its own for this (one written row less per stamp). */
export function givenTodaySql(business: string, day: string, name: string): string {
  return `(SELECT COALESCE(SUM(stamps),0) FROM loyalty_daily WHERE business_id=${business} AND local_day=${day} AND cashier_name=${name})`;
}

/** Adds the events written by this batch (stamps or free items) to their day's totals. Matches nothing when the batch
 * wrote no event, so a refused or repeated stamp counts nothing. */
export function addToDaily(db: D1Database, eventIds: string[], column: "stamps" | "rewards"): D1PreparedStatement {
  return db.prepare(`INSERT INTO loyalty_daily (${DAILY_COLUMNS},${column}) SELECT ${DAILY_COLUMNS},COUNT(*) FROM loyalty_events
    WHERE id IN (${eventIds.map(() => "?").join(",")}) GROUP BY ${DAILY_COLUMNS}
    ON CONFLICT(${DAILY_COLUMNS}) DO UPDATE SET ${column}=${column}+excluded.${column}`).bind(...eventIds);
}

/** An undone stamp comes off its own day, branch and cashier (also after midnight). Binds the event id and undo time. */
export function undoInDaily(db: D1Database, eventId: string, undoneAt: string): D1PreparedStatement {
  return db.prepare(`UPDATE loyalty_daily SET stamps=stamps-1, undone=undone+1 WHERE (${DAILY_COLUMNS})=
    (SELECT ${DAILY_COLUMNS} FROM loyalty_events WHERE id=? AND undone_at=?) AND stamps>0`).bind(eventId, undoneAt);
}

/** The free item's claim, kept 90 days, written only when the batch wrote its event; `how`: the order that used it (none: the counter) and which gift it was. */
export function claimFromEvent(db: D1Database, eventId: string, how: { orderId?: string; giftId?: string | null } = {}): D1PreparedStatement {
  return db.prepare(`INSERT INTO loyalty_reward_claims (business_id,page_id,card_id,cashier_name,local_day,created_at,order_id,gift_id)
    SELECT business_id,page_id,card_id,cashier_name,local_day,created_at,?2,?3 FROM loyalty_events WHERE id=?1 AND kind='redeem'`).bind(eventId, how.orderId ?? null, how.giftId ?? null);
}

/** A flag when this stamp makes more than FLAG_STAMPS by one cashier on one card within FLAG_WINDOW_DAYS. Writes nothing
 * otherwise; reads only the card's own recent events (loyalty_events_card_idx). Owner app stamps (no cashier) are not
 * flagged. */
export function flagIfFrequent(db: D1Database, eventId: string, now: Date): D1PreparedStatement {
  const since = new Date(now.getTime() - FLAG_WINDOW_DAYS * 86_400_000).toISOString();
  return db.prepare(`INSERT INTO loyalty_flags (card_id,cashier_name,local_day,business_id,page_id,stamps)
    SELECT card_id,cashier_name,local_day,business_id,page_id,n FROM (SELECT e.card_id,e.cashier_name,e.local_day,e.business_id,e.page_id,
      (SELECT COUNT(*) FROM loyalty_events s WHERE s.card_id=e.card_id AND s.created_at>=? AND s.cashier_id=e.cashier_id
        AND s.kind='stamp' AND s.undone_at IS NULL) AS n FROM loyalty_events e WHERE e.id=? AND e.cashier_id IS NOT NULL) WHERE n>${FLAG_STAMPS}
    ON CONFLICT(card_id,cashier_name,local_day) DO UPDATE SET stamps=excluded.stamps`).bind(since, eventId);
}

/** For the owner's guest lookup: the dates of the card's latest stamps (oldest first; stamps beyond them are undated),
 * who gave the latest stamp, and the free items given in the last 90 days (newest first). */
export async function cardRound(db: D1Database, businessId: string, key: string): Promise<{ stampDates: string[]; lastStampBy: string | null; rewardDates: string[] }> {
  const [card, claims] = await db.batch([
    db.prepare("SELECT round_marks, last_stamp_by FROM loyalty_cards WHERE business_id=? AND phone_key=?").bind(businessId, key),
    db.prepare(`SELECT r.created_at FROM loyalty_reward_claims r JOIN loyalty_cards c ON c.id=r.card_id WHERE c.business_id=? AND c.phone_key=?
      ORDER BY r.id DESC LIMIT 10`).bind(businessId, key),
  ]);
  const row = (card?.results ?? [])[0] as { round_marks: string | null; last_stamp_by: string | null } | undefined;
  return { stampDates: markDates(row?.round_marks), lastStampBy: row?.last_stamp_by ?? null,
    rewardDates: ((claims?.results ?? []) as Array<{ created_at: string }>).map((claim) => claim.created_at) };
}

export type LoyaltyDay = { day: string; stamps: number; rewards: number; undone: number };
export type LoyaltyCashierTotal = { name: string; stamps: number; rewards: number; undone: number };
/** A counter key made by the cashier app (apps/owner/screens/counter/counter-api.ts newKey) starts with "t", its time
 * in seconds in base 36, and "_". A stamp request whose key is more than a day old is refused: the double-stamp check
 * lives in the 14-day log. Keys without the time (older apps, tests) are not checked. */
export function keyTooOld(key: string, now: Date): boolean {
  const match = /^t([0-9a-z]{6,7})_/.exec(key);
  return Boolean(match) && now.getTime() - parseInt(match![1]!, 36) * 1000 > 86_400_000;
}

export type LoyaltyFlag = { day: string; name: string; stamps: number; last3: string; firstName: string | null };

/** The owner's view since `since` (a branch-local day): totals per day and per cashier, the cards and the flags. */
export async function historySummary(db: D1Database, businessId: string, since: string) {
  const [daily, cashiers, cards, flags] = await db.batch([
    db.prepare(`SELECT local_day AS day, SUM(stamps) AS stamps, SUM(rewards) AS rewards, SUM(undone) AS undone FROM loyalty_daily
      WHERE business_id=? AND local_day>=? GROUP BY local_day ORDER BY local_day DESC`).bind(businessId, since),
    db.prepare(`SELECT cashier_name AS name, SUM(stamps) AS stamps, SUM(rewards) AS rewards, SUM(undone) AS undone FROM loyalty_daily
      WHERE business_id=? AND local_day>=? GROUP BY cashier_name ORDER BY stamps DESC LIMIT 50`).bind(businessId, since),
    db.prepare("SELECT COUNT(*) AS n FROM loyalty_cards WHERE business_id=?").bind(businessId),
    db.prepare(`SELECT f.local_day AS day, f.cashier_name AS name, f.stamps, c.phone_last3 AS last3, c.first_name AS firstName
      FROM loyalty_flags f JOIN loyalty_cards c ON c.id=f.card_id WHERE f.business_id=? AND f.local_day>=? ORDER BY f.local_day DESC LIMIT 20`).bind(businessId, since),
  ]);
  return { since, days: (daily!.results ?? []) as LoyaltyDay[], cashiers: (cashiers!.results ?? []) as LoyaltyCashierTotal[],
    cards: ((cards!.results ?? [])[0] as { n: number } | undefined)?.n ?? 0, flags: (flags!.results ?? []) as LoyaltyFlag[] };
}

/** Hourly cron: the claims older than 90 days (rowid walk, prune-oldest.ts), and once a day (the run in the 03 UTC hour)
 * the totals and flags older than 400 days. Returns the rows deleted. */
export async function pruneHistory(db: D1Database, now: Date, limit = 1000, maxRounds = 20): Promise<number> {
  let deleted = await pruneOldest(db, "loyalty_reward_claims", new Date(now.getTime() - CLAIM_RETENTION_DAYS * 86_400_000).toISOString(), limit, maxRounds);
  if (now.getUTCHours() === 3) {
    const before = new Date(now.getTime() - TOTALS_RETENTION_DAYS * 86_400_000).toISOString().slice(0, 10);
    const results = await db.batch([
      db.prepare("DELETE FROM loyalty_daily WHERE local_day<?").bind(before),
      db.prepare("DELETE FROM loyalty_flags WHERE local_day<?").bind(before),
      // the gift PIN's old tries, codes and email day counts (loyalty-pin.ts)
      ...prunePinStatements(db, now),
    ]);
    deleted += results.reduce((sum, result) => sum + (result.meta.changes ?? 0), 0);
  }
  return deleted;
}
