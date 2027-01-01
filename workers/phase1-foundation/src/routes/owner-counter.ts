// Owns cashier mode's HTTP side: the gate that keeps a locked phone to discovery and cashier routes, the cookie, and the
// cashier routes (state, sign in/out, look up, stamp, undo, free item, rename, order stamp, card link, the free-item code
// a guest shows (lookup-token, redeem-token), leave cashier mode). A free item by a number alone is a manager's (owner, Dec 30). Rules live in
// domain/counter.ts and domain/loyalty.ts. The owner's settings routes are in owner-loyalty.ts.
import { Hono } from "hono";
import type { MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { basicStaffIds, checkPin, linkStaffPhonePush, listCashiers, lockFromRow, lockRead, revokeLock, signedManager, signInCashier, type LockRow } from "../domain/counter";
import { upsertPagerSubscription } from "../domain/pager-subscriptions";
import { subscriptionInput } from "./owner-pager";
import { cardPhone, counterTokenHash, loyaltyCardSecret, loyaltyPhoneSecret, normalizePhone, phoneKey } from "../domain/loyalty-keys";
import { getProgram, lookupCard, renameCard, stampCard, undoStamp } from "../domain/loyalty";
import { featureMinimumTier, tierHasFeature } from "../domain/entitlements";
import { DomainError } from "../domain/errors";
import { authenticateOwner, ownerSessionAsked, resolveOwnerClaims } from "../security/identity";
import { ownerSessionRead, type OwnerSessionRow } from "../security/owner-sign-in";
import { input, type OwnerContext } from "./owner-route-helpers";
import { deviceKey } from "../domain/pager-order-guard";
import { orderBook } from "../domain/order-book";
import { pagerBackground, pagerPublicKeyCacheBust, sendPager } from "../domain/pager-push";
import { tableNumberWithin } from "../domain/pager-tables";
import { staffRing } from "../domain/staff-ring";
import { orderClaim } from "./pager";
import { askedMarks, cancelAnswer, checkAnswer, laterAnswer, markAnswer, readyAnswer, startAnswer } from "./order-made";
import { claimOrderByPhone, MAX_GROUP_MEMBERS, stampGroupLater } from "../domain/loyalty-guest";
import { cardLink, confirmAnswer, confirmStampInput, stampGroupInput, stampRequest, undoStampInput } from "./owner-loyalty";
import { orderStampKey, undoOrderStamp } from "../domain/loyalty-confirm";
import { ownFits } from "../domain/gift-pricing";
import { giftFields, holdForOrder, priceWithGifts, type GiftedOrder } from "../domain/loyalty-gift-order";
import { settleRefused } from "../domain/loyalty-gift-settle";
import { redeemReward } from "../domain/loyalty-redeem";
import { usedMark, winCodeCard } from "../domain/loyalty-win";
import { getLateMinutes } from "../domain/late-order-settings";
import { pageAddress } from "../domain/public-page-url";
import { orderCodeProblem } from "../domain/order-code-age";
import { orderPrepMinutes, pricingSource, PRICING_PATHS, stampTotalMinor } from "../domain/order-pricing";
import { codeItemIds, priceOrderCode, type ScannedPricedOrder } from "../domain/order-code-pricing";
import { orderRecord } from "../domain/order-records";
import { readyInMinutes } from "../domain/late-order";

type App = { Bindings: Env; Variables: AppVariables };
export const COUNTER_COOKIE = "nextap_counter";
const counter = "/owner/businesses/:businessId/pages/:pageId/counter";
const router = new Hono<App>();

export function setCounterCookie(context: OwnerContext, token: string) {
  setCookie(context, COUNTER_COOKIE, token, { httpOnly: true, secure: true, sameSite: "Strict", path: "/owner", maxAge: 365 * 86_400 });
}

/**
 * Runs before every /owner route. A phone whose cookie matches an active lock reaches only discovery, /owner/counter and
 * its own page's cashier routes; anything else answers 423 counter_locked. A cookie that matches no active lock (the
 * owner turned cashier mode off from another phone) is dropped and the phone is a normal owner phone again.
 */
export const counterGate: MiddlewareHandler<App> = async (context, next) => {
  // a tap over a staff connection names its phone by the cookie's hash (order-book-staff-calls.ts)
  const live = context.env.LIVE_SIGN_IN;
  const token = live ? live.counter : getCookie(context, COUNTER_COOKIE);
  if (!token) return next();
  // The lock and the sign-in are read in one D1 call: every route a locked phone may use asks the sign-in next
  // (security/identity.ts authenticateOwner). A failed call is this request's error, before anything is said of either.
  const db = context.env.DB;
  const hash = live ? token : /^[A-Za-z0-9_-]{20,100}$/.test(token) ? await counterTokenHash(token) : null;
  const session = await ownerSessionAsked(context);
  const reads = [...(hash ? [lockRead(db, hash)] : []), ...(session ? [ownerSessionRead(db, session)] : [])];
  const rows = (reads.length ? await db.batch(reads) : []).map((read) => read.results?.[0] ?? null);
  const lock = hash ? lockFromRow(rows[0] as LockRow | null) : null;
  const claims = resolveOwnerClaims(context, session ? rows[reads.length - 1] as OwnerSessionRow | null : undefined);
  claims.catch(() => undefined);
  context.set("ownerClaims", claims);
  if (!lock) {
    deleteCookie(context, COUNTER_COOKIE, { path: "/owner", secure: true });
    return next();
  }
  const path = context.req.path;
  const own = `/owner/businesses/${lock.businessId}/pages/${lock.pageId}/counter/`;
  if (path !== "/owner/discovery" && path !== "/owner/counter" && !path.startsWith(own)) return context.json({ error: "counter_locked" }, 423);
  context.set("counterLock", lock);
  return next();
};

/** Sent by a cashier screen on which a cashier is signed in (apps/owner/screens/counter/counter-api.ts). */
const CASHIER_HEADER = "x-nextap-cashier";

/** A cashier route needs this phone's lock for this page, made by the same signed-in identity, still a member. A write from a
 *  screen that shows a signed-in cashier is refused once that sign-in is over (the owner turned the cashier off): the lock is
 *  already read by counterGate, so this costs nothing. A phone where nobody signed in keeps what "phone" allows.
 *  `need`: "phone" for the phone itself (state, sign-in, confirming orders); "ring" for a signed-in cashier's order alerts
 *  (tier 2, cashierRing); "loyalty" for a signed-in cashier's stamps and free items (tier 3). */
export async function requireCounter(context: OwnerContext, need: "phone" | "ring" | "loyalty"): Promise<Response | null> {
  const lock = context.get("counterLock");
  const actor = context.get("ownerActor");
  if (!lock || !actor) return context.json({ error: "counter_required" }, 403);
  if (lock.businessId !== context.req.param("businessId") || lock.pageId !== context.req.param("pageId") || lock.identityId !== actor.identityId) {
    return context.json({ error: "forbidden" }, 403);
  }
  if (!lock.cashierId && context.req.method !== "GET" && context.req.header(CASHIER_HEADER)) return context.json({ error: "cashier_sign_in_required" }, 401);
  // read with the lock, for the lock's identity and business, which are this request's (above)
  if (!lock.member) return context.json({ error: "forbidden" }, 403);
  context.set("counterPlanTier", lock.planTier);
  if (need === "phone") return null;
  if (!lock.cashierId) return context.json({ error: "cashier_sign_in_required" }, 401);
  // One cashier phone rings at tier 2; stamps and free items are tier 3 (owner, Dec 30). A phone left in cashier mode
  // after a move down can still read, sign in and leave with the manager PIN; what its tier lacks is refused.
  const feature = need === "ring" ? "cashierRing" : "loyalty";
  if (!tierHasFeature(lock.planTier, feature)) return context.json({ error: "feature_not_entitled", feature, requiredTier: featureMinimumTier(feature) }, 403);
  return null;
}

async function cardKey(context: OwnerContext, rawPhone: string): Promise<{ key: string; last3: string }> {
  const phone = cardPhone(rawPhone);
  if (!phone) throw new DomainError("invalid_phone", 422);
  return { key: await phoneKey(loyaltyPhoneSecret(context.env), context.req.param("businessId") ?? "", phone), last3: phone.slice(-3) };
}

/** The card a scanned free-item code names: the one-time code of the guest's own phone (domain/loyalty-win.ts), checked against
 * this phone's business, with `used`, the free items the card had used when it was made. Anything else (a card token, the
 * link of an older message, a code of another business) is refused like an unknown card. */
async function tokenCard(context: OwnerContext, token: string): Promise<{ key: string; used: number }> {
  const won = await winCodeCard(context.env.DB, loyaltyCardSecret(context.env), context.get("counterLock")!.businessId, token);
  if (!won) throw new DomainError("card_code_invalid", 404);
  return won;
}

const phone = z.string().min(1).max(40);
const cardCode = z.string().regex(/^(?:[A-Za-z0-9_-]{44}|[A-Za-z0-9_-]{64})$/);
const firstName = z.string().trim().min(1).max(40).regex(/^[^\p{Cc}]+$/u);
const key = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
const pin = z.string().min(4).max(12);
const actorOf = (context: OwnerContext) => {
  const lock = context.get("counterLock")!;
  return { businessId: lock.businessId, pageId: lock.pageId, cashierId: lock.cashierId!, cashierName: lock.cashierName! };
};

// A cashier phone confirms a guest order of its own page or marks it fake (domain/pager-order-guard.ts), like
// routes/owner-pager.ts; a confirm is named after the signed-in cashier (or the phone's label).
// The id pattern keeps "/orders/scan" (below) from being read as an order id: Hono tries routes in the order they are added.
router.post(counter + "/orders/:orderId{[0-9a-f-]{36}}", async (context) => {
  const denied = await requireCounter(context, "phone");
  if (denied) return denied;
  const body = await input(context, z.object({ action: z.enum(["done", "ignore", "start", "ready", "check"]), stamp: confirmStampInput.optional() }).strict());
  const orderId = context.req.param("orderId") ?? "";
  if (!/^[0-9a-f-]{36}$/.test(orderId)) return context.notFound();
  const lock = context.get("counterLock")!;
  if (body.action === "ready") return readyAnswer(context, lock.pageId, orderId);
  // a phone where nobody signed in still confirms and starts: a gift is then given in the phone's name
  const phoneActor = { ...actorOf(context), cashierName: lock.cashierName ?? lock.label ?? "Counter" };
  if (body.action === "start") return startAnswer(context, phoneActor, orderId, lock.cashierName ?? lock.label ?? "");
  if (body.action === "check") return checkAnswer(context, lock.pageId, orderId);
  // Confirm with the guest's stamp (routes/owner-loyalty.ts confirmAnswer): the stamp needs a signed-in cashier and tier 3
  if (body.action === "done" && body.stamp) {
    return confirmAnswer(context, orderId, lock.cashierName ?? lock.label ?? "", actorOf(context), body.stamp,
      !lock.cashierId ? "cashier_sign_in_required" : tierHasFeature(context.get("counterPlanTier"), "loyalty") ? null : "feature_not_entitled");
  }
  const result = await orderBook(context.env, lock.pageId).mark(orderId, body.action, lock.cashierName ?? lock.label ?? "");
  return markAnswer(context, phoneActor, orderId, body.action, result);
});

// An order too big for one notification arrives with its last lines cut (domain/pager-push.ts). A signed-in cashier reads the
// lines of that one order, by its id: an order of this phone's own page that still waits or came in the last day. Never a
// list, and no name, number or address.
router.get(counter + "/orders/:orderId{[0-9a-f-]{36}}/lines", async (context) => {
  context.header("cache-control", "private, no-store");
  const denied = await requireCounter(context, "ring");
  if (denied) return denied;
  const items = await orderBook(context.env, context.get("counterLock")!.pageId).lines(context.req.param("orderId") ?? "", Date.now() - 86_400_000);
  return items ? context.json({ items }) : context.notFound();
});

// The page's booked orders, for the Later tab and "Time to start" (order-made.ts laterAnswer): a signed-in cashier,
// who gets the same orders by push.
router.get(counter + "/orders/later", async (context) => {
  const denied = await requireCounter(context, "ring");
  return denied ?? laterAnswer(context, context.get("counterLock")!.pageId);
});

// Staff cancel an order of this page that was confirmed, and its stamps go back (as in owner-pager.ts).
router.post(counter + "/orders/:orderId{[0-9a-f-]{36}}/cancel", async (context) => {
  const denied = await requireCounter(context, "phone");
  if (denied) return denied;
  await input(context, z.object({}).strict());
  const lock = context.get("counterLock")!;
  return cancelAnswer(context, lock, context.req.param("orderId") ?? "", lock.cashierName ?? lock.label ?? "");
});

// The waiter scanned a guest's order code (the QR on the guest's phone when its order could not be sent, or while it
// waits): the order reaches the staff phones as if the guest had sent it. The code is the guest's, so every field is
// checked as the guest route checks it, and the first copy of the order id wins: an order that already arrived (or was
// scanned) answers { already: true } and writes and rings nothing; one the guest cancelled adds cancelled: true.
// Prices (Job 8 item 3): the code carries names only (the QR stays small), so the server prices it from the published page
// by name (domain/order-code-pricing.ts, then order-pricing.ts priceOrder) and staff get line prices, the total and the
// flags, as from the guest route. `preview: true` answers 200 { lines, totals, offers } and writes and rings nothing (the
// cashier's card shows it before Send). A line that is sold out, has a choice not on the menu, or is not on the menu at all
// ("gone") stops the send with 409 order_flagged and the same priced lines, until the cashier sends again with
// `confirmFlagged: true`; staff then see the flags on the card. `expectTotalMinor` (the total the card showed) answers 409
// prices_changed when the menu changed since. A page with no published menu sends names only, as before.
const oneLine = /^[^\p{Cc}]+$/u;
const MAX_CODE_LINES = 40;
const scannedOrder = z.object({
  orderId: z.string().uuid(),
  tableNumber: z.string().trim().min(1).max(12).regex(/^[A-Za-z0-9-]+$/),
  customerName: z.string().trim().max(40).refine((value) => value === "" || oneLine.test(value)).optional(),
  phone: z.string().max(40).optional(),
  note: z.string().trim().max(100).refine((value) => value === "" || oneLine.test(value)).optional(),
  items: z.array(z.object({ name: z.string().trim().min(1).max(80).regex(oneLine), quantity: z.number().int().min(1).max(99),
    options: z.array(z.string().trim().min(1).max(60).regex(oneLine)).max(8).optional() }).strict()).min(1).max(MAX_CODE_LINES),
  // the order's time from the code (ms); an owner app from before Dec 15 sends none and is let through
  orderedAt: z.number().int().optional(),
  preview: z.literal(true).optional(),
  confirmFlagged: z.literal(true).optional(),
  expectTotalMinor: z.number().int().min(0).max(1e9).optional(),
  // the loyalty gifts used on it, as in routes/pager.ts, in the order code
  ...giftFields,
}).strict().refine(ownFits);
router.post(counter + "/orders/scan", async (context) => {
  const denied = await requireCounter(context, "phone");
  if (denied) return denied;
  const body = await context.req.json().catch(() => null) as { items?: unknown } | null;
  // a code over 40 lines is never cut short: it is refused with its count (Job 8 item 4)
  if (Array.isArray(body?.items) && body.items.length > MAX_CODE_LINES) return context.json({ error: "too_many_items", count: body.items.length, max: MAX_CODE_LINES }, 422);
  const parsed = scannedOrder.safeParse(body);
  if (!parsed.success) return context.json({ error: "invalid_order_code" }, 400);
  const order = parsed.data;
  // the time limit the owner chose in place of signing codes (domain/order-code-age.ts), against this server's clock
  const timeProblem = order.orderedAt === undefined ? null : orderCodeProblem(order.orderedAt, Date.now());
  if (timeProblem) return context.json({ error: timeProblem === "ahead" ? "order_code_ahead" : "order_code_too_old" }, 422);
  const lock = context.get("counterLock")!;
  const env = context.env;
  // the published page's prices come in the same read (PRICING_PATHS, as domain/order-page-read.ts reads them)
  const page = await env.DB.prepare(`SELECT ps.table_count AS tableCount,lp.enabled AS loyaltyOn,p.timezone AS timezone,p.language AS language,bcs.ready_buffer_minutes AS readyBuffer,bcs.default_ready_minutes AS defaultReady,
      (SELECT json_extract(pp.snapshot_json,${PRICING_PATHS.map((path) => `'${path}'`).join(",")}) FROM page_publications pp WHERE pp.id=p.published_publication_id) AS pricing
    FROM business_pages p LEFT JOIN page_pager_settings ps ON ps.page_id=p.id LEFT JOIN loyalty_programs lp ON lp.business_id=p.business_id
      LEFT JOIN business_counter_settings bcs ON bcs.business_id=p.business_id WHERE p.id=? AND p.business_id=?`)
    .bind(lock.pageId, lock.businessId).first<{ tableCount: number | null; loyaltyOn: number | null; timezone: string | null; language: string | null; readyBuffer: number | null; defaultReady: number | null; pricing: string | null }>();
  if (!page) return context.notFound();
  const table = tableNumberWithin(order.tableNumber, page.tableCount ?? null);
  if (page.tableCount != null && table === null) return context.json({ error: "table_out_of_range", tableCount: page.tableCount }, 422);
  // priced now, on the café's clock: what the staff charge is today's menu, sold-out items included
  const source = pricingSource(page.pricing);
  const when = { mode: "dine_in" as const, now: new Date(), timeZone: page.timezone ?? "Africa/Cairo", language: page.language === "ar" ? "ar" as const : "en" as const,
    // a menu time is judged by the minute the guest made the code: a breakfast ordered in time is not flagged because it was scanned after it
    served: { at: order.orderedAt ?? Date.now(), late: true } };
  if (source && !tierHasFeature(context.get("counterPlanTier"), "menuTimes")) delete source.menuTimes;
  const orderId = order.orderId.toLowerCase(), orders = orderBook(env, lock.pageId);
  const place = { db: env.DB, books: (pageId: string) => orderBook(env, pageId), secret: () => loyaltyCardSecret(env), businessId: lock.businessId,
    enabled: page.loyaltyOn === 1 && tierHasFeature(context.get("counterPlanTier"), "loyalty") };
  const gifted = await priceWithGifts(place, order, orderId, source, when.language, (gift) => source ? priceOrderCode(source, order.items, { ...when, gift }) : null, when.now);
  const viewOf = ({ priced, missed, friendGifts }: GiftedOrder<ScannedPricedOrder | null>) => priced ? { lines: priced.lines, totals: { subtotalMinor: priced.subtotalMinor, serviceMinor: priced.serviceMinor,
    taxMinor: priced.taxMinor, deliveryFeeMinor: priced.deliveryFeeMinor, totalMinor: priced.totalMinor, currency: priced.currency },
    offers: priced.offers.map(({ label, minor }) => ({ label, minor })), ...(missed ? { giftMissed: missed } : {}), ...(friendGifts ? { friendGifts } : {}) } : null;
  const { priced, gift } = gifted, missed = gifted.missed ?? gifted.friendGifts, view = viewOf(gifted) ?? {}, totals = viewOf(gifted)?.totals;
  if (order.preview) return context.json(view);
  if (priced && priced.lines.some((line) => line.problem) && !order.confirmFlagged) return context.json({ error: "order_flagged", ...view }, 409);
  if (priced && order.expectTotalMinor !== undefined && priced.totalMinor !== order.expectTotalMinor) return context.json({ error: "prices_changed", ...view }, 409);
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT) return context.json({ error: "staff_unavailable" }, 503);
  const phone = order.phone ? normalizePhone(order.phone) : null;
  // With a number and loyalty on, the order's claim for the one-tap stamp goes on the order's own row.
  const earns = page.loyaltyOn === 1 && !(gift && stampTotalMinor(priced!) <= 0);
  const stamp = phone && earns ? await orderClaim(env, { businessId: lock.businessId, phone, name: order.customerName ?? "" }) : null;
  const gone = gift ? await holdForOrder(place, gift, { id: orderId, pageId: lock.pageId, where: order.tableNumber, name: order.customerName }, when.now.getTime()) : [];
  // the code was read twice at once: the first copy has it (below); else someone else was first, and the card is read again
  if (gone.length && !await orders.state(orderId)) {
    if (gift!.more) await settleRefused(env.DB, orderId, gift);
    return context.json({ error: "prices_changed", ...viewOf(gifted.without!(gone)) }, 409);
  }
  // the guest's countdown after a confirm, as on an order the guest sent
  const readyIn = readyInMinutes(source ? orderPrepMinutes(source, codeItemIds(source, order.items, when)) : null, page.readyBuffer, page.defaultReady);
  // What the scanned order says, the same for the staff's push and for the record on its row (domain/order-records.ts).
  const content = { tableNumber: order.tableNumber,
    ...(order.customerName ? { customerName: order.customerName } : {}), ...(phone ? { phone } : {}), ...(order.note ? { note: order.note } : {}),
    ...(stamp ? { stamp: true } : earns ? { stampByPhone: true } : {}), ...(gift || missed ? { gift: gift ? "used" as const : "missed" as const } : {}),
    // the same push as a priced guest order (routes/pager.ts): line prices or flags, the offers with amounts, the totals
    ...(priced && totals ? { ...(priced.offers.length ? { offers: priced.offers.map((offer) => offer.label), offerMinors: priced.offers.map((offer) => offer.minor) } : {}), prices: totals } : {}),
    items: priced ? priced.lines.map((line) => ({ name: line.name, quantity: line.quantity, ...(line.options ? { options: line.options } : {}),
      ...(line.lineMinor !== undefined ? { minor: line.lineMinor } : {}), ...(line.problem ? { problem: line.problem } : {}), ...(line.offer ? { offer: true } : {}) }))
      : order.items.map((i) => ({ name: i.name, quantity: i.quantity, ...(i.options ? { options: i.options } : {}) })) };
  const message = { businessId: lock.businessId, pageId: lock.pageId, orderId, ...(readyIn ? { readyInMinutes: readyIn } : {}), ...content };
  const taken = await orders.takeScanned({ ring: await staffRing(env, lock.pageId, message, table), readyInMinutes: readyIn, table: order.tableNumber, orderId, device: await deviceKey(lock.pageId, `staff:${lock.id}`, ""), claim: stamp, timeZone: page.timezone,
    stampTotalMinor: priced ? stampTotalMinor(priced) : null, record: orderRecord({ ...content, readyInMinutes: readyIn }, priced?.detail), gift: gift ?? null });
  // A code the guest cancelled stops working: nothing is written or rung, and the waiter is told why.
  if (taken === "cancelled") await settleRefused(env.DB, orderId, gift);
  if (taken !== "taken") return context.json(taken === "cancelled" ? { already: true, cancelled: true } : { already: true });
  const result = await sendPager(env.DB, lock.pageId, message,
    { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT }, fetch, table, pagerBackground(() => context.executionCtx));
  if (result.delivered) return context.json({ sent: true, ...view }, 201);
  await orders.release(orderId);
  await settleRefused(env.DB, orderId, gift);
  return context.json({ error: "staff_unavailable" }, 503);
});

