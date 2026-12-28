// Owns saving the loyalty program and the gift a full card earns, with the audit row that names who changed what. A gift that works in the
// cart is a row of its own (loyalty-gift.ts): the first one a business saves also gives its old words a row, and every card with a gift ready
// keeps that one. A change of the gift or its name adds a row, so nobody's earned gift changes. Excludes reading the program (loyalty.ts).
import type { D1Database } from "@cloudflare/workers-types";
import type { LoyaltyProgram } from "./loyalty";
import { insertGift, newGiftId, readGift, type SavedGift } from "./loyalty-gift";
import { fillLists } from "./loyalty-gift-list";

/** Who changed the program, for its audit row: the owner, or a collaborator holding loyalty:manage (owner, Dec 19). */
export type ProgramAuditActor = { identityId: string; role: "owner" | "collaborator" };

/**
 * Saves the program; the save, its gift rows and an audit row (before and after of each changed setting, no guest data) commit together, and a
 * save that changes nothing writes no audit row. `gift`: what the owner app sent; undefined from an older app, or for a save of another setting:
 * the gift stays as it is while its words do, and new words alone are a gift given at the counter. Returns the program as saved.
 */
export async function saveProgram(db: D1Database, businessId: string, program: LoyaltyProgram, now: string,
  audit: { actor: ProgramAuditActor; before: LoyaltyProgram }, gift?: SavedGift): Promise<LoyaltyProgram> {
  const { before } = audit;
  const current = await readGift(db, businessId, before.giftId);
  const renamed = program.rewardEn !== before.rewardEn || program.rewardAr !== before.rewardAr;
  const wanted: SavedGift = gift ?? (current && !renamed ? current.gift : { v: 1, kind: "text" });
  // a business whose gifts were only ever words keeps none: nothing changes for it
  const adds = before.giftId ? !current || renamed || JSON.stringify(wanted) !== JSON.stringify(current.gift) : wanted.kind !== "text";
  const saved: LoyaltyProgram = { ...program };
  if (before.giftId) saved.giftId = before.giftId; else delete saved.giftId;
  const rows = [];
  if (adds) {
    saved.giftId = newGiftId();
    if (!before.giftId) {
      const words = { id: newGiftId(), en: before.rewardEn, ar: before.rewardAr, gift: { v: 1, kind: "text" } as const };
      rows.push(insertGift(db, businessId, words, now), fillLists(db, businessId, words.id, before.stampsNeeded));
    }
    rows.push(insertGift(db, businessId, { id: saved.giftId, en: program.rewardEn, ar: program.rewardAr, gift: wanted }, now));
  }
  const save = db.prepare(`INSERT INTO loyalty_programs (business_id,enabled,stamps_needed,reward_en,reward_ar,cooldown_minutes,cashier_daily_cap,undo_minutes,phone_line_mode,phone_line_en,phone_line_ar,group_stamps,min_order_minor,updated_at,gift_id)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(business_id) DO UPDATE SET enabled=excluded.enabled, stamps_needed=excluded.stamps_needed,
    reward_en=excluded.reward_en, reward_ar=excluded.reward_ar, cooldown_minutes=excluded.cooldown_minutes,
    cashier_daily_cap=excluded.cashier_daily_cap, undo_minutes=excluded.undo_minutes, phone_line_mode=excluded.phone_line_mode,
    phone_line_en=excluded.phone_line_en, phone_line_ar=excluded.phone_line_ar, group_stamps=excluded.group_stamps, min_order_minor=excluded.min_order_minor,
    updated_at=excluded.updated_at, gift_id=excluded.gift_id`)
    .bind(businessId, program.enabled ? 1 : 0, program.stampsNeeded, program.rewardEn, program.rewardAr, program.cooldownMinutes, program.cashierDailyCap, program.undoMinutes,
      program.lineMode, program.lineEn, program.lineAr, program.groupStamps === "members" ? "members" : "owner", program.minOrderMinor, now, saved.giftId ?? null);
  const changed = (Object.keys(saved) as Array<keyof LoyaltyProgram>).filter((key) => saved[key] !== before[key]);
  if (!changed.length) { await save.run(); return saved; }
  const pick = (from: LoyaltyProgram) => Object.fromEntries(changed.map((key) => [key, from[key]]));
  await db.batch([...rows, save, db.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
    VALUES (?,?,'loyalty_program_changed',?,'loyalty_program',?,'succeeded',?,?)`)
    .bind(crypto.randomUUID(), audit.actor.identityId, businessId, businessId,
      JSON.stringify({ by: audit.actor.role, before: pick(before), after: pick(saved) }), now)]);
  return saved;
}
