// What the staff's live connection says (docs/specs/ui-refactor/UNRUNG_ORDERS.md), and the
// list of orders that rang no phone and are still waiting, as this app knows it. Pure; tested in tests/unit/owner-unrung.test.ts. The messages are
// written by the Worker's order book (workers/phase1-foundation/src/order-book-unrung.ts).
import type { BookedStep } from "../later/store";
import type { PagerOrder } from "../screens/pager-order";

/** `since` is when the order came, on this phone's clock. `pending`: its content arrived and is being saved. */
export type Waiting = { id: string; since: number; order: PagerOrder | null; pending?: boolean; failed?: boolean };
export type Unrung = { /** Whether the page has a cashier phone set up (the owner waits for it first). */ cashierPhone: boolean; waiting: Waiting[] };
export const NOTHING: Unrung = { cashierPhone: true, waiting: [] };

/** An order that was waiting when this phone asked for it, `age` ms after it came. */
export type Missed = { id: string; age: number; order: Record<string, unknown> };

export type StaffMessage =
  /** `later`: the list of booked orders comes next. `waiting`: the orders still waiting that are not sent on this connection
   * (absent from an older Worker), for catch-up.ts. */
  | { type: "hello"; cashierPhone: boolean; later?: boolean; open: Array<{ id: string; age: number }>; waiting?: Array<{ id: string; age: number }> }
  /** Answering "want" and "check". */
  | { type: "missed"; orders: Missed[] }
  | { type: "settled"; answered: string[]; cancelled: string[] }
  | { type: "order"; id: string; age: number; order: Record<string, unknown> }
  /** A new order as it comes, ahead of its push: it rings here; it is not one that rang no phone. */
  | { type: "ring"; id: string; order: Record<string, unknown> }
  | { type: "answered"; id: string; cancelled: boolean }
  /** The customer said "I got it", `age` ms ago. */
  | { type: "picked"; id: string; age: number }
  /** A gift on the order, or a request for one, changed (../order-gift/store.ts): `gift` and `giftAsk` replace both. */
  | { type: "gift"; id: string; gift?: unknown; giftAsk?: unknown }
  /** The booked orders to start on soon, as the connection opens, and then one that changed (../later/store.ts). */
  | { type: "booked"; list: unknown } | { type: "later"; step: BookedStep; remind: boolean };

const ORDER_ID = /^[0-9a-f-]{36}$/;
const isId = (value: unknown): value is string => typeof value === "string" && ORDER_ID.test(value);
const ageOf = (value: unknown) => (typeof value === "number" && value >= 0 ? value : 0);
const named = (list: unknown[]) => (list as Array<{ id?: unknown; age?: unknown }>).flatMap((entry) => (isId(entry?.id) ? [{ id: entry.id, age: ageOf(entry.age) }] : []));
const ids = (list: unknown) => (Array.isArray(list) ? list.filter(isId) : []);

/** A message of the live connection, or null for anything else (the "pong", a newer Worker's message). */
export function readStaffMessage(data: unknown): StaffMessage | null {
  if (typeof data !== "string" || !data.startsWith("{")) return null;
  let raw: Record<string, unknown>;
  try { raw = JSON.parse(data) as Record<string, unknown>; } catch { return null; }
  if (raw.type === "hello" && Array.isArray(raw.open)) {
    return { type: "hello", cashierPhone: raw.cashierPhone !== false, ...(raw.later === true ? { later: true } : {}),
      open: named(raw.open), ...(Array.isArray(raw.waiting) ? { waiting: named(raw.waiting) } : {}) };
  }
  if (raw.type === "missed" && Array.isArray(raw.orders)) {
    return { type: "missed", orders: (raw.orders as Array<{ id?: unknown; age?: unknown; order?: unknown }>).flatMap((one) => (isId(one?.id) && one.order && typeof one.order === "object"
      ? [{ id: one.id, age: ageOf(one.age), order: one.order as Record<string, unknown> }] : [])) };
  }
  if (raw.type === "settled") return { type: "settled", answered: ids(raw.answered), cancelled: ids(raw.cancelled) };
  if (raw.type === "booked") return { type: "booked", list: raw };
  if (!isId(raw.id)) return null;
  if (raw.type === "later" && typeof raw.now === "number") return { type: "later", step: raw as unknown as BookedStep, remind: raw.remind === true };
  if (raw.type === "order" && raw.order && typeof raw.order === "object") return { type: "order", id: raw.id, age: ageOf(raw.age), order: raw.order as Record<string, unknown> };
  if (raw.type === "ring" && raw.order && typeof raw.order === "object") return { type: "ring", id: raw.id, order: raw.order as Record<string, unknown> };
  if (raw.type === "gift") return { type: "gift", id: raw.id, gift: raw.gift, giftAsk: raw.giftAsk };
  if (raw.type === "picked") return { type: "picked", id: raw.id, age: ageOf(raw.age) };
  return raw.type === "answered" ? { type: "answered", id: raw.id, cancelled: raw.cancelled === true } : null;
}

const oldestFirst = (list: Waiting[]) => [...list].sort((a, b) => a.since - b.since);

/** The server's list of unanswered orders, on each connect. `gone` names those answered while this app was not connected. */
export function hello(state: Unrung, message: Extract<StaffMessage, { type: "hello" }>, now: number): { state: Unrung; gone: string[] } {
  const known = new Map(state.waiting.map((one) => [one.id, one]));
  const waiting = message.open.map((entry) => known.get(entry.id) ?? { id: entry.id, since: now - entry.age, order: null });
  const open = new Set(message.open.map((entry) => entry.id));
  return { state: { cashierPhone: message.cashierPhone, waiting: oldestFirst(waiting) }, gone: state.waiting.filter((one) => !open.has(one.id)).map((one) => one.id) };
}

/** Adds an order, or changes what is known of it; it keeps the time it was first heard of. */
export function put(state: Unrung, id: string, since: number, change: Partial<Waiting>): Unrung {
  const found = state.waiting.find((one) => one.id === id);
  const next = { ...(found ?? { id, since, order: null }), ...change };
  return { ...state, waiting: oldestFirst(found ? state.waiting.map((one) => (one.id === id ? next : one)) : [...state.waiting, next]) };
}

export const remove = (state: Unrung, id: string): Unrung => ({ ...state, waiting: state.waiting.filter((one) => one.id !== id) });

/** How long the cashier has before the owner is shown an order nobody answered. */
export const OWNER_WAITS_MS = 3 * 60_000;
export const ownerDueAt = (state: Unrung, one: Waiting): number => one.since + (state.cashierPhone ? OWNER_WAITS_MS : 0);
