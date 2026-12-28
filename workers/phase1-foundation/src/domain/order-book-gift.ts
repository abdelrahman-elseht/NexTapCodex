// Owns the loyalty gift on an order's own row (order_book.gift, schema 9): what the order used, its amount, the same order's money without it,
// and what became of it. It is written with the order's insert, so an order without a gift writes what it did before. Statements over the
// page's order book for domain/order-book.ts. Excludes the card the gift comes from (loyalty-gift-hold.ts).
import type { OrderSql } from "./order-book-schema";
import type { StampNote } from "./loyalty-win";
import type { OrderSale } from "./order-records";

/** used: staff confirmed, and the card gave it. lost: it was gone by then (given elsewhere), so staff charge the total without it.
 * back: the confirmed order was cancelled and the gift is on the card again. */
export type GiftEnd = "used" | "lost" | "back";
/** c: the card; g: the gift; u: the gifts the card had used (loyalty-win.ts usedMark); m: what it took off, in minor units; n: its name, English
 * and Arabic; x: the sale without it, as the record keeps it; s: what became of it, once staff answered. */
export type OrderGift = { c: string; g: string; u: number; m: number; n: [string, string]; x: Pick<OrderSale, "offers" | "offerIds" | "offerMinors" | "prices">; s?: GiftEnd };

export const giftText = (gift: OrderGift | null | undefined): string | null => gift ? JSON.stringify(gift) : null;
export function giftFrom(text: string | null | undefined): OrderGift | undefined {
  if (!text) return undefined;
  try { return JSON.parse(text) as OrderGift; } catch { return undefined; }
}
/** For a result that carries the order's gift, when it has one. */
export const withOrderGift = (text: string | null | undefined): { gift?: OrderGift } => { const gift = giftFrom(text); return gift ? { gift } : {}; };

/** The order's gift and whether the order stands: `confirmed` is staff's confirm, not cancelled since. */
export async function orderGift(sql: OrderSql, pageId: string, orderId: string): Promise<{ gift: OrderGift; confirmed: boolean } | null> {
  const row = (await sql.all<{ gift: string | null; confirmed: number }>(`SELECT gift,(state='done' AND guest_cancelled=0 AND staff_cancelled_at IS NULL) AS confirmed
    FROM order_book WHERE id=? AND page_id=?`, orderId, pageId))[0];
  const gift = giftFrom(row?.gift);
  return gift ? { gift, confirmed: Number(row!.confirmed) === 1 } : null;
}

/** Writes what became of the gift, with the guest's new count for their page (`note`), in one write. A lost gift also leaves the order's
 * record, so the day's money is what staff charge. */
export async function settleGift(sql: OrderSql, pageId: string, orderId: string, end: GiftEnd, note: StampNote | null): Promise<void> {
  const row = (await sql.all<{ gift: string | null; record: string | null }>("SELECT gift,record FROM order_book WHERE id=? AND page_id=?", orderId, pageId))[0];
  const gift = giftFrom(row?.gift);
  if (!gift || gift.s === end) return;
  await sql.run("UPDATE order_book SET gift=?,record=?,stamp_note=COALESCE(?,stamp_note) WHERE id=? AND page_id=?", giftText({ ...gift, s: end }),
    end === "lost" ? recordWithout(row!.record, gift) : row!.record, note ? JSON.stringify(note) : null, orderId, pageId);
}

function recordWithout(text: string | null, gift: OrderGift): string | null {
  if (!text) return text;
  try {
    const record = JSON.parse(text) as { s?: OrderSale };
    if (!record.s) return text;
    const priced = { offers: undefined, offerIds: undefined, offerMinors: undefined, prices: undefined };
    return JSON.stringify({ ...record, s: { ...record.s, ...priced, ...gift.x } });
  } catch { return text; }
}
