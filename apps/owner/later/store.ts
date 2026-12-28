// The page's booked orders as this app knows them (the Worker's domain/order-book-later.ts). The Worker's live connection brings those to
// start on within a day as it opens, and each change after that (use-later.ts), so nothing is asked and nothing is polled; "Time to start"
// comes from the start times already here. A request reads the list only for an order it does not know, or when the Later tab is opened
// with more to show. Times are moved onto this phone's clock.
import { useSyncExternalStore } from "react";
import { fromServer, type ServerOrder } from "../order-history/server";
import type { KeptOrder } from "../order-history/store";

/** `waiting`: nobody confirmed it yet. `startedAt`: someone pressed "Start making". */
export type BookedRow = KeptOrder & { due: number; start: number; waiting?: true; startedAt?: number };
export type Booked = { /** When the list was read; null before the first answer. */ readAt: number | null; rows: BookedRow[]; /** How many more start after those listed. */ more: number };
/** What the live connection says of one booked order (BookedStep there). */
export type BookedStep = { id: string; now: number; gone?: true; state?: "waiting" | "confirmed"; doneAt?: number; started?: number; readyAt?: number };
type Answer = { now: number; more?: number; orders: Array<ServerOrder & { due: number; start: number; started?: number; readyAt?: number }> };
/** One screen's own requests: the cashier's or the owner's. `start` answers an error code, or null when it was saved. */
export type LaterCalls = { pageId: string; read: () => Promise<unknown>; start: (orderId: string) => Promise<string | null> };

export const NO_BOOKED: Booked = { readAt: null, rows: [], more: 0 };
let state: Booked = NO_BOOKED;
let calls: LaterCalls | null = null;
let asking: Promise<void> | null = null;
let again = false;
const listeners = new Set<() => void>();
/** The row once it no longer waits for a confirm. */
const started = (row: BookedRow): BookedRow => { const next = { ...row }; delete next.waiting; return next; };
const set = (next: Booked) => { state = next; listeners.forEach((listener) => listener()); };
export const bookedNow = () => state;
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useBooked = (): Booked => useSyncExternalStore(subscribe, bookedNow, bookedNow);

/** The Worker's answer as this app's orders; null for anything else (an older Worker, an error page). */
export function readBooked(answer: unknown, pageId: string, at: number): BookedRow[] | null {
  const raw = answer as Partial<Answer> | null;
  if (!raw || typeof raw.now !== "number" || !Array.isArray(raw.orders)) return null;
  const ahead = at - raw.now, here = (time: number) => time + ahead;
  return raw.orders.flatMap((order): BookedRow[] => {
    if (typeof order?.id !== "string" || typeof order.due !== "number" || typeof order.start !== "number") return [];
    const { waiting, doneAt, ...row } = fromServer({ ...order, at: here(order.at) }, pageId);
    return [{ ...row, due: here(order.due), start: here(order.start), ...(waiting ? { waiting } : {}), ...(doneAt ? { doneAt: here(doneAt) } : {}),
      ...(order.started ? { startedAt: here(order.started) } : {}), ...(order.readyAt ? { readyAt: here(order.readyAt) } : {}) }];
  });
}

/** Connects the list to a screen's requests, and empties it as that screen goes. */
export function connectBooked(next: LaterCalls): () => void {
  calls = next;
  if (state.readAt !== null) set(NO_BOOKED);
  return () => { if (calls === next) { calls = null; set(NO_BOOKED); } };
}

function take(answer: unknown, from: LaterCalls): void {
  const at = Date.now(), rows = readBooked(answer, from.pageId, at);
  if (!rows || calls !== from) return;
  set({ readAt: at, rows, more: Math.max(0, Number((answer as Answer).more) || 0) });
  tidy();
}
const tidy = () => void closeStartNotices(new Set(toStart(state.rows, Date.now()).map((row) => row.id!)));

/** The live connection opened: the list it brought, or null when the page has no booked order. */
export function openedBooked(answer: unknown): void {
  if (calls) take(answer ?? { now: Date.now(), orders: [] }, calls);
}

/** One order moved on. An order not known here is read; one that starts after the listed day only counts. */
export function stepBooked(step: BookedStep): void {
  const known = state.rows.find((row) => row.id === step.id);
  if (!known) { if (!step.gone) void refreshBooked(); return; }
  const here = (time: number) => time + Date.now() - step.now;
  set({ ...state, readAt: Date.now(), rows: step.gone ? state.rows.filter((row) => row !== known) : state.rows.map((row) => {
    if (row !== known) return row;
    return { ...started(row), ...(step.state === "waiting" ? { waiting: true as const } : { state: row.state ?? "done" as const }), ...(step.doneAt ? { doneAt: here(step.doneAt) } : {}),
      ...(step.started ? { startedAt: here(step.started) } : {}), ...(step.readyAt ? { readyAt: here(step.readyAt) } : {}) };
  }) });
  tidy();
}

/** Reads the whole list; asked while a read is on its way, once more after it. A failed read keeps what is here. */
export function refreshBooked(): Promise<void> {
  if (asking) { again = true; return asking; }
  const from = calls;
  if (!from) return Promise.resolve();
  asking = from.read().then((answer) => take(answer, from), () => undefined).finally(() => { asking = null; if (again) { again = false; void refreshBooked(); } });
  return asking;
}

/** Those staff should start on now, longest waiting first. */
export const toStart = (rows: readonly BookedRow[], now: number): BookedRow[] => rows.filter((row) => !row.startedAt && !row.readyAt && row.start <= now);

/** "Start making". The order leaves the reminder at once and comes back if the Worker did not take it. */
export async function startBooked(orderId: string): Promise<string | null> {
  const from = calls, before = state.rows.find((row) => row.id === orderId);
  if (!from) return "offline";
  const mark = (change: (row: BookedRow) => BookedRow) => set({ ...state, rows: state.rows.map((row) => (row.id === orderId ? change(row) : row)) });
  mark((row) => ({ ...started(row), state: row.state ?? "done", doneAt: row.doneAt ?? Date.now(), startedAt: Date.now() }));
  const error = await from.start(orderId).catch(() => "offline");
  if (error && before) mark(() => before);
  // no longer to be started, whatever this phone thought
  if (error === "order_not_booked") void refreshBooked(); else if (!error) tidy();
  return error;
}

/** "Time to start" notifications of orders that wait no more: started here, on another phone, or cancelled. */
async function closeStartNotices(open: Set<string>): Promise<void> {
  try {
    const registration = await navigator.serviceWorker?.getRegistration("/owner/");
    for (const one of (await registration?.getNotifications()) ?? []) if (one.tag.startsWith("nextap-start-") && !open.has(one.tag.slice(13))) one.close();
  } catch { /* nothing to close */ }
}