// One-tap stamp from an order card: the order's own phone number (domain/loyalty-guest.ts), by the signed-in cashier.
// It also marks the order done.
router.post(counter + "/orders/:orderId/stamp", async (context) => {
  const denied = await requireCounter(context, "loyalty");
  if (denied) return denied;
  // A table order has no number: the cashier types the guest's WhatsApp number (`phone`) and the order's name goes on a
  // new card (domain/loyalty-guest.ts claimOrderByPhone).
  // meetsMinimum: the cashier confirmed the bill reached the owner's minimum, for an order with no server total
  const body = await input(context, z.object({ idempotencyKey: key, phone: phone.optional(), firstName: firstName.optional(), group: z.number().int().min(0).max(MAX_GROUP_MEMBERS).optional(),
    meetsMinimum: z.boolean().optional() }).strict());
  const orderId = context.req.param("orderId") ?? "";
  if (!/^[0-9a-f-]{36}$/.test(orderId)) return context.notFound();
  if (body.phone) {
    const card = await cardKey(context, body.phone);
    const lock = context.get("counterLock")!;
    await claimOrderByPhone(context.env.DB, orderBook(context.env, lock.pageId), { orderId, businessId: lock.businessId, key: card.key, last3: card.last3,
      firstName: body.firstName?.split(/\s+/)[0]?.slice(0, 40) ?? null }, new Date());
  }
  return context.json(await stampRequest(context, actorOf(context), orderId, body), 201);
});

