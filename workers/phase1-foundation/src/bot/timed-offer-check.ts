// Owns what is settled about a new offer on one item or a meal before the owner is asked: what the owner app would store for it (the product's offer
// sheet, or the offer card for a meal: apps/owner/screens/live-editor/editors/offer-fields.tsx and offer-draft.ts), every reason to refuse it, and
// what the owner should know with it. Writes nothing. Excludes the write, which checks again (timed-offer-write.ts).
import { contentPrint } from "../domain/content-print";
import { shiftDay, weekdayOf } from "../domain/cafe-day";
import { getBusinessEntitlements } from "../domain/entitlements";
import { localDay } from "../domain/loyalty";
import { offerChoicesOverLimit } from "../domain/offer-options";
import { defaultOfferStickerText } from "../domain/offer-stickers";
import type { DealWhen } from "../domain/order-deal-edit";
import { resolveDealItems, type OrderDeal } from "../domain/order-deals";
import { optionGroups } from "../profile-ui/site/site-data";
import type { ActionContext } from "./chat";
import { dealLine } from "./offer-words";
import { timedOfferText as say } from "./timed-offer-texts";
import { livePrice, liveItem, nameOf, readOfferMenu, readTimedOffers, timedOfferLine, worthOf, type OfferContent, type OfferMenu, type StoredItem, type TimedOffer } from "./timed-offers";

/** One item: a percent or a new price. Two or more: a meal at one price. */
export interface NewTimedOffer { itemIds: string[]; discount: { type: "percent" | "price"; value: number }; startsAtUtc: string; endsAtUtc: string }
export type RefusalCode = keyof typeof say.refused;
export type WarningCode = keyof typeof say.warned;
export interface CheckedOffer {
  /** Not empty: do not ask, and the write would refuse. */
  refusals: Array<{ code: RefusalCode; line: string }>;
  warnings: Array<{ code: WarningCode; line: string }>;
  /** The offer in one line, when its items and its price can be said. */
  line: string | null;
  /** What the owner was shown; `makeTimedOffer` takes it back and refuses when prices or warnings are no longer the same. */
  print: string;
  timeZone: string;
  draft: Record<string, unknown> & OfferContent;
}

/** The offer card's limits (apps/owner/screens/live-editor/text-limits.ts) and the most items domain/schedule-offers.ts takes. */
const TITLE_MAX = 28, MAX_ITEMS = 50, MAX_MINOR = 100_000_000;

/** A meal's name as the offer card makes it (offer-combo.ts comboNames). */
export function mealTitles(items: ReadonlyArray<Pick<StoredItem, "title">>): { title: string; titleAr: string } {
  const joined = (names: Array<string | undefined>, short: string) => names.some((name) => !name) ? "" : names.join(" + ").length <= TITLE_MAX ? names.join(" + ") : short;
  return { title: joined(items.map(({ title }) => title.en || title.ar), "Combo"), titleAr: joined(items.map(({ title }) => title.ar), "كومبو") };
}

function draftOf({ itemIds, discount }: NewTimedOffer, menu: OfferMenu): CheckedOffer["draft"] {
  const base = { productIds: [...itemIds], discount: { type: discount.type, value: discount.value } };
  // the product's sheet with no sticker picked: guests get the "Off" one
  if (itemIds.length < 2) return { ...base, badge: null };
  const items = itemIds.flatMap((id) => menu.stored.get(id) ?? []), { title, titleAr } = mealTitles(items), sum = items.reduce((all, item) => all + (item.priceMinor ?? 0), 0);
  return { ...base, badge: "combo", ...(title ? { title } : {}), ...(titleAr ? { titleAr } : {}), ...(sum > discount.value ? { priceMinorBefore: sum } : {}), stickerText: defaultOfferStickerText("combo") };
}

