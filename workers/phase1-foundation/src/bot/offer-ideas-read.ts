// Owns gathering what the offer suggestions need (domain/offer-ideas.ts), read only and on the café's clock: the Sales page's
// days and full orders, the published menu and checkout offers, the saved item and meal offers, and what is sold out now.
// The page's order book is asked once for both reads. Excludes who may ask (botMay "page:edit" and the plan, checked by the
// caller as for the sales figures), the rules and the words (offer-ideas-texts.ts).
import type { D1Database } from "@cloudflare/workers-types";
import { readAdvice } from "../domain/order-advice";
import { PRICING_PATHS, pricingSource, type PricingSource } from "../domain/order-pricing";
import { siteMenuTimes, USUAL } from "../domain/menu-times";
import { offerIdeas, type LaterIdea, type OfferIdea } from "../domain/offer-ideas";
import type { BotPerson } from "./links";
import { openWeek, readPageSales, type Orders } from "./report-numbers";

/** `names`: the menu's Arabic names by item id. `currency`: the page's. */
export type OfferIdeas = { ideas: OfferIdea[]; later: LaterIdea[]; names: ReadonlyMap<string, string>; currency: string; today: string };

// a draft counts while its dates last: the next Publish can put it on the page
const PAGE_SQL = `SELECT p.timezone AS timezone,
    (SELECT json_extract(pp.snapshot_json,${PRICING_PATHS.map((path) => `'${path}'`).join(",")}) FROM page_publications pp WHERE pp.id=p.published_publication_id) AS pricing,
    (SELECT json_group_array(product_id) FROM catalog_sold_out WHERE page_id=p.id AND until_utc>?1) AS soldOut,
    (SELECT json_group_array(each.value) FROM page_schedules s, json_each(json_array(s.draft_json,s.published_json)) saved, json_each(saved.value,'$.productIds') each
      WHERE s.page_id=p.id AND s.schedule_kind='offer' AND s.state IN ('draft','scheduled','active')
        AND (s.ends_at_utc>?1 OR (s.ends_at_utc IS NULL AND s.state<>'draft'))) AS offered
  FROM business_pages p WHERE p.id=?2 AND p.business_id=?3`;
type PageRow = { timezone: string | null; pricing: string | null; soldOut: string | null; offered: string | null };

const ids = (text: string | null | undefined): string[] => text ? JSON.parse(text) as string[] : [];

/** Items served on special menus alone, or only at times that are over: they sell, or do not, because of their dates. */
function onSpecialMenusOnly(source: PricingSource, today: string): string[] {
  const times = source.menuTimes ?? [];
  return source.products.filter((product) => {
    const own = siteMenuTimes.of(product, source.categories, times);
    return own && !own.includes(USUAL) && !times.some((time) => own.includes(time.id) && !time.only && !(time.to && time.to < today));
  }).map((product) => product.id);
}

/** What to suggest to the linked page now; null when it takes no orders (the main page of a business with branches). */
export async function readOfferIdeas(db: D1Database, orders: Orders, person: BotPerson, now: Date): Promise<OfferIdeas | null> {
  // one answer for both reads; each still reads D1 after it, as the nightly run writes D1 before it removes a row
  let asked: ReturnType<ReturnType<Orders>["history"]> | undefined;
  const book = { history: () => asked ??= orders(person.pageId).history() };
  const sales = await readPageSales(db, () => book, person, now);
  if (!sales) return null;
  const page = await db.prepare(PAGE_SQL).bind(now.toISOString(), person.pageId, person.businessId).first<PageRow>();
  const source = pricingSource(page?.pricing), names = new Map(sales.menu.map(([id, , ar]) => [id, ar]));
  // no menu, or offers that cannot be read: nothing can be checked against, so nothing is suggested
  if (!source) return { ideas: [], later: [], names, currency: "EGP", today: sales.today };
  // no guest's name or number is needed: the plan's own way to leave them out
  const advice = await readAdvice(db, book, person.pageId, { timeZone: page?.timezone || "Africa/Cairo", now: now.getTime(), guestsFromTier: 0 });
  const found = offerIdeas({ today: sales.today, now, currency: source.currency, days: sales.days, menu: sales.menu, advice, source, week: openWeek(sales),
    age: sales.since ? Math.max(0, (Date.parse(sales.today) - Date.parse(sales.since)) / 86_400_000) : 0,
    offered: new Set(ids(page?.offered)), unavailable: new Set([...ids(page?.soldOut), ...onSpecialMenusOnly(source, sales.today)]) });
  return { ...found, names, currency: source.currency, today: sales.today };
}