// Undo of an order's stamp, and the group guests a Confirm left out, by the signed-in cashier (as in owner-loyalty.ts).
router.post(counter + "/orders/:orderId{[0-9a-f-]{36}}/undo-stamp", async (context) => {
  const denied = await requireCounter(context, "loyalty");
  if (denied) return denied;
  const body = await input(context, undoStampInput);
  const actor = actorOf(context);
  return context.json(await undoOrderStamp(context.env.DB, orderBook(context.env, actor.pageId), actor, context.req.param("orderId") ?? "", body.eventId, new Date()));
});
router.post(counter + "/orders/:orderId{[0-9a-f-]{36}}/stamp-group", async (context) => {
  const denied = await requireCounter(context, "loyalty");
  if (denied) return denied;
  const body = await input(context, stampGroupInput);
  const actor = actorOf(context), orderId = context.req.param("orderId") ?? "";
  return context.json({ groupStamped: await stampGroupLater(context.env.DB, orderBook(context.env, actor.pageId), loyaltyCardSecret(context.env), actor, orderId, orderStampKey(orderId), new Date(), body.group) }, 201);
});

// The guest's card token (signed, nothing stored), for a private link to their card.
router.post(counter + "/card-link", async (context) => {
  const denied = await requireCounter(context, "loyalty");
  if (denied) return denied;
  const body = await input(context, z.object({ phone }).strict());
  return context.json(await cardLink(context, body.phone), 201);
});

