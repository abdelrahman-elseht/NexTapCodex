// Owns the owner app's reads of a page's order history (domain/order-history.ts: money and counts by day, and the full
// orders with customers' names and numbers) and of its Sales page (domain/order-sales.ts: the daily totals, the menu's item
// names, and the regular customers with their numbers). Behind the owner's sign-in and `page:edit` on that page of that business
// (routes/owner-pager.ts authorizeBranch); a cashier phone's lock and another business's owner are refused. No plan check:
// a café that moved down a plan still reads what it sold. Never cached, never logged.
import { Hono } from "hono";
import type { AppVariables, Env } from "../env";
import { orderBook } from "../domain/order-book";
import { readHistory } from "../domain/order-history";
import { validateOrderDeals, type OrderDeal } from "../domain/order-deals";
import { readAdvice } from "../domain/order-advice";
import { readRegulars, readSales } from "../domain/order-sales";
import { authorizeBranch } from "./owner-pager";

type App = { Bindings: Env; Variables: AppVariables };
const router = new Hono<App>();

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
  const denied = await authorizeBranch(context);
  if (denied) return denied;
  const before = context.req.query("before");
  if (before !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(before)) return context.json({ error: "invalid_request" }, 400);
  const pageId = context.req.param("pageId") ?? "";
  const page = await context.env.DB.prepare("SELECT timezone FROM business_pages WHERE id=?").bind(pageId).first<{ timezone: string | null }>();
  return context.json(await readHistory(context.env.DB, orderBook(context.env, pageId), pageId, { timeZone: page?.timezone || "Africa/Cairo", before }));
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
  const denied = await authorizeBranch(context);
  if (denied) return denied;
  const pageId = context.req.param("pageId") ?? "";
  // the menu and the first day with money come with the page's time zone, in one read
  const page = await context.env.DB.prepare(`SELECT p.timezone AS timezone,
      (SELECT json_extract(pp.snapshot_json,'$.catalog.products') FROM page_publications pp WHERE pp.id=p.published_publication_id) AS products,
      (SELECT MIN(d.day) FROM page_order_days d WHERE d.page_id=p.id AND d.sales_json IS NOT NULL) AS since
    FROM business_pages p WHERE p.id=?`).bind(pageId).first<{ timezone: string | null; products: string | null; since: string | null }>();
  const sales = await readSales(context.env.DB, orderBook(context.env, pageId), pageId, { timeZone: page?.timezone || "Africa/Cairo", all: context.req.query("all") === "1" });
  return context.json({ ...sales, since: page?.since ?? sales.days.find((day) => day.sales)?.day ?? null, menu: menuItems(page?.products ?? null) });
});

router.get("/owner/businesses/:businessId/pages/:pageId/pager/sales/advice", async (context) => {
  context.header("cache-control", "private, no-store");
  const denied = await authorizeBranch(context);
  if (denied) return denied;
  const pageId = context.req.param("pageId") ?? "";
  const page = await context.env.DB.prepare(`SELECT p.timezone AS timezone,
      (SELECT json_extract(pp.snapshot_json,'$.profile.orderDeals') FROM page_publications pp WHERE pp.id=p.published_publication_id) AS deals
    FROM business_pages p WHERE p.id=?`).bind(pageId).first<{ timezone: string | null; deals: string | null }>();
  return context.json(await readAdvice(context.env.DB, orderBook(context.env, pageId), pageId,
    { timeZone: page?.timezone || "Africa/Cairo", deals: publishedDeals(page?.deals ?? null) }));
});

router.get("/owner/businesses/:businessId/pages/:pageId/pager/sales/regulars", async (context) => {
  context.header("cache-control", "private, no-store");
  const denied = await authorizeBranch(context);
  if (denied) return denied;
  const from = context.req.query("from"), weekday = context.req.query("weekday");
  if ((from !== undefined && !DAY.test(from)) || (weekday !== undefined && !/^[0-6]$/.test(weekday))) return context.json({ error: "invalid_request" }, 400);
  const pageId = context.req.param("pageId") ?? "";
  const page = await context.env.DB.prepare("SELECT timezone FROM business_pages WHERE id=?").bind(pageId).first<{ timezone: string | null }>();
  return context.json(await readRegulars(context.env.DB, orderBook(context.env, pageId), pageId,
    { timeZone: page?.timezone || "Africa/Cairo", from, weekday: weekday === undefined ? undefined : Number(weekday) }));
});

export default router;
