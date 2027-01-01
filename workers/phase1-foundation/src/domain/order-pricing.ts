// Owns the server's price of a guest order (owner decision 2026-12-16, about $0.36 a month at 500 cafés): each line is priced
// from the published page the guest ordered from, the checkout offers are applied on the café's clock, and staff get the
// line prices and totals. The guest's cart (public site cart-order.js amounts, catalog-data.js prices) does the same math
// on the phone; tests/unit/order-pricing.test.ts keeps the two equal. A line the page no longer offers (gone, sold out, outside its menu time, a
// choice that is not there, a required choice that is missing) is named for staff and left out of the total, so no order
// is taken without its required choices.
// Excludes the order route's checks (routes/pager.ts), the push format (pager-push.ts) and what staff screens draw.
import { dealIsLive, dealLabel, minAfterOffersLast, resolveDealItems, validateOrderDeals, type OrderDeal, type OrderDealMode } from "./order-deals";
import type { OrderCharges } from "./order-charges";
import { prepMinutesOf } from "./prep-time";
import type { SoldDetail } from "./order-records";
import { optionGroups } from "../profile-ui/site/site-data";
import { offerChoicesOverLimit } from "./offer-options";
import { withGifts, type GiftLine } from "./gift-pricing";
import type { MenuGift } from "./loyalty-gift";
import { servedAt, type MenuMoment, type MenuTime, type OffTime } from "./menu-times";

/** The published page's parts that set prices: one D1 json_extract with these paths, in this order (order-page-read.ts). */
export const PRICING_PATHS = ["$.catalog.products", "$.catalog.categories", "$.catalog.offers", "$.profile.liveOffers", "$.profile.orderCharges",
  "$.profile.orderDeals", "$.profile.orderDealsBestOnly", "$.profile.currency", "$.catalog.menuTimes"] as const;

type Text = string | { en?: string; ar?: string } | undefined;
type Choice = { label?: Text; priceMinorDelta?: number; soldOut?: boolean; productId?: string } | Text;
type Group = { title?: Text; values?: Choice[]; required?: boolean };
export type Product = { id: string; title?: Text; productCode?: string; options?: unknown; categoryIds?: string[]; priceMinor?: number | null; visible?: boolean; priceVisible?: boolean;
  offer?: LiveProductOffer; soldOutUntilUtc?: string; times?: string[]; details?: Parameters<typeof prepMinutesOf>[0] };
type LiveProductOffer = { priceMinorBefore?: number; priceMinorAfter?: number; discount?: { type: "percent" | "fixed"; value: number }; endsAtUtc: string };
type Bundle = { productIds: string[]; title?: string; priceMinor: number; endsAtUtc: string; options?: unknown[]; item?: string };
export type PricingSource = { products: Product[]; categories: Array<{ id: string; title?: Text; times?: string[] }>; offers: Bundle[]; liveOffers: { products?: Record<string, LiveProductOffer>; offers?: Bundle[] } | null;
  charges: OrderCharges | null; deals: OrderDeal[]; best: boolean; currency: string; /** The menu's times (menu-times.ts); absent or empty: everything is served all day. */ menuTimes?: MenuTime[] };
export type PricingItem = { id?: string | undefined; name: string; quantity: number; options?: string[] | undefined };
/** A guest's loyalty gift on this menu (loyalty-gift.ts giftOnMenu), its name, and in a shared cart their units of each item; absent: all. */
export type GiftForPricing = { on: MenuGift; name: string; own?: readonly number[] | undefined };
export type PricedLine = { name: string; quantity: number; options?: string[]; lineMinor?: number; problem?: "gone" | "sold_out" | "off_time" | "option";
  /** On an off_time line: the time it is served in, and when that starts next on the café's clock. */
  offTime?: OffTime;
  /** When a choice, not the item itself, is what sold out or is off: that "Group: Choice" as the request sent it. */
  soldChoice?: string;
  /** A priced line sold at an offer price (the item's own live offer, or a meal offer), so staff read that it is one. */
  offer?: true };
