// Owns which offers to suggest from the sales already saved, each with its reason in numbers: two quiet hours, an item that
// fell, an item often ordered alone with what is added to it, and one with no sale in 30 days. The Sales page's "What to do"
// (apps/owner/order-history/advice/) uses the quiet hours and the fallen item from here, so the app and the bot never differ.
// Costs are not saved, so nothing here says what an offer would earn. Pure; what stands in an idea's way is offer-clashes.ts.
// Excludes the reads (bot/offer-ideas-read.ts) and every word (bot/offer-ideas-texts.ts).
import { shiftDay, weekdayOf } from "./cafe-day";
import { slotIsFree, usableItems, type ClashInput } from "./offer-clashes";
import type { AdviceAnswer } from "./order-advice";
import type { SalesDay } from "./order-sales";
import { itemSums, itemsNotSold, type publishedMenuNames } from "./plan-sales-view";

type Day = Pick<SalesDay, "day" | "confirmed" | "items" | "sales">;

const WEEKS = 4, OPEN_WEEKS = 3, SLOT_HOURS = 2, SLOTS = 24 / SLOT_HOURS;
/** Saturday first, as the Sales page's week: of two equal gaps the first is kept. */
const WEEK = [6, 0, 1, 2, 3, 4, 5];
/** A slot is quiet under this share of what the other days bring in it. */
const QUIET = 0.6;
const WEEKS_A_MONTH = 30 / 7;
/** The days of sales each needs, from the first day with money. */
export const QUIET_DAYS = WEEKS * 7, FALLING_DAYS = WEEKS * 2 * 7;
const UNSOLD_DAYS = 30;
const TOGETHER_ORDERS = 100;
/** An item sold this many before, and now this share of it or less. */
const SOLD_BEFORE = 10, FALLEN_TO = 0.7;

/** `from` and `to` are hours, 0 to 24; `monthlyMinor`: how much less than the other days in a month, never rounded up. */
export type QuietSlot = { weekday: number; from: number; to: number; monthlyMinor: number };
/** The two hours of one week day that sell much less than the same hours on other days, over the last 4 weeks. Only days the
 * café is open count: a week day with sales in 3 of those 4 weeks. `free`: the slots that may be named; absent: all. */
export function quietSlot(all: readonly Day[], today: string, currency: string, free: (weekday: number, from: number, to: number) => boolean = () => true): QuietSlot | null {
  const from = shiftDay(today, -QUIET_DAYS), days = all.filter((day) => day.day >= from && day.day < today);
  const week = WEEK.map((weekday) => {
    const found = days.filter((day) => weekdayOf(day.day) === weekday), slots = new Array<number>(SLOTS).fill(0);
    for (const day of found) for (const [at, minor] of Object.entries(day.sales?.hours[currency] ?? {})) slots[Math.floor(Number(at) / SLOT_HOURS)]! += minor / WEEKS;
    return { weekday, open: found.filter((day) => (day.sales?.total[currency] ?? 0) > 0).length >= OPEN_WEEKS, slots };
  }).filter((each) => each.open);
  if (week.length < 4) return null;
  let worst: { weekday: number; slot: number; gap: number } | null = null;
  for (const each of week) for (let slot = 0; slot < SLOTS; slot += 1) {
    const others = week.filter((other) => other !== each).reduce((sum, other) => sum + other.slots[slot]!, 0) / (week.length - 1);
    const gap = others - each.slots[slot]!;
    if (each.slots[slot]! < others * QUIET && gap > (worst?.gap ?? 0) && free(each.weekday, slot * SLOT_HOURS, (slot + 1) * SLOT_HOURS)) worst = { weekday: each.weekday, slot, gap };
  }
  return worst && { weekday: worst.weekday, from: worst.slot * SLOT_HOURS, to: (worst.slot + 1) * SLOT_HOURS,
    monthlyMinor: Math.floor(worst.gap * WEEKS_A_MONTH / 100) * 100 };
}

/** `before` and `now`: how many sold in the 4 weeks before and in the last 4; `dropMinor`: the money between them. */
export type FallenItem = { key: string; id: string; name: string; before: number; now: number; dropMinor: number };
/** The item that lost the most money of those that sold clearly less in the last 4 weeks than in the 4 before. `items`: the ids it may be. */
export function fallenItem(all: readonly Day[], today: string, items: ReadonlySet<string>): FallenItem | null {
  const middle = shiftDay(today, -QUIET_DAYS), from = shiftDay(today, -FALLING_DAYS);
  // a day with no money saved has no items to count, as on the Sales page
  const sold = (first: string, past: string) => itemSums(all.filter((day) => day.sales && day.day >= first && day.day < past));
  const now = sold(middle, today), before = sold(from, middle);
  let worst: FallenItem | null = null;
  for (const [key, was] of before) {
    if (!was.id || !items.has(was.id) || was.quantity < SOLD_BEFORE) continue;
    const quantity = now.get(key)?.quantity ?? 0, dropMinor = was.minor - (now.get(key)?.minor ?? 0);
    if (quantity <= was.quantity * FALLEN_TO && dropMinor > (worst?.dropMinor ?? 0)) worst = { key, id: was.id, name: was.name, before: was.quantity, now: quantity, dropMinor };
  }
  return worst;
}

