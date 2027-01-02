// Owns reading the offers on items and meals that run or wait (kind "offer" of domain/schedules.ts) with the amounts guests pay, the one line that
// words one, and the moment an offer ends on the café's clock. Amounts come from the function the publish itself uses (schedule-effects.ts) over the
// published menu. Read only. Excludes checkout offers (report-offers.ts), the checks of a new offer (timed-offer-check.ts) and writes.
import { shiftDay } from "../domain/cafe-day";
import type { PublicCatalogProduct, PublishedCatalog } from "../domain/catalog";
import { zonedTime } from "../domain/catalog-sold-out";
import { contentPrint } from "../domain/content-print";
import { localDay } from "../domain/loyalty";
import { PRICING_PATHS, pricingSource, type PricingSource, type Product } from "../domain/order-pricing";
import { applyOfferEffectsToCatalog } from "../domain/schedule-effects";
import { listSchedules, type ScheduleRecord } from "../domain/schedules";
import type { ActionContext } from "./chat";
import { minuteNow } from "./hours-page";
import { plainName } from "./offer-words";
import { timedOfferText as say } from "./timed-offer-texts";

/** The parts of a stored offer (domain/schedule-offers.ts) that say what it does. */
export interface OfferContent { productIds: string[]; discount: { type: "percent" | "fixed" | "price"; value: number }; title?: string; titleAr?: string }
/** What an offer does to the prices. `worth` is null when no one amount says it: several items, or an item with no price on the page. */
export interface OfferWorth {
  itemIds: string[]; names: string[];
  /** "meal": an entry of its own at one price, also when it holds one item. The others change the items' own price. */
  kind: "percent" | "amount" | "price" | "meal";
  value: number; title?: string; currency: string;
  /** `beforeMinor`: what the item costs, or the sum of the meal's items; absent when that is not higher. */
  worth: { beforeMinor?: number; afterMinor: number } | null;
}
export interface TimedOffer extends OfferWorth {
  id: string; revision: number; generation: number; startsAtUtc: string; endsAtUtc: string;
  /** Guests see it now, as last saved. */
  seen: boolean;
  /** The offer as stored, for ending the one the owner was shown and no other. */
  print: string;
}

/** A stored item of this page's own menu; a branch that shows another branch's menu has none, and can hold no offer. */
export interface StoredItem { id: string; title: { en?: string; ar?: string }; options: unknown[]; priceMinor: number | null; shown: boolean; priced: boolean }
export interface OfferMenu { timeZone: string; /** The published menu; null for a page never published. */ live: PricingSource | null; stored: Map<string, StoredItem> }

export const scopeOf = ({ person }: ActionContext) => ({ businessId: person.businessId, pageId: person.pageId, actorId: person.actor.identityId });

export async function readOfferMenu(ctx: ActionContext, itemIds: readonly string[]): Promise<OfferMenu> {
  const { pageId, businessId } = ctx.person;
  const [page, items] = await Promise.all([
    ctx.db.prepare(`SELECT p.timezone, (SELECT json_extract(pp.snapshot_json,${PRICING_PATHS.map((path) => `'${path}'`).join(",")}) FROM page_publications pp WHERE pp.id=p.published_publication_id) AS pricing
      FROM business_pages p WHERE p.id=? AND p.business_id=?`).bind(pageId, businessId).first<{ timezone: string | null; pricing: string | null }>(),
    ctx.db.prepare(`SELECT id, title_json, options_json, price_minor, visible, price_visible FROM catalog_products WHERE page_id=? AND id IN (SELECT value FROM json_each(?))`)
      .bind(pageId, JSON.stringify(itemIds)).all<{ id: string; title_json: string; options_json: string; price_minor: number | null; visible: number; price_visible: number }>(),
  ]);
  return { timeZone: page?.timezone || "Africa/Cairo", live: pricingSource(page?.pricing), stored: new Map((items.results ?? []).map((row) => [row.id, {
    id: row.id, title: JSON.parse(row.title_json) as StoredItem["title"], options: JSON.parse(row.options_json) as unknown[], priceMinor: row.price_minor, shown: row.visible === 1, priced: row.price_visible === 1 }])) };
}

/** The item as guests have it, or undefined: visible and in a section (order-pricing.ts). Its price may still be missing. */
export function liveItem(menu: OfferMenu, id: string): Product | undefined {
  const product = menu.live?.products.find((each) => each.id === id), sections = menu.live?.categories.map((each) => each.id) ?? [];
  return product && product.visible !== false && (product.categoryIds ?? []).some((each) => sections.includes(each)) ? product : undefined;
}
export const livePrice = (product: Product | undefined): number | null => product && product.priceVisible !== false && typeof product.priceMinor === "number" ? product.priceMinor : null;

export function nameOf(menu: OfferMenu, id: string): string {
  const title = menu.stored.get(id)?.title ?? menu.live?.products.find((each) => each.id === id)?.title;
  return plainName((typeof title === "string" ? title : title?.ar?.trim() || title?.en) ?? "") || "صنف مش في المنيو";
}

