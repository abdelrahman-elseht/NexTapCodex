// Owns what the report page says about the stamp card: whether it is on, the stamps and gifts of each day on one page, and how
// many cards get a gift with their next stamp. Three small reads the caller can do without, one by one; nothing about one
// customer leaves them. Excludes writing the daily totals (loyalty-history.ts) and the stamping rules (loyalty.ts).
import type { D1Database } from "@cloudflare/workers-types";
import { nextStampGivesGift } from "./loyalty-target";

/** A business with more cards than this gets no count of cards one stamp away: it would read them all at every opening. */
export const CARDS_READ_MAX = 5_000;

export async function stampCardOn(db: D1Database, businessId: string): Promise<boolean> {
  return (await db.prepare("SELECT enabled FROM loyalty_programs WHERE business_id=?").bind(businessId).first<{ enabled: number }>())?.enabled === 1;
}

/** Stamps given and gifts used by café day from `since` on, this page's only. What was taken back is off both totals already. A gift counts whether
 *  an order used it or staff gave it at the counter. Reads the business's rows of these days: one for each page, cashier and day. */
export async function stampDays(db: D1Database, businessId: string, pageId: string, since: string): Promise<Record<string, [stamps: number, gifts: number]>> {
  const rows = await db.prepare(`SELECT local_day AS day,SUM(stamps) AS stamps,SUM(rewards) AS gifts FROM loyalty_daily
    WHERE business_id=? AND local_day>=? AND page_id=? GROUP BY local_day`).bind(businessId, since, pageId).all<{ day: string; stamps: number; gifts: number }>();
  return Object.fromEntries(rows.results.map(({ day, stamps, gifts }) => [day, [Number(stamps), Number(gifts)] as [number, number]]));
}

/** The cards, of the whole business, whose next stamp gives a gift. Reads every card of the business, `max` and one at most; null above it. */
export async function cardsNearGift(db: D1Database, businessId: string, max = CARDS_READ_MAX): Promise<number | null> {
  const row = await db.prepare(`SELECT COUNT(*) AS cards,COALESCE(SUM(near),0) AS near FROM (SELECT ${nextStampGivesGift("p.stamps_needed")} AS near
    FROM loyalty_programs p JOIN loyalty_cards c ON c.business_id=p.business_id WHERE p.business_id=? AND p.enabled=1 LIMIT ?)`).bind(businessId, max + 1).first<{ cards: number; near: number }>();
  return !row || Number(row.cards) > max ? null : Number(row.near);
}
