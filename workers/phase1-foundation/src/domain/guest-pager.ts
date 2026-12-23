// Owns the push to the guest's own phone (owner, Dec 20 and 22): its Web Push subscription as the order book keeps it, the words of each
// notification, and sending it. All of the notification's words are in PUSH_WORDS here, so a wording change ships without a new page
// or service worker (public/sw.js only shows what comes). The words on the page itself are at the top of site/order-ready.js. When
// it is sent: routes/order-made.ts. Encryption is the staff ring's (pager-crypto.ts).
import { encryptPush, vapidAuthorization } from "./pager-crypto";
import { pushEndpointAllowed } from "./pager-subscriptions";

export type GuestPushKind = "ready" | "cancelled";
/** Ready says the same whether a waiter brings the order or the guest collects it (owner, Dec 22: no setting for who brings it). */
const PUSH_WORDS: Record<GuestPushKind, Record<"en" | "ar", { title: string; body: string }>> = {
  ready: { en: { title: "Your order is ready", body: "Tap to open your order." }, ar: { title: "طلبك جاهز", body: "اضغط لفتح طلبك." } },
  cancelled: { en: { title: "The restaurant cancelled your order", body: "If this is a mistake, call or message them." },
    ar: { title: "ألغى المطعم طلبك", body: "لو هذا خطأ، اتصل بالمطعم أو راسله." } },
};

/** The guest pages a notification may open: a public page or the local demo preview. */
const PAGE_PATH = /^\/(?:b\/[A-Za-z0-9-]{1,120}(?:\/(?:en|ar))?\/?|local\/(?:preview\/site|live\/b\/[A-Za-z0-9-]{1,120}))$/;
const KEY = /^[A-Za-z0-9_-]+$/;
/** e, k, a: the endpoint and its two keys; p: the page's path; l: its language. */
type StoredPush = { e: string; k: string; a: string; p: string; l: "en" | "ar" };

/** What the guest's page sent (PushSubscription.toJSON(), its path and language) as the JSON the order book keeps; null when any part
 * is not one, or the endpoint is not a browser's own push service. */
export function guestPushJson(input: { sub?: unknown; path?: unknown; lang?: unknown }): string | null {
  const { endpoint, keys } = (input.sub && typeof input.sub === "object" ? input.sub : {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (typeof endpoint !== "string" || endpoint.length > 1000 || !pushEndpointAllowed(endpoint)) return null;
  const p256dh = keys?.p256dh, auth = keys?.auth;
  if (typeof p256dh !== "string" || p256dh.length > 128 || !KEY.test(p256dh) || typeof auth !== "string" || auth.length > 64 || !KEY.test(auth)) return null;
  if (typeof input.path !== "string" || !PAGE_PATH.test(input.path)) return null;
  return JSON.stringify({ e: endpoint, k: p256dh, a: auth, p: input.path, l: input.lang === "ar" ? "ar" : "en" } satisfies StoredPush);
}

/** The notification as public/sw.js reads it: g the kind, o the order, t and b the words, d the direction, u the page. */
export const guestPushPayload = (kind: GuestPushKind, orderId: string, push: Pick<StoredPush, "p" | "l">) => {
  const words = PUSH_WORDS[kind][push.l];
  return { g: kind, o: orderId, t: words.title, b: words.body, d: push.l === "ar" ? "rtl" : "ltr", u: push.p };
};

/** Sends one push to the guest's phone and says whether its push service took it (which is not yet the phone showing it). One retry
 * after a dropped request or a 5xx. */
export async function pushGuest(json: string | null, kind: GuestPushKind, orderId: string, credentials: { publicKey: string; privateKey: string; subject: string },
  fetcher: typeof fetch = fetch): Promise<boolean> {
  if (!json) return false;
  try {
    const push = JSON.parse(json) as StoredPush;
    const body = await encryptPush(new TextEncoder().encode(JSON.stringify(guestPushPayload(kind, orderId, push))), push.k, push.a);
    const authorization = await vapidAuthorization(push.e, credentials.publicKey, credentials.privateKey, credentials.subject);
    // kept for 15 minutes for a phone that is off or has no signal; later it is no longer news
    const send = () => fetcher(push.e, { method: "POST", body: body.buffer as ArrayBuffer, signal: AbortSignal.timeout(2500),
      headers: { TTL: "900", Urgency: "high", "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", Authorization: authorization } })
      .then((response) => response.status, () => 599);
    const status = await send();
    return (status >= 500 ? await send() : status) < 300;
  } catch {
    return false;
  }
}
