// Counter mode state for one phone: on/off, sound unlocked, screen kept awake, and the orders that rang in this open
// app. New orders arrive from public/pager-sw.js: on each push it asks the open, visible app "will you ring?" and makes
// its own notification silent when the answer is yes, so the phone never plays two sounds. An order that came while the
// app was hidden (another app in front, screen off) is still in the phone's notification list; when the app is shown
// again it rings for those (catchUp). Orders staff opened or hid are kept as "handled" on this phone for a while, so
// they can be opened again (to stamp, for example) and are never counted as new after the app is closed and reopened.
// An order its guest cancelled (order-history/store.ts, told by a push or the late-minutes read) stops ringing and waiting;
// one cancelled while it rang is also kept in `calledOff`, so the cashier's red screen can say so.
// No polling, no server calls. The ring starts in the same task that receives the order (ringer.ts keeps it loaded and
// warm), so it sounds at the moment the notification appears.
import { useSyncExternalStore } from "react";
import { KEPT_CHANGED } from "../order-history/changed";
import { counterRingWanted, setCounterRingWanted } from "./flag";
import { Ringer } from "./ringer";
import { ScreenAwake, type WakeState } from "./wake-lock";
import { clearedAs } from "../sign-out/device-data";

export const ORDER_MESSAGE = "nextap-pager-order";
// Room for a busy burst (15 orders at once and more) without dropping the oldest unread order.
const MAX_ORDERS = 50;
const ANSWER_WITHIN_MS = 350;
/** Orders older than this that nobody opened are not rung for again when the app comes back. */
export const CATCH_UP_MS = 15 * 60 * 1000;
/** Handled orders stay reachable from the counter list this long (stamping works for 24 hours; order history keeps all). */
export const HANDLED_MS = 12 * 60 * 60 * 1000;
const HANDLED_MAX = 30;
export const HANDLED_KEY = "nextap.owner.counterHandled";

/** `answeredAt` is when staff confirmed or ignored the order on this phone; an unanswered order can turn Late (late.ts). */
export type CounterOrder = { tag: string; title: string; body: string; url: string | null; test: boolean; at: number; answeredAt?: number };
export type CounterState = {
  wanted: boolean;
  /** Sound was unlocked by a tap since this app was opened. */
  armed: boolean;
  /** An order's ring is up: the red screen shows. The cashier's screen can stay up with the sound stopped (hush). */
  ringing: boolean;
  /** The browser refused to play sound (for example after the app came back from the background); one tap fixes it. */
  blocked: boolean;
  wake: WakeState;
  orders: CounterOrder[];
  /** Orders opened or hidden on this phone in the last HANDLED_MS, newest first. */
  handled: CounterOrder[];
  /** Cancelled by their guest while this phone rang: the cashier's screen (cashier-ring.tsx) says so until a press. */
  calledOff: CounterOrder[];
};

function readHandled(now = Date.now()): CounterOrder[] {
  try {
    const raw = JSON.parse(localStorage.getItem(HANDLED_KEY) ?? "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((entry) => {
      if (!entry || typeof entry !== "object") return [];
      const value = entry as Record<string, unknown>;
      const at = Number(value.at);
      if (typeof value.tag !== "string" || !Number.isFinite(at) || now - at > HANDLED_MS) return [];
      const url = typeof value.url === "string" && value.url.startsWith("/owner/") ? value.url : null;
      const answeredAt = typeof value.answeredAt === "number" && Number.isFinite(value.answeredAt) ? value.answeredAt : null;
      return [{ tag: value.tag.slice(0, 120), title: text(value.title, 80), body: text(value.body, 300), url, test: value.test === true, at, ...(answeredAt === null ? {} : { answeredAt }) }];
    }).slice(0, HANDLED_MAX);
  } catch { return []; }
}

/** Answered orders whose mark in the order history is still being written, by id. */
const unsaved = new Map<string, Promise<unknown>>();
const notAnswered = (order: CounterOrder): CounterOrder => { const next = { ...order }; delete next.answeredAt; return next; };

