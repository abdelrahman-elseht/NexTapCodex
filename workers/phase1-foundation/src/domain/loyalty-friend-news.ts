// Owns what the phone of a friend in a group order gets when its stamp landed (owner, Dec 27: the friend sees their card and its film,
// as the guest who ordered does): the card after the stamp, in the shape of an order's own answer (loyalty-win.ts guestStamp), and the
// view-only token that guest's phone gets for the number typed on its order (loyalty-guest.ts orderCardToken). It shows the count and
// never redeems, and a full card's one-time code is not in it: the friend tells the cashier their number. Read after the stamps are
// written, apart from them. Excludes the stamps (loyalty-group-stamps.ts) and which phone hears it (routes/pager-friend.ts).
import type { D1Database } from "@cloudflare/workers-types";
import { cardToken } from "./loyalty-keys";
import { cardTarget } from "./loyalty-target";
import { guestStamp } from "./loyalty-win";

type Row = { key: string; stamps: number; stamps_target: number | null; needed: number; en: string; ar: string };

/** The news for each of these cards that were just stamped, by the card's key, as the phone reads it. One D1 read, no write. */
export async function friendNews(db: D1Database, secret: string, businessId: string, keys: string[]): Promise<Map<string, string>> {
  const { results } = await db.prepare(`SELECT c.phone_key AS key,c.stamps,c.stamps_target,p.stamps_needed AS needed,p.reward_en AS en,p.reward_ar AS ar
    FROM loyalty_programs p JOIN loyalty_cards c ON c.business_id=p.business_id WHERE p.business_id=? AND c.phone_key IN (${keys.map(() => "?").join(",")})`)
    .bind(businessId, ...keys).all<Row>();
  return new Map(await Promise.all(results.map(async (row): Promise<[string, string]> => {
    const needed = cardTarget(row, row.needed), left = row.stamps % needed;
    return [row.key, JSON.stringify({ ...guestStamp({ s: left, n: needed, r: Math.floor(row.stamps / needed), en: row.en, ar: row.ar, ...(left ? {} : { w: 1 }) }),
      cardToken: await cardToken(secret, businessId, row.key, "view") })];
  })));
}