// Tells the owner app whether this phone is in cashier mode, and where.
router.get("/owner/counter", authenticateOwner, async (context) => {
  context.header("cache-control", "private, no-store");
  const lock = context.get("counterLock");
  if (!lock) return context.json({ locked: false });
  // Locked by another account signed in on this phone: only that account (or the owner, from another phone) can end it.
  if (lock.identityId !== context.get("ownerActor")?.identityId) return context.json({ locked: true, otherAccount: true });
  return context.json({ locked: true, businessId: lock.businessId, pageId: lock.pageId, label: lock.label });
});

router.get(counter + "/state", async (context) => {
  const denied = await requireCounter(context, "phone");
  if (denied) return denied;
  const lock = context.get("counterLock")!;
  const tier = context.get("counterPlanTier");
  const extras = tierHasFeature(tier, "staffExtras");
  const [program, cashiers, page, basic] = await Promise.all([getProgram(context.env.DB, lock.businessId), listCashiers(context.env.DB, lock.businessId, true),
    context.env.DB.prepare("SELECT title,slug FROM business_pages WHERE id=?").bind(lock.pageId).first<{ title: string; slug: string }>(),
    extras ? null : basicStaffIds(context.env.DB, lock.businessId)]);
  // below tier 3 the phone lists only the one cashier and the one manager who may sign in, with no waiter tables
  const shown = basic ? cashiers.filter((cashier) => basic.has(cashier.id)) : cashiers;
  return context.json({ program, label: lock.label, pageTitle: page?.title ?? "", pageUrl: page ? pageAddress(context.env, page.slug) : null, loyalty: tierHasFeature(tier, "loyalty"),
    cashiers: shown.map(({ id, name, role, tables }) => ({ id, name, role, tables: basic ? null : tables })),
    signedIn: lock.cashierId ? { id: lock.cashierId, name: lock.cashierName, tables: lock.cashierTables ?? null } : null, lockedUntil: lock.lockedUntil,
    vapidPublicKey: context.env.VAPID_PUBLIC_KEY ?? null });
});

