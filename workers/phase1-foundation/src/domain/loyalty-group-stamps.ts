// Owns stamping a group order's guests' cards in one write (loyalty-guest.ts stampGroupClaims), under the same rules as
// loyalty.ts stampCard: the gap between stamps, the cashier's daily cap and one stamp per idempotency key. Excludes the
// program settings and single stamps (loyalty.ts) and the group claims themselves (loyalty-guest.ts).
import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { localDay, type StampActor } from "./loyalty";

export type GroupStampInput = { key: string; last3: string; firstName: string | null; idempotencyKey: string };

/**
 * Stamps several cards at once (a group order's guests, loyalty-guest.ts) under stampCard's rules: a card still inside
 * the gap between stamps is skipped, the cashier's daily cap stops the rest, and a key already used counts as stamped
 * without a second stamp. Reads in two round trips and writes every card in one batch, so 30 guests cost about four
 * D1 calls instead of about 300 (review 2026-12-13). The same guards as stampCard sit inside each write, so a race still
 * gives one stamp per key. `alsoWrite` joins the same batch (the caller's claim marks), so they commit with the stamps.
 * Returns the cards stamped (replays included).
 */
export async function stampGroupCards(db: D1Database, actor: StampActor, inputs: GroupStampInput[], now: Date, alsoWrite: D1PreparedStatement[] = []): Promise<number> {
  const seen = new Set<string>();
  const members = inputs.filter((input) => !seen.has(input.key) && Boolean(seen.add(input.key)));
  if (!members.length) {
    if (alsoWrite.length) await db.batch(alsoWrite);
    return 0;
  }
  const [programRows, zoneRows] = await db.batch([
    db.prepare(`SELECT enabled,stamps_needed,cooldown_minutes,cashier_daily_cap FROM loyalty_programs WHERE business_id=?`).bind(actor.businessId),
    db.prepare("SELECT timezone FROM business_pages WHERE id=?").bind(actor.pageId),
  ]);
  const row = (programRows?.results ?? [])[0] as { enabled: number; cooldown_minutes: number; cashier_daily_cap: number } | undefined;
  if (!row || row.enabled !== 1) throw new DomainError("loyalty_off", 409);
  const cooldownMinutes = row.cooldown_minutes, cap = row.cashier_daily_cap;
  const day = localDay(now, ((zoneRows?.results ?? [])[0] as { timezone?: string } | undefined)?.timezone ?? "Africa/Cairo");
  const marks = (count: number) => Array.from({ length: count }, () => "?").join(",");
  const [givenRows, cardRows, replayRows] = await db.batch([
    db.prepare(`SELECT COUNT(*) AS n FROM loyalty_events WHERE business_id=? AND local_day=? AND cashier_id=? AND kind='stamp' AND undone_at IS NULL`)
      .bind(actor.businessId, day, actor.cashierId ?? ""),
    db.prepare(`SELECT phone_key,last_stamp_at FROM loyalty_cards WHERE business_id=? AND phone_key IN (${marks(members.length)})`)
      .bind(actor.businessId, ...members.map((member) => member.key)),
    db.prepare(`SELECT idempotency_key FROM loyalty_events WHERE business_id=? AND kind='stamp' AND idempotency_key IN (${marks(members.length)})`)
      .bind(actor.businessId, ...members.map((member) => member.idempotencyKey)),
  ]);
  const lastStamp = new Map(((cardRows?.results ?? []) as Array<{ phone_key: string; last_stamp_at: string | null }>).map((card) => [card.phone_key, card.last_stamp_at]));
  const replayed = new Set(((replayRows?.results ?? []) as Array<{ idempotency_key: string }>).map((event) => event.idempotency_key));
  const at = now.toISOString();
  const cutoff = new Date(now.getTime() - cooldownMinutes * 60_000).toISOString();
  let room = actor.cashierId ? Math.max(0, cap - Number(((givenRows?.results ?? [])[0] as { n?: number } | undefined)?.n ?? 0)) : members.length;
  let replays = 0;
  const statements = [];
  for (const member of members) {
    if (replayed.has(member.idempotencyKey)) { replays += 1; continue; }
    const last = lastStamp.get(member.key);
    if (last && cooldownMinutes > 0 && last > cutoff) continue;
    if (room <= 0) break;
    room -= 1;
    statements.push(
      db.prepare(`INSERT INTO loyalty_cards (id,business_id,phone_key,phone_last3,first_name,stamps,rewards_redeemed,created_at,updated_at)
        VALUES (?,?,?,?,?,0,0,?,?) ON CONFLICT(business_id,phone_key) DO NOTHING`).bind(crypto.randomUUID(), actor.businessId, member.key, member.last3, member.firstName, at, at),
      db.prepare(`UPDATE loyalty_cards SET stamps=stamps+1, last_stamp_at=?, updated_at=?, first_name=COALESCE(first_name,?)
        WHERE business_id=? AND phone_key=? AND (last_stamp_at IS NULL OR ?=0 OR last_stamp_at<=?)
        AND NOT EXISTS (SELECT 1 FROM loyalty_events WHERE business_id=? AND idempotency_key=?)`)
        .bind(at, at, member.firstName, actor.businessId, member.key, cooldownMinutes, cutoff, actor.businessId, member.idempotencyKey),
      db.prepare(`INSERT INTO loyalty_events (id,business_id,page_id,card_id,kind,cashier_id,cashier_name,idempotency_key,local_day,created_at)
        SELECT ?,?,?,id,'stamp',?,?,?,?,? FROM loyalty_cards WHERE business_id=? AND phone_key=? AND last_stamp_at=?
        AND NOT EXISTS (SELECT 1 FROM loyalty_events WHERE business_id=? AND idempotency_key=?)`)
        .bind(crypto.randomUUID(), actor.businessId, actor.pageId, actor.cashierId, actor.cashierName, member.idempotencyKey, day, at, actor.businessId, member.key, at,
          actor.businessId, member.idempotencyKey),
    );
  }
  if (!statements.length && !alsoWrite.length) return replays;
  const results = await db.batch([...statements, ...alsoWrite]);
  // every third statement is a card's event insert: one row means that card got its stamp
  return replays + results.slice(0, statements.length).filter((result, index) => index % 3 === 2 && (result.meta.changes ?? 0) === 1).length;
}
