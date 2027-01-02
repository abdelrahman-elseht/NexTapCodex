// Owns which offers guests can see now on the linked page, read only, from what is published: the checkout offers live on
// the café's clock (order-deals.ts dealIsLive, the order route's own rule) and the scheduled item and meal offers that have
// not ended, read from the same published parts an order is priced from (order-pricing.ts). Excludes the words
// (report-replies.ts) and offers that are saved but not on the page.
import type { D1Database } from "@cloudflare/workers-types";
import { dealIsLive, resolveDealItems, type OrderDeal } from "../domain/order-deals";
import { PRICING_PATHS, pricingSource } from "../domain/order-pricing";
import type { BotPerson } from "./links";

type Text = string | { en?: string; ar?: string } | undefined;
const arabic = (value: Text) => typeof value === "string" ? value.trim() : value?.ar?.trim() || value?.en?.trim() || "";

export type ItemOffer = { name: string; beforeMinor?: number; afterMinor?: number; percent?: number; offMinor?: number; endsAtUtc: string };
export type MealOffer = { name: string; priceMinor: number; beforeMinor?: number; endsAtUtc: string };
export type RunningOffers = { timeZone: string; currency: string; checkout: OrderDeal[]; items: ItemOffer[]; meals: MealOffer[]; /** The menu's names, for an offer on one item. */ names: ReadonlyMap<string, string> };

export async function readRunningOffers(db: D1Database, person: BotPerson, now: Date): Promise<RunningOffers> {
  const page = await db.prepare(`SELECT p.timezone AS timezone,
      (SELECT json_extract(pp.snapshot_json,${PRICING_PATHS.map((path) => `'${path}'`).join(",")}) FROM page_publications pp WHERE pp.id=p.published_publication_id) AS pricing
    FROM business_pages p WHERE p.id=? AND p.business_id=?`).bind(person.pageId, person.businessId).first<{ timezone: string | null; pricing: string | null }>();
  const timeZone = page?.timezone || "Africa/Cairo", source = pricingSource(page?.pricing);
  if (!source) return { timeZone, currency: "EGP", checkout: [], items: [], meals: [], names: new Map() };
  const at = now.getTime(), categories = new Set(source.categories.map((category) => category.id));
  const byId = new Map(source.products.map((product) => [product.id, product]));
  const items = source.products.flatMap((product): ItemOffer[] => {
    const offer = source.liveOffers ? source.liveOffers.products?.[product.id] : product.offer;
    // only what the page shows a guest: visible, priced and in a section (order-pricing.ts)
    if (!offer || !(Date.parse(offer.endsAtUtc) > at) || product.visible === false || product.priceVisible === false
      || !(product.categoryIds ?? []).some((id) => categories.has(id))) return [];
    return [{ name: arabic(product.title), endsAtUtc: offer.endsAtUtc,
      ...(offer.priceMinorAfter !== undefined ? { afterMinor: offer.priceMinorAfter, ...(offer.priceMinorBefore !== undefined ? { beforeMinor: offer.priceMinorBefore } : {}) }
        : offer.discount?.type === "percent" ? { percent: offer.discount.value } : offer.discount ? { offMinor: offer.discount.value } : {}) }];
  });
  const meals = ((source.liveOffers ? source.liveOffers.offers : source.offers) ?? []).flatMap((offer): MealOffer[] => {
    // a card with `item` only repeats that item's new price, listed above
    if (offer.item || !(Date.parse(offer.endsAtUtc) > at) || !offer.productIds.every((id) => byId.has(id))) return [];
    const words = offer as typeof offer & { titleAr?: string; priceMinorBefore?: number };
    return [{ name: words.titleAr || words.title || offer.productIds.map((id) => arabic(byId.get(id)!.title)).join(" + "), priceMinor: offer.priceMinor,
      ...(words.priceMinorBefore !== undefined ? { beforeMinor: words.priceMinorBefore } : {}), endsAtUtc: offer.endsAtUtc }];
  });
  return { timeZone, currency: source.currency, items, meals, names: new Map(source.products.map((product) => [product.id, arabic(product.title)])),
    checkout: resolveDealItems(source.deals, source.products).filter((deal) => dealIsLive(deal, now, timeZone)) };
}
