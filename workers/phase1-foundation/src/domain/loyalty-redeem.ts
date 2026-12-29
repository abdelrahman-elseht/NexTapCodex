// Owns giving a card's ready gift at the counter: one gift, the oldest, once for each count the cashier confirmed. A gift that a waiting
// order holds is refused (loyalty-gift-hold.ts), so it can never be given twice. Excludes a gift used by an order (loyalty-gift-hold.ts
// useGift) and finding the card (loyalty.ts, loyalty-win.ts).
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { cardRow, getProgram, localDay, pageTimezone, requireEnabled, view, type LoyaltyCardView, type StampActor } from "./loyalty";
import { givenGift, nextGift } from "./loyalty-gift-list";
import { freeSql, heldBy, settleLapsed, type BookOf } from "./loyalty-gift-hold";
import { addToDaily, claimFromEvent, keepNewest } from "./loyalty-history";
import { cardTargetSql } from "./loyalty-target";

/** Gives one free item. expectedRewardsRedeemed comes from the card the cashier confirmed, so a second tap does nothing. `books`: a hold whose time ran out is settled first. */
export async function redeemReward(db: D1Database, actor: StampActor, input: { key: string; expectedRewardsRedeemed: number; idempotencyKey: string }, now: Date, books: BookOf): Promise<LoyaltyCardView> {
  const [program, found, timezone] = await Promise.all([getProgram(db, actor.businessId), cardRow(db, actor.businessId, input.key), pageTimezone(db, actor.pageId)]);
  requireEnabled(program);
  if (!found) throw new DomainError("card_not_found", 404);
  const card = await settleLapsed(db, books, actor.businessId, found.id, found, now) ? (await cardRow(db, actor.businessId, input.key))! : found;
  const at = now.toISOString();
  const day = localDay(now, timezone);
  const eventId = crypto.randomUUID();
  await db.batch([
    // The free item uses the oldest stamps, so their dates go and the newest stay.
    // A card still on an older stamps needed spends that number (loyalty-target.ts).
    db.prepare(`UPDATE loyalty_cards SET stamps=stamps-${cardTargetSql("?1")}, round_marks=${keepNewest("round_marks", `stamps-${cardTargetSql("?1")}`)}, ${givenGift("?1")}, rewards_redeemed=rewards_redeemed+1, updated_at=?2
      WHERE id=?3 AND stamps>=${cardTargetSql("?1")} AND rewards_redeemed=?4 AND ${freeSql("?5")}`).bind(program.stampsNeeded, at, card.id, input.expectedRewardsRedeemed, now.getTime()),
    db.prepare(`INSERT INTO loyalty_events (id,business_id,page_id,card_id,kind,cashier_id,cashier_name,idempotency_key,local_day,created_at)
      SELECT ?,?,?,id,'redeem',?,?,?,?,? FROM loyalty_cards WHERE id=? AND rewards_redeemed=? AND updated_at=?
      AND NOT EXISTS (SELECT 1 FROM loyalty_events WHERE business_id=? AND idempotency_key=?)`)
      .bind(eventId, actor.businessId, actor.pageId, actor.cashierId, actor.cashierName, input.idempotencyKey, day, at, card.id,
        input.expectedRewardsRedeemed + 1, at, actor.businessId, input.idempotencyKey),
    addToDaily(db, [eventId], "rewards"),
    claimFromEvent(db, eventId, { giftId: nextGift(card.ready_gifts) }),
  ]);
  const after = (await cardRow(db, actor.businessId, input.key))!;
  const done = await db.prepare("SELECT 1 AS ok FROM loyalty_events WHERE business_id=? AND idempotency_key=? AND kind='redeem'").bind(actor.businessId, input.idempotencyKey).first();
  if (!done) {
    const reason = heldBy(after, now.getTime()) ? "gift_held" : after.rewards_redeemed !== input.expectedRewardsRedeemed ? "already_redeemed" : "not_enough_stamps";
    throw new DomainError(reason, 409, undefined, { card: await view(db, after, program, now) });
  }
  return view(db, after, program, now);
}