// The staff phone's order notifications: saved for this page, for the signed-in waiter's tables (every table for a
// cashier). Called after each sign-in, so the next waiter on the same phone gets their own tables.
router.post(counter + "/pager-device", async (context) => {
  const denied = await requireCounter(context, "ring");
  if (denied) return denied;
  const body = await input(context, subscriptionInput);
  const lock = context.get("counterLock")!;
  const now = new Date().toISOString();
  const saved = await upsertPagerSubscription(context.env.DB, { pageId: lock.pageId, endpoint: body.endpoint, p256dh: body.keys.p256dh, auth: body.keys.auth, now });
  await linkStaffPhonePush(context.env.DB, lock, saved.id, now);
  pagerPublicKeyCacheBust(lock.pageId);
  return context.json({ id: saved.id, tables: lock.cashierTables ?? null });
});

// How long an incoming order may wait before the cashier screen marks it Late (the owner's setting, domain/late-order.ts).
router.get(counter + "/late-orders", async (context) => {
  const denied = await requireCounter(context, "phone");
  if (denied) return denied;
  context.header("cache-control", "private, no-store");
  const lock = context.get("counterLock")!;
  return context.json({ minutes: await getLateMinutes(context.env.DB, lock.businessId), ...await askedMarks(context, lock.pageId) });
});

