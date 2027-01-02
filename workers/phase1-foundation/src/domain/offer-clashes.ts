// Owns what stands in the way of a suggested offer (offer-ideas.ts): an item guests cannot order today, an item that already
// has an offer running or planned, and two hours that a checkout offer already reaches or the café is closed in. When in
// doubt the idea is left out, because offers on the same order add up. Pure.
import { shiftDay, weekdayOf } from "./cafe-day";
import { resolveDealItems, type OrderDeal } from "./order-deals";
import type { PricingSource } from "./order-pricing";

export type ClashInput = { today: string; now: Date;
  /** The published page's parts that set prices. */
  source: Pick<PricingSource, "products" | "categories" | "offers" | "liveOffers" | "deals">;
  /** Items in an item or meal offer that is saved and has not ended. */
  offered: ReadonlySet<string>;
  /** Items not for sale today whatever the page says: marked sold out, or on special menus alone. */
  unavailable: ReadonlySet<string>;
  /** The café's week: week day, first and last minute (an end at or before its start is past midnight). Null: not known. */
  week: ReadonlyArray<readonly [weekday: number, start: number, end: number]> | null };

const DAY_MINUTES = 1440;
const running = (deal: OrderDeal, today: string) => deal.on && !(deal.to && deal.to < today);

/** The items an offer may be suggested on, with their price today. */
export function usableItems({ source, offered, unavailable, today, now }: ClashInput): Map<string, number> {
  const at = now.getTime(), sections = new Set(source.categories.map((category) => category.id)), busy = new Set([...offered, ...unavailable]);
  const ends = (offer: { endsAtUtc: string } | undefined) => Boolean(offer && Date.parse(offer.endsAtUtc) > at);
  for (const meals of [source.offers, source.liveOffers?.offers ?? []]) for (const meal of meals) if (ends(meal)) meal.productIds.forEach((id) => busy.add(id));
  // "buy and get" on chosen items or sections is an offer on those items; one on the whole menu is not
  const named = source.deals.filter((deal) => deal.kind === "buy_get" && running(deal, today));
  for (const deal of resolveDealItems(named, source.products)) {
    const saved = named.find((each) => each.id === deal.id)!;
    for (const id of [...(saved.allItems ? [] : deal.productIds ?? []), ...(saved.freeAllItems ? [] : deal.freeIds ?? [])]) busy.add(id);
  }
  return new Map(source.products.flatMap((product): Array<[string, number]> => {
    const price = product.priceMinor;
    if (product.visible === false || product.priceVisible === false || !Number.isSafeInteger(price) || price! <= 0
      || !(product.categoryIds ?? []).some((id) => sections.has(id)) || busy.has(product.id)
      || (product.soldOutUntilUtc !== undefined && Date.parse(product.soldOutUntilUtc) > at)
      || ends(product.offer) || ends(source.liveOffers?.products?.[product.id])) return [];
    return [[product.id, price!]];
  }));
}

/** Whether the offer starts on that week day on any date it still has. */
function startsOn(deal: OrderDeal, weekday: number, today: string): boolean {
  if (deal.days && !deal.days.includes(weekday)) return false;
  const first = deal.from && deal.from > today ? deal.from : today;
  const date = shiftDay(first, (weekday - weekdayOf(first) + 7) % 7);
  return !deal.to || date <= deal.to;
}

/** Whether a percent off the order may be suggested on that week day between those hours. An offer that is always on stands in
 * the way only when it takes money off the whole order; one with its own days or hours does whatever it gives, and so does
 * one that reaches only a part of these hours. */
export function slotIsFree({ source, today, week }: ClashInput): (weekday: number, from: number, to: number) => boolean {
  const deals = source.deals.filter((deal) => running(deal, today) && (deal.kind === "order_off" || deal.hours || (deal.days && deal.days.length < 7)));
  return (weekday, from, to) => {
    const first = from * 60, past = to * 60, before = (weekday + 6) % 7;
    const covered = deals.some((deal) => {
      const [start, end] = deal.hours ?? [0, DAY_MINUTES];
      return (startsOn(deal, weekday, today) && start < past && (start < end ? end : DAY_MINUTES) > first)
        || (start > end && end > first && startsOn(deal, before, today));
    });
    const open = !week?.length || week.some(([day, start, end]) => {
      const until = end > start ? end : end + DAY_MINUTES;
      return (day === weekday && start <= first && until >= past) || (day === before && until - DAY_MINUTES >= past);
    });
    return open && !covered;
  };
}