export async function checkTimedOffer(ctx: ActionContext, offer: NewTimedOffer): Promise<CheckedOffer> {
  const { itemIds, discount } = offer, meal = itemIds.length > 1, now = ctx.now.getTime(), start = Math.max(Date.parse(offer.startsAtUtc), now), end = Date.parse(offer.endsAtUtc);
  const [menu, plan, others] = await Promise.all([readOfferMenu(ctx, itemIds), getBusinessEntitlements(ctx.db, ctx.person.businessId), readTimedOffers(ctx)]);
  const refusals: CheckedOffer["refusals"] = [], refuse = (code: RefusalCode, line: string) => { refusals.push({ code, line }); };
  const money = (minor: number) => say.money(minor, menu.live?.currency ?? "EGP"), names = (ids: readonly string[]) => ids.map((id) => nameOf(menu, id));
  if (!plan.features.offers) refuse("not_in_plan", say.refused.not_in_plan);
  if (!menu.live) refuse("not_published", say.refused.not_published);
  if (!itemIds.length) refuse("no_items", say.refused.no_items);
  if (itemIds.length > MAX_ITEMS) refuse("too_many_items", say.refused.too_many_items(MAX_ITEMS));
  if (new Set(itemIds).size !== itemIds.length) refuse("same_item_twice", say.refused.same_item_twice);

  // both copies of the menu: guests pay by the published one, and the next publish brings the stored one
  const hidden = itemIds.filter((id) => !liveItem(menu, id) || !menu.stored.get(id)?.shown), listed = itemIds.filter((id) => !hidden.includes(id));
  const unpriced = listed.filter((id) => !livePrice(liveItem(menu, id)) || !menu.stored.get(id)!.priced || !menu.stored.get(id)!.priceMinor);
  if (menu.live && hidden.length) refuse("not_shown", say.refused.not_shown(names(hidden)));
  if (unpriced.length) refuse("no_price", say.refused.no_price(names(unpriced)));
  const live = listed.filter((id) => !unpriced.includes(id)).map((id) => ({ id, price: livePrice(liveItem(menu, id))!, stored: menu.stored.get(id)!.priceMinor! }));
  for (const { id, price, stored } of live) if (price !== stored) refuse("price_waiting", say.refused.price_waiting(nameOf(menu, id), money(stored), money(price)));

  const { type, value } = discount, whole = Number.isSafeInteger(value), good = type === "percent" ? !meal && whole && value >= 1 && value <= 90 : whole && value > 0 && value <= MAX_MINOR;
  if (meal && type === "percent") refuse("meal_needs_price", say.refused.meal_needs_price);
  else if (!good) refuse(type === "percent" ? "bad_percent" : "bad_price", type === "percent" ? say.refused.bad_percent : say.refused.bad_price);
  else if (live.length && live.length === itemIds.length) {
    const before = live.reduce((sum, { price }) => sum + price, 0), after = type === "percent" ? Math.round(before * (100 - value) / 100) : value;
    if (after >= before) { if (meal) refuse("meal_not_lower", say.refused.meal_not_lower(money(before))); else refuse("not_lower", say.refused.not_lower(nameOf(menu, itemIds[0]!), money(before))); }
  }

  const timed = Number.isFinite(start) && Number.isFinite(end);
  if (!timed) refuse("bad_time", say.refused.bad_time);
  else if (end <= now) refuse("ended", say.refused.ended);
  else if (end <= start) refuse("ends_before_start", say.refused.ends_before_start);
  else {
    // the rule of domain/schedules.ts hasScheduleOverlap, which refuses it again at the write
    const clashes = others.filter((other) => other.itemIds.some((id) => itemIds.includes(id)) && Date.parse(other.startsAtUtc) < end && Date.parse(other.endsAtUtc) > start);
    if (clashes.length) refuse("overlap", say.refused.overlap(clashes.map((other) => timedOfferLine(other, menu.timeZone, ctx.now)).join("، و")));
  }
  const draft = draftOf(offer, menu);
  if (meal && (offerChoicesOverLimit(draft, [...menu.stored.values()]) || offerChoicesOverLimit(draft, menu.live?.products ?? []))) refuse("too_many_choices", say.refused.too_many_choices);

  const warnings = timed ? warningsOf(menu, itemIds, { from: localDay(new Date(start), menu.timeZone), to: localDay(new Date(end), menu.timeZone) }) : [];
  const sayable = timed && good && !hidden.length && live.length > 0, worth = sayable ? worthOf(menu, draft) : null;
  const shown: Pick<TimedOffer, "startsAtUtc" | "endsAtUtc"> | null = sayable ? { startsAtUtc: new Date(start).toISOString(), endsAtUtc: new Date(end).toISOString() } : null;
  return { refusals, warnings, timeZone: menu.timeZone, draft, print: contentPrint([draft, worth, warnings]), line: worth && shown ? timedOfferLine({ ...worth, ...shown }, menu.timeZone, ctx.now) : null };
}