/** subtotalMinor: the priced lines before offers. Total = subtotal + service + tax + delivery fee - every offer's minor
 * (free delivery is an offer worth the fee). discountMinor: the item and whole-order offers, without free delivery. */
export type PricedOrder = { lines: PricedLine[]; offers: Array<{ id: string; label: string; minor: number }>; subtotalMinor: number; discountMinor: number;
  serviceMinor: number; taxMinor: number; deliveryFeeMinor: number; totalMinor: number; currency: string;
  /** The loyalty gifts on the order: what they took off, and each one asked by itself (`minors`; 0: not used; the others come first in `offers`, in their order, inside
   * discountMinor unless they are free delivery), the charges, and the same order without any. */
  gift?: { minor: number; minors: number[]; charges: ChargeSettings; without: { offers: PricedOrder["offers"]; discountMinor: number; serviceMinor: number; taxMinor: number; totalMinor: number } };
  /** For the café's sales totals only (order-records.ts): never sent to the guest or the push. */
  detail: SoldDetail };
/** The total a loyalty minimum counts: the order without any delivery fee. Not totalMinor - deliveryFeeMinor: with free
 * delivery the total already has no fee, though deliveryFeeMinor still says what it was. */
export const stampTotalMinor = (priced: Pick<PricedOrder, "subtotalMinor" | "discountMinor" | "serviceMinor" | "taxMinor">) => priced.subtotalMinor - priced.discountMinor + priced.serviceMinor + priced.taxMinor;

/** The id a loyalty gift has among an order's offers. */
export const GIFT_OFFER = "loyalty-gift";
const isArray = <T>(value: unknown): value is T[] => Array.isArray(value);
const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** The order's preparation time in minutes (owner, Dec 20: the guest's countdown): the longest "Ready in" of its items, as the kitchen
 * makes them side by side; a bundle takes its longest item. Null when no item has one. */
export function orderPrepMinutes(source: PricingSource, items: readonly Pick<PricingItem, "id">[]): number | null {
  const bundles = (source.liveOffers ? source.liveOffers.offers : source.offers) ?? [];
  const ids = new Set(items.flatMap(({ id }) => {
    const bundle = /^__bundle_offer_(\d{1,3})$/.exec(id ?? "")?.[1];
    return bundle === undefined ? [id] : bundles[Number(bundle)]?.productIds ?? [];
  }));
  return Math.max(0, ...source.products.filter((product) => ids.has(product.id)).map((product) => prepMinutesOf(product.details) ?? 0)) || null;
}

/** The pricing parts from D1's json_extract array (PRICING_PATHS), or null when the page has no catalog to price from. */
export function pricingSource(raw: string | null | undefined): PricingSource | null {
  let parts: unknown;
  try { parts = raw ? JSON.parse(raw) : null; } catch { return null; }
  if (!isArray<unknown>(parts) || !isArray<Product>(parts[0])) return null;
  const deals = isArray<OrderDeal>(parts[5]) ? parts[5] : [];
  try { validateOrderDeals(deals); } catch { return null; }
  return { products: parts[0], categories: isArray<{ id: string; title?: Text; times?: string[] }>(parts[1]) ? parts[1] : [], offers: isArray<Bundle>(parts[2]) ? parts[2] : [],
    liveOffers: isObject(parts[3]) ? parts[3] as PricingSource["liveOffers"] : null, charges: isObject(parts[4]) ? parts[4] as OrderCharges : null,
    deals, best: parts[6] === true || parts[6] === 1, currency: typeof parts[7] === "string" && /^[A-Z]{3}$/.test(parts[7]) ? parts[7] : "EGP",
    ...(isArray<MenuTime>(parts[8]) ? { menuTimes: parts[8] } : {}) };
}