router.post(counter + "/sign-in", async (context) => {
  const denied = await requireCounter(context, "phone");
  if (denied) return denied;
  const body = await input(context, z.object({ cashierId: z.string().min(1).max(64), pin }).strict());
  const lock = context.get("counterLock")!;
  // below tier 3 only the first cashier and the first manager sign in (a café that moved down keeps the rest saved)
  if (!tierHasFeature(context.get("counterPlanTier"), "staffExtras") && !(await basicStaffIds(context.env.DB, lock.businessId)).has(body.cashierId)) {
    return context.json({ error: "feature_not_entitled", feature: "staffExtras", requiredTier: featureMinimumTier("staffExtras") }, 403);
  }
  const cashier = await checkPin(context.env.DB, lock, body.cashierId, body.pin, new Date());
  await signInCashier(context.env.DB, lock.id, cashier.id, new Date().toISOString());
  return context.json({ signedIn: { id: cashier.id, name: cashier.name } });
});

router.post(counter + "/sign-out", async (context) => {
  const denied = await requireCounter(context, "phone");
  if (denied) return denied;
  await signInCashier(context.env.DB, context.get("counterLock")!.id, null, new Date().toISOString());
  return context.json({ signedIn: null });
});

router.post(counter + "/lookup", async (context) => {
  const denied = await requireCounter(context, "loyalty");
  if (denied) return denied;
  const body = await input(context, z.object({ phone }).strict());
  const card = await cardKey(context, body.phone);
  const result = await lookupCard(context.env.DB, context.req.param("businessId") ?? "", card.key, new Date());
  return context.json({ card: result.card, last3: card.last3 });
});

