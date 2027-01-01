// Owns what a loyalty gift takes off an order: the units it uses leave the cart's lines, the page's own amounts (order-pricing.ts orderAmounts)
// run on the rest, and the gift's amount is added to the discounts. The guest's page does the same steps (public site gift.js);
// tests/unit/gift-pricing.test.ts keeps the two equal to the minor unit. The gift counts once, on one set of units, and only when it lowers the
// total: a gift that would change nothing, or that the offers beat, is not used and stays saved. In a shared cart it works on the sender's own units only
// (GiftLine.own) and never takes more than their part of what the page's offers leave (ownPart), so the friends' parts stay paid. Excludes what a gift is
// (loyalty-gift.ts) and who may use it (loyalty-gift-hold.ts).
import type { MenuGift } from "./loyalty-gift";
import type { OrderDealMode } from "./order-deals";

/** `own`: how many of the line's units are the sender's, in a shared cart; absent: all of them. */
export type GiftLine = { productId: string; priceMinor: number; qty: number; own?: number };
type Applied = { deal: { kind: string; productIds?: string[]; freeIds?: string[] }; minor: number };
export type RunAmounts = { subtotalMinor: number; serviceMinor: number; taxMinor: number; deliveryFeeMinor: number; totalMinor: number; discountMinor: number; applied: Applied[] };
/** orderAmounts over these lines, with the page's live checkout offers or with none. */
export type Run<T extends RunAmounts> = (lines: GiftLine[], offers: boolean) => T;

/** An order's own units, one number a line (the routes' `own`): as many as its lines, and never more than a line has. */
export const ownFits = (order: { items: ReadonlyArray<{ quantity: number }>; own?: number[] | undefined }): boolean =>
  !order.own || (order.own.length === order.items.length && order.own.every((count, at) => count <= order.items[at]!.quantity));
/** The order's lines with the sender's own units on each, for pricing. */
export const withOwn = <T extends object>(items: readonly T[], own: readonly number[] | undefined): Array<T & { own?: number }> =>
  items.map((item, at) => (own ? { ...item, own: own[at]! } : item));

const all = (line: GiftLine) => line.qty, mine = (line: GiftLine) => line.own ?? line.qty;
/** What some units of a line came to. Its price may be a fraction, so that is the line's rounded total less the rounded total of what stays. */
const cost = (line: GiftLine, units: number) => Math.round(line.priceMinor * line.qty) - Math.round(line.priceMinor * (line.qty - units));
const worth = (lines: readonly GiftLine[], units: (line: GiftLine) => number) => lines.reduce((sum, line) => sum + cost(line, units(line)), 0);

/** The sender's part of the subtotal the offers leave, as the guests' split of the bill counts it (site/cart-split.js shares): an offer on
 * items comes off those whose items it is about, by their price, and an order discount off what each one has. All of it when every unit is theirs. */
function ownPart(lines: readonly GiftLine[], applied: readonly Applied[]): number {
  let whole = worth(lines, all), own = worth(lines, mine);
  for (const { deal, minor } of applied) {
    if (deal.kind === "free_delivery") continue;
    const about = lines.filter((line) => [...(deal.productIds ?? []), ...(deal.freeIds ?? [])].includes(line.productId));
    own -= deal.kind === "buy_get" ? minor * worth(about, mine) / worth(about, all) : minor * own / whole;
    whole -= minor;
  }
  return Math.max(0, Math.min(whole, Math.floor(own + 1e-6)));
}

/** Takes the units out of the lines: what is left, and what the units came to. */
function takeUnits(lines: readonly GiftLine[], units: readonly GiftLine[]): { rest: GiftLine[]; gross: number } {
  let gross = 0;
  const rest = lines.flatMap((line) => {
    const taken = units.filter((unit) => unit === line).length;
    if (!taken) return [line];
    gross += cost(line, taken);
    return line.qty > taken ? [{ ...line, qty: line.qty - taken }] : [];
  });
  return { rest, gross };
}

/** The units a gift uses, the sender's own, and what they cost with it, or null when they do not have them. */
function used(lines: readonly GiftLine[], gift: MenuGift): { units: GiftLine[]; off: (gross: number) => number } | null {
  // one entry per unit, cheapest first (a stable order, as the guest's page sorts)
  const pool = lines.flatMap((line) => Array<GiftLine>(mine(line)).fill(line)).sort((a, b) => a.priceMinor - b.priceMinor);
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
  // the gift's own minimum counts the sender's items before any discount
  const gross = worth(lines, mine);
  if (deal?.minSubtotalMinor && gross < deal.minSubtotalMinor) return null;
  const own = ownPart(lines, base.applied), fee = base.applied.find((one) => one.deal.kind === "free_delivery")?.minor ?? 0;
  // an amount off what is left after the offers; then service and tax are worked out again on the new subtotal
  const moneyOff = (off: number): T => {
    const again = run([...lines, { productId: "", priceMinor: -(base.discountMinor + off), qty: 1 }], false);
    return { ...again, totalMinor: again.totalMinor - fee, discountMinor: base.discountMinor + off, applied: base.applied };
  };
  let amounts: T, minor: number;
  if (deal?.kind === "free_delivery") {
    minor = mode === "delivery" && !fee ? base.deliveryFeeMinor : 0;
    // friends share the fee: the sender's part of it goes by their part of the items
    if (gross < worth(lines, all)) minor = Math.min(own, Math.floor(minor * own / (base.subtotalMinor || 1)));
    amounts = { ...base, totalMinor: base.totalMinor - minor };
  } else if (deal?.kind === "order_off") {
    minor = Math.min(own, deal.pct ? Math.round(own * deal.pct / 100) : deal.amountMinor ?? 0, cap);
    amounts = moneyOff(minor);
  } else {
    const use = used(lines, gift);
    if (!use) return null;
    const taken = takeUnits(lines, use.units);
    minor = Math.min(use.off(taken.gross), taken.gross, cap);
    if (minor <= 0) return null;
    const left = run([...taken.rest, { productId: "", priceMinor: taken.gross - minor, qty: 1 }], !gift.alone);
    amounts = { ...left, discountMinor: left.discountMinor + minor };
    // without its units the offers may take more off the friends' items: past the sender's own part, the gift is money off that part
    if (base.subtotalMinor - left.subtotalMinor > own) amounts = moneyOff(minor = Math.min(minor, own));
  }
  return minor > 0 && amounts.totalMinor < without.totalMinor ? { amounts, minor, without } : null;
}
