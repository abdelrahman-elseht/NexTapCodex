// Owns the examples of the setup's "offers" screen: the money line under each offer and the guest's bill for one example
// order, both worked out by the order's own money math. Excludes the offers themselves (offers-model.ts) and drawing.
import { dealLabel, resolveDealItems, type OrderDeal, type OrderDealMode } from "@/workers/phase1-foundation/src/domain/order-deals";
import { orderAmounts } from "@/workers/phase1-foundation/src/domain/order-pricing";
import type { OrderCharges } from "@/workers/phase1-foundation/src/domain/order-charges";
import type { DealDraft } from "../../live-editor/editors/order-deal-builder";
import type { Menu } from "../../live-editor/checkout-offers/offer-model";
import type { ProfileModel } from "../../live-editor/profile-model";
import type { Summary } from "./checkout-picture";
import { say, type Lang } from "./menu-model";
import { amount, nameIn, priced, toDeal, type Delivery, type Words } from "./offers-model";

/** Today's and the week's limits aside, so an example counts whatever the day and the order type. */
function anyTime(deal: OrderDeal): OrderDeal {
  const plain: OrderDeal = { ...deal, on: true };
  for (const key of ["from", "to", "days", "hours", "modes"] as const) delete plain[key];
  return plain;
}

export type Line = { productId: string; priceMinor: number; qty: number };
const FOOD = "food";

/** An example order that gets every one of these offers: what they ask for, a little more, and up to their minimum. */
export function exampleLines(deals: readonly OrderDeal[], menu: Menu): Line[] {
  const items = priced(menu);
  const need = Math.max(0, ...deals.map((deal) => deal.minSubtotalMinor ?? 0));
  if (!items.length) return [{ productId: FOOD, priceMinor: Math.max(need, 20000) + 12000, qty: 1 }];
  const lines: Line[] = [];
  const add = (id: string, qty: number) => {
    const line = lines.find((entry) => entry.productId === id);
    if (line) line.qty += qty;
    else lines.push({ productId: id, priceMinor: items.find((item) => item.id === id)!.priceMinor!, qty });
  };
  const itemDeals = resolveDealItems(deals.filter((deal) => deal.kind === "buy_get").map(anyTime), menu.products);
  for (const deal of itemDeals) {
    const bought = items.find((item) => deal.productIds?.includes(item.id));
    if (!bought) continue;
    const given = deal.freeIds && items.find((item) => deal.freeIds!.includes(item.id));
    if (given) { add(bought.id, deal.buy || 1); add(given.id, deal.get || 1); }
    else add(bought.id, (deal.buy ?? 0) + (deal.get ?? 0) || 1);
  }
  // other things, from another section first, so it reads as a real order
  const first = items.find((item) => item.id === lines[0]?.productId) ?? items[0]!;
  if (!lines.length) add(first.id, 1);
  const others = items.filter((item) => !lines.some((line) => line.productId === item.id));
  others.sort((a, b) => Number(a.categoryIds?.[0] === first.categoryIds?.[0]) - Number(b.categoryIds?.[0] === first.categoryIds?.[0]));
  for (const item of others.slice(0, itemDeals.length ? 1 : 2)) add(item.id, 1);
  const pool = others.length ? others : items;
  const after = () => orderAmounts(lines, { charges: null, deals: itemDeals, best: false }, "dine_in", () => true).subtotalMinor;
  for (let more = 0; more < 40 && after() < need; more += 1) add(pool[more % pool.length]!.id, 1);
  return lines;
}

