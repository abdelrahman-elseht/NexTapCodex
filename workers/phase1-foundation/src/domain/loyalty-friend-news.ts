// Owns what the phone of a friend in a group order gets when its stamp landed (owner, Dec 27: the friend sees their card and its film,
// as the guest who ordered does; Dec 28: the free item's QR too): the card after the stamp, made by the same call as the note of the
// guest who ordered (loyalty-win.ts stampNote), so a stamp that filled the card brings its one-time code under the same rules, and the
// view-only token that guest's phone gets for the number typed on its order (loyalty-guest.ts orderCardToken). Read after the stamps
// are written, apart from them. Excludes the stamps (loyalty-group-stamps.ts), what a code opens and when it stops (loyalty-win.ts)
// and which phone hears it (routes/pager-friend.ts).
import type { D1Database } from "@cloudflare/workers-types";
import { cardToken } from "./loyalty-keys";
import { cardTarget } from "./loyalty-target";
import { guestStamp, stampNote } from "./loyalty-win";

type Row = { key: string; event: string; card: string; stamps: number; stamps_target: number | null; redeemed: number; latest: number; needed: number; en: string; ar: string };

/** The news of each of these stamps (by their idempotency keys), by its card's key, as the phone reads it. One D1 read, no write.
 * `latest`: nothing happened on the card since the stamp. Only then did the stamp fill it, and a code counts the free items used. */
export async function friendNews(db: D1Database, secret: string, businessId: string, stamps: string[]): Promise<Map<string, string>> {
  const { results } = await db.prepare(`SELECT c.phone_key AS key,e.id AS event,c.id AS card,c.stamps,c.stamps_target,c.rewards_redeemed AS redeemed,c.updated_at=e.created_at AS latest,
      p.stamps_needed AS needed,p.reward_en AS en,p.reward_ar AS ar
    FROM loyalty_events e JOIN loyalty_cards c ON c.id=e.card_id JOIN loyalty_programs p ON p.business_id=e.business_id
    WHERE e.business_id=? AND e.kind='stamp' AND e.undone_at IS NULL AND e.idempotency_key IN (${stamps.map(() => "?").join(",")})`)
    .bind(businessId, ...stamps).all<Row>();
  return new Map(await Promise.all(results.map(async (row): Promise<[string, string]> => {
    const needed = cardTarget(row, row.needed), ready = Math.floor(row.stamps / needed), filled = row.latest === 1 && ready > 0 && row.stamps % needed === 0;
    const note = await stampNote(secret, businessId, { card: { stamps: row.stamps, stampsNeeded: needed, rewardsReady: ready, rewardsRedeemed: row.redeemed }, cardId: row.card, eventId: row.event,
      readyBefore: filled ? ready - 1 : ready, program: { rewardEn: row.en, rewardAr: row.ar } });
    return [row.key, JSON.stringify({ ...guestStamp(note), cardToken: await cardToken(secret, businessId, row.key, "view") })];
  })));
}
