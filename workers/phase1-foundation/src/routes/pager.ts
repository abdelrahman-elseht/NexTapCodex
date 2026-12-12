// Owns public guest order submission (table, delivery and pickup orders), rate limiting, the order limits, the loyalty
// order claim, and the guest's private stamp card route; excludes owner subscriptions and catalog validation.
import { Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { pagerBackground, sendPager } from "../domain/pager-push";
import { operatingPageCondition } from "../domain/operating-pages";
import { tableNumberWithin } from "../domain/pager-tables";
import { deviceKey, guardOrder, releaseOrder } from "../domain/pager-order-guard";
import { loyaltyCardSecret, loyaltyPhoneSecret, normalizePhone, phoneKey } from "../domain/loyalty-keys";
import { createOrderClaim, deleteOrderClaim, guestCard, isCardToken } from "../domain/loyalty-guest";
type App = { Bindings: Env; Variables: AppVariables };
const router = new Hono<App>();
const deviceCookie = "nx_pager";
const oneLine = /^[^\p{Cc}]+$/u;
// mode: a table order (dine_in, the default) or a delivery or pickup order, which staff see like a table order while the
// guest also sends the WhatsApp copy. A delivery or pickup order needs the guest's WhatsApp number (phone) and has no table.
const schema = z.object({
  idempotencyKey: z.string().uuid(),
  mode: z.enum(["dine_in", "delivery", "pickup"]).default("dine_in"),
  tableNumber: z.string().trim().min(1).max(12).regex(/^[A-Za-z0-9-]+$/).optional(),
  // The guest's name: one line, only passed on in the push (never stored; a loyalty card may keep the first name).
  // Required for table and pickup orders; the delivery form has no name field.
  customerName: z.string().trim().max(40).refine((value) => value === "" || oneLine.test(value)).optional(),
  // The guest's WhatsApp number: passed on in the push for staff to reach them, and used (as a keyed hash) for stamps.
  phone: z.string().max(40).optional(),
  // The delivery address, or the pickup time as the guest reads it; one line.
  details: z.string().trim().max(200).refine((value) => value === "" || oneLine.test(value)).optional(),
  // The delivery form's second line (building / floor / apartment), one line, sent apart from the street and area in
  // `details` so staff read each under the form's own label.
  building: z.string().trim().max(100).refine((value) => value === "" || oneLine.test(value)).optional(),
  // Delivery instructions (gate code, landmark), one line, kept apart from the address so staff read each on its own.
  instructions: z.string().trim().max(100).refine((value) => value === "" || oneLine.test(value)).optional(),
  // The guest's special instructions for the order.
  note: z.string().trim().max(100).optional(),
  items: z.array(z.object({ name: z.string().trim().min(1).max(80), quantity: z.number().int().min(1).max(99),
    options: z.array(z.string().trim().min(1).max(60)).max(8).optional() }).strict()).min(1).max(40),
}).strict().superRefine((order, ctx) => {
  if (order.mode === "dine_in" && !order.tableNumber) ctx.addIssue({ code: "custom", path: ["tableNumber"], message: "required" });
  if (order.mode !== "delivery" && !order.customerName) ctx.addIssue({ code: "custom", path: ["customerName"], message: "required" });
  if (order.mode !== "dine_in" && !order.phone) ctx.addIssue({ code: "custom", path: ["phone"], message: "required" });
});

/** The guard's table key for a delivery or pickup order: D: or P: and 10 hex of SHA-256 over the page and the number,
 * so one guest has at most 3 such orders waiting and the number itself is not stored. */
async function remoteKey(mode: "delivery" | "pickup", pageId: string, phone: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${pageId}:${phone}`)));
  return `${mode === "delivery" ? "D" : "P"}:${Array.from(digest.slice(0, 5), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}
router.post("/api/pager/:slug", async (c) => {
  const slug = c.req.param("slug") ?? "";
  const ip = c.req.header("CF-Connecting-IP") ?? "unknown";
  if (!c.env.PAGER_IP_LIMITER || !c.env.PAGER_PAGE_LIMITER || !c.env.PAGER_DEDUPE_LIMITER) return c.json({ error: "staff_unavailable" }, 503);
  // Reject declared oversize bodies before reading them; the byte check below still covers chunked bodies.
  if (Number(c.req.header("Content-Length") ?? 0) > 8192) return c.json({ error: "invalid_request" }, 400);
  let body: unknown;
  try {
    const raw = await c.req.text();
    if (new TextEncoder().encode(raw).length > 8192) return c.json({ error: "invalid_request" }, 400);
    body = JSON.parse(raw);
  } catch { return c.json({ error: "invalid_request" }, 400); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return c.json({ error: "invalid_request" }, 400);
  const order = parsed.data;
  const remote = order.mode !== "dine_in";
  // Arabic digits and +20 / 0020 become one local form (loyalty-keys.ts). A table order's number is optional.
  const phone = order.phone ? normalizePhone(order.phone) : null;
  if (order.phone && !phone) return c.json({ error: "invalid_phone" }, 422);
  const limiterResults = await Promise.all([c.env.PAGER_IP_LIMITER.limit({ key: `${ip}:${slug}` }), c.env.PAGER_PAGE_LIMITER.limit({ key: slug }), c.env.PAGER_DEDUPE_LIMITER.limit({ key: parsed.data.idempotencyKey })]);
  if (limiterResults.some((r) => !r.success)) return c.json({ error: "rate_limited", retryAfterSeconds: 60 }, 429, { "Retry-After": "60" });
  const page = await c.env.DB.prepare(`SELECT p.id AS pageId,p.business_id AS businessId,ps.table_count AS tableCount,cs.ring_remote AS ringRemote,lp.enabled AS loyaltyOn FROM slug_registry s
    JOIN business_pages p ON p.id=s.page_id JOIN businesses b ON b.id=p.business_id
    LEFT JOIN page_pager_settings ps ON ps.page_id=p.id LEFT JOIN page_counter_settings cs ON cs.page_id=p.id
    LEFT JOIN loyalty_programs lp ON lp.business_id=p.business_id
    WHERE s.slug=? AND ${operatingPageCondition("p")} AND p.published_publication_id IS NOT NULL AND p.deleted_at IS NULL
      AND p.availability_state='available' AND b.status='active'`).bind(slug).first<{ pageId: string; businessId: string; tableCount: number | null; ringRemote: number | null; loyaltyOn: number | null }>();
  if (!page) return c.json({ error: "not_found" }, 404);
  // With a table count set, only tables 1 to that count can order; the guest page shows the range from tableCount.
  // A delivery or pickup order has no table: it rings every phone.
  const table = remote ? null : tableNumberWithin(order.tableNumber!, page.tableCount ?? null);
  if (!remote && page.tableCount != null && table === null) return c.json({ error: "table_out_of_range", tableCount: page.tableCount }, 422);
  if (!c.env.VAPID_PUBLIC_KEY || !c.env.VAPID_PRIVATE_KEY || !c.env.VAPID_SUBJECT) {
    console.error("pager_not_configured"); return c.json({ error: "staff_unavailable" }, 503);
  }
  // One order per phone every 2 minutes and at most 3 waiting per table (domain/pager-order-guard.ts). The phone is known by
  // a random id in an HttpOnly cookie that only this route reads; a phone without one gets one now.
  let phoneId = getCookie(c, deviceCookie) ?? "";
  if (!/^[0-9a-f-]{36}$/.test(phoneId)) {
    phoneId = crypto.randomUUID();
    setCookie(c, deviceCookie, phoneId, { path: "/api/pager", httpOnly: true, secure: true, sameSite: "Strict", maxAge: 30 * 86_400 });
  }
  const guardTable = remote ? await remoteKey(order.mode as "delivery" | "pickup", page.pageId, phone!) : order.tableNumber!;
  const guard = await guardOrder(c.env.DB, { pageId: page.pageId, table: guardTable, device: await deviceKey(page.pageId, phoneId, ip) });
  if (!guard.ok) {
    // The guest page shows `message` through its copy table (Arabic in site-copy.ts), with n in minutes.
    const message = guard.reason === "table" ? "This table already has orders waiting. Please ask a staff member." : "You just sent an order. You can send another in {n} min.";
    return c.json({ error: "order_limit", reason: guard.reason, retryAfterSeconds: guard.retryAfterSeconds, n: Math.ceil(guard.retryAfterSeconds / 60), message },
      429, { "Retry-After": String(guard.retryAfterSeconds) });
  }
  // With a number and loyalty on, the order can be stamped with one tap and the guest's phone gets its private card token
  // (domain/loyalty-guest.ts). Without the loyalty secret the order still goes, without stamps.
  const cardToken = phone ? await orderClaim(c.env, { orderId: guard.orderId, businessId: page.businessId, pageId: page.pageId, phone, name: order.customerName ?? "" }) : null;
  const result = await sendPager(c.env.DB, page.pageId, { businessId: page.businessId, pageId: page.pageId, orderId: guard.orderId, ...(guard.flagged ? { flagged: true } : {}),
    ...(remote ? { mode: order.mode as "delivery" | "pickup" } : { tableNumber: order.tableNumber! }),
    ...(order.customerName ? { customerName: order.customerName } : {}), ...(phone ? { phone } : {}), ...(order.details ? { details: order.details } : {}),
    ...(order.mode === "delivery" && order.building ? { building: order.building } : {}),
    ...(order.mode === "delivery" && order.instructions ? { instructions: order.instructions } : {}), ...(remote && page.ringRemote === 0 ? { counterQuiet: true } : {}),
    ...(cardToken ? { stamp: true } : {}),
    // A table order with no number, with loyalty on: staff can type the guest's number on its card to stamp it.
    ...(!remote && !cardToken && page.loyaltyOn === 1 ? { stampByPhone: true } : {}), ...(order.note ? { note: order.note } : {}),
    items: order.items.map((i) => ({ name: i.name, quantity: i.quantity, ...(i.options ? { options: i.options } : {}) })) },
  { publicKey: c.env.VAPID_PUBLIC_KEY, privateKey: c.env.VAPID_PRIVATE_KEY, subject: c.env.VAPID_SUBJECT }, fetch, table, pagerBackground(() => c.executionCtx));
  if (result.delivered) return c.json({ accepted: true, ...(cardToken ? { cardToken } : {}) }, 202);
  await Promise.all([releaseOrder(c.env.DB, page.pageId, guard.orderId), cardToken ? deleteOrderClaim(c.env.DB, guard.orderId) : null]);
  return c.json({ error: "staff_unavailable" }, 503);
});

async function orderClaim(env: Env, input: { orderId: string; businessId: string; pageId: string; phone: string; name: string }): Promise<string | null> {
  let secret: string;
  try { secret = loyaltyPhoneSecret(env); } catch { return null; }
  const firstName = input.name.trim().split(/\s+/)[0]?.slice(0, 40) || null;
  return createOrderClaim(env.DB, loyaltyCardSecret(env), { orderId: input.orderId, businessId: input.businessId, pageId: input.pageId,
    key: await phoneKey(secret, input.businessId, input.phone), last3: input.phone.slice(-3), firstName }, new Date());
}

// The guest's private stamp card on this page (domain/loyalty-guest.ts): one D1 read, no write. POST keeps the token out
// of addresses and logs.
router.post("/api/loyalty/card/:slug", async (c) => {
  c.header("cache-control", "private, no-store");
  if (Number(c.req.header("Content-Length") ?? 0) > 512) return c.json({ error: "invalid_request" }, 400);
  const body = await c.req.json().catch(() => null) as { token?: unknown } | null;
  const slug = c.req.param("slug") ?? "";
  if (!body || !isCardToken(body.token) || slug.length > 120) return c.json({ error: "invalid_request" }, 400);
  let secret: string;
  try { secret = loyaltyCardSecret(c.env); } catch { return c.json({ error: "loyalty_not_configured" }, 503); }
  const card = await guestCard(c.env.DB, secret, slug, body.token);
  return card.state === "none" ? c.json({ state: "none" }, 404) : c.json(card);
});
export default router;
