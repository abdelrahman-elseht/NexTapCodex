// Owns the cashier screen's requests to the Worker's cashier routes (routes/owner-counter.ts). Plain fetch keeps this
// part small, and keeps error details (the card on too_soon, the time on pin_locked) that the shared owner client drops.
import { clearDevice, noteDeviceSignedIn } from "../../sign-out/device-data";
import { overLine } from "../../unrung/line";
import type { GiftInput, SavedGift } from "@/workers/phase1-foundation/src/domain/loyalty-gift";
export type CardView = { last3: string; firstName: string | null; stamps: number; stampsNeeded: number; rewardsReady: number;
  rewardsRedeemed: number; nextStampAt: string | null; lastStampEventId: string | null;
  /** The ready gift's own name: the one it was earned with. */ gift?: { en: string; ar: string };
  /** The waiting order that holds the ready gift: its table, "delivery" or "pickup", the customer's name, when it came. */ held?: { t: string; n?: string; a: number } };
export type Program = { enabled: boolean; stampsNeeded: number; rewardEn: string; rewardAr: string; cooldownMinutes: number; cashierDailyCap: number; undoMinutes: number;
  lineMode: "default" | "custom" | "off"; lineEn: string; lineAr: string; groupStamps?: "owner" | "members";
  /** The smallest order that earns a stamp, minor units; 0 or missing (older Worker) is off. */
  minOrderMinor?: number;
  /** What the gift does on an order (loyalty-parts/gift-model.ts); null or missing: only its words, given at the counter. */
  gift?: SavedGift | GiftInput | null };
export type CounterState = { program: Program; label: string | null; pageTitle: string; /** The branch's public address; null or absent: none. */ pageUrl?: string | null;
  cashiers: Array<{ id: string; name: string; role: "cashier" | "manager"; tables?: string | null }>;
  signedIn: { id: string; name: string; tables?: string | null } | null; lockedUntil: string | null; vapidPublicKey?: string | null;
  /** false on tier 2: the phone confirms orders but gives no stamps (loyalty is tier 3). Missing from older Workers: stamps shown. */
  loyalty?: boolean };
export type Lock = { locked: false } | { locked: true; otherAccount: true } | { locked: true; otherAccount?: undefined; businessId: string; pageId: string; label: string | null };
export type Answer<T> = { ok: true; data: T } | { ok: false; status: number; error: string; body: Record<string, unknown> };

let cashierShown = false;
/** Set while this screen shows a signed-in cashier: its writes say so, and the Worker refuses them once that sign-in is over
 *  (routes/owner-counter.ts requireCounter). */
export const showingCashier = (shown: boolean) => { cashierShown = shown; };

/** `keepalive` lets a request started as the page is hidden or closed still arrive (a held Confirm or Ignore). */
export async function counterCall<T>(path: string, body?: unknown, method = "POST", keepalive = false): Promise<Answer<T>> {
  let response: Response;
  try {
    const init: RequestInit = { method: body === undefined ? "GET" : method, credentials: "same-origin",
      headers: body === undefined ? {} : { "content-type": "application/json", ...(cashierShown ? { "x-nextap-cashier": "1" } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), ...(keepalive ? { keepalive: true } : {}) };
    response = await overLine(path, init, () => fetch(path, init));
  } catch {
    return { ok: false, status: 0, error: "offline", body: {} };
  }
  const data = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (response.ok) { noteDeviceSignedIn(); return { ok: true, data: data as T }; }
  // the cashier screen runs on the owner's sign-in: once that is gone, so is the guests' data here
  if (response.status === 401 && data.error === "unauthorized") void clearDevice(data.signedOut === true ? "all" : "guests");
  return { ok: false, status: response.status, error: typeof data.error === "string" ? data.error : "request_failed", body: data };
}

export const counterBase = (lock: { businessId: string; pageId: string }) =>
  `/owner/businesses/${encodeURIComponent(lock.businessId)}/pages/${encodeURIComponent(lock.pageId)}/counter`;

/** Digits only, Arabic digits turned into 0-9, for showing what was typed. The Worker does the real check. */
export const typedDigits = (value: string) => value.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));

/** One key per press. It starts with its time ("t", seconds in base 36, "_"), so the Worker refuses a stamp retried more
 * than a day later (domain/loyalty-history.ts keyTooOld): the double-stamp check only remembers 14 days. */
export const newKey = () => `t${Math.floor(Date.now() / 1000).toString(36)}_` + (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9]/g, "");
