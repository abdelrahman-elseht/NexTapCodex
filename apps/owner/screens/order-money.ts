// Owns how an order's amount is written for staff. Its own file so that words without a screen (order-stamp.ts) can use it.

/** An amount in minor units in the order's currency, in the screen's language ("EGP 45.00", "‏45.00 ج.م.‏"). */
export function orderMoney(minor: number, currency: string, locale: "en" | "ar"): string {
  try { return new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US", { style: "currency", currency }).format(minor / 100); }
  catch { return `${(minor / 100).toFixed(2)} ${currency}`; }
}