/** The page language's text first, then the other language's (catalog-data.js text). */
const text = (value: Text, language: "en" | "ar", other = false): string => {
  if (typeof value === "string") return value.trim();
  const order: Array<"en" | "ar"> = (language === "ar") === !other ? ["ar", "en"] : ["en", "ar"];
  return value?.[order[0]!]?.trim() || value?.[order[1]!]?.trim() || "";
};
/** What the guest's request keeps of an option line: 60 characters (pager-request.js limit). */
// trimmed again after the cut: the order routes trim what they take, so a choice whose 60th character is a space still matches
const cut = (value: string) => Array.from(value.trim()).slice(0, 60).join("").trim();
/** What staff read for a choice the order had to cut: it ends with "…", still within 60. */
const marked = (option: string) => `${Array.from(option).slice(0, 59).join("").trimEnd()}…`;
const CHARGE_KEYS = { dine_in: "onsite", delivery: "delivery", pickup: "pickup" } as const;

export type ChargeSettings = { taxPercent?: number; servicePercent?: number; serviceFeeMinor?: number; deliveryFeeMinor?: number };
const chargesOf = (source: Pick<PricingSource, "charges">, mode: OrderDealMode): ChargeSettings => source.charges?.[CHARGE_KEYS[mode]] ?? {};
/** calculateOrderCharges of profile-cart-routing.js: service, then tax over subtotal and service, both rounded half up. */
export function charges(lines: Array<{ amountMinor: number; quantity?: number }>, settings: ChargeSettings) {
  const subtotalMinor = lines.reduce((sum, line) => sum + line.amountMinor * (line.quantity ?? 1), 0);
  const round = (amount: number) => Math.floor(amount + 0.5);
  const serviceMinor = settings.servicePercent ? round(subtotalMinor * settings.servicePercent / 100) : (settings.serviceFeeMinor ?? 0);
  const taxMinor = settings.taxPercent ? round((subtotalMinor + serviceMinor) * settings.taxPercent / 100) : 0;
  const deliveryFeeMinor = settings.deliveryFeeMinor ?? 0;
  return { subtotalMinor, serviceMinor, taxMinor, deliveryFeeMinor, totalMinor: subtotalMinor + serviceMinor + taxMinor + deliveryFeeMinor };
}

/** A priced line: priceMinor may be a fraction (a line rounded once over its qty, as the cart passes it); qty * priceMinor is rounded back. */
type Unit = { productId: string; priceMinor: number };
/**
 * cart-order.js amounts, with the offers that are live on the café's clock: item offers (buy_get) first, cheapest units
 * first, then whole-order discounts (all, or only the biggest when `best`) on the cart after item offers, then the
 * charges, then free delivery. Kept line for line with the cart so staff charge what the guest saw.
 */
export function orderAmounts(lines: Array<Unit & { qty: number }>, source: Pick<PricingSource, "charges" | "deals" | "best">, mode: OrderDealMode, live: (deal: OrderDeal) => boolean) {
  const deals = minAfterOffersLast(source.deals.filter((deal) => deal.on)).filter(live);
  const applied: Array<{ deal: OrderDeal; minor: number }> = [];
  const gross = lines.reduce((sum, line) => sum + Math.round(line.priceMinor * line.qty), 0);
  let off = 0;
  const pool: Unit[] = lines.flatMap((line) => Array<Unit>(line.qty).fill(line)).sort((a, b) => a.priceMinor - b.priceMinor);
  const units = (ids: readonly string[]) => pool.filter((unit) => ids.includes(unit.productId));
  const take = (deal: OrderDeal | undefined, minor: number) => { if (deal && minor > 0) { off += minor; applied.push({ deal, minor }); } };
  for (const deal of deals) {
    if (deal.kind !== "buy_get" || gross - (deal.minAfterOffers ? off : 0) < (deal.minSubtotalMinor || 0)) continue;
    const buy = deal.buy ?? 0, get = deal.get ?? 0;
    const got = units(deal.freeIds || deal.productIds || []), paid = deal.freeIds ? units(deal.productIds || []) : got;
    const k = Math.floor(paid.length / (deal.freeIds ? buy : buy + get)), free = got.slice(0, buy ? k * get : get || got.length);
    for (const unit of [...free, ...paid.reverse().slice(0, k * buy)]) pool.splice(pool.indexOf(unit), 1);
    // rounded once over the free units' sum, as the cart does (per unit, 20 x 20.05 at 50% came to 200.60, not 200.50)
    take(deal, Math.round(free.reduce((sum, unit) => sum + unit.priceMinor, 0) * (deal.pct || 100) / 100));
  }
  let best: [OrderDeal | undefined, number] = [undefined, 0];
  const base = gross - off;
  for (const deal of deals) {
    const rest = gross - off, minor = Math.min(rest, deal.pct ? Math.round(rest * deal.pct / 100) : deal.amountMinor ?? 0);
    if (deal.kind === "order_off" && base >= (deal.minSubtotalMinor || 0)) {
      if (source.best) { if (minor > best[1]) best = [deal, minor]; } else take(deal, minor);
    }
  }
  take(...best);
  const computed = charges([...lines.map((line) => ({ amountMinor: Math.round(line.priceMinor * line.qty) })), ...(off ? [{ amountMinor: -off }] : [])], chargesOf(source, mode));
  const fee = mode === "delivery" ? computed.deliveryFeeMinor : 0;
  const hit = deals.find((deal) => fee && deal.kind === "free_delivery" && computed.subtotalMinor >= (deal.minSubtotalMinor || 0));
  if (hit) { applied.push({ deal: hit, minor: fee }); computed.totalMinor -= fee; }
  return { ...computed, discountMinor: off, applied };
}

