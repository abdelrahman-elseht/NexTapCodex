// How Order history and Sales write money.

/** An amount with no ".00" when it is whole ("EGP 915"); `signed` puts + or - before it, for a change. */
export function money(minor: number, currency: string, locale: "en" | "ar", signed = false): string {
  const digits = minor % 100 ? 2 : 0;
  try { return new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US", { style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: digits, ...(signed ? { signDisplay: "exceptZero" as const } : {}) }).format(minor / 100); }
  catch { return `${(minor / 100).toFixed(digits)} ${currency}`; }
}

/** A sum in one or more currencies, the larger first. */
export const moneySumParts = (value: Record<string, number>): Array<[string, number]> => Object.entries(value).sort((a, b) => b[1] - a[1]);
