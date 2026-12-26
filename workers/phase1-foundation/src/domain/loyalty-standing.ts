// Owns what staff read on a new order about its customer's stamp card, as it stands before this order (owner, 2026-12-26).
// One indexed row read, made by the order route (routes/pager.ts) and sent in the push (pager-push.ts `lc`). Excludes the
// card's stamping, free items and views (loyalty.ts, loyalty-guest.ts).
import type { D1Database } from "@cloudflare/workers-types";
import { cardTarget } from "./loyalty-target";

/** Stamps toward the next free item, free items ready and free items already taken. */
export type CardStanding = { stamps: number; needed: number; ready: number; taken: number };

/** All zero for a number with no card. */
export async function cardStanding(db: D1Database, businessId: string, key: string, stampsNeeded: number): Promise<CardStanding> {
  const card = await db.prepare("SELECT stamps,rewards_redeemed,stamps_target FROM loyalty_cards WHERE business_id=? AND phone_key=?")
    .bind(businessId, key).first<{ stamps: number; rewards_redeemed: number; stamps_target: number | null }>();
  const needed = card ? cardTarget(card, stampsNeeded) : stampsNeeded, stamps = card?.stamps ?? 0;
  return { stamps: stamps % needed, needed, ready: Math.floor(stamps / needed), taken: card?.rewards_redeemed ?? 0 };
}
