// The stamps needed a loyalty card reads against (owner decision 2026-12-15, job 7 item 12). A change of the program's
// number rewrites no card: each card keeps its count and the number it was last stamped under (loyalty_cards.stamps_target,
// migration 0046) until its next real stamp, which moves it to the current number: free items it had stay, its stamps
// toward the next one carry over, and a card already past a lowered number gets its free item with that stamp.
// Used by every stamp path (loyalty.ts, loyalty-order-stamp.ts, loyalty-group-stamps.ts) and every card view.

/** SQL for the card's own number; `needed` is the SQL of the program's current one. */
export const cardTargetSql = (needed: string) => `COALESCE(stamps_target, ${needed})`;

/**
 * SET part for one real stamp (no comma before or after). `needed` is the SQL of the program's current number. On a card
 * still on an older number the count first moves to the current one (free items kept, progress carried), and
 * stamps_from / target_from keep the card before the move so undoStamp can restore it; otherwise they are cleared.
 */
export function stampCountSet(needed: string): string {
  const own = cardTargetSql(needed);
  const moved = `${own}<>${needed}`;
  return `stamps=CASE WHEN ${moved} THEN (stamps/${own})*${needed} + stamps%${own} + 1 ELSE stamps+1 END,
    stamps_from=CASE WHEN ${moved} THEN stamps ELSE NULL END, target_from=CASE WHEN ${moved} THEN stamps_target ELSE NULL END,
    stamps_target=${needed}`;
}

/** SQL, 1 or 0: this card's next real stamp gives a gift. The stamps toward it are counted on the card's own number, and that stamp moves the
 * card to the current one (stampCountSet), so the gift comes when they reach `needed`. */
export const nextStampGivesGift = (needed: string) => `(stamps%${cardTargetSql(needed)}+1>=${needed})`;

/** The number a card row reads against in TypeScript. */
export const cardTarget = (card: { stamps_target?: number | null }, programNeeded: number) =>
  card.stamps_target && card.stamps_target >= 2 ? card.stamps_target : programNeeded;