/** The guest's own note on an item (site/cart-order.js isNote): the line's last option, free words with no price. */
export const isItemNote = (option: string): boolean => /^(?:Note|ملاحظة): \S/.test(option);

/**
 * Prices the guest's lines from the published page, or returns null when any line has no item id (a guest page from before
 * server pricing): the route then sends the order as before, unpriced. `now` decides live product offers, bundles, sold-out
 * items and, in the café's time zone, the checkout offers.
 */
export function priceOrder(source: PricingSource, items: readonly PricingItem[], input: { mode: OrderDealMode; now: Date; timeZone: string; language: "en" | "ar";
  /** The guest's loyalty gift, or each person's in a shared cart; used only when it lowers the total. */ gift?: GiftForPricing | readonly GiftForPricing[] | null;
  /** The moment menu times are judged at; absent: now, an order for now. */ served?: MenuMoment }): PricedOrder | null {
  if (!items.length || items.some((item) => !item.id)) return null;
  const { language, now } = input;
  const at = now.getTime();
  const byId = new Map(source.products.map((product) => [product.id, product]));
  const categoryIds = new Set(source.categories.map((category) => category.id));
  const liveOffer = (product: Product) => {
    const offer = source.liveOffers ? source.liveOffers.products?.[product.id] : product.offer;
    return offer && Date.parse(offer.endsAtUtc) > at ? offer : null;
  };
  const priceOf = (product: Product) => { const after = liveOffer(product)?.priceMinorAfter; return Number.isSafeInteger(after) ? after! : product.priceMinor; };
  // catalog-data.js mapProduct price, in minor units and the same float steps: a percentage offer keeps its unrounded unit
  // (20.05 at 50% is 1002.5, a fraction lifted by a ten-millionth of itself so a half rounds up) when the after price is that
  // unit rounded; otherwise the after price
  const exactPriceOf = (product: Product) => {
    const offer = liveOffer(product), after = priceOf(product)!, before = offer && Number.isSafeInteger(offer.priceMinorBefore) ? offer.priceMinorBefore! : 0;
    const exact = before * (100 - (offer?.discount?.value ?? NaN)) / 100;   // no percentage: NaN, never equal to the after price
    return Math.round(exact) === after ? exact + exact % 1 * 1e-7 : after;
  };
  const soldOut = (product: Product) => typeof product.soldOutUntilUtc === "string" && Date.parse(product.soldOutUntilUtc) > at;
  // shown on the page (catalog-data.js: visible, priced, in a category); orderable when also not sold out today
  const shown = (product: Product | undefined): product is Product => Boolean(product) && product!.visible !== false && product!.priceVisible !== false
    && Number.isSafeInteger(priceOf(product!)) && (product!.categoryIds ?? []).some((id) => categoryIds.has(id));
  const orderable = (product: Product | undefined) => shown(product) && !soldOut(product);
  const offTimeOf = servedAt({ menuTimes: source.menuTimes ?? [], categories: source.categories }, input.timeZone, input.served ?? { at, late: true });
  const bundles = (source.liveOffers ? source.liveOffers.offers : source.offers) ?? [];
  const lines: PricedLine[] = [];
  const priced: GiftLine[] = [], pricedAt: number[] = [];
  const sold: Array<SoldDetail["lines"][number]> = [];
  for (const [place, item] of items.entries()) {
    const base = { quantity: item.quantity, ...(item.options?.length ? { options: item.options } : {}) };
    const bundleIndex = /^__bundle_offer_(\d{1,3})$/.exec(item.id!)?.[1];
    const bundle = bundleIndex === undefined ? undefined : bundles[Number(bundleIndex)];
    const product = bundle ? undefined : byId.get(item.id!);
    const members = bundle?.productIds.map((id) => byId.get(id)).filter((member): member is Product => Boolean(member)) ?? [];
    const name = bundle ? bundle.title || members.map((member) => text(member.title, language)).join(" + ") : product ? text(product.title, language) || product.productCode || item.name : item.name;
    // a meal offer is known by the items in it (its place in the menu's list can change), an item by its id
    sold.push(bundle ? { members: members.map((member) => member.id) } : product ? { id: product.id } : {});
    if (bundle ? !(Date.parse(bundle.endsAtUtc) > at) || !members.length : !shown(product)) { lines.push({ ...base, name, problem: "gone" }); continue; }
    if (bundle ? members.some(soldOut) : soldOut(product!)) { lines.push({ ...base, name, problem: "sold_out" }); continue; }
    // a meal offer is on only while every item in it is
    const off = (bundle ? members : [product!]).map(offTimeOf).find(Boolean);
    if (off) { lines.push({ ...base, name, problem: "off_time", offTime: off }); continue; }
    // each option line is "Group: Choice" in either language, cut as the guest's request cuts it
    let deltaMinor = 0;
    const optionMinors: number[] = [];
    let problem: PricedLine["problem"], soldChoice: string | undefined, offTime: OffTime | null = null;
    const labels = [...(item.options ?? [])];
    // the groups as the guest page reads them (site-data.ts optionGroups, then catalog-data.js mapGroup)
    const groups = optionGroups(bundle ? bundle.options : product!.options) as Group[];
    const chosen = new Set<Group>();
    for (const [index, option] of labels.entries()) {
      let match: { delta: number; soldOut: boolean; off: OffTime | null } | null = null;
      for (const group of groups) {
        for (const choice of group.values ?? []) {
          const record = isObject(choice) && Object.prototype.hasOwnProperty.call(choice, "label") ? choice as Exclude<Choice, Text> : null;
          const linked = typeof record?.productId === "string" ? byId.get(record.productId) : undefined;
          const linkedOk = linked ? orderable(linked) : false;
          // a choice that is another item shows that item's name (catalog-data.js linkedItem), in either language
          const names = [false, true].map((other) => `${text(group.title, language, other)}: ${(linked && text(linked.title, language, other)) || text(record ? record.label : choice as Text, language, other)}`);
          const full = names.find((candidate) => cut(candidate) === option.trim());
          if (full === undefined) continue;
          chosen.add(group);
          // two groups can read the same: the first prices the line, and both count as picked
          if (match) break;
          if (Array.from(full.trim()).length > 60) labels[index] = marked(option);
          match = { delta: record && Number.isSafeInteger(record.priceMinorDelta) ? record.priceMinorDelta! : linkedOk ? priceOf(linked!)! : 0,
            soldOut: Boolean(record) && (record!.soldOut === true || (typeof record!.productId === "string" && !linkedOk)), off: linkedOk ? offTimeOf(linked!) : null };
          break;
        }
      }
      if (!match && index === labels.length - 1 && isItemNote(option)) { optionMinors.push(0); continue; }
      if (!match) { problem = "option"; break; }
      if (match.soldOut) { problem = "sold_out"; soldChoice = option; break; }
      if (match.off) { problem = "off_time"; soldChoice = option; offTime = match.off; break; }
      deltaMinor += match.delta;
      optionMinors.push(match.delta * item.quantity);
    }
    // a required choice left open (a cart kept from before the item asked for it), or an offer on an older page whose
    // items need more choices than an order line carries, which that page could not ask for
    if (!problem && (groups.some((group) => group.required === true && !chosen.has(group))
      || (bundle && !bundle.item && offerChoicesOverLimit(bundle, source.products)))) problem = "option";
    if (problem) { lines.push({ ...base, name, problem, ...(offTime ? { offTime } : {}), ...(soldChoice ? { soldChoice } : {}) }); continue; }
    // the line rounded once, in cart.js's own float steps (lineOf, then validItems' priceMinor), so both agree to the minor unit:
    // 20 x 20.05 at 50% is 200.50, not 20 x 10.03
    const major = Math.round(((bundle ? bundle.priceMinor : exactPriceOf(product!)) / 100 + deltaMinor / 100) * item.quantity * 100) / 100;
    const unitMinor = major * 100 / item.quantity;
    const offer = bundle || Number.isSafeInteger(liveOffer(product!)?.priceMinorAfter) ? { offer: true as const } : {};
    lines.push({ ...base, ...(labels.length ? { options: labels } : {}), name, lineMinor: Math.round(unitMinor * item.quantity), ...offer });
    if (optionMinors.length) sold[sold.length - 1] = { ...sold[sold.length - 1], optionMinors };
    priced.push({ productId: item.id!, priceMinor: unitMinor, qty: item.quantity });
    pricedAt.push(place);
  }
  const gifts = [input.gift ?? []].flat().map((gift) => gift.own ? { ...gift, own: pricedAt.map((at) => gift.own![at]!) } : gift);
  const totals = priceLines(priced, source, { ...input, gift: gifts });
  return { lines, ...totals, detail: { lines: sold, offerIds: totals.offers.map(({ id }) => id) } };
}