function saveHandled(list: CounterOrder[]): void {
  if (clearedAs()) return; // signed out: titles and addresses of guests are not written back
  const kept = unsaved.size ? list.map((order) => unsaved.has(idOf(order)) ? notAnswered(order) : order) : list;
  try { localStorage.setItem(HANDLED_KEY, JSON.stringify(kept)); } catch { /* full or private: the list lives until the app closes */ }
}

const text = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");

let state: CounterState = { wanted: counterRingWanted(), armed: false, ringing: false, blocked: false, wake: "off", orders: [], handled: readHandled(), calledOff: [] };
const listeners = new Set<() => void>();
const update = (next: Partial<CounterState>) => { state = { ...state, ...next }; listeners.forEach((listener) => listener()); };

const ringer = new Ringer();
const awake = new ScreenAwake((wake) => update({ wake }));
/** Orders listed while sound was locked and no sound played for them anywhere (see receiveOrder). */
const unheard = new Set<string>();

export function getCounterState(): CounterState { return state; }
export function subscribeCounter(listener: () => void): () => void { listeners.add(listener); return () => listeners.delete(listener); }
export function useCounterRing(): CounterState { return useSyncExternalStore(subscribeCounter, getCounterState, getCounterState); }

/** Must run inside a tap: unlocks sound (one short ring as a volume check) and keeps the screen on. */
export async function turnCounterRingOn(): Promise<{ sound: boolean }> {
  const sound = await ringer.unlock();
  setCounterRingWanted(true);
  update({ wanted: true, armed: sound, blocked: !sound });
  if (!sound && typeof document !== "undefined") listenForFirstTap();
  void awake.keep();
  if (sound) void catchUp();
  return { sound };
}

export function turnCounterRingOff(): void {
  ringer.off();
  awake.release();
  setCounterRingWanted(false);
  update({ wanted: false, armed: false, ringing: false, blocked: false, orders: [], calledOff: [] });
}

/** A tap on the ringing screen: stops the sound, keeps the orders listed until each is opened or dismissed. */
export function silence(): void {
  ringer.stop();
  update({ ringing: false, blocked: false, calledOff: [] });
}

/** The cashier read that this order was cancelled and pressed on. */
export function forgetCalledOff(tag: string): void {
  update({ calledOff: state.calledOff.filter((order) => order.tag !== tag) });
}

/** A press on the cashier's red screen that leaves it open: the sound stops and the screen stays. */
export function hush(): void {
  ringer.stop();
  update({ blocked: false });
}

/** Sounds the ring again for orders still on the screen (cashier-ring.tsx, after a quiet while). */
export async function ringAgain(): Promise<void> {
  if (state.ringing && state.orders.length) await ring();
}

/** The window about orders that rang no phone (../unrung/) rings while it is open, where this phone's sound is on and
 * unlocked. It never stops a new order's own ring. */
export function soundForUnrung(on: boolean): void {
  if (state.ringing) return;
  if (!on) ringer.stop();
  else if (state.wanted && state.armed) void ringer.start();
}

/** Moves orders from the new list to the handled list and closes their notifications, so the phone's notification list
 * matches and a later catch-up never counts them as new again. */
export function dismissOrders(tags: string[]): void {
  const gone = new Set(tags);
  tags.forEach((tag) => unheard.delete(tag));
  const moved = state.orders.filter((order) => gone.has(order.tag) && !order.test);
  const orders = state.orders.filter((order) => !gone.has(order.tag));
  const now = Date.now();
  const handled = [...moved, ...state.handled.filter((order) => !gone.has(order.tag))]
    .filter((order) => now - order.at <= HANDLED_MS).slice(0, HANDLED_MAX);
  if (!orders.length) ringer.stop();
  if (moved.length) saveHandled(handled);
  update({ orders, handled, ...(orders.length ? {} : { ringing: false, blocked: false }) });
  void closeNotifications(gone);
}

/** Takes a listed order that has nothing to answer (a test ring, one from an older app) off both lists. */
export function forgetOrder(tag: string): void {
  dismissOrders([tag]);
  const handled = state.handled.filter((order) => order.tag !== tag);
  if (handled.length === state.handled.length) return;
  saveHandled(handled);
  update({ handled });
}

