// Owns the loyalty gift on an order's own row (order_book.gift, schema 9): what the order used, its amount, the same order's money without it,
// and what became of it. It is written with the order's insert, so an order without a gift writes what it did before, or later by staff's
// apply (loyalty-gift-counter.ts), with the order's new record, in one conditional write. Which gift still counts on its order (goneFrom). Statements over the page's order book for
// domain/order-book.ts. Excludes the card the gift comes from (loyalty-gift-hold.ts).
import type { OrderSql } from "./order-book-schema";
import type { StampNote } from "./loyalty-win";
import { charges, type ChargeSettings } from "./order-pricing";
import type { OrderSale, RecordPrices } from "./order-records";

/** used: staff confirmed, and the card gave it. lost: it was gone by then (given elsewhere), so staff charge the total without it.
 * back: the confirmed order was cancelled and the gift is on the card again. */
export type GiftEnd = "used" | "lost" | "back";
/** c: the card; g: the gift; u: the gifts the card had used (loyalty-win.ts usedMark); m: what it took off, in minor units; n: its name, English
 * and Arabic; x: the sale without it, as the record keeps it; s: what became of it, once staff answered. k: on a gift staff applied
 * (loyalty-gift-counter.ts), the cashier (i: id, n: name, recorded as who gave it) and t, the order's total with it. The order's phone
 * proved nothing for such a gift, so it never gets a gift code from it. f: a friend's gift in a shared cart, whose phone did not send the
 * order, so its card is never told to the one that did. On an order with several people's gifts, `more` has the others, each with its own end, m is each one's
 * part (d: off the delivery fee), x is the sale without any of them, and b what its service and tax are worked out from, for the total when
 * only some are lost. */
export type GiftPart = { c: string; g: string; u: number; m: number; n: [string, string]; s?: GiftEnd; f?: 1; d?: 1 };
export type OrderGift = GiftPart & { x: Pick<OrderSale, "offers" | "offerIds" | "offerMinors" | "prices">;
  k?: { i: string; n: string; t: number }; more?: GiftPart[]; b?: { net: number; charges: ChargeSettings } };
/** Every gift on the order, the first one (the order's own object) included; in the order of the record's offers. */
export const giftsOf = (gift: OrderGift | undefined): GiftPart[] => gift ? [gift, ...(gift.more ?? [])] : [];
/** The names of some of them, in one line for each language. */
export const giftNames = (parts: readonly GiftPart[]): [string, string] => [parts.map(({ n }) => n[0]).join(" + "), parts.map(({ n }) => n[1]).join(" + ")];

export const giftText = (gift: OrderGift | null | undefined): string | null => gift ? JSON.stringify(gift) : null;
export function giftFrom(text: string | null | undefined): OrderGift | undefined {
  if (!text) return undefined;
  try { return JSON.parse(text) as OrderGift; } catch { return undefined; }
}
/** For a result that carries the order's gift, when it has one. */
export const withOrderGift = (text: string | null | undefined): { gift?: OrderGift } => { const gift = giftFrom(text); return gift ? { gift } : {}; };

/** What a gift staff applied took off the items before service and tax, when that is exactly its own amount (m); `sale`: the order's record
 * with it. Undefined when it is not: a gift worth the delivery fee (free delivery comes off the fee, and nothing here tells it from money off
 * of the same amount), or one that changed what the page's offers take off (it replaces them, or its item left them less to work on). */
export function itemsOff(gift: OrderGift, sale: Pick<OrderSale, "offerMinors"> | undefined): number | undefined {
  const [own, ...rest] = sale?.offerMinors ?? [], before = gift.x.offerMinors ?? [], fee = gift.x.prices?.delivery;
  return gift.k && fee !== undefined && gift.m > 0 && gift.m !== fee && own === gift.m && rest.join() === before.join() ? gift.m : undefined;
}

/** What the guest's page is told of a gift staff applied, while it stands: the order's new total and the gift's name. */
export type AppliedGift = { total: number; currency: string; en: string; ar: string };
export function appliedGift(text: string | null | undefined): { applied?: AppliedGift } {
  const gift = giftFrom(text);
  return gift?.k && gift.s !== "lost" && gift.s !== "back" ? { applied: { total: gift.k.t, currency: gift.x.prices?.currency ?? "", en: gift.n[0], ar: gift.n[1] } } : {};
}

const endOf = ({ s }: GiftPart, off: boolean) => s === "lost" || s === "back" ? s : off && !s ? "back" as const : null;
/** A gift, staff's or from the guest's cart, that no longer counts on its order: lost or back as written, or, on an order called off
 * (`off`: cancelled or ignored), one never spent, whose hold went with it. Null while it counts (held or used), or while one of several does. */
export function goneFrom(gift: OrderGift | undefined, off: boolean): "lost" | "back" | null {
  const ends = giftsOf(gift).map((part) => endOf(part, off));
  return !ends.length || ends.includes(null) ? null : ends.includes("back") ? "back" : "lost";
}
const counting = (gift: OrderGift, off: boolean) => giftsOf(gift).filter((part) => !endOf(part, off));

