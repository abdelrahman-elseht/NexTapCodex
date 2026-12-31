// Owns public guest order submission (table, delivery and pickup orders), rate limiting, the order limits, the loyalty
// order claim, the guest's order status and cancel routes, and the guest's private stamp card route;
// excludes owner subscriptions and catalog validation.
import { Hono, type Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { formatPagerPayload, pagerBackground, sendPager, type PagerMessage } from "../domain/pager-push";
import { holdUnrung } from "../domain/order-held";
import { staffRing } from "../domain/staff-ring";
import { orderRecord } from "../domain/order-records";
import { verifiedOfferLines } from "../domain/order-deals";
import { isBookingType } from "../domain/business-type-wording";
import { closedOrder } from "../domain/order-closed";
import { cafeTimeWords, laterOrder, laterRefused, ORDER_REMOTE_DEFAULT, orderRemoteOf } from "../domain/order-later";
import { arMinutes } from "../domain/arabic-minutes";
import { cardStanding } from "../domain/loyalty-standing";
import { BY_GUEST } from "../domain/order-book-made";
import { cancelConfirmedOrder } from "../domain/order-staff-cancel";
import { orderPrepMinutes, priceOrder, type PricedOrder, pricingSource, PRICING_PATHS, stampTotalMinor } from "../domain/order-pricing";
import { priceOrderCode } from "../domain/order-code-pricing";
import { menuMoment, notOrderable, offTimeRefusal, soldOutWords } from "../domain/order-refused";
import { defaultReadyOrDefault, readyInMinutes } from "../domain/late-order";
import { operatingPageCondition } from "../domain/operating-pages";
import { canonicalTableNumber, tableNumberWithin } from "../domain/pager-tables";
import { addressKey, deviceKey, pageOfSlug, repeatKey } from "../domain/pager-order-guard";
import { orderBook, type OrderClaim } from "../domain/order-book";
import { FRIEND_CODE } from "../domain/order-book-friends";
import { cardPhone, loyaltyCardSecret, loyaltyPhoneSecret, normalizePhone, phoneKey } from "../domain/loyalty-keys";
import { guestCard, isCardToken, groupMembersJson, MAX_GROUP_MEMBERS, orderCardToken, type GroupMemberClaim } from "../domain/loyalty-guest";
import { holdForOrder, priceWithGift, type GiftedOrder, type GiftForPricing } from "../domain/loyalty-gift-order";
import { settleRefused } from "../domain/loyalty-gift-settle";
import { guestStamp, guestStatus, isWinCode, WIN_CODE } from "../domain/loyalty-win";
import { featureMinimumTier, tierHasFeature } from "../domain/entitlements";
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
/** The order body's size limit: just above the biggest order the page can send (40 lines, each with an 80 character name
 * and 8 choices of 60, a full delivery form and 30 group members, in the widest characters: about 101,500 bytes). */
export const ORDER_BODY_MAX_BYTES = 104 * 1024;
/** A line's name or choice. The page cuts these by characters (pager-request.js), so an emoji counts as one here too,
 * although it is two of a string's units. */
const lineText = (max: number) => z.string().trim().min(1).max(max * 2).refine((value) => [...value].length <= max);
// mode: a table order (dine_in, the default) or a delivery or pickup order, which staff see like a table order while the
// guest also sends the WhatsApp copy. A delivery or pickup order needs the guest's WhatsApp number (phone) and has no table.
const schema = z.object({
  idempotencyKey: z.string().uuid(),
  mode: z.enum(["dine_in", "delivery", "pickup"]).default("dine_in"),
  tableNumber: z.string().max(40).transform(canonicalTableNumber).pipe(z.string().min(1).max(12).regex(/^[A-Za-z0-9-]+$/)).optional(),
  // The guest's name: one line, passed on in the push and kept on the order's record (domain/order-records.ts).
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
  // The ids of the checkout offers the guest's cart applied. On an unpriced order (an old guest page) the route keeps only
  // the page's published offers that are live today in the page's time zone and sends staff its own lines for them
  // (domain/order-deals.ts verifiedOfferLines); a priced order's offers are the server's own, whatever the cart claimed.
  offers: z.array(z.string().regex(/^[a-z0-9-]{1,24}$/)).max(10).optional(),
  // Each line's item id (the product, or __bundle_offer_N for a bundle) lets the server price the order from the published
  // page (domain/order-pricing.ts); the name stays for staff when the item has left the menu, and for older servers.
  items: z.array(z.object({ id: z.string().min(1).max(64).optional(), name: lineText(80), quantity: z.number().int().min(1).max(99),
    options: z.array(lineText(60)).max(8).optional() }).strict()).min(1).max(40),
  // A group order (table orders only): the other guests at the table who sent their items to this phone by QR
  // (group-cart.js) with a WhatsApp number. Never shown to staff; used only for stamps when the owner chose "members".
  members: z.array(z.object({ phone: z.string().max(40), name: z.string().trim().max(40).refine((value) => value === "" || oneLine.test(value)).optional() }).strict())
    .max(MAX_GROUP_MEMBERS).optional(),
  // The total the guest's cart showed, in minor units (site/cart.js). A priced order whose server total differs, or that has
  // a line the page no longer offers, is refused (429 with words for a sold-out line, else 409 prices_changed and the
  // server's lines); without it (a guest page from before) the order goes on as before.
  expectTotalMinor: z.number().int().min(0).max(1e9).optional(),
  // A delivery or pickup for a later time: the café's clock, "YYYY-MM-DDTHH:MM" (domain/order-later.ts). Without it, as soon as possible.
  at: z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/).optional(),
  // The loyalty gift the guest uses on this order: the one-time code on their own phone (domain/loyalty-gift-order.ts). Its total above has
  // the gift in it, so a gift that is gone is answered as changed prices, with the reason.
  gift: z.string().regex(WIN_CODE).optional(),
}).strict().superRefine((order, ctx) => {
  if (order.at && order.mode === "dine_in") ctx.addIssue({ code: "custom", path: ["at"], message: "not_for_tables" });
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
  if (!c.env.PAGER_PHONE_LIMITER || !c.env.PAGER_ORDER_IP_LIMITER || !c.env.PAGER_ORDER_PAGE_LIMITER || !c.env.PAGER_DEDUPE_LIMITER) return c.json({ error: "staff_unavailable" }, 503);
  // Reject declared oversize bodies before reading them; the byte check below still covers chunked bodies.
  if (Number(c.req.header("Content-Length") ?? 0) > ORDER_BODY_MAX_BYTES) return c.json({ error: "invalid_request" }, 400);
  let body: unknown;
  try {
    const raw = await c.req.text();
    if (new TextEncoder().encode(raw).length > ORDER_BODY_MAX_BYTES) return c.json({ error: "invalid_request" }, 400);
    body = JSON.parse(raw);
  } catch { return c.json({ error: "invalid_request" }, 400); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return c.json({ error: "invalid_request" }, 400);
  const order = parsed.data;
  const remote = order.mode !== "dine_in";
  // Arabic digits and +20 / 0020 become one local form (loyalty-keys.ts). A table order's number is optional.
  const phone = order.phone ? normalizePhone(order.phone) : null;
  if (order.phone && !phone) return c.json({ error: "invalid_phone" }, 422);
  // One limiter after another, each only after the one before let the order through, so a phone flooding the page is
  // stopped by its own limit and never uses up the shared ones, which would lock every real guest out. Guests on one café
  // Wi-Fi share one IP, so orders count per phone (its order cookie, 6 a minute), then per IP (a ceiling of 45 a minute for
  // a full café on one network), then per page (60 a minute); owner, 2026-12-17. A phone's first order has no cookie yet
  // and meets only the IP and page limits. The Wi-Fi form and loyalty card keep PAGER_IP_LIMITER and PAGER_PAGE_LIMITER.
  // The dedupe limit comes first: an order id seen this minute is a retry (a phone whose answer was lost on weak Wi-Fi sends
  // the same id again, cart.js), answered by orderRetry below without using this phone's, address's or page's orders.
  const orderPhone = getCookie(c, deviceCookie) ?? "";
  const hasPhone = /^[0-9a-f-]{36}$/.test(orderPhone);
  if (!(await c.env.PAGER_DEDUPE_LIMITER.limit({ key: order.idempotencyKey })).success) return orderRetry(c, { slug, ip, orderId: order.idempotencyKey.toLowerCase(), phone: hasPhone ? orderPhone : null });
  const limited = (hasPhone && !(await c.env.PAGER_PHONE_LIMITER.limit({ key: `${orderPhone}:${slug}` })).success)
    || !(await c.env.PAGER_ORDER_IP_LIMITER.limit({ key: `${ip}:${slug}` })).success
    || !(await c.env.PAGER_ORDER_PAGE_LIMITER.limit({ key: slug })).success;
  if (limited) return c.json({ error: "rate_limited", retryAfterSeconds: 60 }, 429, { "Retry-After": "60" });
  // The local and hosted demo's own page (APP_ENV local, LOCAL_DEMO_PAGE_SLUG) takes orders from /local/preview/site before
  // it is ever published, as that preview is its customer page; every other page must be published.
  const demoPage = c.env.APP_ENV === "local" && Boolean(c.env.LOCAL_DEMO_PAGE_SLUG) && c.env.LOCAL_DEMO_PAGE_SLUG === slug;
  const wantsPrice = order.items.every((item) => item.id);
  // The business's order limits (business_counter_settings) come with the page, so the order path adds no D1 round trip.
  // So does what prices the order when every line has its item id: the published page's catalog, live offers, charges and
  // checkout offers in one json_extract (domain/order-pricing.ts PRICING_PATHS), one more row read and no extra round trip.
  // An unpriced order with offers reads the page's checkout offers instead: the published ones, or the draft's on the demo
  // page that takes orders before it is published (the demo page reads both, as it may have no published page yet).
  // A menu with times is read for an order without item ids too, to refuse an item outside its time by its name.
  // The published ordering plan and the running stops come in the same read (domain/order-closed.ts).
  const page = await c.env.DB.prepare(`SELECT p.id AS pageId,p.business_id AS businessId,b.plan_tier AS planTier,ps.table_count AS tableCount,cs.ring_remote AS ringRemote,lp.enabled AS loyaltyOn,lp.group_stamps AS groupStamps,lp.stamps_needed AS stampsNeeded,
      bcs.table_waiting_max AS tableWaitingMax,bcs.phone_gap_minutes AS phoneGapMinutes,bcs.ready_buffer_minutes AS readyBuffer,bcs.default_ready_minutes AS defaultReady,p.timezone AS timezone,p.language AS language,
      CASE WHEN ?4=1 OR json_type(pp.snapshot_json,'$.catalog.menuTimes')='array' THEN json_extract(pp.snapshot_json,${PRICING_PATHS.map((path) => `'${path}'`).join(",")}) END AS pricing,
      json_extract(pp.snapshot_json,'$.profile.orderPlan') AS orderPlan,json_extract(pp.snapshot_json,'$.profile.orderRemote') AS orderRemote,json_extract(pp.snapshot_json,'$.profile.language') AS shownLanguage,os.stops_json AS stops,
      json_extract(pp.snapshot_json,'$.profile.presentation.preset.id') AS presetId,
      CASE WHEN ?3=1 AND (?4=0 OR ?2=1) THEN CASE WHEN ?2=1
        THEN (SELECT json_extract(d.content_json,'$.orderDeals') FROM page_sections d WHERE d.page_id=p.id AND d.section_kind='profile-view')
        ELSE json_extract(pp.snapshot_json,'$.profile.orderDeals') END END AS deals
    FROM slug_registry s
    JOIN business_pages p ON p.id=s.page_id JOIN businesses b ON b.id=p.business_id
    LEFT JOIN page_pager_settings ps ON ps.page_id=p.id LEFT JOIN page_counter_settings cs ON cs.page_id=p.id
    LEFT JOIN loyalty_programs lp ON lp.business_id=p.business_id LEFT JOIN business_counter_settings bcs ON bcs.business_id=p.business_id
    LEFT JOIN page_publications pp ON pp.id=p.published_publication_id LEFT JOIN page_order_stops os ON os.page_id=p.id
    WHERE s.slug=?1 AND ${operatingPageCondition("p")} AND (p.published_publication_id IS NOT NULL OR ?2=1) AND p.deleted_at IS NULL
      AND p.availability_state='available' AND b.status='active'`).bind(slug, demoPage ? 1 : 0, order.offers?.length ? 1 : 0, wantsPrice ? 1 : 0).first<{ pageId: string; businessId: string; planTier: string | null; tableCount: number | null; ringRemote: number | null; loyaltyOn: number | null; groupStamps: string | null; stampsNeeded: number | null;
      tableWaitingMax: number | null; phoneGapMinutes: number | null; readyBuffer: number | null; defaultReady: number | null; timezone: string | null; language: string | null; pricing: string | null; deals: string | null; orderPlan: string | null; orderRemote: string | null; shownLanguage: string | null; stops: string | null; presetId: string | null }>();
  if (!page) return c.json({ error: "not_found" }, 404);
  // Group orders and live orders to the cashier are tier 2; a group one is refused by its own name. The demo takes any tier.
  const refused = demoPage ? undefined : ([...(order.members?.length ? ["groupOrders"] as const : []), "cashierRing"] as const)
    .find((feature) => !tierHasFeature(page.planTier, feature));
  if (refused) return c.json({ error: "feature_not_entitled", feature: refused, requiredTier: featureMinimumTier(refused) }, 403);
  // Loyalty (stamps on orders, group stamps) is tier 3: below it the page's program is treated as off.
  if (!demoPage && !tierHasFeature(page.planTier, "loyalty")) page.loyaltyOn = 0;
  // The owner's order limits are a tier 3 staff extra: below it the default limits apply (domain/order-limits.ts).
  if (!demoPage && !tierHasFeature(page.planTier, "staffExtras")) { page.tableWaitingMax = null; page.phoneGapMinutes = null; }
  const now = new Date(), timeZone = page.timezone ?? "Africa/Cairo", language = page.language === "ar" ? "ar" : "en";
  // A new order of a type that is closed or stopped now is refused (domain/order-closed.ts). A new guest page adds ?t=1&l=<its
  // language>&at=<pickup time>. An order the book already has (a retry, or one a waiter scanned in) is answered "already received" instead:
  // the book is asked only when refusing. Without `l`, the message is in the language the published page shows its guests.
  // The order's id is the guest phone's idempotency key, so the same order sent twice (or scanned by a waiter after it
  // arrived) is one order: the second copy writes nothing and rings no one.
  const orderId = order.idempotencyKey.toLowerCase();
  const asked = c.req.query("l") ?? page.shownLanguage;
  const said = asked === "ar" || asked === "en" ? asked : language, bookingType = isBookingType(page.presetId);
  const menu = pricingSource(page.pricing), source = wantsPrice ? menu : null;
  if (menu && !demoPage && !tierHasFeature(page.planTier, "menuTimes")) delete menu.menuTimes;
  // An order for a later time is judged by that time (domain/order-later.ts); one for now, or for a time already here, by the clock.
  const prep = source ? orderPrepMinutes(source, order.items) : null;
  const canBook = orderRemoteOf(page.orderRemote);
  const book = (wall: string, bookable = canBook) => laterOrder({ wall, mode: order.mode as "delivery" | "pickup", remote: bookable, planJson: page.orderPlan, stopsJson: page.stops, timeZone,
    prepMinutes: prep ?? defaultReadyOrDefault(page.defaultReady), now: now.getTime() });
  const wanted = order.at && remote ? book(order.at) : null;
  const later = wanted && "times" in wanted ? wanted.times : null;
  const closed = wanted && "refused" in wanted ? laterRefused(wanted.refused, order.mode as "delivery" | "pickup", said, bookingType) : later ? null : closedOrder({ planJson: page.orderPlan, stopsJson: page.stops, mode: order.mode, now: now.getTime(), newPage: c.req.query("t") === "1",
    pickupAt: c.req.query("at"), soon: c.req.query("c") === "1", language: said, booking: bookingType });
  const received = async () => await orderBook(c.env, page.pageId).state(orderId) ? c.json({ accepted: true, orderId, already: true }, 202) : null;
  if (closed) return await received() ?? c.json(closed, 429);
  // Staff get the server's price: each line from the published page, the offers it allows now on the café's clock, and
  // the totals. Without item ids or a published page the order goes as before, with the names and offers the guest sent.
  // A pickup that also goes by WhatsApp names its time in the address only (phone.js). On a menu with times it counts when the page could book
  // it (a booking page always offers its days), and staff then read that time in the server's own words, never the request's: a
  // changed phone cannot pass a breakfast at 8 PM as tomorrow's and have it read as an order for now.
  const named = menu?.menuTimes && order.mode === "pickup" && !order.at ? c.req.query("at") : undefined;
  const pickup = named ? book(named, bookingType && !canBook.days ? { ...canBook, days: ORDER_REMOTE_DEFAULT.days } : canBook) : null, picked = pickup && "times" in pickup ? pickup.times?.due : undefined;
  if (picked) order.details = cafeTimeWords(picked, timeZone, language);
  const served = menuMoment(later?.due ?? picked, now.getTime());
  const place = { db: c.env.DB, books: (pageId: string) => orderBook(c.env, pageId), secret: () => loyaltyCardSecret(c.env), businessId: page.businessId, enabled: page.loyaltyOn === 1 };
  const price = (gift: GiftForPricing | null) => source ? priceOrder(source, order.items, { mode: order.mode, now, timeZone, language, gift, served }) : null;
  const { priced, gift, missed }: GiftedOrder<ReturnType<typeof price>> = source ? await priceWithGift(place, order.gift, orderId, source, language, price, now)
    : { priced: null, ...(order.gift ? { missed: "cart" } : {}) };
  // The same order again after its gift was used or its hold ended is not a new one: the book has it, so it is answered as received.
  const already = async () => missed ? received() : null;
  let published: unknown;
  try { published = page.deals ? JSON.parse(page.deals) : undefined; } catch { published = undefined; }
  const offers = priced ? priced.offers.map((offer) => offer.label)
    : order.offers?.length ? verifiedOfferLines(published, order.offers, { mode: order.mode, now, timeZone, language }) : [];
  // With a table count set, only tables 1 to that count can order; the guest page shows the range from tableCount.
  // A delivery or pickup order has no table: it rings every phone.
  const table = remote ? null : tableNumberWithin(order.tableNumber!, page.tableCount ?? null);
  if (!remote && page.tableCount != null && table === null) return c.json({ error: "table_out_of_range", tableCount: page.tableCount }, 422);
  // An item outside its menu time is refused whatever page or phone sent it, with its name, its time and when it is next on.
  const checked = priced?.lines ?? (menu?.menuTimes ? priceOrderCode(menu, order.items, { mode: order.mode, now, timeZone, language, served }).lines : []);
  const off = offTimeRefusal(checked, order.items, { language: said, now: now.getTime(), timeZone, moment: served });
  if (off) return await received() ?? c.json(off, 429);
  // The server's totals, for staff (the push) and for the guest (the 202 and 409 replies).
  const totals = priced ? totalsOf(priced) : null;
  // The guest's cart prices from the menu loaded with its page; the owner may have repriced an item or marked one sold out
  // since (Job 8 items 1 and 2). When the guest's total is not the server's, or a line can no longer be ordered, nothing is
  // written and no phone rings: the guest's page shows the server's lines and totals and asks for Confirm again (with a new
  // idempotency key, as this one wrote nothing).
  // A line that sold out is answered with words that name it instead, and the cart is kept for the guest to remove it: the
  // page shows them as they are and reads nothing more.
  if (priced && totals && order.expectTotalMinor !== undefined && (priced.totalMinor !== order.expectTotalMinor || priced.lines.some((line) => line.problem))) {
    // With every line refused, the page would drop them all and hide its own message with the empty cart. Answer with words
    // it shows and keep the cart; nothing else is read for them.
    const [first] = priced.lines;
    const soldOut = soldOutWords(priced.lines, order.items, said);
    if (soldOut) return c.json({ error: "not_orderable", message: soldOut }, 429);
    if (first && priced.lines.every((line) => line.problem)) return c.json({ error: "not_orderable", message: notOrderable(first, said) }, 429);
    return await already() ?? c.json({ error: "prices_changed", lines: priced.lines, totals, ...(missed ? { gift: missed } : {}) }, 409);
  }
  const push = c.env.VAPID_PUBLIC_KEY && c.env.VAPID_PRIVATE_KEY && c.env.VAPID_SUBJECT
    ? { publicKey: c.env.VAPID_PUBLIC_KEY, privateKey: c.env.VAPID_PRIVATE_KEY, subject: c.env.VAPID_SUBJECT } : null;
  // With no way to ring, the order can still wait in the page's order book; without that object nothing is written.
  if (!push) {
    console.error("pager_not_configured");
    if (!c.env.ORDER_BOOK) return c.json({ error: "staff_unavailable" }, 503);
  }
  const orders = orderBook(c.env, page.pageId);
  // The gift is this order's before the order is written, so two phones that send at once give one use (domain/loyalty-gift-hold.ts).
  if (gift && !await holdForOrder(place, gift, { id: orderId, pageId: page.pageId, where: remote ? order.mode : order.tableNumber!, name: order.customerName, at: later?.due ?? Number(c.req.query("at") ?? 0) }, now.getTime())) {
    if (await orders.state(orderId)) return c.json({ accepted: true, orderId, already: true }, 202);
    const plain = price(null)!;
    return c.json({ error: "prices_changed", lines: plain.lines, totals: totalsOf(plain), gift: "held" }, 409);
  }
  // One order per phone every few minutes and a cap on waiting orders per table, both the owner's per-business settings
  // (default 2 minutes and 3 orders; domain/order-limits.ts, domain/pager-order-guard.ts). The phone is known by a random
  // id in an HttpOnly cookie only the guest's own routes read (this, status, ready, a gift's PIN); a phone without one gets one.
  let phoneId = getCookie(c, deviceCookie) ?? "";
  const newDevice = !/^[0-9a-f-]{36}$/.test(phoneId);
  if (newDevice) phoneId = crypto.randomUUID();
  const keepPhone = () => setCookie(c, deviceCookie, phoneId, { path: "/api", httpOnly: true, secure: true, sameSite: "Strict", maxAge: 30 * 86_400 });
  if (newDevice) keepPhone();   // an old phone's is set again once its order is accepted (its path was /api/pager, which `use` never saw)
  const guardTable = remote ? await remoteKey(order.mode as "delivery" | "pickup", page.pageId, phone!) : order.tableNumber!;
  // A group order's guests who added a number, when the owner chose "members": their claims ride on the order's own row.
  const members = order.members?.length && page.loyaltyOn === 1 && page.groupStamps === "members"
    ? await groupClaims(c.env, { businessId: page.businessId, owner: phone, members: order.members, items: order.items, codes: c.req.header("x-nextap-friends")?.split(",") }) : [];
  // With a number and loyalty on, the order's claim (for the one-tap stamp) rides on the order's own row and the guest's
  // phone gets its private card token (domain/loyalty-guest.ts). Without the loyalty secret the order still goes, without stamps.
  // An order its gift makes free earns no stamp: a gift would otherwise earn part of the next one.
  const earns = page.loyaltyOn === 1 && !(gift && stampTotalMinor(priced!) <= 0);
  const claim = phone && earns ? await orderClaim(c.env, { businessId: page.businessId, phone, name: order.customerName ?? "" }) : null;
  // For staff: how that customer's card stands before this order, free items taken included (owner, 2026-12-26). One row
  // read; when it fails the order goes without it.
  const card = claim && page.stampsNeeded ? await cardStanding(c.env.DB, page.businessId, claim.key, page.stampsNeeded).catch(() => null) : null;
  // The guest's countdown after a confirm, from the menu already read for the prices. With no item time, or an unpriced order
  // (no menu read, so no time known), the café's default time.
  // A booked order has its due time, so its countdown is the food's own time, with nothing added.
  const readyIn = readyInMinutes(prep, later ? 0 : page.readyBuffer, page.defaultReady);
  const group = members.length;
  // What the order says, the same for the staff's push and for the record on its row (domain/order-records.ts).
  const content = { ...(remote ? { mode: order.mode as "delivery" | "pickup" } : { tableNumber: order.tableNumber! }),
    ...(order.customerName ? { customerName: order.customerName } : {}), ...(phone ? { phone } : {}), ...(order.details ? { details: order.details } : {}),
    ...(order.mode === "delivery" && order.building ? { building: order.building } : {}),
    ...(order.mode === "delivery" && order.instructions ? { instructions: order.instructions } : {}),
    ...(claim ? { stamp: true } : {}), ...(card ? { card } : {}), ...(group ? { groupStamps: group } : {}),
    // A table order with no number, with loyalty on: staff can type the guest's number on its card to stamp it.
    ...(!remote && !claim && earns ? { stampByPhone: true } : {}), ...(order.note ? { note: order.note } : {}), ...(offers.length ? { offers } : {}),
    ...(gift || missed ? { gift: gift ? "used" as const : "missed" as const } : {}),
    ...(priced && totals ? { offerMinors: priced.offers.map((offer) => offer.minor), prices: totals } : {}),
    items: priced ? priced.lines.map((line) => ({ name: line.name, quantity: line.quantity, ...(line.options ? { options: line.options } : {}),
      ...(line.lineMinor !== undefined ? { minor: line.lineMinor } : {}), ...(line.problem ? { problem: line.problem } : {}), ...(line.offer ? { offer: true } : {}) }))
      : order.items.map((i) => ({ name: i.name, quantity: i.quantity, ...(i.options ? { options: i.options } : {}),
        // a page from before lines carried item ids: nothing could be priced or checked, and staff are told on each line
        ...(wantsPrice ? {} : { problem: "unchecked" as const }) })) };
  // "Ring for table orders only" is for orders WhatsApp confirms; `c=1` says the cashier app confirms this one, so it rings.
  const message: PagerMessage = { businessId: page.businessId, pageId: page.pageId, orderId, ...(readyIn ? { readyInMinutes: readyIn } : {}), ...(remote && page.ringRemote === 0 && c.req.query("c") !== "1" ? { counterQuiet: true } : {}), ...(later ? { later } : {}), ...content };
  // open staff screens ring as the order is written, without waiting for the push; a booked order rings at its time instead
  const ring = later ? undefined : await staffRing(c.env, page.pageId, message, table);
  const guard = await orders.guard({ ring, readyInMinutes: readyIn, groupMembers: groupMembersJson(members), table: guardTable, device: await deviceKey(page.pageId, phoneId, ip), address: await addressKey(page.pageId, ip), newDevice,
    repeatKey: await repeatKey(page.pageId, guardTable, order.items), orderId, limits: { tableWaitingMax: page.tableWaitingMax, phoneGapMinutes: page.phoneGapMinutes },
    claim, timeZone: page.timezone, stampTotalMinor: priced ? stampTotalMinor(priced) : null, record: orderRecord({ ...content, readyInMinutes: readyIn }, priced?.detail), later, gift: gift ?? null });
  if (!guard.ok) {
    if (gift && (guard.reason !== "known" || await orders.state(orderId) === "cancelled")) await settleRefused(c.env.DB, orderId, gift);
    if (guard.reason === "known") return c.json({ accepted: true, orderId, already: true, ...(guard.unrung ? { unrung: true } : {}) }, 202);
    // The guest page shows `message` through its copy table (Arabic in site-copy.ts), with n in minutes and nAr the same in Arabic words.
    // Pickup and delivery orders are counted by phone number, so their guest has no table to speak of.
    const waiting = remote ? "You already have orders waiting. Please contact us before you send another." : "This table already has orders waiting. Please ask a staff member.";
    const message = guard.reason === "table" ? waiting : "You just sent an order. You can send another in {n} min.";
    const n = Math.ceil(guard.retryAfterSeconds / 60);
    return c.json({ error: "order_limit", reason: guard.reason, retryAfterSeconds: guard.retryAfterSeconds, n, nAr: arMinutes(n), message },
      429, { "Retry-After": String(guard.retryAfterSeconds) });
  }
  const cardToken = claim ? await orderCardToken(loyaltyCardSecret(c.env), page.businessId, claim.key) : null;
  Object.assign(message, { orderId: guard.orderId, ...(guard.flagged ? { flagged: true } : {}), ...(guard.repeat ? { repeat: true } : {}) });
  const result = push ? await sendPager(c.env.DB, page.pageId, message, push, fetch, table, pagerBackground(() => c.executionCtx)) : { delivered: 0 };
  // orderId lets the guest's page ask whether staff confirmed it (POST /api/pager/:slug/status) and cancel it. A priced
  // order also returns the server's lines and totals, which the guest's receipt shows.
  const accepted = { accepted: true, orderId: guard.orderId, ...(later ? { due: later.due } : {}), ...(cardToken ? { cardToken } : {}), ...(priced && totals ? { lines: priced.lines, totals } : {}) };
  const answer = (body: object) => { if (!newDevice) keepPhone(); return c.json(body, 202); };
  if (result.delivered) return answer(accepted);
  // No phone was rung: the order stays waiting and its content is held for the staff's screens (domain/order-held.ts).
  const held = await holdUnrung(c.env, page.pageId, guard.orderId, new TextDecoder().decode(formatPagerPayload(message)))
    .catch(() => { console.error("order_hold_failed"); return false; });
  if (held) return answer({ ...accepted, unrung: true });
  await orders.release(guard.orderId);
  await settleRefused(c.env.DB, orderId, gift);
  return c.json({ error: "staff_unavailable" }, 503);
});

/**
 * The same order id again within the dedupe limit's minute. When the page's order book took that order from this phone (its
 * cookie) or, for a phone with no cookie (the first answer and its cookie were lost), from this address, the phone gets the
 * order's answer again: 202 with its id, as the order book answers a later copy ("known"). Nothing is written and no one
 * rings. Anyone else's copy of the id, an order still on its way, or one that never went through answers 429 as before.
 * Retries count only on their own key ("replay:", 6 a minute per order id), so a flood of one id stays a few reads.
 */
/** The server's totals as the push, the record and the guest's page read them. */
const totalsOf = ({ subtotalMinor, serviceMinor, taxMinor, deliveryFeeMinor, totalMinor, currency }: PricedOrder) => ({ subtotalMinor, serviceMinor, taxMinor, deliveryFeeMinor, totalMinor, currency });

async function orderRetry(c: Context<App>, input: { slug: string; ip: string; orderId: string; phone: string | null }): Promise<Response> {
  const refused = () => c.json({ error: "rate_limited", retryAfterSeconds: 60 }, 429, { "Retry-After": "60" });
  if (!(await c.env.PAGER_PHONE_LIMITER!.limit({ key: `replay:${input.orderId}` })).success) return refused();
  const pageId = await pageOfSlug(c.env.DB, input.slug);
  if (!pageId) return refused();
  const by = input.phone ? { device: await deviceKey(pageId, input.phone, input.ip) } : { address: await addressKey(pageId, input.ip) };
  const sent = await orderBook(c.env, pageId).sentBy(input.orderId, by);
  if (!sent) return refused();
  return c.json({ accepted: true, orderId: input.orderId, already: true, ...(sent === "unrung" ? { unrung: true } : {}) }, 202);
}

const orderRef = z.object({ orderId: z.string().regex(/^[0-9a-f-]{36}$/) }).strict();
/**
 * A small JSON body with the order id (POST keeps it out of addresses and logs), under the IP limiter with its own key per
 * page: guests on one mobile network share an address, so a count across every café would hold their checks back.
 */
export async function guestOrderRequest(c: Context<App>): Promise<{ slug: string; orderId: string } | "invalid" | "limited"> {
  if (Number(c.req.header("Content-Length") ?? 0) > 256) return "invalid";
  const parsed = orderRef.safeParse(await c.req.json().catch(() => null));
  const slug = c.req.param("slug") ?? "";
  if (!parsed.success || !slug || slug.length > 120) return "invalid";
  return await guestCheckLimited(c, slug) ? "limited" : { slug, orderId: parsed.data.orderId };
}

/** The guest phone's id from its order cookie, or null when it has none. */
export function guestPhone(c: Context<App>): string | null {
  const phone = getCookie(c, deviceCookie) ?? "";
  return /^[0-9a-f-]{36}$/.test(phone) ? phone : null;
}

/** Status, cancel and the ready routes (pager-ready.ts) follow the order rule (owner, 2026-12-17): per phone (its order cookie, 6 a
 * minute), then a ceiling per IP (45 a minute), so guests on one café Wi-Fi no longer share 15. Their own keys ("check:"), so
 * checks never use up a phone's orders. Without the order limiters (an older config) the IP limit of 15 stays. */
export async function guestCheckLimited(c: Context<App>, slug: string): Promise<boolean> {
  const ip = c.req.header("CF-Connecting-IP") ?? "unknown", phone = guestPhone(c);
  if (c.env.PAGER_PHONE_LIMITER && c.env.PAGER_ORDER_IP_LIMITER) {
    return (phone !== null && !(await c.env.PAGER_PHONE_LIMITER.limit({ key: `check:${phone}:${slug}` })).success)
      || !(await c.env.PAGER_ORDER_IP_LIMITER.limit({ key: `check:${ip}:${slug}` })).success;
  }
  return Boolean(c.env.PAGER_IP_LIMITER && !(await c.env.PAGER_IP_LIMITER.limit({ key: `order:${ip}:${slug}` })).success);
}

// The guest's page asks a few times (and when the guest comes back to it) whether staff confirmed the order. One D1 read
// (the slug's page) and one call to the page's order book.
router.post("/api/pager/:slug/status", async (c) => {
  c.header("cache-control", "private, no-store");
  const request = await guestOrderRequest(c);
  if (request === "invalid") return c.json({ error: "invalid_request" }, 400);
  if (request === "limited") return c.json({ error: "rate_limited", retryAfterSeconds: 60 }, 429, { "Retry-After": "60" });
  const pageId = await pageOfSlug(c.env.DB, request.slug);
  const phone = guestPhone(c);
  const view = pageId ? await orderBook(c.env, pageId).guestView(request.orderId, phone ? await deviceKey(pageId, phone, "") : null) : null;
  // How long ago it was confirmed, its countdown and whether it is ready are in the same row (site/order-ready.js shows them).
  // A stamped order's answer carries the guest's count, so the page needs no card request for it; `won` when this order
  // completed the card, with the free item's one-time code on the phone that sent the order (domain/loyalty-win.ts).
  return view ? c.json(guestStatus(view)) : c.json({ error: "not_found" }, 404);
});

// The guest cancels a waiting order in its first 10 minutes (the Cancel button on its card): it closes as cancelled by the guest,
// its unstamped stamp claims go, and staff
// phones get a notice so nobody makes it. The notice rings the table's section (every phone for delivery and pickup) after the answer.
router.post("/api/pager/:slug/cancel", async (c) => {
  c.header("cache-control", "private, no-store");
  const request = await guestOrderRequest(c);
  if (request === "invalid") return c.json({ error: "invalid_request" }, 400);
  if (request === "limited") return c.json({ error: "rate_limited", retryAfterSeconds: 60 }, 429, { "Retry-After": "60" });
  const pageId = await pageOfSlug(c.env.DB, request.slug);
  if (!pageId) return c.json({ error: "not_found" }, 404);
  const orders = orderBook(c.env, pageId), result = await orders.cancel(request.orderId);
  if ("cancelled" in result) await settleRefused(c.env.DB, request.orderId, result.gift);
  let returned = {};
  const closed = { pageId, table: "cancelled" in result ? result.cancelled.table : "" };
  if (!("cancelled" in result)) {
    // A booked order staff confirmed and nobody started on: its guest may still cancel it. It goes as a confirmed order does when staff
    // cancel it, with its stamps taken back, under the name "guest".
    const view = result.state === "confirmed" ? await orders.guestView(request.orderId, null) : null;
    if (!view?.booked) return result.state ? c.json({ state: result.state }, 409) : c.json({ error: "not_found" }, 404);
    const owner = await c.env.DB.prepare("SELECT business_id AS businessId FROM business_pages WHERE id=?").bind(pageId).first<{ businessId: string }>();
    const cancelled = await cancelConfirmedOrder(c.env.DB, orders, owner!.businessId, request.orderId, BY_GUEST, new Date(), () => loyaltyCardSecret(c.env));
    closed.table = cancelled.table;
    // its loyalty gift is back: this phone gets the count and a code that works again
    const phone = cancelled.giftReturned ? getCookie(c, deviceCookie) : undefined;
    const after = phone ? await orders.guestView(request.orderId, await deviceKey(pageId, phone, "")) : null;
    if (after?.note) returned = guestStamp(after.note);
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
  return c.json({ state: "cancelled", ...returned });
});

/** The order's claim for the one-tap stamp: the keyed phone hash, its last 3 digits and the first name. Null when the
 * loyalty secret is missing. */
export async function orderClaim(env: Env, input: { businessId: string; phone: string; name: string }): Promise<OrderClaim | null> {
  if (!cardPhone(input.phone)) return null;
  let secret: string;
  try { secret = loyaltyPhoneSecret(env); } catch { return null; }
  const firstName = input.name.trim().split(/\s+/)[0]?.slice(0, 40) || null;
  return { key: await phoneKey(secret, input.businessId, input.phone), last3: input.phone.slice(-3), firstName };
}

/**
 * The group guests' stamp claims (domain/loyalty-guest.ts groupMembersJson): numbers that read as a phone, each once and
 * not the order owner's, and at most one stamp per item ordered, so 3 drinks never stamp 5 cards (the owner's own stamp
 * takes one of them when the order carries a number). Empty when the loyalty secrets are missing.
 */
async function groupClaims(env: Env, input: { businessId: string; owner: string | null;
  members: Array<{ phone: string; name?: string | undefined }>; items: Array<{ quantity: number }>; codes?: string[] | undefined }): Promise<GroupMemberClaim[]> {
  let secret: string;
  try { secret = loyaltyPhoneSecret(env); } catch { return []; }
  const room = input.items.reduce((sum, item) => sum + item.quantity, 0) - (input.owner ? 1 : 0);
  const seen = new Set(input.owner ? [input.owner] : []);
  const members: GroupMemberClaim[] = [];
  // The ids of the codes the guests showed, one for each member in the same order. They come in a header, as the body refuses
  // what it does not know, so a page newer than this server still orders.
  const codes = input.codes?.length === input.members.length ? input.codes.map((code) => code.trim()) : [];
  for (const [index, member] of input.members.entries()) {
    const phone = cardPhone(member.phone);
    if (!phone || seen.has(phone) || members.length >= Math.min(room, MAX_GROUP_MEMBERS)) continue;
    seen.add(phone);
    const firstName = (member.name ?? "").split(/\s+/)[0]?.slice(0, 40) || null;
    const code = codes[index];
    members.push({ key: await phoneKey(secret, input.businessId, phone), last3: phone.slice(-3), firstName, ...(code && FRIEND_CODE.test(code) ? { code } : {}) });
  }
  return members;
}

// The guest's private stamp card on this page (domain/loyalty-guest.ts): one D1 read, no write. POST keeps the token, and
// the one-time code whose worth it asks, out of addresses and logs. `gift: 1`: the cart also asks what the ready gift does here.
router.post("/api/loyalty/card/:slug", async (c) => {
  c.header("cache-control", "private, no-store");
  if (Number(c.req.header("Content-Length") ?? 0) > 512) return c.json({ error: "invalid_request" }, 400);
  const body = await c.req.json().catch(() => null) as { token?: unknown; code?: unknown; gift?: unknown } | null;
  const slug = c.req.param("slug") ?? "";
  // a phone whose number staff typed keeps a code and no token
  const token = isCardToken(body?.token) ? body.token : undefined, code = isWinCode(body?.code) ? body.code : undefined;
  if (!(token || code) || (body?.token && !token) || (body?.code && !code) || slug.length > 120) return c.json({ error: "invalid_request" }, 400);
  // A guest's page asks once a day; the per-address limit stops a script from trying tokens or reading cards in bulk.
  const ip = c.req.header("CF-Connecting-IP") ?? "unknown";
  if (c.env.PAGER_IP_LIMITER && !(await c.env.PAGER_IP_LIMITER.limit({ key: `card:${ip}` })).success) return c.json({ error: "rate_limited", retryAfterSeconds: 60 }, 429, { "Retry-After": "60" });
  let secret: string;
  try { secret = loyaltyCardSecret(c.env); } catch { return c.json({ error: "loyalty_not_configured" }, 503); }
  const card = await guestCard(c.env.DB, secret, slug, token, code, Date.now(), body?.gift === 1);
  return card.state === "none" ? c.json({ state: "none" }, 404) : c.json(card);
});
export default router;
