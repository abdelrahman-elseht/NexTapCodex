// Owns moving a loyalty card to a guest's new number (docs/specs/ui-refactor/LOYALTY_SCREEN.md "Moving a card"; owner app,
// business owner only: routes/owner-loyalty-move.ts). The card row keeps its id, so its history, free items and free-item
// code follow it; only the phone key and last 3 digits change. When the new number already has a card, the two are added
// into the new number's card and the old one is deleted. Every write is one batch, conditional on what the screen showed,
// so a second press or a second phone never adds anything twice. No phone number is stored or logged.
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { getProgram } from "./loyalty";
import { HOLD_SELECT, heldBy, type HoldColumns } from "./loyalty-gift-hold";
import { joinedGifts } from "./loyalty-gift-list";
import { markDates, stampMark } from "./loyalty-history";
import { cardTarget } from "./loyalty-target";

type Row = { id: string; phone_key: string; phone_last3: string; first_name: string | null; stamps: number; rewards_redeemed: number;
  last_stamp_at: string | null; last_stamp_by: string | null; round_marks: string | null; stamps_target: number | null; ready_gifts: string | null } & HoldColumns;
const SELECT = `SELECT id,phone_key,phone_last3,first_name,stamps,rewards_redeemed,last_stamp_at,last_stamp_by,round_marks,stamps_target,ready_gifts,${HOLD_SELECT} FROM loyalty_cards WHERE business_id=?`;

const byKey = (db: D1Database, businessId: string, key: string) => db.prepare(`${SELECT} AND phone_key=?`).bind(businessId, key).first<Row>();

/** What the owner's screen needs beside the card to write to it safely: its id, the free items used and the last stamp. */
export async function cardFacts(db: D1Database, businessId: string, key: string): Promise<{ cardId: string; rewardsRedeemed: number; lastStampAt: string | null } | null> {
  const row = await byKey(db, businessId, key);
  return row ? { cardId: row.id, rewardsRedeemed: row.rewards_redeemed, lastStampAt: row.last_stamp_at } : null;
}

/** A card as the screen shows it, with what a later write is conditional on. */
export type MovedCard = { cardId: string; firstName: string | null; last3: string; stamps: number; stampsNeeded: number; rewardsReady: number;
  rewardsRedeemed: number; lastStampAt: string | null };
const shown = (row: Row, programNeeded: number): MovedCard => {
  const needed = cardTarget(row, programNeeded);
  return { cardId: row.id, firstName: row.first_name, last3: row.phone_last3, stamps: row.stamps, stampsNeeded: needed,
    rewardsReady: Math.floor(row.stamps / needed), rewardsRedeemed: row.rewards_redeemed, lastStampAt: row.last_stamp_at };
};
/** A card's count under today's stamps needed, as its next stamp would read it (loyalty-target.ts): free items kept, progress carried. */
export const countToday = (row: { stamps: number; stamps_target: number | null }, programNeeded: number) => {
  const own = cardTarget(row, programNeeded);
  return Math.floor(row.stamps / own) * programNeeded + (row.stamps % own);
};

export type MoveRequest = {
  businessId: string; actor: string; fromKey: string; toKey: string; toLast3: string;
  /** The card as the screen showed it. */
  seen: { cardId: string; stamps: number; rewardsRedeemed: number; lastStampAt: string | null };
  /** The new number's card, as the screen showed it, when the owner chose "Add them together". */
  into?: { cardId: string; stamps: number; rewardsRedeemed: number } | undefined;
};
export type MoveResult =
  /** merged: added into the card the new number had (no Undo). already: a repeat of a move that is done. */
  | { done: true; merged: boolean; already?: true; card: MovedCard }
  /** The new number has a card: nothing was written; the owner is shown it and asked. */
  | { done: false; other: MovedCard; total: number };