/** The order's money with the gifts that still count on it (`left`): service and tax worked out again on what they leave. */
function pricesWith(gift: OrderGift, left: readonly GiftPart[]): RecordPrices | undefined {
  const plain = gift.x.prices;
  if (!plain || !left.length || !gift.b) return plain;
  const off = left.reduce((sum, part) => sum + part.m, 0), now = charges([{ amountMinor: left.reduce((net, part) => net - (part.d ? 0 : part.m), gift.b.net) }], gift.b.charges);
  return { ...plain, service: now.serviceMinor, tax: now.taxMinor, total: plain.total - off - (plain.service - now.serviceMinor) - (plain.tax - now.taxMinor) };
}
/** The order's money without the gifts that were lost, or undefined when none was. */
export const pricesWithoutLost = (gift: OrderGift): RecordPrices | undefined => giftsOf(gift).some((part) => part.s === "lost") ? pricesWith(gift, counting(gift, false)) : undefined;

/** For the phone that sent the order: what became of its own gift, and the new total when any gift on the order was lost. */
export function endedGift(gift: OrderGift | undefined): { gift?: GiftEnd; total?: number } {
  const total = gift && pricesWithoutLost(gift)?.total;
  return { ...(gift?.s && !gift.f ? { gift: gift.s } : {}), ...(total === undefined ? {} : { total }) };
}

/** The order's record as it stands, without a gift gone from it: what the history and totals read. The row keeps its own, so a
 * Confirm after an Ignore still reads the gift on the order. */
export function standingRecord(text: string | null, gift: OrderGift | undefined, off: boolean): string | null {
  const left = gift ? counting(gift, off) : [];
  return !gift || left.length === giftsOf(gift).length ? text : recordWith(text, gift, left);
}

/** The order's gift and whether the order stands: `confirmed` is staff's confirm, not cancelled since. */
export async function orderGift(sql: OrderSql, pageId: string, orderId: string): Promise<{ gift: OrderGift; confirmed: boolean } | null> {
  const row = (await sql.all<{ gift: string | null; confirmed: number }>(`SELECT gift,(state='done' AND guest_cancelled=0 AND staff_cancelled_at IS NULL) AS confirmed
    FROM order_book WHERE id=? AND page_id=?`, orderId, pageId))[0];
  const gift = giftFrom(row?.gift);
  return gift ? { gift, confirmed: Number(row!.confirmed) === 1 } : null;
}

/** Writes what became of the gift (of several, the one of `card`), with the guest's new count for their page (`note`), in one write. A lost gift also leaves the order's
 * record, so the day's money is what staff charge; with several gifts the record stays and is read through standingRecord. False, with nothing written: the gift was to be written as used or lost, but the
 * order was cancelled meanwhile, so the gift goes back instead (loyalty-gift-settle.ts). */
export async function settleGift(sql: OrderSql, pageId: string, orderId: string, end: GiftEnd, note: StampNote | null, card?: string): Promise<boolean> {
  const row = (await sql.all<{ gift: string | null; record: string | null; off: number }>(
    "SELECT gift,record,(guest_cancelled=1 OR staff_cancelled_at IS NOT NULL) AS off FROM order_book WHERE id=? AND page_id=?", orderId, pageId))[0];
  const gift = giftFrom(row?.gift);
  if (!gift) return true;
  if (end !== "back" && Number(row!.off) === 1) return false;
  const part = giftsOf(gift).find(({ c }) => c === card) ?? gift;
  if (part.s === end) return true;
  part.s = end;
  // a gift staff applied writes no note where the order has none: the phone would read it as this order's stamp
  const kept = gift.k ? "CASE WHEN stamp_note IS NULL THEN NULL ELSE COALESCE(?,stamp_note) END" : "COALESCE(?,stamp_note)";
  await sql.run(`UPDATE order_book SET gift=?,record=?,stamp_note=${kept} WHERE id=? AND page_id=?`, giftText(gift),
    end === "lost" && !gift.more ? recordWith(row!.record, gift, []) : row!.record, note ? JSON.stringify(note) : null, orderId, pageId);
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

/** The record with only the gifts in `left` on it. */
function recordWith(text: string | null, gift: OrderGift, left: readonly GiftPart[]): string | null {
  if (!text) return text;
  try {
    const record = JSON.parse(text) as { s?: OrderSale };
    if (!record.s) return text;
    const parts = giftsOf(gift), { offers, offerIds, offerMinors } = record.s;
    const keep = <T>(list: T[] | undefined) => list?.filter((_, at) => at >= parts.length || left.includes(parts[at]!));
    const priced = left.length ? { offers: keep(offers), offerIds: keep(offerIds), offerMinors: keep(offerMinors), prices: pricesWith(gift, left) }
      : { offers: undefined, offerIds: undefined, offerMinors: undefined, prices: undefined, ...gift.x };
    return JSON.stringify({ ...record, s: { ...record.s, ...priced } });
  } catch { return text; }
}
