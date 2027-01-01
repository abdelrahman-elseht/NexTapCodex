// Owns how the counter screens know an order is Late: the business's wait in minutes (read from the Worker, kept on this
// phone so it is right after a reopen), and one shared timer that re-renders a list when its next unanswered order turns
// Late. The rule itself is workers/phase1-foundation/src/domain/late-order.ts; this file only feeds it and renders nothing.
// The same read, and the worker's message after a guest's cancel push, keep what happened elsewhere on this phone's orders
// (order-history/store.ts). Excludes ringing, queues (store.ts) and the badge (late-badge.tsx).
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { isLateOrder, lateDueAt, lateMinutesOrDefault, parseLateMinutes } from "@/workers/phase1-foundation/src/domain/late-order";
import { ownerPath, ownerRequest } from "../api";
import { isCounterPhone } from "../counter-mode";
import { counterBase, counterCall } from "../screens/counter/counter-api";
import { readPagerOrder } from "../screens/pager-order";

export const LATE_KEY = "nextap.owner.lateMinutes";
export type LateOrderLike = { at: number; answeredAt?: number | undefined; test?: boolean; url: string | null };

type Place = { businessId: string; pageId: string };
/** The business and branch in an order's `/owner/businesses/<id>/pages/<id>/` link (null for a test ring). */
export function placeOf(url: string | null): Place | null {
  const match = url ? /^\/owner\/businesses\/([^/]+)\/pages\/([^/#?]+)/.exec(url) : null;
  try { return match ? { businessId: decodeURIComponent(match[1]!), pageId: decodeURIComponent(match[2]!) } : null; } catch { return null; }
}

function readSaved(): Record<string, number> {
  try {
    const raw = JSON.parse(localStorage.getItem(LATE_KEY) ?? "{}") as Record<string, unknown>;
    return Object.fromEntries(Object.entries(raw).flatMap(([id, value]) => { const minutes = value === 0 ? 0 : parseLateMinutes(value); return minutes === null ? [] : [[id, minutes]]; }));
  } catch { return {}; }
}

let minutesByBusiness: Record<string, number> = typeof localStorage === "undefined" ? {} : readSaved();
const listeners = new Set<() => void>();

/** Stores a business's wait (from a Worker answer or the owner's own save) and re-renders the screens that show it. */
export function rememberLateMinutes(businessId: string, minutes: number): void {
  if (minutesByBusiness[businessId] === minutes) return;
  minutesByBusiness = { ...minutesByBusiness, [businessId]: minutes };
  try { localStorage.setItem(LATE_KEY, JSON.stringify(minutesByBusiness)); } catch { /* the value lives until the app closes */ }
  listeners.forEach((listener) => listener());
}

type LateAnswer = { minutes: number; badge?: boolean; orders?: { ready?: string[]; received?: string[]; receivedAges?: Record<string, number>; cancelled?: string[] } };
/** A screen that opens again this soon asks nothing: it was just answered. */
const REUSE_MS = 15_000;
/** When each branch was last asked, and how often the app had been left by then. */
const askedAt = new Map<string, { at: number; left: number }>();
let timesLeft = 0;
const history = () => import("../order-history/store");

if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") timesLeft += 1; });
// A guest's cancel push (public/pager-sw.js): the worker marked the kept order; this repaints the open screens.
if (typeof navigator !== "undefined" && "serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", (event: MessageEvent) => {
  const data = event.data as { type?: unknown; cancelled?: unknown } | null;
  if (data?.type !== "nextap-order-marks" || !Array.isArray(data.cancelled)) return;
  const cancelled = data.cancelled.filter((id): id is string => typeof id === "string");
  void history().then((store) => store.markKeptFromWorker({ cancelled })).catch(() => undefined);
});

export async function refreshLate(place: Place): Promise<void> {
  const key = `${place.businessId}/${place.pageId}`;
  const last = askedAt.get(key), recent = Boolean(last) && Date.now() - last!.at < REUSE_MS, returned = Boolean(last) && last!.left !== timesLeft;
  // A real return to the app is not hidden by the reuse, when this phone waits to hear about an order.
  if (recent && !returned) return;
  askedAt.set(key, { at: Date.now(), left: timesLeft });
  try {
    // The same read says which of the orders this phone still waits on were cancelled by the guest, or marked ready or received
    // elsewhere; their age goes with it only when there is one.
    const age = await history().then((store) => store.oldestAwaitingAge(place.pageId)).catch(() => 0);
    if (recent && !age) { askedAt.set(key, { at: last!.at, left: timesLeft }); return; }
    const path = age ? `/late-orders?age=${Math.ceil(age)}` : "/late-orders";
    const answer = isCounterPhone()
      ? await counterCall<LateAnswer>(`${counterBase(place)}${path}`)
      : await ownerRequest<LateAnswer>(ownerPath(place.businessId, place.pageId, path)).then((data) => ({ ok: true as const, data }));
    if (answer.ok && answer.data.orders) void history().then((store) => store.markKeptFromWorker(answer.data.orders!)).catch(() => undefined);
    // failed (offline, signed out): the next opening asks again at once
    if (!answer.ok) askedAt.delete(key);
    // Below tier 3 the Worker answers badge: false, saved as 0 minutes, which means no order turns Late.
    if (answer.ok) { const minutes = (answer.data as { badge?: boolean }).badge === false ? 0 : parseLateMinutes(answer.data.minutes); if (minutes !== null) rememberLateMinutes(place.businessId, minutes); }
  } catch { askedAt.delete(key); /* offline: the saved value (or the default) keeps counting */ }
}

/** The list of orders being made came on screen: the same read, and only when it waits on an order, so a screen with nothing to
 * learn costs nothing. Opening the app and coming back to it are already covered by useLateMinutes. */
export async function askWhenWaiting(url: string): Promise<void> {
  const place = placeOf(url);
  if (place && await history().then((store) => store.oldestAwaitingAge(place.pageId)).catch(() => 0)) await refreshLate(place);
}

/** The wait in minutes for an order's business: the saved value, the default (5) until one is known. Reads the Worker once
 * per business while the screen is open and again whenever the app comes back on screen. */
export function useLateMinutes(urls: Array<string | null>): (url: string | null) => number {
  const snapshot = useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, () => minutesByBusiness, () => minutesByBusiness);
  const key = [...new Set(urls.map((url) => placeOf(url)).flatMap((place) => (place ? [`${place.businessId}/${place.pageId}`] : [])))].sort().join(",");
  useEffect(() => {
    const places = key ? key.split(",").map((part) => { const [businessId, pageId] = part.split("/"); return { businessId: businessId!, pageId: pageId! }; }) : [];
    const run = () => places.forEach((place) => void refreshLate(place));
    const onShow = () => { if (document.visibilityState === "visible") run(); };
    run();
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [key]);
  return useCallback((url) => { const saved = snapshot[placeOf(url)?.businessId ?? ""]; return saved === 0 ? 0 : lateMinutesOrDefault(saved); }, [snapshot]);
}

/** When the guest sent it: an order that rang here says so in its link, and one that came late, or while this phone was away,
 * was sent long before it rang. Without one, when it came here. */
function sentAt({ url, at }: LateOrderLike): number {
  const hash = url?.indexOf("#") ?? -1;
  return Math.min(at, (hash >= 0 ? readPagerOrder(url!.slice(hash))?.receivedAt : 0) || at);
}

/** Late right now: unanswered, not a test ring, and waiting for at least the business's minutes, counted from when it was sent.
 *  0 minutes (below tier 3) means no Late badge at all. */
export const isLate = (order: LateOrderLike, minutes: number, now = Date.now()): boolean =>
  minutes > 0 && !order.test && isLateOrder({ arrivedAt: sentAt(order), answeredAt: order.answeredAt ?? null, minutes, now });

/** One timer for a whole list: re-renders the caller at the moment its next unanswered order turns Late (nothing runs
 * while no order is waiting to turn Late), and when the app comes back on screen, since a hidden page's timer sleeps. */
export function useLateTick(orders: LateOrderLike[], minutesOf: (url: string | null) => number): void {
  const [, setTick] = useState(0);
  const now = Date.now();
  const next = orders.reduce((soonest, order) => {
    const due = order.test || order.answeredAt !== undefined || minutesOf(order.url) === 0 ? Infinity : lateDueAt(sentAt(order), minutesOf(order.url));
    return due > now && due < soonest ? due : soonest;
  }, Infinity);
  useEffect(() => {
    if (next === Infinity) return;
    const timer = setTimeout(() => setTick((tick) => tick + 1), Math.max(0, next - Date.now()) + 20);
    return () => clearTimeout(timer);
  }, [next]);
  useEffect(() => {
    const onShow = () => { if (document.visibilityState === "visible") setTick((tick) => tick + 1); };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, []);
}