/** Staff confirmed or ignored this order (its server id ends the notification tag): it stops being Late. `saved` is the
 * history's own mark on its way: the screen follows at once, but the answer is kept for the next opening only once that write
 * ended (or failed). Kept first, a reload in between would leave an answered order that no tab shows. */
export function markOrderAnswered(orderId: string, now = Date.now(), saved?: Promise<unknown>): void {
  if (saved) {
    unsaved.set(orderId, saved);
    const ended = () => { if (unsaved.get(orderId) === saved) { unsaved.delete(orderId); saveHandled(state.handled); } };
    void saved.then(ended, ended);
  }
  const answer = (list: CounterOrder[]) => list.map((order) => (order.tag.endsWith(`-${orderId}`) && order.answeredAt === undefined ? { ...order, answeredAt: now } : order));
  const handled = answer(state.handled);
  if (handled.some((order, index) => order !== state.handled[index])) saveHandled(handled);
  update({ orders: answer(state.orders), handled });
}

/** The server says this order still waits, so it was not answered after all: it is New again, without ringing. */
export function forgetAnswer(orderId: string): void {
  const handled = state.handled.map((order) => idOf(order) === orderId ? notAnswered(order) : order);
  saveHandled(handled);
  update({ handled });
}

/** The order's server id ends its notification tag; a test ring or an older app's order has none, and keeps its whole tag. */
const ORDER_ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const idOf = (order: Pick<CounterOrder, "tag">) => ORDER_ID.exec(order.tag)?.[0] ?? order.tag;

/** Answered on another phone (the connection says so): it leaves this phone's new list and its ring. */
export function dropAnswered(orderIds: string[]): void {
  const tags = state.orders.filter((order) => order.answeredAt === undefined && orderIds.includes(idOf(order))).map((order) => order.tag);
  if (tags.length) dismissOrders(tags);
}

/** The guest cancelled a listed order: it leaves the new list and "Not confirmed", is never Late, and the ring stops when no
 * other order waits. */
async function dropCancelled(): Promise<void> {
  const waiting = [...state.orders, ...state.handled].filter((order) => order.answeredAt === undefined && !order.test);
  if (!waiting.length) return;
  let off: Set<string>;
  try { off = new Set(await (await import("../order-history/store")).keptByGuest(waiting.map(idOf))); } catch { return; }
  if (!off.size) return;
  off.forEach((id) => markOrderAnswered(id));
  const listed = state.orders.filter((order) => off.has(idOf(order)));
  if (!listed.length) return;
  // said on the screen that was ringing for it; set before the order leaves the list, so that screen never closes between
  if (state.ringing) update({ calledOff: [...state.calledOff.filter((order) => !off.has(idOf(order))), ...listed] });
  dismissOrders(listed.map((order) => order.tag));
}

/** After a refused start, a tap here plays the ring (the tap is what the browser asks for). */
export async function retrySound(): Promise<void> {
  const sound = await ringer.unlock();
  if (sound) unheard.clear();
  update({ armed: sound, blocked: !sound });
  if (sound && state.orders.length) await ring();
  if (sound) await catchUp();
}

/** Rings with no tap first, where the browser allows it (an installed app it has seen used). Refused: quiet, no "blocked"
 * notice, the tap bar still asks for a tap. Started: sound counts as unlocked from here on. */
async function ringWithoutTap(): Promise<boolean> {
  if (!state.wanted || typeof document === "undefined" || document.visibilityState !== "visible") return false;
  if ((await ringer.start()) !== "ringing") { ringer.stop(); return false; }
  update({ armed: true, ringing: true, blocked: false });
  void awake.keep();
  return true;
}

/** The last try to sound the ring. */
let sounding: Promise<unknown> = Promise.resolve();

function ring(): Promise<boolean> {
  const started = sound();
  sounding = started;
  return started;
}

