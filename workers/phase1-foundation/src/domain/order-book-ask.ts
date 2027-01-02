// Owns a cashier's request for a customer's gift on an order, on the order's own row (order_book.gift_ask, schema 12): what it
// says, what the guest's page and the staff's screens are told of it and of a gift staff applied, and its two statements. Excludes
// who may ask and answer and what an answer does (domain/loyalty-gift-ask.ts), and the gift itself (order-book-gift.ts).
import { giftFrom, giftNames, giftsOf, goneFrom, itemsOff, type GiftEnd } from "./order-book-gift";
import { readRecord } from "./order-records";
import type { OrderSql } from "./order-book-schema";

/** How long the customer has to answer. */
export const ASK_MS = 10 * 60_000;

/** i, n: the asking cashier's id and name; g: the gift's name, English and Arabic; t, w: the order's total now and with it, in minor
 * units of c; at: when asked. s: none while it waits; answering: a right PIN is putting the gift on; r: why it could not be. */
export type GiftAsk = { i: string; n: string; g: [string, string]; t: number; w: number; c: string; at: number; s?: "answering" | "declined" | "done" | "refused"; r?: string };
export function askFrom(text: string | null | undefined): GiftAsk | undefined {
  if (!text) return undefined;
  try { return JSON.parse(text) as GiftAsk; } catch { return undefined; }
}

const named = (ask: GiftAsk) => ({ en: ask.g[0], ar: ask.g[1], totalMinor: ask.t, withGiftMinor: ask.w, currency: ask.c, until: ask.at + ASK_MS });
export type GuestAsk = ReturnType<typeof named>;

/** What the order's own phone is told while a request waits for it. */
export function guestAsk(askText: string | null | undefined, giftText: string | null | undefined, now: number): { giftAsk?: GuestAsk } {
  const ask = askFrom(askText);
  return ask && !ask.s && !giftText && now < ask.at + ASK_MS ? { giftAsk: named(ask) } : {};
}

/** The order's record, read from its row only when it has a gift. */
export const GIFT_RECORD = "CASE WHEN gift IS NOT NULL THEN record END AS record";

/** `gift`: one staff applied to this order, or, on a cancelled or ignored order, one from the guest's cart too, with the total the order
 * now reads (a lost or returned one: without it, with its service charge and tax). `itemsOffMinor`: what one that counts took off before service and tax, when that is known exactly
 * (order-book-gift.ts itemsOff). `giftAsk`: the
 * latest request and how it stands; `reason`: why the gift could not go on, about the gift only, never about the customer's PIN. */
export type StaffGift = {
  gift?: { en: string; ar: string; totalMinor: number; currency: string; state: "held" | GiftEnd; service?: number; tax?: number; itemsOffMinor?: number };
  giftAsk?: ReturnType<typeof named> & { by: string; state: "waiting" | "declined" | "expired" | "done" | "refused"; reason?: string };
};
/** `record`: the order's record as its row has it now. */
export function staffGift(giftText: string | null | undefined, askText: string | null | undefined, now: number, off = false, record?: { id: string; text: string | null }): StaffGift {
  const gift = giftFrom(giftText), ask = askFrom(askText), gone = goneFrom(gift, off), [en, ar] = giftNames(giftsOf(gift));
  const taken = gift && record && !gone ? itemsOff(gift, readRecord(record.id, record.text)?.sale) : undefined;
  const on = gift && (gift.k || (off && gone && gift.x.prices)) ? { en, ar, currency: gift.x.prices?.currency ?? "", state: gone ?? gift.s ?? "held" as const,
    totalMinor: gone ? gift.x.prices?.total ?? gift.k!.t : gift.k!.t, ...(gone && gift.x.prices ? { service: gift.x.prices.service, tax: gift.x.prices.tax } : {}), ...(taken ? { itemsOffMinor: taken } : {}) } : undefined;
  const state = !ask ? undefined : gift?.k || ask.s === "done" ? "done" as const : ask.s === "declined" || ask.s === "refused" ? ask.s
    : now < ask.at + ASK_MS ? "waiting" as const : "expired" as const;
  return { ...(on ? { gift: on } : {}), ...(ask && state ? { giftAsk: { ...named(ask), by: ask.n, state, ...(state === "refused" && ask.r ? { reason: ask.r } : {}) } } : {}) };
}

/** A request as its order reads now. `mine`: the phone that asks may answer it, by the proof "I got it" takes (order-book-made.ts
 * received): the phone that sent the order, or whoever holds the id of one a waiter scanned in. `open`: not cancelled, ignored or
 * received. */
export type AskRow = { text: string | null; claimKey: string | null; mine: boolean; open: boolean };

/** `device`: the answering guest phone's key ("" for a phone with none); absent for staff, who answer nothing with it. */
export async function readAsk(sql: OrderSql, pageId: string, orderId: string, device?: string): Promise<AskRow | null> {
  const row = (await sql.all<{ ask: string | null; claim: string | null; mine: number; open: number }>(`SELECT gift_ask AS ask,claim_key AS claim,(device_key=? OR scanned=1) AS mine,
    (state IN ('waiting','done') AND guest_cancelled=0 AND staff_cancelled_at IS NULL AND guest_got_at IS NULL) AS open
    FROM order_book WHERE id=? AND page_id=? AND state<>'blocked'`, device ?? "", orderId, pageId))[0];
  return row ? { text: row.ask, claimKey: row.claim, mine: Number(row.mine) === 1, open: Number(row.open) === 1 } : null;
}

/** Writes the request. Without `from`, a new one, replacing any before it, on an order that has no gift; with it, only while the
 * row still reads `from`, so of two answers at once one wins. */
export async function swapAsk(sql: OrderSql, pageId: string, orderId: string, to: string | null, from?: string): Promise<boolean> {
  return (await sql.run(`UPDATE order_book SET gift_ask=? WHERE id=? AND page_id=? AND state<>'blocked' AND ${from === undefined ? "gift IS NULL" : "gift_ask=?"}`,
    to, orderId, pageId, ...(from === undefined ? [] : [from]))) > 0;
}

export async function orderStaffGift(sql: OrderSql, pageId: string, orderId: string, now: number): Promise<StaffGift> {
  const row = (await sql.all<{ gift: string | null; ask: string | null; off: number; record: string | null }>(`SELECT gift,gift_ask AS ask,${GIFT_RECORD},
    (state='ignored' OR guest_cancelled=1 OR staff_cancelled_at IS NOT NULL) AS off FROM order_book WHERE id=? AND page_id=?`, orderId, pageId))[0];
  return staffGift(row?.gift, row?.ask, now, Number(row?.off) === 1, row && { id: orderId, text: row.record });
}