router.post(counter + "/stamp", async (context) => {
  const denied = await requireCounter(context, "loyalty");
  if (denied) return denied;
  // meetsMinimum: a stamp by number has no order total, so with an owner's minimum the cashier confirms the bill reached it
  const body = await input(context, z.object({ phone, firstName: firstName.optional(), idempotencyKey: key, meetsMinimum: z.boolean().optional() }).strict());
  const card = await cardKey(context, body.phone);
  const result = await stampCard(context.env.DB, actorOf(context), { key: card.key, last3: card.last3, idempotencyKey: body.idempotencyKey,
    ...(body.meetsMinimum === true ? { meetsMinimum: true } : {}), ...(body.firstName ? { firstName: body.firstName } : {}) }, new Date());
  return context.json({ card: result.card, eventId: result.eventId }, result.replayed ? 200 : 201);
});

router.post(counter + "/undo", async (context) => {
  const denied = await requireCounter(context, "loyalty");
  if (denied) return denied;
  const body = await input(context, z.object({ phone, eventId: z.string().uuid() }).strict());
  const card = await cardKey(context, body.phone);
  return context.json({ card: await undoStamp(context.env.DB, context.req.param("businessId") ?? "", card.key, body.eventId, new Date()) });
});

// By the number alone, so a manager's: a cashier, or a phone nobody signed in on, needs the customer (their code or PIN).
router.post(counter + "/redeem", async (context) => {
  const denied = await requireCounter(context, "phone") ?? (signedManager(context.get("counterLock")!) ? null : context.json({ error: "customer_needed" }, 403))
    ?? await requireCounter(context, "loyalty");
  if (denied) return denied;
  const body = await input(context, z.object({ phone, expectedRewardsRedeemed: z.number().int().min(0).max(1_000_000), idempotencyKey: key }).strict());
  const card = await cardKey(context, body.phone);
  return context.json({ card: await redeemReward(context.env.DB, actorOf(context), { key: card.key, expectedRewardsRedeemed: body.expectedRewardsRedeemed,
    idempotencyKey: body.idempotencyKey }, new Date(), (pageId) => orderBook(context.env, pageId)) });
});

