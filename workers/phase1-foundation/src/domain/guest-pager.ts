// Owns the guest's pager (owner, Dec 20: "your order is ready"): the guest's Web Push subscription as the order book keeps it,
// the push sent when staff mark the order ready, and the messages the guest page's live connection receives from the
// page's order book (order-book-object.ts). The order's state rules stay in domain/order-book.ts; the routes are
// routes/pager.ts (the guest's live connection) and routes/order-ready.ts (staff's Ready). Nothing here stores order
// content: the push carries only the page address, the order id and its number of the day.
import { encryptPush, vapidAuthorization } from "./pager-crypto";
import { pushEndpointAllowed } from "./pager-subscriptions";
import type { GuestOrderView } from "./order-book";

/** The guest page's address the notification opens: a public page (/b/<slug>) or the local demo preview. */
const PAGE_PATH = /^\/b\/[A-Za-z0-9-]{1,120}\/?$|^\/local\/preview\/site$/;
const KEY = /^[A-Za-z0-9_-]+$/;

/** The guest's subscription as the order book keeps it: endpoint, keys and the page to open, as one short JSON. */
type StoredPush = { e: string; k: string; a: string; p: string };

/**
 * The guest page's subscription (PushSubscription.toJSON() and the page's own path), checked as the staff phones' are
 * (domain/pager-subscriptions.ts: only the browsers' own push services), as the JSON the order book keeps. Null when any
 * part does not read as one.
 */
export function guestPushJson(input: unknown): string | null {
  if (!input || typeof input !== "object") return null;
  const { endpoint, keys, path } = input as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown }; path?: unknown };
  if (typeof endpoint !== "string" || endpoint.length > 1000 || !pushEndpointAllowed(endpoint)) return null;
  const p256dh = keys?.p256dh, auth = keys?.auth;
  if (typeof p256dh !== "string" || p256dh.length > 128 || !KEY.test(p256dh) || typeof auth !== "string" || auth.length > 64 || !KEY.test(auth)) return null;
  if (typeof path !== "string" || !PAGE_PATH.test(path)) return null;
  return JSON.stringify({ e: endpoint, k: p256dh, a: auth, p: path } satisfies StoredPush);
}

function storedPush(json: string | null | undefined): StoredPush | null {
  try {
    const value = json ? JSON.parse(json) as Partial<StoredPush> : null;
    return value && typeof value.e === "string" && typeof value.k === "string" && typeof value.a === "string" && typeof value.p === "string"
      && pushEndpointAllowed(value.e) && PAGE_PATH.test(value.p) ? value as StoredPush : null;
  } catch {
    return null;
  }
}

type Credentials = { publicKey: string; privateKey: string; subject: string };

/** The ready push's payload: the guest's page to open, the order id (the page marks that card ready) and its number. */
export function guestReadyPayload(path: string, orderId: string, orderNo?: number | null): Uint8Array {
  return new TextEncoder().encode(JSON.stringify({ v: 1, kind: "ready", p: path, o: orderId, ...(orderNo ? { n: orderNo } : {}) }));
}

/**
 * Tells the guest's phone its order is ready: one Web Push to the subscription the order kept (encrypted for that phone,
 * like the staff ring, domain/pager-push.ts). Sent once; a push service that refuses it, or a subscription that no longer
 * works, is left alone (the guest's page still shows Ready when it is opened). Answers whether the push service took it.
 */
export async function sendGuestReady(json: string | null | undefined, orderId: string, orderNo: number | null | undefined, credentials: Credentials,
  fetcher: typeof fetch = fetch): Promise<boolean> {
  const push = storedPush(json);
  if (!push) return false;
  try {
    const body = await encryptPush(guestReadyPayload(push.p, orderId, orderNo), push.k, push.a);
    const authorization = await vapidAuthorization(push.e, credentials.publicKey, credentials.privateKey, credentials.subject);
    // TTL 15 minutes: a ready order is news for a short while only.
    const response = await fetcher(push.e, { method: "POST", body: body.buffer as ArrayBuffer, signal: AbortSignal.timeout(3000),
      headers: { TTL: "900", Urgency: "high", "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", Authorization: authorization } });
    return response.status >= 200 && response.status < 300;
  } catch {
    return false;
  }
}

/** The stamp the confirm gave the guest's card, for the guest's page (sent on its live connection only, never stored on
 * the order): the count toward the next free item, the stamps it needs, free items ready, the reward's wording, and, when
 * this stamp completed a free item, the one-time reward code the cashier scans (domain/loyalty-keys.ts rewardToken). */
export type GuestStampView = { stamps: number; stampsNeeded: number; rewardsReady: number; rewardEn?: string; rewardAr?: string; rewardCode?: string | null };

/** What the guest page's live connection receives: the order's view (with the server's clock, so the countdown does not
 * depend on the phone's), a stamp, or the stamp taken back by a staff cancel. */
export type LiveMessage = ({ type: "state"; now: number } & GuestOrderView) | ({ type: "stamp" } & GuestStampView) | { type: "unstamped" };

/** The live connection's one message from the guest: its push subscription (`guestPushJson` checks it). Anything else is ignored. */
export function liveSubscription(message: string | ArrayBuffer): string | null {
  if (typeof message !== "string" || message.length > 1600) return null;
  try {
    const value = JSON.parse(message) as { type?: unknown; sub?: unknown };
    return value?.type === "push" ? guestPushJson(value.sub) : null;
  } catch {
    return null;
  }
}
