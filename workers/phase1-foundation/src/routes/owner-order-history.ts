// Owns the owner app's reads of a page's order history (domain/order-history.ts: money and counts by day, and the full
// orders with customers' names and numbers) and of its Sales page (domain/order-sales.ts: the daily totals, the menu's item
// names, and the regular customers with their numbers). Behind the owner's sign-in and `page:edit` on that page of that business
// (routes/owner-pager.ts authorizeBranch); a cashier phone's lock and another business's owner are refused.
// The plan (domain/entitlements.ts, owner 2026-12-30): history and sales from tier 2, the last 7 days without Pro and all of
// it with Pro; advice with Pro, its guest lists on tier 3 only; regular customers on tier 3. What a plan lacks is left out of
// the answer. The saving is the same on every plan. The plan comes with the page's time zone, in one read. Never cached,
// never logged.
import { Hono } from "hono";
import type { AppVariables, Env } from "../env";
import { orderBook } from "../domain/order-book";
import { readHistory } from "../domain/order-history";
import { validateOrderDeals, type OrderDeal } from "../domain/order-deals";
import { planHasProFeature, proFeatureNeed, requireProFeature } from "../domain/entitlements";
import { readAdvice } from "../domain/order-advice";
import { readRegulars, readSales } from "../domain/order-sales";
import { LOCKED_BY_PRO, SHORT_DAYS, shortSales } from "../domain/plan-sales-view";
import { authorizeBranch } from "./owner-pager";

type App = { Bindings: Env; Variables: AppVariables };
const router = new Hono<App>();

/** What each read below takes with the page's time zone. No page: no plan, so nothing. */
type PagePlan = { timezone: string | null; tier: string | null; pro: number };
const PLAN = "p.timezone AS timezone,b.plan_tier AS tier,b.plan_pro AS pro";
const PAGE = "FROM business_pages p JOIN businesses b ON b.id=p.business_id WHERE p.id=?";
const pagePlan = (db: Env["DB"], pageId: string) => db.prepare(`SELECT ${PLAN} ${PAGE}`).bind(pageId).first<PagePlan>();
/** Every day and every part of the sales: Pro. */
const seesAll = (page: PagePlan | null): boolean => planHasProFeature(page?.tier, page?.pro ?? 0, "fullSales");

/** The published checkout offers; none when the page has none or they cannot be read. */
function publishedDeals(text: string | null): OrderDeal[] {
  try {
    const deals: unknown = text ? JSON.parse(text) : undefined;
    validateOrderDeals(deals);
    return deals ?? [];
  } catch {
    return [];
  }
}

router.get("/owner/businesses/:businessId/pages/:pageId/pager/history", async (context) => {
  context.header("cache-control", "private, no-store");
  // tier 1 takes no live orders, so it has no history to read
  const denied = await authorizeBranch(context, "cashierRing");
  if (denied) return denied;
  const before = context.req.query("before");
  if (before !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(before)) return context.json({ error: "invalid_request" }, 400);
  const pageId = context.req.param("pageId") ?? "";
  const page = await pagePlan(context.env.DB, pageId), all = seesAll(page);
  const history = await readHistory(context.env.DB, orderBook(context.env, pageId), pageId,
    { timeZone: page?.timezone || "Africa/Cairo", before, lastDays: all ? undefined : SHORT_DAYS });
  return context.json(all ? history : { ...history, locked: LOCKED_BY_PRO });
});

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The published menu's items, so Sales can name what never sold and show Arabic names. `1` marks one hidden from guests:
 * it is named, never listed as not sold. */
