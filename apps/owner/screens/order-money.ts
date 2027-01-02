// Owns how an order's amount is written for staff, and what was taken off an order. Its own file so that words without a
// screen (order-stamp.ts) can use it.
import type { PagerOrderPrices } from "./pager-order";

/** An amount in minor units in the order's currency, in the screen's language ("EGP 45.00"). Arabic has its own digits
 * unless `western` ("‏45.00 ج.م.‏", the cashier's open order, where staff compare it with their POS). */
export function orderMoney(minor: number, currency: string, locale: "en" | "ar", western = false): string {
  try { return new Intl.NumberFormat(locale === "ar" ? `ar-EG${western ? "-u-nu-latn" : ""}` : "en-US", { style: "currency", currency }).format(minor / 100); }
  catch { return `${(minor / 100).toFixed(2)} ${currency}`; }
}

/** Everything offers and gifts took off the order, in minor units: its lines and charges less its total (the Worker's
 * domain/order-pricing.ts PricedOrder). A gift staff put on it is in the total already (../order-gift/store.ts giftedOrder). */
export const takenOff = (prices: PagerOrderPrices | undefined): number =>
  prices ? Math.max(0, prices.subtotal + prices.service + prices.tax + prices.delivery - prices.total) : 0;

/** An amount as it is typed into a POS: "34", "34.50". */
export const plainAmount = (minor: number): string => minor % 100 ? (minor / 100).toFixed(2) : String(minor / 100);