const PERCENT = 15, OFFER_DAYS = 7, MAX_IDEAS = 3;
/** One in this many of the lone orders is taken to add the second item: the Sales page's own assumption, used here only to put the ideas in its order. */
const ONE_IN = 10;

/** `pct` and `priceMinor` are proposals the owner may change; `days`: how long the item's percent lasts. */
export type OfferIdea =
  /** A percent off the order on that week day between those hours. `to` is 24 at midnight: an offer's own hours write that 0. */
  | { kind: "quiet"; weekday: number; from: number; to: number; monthlyMinor: number; pct: number }
  /** A meal of the two. `aloneOrders`: orders of the last 30 days with the first item alone; `sumMinor`: today's two prices. No `priceMinor`: ask for it. */
  | { kind: "together"; itemId: string; partnerId: string; aloneOrders: number; sumMinor: number; priceMinor?: number }
  | { kind: "falling"; itemId: string; before: number; now: number; pct: number; days: number }
  | { kind: "unsold"; itemId: string; pct: number; days: number };
/** Not enough sales yet: the days or the confirmed orders still missing. */
export type LaterIdea = { id: OfferIdea["kind"]; days?: number; orders?: number };

/** `currency`: the page's; `age`: days since the first day with money; `menu`: publishedMenuNames of the published page. */
export type OfferIdeasInput = ClashInput & { currency: string; age: number; days: readonly Day[]; menu: ReturnType<typeof publishedMenuNames>;
  advice: Pick<AdviceAnswer, "confirmed" | "together"> };

/** About 10% under the two prices, in whole 5 pounds. None for a sum so small that the rounding would take off more than a quarter. */
function mealPrice(sumMinor: number): number | undefined {
  const price = Math.floor(sumMinor * 9 / 10 / 500) * 500;
  return price * 4 >= sumMinor * 3 ? price : undefined;
}

const itemsOf = (idea: OfferIdea): string[] => idea.kind === "quiet" ? [] : idea.kind === "together" ? [idea.itemId, idea.partnerId] : [idea.itemId];

/** At most 3, the biggest amount first, no item twice. What may not be suggested gives its place to the next of its kind that passes the same rule. */
export function offerIdeas(input: OfferIdeasInput): { ideas: OfferIdea[]; later: LaterIdea[] } {
  const { today, currency, age, days, advice } = input, prices = usableItems(input), usable = new Set(prices.keys());
  const later: LaterIdea[] = [], found: Array<{ amount: number; idea: OfferIdea }> = [];

  if (age < QUIET_DAYS) later.push({ id: "quiet", days: QUIET_DAYS - age });
  else {
    const slot = quietSlot(days, today, currency, slotIsFree(input));
    if (slot?.monthlyMinor) found.push({ amount: slot.monthlyMinor, idea: { kind: "quiet", ...slot, pct: PERCENT } });
  }

  const pair = advice.together, [first, second] = [pair?.item.id, pair?.partner.id];
  if (advice.confirmed < TOGETHER_ORDERS) later.push({ id: "together", orders: TOGETHER_ORDERS - advice.confirmed });
  else if (pair && first && second && prices.has(first) && prices.has(second) && pair.partner.currency === currency) {
    const sumMinor = prices.get(first)! + prices.get(second)!, priceMinor = mealPrice(sumMinor);
    found.push({ amount: Math.floor(pair.orders * pair.partner.minor / ONE_IN),
      idea: { kind: "together", itemId: first, partnerId: second, aloneOrders: pair.orders, sumMinor, ...(priceMinor ? { priceMinor } : {}) } });
  }

  if (age < FALLING_DAYS) later.push({ id: "falling", days: FALLING_DAYS - age });
  // an item's day total is one number over its currencies, so days with another currency cannot be compared
  else if (!days.some((day) => day.day >= shiftDay(today, -FALLING_DAYS) && Object.keys(day.sales?.total ?? {}).some((each) => each !== currency))) {
    const fallen = fallenItem(days, today, usable);
    if (fallen) found.push({ amount: fallen.dropMinor, idea: { kind: "falling", itemId: fallen.id, before: fallen.before, now: fallen.now, pct: PERCENT, days: OFFER_DAYS } });
  }

  const ideas: OfferIdea[] = [], taken = new Set<string>();
  const take = (idea: OfferIdea) => {
    if (ideas.length >= MAX_IDEAS || itemsOf(idea).some((id) => taken.has(id))) return;
    ideas.push(idea);
    for (const id of itemsOf(idea)) taken.add(id);
  };
  for (const { idea } of found.sort((a, b) => b.amount - a.amount)) take(idea);

  if (age < UNSOLD_DAYS) later.push({ id: "unsold", days: UNSOLD_DAYS - age });
  else {
    const recent = days.filter((day) => day.day >= shiftDay(today, -UNSOLD_DAYS));   // today counted: what sold this morning did sell
    // the highest price first, then the menu's order: the same one each time until it sells or its price changes
    const unsold = recent.some((day) => day.confirmed > 0) ? itemsNotSold(recent, input.menu).map(([id]) => id).filter((id) => usable.has(id) && !taken.has(id)) : [];
    const [top] = unsold.sort((a, b) => prices.get(b)! - prices.get(a)!);
    if (top) take({ kind: "unsold", itemId: top, pct: PERCENT, days: OFFER_DAYS });
  }
  return { ideas, later };
}