export async function moveCard(db: D1Database, request: MoveRequest, now: Date): Promise<MoveResult> {
  const { businessId, fromKey, toKey, seen, into } = request;
  const program = await getProgram(db, businessId);
  // With stamps off a card cannot be shown, so it cannot be moved (the same as fixing its count).
  if (!program.enabled) throw new DomainError("loyalty_off", 409);
  if (fromKey === toKey) throw new DomainError("same_number", 422);
  const needed = program.stampsNeeded;
  const from = await byKey(db, businessId, fromKey);
  if (!from || from.id !== seen.cardId) {
    const there = await byKey(db, businessId, toKey);
    if (there && there.id === seen.cardId) return { done: true, merged: false, already: true, card: shown(there, needed) };
    throw new DomainError("card_moved", 409);
  }
  if (from.stamps !== seen.stamps || from.rewards_redeemed !== seen.rewardsRedeemed || from.last_stamp_at !== seen.lastStampAt) {
    throw new DomainError("card_used", 409);
  }
  const to = await byKey(db, businessId, toKey);
  const at = now.toISOString();
  const audit = (cardId: string, merged: boolean) => db.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
    SELECT ?,?,'loyalty_card_moved',?,'loyalty_card',?,'succeeded',?,? WHERE EXISTS (SELECT 1 FROM loyalty_cards WHERE id=? AND phone_key=? AND updated_at=?)`)
    .bind(crypto.randomUUID(), request.actor, businessId, cardId,
      JSON.stringify({ from_last3: from.phone_last3, to_last3: request.toLast3, stamps: from.stamps, merged }), at, cardId, toKey, at);

  if (!to) {
    const [moved] = await db.batch([
      db.prepare(`UPDATE loyalty_cards SET phone_key=?1, phone_last3=?2, updated_at=?3 WHERE id=?4 AND business_id=?5 AND phone_key=?6 AND stamps=?7
        AND rewards_redeemed=?8 AND last_stamp_at IS ?9 AND NOT EXISTS (SELECT 1 FROM loyalty_cards WHERE business_id=?5 AND phone_key=?1)`)
        .bind(toKey, request.toLast3, at, from.id, businessId, fromKey, from.stamps, from.rewards_redeemed, from.last_stamp_at),
      audit(from.id, false),
    ]);
    if ((moved?.meta.changes ?? 0) !== 1) throw new DomainError("card_used", 409);
    return { done: true, merged: false, card: shown((await byKey(db, businessId, toKey))!, needed) };
  }

  const added = countToday(from, needed) + countToday(to, needed);
  if (!into || into.cardId !== to.id || into.stamps !== to.stamps || into.rewardsRedeemed !== to.rewards_redeemed) {
    return { done: false, other: shown(to, needed), total: added };
  }
  // A waiting order names the card its gift is on, so neither card goes away while one holds it.
  if (heldBy(from, now.getTime()) || heldBy(to, now.getTime())) throw new DomainError("gift_held", 409);
  const gifts = joinedGifts([from, to].map((card) => ({ list: card.ready_gifts, ready: Math.floor(card.stamps / cardTarget(card, needed)) })), Math.floor(added / needed), program.giftId ?? null);
  // The newest stamps of both cards keep their dates, up to what one free item needs.
  const marks = [...markDates(from.round_marks), ...markDates(to.round_marks)].sort().slice(-needed).map((date) => stampMark(new Date(date))).join("") || null;
  const newer = (from.last_stamp_at ?? "") > (to.last_stamp_at ?? "") ? from : to;
  // Each write after the first happens only if the first did.
  const merged = "EXISTS (SELECT 1 FROM loyalty_cards WHERE id=?1 AND updated_at=?2)";
  const [first] = await db.batch([
    db.prepare(`UPDATE loyalty_cards SET stamps=?1, rewards_redeemed=rewards_redeemed+?2, stamps_target=?3, stamps_from=NULL, target_from=NULL,
      last_stamp_at=?4, last_stamp_by=?5, round_marks=?6, first_name=COALESCE(first_name,?7), updated_at=?8, ready_gifts=?18
      WHERE id=?9 AND phone_key=?10 AND stamps=?11 AND rewards_redeemed=?12 AND EXISTS (SELECT 1 FROM loyalty_cards o WHERE o.id=?13
      AND o.phone_key=?14 AND o.stamps=?15 AND o.rewards_redeemed=?16 AND o.last_stamp_at IS ?17)`)
      .bind(added, from.rewards_redeemed, needed, newer.last_stamp_at, newer.last_stamp_by, marks, from.first_name, at,
        to.id, toKey, to.stamps, to.rewards_redeemed, from.id, fromKey, from.stamps, from.rewards_redeemed, from.last_stamp_at, gifts),
    db.prepare(`UPDATE loyalty_events SET card_id=?1 WHERE card_id=?3 AND ${merged}`).bind(to.id, at, from.id),
    db.prepare(`UPDATE loyalty_reward_claims SET card_id=?1 WHERE card_id=?3 AND ${merged}`).bind(to.id, at, from.id),
    db.prepare(`INSERT INTO loyalty_flags (card_id,cashier_name,local_day,business_id,page_id,stamps)
      SELECT ?1,cashier_name,local_day,business_id,page_id,stamps FROM loyalty_flags WHERE card_id=?3 AND ${merged}
      ON CONFLICT(card_id,cashier_name,local_day) DO UPDATE SET stamps=loyalty_flags.stamps+excluded.stamps`).bind(to.id, at, from.id),
    db.prepare(`DELETE FROM loyalty_flags WHERE card_id=?3 AND ${merged}`).bind(to.id, at, from.id),
    audit(to.id, true),
    db.prepare(`DELETE FROM loyalty_cards WHERE id=?3 AND ${merged}`).bind(to.id, at, from.id),
  ]);
  if ((first?.meta.changes ?? 0) !== 1) throw new DomainError("card_used", 409);
  return { done: true, merged: true, card: shown((await byKey(db, businessId, toKey))!, needed) };
}
