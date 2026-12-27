// Owns reading the one rating box: "" hides the rating, a number from 1 to 5 with at most one decimal is stored the way
// the page shows it ("4.8"), anything else is not a rating (null). Accepts an Arabic keyboard's digits and decimal mark.
import { plainDigits } from "@/apps/owner/number-text";

export function typedRating(input: string): string | null {
  const text = plainDigits(input).trim().replace(/[,،]/, ".");
  if (!text) return "";
  if (!/^\d(\.\d)?$/.test(text)) return null;
  const value = Number(text);
  return value >= 1 && value <= 5 ? value.toFixed(1) : null;
}
