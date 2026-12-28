// Owns what a loyalty gift takes off an order: the units it uses leave the cart's lines, the page's own amounts (order-pricing.ts orderAmounts)
// run on the rest, and the gift's amount is added to the discounts. The guest's page does the same steps (public site gift.js);
// tests/unit/gift-pricing.test.ts keeps the two equal to the minor unit. The gift counts once, on one set of units, and only when it lowers the
// total: a gift that would change nothing, or that the offers beat, is not used and stays saved. Excludes what a gift is
// (loyalty-gift.ts) and who may use it (loyalty-gift-hold.ts).
import type { MenuGift } from "./loyalty-gift";
import type { OrderDealMode } from "./order-deals";

export type GiftLine = { productId: string; priceMinor: number; qty: number };
type Applied = { deal: { kind: string }; minor: number };
export type RunAmounts = { subtotalMinor: number; serviceMinor: number; taxMinor: number; deliveryFeeMinor: number; totalMinor: number; discountMinor: number; applied: Applied[] };
/** orderAmounts over these lines, with the page's live checkout offers or with none. */
export type Run<T extends RunAmounts> = (lines: GiftLine[], offers: boolean) => T;

/** Takes the units out of the lines: what is left, and what the units came to. A line's price may be a fraction, so its share is
 * the line's rounded total less the rounded total of what stays. */
function takeUnits(lines: readonly GiftLine[], units: readonly GiftLine[]): { rest: GiftLine[]; gross: number } {
  let gross = 0;
  const rest = lines.flatMap((line) => {
    const taken = units.filter((unit) => unit === line).length;
    if (!taken) return [line];
    gross += Math.round(line.priceMinor * line.qty) - Math.round(line.priceMinor * (line.qty - taken));
    return line.qty > taken ? [{ ...line, qty: line.qty - taken }] : [];
  });
  return { rest, gross };
}

/** The units a gift uses and what they cost with it, or null when the cart does not have them. */
function used(lines: readonly GiftLine[], gift: MenuGift): { units: GiftLine[]; off: (gross: number) => number } | null {
  // one entry per unit, cheapest first (a stable order, as the guest's page sorts)
  const pool = lines.flatMap((line) => Array<GiftLine>(line.qty).fill(line)).sort((a, b) => a.priceMinor - b.priceMinor);
  if ("ids" in gift) {
    const units = gift.ids.map((id) => pool.find((unit) => unit.productId === id));
    return units.every((unit) => unit) ? { units: units as GiftLine[], off: (gross) => gross - gift.priceMinor } : null;
  }
  const { productIds = [], freeIds, buy = 0, get = 1, pct = 100 } = gift.deal;
  const of = (ids: readonly string[]) => pool.filter((unit) => ids.includes(unit.productId));
  const got = of(freeIds ?? productIds), paid = freeIds ? of(productIds) : got.slice(get);
  const free = got.slice(0, get), bought = buy ? paid.slice(-buy) : [];
  if (!free.length || bought.length < buy) return null;
  return { units: [...free, ...bought], off: () => Math.round(free.reduce((sum, unit) => sum + unit.priceMinor, 0) * pct / 100) };
}

/** The order's amounts with the gift (its amount inside discountMinor, or off the total for free delivery), `minor` the gift's own amount, and
 * `without` the same order with no gift. Null when the gift does not lower the total. */
export function withGift<T extends RunAmounts>(lines: GiftLine[], gift: MenuGift, mode: OrderDealMode, run: Run<T>): { amounts: T; minor: number; without: T } | null {
  const without = run(lines, true), base = gift.alone ? run(lines, false) : without;
  const cap = "maxMinor" in gift && gift.maxMinor !== undefined ? gift.maxMinor : Infinity;
  const deal = "deal" in gift ? gift.deal : null;
  if (deal?.modes && !deal.modes.includes(mode)) return null;
  // the gift's own minimum counts the cart before any discount
  if (deal?.minSubtotalMinor && lines.reduce((sum, line) => sum + Math.round(line.priceMinor * line.qty), 0) < deal.minSubtotalMinor) return null;
  let amounts: T, minor: number;
  if (deal?.kind === "free_delivery") {
    minor = mode === "delivery" && !base.applied.some((one) => one.deal.kind === "free_delivery") ? base.deliveryFeeMinor : 0;
    amounts = { ...base, totalMinor: base.totalMinor - minor };
  } else if (deal?.kind === "order_off") {
    // off what is left after the offers; then service and tax are worked out again on the new subtotal
    minor = Math.min(base.subtotalMinor, deal.pct ? Math.round(base.subtotalMinor * deal.pct / 100) : deal.amountMinor ?? 0, cap);
    const again = run([...lines, { productId: "", priceMinor: -(base.discountMinor + minor), qty: 1 }], false);
    const fee = base.applied.find((one) => one.deal.kind === "free_delivery")?.minor ?? 0;
    amounts = { ...again, totalMinor: again.totalMinor - fee, discountMinor: base.discountMinor + minor, applied: base.applied };
  } else {
    const use = used(lines, gift);
    if (!use) return null;
    const { rest, gross } = takeUnits(lines, use.units);
    minor = Math.min(use.off(gross), gross, cap);
    if (minor <= 0) return null;
    const left = run([...rest, { productId: "", priceMinor: gross - minor, qty: 1 }], !gift.alone);
    amounts = { ...left, discountMinor: left.discountMinor + minor };
  }
  return minor > 0 && amounts.totalMinor < without.totalMinor ? { amounts, minor, without } : null;
}
