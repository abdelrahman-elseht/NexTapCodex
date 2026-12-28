// Owns the list of a card's ready gifts (loyalty_cards.ready_gifts, migration 0060): the ids of the gifts it earned, oldest first, so a
// guest keeps the gift they earned when the owner changes it. Each piece is a SET part that joins the UPDATE a stamp, an undo, a gift given
// or an owner's correction already runs: no written row of its own. It stays NULL until the business saves its first gift that works in the
// cart; that save fills the list of every card with one ready (fillLists), so from then on it has an id for each. Excludes
// what a gift is (loyalty-gift.ts) and the counts themselves (loyalty-target.ts, loyalty.ts).
import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import { cardTargetSql } from "./loyalty-target";

const LIST = "COALESCE(ready_gifts,'')";
/** The business's gift now, read only when a card really earns one. */
const NOW = "(SELECT gift_id FROM loyalty_programs WHERE business_id=loyalty_cards.business_id)";
const repeat = (count: string, id: string) => `replace(hex(zeroblob(${count})),'00',${id})`;

/** A real stamp (with stampCountSet): the gifts it completed go last. */
export const stampGifts = (needed: string): string => {
  const progress = `(stamps%${cardTargetSql(needed)}+1)`;
  return `ready_gifts=CASE WHEN ${progress}<${needed} THEN ready_gifts ELSE COALESCE(${LIST}||${repeat(`${progress}/${needed}`, NOW)},ready_gifts) END`;
};
/** The card's latest stamp is undone (after a real stamp stamps_target is always set): the gifts it completed go. */
export const undoStampGifts = `ready_gifts=NULLIF(substr(${LIST},1,8*max(0,length(${LIST})/8-(stamps/stamps_target-COALESCE(stamps_from,stamps-1)/COALESCE(target_from,stamps_target)))),'')`;
/** A gift is given or used: the oldest goes. A list shorter than the card's ready gifts (one written by an older Worker) keeps its ids. */
export const givenGift = (needed: string): string =>
  `ready_gifts=CASE WHEN length(${LIST})/8<stamps/${cardTargetSql(needed)} THEN ready_gifts ELSE NULLIF(substr(${LIST},9),'') END`;
/** A used gift goes back: it is the oldest again. Takes the SQL of its id. */
export const returnedGift = (id: string): string => `ready_gifts=NULLIF(COALESCE(${id},'')||${LIST},'')`;
/** The owner sets the count to `stamps`: one gift fewer with the same progress is a gift given (the oldest goes), any other
 * drop takes the newest, and more ready gifts are today's. */
export const correctedGifts = (stamps: string, needed: string): string => {
  const own = cardTargetSql(needed), fewer = `(stamps/${own}-${stamps}/${needed})`;
  return `ready_gifts=NULLIF(CASE WHEN ${fewer}<=0 THEN COALESCE(${LIST}||${repeat(`-${fewer}`, NOW)},ready_gifts)
    WHEN stamps%${own}=${stamps}%${needed} THEN substr(${LIST},8*${fewer}+1) ELSE substr(${LIST},1,8*max(0,length(${LIST})/8-${fewer})) END,'')`;
};
/** The first gift that works in the cart: every card with gifts ready keeps the one it earned, by that gift's id. */
export const fillLists = (db: D1Database, businessId: string, id: string, needed: number): D1PreparedStatement =>
  db.prepare(`UPDATE loyalty_cards SET ready_gifts=${repeat(`stamps/${cardTargetSql("?1")}`, "?2")} WHERE business_id=?3 AND stamps>=${cardTargetSql("?1")}`).bind(needed, id, businessId);

/** Two cards made one: both lists (padded for a card that has more ready than ids), then today's gift for one their added progress completes. */
export function joinedGifts(cards: ReadonlyArray<{ list: string | null; ready: number }>, ready: number, current: string | null): string | null {
  if (!current) return null;
  const all = cards.map(({ list, ready: count }) => ((list ?? "") + current.repeat(Math.max(0, count - (list ?? "").length / 8))).slice(0, count * 8)).join("");
  return (all + current.repeat(Math.max(0, ready - all.length / 8))).slice(0, ready * 8) || null;
}
/** The gift a card gives next: its oldest. */
export const nextGift = (list: string | null | undefined): string | null => list?.slice(0, 8) || null;