/** "3 × Flat white: 285 becomes 190": the one line under each offer. */
export function exampleLine(draft: DealDraft, words: Words, delivery: Delivery, lang: Lang): string {
  const becomes = (what: string, before: number, after: number) => say({ en: `${what}: ${amount(before)} becomes ${amount(after)}`, ar: `${what}: ${amount(before)} تصبح ${amount(after)}` }, lang);
  const deal = toDeal(draft, words, lang, lang);
  if (typeof deal === "string") return deal;
  if (deal.kind === "free_delivery") {
    const fee = delivery.feeMinor || 2000;
    return say({ en: `Delivery of ${amount(fee)} becomes free`, ar: `التوصيل ${amount(fee)} يصبح مجانًا` }, lang);
  }
  if (deal.kind === "order_off") {
    const order = Math.round((Math.max(deal.minSubtotalMinor ?? 0, 20000, (deal.amountMinor ?? 0) * 2) * 1.6) / 1000) * 1000;
    const result = orderAmounts([{ productId: FOOD, priceMinor: order, qty: 1 }], { charges: null, deals: [anyTime(deal)], best: false }, "dine_in", () => true);
    return say({ en: `An order of ${amount(order)} becomes ${amount(result.totalMinor)}`, ar: `طلب ${amount(order)} يصبح ${amount(result.totalMinor)}` }, lang);
  }
  const resolved = resolveDealItems([anyTime(deal)], words.menu.products)[0];
  const items = priced(words.menu);
  const bought = items.find((item) => resolved?.productIds?.includes(item.id));
  if (!resolved || !bought) return say({ en: "No priced item to give it on yet", ar: "لا يوجد صنف له سعر يعمل عليه العرض" }, lang);
  const given = resolved.freeIds && items.find((item) => resolved.freeIds!.includes(item.id));
  const lines: Line[] = given
    ? [{ productId: bought.id, priceMinor: bought.priceMinor!, qty: resolved.buy || 1 }, { productId: given.id, priceMinor: given.priceMinor!, qty: resolved.get || 1 }]
    : [{ productId: bought.id, priceMinor: bought.priceMinor!, qty: (resolved.buy ?? 0) + (resolved.get ?? 0) || 1 }];
  // the minimum is left out of this small example
  const plain: OrderDeal = { ...resolved };
  delete plain.minSubtotalMinor;
  delete plain.minAfterOffers;
  const result = orderAmounts(lines, { charges: null, deals: [plain], best: false }, "dine_in", () => true);
  const gross = lines.reduce((sum, line) => sum + line.priceMinor * line.qty, 0);
  const what = lines.map((line) => {
    const name = nameIn(items.find((item) => item.id === line.productId)!.name, lang);
    return line.qty > 1 ? `${line.qty} × ${name}` : name;
  }).join(" + ");
  return becomes(what, gross, result.totalMinor);
}

/** The guest's bill for one example order with these offers, as the cart would work it out. */
export function billOf(deals: readonly OrderDeal[], best: boolean, model: ProfileModel, menu: Menu, lang: Lang, unit: string): Summary & {
  /** What two or more whole-order offers take off together, each from what is left; null when fewer apply. */
  together: string | null;
} {
  const delivery = deals.some((deal) => deal.kind === "free_delivery");
  const modes = model.orderModes;
  const mode: OrderDealMode = delivery ? "delivery" : !modes?.length || modes.includes("onsite") ? "dine_in" : modes.includes("delivery") ? "delivery" : "pickup";
  const lines = exampleLines(deals, menu);
  const charges = (model.orderCharges as OrderCharges | undefined) ?? null;
  const resolved = resolveDealItems(deals.map(anyTime), menu.products);
  const result = orderAmounts(lines, { charges, deals: resolved, best }, mode, () => true);
  const money = (minor: number) => `${(minor / 100).toFixed(2)} ${unit}`;
  const offers = (freeDelivery: boolean) => result.applied.filter((entry) => (entry.deal.kind === "free_delivery") === freeDelivery)
    .map((entry) => ({ label: dealLabel(entry.deal, lang), value: `-${money(entry.minor)}` }));
  const percent = charges?.[mode === "dine_in" ? "onsite" : mode]?.taxPercent;
  const whole = result.applied.filter((entry) => entry.deal.kind === "order_off");
  return {
    together: whole.length > 1 ? money(whole.reduce((sum, entry) => sum + entry.minor, 0)) : null,
    lines: lines.map((line) => {
      const item = menu.products.find((entry) => entry.id === line.productId);
      return { name: item ? nameIn(item.name, lang) : say({ en: "Food", ar: "المأكولات" }, lang), qty: line.qty, value: money(line.priceMinor * line.qty) };
    }),
    rows: [
      ...offers(false),
      ...(result.serviceMinor ? [{ label: say({ en: "Service fees", ar: "رسوم الخدمة" }, lang), value: money(result.serviceMinor) }] : []),
      ...(result.taxMinor ? [{ label: say({ en: "Taxes", ar: "الضرائب" }, lang), value: money(result.taxMinor), note: percent ? `(${percent}%)` : undefined }] : []),
      ...(mode === "delivery" && result.deliveryFeeMinor ? [{ label: say({ en: "Delivery Fees", ar: "رسوم التوصيل" }, lang), value: money(result.deliveryFeeMinor) }] : []),
      ...offers(true),
    ],
    total: money(result.totalMinor),
  };
}