async function sound(): Promise<boolean> {
  const result = ringer.start();
  // The red screen shows at once; whether the browser really plays is known a moment later (ringer.ts checks).
  update({ ringing: true, blocked: false });
  const started = (await result) === "ringing";
  if (state.ringing) update({ blocked: !started });
  return started;
}

async function closeNotifications(tags: Set<string>): Promise<void> {
  try {
    const registration = await navigator.serviceWorker?.getRegistration("/owner/");
    // an order that came over the connection has another tag than its push's notification: found by its id
    const ids = new Set([...tags].map((tag) => idOf({ tag })));
    for (const notification of (await registration?.getNotifications()) ?? []) if (tags.has(notification.tag) || (notification.tag.startsWith("pager-") && ids.has(idOf(notification)))) notification.close();
  } catch { /* nothing to close */ }
}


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

// A repeated message for an order already listed keeps its place, so the queue's order never jumps.
const listed = (order: CounterOrder) => (state.orders.some((o) => o.tag === order.tag) ? state.orders : [order, ...state.orders].slice(0, MAX_ORDERS));

/** Handles one order message and answers the worker: "ringing" only once the sound really started. */
export async function receiveOrder(order: CounterOrder, answer: (reply: "ringing" | "off") => void): Promise<void> {
  if (!state.wanted) { answer("off"); return; }
  // The same order again under another notification (it came over the connection, then its push, or the other way round):
  // listed once and rung once. The push's notification is silent unless this phone has not heard the order.
  const twin = [...state.orders, ...state.handled, ...state.calledOff].find((one) => one.tag !== order.tag && idOf(one) === idOf(order));
  if (twin) {
    await Promise.race([sounding, new Promise((resolve) => setTimeout(resolve, ANSWER_WITHIN_MS))]);
    answer(unheard.has(twin.tag) || (state.blocked && state.orders.some((one) => one.tag === twin.tag)) ? "off" : "ringing");
    return;
  }
  // Sound is not unlocked yet (the app was just reopened, often from a notification tap). The order is listed, and the
  // ring is tried anyway: an installed app on Android may play without a tap. Refused, the notification rings instead.
  if (!state.armed) {
    const ringing = ringWithoutTap();
    sounding = ringing;
    // not heard until the ring starts
    unheard.add(order.tag);
    update({ orders: listed(order) });
    void dropCancelled();
    const started = await Promise.race([ringing, new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ANSWER_WITHIN_MS))]);
    // Refused: on iPhone the notification of an app that is open on screen makes no sound either, so this order has
    // not been heard. It rings as soon as a tap unlocks sound (armFromTap).
    if (started) unheard.delete(order.tag);
    answer(started ? "ringing" : "off");
    return;
  }
  // Sound first, then the list: the ring starts before the screen redraws for this order.
  const ringing = ring();
  update({ orders: listed(order) });
  void dropCancelled();
  // If the sound has not started in time, the notification keeps its own sound: two sounds beat a missed order.
  const started = await Promise.race([ringing, new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ANSWER_WITHIN_MS))]);
  answer(started ? "ringing" : "off");
}

type ShownNotification = { tag: string; title: string; body: string; data: unknown };

/** Order notifications still on the phone (nobody tapped them), newer than CATCH_UP_MS, as orders to ring for. */
export function ordersFromNotifications(list: ShownNotification[], origin: string, now = Date.now()): CounterOrder[] {
  return list.flatMap((notification) => {
    if (!notification.tag.startsWith("pager-")) return [];
    const data = (notification.data && typeof notification.data === "object" ? notification.data : {}) as Record<string, unknown>;
    // The owner set counter mode to ring for table orders only: delivery and pickup stay normal notifications. One already
    // answered when its push came is not rung again.
    if (data.quiet === true || data.answered === true) return [];
    const at = Number(data.at);
    if (!Number.isFinite(at) || now - at > CATCH_UP_MS || at - now > 60_000) return [];
    const order = readOrderMessage({ type: ORDER_MESSAGE, tag: notification.tag, title: notification.title, body: notification.body, url: data.open, test: data.test === true }, origin, at);
    return order ? [order] : [];
  });
}

