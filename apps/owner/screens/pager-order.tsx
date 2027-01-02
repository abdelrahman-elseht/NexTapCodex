// The pager order as a notification carries it: reading it from the address's `#order=` part (put there by
// public/pager-sw.js, or by order history from what the Worker or this phone kept; the part is never sent to a server),
// keeping only the fields this app knows, writing it back for order history, and moving an open app to the order a tapped
// notification sent. The owner's page for one order is order-page.tsx; the cashier's is counter/orders/. A delivery or
// pickup order carries the guest's WhatsApp number. How long the server keeps an order: docs/DATA_MODEL.md.
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { clipWords } from "../clip-words";
import type { ConfirmOutcome, StampOutcome } from "./order-stamp";

/** A priced order's line (routes/pager.ts): `p` its price for the quantity in minor units, or `x` why the page no longer offers it; `d` sold at an
 * offer price. */
export type PagerOrderItem = { n: string; q: number; o?: string[]; p?: number; x?: "gone" | "sold_out" | "off_time" | "option" | "not_on_menu" | "unchecked"; d?: 1 };
/** `gift`: the name of the ready gift used next (`lg`); none when no gift is ready, on an older order, or on one too long to carry it. */
export type CardStanding = { stamps: number; needed: number; ready: number; taken: number; gift?: { en: string; ar: string } };
/** A priced order's totals in minor units, from the published menu (`pr` in the push): staff charge `total`. */
export type PagerOrderPrices = { subtotal: number; service: number; tax: number; delivery: number; total: number; currency: string };
export type PagerOrder = { table: string; name: string; items: PagerOrderItem[]; note: string; truncated: number; receivedAt: number;
  /** Server id for Done / Ignore (orders sent before the order limits have none). */ id?: string;
  /** The guest's phone had an order ignored, or kept hitting the order limits, in the last day. */ flagged?: boolean;
  /** The server saw the same items from this table or phone number in the last 10 minutes. */ repeat?: boolean;
  /** A delivery or pickup order (a table order has none), with the guest's WhatsApp number and the address or pickup time. */
  mode?: "delivery" | "pickup"; phone?: string; details?: string;
  /** The checkout offers on the order, one line each (`of` in the push); on a priced order the server's own, with amounts. */ offers?: string[];
  /** A priced order's offer amounts, in the order of `offers` (`om`). */ offerMinors?: number[];
  /** A priced order's totals; an order from an older guest page has none. */ prices?: PagerOrderPrices;
  /** The delivery form's building / floor / apartment line, kept apart from the street and area in `details`. */ building?: string;
  /** The guest's delivery instructions (gate code, landmark), kept apart from the address. */ instructions?: string;
  /** Staff can stamp this order with one tap (loyalty was on when it came). */ stamp?: boolean;
  /** The customer's loyalty card before this order (`lc`): stamps toward the next free item, items ready and taken. */ card?: CardStanding;
  /** A table order with no number, loyalty on: staff can type the guest's WhatsApp number to stamp it. */ stampByPhone?: boolean;
  /** A group order: its stamp also stamps this many other guests' cards (names never come to staff). */ groupStamps?: number;
  /** The guest's loyalty gift (`gf`): on the order, first among its offers, or asked for and not available. */ gift?: "used" | "missed";
  /** Set on screen only (../order-gift/store.ts): a gift staff put on the order that this copy of it did not have, what it takes off the
   * total, and off the items before service and tax when the server gives that exactly. */ gifted?: { en: string; ar: string; off: number; itemsOff?: number };
  /** The guest's countdown after a confirm, in minutes (`ri`). */ readyInMinutes?: number;
  /** An order for a later time (`lt`, `ls`): when the guest wants it and when staff should start (ms). */ due?: number; start?: number;
  /** Opened from the guest's cancel notification (pager-sw.js); `receivedAt` is 0 when this phone no longer had the order. */ cancelled?: boolean };
