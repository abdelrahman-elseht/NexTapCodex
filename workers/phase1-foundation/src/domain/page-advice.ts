// Owns one page's advice as its plan has it: the plan, the time zone and the published checkout offers in one read, then the
// full orders (order-advice.ts). Used by the owner app's Sales page (routes/owner-order-history.ts) and the bot's report page
// (bot/report-page.ts), so both get the same. Excludes who may ask.
import type { D1Database } from "@cloudflare/workers-types";
import { proFeatureNeed, requireProFeature } from "./entitlements";
import { readAdvice, type AdviceAnswer, type KeptOrders } from "./order-advice";
import { validateOrderDeals, type OrderDeal } from "./order-deals";
import type { SavedOrder } from "./order-records";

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

/** `read`: the moment, and the full orders when the caller has already read them (order-advice.ts). Refuses (403 `feature_not_entitled`) a plan without all the sales. */
export async function readPageAdvice(db: D1Database, book: { history(): Promise<SavedOrder[]> }, pageId: string, read: { now?: number; kept?: KeptOrders } = {}): Promise<AdviceAnswer> {
  const page = await db.prepare(`SELECT p.timezone AS timezone,b.plan_tier AS tier,b.plan_pro AS pro,
      (SELECT json_extract(pp.snapshot_json,'$.profile.orderDeals') FROM page_publications pp WHERE pp.id=p.published_publication_id) AS deals
    FROM business_pages p JOIN businesses b ON b.id=p.business_id WHERE p.id=?`).bind(pageId)
    .first<{ timezone: string | null; tier: string | null; pro: number; deals: string | null }>();
  requireProFeature(page?.tier, page?.pro ?? 0, "fullSales");
  return readAdvice(db, book, pageId, { ...read, timeZone: page?.timezone || "Africa/Cairo", deals: publishedDeals(page?.deals ?? null),
    guestsFromTier: proFeatureNeed(page?.tier, page?.pro ?? 0, "guestAdvice")?.requiredTier });
}
