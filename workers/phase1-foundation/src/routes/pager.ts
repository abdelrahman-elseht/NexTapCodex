// Owns public guest pager submission and rate limiting; excludes owner subscriptions and catalog validation.
import { Hono } from "hono";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { pagerBackground, sendPager } from "../domain/pager-push";
import { operatingPageCondition } from "../domain/operating-pages";
import { tableNumberWithin } from "../domain/pager-tables";
type App = { Bindings: Env; Variables: AppVariables };
const router = new Hono<App>();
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
  const result = await sendPager(c.env.DB, page.pageId, { businessId: page.businessId, pageId: page.pageId, tableNumber: parsed.data.tableNumber, customerName: parsed.data.customerName, ...(parsed.data.note ? { note: parsed.data.note } : {}),
    items: parsed.data.items.map((i) => ({ name: i.name, quantity: i.quantity, ...(i.options ? { options: i.options } : {}) })) },
  { publicKey: c.env.VAPID_PUBLIC_KEY, privateKey: c.env.VAPID_PRIVATE_KEY, subject: c.env.VAPID_SUBJECT }, fetch, table, pagerBackground(() => c.executionCtx));
  return result.delivered ? c.json({ accepted: true }, 202) : c.json({ error: "staff_unavailable" }, 503);
});
export default router;
