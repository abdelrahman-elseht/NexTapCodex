// Owns the loyalty gift on an order's own row (order_book.gift, schema 9): what the order used, its amount, the same order's money without it,
// and what became of it. It is written with the order's insert, so an order without a gift writes what it did before, or later by staff's
// apply (loyalty-gift-counter.ts), with the order's new record, in one conditional write. Which gift still counts on its order (goneFrom). Statements over the page's order book for
// domain/order-book.ts. Excludes the card the gift comes from (loyalty-gift-hold.ts).
import type { OrderSql } from "./order-book-schema";
import type { StampNote } from "./loyalty-win";
import type { OrderSale } from "./order-records";

/** used: staff confirmed, and the card gave it. lost: it was gone by then (given elsewhere), so staff charge the total without it.
 * back: the confirmed order was cancelled and the gift is on the card again. */
export type GiftEnd = "used" | "lost" | "back";
/** c: the card; g: the gift; u: the gifts the card had used (loyalty-win.ts usedMark); m: what it took off, in minor units; n: its name, English
 * and Arabic; x: the sale without it, as the record keeps it; s: what became of it, once staff answered. k: on a gift staff applied
 * (loyalty-gift-counter.ts), the cashier (i: id, n: name, recorded as who gave it) and t, the order's total with it. The order's phone
 * proved nothing for such a gift, so it never gets a gift code from it. */
export type OrderGift = { c: string; g: string; u: number; m: number; n: [string, string]; x: Pick<OrderSale, "offers" | "offerIds" | "offerMinors" | "prices">; s?: GiftEnd;
  k?: { i: string; n: string; t: number } };

export const giftText = (gift: OrderGift | null | undefined): string | null => gift ? JSON.stringify(gift) : null;
export function giftFrom(text: string | null | undefined): OrderGift | undefined {
  if (!text) return undefined;
  try { return JSON.parse(text) as OrderGift; } catch { return undefined; }
}
/** For a result that carries the order's gift, when it has one. */
export const withOrderGift = (text: string | null | undefined): { gift?: OrderGift } => { const gift = giftFrom(text); return gift ? { gift } : {}; };

/** What the guest's page is told of a gift staff applied, while it stands: the order's new total and the gift's name. */
export type AppliedGift = { total: number; currency: string; en: string; ar: string };
export function appliedGift(text: string | null | undefined): { applied?: AppliedGift } {
  const gift = giftFrom(text);
  return gift?.k && gift.s !== "lost" && gift.s !== "back" ? { applied: { total: gift.k.t, currency: gift.x.prices?.currency ?? "", en: gift.n[0], ar: gift.n[1] } } : {};
}

/** A gift staff applied that no longer counts on its order: lost or back as written, or, on an order called off (`off`: cancelled or
 * ignored), one never spent, whose hold went with it. Null while it counts (held or used) and for a gift from the guest's own cart. */
export function goneFrom(gift: OrderGift | undefined, off: boolean): "lost" | "back" | null {
  if (!gift?.k) return null;
  return gift.s === "lost" || gift.s === "back" ? gift.s : off && !gift.s ? "back" : null;
}

/** The order's record as it stands, without a gift gone from it: what the history and totals read. The row keeps its own, so a
 * Confirm after an Ignore still reads the gift on the order. */
export const standingRecord = (text: string | null, gift: OrderGift | undefined, off: boolean): string | null => goneFrom(gift, off) ? recordWithout(text, gift!) : text;

/** The order's gift and whether the order stands: `confirmed` is staff's confirm, not cancelled since. */
export async function orderGift(sql: OrderSql, pageId: string, orderId: string): Promise<{ gift: OrderGift; confirmed: boolean } | null> {
  const row = (await sql.all<{ gift: string | null; confirmed: number }>(`SELECT gift,(state='done' AND guest_cancelled=0 AND staff_cancelled_at IS NULL) AS confirmed
    FROM order_book WHERE id=? AND page_id=?`, orderId, pageId))[0];
  const gift = giftFrom(row?.gift);
  return gift ? { gift, confirmed: Number(row!.confirmed) === 1 } : null;
}

/** Writes what became of the gift, with the guest's new count for their page (`note`), in one write. A lost gift also leaves the order's
 * record, so the day's money is what staff charge. False, with nothing written: a gift staff applied was to be written as used or lost,
 * but the order was cancelled meanwhile, so the gift goes back instead (loyalty-gift-settle.ts). */