/** What priced lines come to: the offers live at `now`, the charges, and the gift when it lowers the total. Also for a gift put on an
 * order already accepted (loyalty-gift-counter.ts), from the lines of its record, so there is one rule for both. */
export function priceLines(priced: GiftLine[], source: PricingSource, input: Parameters<typeof priceOrder>[2]): Omit<PricedOrder, "lines" | "detail"> {
  const { language, now } = input;
  // an offer on the whole menu or on categories gets its ids from the same published menu the guest page filled them from
  const offered = { ...source, deals: resolveDealItems(source.deals, source.products) };
  const run = (counted: GiftLine[], offers: boolean) => orderAmounts(counted, offers ? offered : { ...offered, deals: [] }, input.mode, (deal) => dealIsLive(deal, now, input.timeZone, input.mode));
  const gifts = [input.gift ?? []].flat();
  const given = withGifts(priced, gifts.map(({ on, own }) => ({ gift: on, own })), input.mode, run);
  const amounts = given?.amounts ?? run(priced, true);
  const labelled = (applied: typeof amounts.applied) => applied.map(({ deal, minor }) => ({ id: deal.id, label: dealLabel(deal, language), minor }));
  const offers = [...gifts.flatMap(({ name }, at) => given?.minors[at] ? [{ id: GIFT_OFFER, label: `${language === "ar" ? "هدية" : "Gift"}: ${name}`, minor: given.minors[at]! }] : []), ...labelled(amounts.applied)];
  const { without } = given ?? {};
  return { offers, ...(given && without ? { gift: { minor: given.minors.reduce((sum, minor) => sum + minor, 0), minors: given.minors, charges: chargesOf(source, input.mode), without: { offers: labelled(without.applied), discountMinor: without.discountMinor,
    serviceMinor: without.serviceMinor, taxMinor: without.taxMinor, totalMinor: without.totalMinor } } } : {}),
    subtotalMinor: amounts.subtotalMinor + amounts.discountMinor, discountMinor: amounts.discountMinor, serviceMinor: amounts.serviceMinor, taxMinor: amounts.taxMinor,
    deliveryFeeMinor: amounts.deliveryFeeMinor,
    totalMinor: amounts.totalMinor, currency: source.currency };
}
