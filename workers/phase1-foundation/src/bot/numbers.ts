// Owns reading numbers from the owner's text with patterns only (no model): Arabic-Indic and Persian digits, decimals,
// "جنيه"/"ج"/"EGP" and "%". Excludes deciding what a number is for.

const DIGIT_MAP: Record<string, string> = { "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
  "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9", "٫": ".", "،": "," };

export function westernDigits(text: string): string {
  return text.replace(/[٠-٩۰-۹٫،]/g, (char) => DIGIT_MAP[char] ?? char);
}

export interface FoundNumber { value: number; percent: boolean }

/** Every number in the text, in order (at most 5); "85" and "٨٥" read the same, "85.5" keeps its decimals. */
export function numbersIn(text: string): FoundNumber[] {
  const found: FoundNumber[] = [];
  for (const match of westernDigits(text).matchAll(/(\d{1,7}(?:\.\d{1,2})?)\s*(%|٪|في\s*الميه|في\s*المية)?/g)) {
    found.push({ value: Number(match[1]), percent: Boolean(match[2]) });
    if (found.length === 5) break;
  }
  return found;
}

/** The one price in the text in piastres (minor units), or null when there is none or more than one candidate. */
export function onePriceMinor(text: string): number | null {
  const prices = numbersIn(text).filter((number) => !number.percent);
  if (prices.length !== 1) return null;
  const minor = Math.round(prices[0]!.value * 100);
  return Number.isSafeInteger(minor) && minor > 0 && minor <= 100_000_000 ? minor : null;
}