/** What the offer does on the published menu. `onMenu`: that menu can show it. */
export function worthOf(menu: OfferMenu, content: OfferContent): OfferWorth & { onMenu: boolean } {
  const ids = content.productIds, names = ids.map((id) => nameOf(menu, id)), { type, value } = content.discount;
  const bare = (menu.live?.products ?? []).map((product) => ({ ...product, offer: undefined })) as unknown as PublicCatalogProduct[];
  const shown = applyOfferEffectsToCatalog({ products: bare } as unknown as PublishedCatalog, [{ kind: "offer", generation: 1, payload: content, timezone: menu.timeZone, endsAtUtc: "" }]);
  const offer = ids.length === 1 ? shown.products.find((product) => product.id === ids[0])?.offer : undefined;
  // the page prices it as an entry of its own, or would if its items were all there
  const meal = type === "price" && !offer, prices = ids.map((id) => livePrice(liveItem(menu, id)));
  const sum = prices.reduce<number | null>((all, price) => all === null || price === null ? null : all + price, 0), title = plainName(content.titleAr || content.title || "");
  return { itemIds: [...ids], names, value, currency: menu.live?.currency ?? "EGP", kind: meal ? "meal" : type === "fixed" ? "amount" : type,
    ...(title && title !== plainName(names.join(" + ")) ? { title } : {}),
    worth: meal ? { afterMinor: value, ...(sum !== null && sum > value ? { beforeMinor: sum } : {}) }
      : offer?.priceMinorAfter !== undefined ? { afterMinor: offer.priceMinorAfter, beforeMinor: offer.priceMinorBefore! } : null,
    onMenu: meal ? Boolean(shown.offers?.length) : ids.some((id) => liveItem(menu, id)) };
}

/** Its content and times, not its revision: the cron starting a planned one raises that and changes nothing the owner was shown. */
export const offerPrint = (row: ScheduleRecord) => contentPrint([row.id, row.generation, row.startsAtUtc, row.endsAtUtc, row.draft, row.published]);

/** Every offer that runs or waits, the first to start first. */
export async function readTimedOffers(ctx: ActionContext): Promise<TimedOffer[]> {
  const now = ctx.now.getTime(), rows = (await listSchedules(ctx.db, scopeOf(ctx))).filter((row) => row.kind === "offer" && (row.state === "active" || row.state === "scheduled")
    && row.published !== null && row.startsAtUtc && row.endsAtUtc && Date.parse(row.endsAtUtc) > now);
  const menu = await readOfferMenu(ctx, rows.flatMap((row) => (row.published as OfferContent).productIds));
  return rows.map((row): TimedOffer => {
    const { onMenu, ...worth } = worthOf(menu, row.published as OfferContent);
    return { ...worth, id: row.id, revision: row.revision, generation: row.generation, startsAtUtc: row.startsAtUtc!, endsAtUtc: row.endsAtUtc!,
      seen: row.onPage && onMenu && Date.parse(row.startsAtUtc!) <= now, print: offerPrint(row) };
  }).sort((a, b) => a.startsAtUtc.localeCompare(b.startsAtUtc) || a.id.localeCompare(b.id));
}

/** "كابتشينو بـ 48 جنيه بدل 60 (خصم 20%) لحد الجمعة 8/1 الساعة 11:59 م"; one that has not started also says when it does. */
export function timedOfferLine(offer: OfferWorth & Pick<TimedOffer, "startsAtUtc" | "endsAtUtc">, timeZone: string, now: Date): string {
  const { kind, value, worth, names, currency } = offer, money = (minor: number) => say.money(minor, currency), several = names.length > 1;
  const moment = (utc: string) => { const at = new Date(utc); return say.moment(localDay(at, timeZone), minuteNow(at, timeZone), at.getTime() - now.getTime() > 300 * 86_400_000); };
  const price = worth ? [say.at(money(worth.afterMinor), worth.beforeMinor === undefined ? undefined : say.bare(worth.beforeMinor)), ...(kind === "percent" ? [say.percentAside(value)] : [])]
    : kind === "percent" ? [say.percent(value, several)] : kind === "amount" ? [say.amount(money(value), several)] : [say.at(money(value)), say.noDrop];
  return [kind === "meal" ? say.meal(names, offer.title) : say.items(names), ...price,
    ...(Date.parse(offer.startsAtUtc) > now.getTime() ? [say.from(moment(offer.startsAtUtc))] : []), say.until(moment(offer.endsAtUtc))].join(" ");
}

/** The UTC moment of a time on a café's date (YYYY-MM-DD), or of the date's last minute for null. */
export function endsAtOf(date: string, minute: number | null, timeZone: string): string {
  const at = (day: string, past: number) => { const [year, month, each] = day.split("-").map(Number) as [number, number, number]; return zonedTime(year, month, each, 0, timeZone, past); };
  // a minute before the next day starts, not 23:59: on the night the clock goes back 23:59 comes twice, and the day ends at the second
  return new Date(minute === null ? at(shiftDay(date, 1), 0) - 60_000 : at(date, minute)).toISOString();
}