/** What Confirm or Stamp sends about the guests: a typed number (it goes on a card with the order's name), the other group
 *  guests stamped with it, and staff's word that the bill reached the owner's minimum. */
export type StampGuest = { phone?: string; firstName?: string; group?: number; meetsMinimum?: boolean };
/** Marks the order on the server, and with `stamp` asks Confirm to stamp it too; false when nothing was saved. The owner app
 *  and the cashier screen each pass their own route. */
export type MarkPagerOrder = (orderId: string, action: "done" | "ignore", stamp?: StampGuest) => Promise<false | ConfirmOutcome>;
/** Stamps a confirmed order on the server with this retry key (after an undo, a refusal staff can answer, or a failed try). */
export type StampPagerOrder = (orderId: string, idempotencyKey: string, guest?: StampGuest) => Promise<StampOutcome>;
/** The two steps after Confirm's stamp: undo it, or stamp the group guests a Confirm left out. An error code when it failed. */
export type OrderStampStep = (orderId: string, step: "undo-stamp" | "stamp-group", body: { eventId: string } | { group: number }) => Promise<{ ok: true; groupStamped?: number | undefined } | { ok: false; error: string }>;

/** Staff can mark an order ready or cancel it for a day, as the server does. */
export const MADE_FOR_MS = 24 * 3_600_000;

const text = (value: unknown, max: number) => typeof value === "string" ? clipWords(value, max) : "";

/** Reads `#order=<base64url JSON>`; anything that does not look like an order is ignored. The length limit covers the largest
 *  order history can open: 40 lines of 8 choices in Arabic, which is far more than one notification holds. */
export function readPagerOrder(hash: string): PagerOrder | null {
  const match = /^#order=([A-Za-z0-9_-]{1,100000})$/.exec(hash);
  if (!match) return null;
  try {
    const base64 = match[1]!.replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    return cleanPagerOrder(JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>);
  } catch {
    return null;
  }
}