/** Lists orders that arrived while the app was hidden once it is on screen again, and rings for them when sound is on. */
export async function catchUp(): Promise<void> {
  if (!state.wanted || typeof document === "undefined" || document.visibilityState !== "visible") return;
  await dropCancelled();
  let shown: ShownNotification[] = [];
  try {
    const registration = await navigator.serviceWorker?.getRegistration("/owner/");
    shown = ((await registration?.getNotifications()) ?? []) as ShownNotification[];
  } catch { return; }
  const known = new Set([...state.orders, ...state.handled].map(idOf));
  // by the order's id: one that came over the connection has another tag than its push
  const missed = ordersFromNotifications(shown, window.location.origin).filter((order) => !known.has(idOf(order)) && Boolean(known.add(idOf(order))));
  if (!missed.length) return;
  update({ orders: [...missed.sort((a, b) => b.at - a.at), ...state.orders].slice(0, MAX_ORDERS) });
  await dropCancelled();
  if (!state.orders.length) return;
  // Before the tap that unlocks sound the ring is tried once (allowed on some phones); refused, they are listed only and
  // the order bar asks for that tap.
  if (state.armed) await ring(); else await ringWithoutTap();
}

/** Orders to handle, oldest first: the order they came in, so a burst is worked through from the top. */
export function queueOf(orders: CounterOrder[]): CounterOrder[] {
  // The list is newest first; reversed, orders that came in the same moment keep their arrival order.
  return [...orders].reverse().sort((a, b) => a.at - b.at);
}

/** Unlocks sound quietly after the app reopens. Any tap on the screen counts. */
export async function armFromTap(): Promise<boolean> {
  if (!state.wanted || state.armed) return state.armed;
  const sound = await ringer.unlock(true);
  if (!sound || !state.wanted) return false;
  update({ armed: true, blocked: false });
  void awake.keep();
  // Orders that came in silently before this tap ring now, unless this tap opened them. Orders that already rang (or
  // whose notification sounded while the app was hidden) do not ring again; new ones ring as usual.
  void ringUnheard();
  void catchUp();
  return true;
}

const tapEvents = ["touchend", "click", "keydown"] as const;
function onTap(): void {
  void armFromTap().then((armed) => {
    if (armed || !state.wanted) tapEvents.forEach((name) => document.removeEventListener(name, onTap, true));
  });
}

function listenForFirstTap(): void {
  tapEvents.forEach((name) => document.addEventListener(name, onTap, { capture: true, passive: true }));
}

ringer.onBlocked = () => update({ blocked: true });

/** A short wait after the unlocking tap before ringing for unheard orders, so a tap that opened the order (or several
 * taps in a row) never starts a ring that stops at once. */
export const UNHEARD_RING_DELAY_MS = 250;
async function ringUnheard(): Promise<boolean> {
  const waiting = state.orders.filter((order) => unheard.has(order.tag));
  unheard.clear();
  if (!waiting.length || !state.armed) return false;
  await new Promise((resolve) => setTimeout(resolve, UNHEARD_RING_DELAY_MS));
  const still = new Set(state.orders.map((order) => order.tag));
  if (!state.armed || state.ringing || !waiting.some((order) => still.has(order.tag))) return false;
  return ring();
}

if (typeof window !== "undefined") window.addEventListener?.(KEPT_CHANGED, () => { void dropCancelled(); });

if (typeof document !== "undefined") {
  // The ring is built and loaded now, not when the first order comes.
  if (state.wanted) { ringer.prepare(); listenForFirstTap(); }
  document.addEventListener("visibilitychange", () => {
    const visible = document.visibilityState === "visible";
    ringer.shown(visible);
    if (visible) void catchUp();
  });
  // The app was just opened: list the orders still waiting in the notification list (they ring after the unlock tap).
  void catchUp();
}

if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
  navigator.serviceWorker.addEventListener("message", (event: MessageEvent) => {
    const order = readOrderMessage(event.data, window.location.origin);
    if (!order) return;
    const port = event.ports?.[0];
    void receiveOrder(order, (reply) => port?.postMessage(reply));
  });
}
