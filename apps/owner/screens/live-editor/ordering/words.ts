// Owns the ordering screens' short words: order type names, amounts and each closed line's value. Excludes the sentences a
// screen says once, which stay with the screen.
import { pick, type Locale } from "../copy";
import { MODES, type Mode } from "./charges";

export const modeWord = (locale: Locale, mode: Mode, booking: boolean): string =>
  mode === "delivery" ? pick(locale, "Delivery", "التوصيل")
    : mode === "onsite" ? pick(locale, "At a table", "على الطاولة")
      : booking ? pick(locale, "Booking", "الحجز") : pick(locale, "Pick up", "الاستلام");

/** "delivery, and at a table": the types on the page, as today's answer under the question. */
export function modeList(locale: Locale, modes: readonly Mode[], booking: boolean): string {
  const words = MODES.filter((mode) => modes.includes(mode)).map((mode) => modeWord(locale, mode, booking));
  const lower = locale === "en" ? words.map((word) => word.toLowerCase()) : words;
  if (lower.length < 2) return lower[0] ?? "";
  return `${lower.slice(0, -1).join(pick(locale, ", ", "، "))}${pick(locale, ", and ", "، و")}${lower[lower.length - 1]}`;
}

export const money = (minor: number, unit: string) => `${(minor / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })} ${unit}`;