/** An amount in minor units as a priced order carries it. */
const minor = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) < 1e9;
const when = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 1.6e12;
/** Keeps only the order fields this app knows, in their limits. Also used for orders kept on the phone (order-history/). */
export function cleanPagerOrder(raw: Record<string, unknown>): PagerOrder {
  const items = Array.isArray(raw.items) ? raw.items.slice(0, 40).flatMap((item): PagerOrderItem[] => {
    if (!item || typeof item !== "object") return [];
    const entry = item as Record<string, unknown>;
    const options = Array.isArray(entry.o) ? entry.o.slice(0, 8).map((option) => text(option, 60)).filter(Boolean) : [];
    const quantity = Number(entry.q);
    const problem = entry.x === "gone" || entry.x === "sold_out" || entry.x === "off_time" || entry.x === "option" || entry.x === "not_on_menu" || entry.x === "unchecked" ? entry.x as NonNullable<PagerOrderItem["x"]> : null;
    return [{ n: text(entry.n, 120), q: Number.isInteger(quantity) && quantity > 0 && quantity < 100 ? quantity : 1, ...(options.length ? { o: options } : {}),
      ...(problem ? { x: problem } : minor(entry.p) ? { p: entry.p, ...(entry.d === 1 ? { d: 1 as const } : {}) } : {}) }];
  }) : [];
  const offerList = Array.isArray(raw.offers) ? raw.offers.slice(0, 6).map((line) => text(line, 80)) : [];
  const offers = offerList.filter(Boolean);
  const offerMinors = offers.length && offers.length === offerList.length && Array.isArray(raw.offerMinors) && raw.offerMinors.length === offers.length && raw.offerMinors.every(minor)
    ? raw.offerMinors as number[] : null;
  const priced = raw.prices && typeof raw.prices === "object" ? raw.prices as Record<string, unknown> : null;
  const prices = priced && ["subtotal", "service", "tax", "delivery", "total"].every((key) => minor(priced[key])) && typeof priced.currency === "string" && /^[A-Z]{3}$/.test(priced.currency)
    ? { subtotal: priced.subtotal as number, service: priced.service as number, tax: priced.tax as number, delivery: priced.delivery as number, total: priced.total as number, currency: priced.currency } : null;
  const receivedAt = Number(raw.receivedAt);
  const id = typeof raw.id === "string" && /^[0-9a-f-]{36}$/.test(raw.id) ? raw.id : null;
  const mode = raw.mode === "delivery" || raw.mode === "pickup" ? raw.mode : null;
  const phone = typeof raw.phone === "string" && /^\d{7,15}$/.test(raw.phone) ? raw.phone : null;
  const details = mode ? text(raw.details, 200) : "";
  const building = mode === "delivery" ? text(raw.building, 100) : "";
  const instructions = mode === "delivery" ? text(raw.instructions, 100) : "";
  const stood = raw.card && typeof raw.card === "object" ? raw.card as Record<string, unknown> : null;
  const named = stood?.gift && typeof stood.gift === "object" ? stood.gift as Record<string, unknown> : {}, gift = { en: text(named.en, 60), ar: text(named.ar, 60) };
  const card = stood && ["stamps", "needed", "ready", "taken"].every((key) => minor(stood[key])) && (stood.needed as number) > 0
    ? { stamps: stood.stamps as number, needed: stood.needed as number, ready: stood.ready as number, taken: stood.taken as number, ...((stood.ready as number) > 0 && gift.en && gift.ar ? { gift } : {}) } : null;
  return { table: text(raw.table, 12), name: text(raw.name, 40), items, note: text(raw.note, 100), truncated: Math.max(0, Math.min(40, Number(raw.truncated) || 0)), receivedAt: Number.isFinite(receivedAt) ? receivedAt : Date.now(),
    ...(id ? { id } : {}), ...(raw.flagged === true ? { flagged: true } : {}), ...(raw.repeat === true ? { repeat: true } : {}),
    ...(mode ? { mode } : {}), ...(phone ? { phone } : {}), ...(details ? { details } : {}), ...(building ? { building } : {}), ...(instructions ? { instructions } : {}), ...(phone && id && raw.stamp === true ? { stamp: true } : {}), ...(offers.length ? { offers } : {}), ...(card && id ? { card } : {}),
    ...(offerMinors ? { offerMinors } : {}), ...(prices ? { prices } : {}),
    ...(!mode && !phone && id && raw.stampByPhone === true ? { stampByPhone: true } : {}),
    ...(!mode && id && Number.isInteger(raw.groupStamps) && (raw.groupStamps as number) > 0 && (raw.groupStamps as number) <= 30 ? { groupStamps: raw.groupStamps as number } : {}),
    ...(id && Number.isInteger(raw.readyInMinutes) && (raw.readyInMinutes as number) > 0 && (raw.readyInMinutes as number) <= 240 ? { readyInMinutes: raw.readyInMinutes as number } : {}),
    ...(mode && id && when(raw.due) && when(raw.start) && raw.start <= raw.due ? { due: raw.due, start: raw.start } : {}),
    ...(raw.gift === "used" || raw.gift === "missed" ? { gift: raw.gift } : {}), ...(raw.cancelled === true ? { cancelled: true } : {}) };
}

/** The `#order=` part for an order kept on this phone, so order history can open its card again (Done, Stamp). */
export function pagerOrderHash(order: PagerOrder): string {
  const bytes = new TextEncoder().encode(JSON.stringify(order));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `#order=${btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
}

/** Moves an already open owner app to the order a notification tap sent, so the owner is not asked to sign in again. */
export function usePagerOpenMessages() {
  const navigate = useNavigate();
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown; url?: unknown } | null;
      if (data?.type !== "nextap-pager-open" || typeof data.url !== "string") return;
      const url = new URL(data.url, window.location.origin);
      if (url.origin !== window.location.origin || !url.pathname.startsWith("/owner/")) return;
      navigate(`${url.pathname}${url.hash}`);
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [navigate]);
}
