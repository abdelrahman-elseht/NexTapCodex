// Owns public guest pager submission, rate limiting and the order limits; excludes owner subscriptions and catalog validation.
import { Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { pagerBackground, sendPager } from "../domain/pager-push";
import { operatingPageCondition } from "../domain/operating-pages";
import { tableNumberWithin } from "../domain/pager-tables";
import { deviceKey, guardOrder, releaseOrder } from "../domain/pager-order-guard";
type App = { Bindings: Env; Variables: AppVariables };
const router = new Hono<App>();
const deviceCookie = "nx_pager";
const schema = z.object({
  idempotencyKey: z.string().uuid(), tableNumber: z.string().trim().min(1).max(12).regex(/^[A-Za-z0-9-]+$/),
  // The guest's name: required, one line, only passed on in the push (never stored).
  customerName: z.string().trim().min(1).max(40).regex(/^[^\p{Cc}]+$/u),
  note: z.string().trim().max(100).optional(),
  items: z.array(z.object({ name: z.string().trim().min(1).max(80), quantity: z.number().int().min(1).max(99),
    options: z.array(z.string().trim().min(1).max(60)).max(8).optional() }).strict()).min(1).max(40),
}).strict();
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
  const limiterResults = await Promise.all([c.env.PAGER_IP_LIMITER.limit({ key: `${ip}:${slug}` }), c.env.PAGER_PAGE_LIMITER.limit({ key: slug }), c.env.PAGER_DEDUPE_LIMITER.limit({ key: parsed.data.idempotencyKey })]);
  if (limiterResults.some((r) => !r.success)) return c.json({ error: "rate_limited", retryAfterSeconds: 60 }, 429, { "Retry-After": "60" });
  const page = await c.env.DB.prepare(`SELECT p.id AS pageId,p.business_id AS businessId,ps.table_count AS tableCount FROM slug_registry s
    JOIN business_pages p ON p.id=s.page_id JOIN businesses b ON b.id=p.business_id
    LEFT JOIN page_pager_settings ps ON ps.page_id=p.id
    WHERE s.slug=? AND ${operatingPageCondition("p")} AND p.published_publication_id IS NOT NULL AND p.deleted_at IS NULL
      AND p.availability_state='available' AND b.status='active'`).bind(slug).first<{ pageId: string; businessId: string; tableCount: number | null }>();
  if (!page) return c.json({ error: "not_found" }, 404);
  // With a table count set, only tables 1 to that count can order; the guest page shows the range from tableCount.
  const table = tableNumberWithin(parsed.data.tableNumber, page.tableCount ?? null);
  if (page.tableCount != null && table === null) return c.json({ error: "table_out_of_range", tableCount: page.tableCount }, 422);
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
  const guard = await guardOrder(c.env.DB, { pageId: page.pageId, table: parsed.data.tableNumber, device: await deviceKey(page.pageId, phoneId, ip) });
  if (!guard.ok) {
    // The guest page shows `message` through its copy table (Arabic in site-copy.ts), with n in minutes.
    const message = guard.reason === "table" ? "This table already has orders waiting. Please ask a staff member." : "You just sent an order. You can send another in {n} min.";
    return c.json({ error: "order_limit", reason: guard.reason, retryAfterSeconds: guard.retryAfterSeconds, n: Math.ceil(guard.retryAfterSeconds / 60), message },
      429, { "Retry-After": String(guard.retryAfterSeconds) });
  }
  const result = await sendPager(c.env.DB, page.pageId, { businessId: page.businessId, pageId: page.pageId, orderId: guard.orderId, ...(guard.flagged ? { flagged: true } : {}),
    tableNumber: parsed.data.tableNumber, customerName: parsed.data.customerName, ...(parsed.data.note ? { note: parsed.data.note } : {}),
    items: parsed.data.items.map((i) => ({ name: i.name, quantity: i.quantity, ...(i.options ? { options: i.options } : {}) })) },
  { publicKey: c.env.VAPID_PUBLIC_KEY, privateKey: c.env.VAPID_PRIVATE_KEY, subject: c.env.VAPID_SUBJECT }, fetch, table, pagerBackground(() => c.executionCtx));
  if (result.delivered) return c.json({ accepted: true }, 202);
  await releaseOrder(c.env.DB, page.pageId, guard.orderId);
  return c.json({ error: "staff_unavailable" }, 503);
});
export default router;
