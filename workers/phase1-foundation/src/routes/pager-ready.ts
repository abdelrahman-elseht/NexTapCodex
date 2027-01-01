// Owns the guest's side of "your order is ready" (owner, Dec 20 and 22): the live connection its page keeps to the page's order book, the push
// subscription of a guest who asked to be notified, the public key that subscribing needs, and their "I got it". What staff do is in order-made.ts, the
// page's part in site/order-ready.js. Without the live connection the page asks the status route (pager.ts), which says the same.
import { Hono, type Context } from "hono";
import type { AppVariables, Env } from "../env";
import { guestPushJson } from "../domain/guest-pager";
import { orderBook } from "../domain/order-book";
import { unb64 } from "../domain/pager-crypto";
import { deviceKey } from "../domain/pager-order-guard";
import { guestPageOfSlug } from "./guest-page-cookie";
import { guestCheckLimited, guestOrderRequest, guestPhone } from "./pager";

type App = { Bindings: Env; Variables: AppVariables };
const router = new Hono<App>();
const ORDER_ID = /^[0-9a-f-]{36}$/;
const limited = (c: Context<App>) => c.json({ error: "rate_limited", retryAfterSeconds: 60 }, 429, { "Retry-After": "60" });

// One WebSocket per open guest page. The order id is its protocol, which keeps it out of addresses and logs like the POST routes. Counts
// as one status check, then costs nothing while it waits (order-book-object.ts). Without the order book object it answers 501.
router.get("/api/pager/:slug/live", async (c) => {
  if (c.req.header("Upgrade") !== "websocket") return c.json({ error: "websocket_required" }, 426);
  const orderId = c.req.header("Sec-WebSocket-Protocol") ?? "", slug = c.req.param("slug");
  if (!ORDER_ID.test(orderId) || slug.length > 120) return c.json({ error: "invalid_request" }, 400);
  if (!c.env.ORDER_BOOK) return c.json({ error: "live_unavailable" }, 501);
  if (await guestCheckLimited(c, slug)) return limited(c);
  const pageId = await guestPageOfSlug(c, slug);
  if (!pageId) return c.json({ error: "not_found" }, 404);
  const phone = guestPhone(c);
  const query = new URLSearchParams({ page: pageId, ...(phone ? { device: await deviceKey(pageId, phone, "") } : {}) });
  return await c.env.ORDER_BOOK.get(c.env.ORDER_BOOK.idFromName(pageId)).fetch(`https://order-book/live?${query}`,
    { headers: { Upgrade: "websocket", "Sec-WebSocket-Protocol": orderId } }) as unknown as Response;
});

// The guest tapped "Notify me": the phone that sent the order (its cookie) leaves its push subscription on it until it is ready. A
// phone with no order cookie can only have a scanned order, which takes it from whoever holds its id (domain/order-book-made.ts).
router.post("/api/pager/:slug/notify", async (c) => {
  c.header("cache-control", "private, no-store");
  const slug = c.req.param("slug"), phone = guestPhone(c);
  const raw = Number(c.req.header("Content-Length") ?? 0) > 2048 ? "" : await c.req.text();
  let body: { orderId?: unknown; sub?: unknown; path?: unknown; lang?: unknown } | null = null;
  try { body = raw.length <= 2048 ? JSON.parse(raw) : null; } catch { /* refused below */ }
  const push = body && typeof body === "object" ? guestPushJson(body) : null;
  if (!push || typeof body!.orderId !== "string" || !ORDER_ID.test(body!.orderId) || slug.length > 120) return c.json({ error: "invalid_request" }, 400);
  if (await guestCheckLimited(c, slug)) return limited(c);
  const pageId = await guestPageOfSlug(c, slug);
  const saved = pageId && await orderBook(c.env, pageId).savePush(body!.orderId, phone ? await deviceKey(pageId, phone, "") : "", push);
  return saved ? c.json({ saved: true }) : c.json({ error: "not_found" }, 404);
});

// "I got it", from a page with no open connection to say it over (order-book-object.ts takes "got <order id>"); limited
// like the status checks. A phone with no order cookie can only have a scanned order (it never sent one), so none is asked for.
// 200 with the ReceivedAnswer (domain/order-book-made.ts) says whether the phone may forget the tap; any other status keeps it.
router.post("/api/pager/:slug/got", async (c) => {
  c.header("cache-control", "private, no-store");
  const request = await guestOrderRequest(c), phone = guestPhone(c);
  if (request === "limited") return limited(c);
  if (request === "invalid") return c.json({ error: "invalid_request" }, 400);
  const pageId = await guestPageOfSlug(c, request.slug);
  if (!pageId) return c.json({ error: "not_found" }, 404);
  return c.json(await orderBook(c.env, pageId).received(request.orderId, phone ? await deviceKey(pageId, phone, "") : ""));
});

// The server's public Web Push key as its 65 bytes, which the browser takes as they are. Asked for only when a guest wants the notification.
router.get("/api/pager/push-key", (c) => c.env.VAPID_PUBLIC_KEY
  ? c.body(unb64(c.env.VAPID_PUBLIC_KEY) as Uint8Array<ArrayBuffer>, 200, { "content-type": "application/octet-stream", "cache-control": "public, max-age=3600" }) : c.json({ error: "not_configured" }, 503));

export default router;
