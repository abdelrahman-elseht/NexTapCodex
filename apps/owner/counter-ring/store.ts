// Counter mode state for one phone: on/off, sound unlocked, screen kept awake, and the orders that rang in this open
// app. New orders arrive from public/pager-sw.js: on each push it asks the open, visible app "will you ring?" and makes
// its own notification silent when the answer is yes, so the phone never plays two sounds. An order that came while the
// app was hidden (another app in front, screen off) is still in the phone's notification list; when the app is shown
// again it rings for those (catchUp). No polling, no server calls.
import { useSyncExternalStore } from "react";
import { counterRingWanted, setCounterRingWanted } from "./flag";
import { Ringer } from "./ringer";
import { ScreenAwake, type WakeState } from "./wake-lock";

export const ORDER_MESSAGE = "nextap-pager-order";
const MAX_ORDERS = 20;
const ANSWER_WITHIN_MS = 350;
/** Orders older than this that nobody opened are not rung for again when the app comes back. */
export const CATCH_UP_MS = 15 * 60 * 1000;

export type CounterOrder = { tag: string; title: string; body: string; url: string | null; test: boolean; at: number };
export type CounterState = {
  wanted: boolean;
  /** Sound was unlocked by a tap since this app was opened. */
  armed: boolean;
  ringing: boolean;
  /** The browser refused to play sound (for example after the app came back from the background); one tap fixes it. */
  blocked: boolean;
  wake: WakeState;
  orders: CounterOrder[];
};

let state: CounterState = { wanted: counterRingWanted(), armed: false, ringing: false, blocked: false, wake: "off", orders: [] };
const listeners = new Set<() => void>();
const update = (next: Partial<CounterState>) => { state = { ...state, ...next }; listeners.forEach((listener) => listener()); };

const ringer = new Ringer();
const awake = new ScreenAwake((wake) => update({ wake }));

export function getCounterState(): CounterState { return state; }
export function subscribeCounter(listener: () => void): () => void { listeners.add(listener); return () => listeners.delete(listener); }
export function useCounterRing(): CounterState { return useSyncExternalStore(subscribeCounter, getCounterState, getCounterState); }

/** Must run inside a tap: unlocks sound (one short ring as a volume check) and keeps the screen on. */
export async function turnCounterRingOn(): Promise<{ sound: boolean }> {
  const sound = await ringer.unlock();
  setCounterRingWanted(true);
  update({ wanted: true, armed: sound, blocked: !sound });
  void awake.keep();
  if (sound) void catchUp();
  return { sound };
}

export function turnCounterRingOff(): void {
  ringer.stop();
  awake.release();
  setCounterRingWanted(false);
  update({ wanted: false, armed: false, ringing: false, blocked: false, orders: [] });
}

/** A tap on the ringing screen: stops the sound, keeps the orders listed until each is opened or dismissed. */
export function silence(): void {
  ringer.stop();
  update({ ringing: false, blocked: false });
}

/** Removes orders from the list and closes their notifications, so the phone's notification list matches. */
export function dismissOrders(tags: string[]): void {
  const gone = new Set(tags);
  const orders = state.orders.filter((order) => !gone.has(order.tag));
  if (!orders.length) ringer.stop();
  update({ orders, ...(orders.length ? {} : { ringing: false, blocked: false }) });
  void closeNotifications(gone);
}

/** After a refused start, a tap here plays the ring (the tap is what the browser asks for). */
export async function retrySound(): Promise<void> {
  const sound = await ringer.unlock();
  update({ armed: sound, blocked: !sound });
  if (sound && state.orders.length) await ring();
  if (sound) await catchUp();
}

async function ring(): Promise<boolean> {
  const result = await ringer.start();
  update({ ringing: true, blocked: result === "blocked" });
  return result === "ringing";
}

async function closeNotifications(tags: Set<string>): Promise<void> {
  try {
    const registration = await navigator.serviceWorker?.getRegistration("/owner/");
    for (const notification of (await registration?.getNotifications()) ?? []) if (tags.has(notification.tag)) notification.close();
  } catch { /* nothing to close */ }
}

const text = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");

/** Checks a message from the service worker; returns null for anything that is not a pager order. */
export function readOrderMessage(data: unknown, origin: string, now = Date.now()): CounterOrder | null {
  if (!data || typeof data !== "object") return null;
  const raw = data as Record<string, unknown>;
  if (raw.type !== ORDER_MESSAGE) return null;
  const tag = text(raw.tag, 120);
  if (!tag) return null;
  let url: string | null = null;
  if (typeof raw.url === "string") {
    try {
      const parsed = new URL(raw.url, origin);
      if (parsed.origin === origin && parsed.pathname.startsWith("/owner/")) url = `${parsed.pathname}${parsed.hash}`;
    } catch { url = null; }
  }
  return { tag, title: text(raw.title, 80), body: text(raw.body, 300), url: raw.test === true ? null : url, test: raw.test === true, at: now };
}

/** Handles one order message and answers the worker: "ringing" only once the sound really started. */
export async function receiveOrder(order: CounterOrder, answer: (reply: "ringing" | "off") => void): Promise<void> {
  if (!state.wanted || !state.armed) { answer("off"); return; }
  update({ orders: [order, ...state.orders.filter((o) => o.tag !== order.tag)].slice(0, MAX_ORDERS) });
  // If the sound has not started in time, the notification keeps its own sound: two sounds beat a missed order.
  const started = await Promise.race([ring(), new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ANSWER_WITHIN_MS))]);
  answer(started ? "ringing" : "off");
}

type ShownNotification = { tag: string; title: string; body: string; data: unknown };

/** Order notifications still on the phone (nobody tapped them), newer than CATCH_UP_MS, as orders to ring for. */
export function ordersFromNotifications(list: ShownNotification[], origin: string, now = Date.now()): CounterOrder[] {
  return list.flatMap((notification) => {
    if (!notification.tag.startsWith("pager-")) return [];
    const data = (notification.data && typeof notification.data === "object" ? notification.data : {}) as Record<string, unknown>;
    const at = Number(data.at);
    if (!Number.isFinite(at) || now - at > CATCH_UP_MS || at - now > 60_000) return [];
    const order = readOrderMessage({ type: ORDER_MESSAGE, tag: notification.tag, title: notification.title, body: notification.body, url: data.open, test: data.test === true }, origin, at);
    return order ? [order] : [];
  });
}

/** Rings for orders that arrived while the app was hidden, once it is on screen again with the ring on. */
export async function catchUp(): Promise<void> {
  if (!state.wanted || !state.armed || typeof document === "undefined" || document.visibilityState !== "visible") return;
  let shown: ShownNotification[] = [];
  try {
    const registration = await navigator.serviceWorker?.getRegistration("/owner/");
    shown = ((await registration?.getNotifications()) ?? []) as ShownNotification[];
  } catch { return; }
  const known = new Set(state.orders.map((order) => order.tag));
  const missed = ordersFromNotifications(shown, window.location.origin).filter((order) => !known.has(order.tag));
  if (!missed.length) return;
  update({ orders: [...missed.sort((a, b) => b.at - a.at), ...state.orders].slice(0, MAX_ORDERS) });
  await ring();
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void catchUp(); });
}

if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
  navigator.serviceWorker.addEventListener("message", (event: MessageEvent) => {
    const order = readOrderMessage(event.data, window.location.origin);
    if (!order) return;
    const port = event.ports?.[0];
    void receiveOrder(order, (reply) => port?.postMessage(reply));
  });
}
