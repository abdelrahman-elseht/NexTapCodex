// Owns how an order's amount is written for staff, and what was taken off an order. Its own file so that words without a
// screen (order-stamp.ts) can use it.
import type { PagerOrder } from "./pager-order";

/** An amount in minor units in the order's currency, in the screen's language ("EGP 45.00"). Arabic has its own digits
 * unless `western` ("‏45.00 ج.م.‏", the cashier's open order, where staff compare it with their POS). */
export function orderMoney(minor: number, currency: string, locale: "en" | "ar", western = false): string {
  try { return new Intl.NumberFormat(locale === "ar" ? `ar-EG${western ? "-u-nu-latn" : ""}` : "en-US", { style: "currency", currency }).format(minor / 100); }
  catch { return `${(minor / 100).toFixed(2)} ${currency}`; }
}

const sum = (amounts: readonly number[]) => amounts.reduce((total, one) => total + one, 0);
/** A loyalty gift's line among the offers (the Worker's domain/order-pricing.ts priceLines). */
const isGift = (line: string) => /^(?:Gift|هدية): /.test(line);

/** What offers and gifts took off the items, before service and tax, in minor units: the one discount staff type into a POS
 * that works out service and tax itself. 0 with none. Null when this copy of the order cannot give that exact figure:
 * - a gift staff put on it (`gifted`) took service and tax off the total too, and the server did not say what it took before them
 *   (`itemsOff`: an older answer, free delivery, a gift that changed the offers); without service, tax and fee the total says it;
 * - free delivery may be among the offers: it comes off the fee, not the items;
 * - a gift went back or was lost and the amounts no longer add up. */
export function posDiscount({ prices, offers = [], offerMinors = [], gifted }: Pick<PagerOrder, "prices" | "offers" | "offerMinors" | "gifted">): number | null {
  if (!prices) return null;
  const { subtotal, service, tax, delivery: fee, total } = prices, off = subtotal + service + tax + fee - total;
  if (off <= 0) return 0;
  const byStaff = gifted ? service || tax || fee ? gifted.itemsOff : gifted.off : 0;
  if (byStaff === undefined) return null;
  // friends share a free delivery gift, so its amount can be less than the fee
  if (fee && offerMinors.some((minor, at) => minor === fee || (minor < fee && isGift(offers[at] ?? "")))) return null;
  const byOffers = sum(offerMinors);
  return off === byOffers + (gifted?.off ?? 0) ? byOffers + byStaff : null;
}

/** An amount as it is typed into a POS: "34", "34.50". */
export const plainAmount = (minor: number): string => minor % 100 ? (minor / 100).toFixed(2) : String(minor / 100);
