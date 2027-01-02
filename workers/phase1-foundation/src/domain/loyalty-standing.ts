// Owns what staff read on a new order about its customer's stamp card, as it stands before this order (owner, 2026-12-26).
// One query, made by the order route (routes/pager.ts) and sent in the push (pager-push.ts `lc`, `lg`): one indexed row, and with a
// gift ready the two that name it. Excludes the card's stamping, free items and views (loyalty.ts, loyalty-guest.ts).
import type { D1Database } from "@cloudflare/workers-types";
import { cardTarget, cardTargetSql } from "./loyalty-target";

/** Stamps toward the next free item, free items ready and free items already taken. `gift`: with one ready, the name of the one used
 * next, the oldest, as the cashier's gift panel names it (loyalty-gift-counter.ts); at most 60 letters a language (migrations 0035, 0061). */
export type CardStanding = { stamps: number; needed: number; ready: number; taken: number; gift?: { en: string; ar: string } };

/** All zero for a number with no card. */
export async function cardStanding(db: D1Database, businessId: string, key: string, stampsNeeded: number): Promise<CardStanding> {
  const card = await db.prepare(`SELECT stamps,rewards_redeemed,stamps_target,CASE WHEN stamps>=${cardTargetSql("?3")} THEN
      (SELECT json_array(COALESCE(g.name_en,p.reward_en),COALESCE(g.name_ar,p.reward_ar)) FROM loyalty_programs p
        LEFT JOIN loyalty_gifts g ON g.id=substr(loyalty_cards.ready_gifts,1,8) WHERE p.business_id=loyalty_cards.business_id) END AS gift
    FROM loyalty_cards WHERE business_id=?1 AND phone_key=?2`)
    .bind(businessId, key, stampsNeeded).first<{ stamps: number; rewards_redeemed: number; stamps_target: number | null; gift: string | null }>();
  const needed = card ? cardTarget(card, stampsNeeded) : stampsNeeded, stamps = card?.stamps ?? 0;
  const ready = Math.floor(stamps / needed), [en, ar] = ready && card?.gift ? JSON.parse(card.gift) as [string, string] : [];
  return { stamps: stamps % needed, needed, ready, taken: card?.rewards_redeemed ?? 0, ...(en && ar ? { gift: { en, ar } } : {}) };
}