const pastMidnight = ({ hours }: DealWhen) => Boolean(hours && hours[0] >= hours[1]);
/** The days it is on in the two weeks from `first`; one that runs past midnight is still on in the early hours after each of its days. */
const daysOn = (when: DealWhen, first: string) => new Set(Array.from({ length: 15 }, (_, ahead) => shiftDay(first, ahead - 1))
  .filter((day) => (!when.from || when.from <= day) && (!when.to || day <= when.to) && (!when.days || when.days.includes(weekdayOf(day)))).flatMap((day) => pastMidnight(when) ? [day, shiftDay(day, 1)] : [day]));
/** Whether both are on at the same moment of some day: after two weeks the week days only come again. Hours past midnight are taken as meeting. */
function meet(offer: DealWhen & { from: string }, deal: OrderDeal): boolean {
  if (offer.hours && deal.hours && !pastMidnight(offer) && !pastMidnight(deal) && (offer.hours[1] <= deal.hours[0] || deal.hours[1] <= offer.hours[0])) return false;
  const first = deal.from && deal.from > offer.from ? deal.from : offer.from, on = daysOn(deal, first);
  return [...daysOn(offer, first)].some((day) => on.has(day));
}

/** `when`: the first and the last day of the offer, and its week days and hours when it comes again. */
export function warningsOf(menu: OfferMenu, itemIds: readonly string[], when: DealWhen & { from: string }): CheckedOffer["warnings"] {
  const products = menu.live?.products ?? [], warnings: CheckedOffer["warnings"] = [];
  // order-pricing.ts adds a choice's own price to the offer's price, whole; a choice that is another item costs that item's price
  const priced = itemIds.filter((id) => optionGroups(products.find((product) => product.id === id)?.options).some((group) => group.values.some((choice) => {
    if (typeof choice === "string" || !("label" in choice)) return false;
    return Boolean(choice.priceMinorDelta ?? (choice.productId && livePrice(products.find((product) => product.id === choice.productId))));
  })));
  if (priced.length) warnings.push({ code: "choices", line: say.warned.choices(priced.map((id) => nameOf(menu, id))) });
  const names = new Map(products.map((product) => [product.id, typeof product.title === "string" ? product.title : product.title?.ar || product.title?.en || ""]));
  const deals = resolveDealItems(menu.live?.deals ?? [], products).filter((deal) => deal.on && meet(when, deal)
    // a meal is an entry of its own, which "buy and get" offers never count
    && (deal.kind === "order_off" || (deal.kind === "buy_get" && itemIds.length === 1 && [...deal.productIds ?? [], ...deal.freeIds ?? []].includes(itemIds[0]!))));
  if (deals.length) warnings.push({ code: "checkout", line: say.warned.checkout(deals.map((deal) => dealLine(deal, (minor) => say.money(minor, menu.live!.currency), names))) });
  return warnings;
}