export async function settleGift(sql: OrderSql, pageId: string, orderId: string, end: GiftEnd, note: StampNote | null): Promise<boolean> {
  const row = (await sql.all<{ gift: string | null; record: string | null; off: number }>(
    "SELECT gift,record,(guest_cancelled=1 OR staff_cancelled_at IS NOT NULL) AS off FROM order_book WHERE id=? AND page_id=?", orderId, pageId))[0];
  const gift = giftFrom(row?.gift);
  if (gift?.k && end !== "back" && Number(row!.off) === 1) return false;
  if (!gift || gift.s === end) return true;
  // a gift staff applied writes no note where the order has none: the phone would read it as this order's stamp
  const kept = gift.k ? "CASE WHEN stamp_note IS NULL THEN NULL ELSE COALESCE(?,stamp_note) END" : "COALESCE(?,stamp_note)";
  await sql.run(`UPDATE order_book SET gift=?,record=?,stamp_note=${kept} WHERE id=? AND page_id=?`, giftText({ ...gift, s: end }),
    end === "lost" ? recordWithout(row!.record, gift) : row!.record, note ? JSON.stringify(note) : null, orderId, pageId);
  return true;
}

/** One order as staff's apply reads it: `got`: the guest has it; `off`: cancelled; `group`: it carries friends' stamps. */
export type CounterOrder = { state: string; off: boolean; got: boolean; createdAt: number; dueAt: number | null; group: boolean;
  claimKey: string | null; stampedAt: string | null; stampNote: string | null; stampTotalMinor: number | null; record: string | null; gift?: OrderGift };
export async function counterOrder(sql: OrderSql, pageId: string, orderId: string): Promise<CounterOrder | null> {
  const row = (await sql.all<{ state: string; off: number; got: number; created: number; due: number | null; grouped: number; claim: string | null; stamped: string | null;
    note: string | null; total: number | null; record: string | null; gift: string | null }>(`SELECT state,(guest_cancelled=1 OR staff_cancelled_at IS NOT NULL) AS off,
      (guest_got_at IS NOT NULL) AS got,created_at AS created,due_at AS due,(group_members IS NOT NULL OR friends_stamped IS NOT NULL) AS grouped,claim_key AS claim,
      claim_stamped_at AS stamped,stamp_note AS note,stamp_total_minor AS total,record,gift FROM order_book WHERE id=? AND page_id=? AND state<>'blocked'`, orderId, pageId))[0];
  if (!row) return null;
  const gift = giftFrom(row.gift);
  return { state: row.state, off: Number(row.off) === 1, got: Number(row.got) === 1, createdAt: Number(row.created), dueAt: row.due === null ? null : Number(row.due),
    group: Number(row.grouped) === 1, claimKey: row.claim, stampedAt: row.stamped, stampNote: row.note, stampTotalMinor: row.total === null ? null : Number(row.total),
    record: row.record, ...(gift ? { gift } : {}) };
}

/** What a put writes on the row beside the gift. */
export type GiftRowValues = { record: string | null; stampTotalMinor: number | null; claimKey: string | null };

/** Puts staff's gift on an order: one write, only while the row is still as it was read (`seen`), stands, is not with its guest, is
 * young enough (`sinceMs`, or its booked time) and has no gift, so two taps at once write once. */
export async function putGift(sql: OrderSql, pageId: string, orderId: string, gift: OrderGift, next: GiftRowValues, seen: CounterOrder, sinceMs: number): Promise<boolean> {
  return (await sql.run(`UPDATE order_book SET gift=?,record=?,stamp_total_minor=?,claim_key=? WHERE id=? AND page_id=? AND state=? AND gift IS NULL AND record IS ?
      AND claim_key IS ? AND claim_stamped_at IS ? AND guest_cancelled=0 AND staff_cancelled_at IS NULL AND guest_got_at IS NULL AND group_members IS NULL
      AND (created_at>=? OR due_at>=?)`, giftText(gift), next.record, next.stampTotalMinor, next.claimKey, orderId, pageId, seen.state, seen.record,
    seen.claimKey, seen.stampedAt, sinceMs, sinceMs)) > 0;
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
