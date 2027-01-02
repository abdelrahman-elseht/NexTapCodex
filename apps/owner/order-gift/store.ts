// What the staff app knows of a customer's gift on each order (the Worker's domain/order-book-ask.ts StaffGift): the gift staff
// put on it and the latest request for one. Fed by the order's card check (../screens/order-made.tsx), the staff's live
// connection (../unrung/use-unrung.ts) and the cashier's own gift calls; each replaces both fields. Kept on the phone for two
// days, so a reload with no connection still shows the new total. Also the total an order reads with it (`giftedOrder`).
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { StaffGift } from "@/workers/phase1-foundation/src/domain/order-book-ask";
import type { GiftReply } from "../screens/order-stamp";
import type { PagerOrder } from "../screens/pager-order";

export type { StaffGift };
export type GiftOnOrder = NonNullable<StaffGift["gift"]>;
export type GiftAsked = NonNullable<StaffGift["giftAsk"]>;

export const GIFTS_KEY = "nextap.owner.orderGifts";
const KEEP_MS = 48 * 3_600_000, KEEP_MAX = 50;
const NONE: StaffGift = {};

type Kept = { at: number; g: StaffGift };
let kept: Map<string, Kept> | null = null;
const marks = new Map<string, number>();
const listeners = new Set<() => void>();
const reconnected = new Set<() => void>();

const text = (value: unknown) => typeof value === "string" ? value.slice(0, 120) : "";
const amount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

/** Only the fields this app knows, so an older or newer Worker's answer never breaks a card. */
export function readGift(value: unknown): StaffGift {
  const raw = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const gift = raw.gift as Record<string, unknown> | undefined, ask = raw.giftAsk as Record<string, unknown> | undefined;
  const state = gift && (["held", "used", "lost", "back"] as const).find((one) => one === gift.state);
  const asked = ask && (["waiting", "declined", "expired", "done", "refused"] as const).find((one) => one === ask.state);
  return {
    ...(gift && state && amount(gift.totalMinor) ? { gift: { en: text(gift.en), ar: text(gift.ar), totalMinor: gift.totalMinor, currency: text(gift.currency), state,
      ...(amount(gift.service) ? { service: gift.service } : {}), ...(amount(gift.tax) ? { tax: gift.tax } : {}), ...(amount(gift.itemsOffMinor) ? { itemsOffMinor: gift.itemsOffMinor } : {}) } } : {}),
    ...(ask && asked && amount(ask.totalMinor) && amount(ask.withGiftMinor) && amount(ask.until) ? { giftAsk: { en: text(ask.en), ar: text(ask.ar), totalMinor: ask.totalMinor,
      withGiftMinor: ask.withGiftMinor, currency: text(ask.currency), until: ask.until, by: text(ask.by), state: asked, ...(typeof ask.reason === "string" ? { reason: text(ask.reason) } : {}) } } : {}),
  };
}

function all(): Map<string, Kept> {
  if (kept) return kept;
  kept = new Map();
  try {
    const rows = JSON.parse(localStorage.getItem(GIFTS_KEY) ?? "[]") as Array<[string, Kept]>;
    for (const [id, row] of rows) if (Date.now() - row.at < KEEP_MS) kept.set(id, { at: row.at, g: readGift(row.g) });
  } catch { /* no storage, or not ours: nothing is kept */ }
  return kept;
}

/** Changes with every write of an order's gift, so an answer asked before a newer word is dropped. */
export const giftMark = (orderId: string): number => marks.get(orderId) ?? 0;

/** Replaces what is known of an order's gift. `since`: the mark read before the request was sent. */
export function setOrderGift(orderId: string, value: unknown, since?: number): void {
  if (since !== undefined && since !== giftMark(orderId)) return;
  const next = readGift(value), rows = all(), before = rows.get(orderId)?.g;
  marks.set(orderId, giftMark(orderId) + 1);
  if (JSON.stringify(before ?? NONE) === JSON.stringify(next)) return;
  rows.delete(orderId);
  if (next.gift || next.giftAsk) rows.set(orderId, { at: Date.now(), g: next });
  while (rows.size > KEEP_MAX) rows.delete(rows.keys().next().value!);
  try { localStorage.setItem(GIFTS_KEY, JSON.stringify([...rows])); } catch { /* private mode: kept while the app is open */ }
  listeners.forEach((listener) => listener());
}

export const orderGiftNow = (orderId: string | undefined): StaffGift => (orderId && all().get(orderId)?.g) || NONE;

export function subscribeGifts(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }

export function useOrderGift(orderId: string | undefined): StaffGift {
  return useSyncExternalStore(subscribeGifts, () => orderGiftNow(orderId), () => NONE);
}

/** The live connection is back after a break: a gift may have changed while nothing was heard. */
export const giftsReconnected = () => reconnected.forEach((listener) => listener());

/** `read` runs when the connection is back, so an open order asks its card check once. Nothing is asked on a timer. */
export function useGiftReread(read: (() => void) | undefined): void {
  const run = useRef(read);
  run.current = read;
  useEffect(() => {
    const again = () => run.current?.();
    reconnected.add(again);
    window.addEventListener("online", again);
    return () => { reconnected.delete(again); window.removeEventListener("online", again); };
  }, []);
}

/** The order as staff should read it with `gift` on it. A copy that does not have the gift yet (the push, this phone's history)
 * gets the new total and names the gift (`gifted`); one that has a gift since gone back or lost gets the old total again.
 * `off`: the order is cancelled or ignored, so a gift takes nothing off it. `at`: the places of the gone gifts among the offers, where
 * another gift of the same name still counts. */
export function giftedOrder<T extends PagerOrder>(order: T, gift: (GiftOnOrder & { at?: number[] }) | undefined, off = false): T {
  const prices = order.prices;
  if (!gift || !prices || (gift.currency && gift.currency !== prices.currency)) return order;
  const difference = prices.total - gift.totalMinor;
  if (gift.state === "held" || gift.state === "used") {
    return !off && difference > 0 ? { ...order, prices: { ...prices, total: gift.totalMinor }, gifted: { en: gift.en, ar: gift.ar, off: difference,
      ...(gift.itemsOffMinor && gift.itemsOffMinor <= difference ? { itemsOff: gift.itemsOffMinor } : {}) } } : order;
  }
  if (difference >= 0) return order;
  // the gift is a line of its own among the offers (order-pricing.ts), so the subtotal stands; the charges were on what was left
  const own = new Set([gift.en, gift.ar].flatMap((name) => [`Gift: ${name}`, `هدية: ${name}`]));
  const keep = (order.offers ?? []).map((line, place) => gift.at ? !gift.at.includes(place) : !own.has(line));
  return { ...order, prices: { ...prices, service: gift.service ?? prices.service, tax: gift.tax ?? prices.tax, total: gift.totalMinor },
    ...(order.offers ? { offers: order.offers.filter((_, at) => keep[at]) } : {}), ...(order.offerMinors ? { offerMinors: order.offerMinors.filter((_, at) => keep[at]) } : {}) };
}

/** `told`: this phone's own Confirm said what became of the gifts the guest sent, which the card check does not tell. */
export function useGiftedOrder<T extends PagerOrder | null>(order: T, off = false, told?: GiftReply | null): T {
  const { gift } = useOrderGift(order?.id);
  return useMemo(() => {
    const lost = told?.state === "lost" && told.totalMinor !== undefined ? { ...told, state: "lost" as const, totalMinor: told.totalMinor, currency: told.currency ?? "" } : undefined;
    return order ? giftedOrder(order, gift ?? lost, off) as T : order;
  }, [order, gift, off, told]);
}