// The free-item code from the guest's page (profile-ui/site/free-item-page.ts), scanned by the cashier: the same answer
// as /lookup. The card must exist; the code holds no phone number, so last3 comes from the card.
router.post(counter + "/lookup-token", async (context) => {
  const denied = await requireCounter(context, "loyalty");
  if (denied) return denied;
  const body = await input(context, z.object({ token: cardCode }).strict());
  const { key, used } = await tokenCard(context, body.token);
  const result = await lookupCard(context.env.DB, context.req.param("businessId") ?? "", key, new Date());
  if (!result.card) throw new DomainError("card_not_found", 404);
  // a one-time code whose free item was given (a screenshot, or the guest also told their number)
  if (used !== usedMark(result.card.rewardsRedeemed)) throw new DomainError("already_redeemed", 409);
  return context.json({ card: result.card, last3: result.card.last3 });
});

// Gives the free item for a scanned code, with /redeem's rules: a screenshot shown again after the item was given is
// refused (already_redeemed, or not_enough_stamps once no free item is left).
router.post(counter + "/redeem-token", async (context) => {
  const denied = await requireCounter(context, "loyalty");
  if (denied) return denied;
  const body = await input(context, z.object({ token: cardCode, expectedRewardsRedeemed: z.number().int().min(0).max(1_000_000), idempotencyKey: key }).strict());
  const { key: cardKeyHex, used } = await tokenCard(context, body.token);
  if (used !== usedMark(body.expectedRewardsRedeemed)) throw new DomainError("already_redeemed", 409);
  return context.json({ card: await redeemReward(context.env.DB, actorOf(context), { key: cardKeyHex, expectedRewardsRedeemed: body.expectedRewardsRedeemed,
    idempotencyKey: body.idempotencyKey }, new Date(), (pageId) => orderBook(context.env, pageId)) });
});

// The guest asked to change (or drop, with null) the first name on their card.
router.post(counter + "/name", async (context) => {
  const denied = await requireCounter(context, "loyalty");
  if (denied) return denied;
  const body = await input(context, z.object({ phone, firstName: firstName.nullable() }).strict());
  const card = await cardKey(context, body.phone);
  if (!await renameCard(context.env.DB, context.req.param("businessId") ?? "", card.key, body.firstName, new Date())) return context.json({ error: "card_not_found" }, 404);
  return context.json({ firstName: body.firstName });
});

// Leaves cashier mode: a manager's PIN, then the lock ends and the cookie goes.
router.post(counter + "/unlock", async (context) => {
  const denied = await requireCounter(context, "phone");
  if (denied) return denied;
  const body = await input(context, z.object({ cashierId: z.string().min(1).max(64), pin }).strict());
  const lock = context.get("counterLock")!;
  await checkPin(context.env.DB, lock, body.cashierId, body.pin, new Date(), true);
  await revokeLock(context.env.DB, lock.businessId, lock.id, new Date().toISOString());
  deleteCookie(context, COUNTER_COOKIE, { path: "/owner", secure: true });
  return context.json({ locked: false });
});

export default router;
