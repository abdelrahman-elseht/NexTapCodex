// Owns public guest order submission (table, delivery and pickup orders), rate limiting, the order limits, the loyalty
// order claim, the guest's order status and "Waiter took my order" routes, and the guest's private stamp card route;
// excludes owner subscriptions and catalog validation.
import { Hono, type Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { pagerBackground, sendPager } from "../domain/pager-push";
import { verifiedOfferLines } from "../domain/order-deals";
import { operatingPageCondition } from "../domain/operating-pages";
import { canonicalTableNumber, tableNumberWithin } from "../domain/pager-tables";
import { addressKey, cancelGuestOrder, deviceKey, guardOrder, guestOrderState, releaseOrder, repeatKey } from "../domain/pager-order-guard";
import { cardToken as makeCardToken, loyaltyCardSecret, loyaltyPhoneSecret, normalizePhone, phoneKey } from "../domain/loyalty-keys";
import { lab } from "../costlab/hook";
import { createGroupClaims, createOrderClaim, deleteOrderClaim, guestCard, isCardToken, MAX_GROUP_MEMBERS, type GroupMemberClaim } from "../domain/loyalty-guest";
type App = { Bindings: Env; Variables: AppVariables };

/** The public Wi-Fi lead form: one guest address can send at most the per-guest limit a minute to one form, and one form
 * takes at most the per-page limit a minute, so a script cannot fill the owner's lead list. Each limit is asked only after
 * the one before passed, so one flooding address never uses up the form's shared limit. */
export async function wifiLeadLimited(context: Context<App>): Promise<boolean> {
  const ip = context.req.header("CF-Connecting-IP") ?? "unknown";
  const formId = context.req.param("formId") ?? "";
  return Boolean((context.env.PAGER_IP_LIMITER && !(await context.env.PAGER_IP_LIMITER.limit({ key: `lead:${ip}:${formId}` })).success)
    || (context.env.PAGER_PAGE_LIMITER && !(await context.env.PAGER_PAGE_LIMITER.limit({ key: `lead:${formId}` })).success));
}
const router = new Hono<App>();
const deviceCookie = "nx_pager";
const oneLine = /^[^\p{Cc}]+$/u;
// mode: a table order (dine_in, the default) or a delivery or pickup order, which staff see like a table order while the
// guest also sends the WhatsApp copy. A delivery or pickup order needs the guest's WhatsApp number (phone) and has no table.
const schema = z.object({
  idempotencyKey: z.string().uuid(),
  mode: z.enum(["dine_in", "delivery", "pickup"]).default("dine_in"),
  tableNumber: z.string().max(40).transform(canonicalTableNumber).pipe(z.string().min(1).max(12).regex(/^[A-Za-z0-9-]+$/)).optional(),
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
  // The ids of the checkout offers the guest's cart applied. The route keeps only the page's published offers that are live
  // today in the page's time zone and sends staff its own lines for them (domain/order-deals.ts verifiedOfferLines).
  offers: z.array(z.string().regex(/^[a-z0-9-]{1,24}$/)).max(10).optional(),
  items: z.array(z.object({ name: z.string().trim().min(1).max(80), quantity: z.number().int().min(1).max(99),
    options: z.array(z.string().trim().min(1).max(60)).max(8).optional() }).strict()).min(1).max(40),
  // A group order (table orders only): the other guests at the table who sent their items to this phone by QR
  // (group-cart.js) with a WhatsApp number. Never shown to staff; used only for stamps when the owner chose "members".
  members: z.array(z.object({ phone: z.string().max(40), name: z.string().trim().max(40).refine((value) => value === "" || oneLine.test(value)).optional() }).strict())
    .max(MAX_GROUP_MEMBERS).optional(),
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
  // One limiter after another, each only after the one before let the order through: a phone flooding the page is stopped
  // by its own IP limit and never uses up the page's shared limit, which would lock every real guest out.
  const limited = !(await c.env.PAGER_IP_LIMITER.limit({ key: `${ip}:${slug}` })).success
    || !(await c.env.PAGER_DEDUPE_LIMITER.limit({ key: parsed.data.idempotencyKey })).success
    || !(await c.env.PAGER_PAGE_LIMITER.limit({ key: slug })).success;
  if (limited) return c.json({ error: "rate_limited", retryAfterSeconds: 60 }, 429, { "Retry-After": "60" });
  // The local and hosted demo's own page (APP_ENV local, LOCAL_DEMO_PAGE_SLUG) takes orders from /local/preview/site before
  // it is ever published, as that preview is its customer page; every other page must be published.
  const demoPage = c.env.APP_ENV === "local" && Boolean(c.env.LOCAL_DEMO_PAGE_SLUG) && c.env.LOCAL_DEMO_PAGE_SLUG === slug;
  // The business's order limits (business_counter_settings) come with the page, so the order path adds no D1 round trip.
  // So do the page's checkout offers when the order claims any: the published ones, or the draft's on the demo page that
  // takes orders before it is published; the CASE skips both reads for an order without offers.
  const page = await c.env.DB.prepare(`SELECT p.id AS pageId,p.business_id AS businessId,ps.table_count AS tableCount,cs.ring_remote AS ringRemote,lp.enabled AS loyaltyOn,
      bcs.table_waiting_max AS tableWaitingMax,bcs.phone_gap_minutes AS phoneGapMinutes,p.timezone AS timezone,p.language AS language,
      CASE WHEN ?3=1 THEN CASE WHEN ?2=1
        THEN (SELECT json_extract(d.content_json,'$.orderDeals') FROM page_sections d WHERE d.page_id=p.id AND d.section_kind='profile-view')
        ELSE (SELECT json_extract(pp.snapshot_json,'$.profile.orderDeals') FROM page_publications pp WHERE pp.id=p.published_publication_id) END END AS deals
    FROM slug_registry s
    JOIN business_pages p ON p.id=s.page_id JOIN businesses b ON b.id=p.business_id
    LEFT JOIN page_pager_settings ps ON ps.page_id=p.id LEFT JOIN page_counter_settings cs ON cs.page_id=p.id
    LEFT JOIN loyalty_programs lp ON lp.business_id=p.business_id LEFT JOIN business_counter_settings bcs ON bcs.business_id=p.business_id
    WHERE s.slug=?1 AND ${operatingPageCondition("p")} AND (p.published_publication_id IS NOT NULL OR ?2=1) AND p.deleted_at IS NULL
      AND p.availability_state='available' AND b.status='active'`).bind(slug, demoPage ? 1 : 0, order.offers?.length ? 1 : 0).first<{ pageId: string; businessId: string; tableCount: number | null; ringRemote: number | null; loyaltyOn: number | null;
      tableWaitingMax: number | null; phoneGapMinutes: number | null; timezone: string | null; language: string | null; deals: string | null }>();
  if (!page) return c.json({ error: "not_found" }, 404);
  let published: unknown;
  try { published = page.deals ? JSON.parse(page.deals) : undefined; } catch { published = undefined; }
  const offers = order.offers?.length ? verifiedOfferLines(published, order.offers, { mode: order.mode, now: new Date(), timeZone: page.timezone ?? "Africa/Cairo",
    language: page.language === "ar" ? "ar" : "en" }) : [];
  // With a table count set, only tables 1 to that count can order; the guest page shows the range from tableCount.
  // A delivery or pickup order has no table: it rings every phone.
  const table = remote ? null : tableNumberWithin(order.tableNumber!, page.tableCount ?? null);
  if (!remote && page.tableCount != null && table === null) return c.json({ error: "table_out_of_range", tableCount: page.tableCount }, 422);
  if (!c.env.VAPID_PUBLIC_KEY || !c.env.VAPID_PRIVATE_KEY || !c.env.VAPID_SUBJECT) {
    console.error("pager_not_configured"); return c.json({ error: "staff_unavailable" }, 503);
  }
  // One order per phone every few minutes and a cap on waiting orders per table, both the owner's per-business settings
  // (default 2 minutes and 3 orders; domain/order-limits.ts, domain/pager-order-guard.ts). The phone is known by a random
  // id in an HttpOnly cookie that only this route reads; a phone without one gets one now.
  let phoneId = getCookie(c, deviceCookie) ?? "";
  const newDevice = !/^[0-9a-f-]{36}$/.test(phoneId);
  if (newDevice) {
    phoneId = crypto.randomUUID();
    setCookie(c, deviceCookie, phoneId, { path: "/api/pager", httpOnly: true, secure: true, sameSite: "Strict", maxAge: 30 * 86_400 });
  }
  const guardTable = remote ? await remoteKey(order.mode as "delivery" | "pickup", page.pageId, phone!) : order.tableNumber!;
  // The order's id is the guest phone's idempotency key, so the same order sent twice (or scanned by a waiter after it
  // arrived) is one order: the second copy writes nothing and rings no one.
  const orderId = order.idempotencyKey.toLowerCase();
  // Cost lab only: the claim and the order's summary ride in the guard's own row (costlab/guard-object.ts), no D1 write.
  const labKey = lab.ns && phone && page.loyaltyOn === 1 ? await labPhoneKey(c.env, page.businessId, phone) : null;
  const labExtra = lab.ns ? { labClaim: labKey ? { phoneKey: labKey, last3: phone!.slice(-3), firstName: order.customerName?.trim().split(/\s+/)[0]?.slice(0, 40) || null } : null,
    labSummary: lab.summaries ? JSON.stringify({ m: order.mode, ...(order.customerName ? { n: order.customerName } : {}), i: order.items.map((i) => [i.name, i.quantity]),
      ...(offers.length ? { o: order.offers } : {}) }) : null } : {};
  const guard = await guardOrder(c.env.DB, { pageId: page.pageId, table: guardTable, device: await deviceKey(page.pageId, phoneId, ip), address: await addressKey(page.pageId, ip), newDevice,
    repeatKey: await repeatKey(page.pageId, guardTable, order.items), orderId, limits: { tableWaitingMax: page.tableWaitingMax, phoneGapMinutes: page.phoneGapMinutes }, ...labExtra });
  if (!guard.ok) {
    if (guard.reason === "known") return c.json({ accepted: true, orderId, already: true }, 202);
    // The guest page shows `message` through its copy table (Arabic in site-copy.ts), with n in minutes.
    const message = guard.reason === "table" ? "This table already has orders waiting. Please ask a staff member." : "You just sent an order. You can send another in {n} min.";
    return c.json({ error: "order_limit", reason: guard.reason, retryAfterSeconds: guard.retryAfterSeconds, n: Math.ceil(guard.retryAfterSeconds / 60), message },
      429, { "Retry-After": String(guard.retryAfterSeconds) });
  }
  // With a number and loyalty on, the order can be stamped with one tap and the guest's phone gets its private card token
  // (domain/loyalty-guest.ts). Without the loyalty secret the order still goes, without stamps.
  const cardToken = lab.ns ? (labKey ? await makeCardToken(loyaltyCardSecret(c.env), page.businessId, labKey, "view") : null) : phone ? await orderClaim(c.env, { orderId: guard.orderId, businessId: page.businessId, pageId: page.pageId, phone, name: order.customerName ?? "" }) : null;
  const group = !remote && order.members?.length && page.loyaltyOn === 1
    ? await groupClaims(c.env, { orderId: guard.orderId, businessId: page.businessId, pageId: page.pageId, owner: phone, members: order.members, items: order.items }) : 0;
  const result = await sendPager(c.env.DB, page.pageId, { businessId: page.businessId, pageId: page.pageId, orderId: guard.orderId, ...(guard.flagged ? { flagged: true } : {}), ...(guard.repeat ? { repeat: true } : {}),
    ...(remote ? { mode: order.mode as "delivery" | "pickup" } : { tableNumber: order.tableNumber! }),
    ...(order.customerName ? { customerName: order.customerName } : {}), ...(phone ? { phone } : {}), ...(order.details ? { details: order.details } : {}),
    ...(order.mode === "delivery" && order.building ? { building: order.building } : {}),
    ...(order.mode === "delivery" && order.instructions ? { instructions: order.instructions } : {}), ...(remote && page.ringRemote === 0 ? { counterQuiet: true } : {}),
    ...(cardToken ? { stamp: true } : {}), ...(group ? { groupStamps: group } : {}),
    // A table order with no number, with loyalty on: staff can type the guest's number on its card to stamp it.
    ...(!remote && !cardToken && page.loyaltyOn === 1 ? { stampByPhone: true } : {}), ...(order.note ? { note: order.note } : {}), ...(offers.length ? { offers } : {}),
    items: order.items.map((i) => ({ name: i.name, quantity: i.quantity, ...(i.options ? { options: i.options } : {}) })) },
  { publicKey: c.env.VAPID_PUBLIC_KEY, privateKey: c.env.VAPID_PRIVATE_KEY, subject: c.env.VAPID_SUBJECT }, fetch, table, pagerBackground(() => c.executionCtx));
  // orderId lets the guest's page ask whether staff confirmed it (POST /api/pager/:slug/status) and cancel it.
  if (result.delivered) return c.json({ accepted: true, orderId: guard.orderId, ...(cardToken ? { cardToken } : {}) }, 202);
  await Promise.all([releaseOrder(c.env.DB, page.pageId, guard.orderId), cardToken || group ? deleteOrderClaim(c.env.DB, guard.orderId) : null]);
  return c.json({ error: "staff_unavailable" }, 503);
});

const orderRef = z.object({ orderId: z.string().regex(/^[0-9a-f-]{36}$/) }).strict();
/**
 * A small JSON body with the order id (POST keeps it out of addresses and logs), under the IP limiter with its own key per
 * page: guests on one mobile network share an address, so a count across every café would hold their checks back.
 */
async function guestOrderRequest(c: { req: { header(name: string): string | undefined; param(name: string): string | undefined; json(): Promise<unknown> }; env: Env }):
  Promise<{ slug: string; orderId: string } | "invalid" | "limited"> {
  if (Number(c.req.header("Content-Length") ?? 0) > 256) return "invalid";
  const parsed = orderRef.safeParse(await c.req.json().catch(() => null));
  const slug = c.req.param("slug") ?? "";
  if (!parsed.success || !slug || slug.length > 120) return "invalid";
  const ip = c.req.header("CF-Connecting-IP") ?? "unknown";
  if (c.env.PAGER_IP_LIMITER && !(await c.env.PAGER_IP_LIMITER.limit({ key: `order:${ip}:${slug}` })).success) return "limited";
  return { slug, orderId: parsed.data.orderId };
}

// The guest's page asks a few times (and when the guest comes back to it) whether staff confirmed the order. One D1 read.
router.post("/api/pager/:slug/status", async (c) => {
  c.header("cache-control", "private, no-store");
  const request = await guestOrderRequest(c);
  if (request === "invalid") return c.json({ error: "invalid_request" }, 400);
  if (request === "limited") return c.json({ error: "rate_limited", retryAfterSeconds: 60 }, 429, { "Retry-After": "60" });
  const state = await guestOrderState(c.env.DB, request.slug, request.orderId);
  return state ? c.json({ state }) : c.json({ error: "not_found" }, 404);
});

// "Waiter took my order": a waiting order closes as cancelled by the guest, and staff phones get a notice so nobody makes
// the app order too. The notice rings the table's section (every phone for delivery and pickup) after the answer.
router.post("/api/pager/:slug/cancel", async (c) => {
  c.header("cache-control", "private, no-store");
  const request = await guestOrderRequest(c);
  if (request === "invalid") return c.json({ error: "invalid_request" }, 400);
  if (request === "limited") return c.json({ error: "rate_limited", retryAfterSeconds: 60 }, 429, { "Retry-After": "60" });
  const closed = await cancelGuestOrder(c.env.DB, request.slug, request.orderId);
  if (!closed) {
    const state = await guestOrderState(c.env.DB, request.slug, request.orderId);
    return state ? c.json({ state }, 409) : c.json({ error: "not_found" }, 404);
  }
  if (c.env.VAPID_PUBLIC_KEY && c.env.VAPID_PRIVATE_KEY && c.env.VAPID_SUBJECT) {
    const page = await c.env.DB.prepare(`SELECT p.business_id AS businessId,ps.table_count AS tableCount FROM business_pages p
      LEFT JOIN page_pager_settings ps ON ps.page_id=p.id WHERE p.id=?`).bind(closed.pageId).first<{ businessId: string; tableCount: number | null }>();
    const remote = /^[DP]:/.test(closed.table);
    const work = sendPager(c.env.DB, closed.pageId, { kind: "cancel", ...(page ? { businessId: page.businessId } : {}), pageId: closed.pageId, orderId: request.orderId,
      ...(remote ? { mode: closed.table.startsWith("D") ? "delivery" as const : "pickup" as const } : { tableNumber: closed.table }) },
    { publicKey: c.env.VAPID_PUBLIC_KEY, privateKey: c.env.VAPID_PRIVATE_KEY, subject: c.env.VAPID_SUBJECT }, fetch,
    remote ? null : tableNumberWithin(closed.table, page?.tableCount ?? null), pagerBackground(() => c.executionCtx))
      .catch((error: unknown) => console.warn("pager_cancel_notice_failed", error instanceof Error ? error.name : "unknown"));
    const background = pagerBackground(() => c.executionCtx);
    if (background) background(work); else await work;
  }
  return c.json({ state: "cancelled" });
});

async function labPhoneKey(env: Env, businessId: string, phone: string): Promise<string | null> {
  try { return await phoneKey(loyaltyPhoneSecret(env), businessId, phone); } catch { return null; }
}

export async function orderClaim(env: Env, input: { orderId: string; businessId: string; pageId: string; phone: string; name: string }): Promise<string | null> {
  let secret: string;
  try { secret = loyaltyPhoneSecret(env); } catch { return null; }
  const firstName = input.name.trim().split(/\s+/)[0]?.slice(0, 40) || null;
  return createOrderClaim(env.DB, loyaltyCardSecret(env), { orderId: input.orderId, businessId: input.businessId, pageId: input.pageId,
    key: await phoneKey(secret, input.businessId, input.phone), last3: input.phone.slice(-3), firstName }, new Date());
}

/**
 * The group guests' stamp claims (domain/loyalty-guest.ts createGroupClaims): numbers that read as a phone, each once and
 * not the order owner's, and at most one stamp per item ordered, so 3 drinks never stamp 5 cards (the owner's own stamp
 * takes one of them when the order carries a number). Returns how many guests will be stamped with the order (0 when
 * the owner chose "owner" stamps, or loyalty secrets are missing).
 */
async function groupClaims(env: Env, input: { orderId: string; businessId: string; pageId: string; owner: string | null;
  members: Array<{ phone: string; name?: string | undefined }>; items: Array<{ quantity: number }> }): Promise<number> {
  let secret: string;
  try { secret = loyaltyPhoneSecret(env); } catch { return 0; }
  const room = input.items.reduce((sum, item) => sum + item.quantity, 0) - (input.owner ? 1 : 0);
  const seen = new Set(input.owner ? [input.owner] : []);
  const members: GroupMemberClaim[] = [];
  for (const member of input.members) {
    const phone = normalizePhone(member.phone);
    if (!phone || seen.has(phone) || members.length >= Math.min(room, MAX_GROUP_MEMBERS)) continue;
    seen.add(phone);
    const firstName = (member.name ?? "").split(/\s+/)[0]?.slice(0, 40) || null;
    members.push({ key: await phoneKey(secret, input.businessId, phone), last3: phone.slice(-3), firstName });
  }
  return createGroupClaims(env.DB, { orderId: input.orderId, businessId: input.businessId, pageId: input.pageId, members }, new Date());
}

// The guest's private stamp card on this page (domain/loyalty-guest.ts): one D1 read, no write. POST keeps the token out
// of addresses and logs.
router.post("/api/loyalty/card/:slug", async (c) => {
  c.header("cache-control", "private, no-store");
  if (Number(c.req.header("Content-Length") ?? 0) > 512) return c.json({ error: "invalid_request" }, 400);
  const body = await c.req.json().catch(() => null) as { token?: unknown } | null;
  const slug = c.req.param("slug") ?? "";
  if (!body || !isCardToken(body.token) || slug.length > 120) return c.json({ error: "invalid_request" }, 400);
  // A guest's page asks once a day; the per-address limit stops a script from trying tokens or reading cards in bulk.
  const ip = c.req.header("CF-Connecting-IP") ?? "unknown";
  if (c.env.PAGER_IP_LIMITER && !(await c.env.PAGER_IP_LIMITER.limit({ key: `card:${ip}` })).success) return c.json({ error: "rate_limited", retryAfterSeconds: 60 }, 429, { "Retry-After": "60" });
  let secret: string;
  try { secret = loyaltyCardSecret(c.env); } catch { return c.json({ error: "loyalty_not_configured" }, 503); }
  const card = await guestCard(c.env.DB, secret, slug, body.token);
  return card.state === "none" ? c.json({ state: "none" }, 404) : c.json(card);
});
export default router;