function menuItems(products: string | null): Array<[id: string, en: string, ar: string, hidden?: 1]> {
  try {
    const list = products ? JSON.parse(products) as Array<{ id?: unknown; title?: { en?: string; ar?: string } | string; productCode?: string; visible?: boolean }> : [];
    return list.flatMap((product): Array<[string, string, string, 1?]> => {
      if (typeof product.id !== "string") return [];
      const title = typeof product.title === "string" ? { en: product.title, ar: product.title } : product.title ?? {};
      const en = title.en?.trim() || title.ar?.trim() || product.productCode || "", ar = title.ar?.trim() || en;
      return en ? [product.visible === false ? [product.id, en, ar, 1] : [product.id, en, ar]] : [];
    });
  } catch {
    return [];
  }
}

router.get("/owner/businesses/:businessId/pages/:pageId/pager/sales", async (context) => {
  context.header("cache-control", "private, no-store");
  const denied = await authorizeBranch(context, "cashierRing");
  if (denied) return denied;
  const pageId = context.req.param("pageId") ?? "";
  // the menu and the first day with money come with the page's time zone, in one read
  const page = await context.env.DB.prepare(`SELECT ${PLAN},
      (SELECT json_extract(pp.snapshot_json,'$.catalog.products') FROM page_publications pp WHERE pp.id=p.published_publication_id) AS products,
      (SELECT MIN(d.day) FROM page_order_days d WHERE d.page_id=p.id AND d.sales_json IS NOT NULL) AS since
    ${PAGE}`).bind(pageId).first<PagePlan & { products: string | null; since: string | null }>();
  const all = seesAll(page), menu = menuItems(page?.products ?? null);
  const sales = await readSales(context.env.DB, orderBook(context.env, pageId), pageId,
    { timeZone: page?.timezone || "Africa/Cairo", all: context.req.query("all") === "1", lastDays: all ? undefined : SHORT_DAYS });
  if (!all) return context.json(shortSales(sales, menu));
  return context.json({ ...sales, since: page?.since ?? sales.days.find((day) => day.sales)?.day ?? null, menu });
});

router.get("/owner/businesses/:businessId/pages/:pageId/pager/sales/advice", async (context) => {
  context.header("cache-control", "private, no-store");
  const denied = await authorizeBranch(context);
  if (denied) return denied;
  const pageId = context.req.param("pageId") ?? "";
  const page = await context.env.DB.prepare(`SELECT ${PLAN},
      (SELECT json_extract(pp.snapshot_json,'$.profile.orderDeals') FROM page_publications pp WHERE pp.id=p.published_publication_id) AS deals
    ${PAGE}`).bind(pageId).first<PagePlan & { deals: string | null }>();
  requireProFeature(page?.tier, page?.pro ?? 0, "fullSales");
  return context.json(await readAdvice(context.env.DB, orderBook(context.env, pageId), pageId,
    { timeZone: page?.timezone || "Africa/Cairo", deals: publishedDeals(page?.deals ?? null),
      guestsFromTier: proFeatureNeed(page?.tier, page?.pro ?? 0, "guestAdvice")?.requiredTier }));
});

router.get("/owner/businesses/:businessId/pages/:pageId/pager/sales/regulars", async (context) => {
  context.header("cache-control", "private, no-store");
  const denied = await authorizeBranch(context, "regulars");
  if (denied) return denied;
  const from = context.req.query("from"), weekday = context.req.query("weekday");
  if ((from !== undefined && !DAY.test(from)) || (weekday !== undefined && !/^[0-6]$/.test(weekday))) return context.json({ error: "invalid_request" }, 400);
  const pageId = context.req.param("pageId") ?? "";
  const page = await pagePlan(context.env.DB, pageId), all = seesAll(page);
  // without Pro one list over all 45 days: asking for a start day or a week day would tell what older days brought
  const regulars = await readRegulars(context.env.DB, orderBook(context.env, pageId), pageId,
    { timeZone: page?.timezone || "Africa/Cairo", ...(all ? { from, weekday: weekday === undefined ? undefined : Number(weekday) } : {}) });
  return context.json(all ? regulars : { ...regulars, locked: LOCKED_BY_PRO });
});

export default router;
