// The one rule for the owner app's number boxes. While typing, a box keeps what was typed: digits of an Arabic (٠-٩) or
// Persian (۰-۹) keyboard become 0-9, ٫ becomes a dot and ٬ before three digits becomes a comma (plainDigits), and no other
// character is dropped (plainBox does the same to a box in place, keeping the cursor). The text becomes
// a number only when it is read: "12.50", "12,50" and "12،50" are 12.5; "1,250" and "1٬250" are 1250; "1,250.50" is
// 1250.5. Text that is not clearly one number reads as undefined, so the box shows its own error: never a different
// number, and never the empty value that means "none".
export const plainDigits = (value: string) =>
  value
    // direction marks that come along with a paste from a chat
    .replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/٫/g, ".")
    .replace(/٬(?=\d{3}(?!\d))/g, ",");

/** What a box being typed in should now hold, written into it at once with the cursor left where it was: a controlled box
 *  whose value is set later jumps the cursor to the end. */
export function plainBox(box: Pick<HTMLInputElement, "value" | "selectionStart" | "selectionEnd" | "setSelectionRange">): string {
  const typed = box.value, plain = plainDigits(typed);
  if (plain === typed) return plain;
  const start = box.selectionStart, end = box.selectionEnd;
  box.value = plain;
  // Only a box with a cursor has places to keep.
  if (typeof start === "number" && typeof end === "number") box.setSelectionRange(plainDigits(typed.slice(0, start)).length, plainDigits(typed.slice(0, end)).length);
  return plain;
}

/** The typed number written plainly ("1250.5"), "" for an empty box, undefined when it is not clearly one number. */
function plainNumber(input: string): string | undefined {
  // one comma with one or two digits after it is a decimal comma: "12,50"
  const text = plainDigits(input).trim().replace(/^(\d+)[,،](\d{1,2})$/, "$1.$2");
  if (!text) return "";
  if (!/^(?:(?:\d+|[1-9]\d{0,2}(?:[,،٬]\d{3})+)(?:\.\d*)?|\.\d+)$/.test(text)) return undefined;
  return text.replace(/[,،٬]/g, "");
}

/** A money or percent box in hundredths (minor units); null when empty, undefined when not a number with at most two decimals. */
export function readHundredths(input: string): number | null | undefined {
  const plain = plainNumber(input);
  if (!plain) return plain === "" ? null : undefined;
  const [whole, fraction = ""] = plain.split(".");
  if (fraction.length > 2) return undefined;
  const value = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(value) ? value : undefined;
}

/** A whole-number box (minutes, counts); null when empty, undefined for anything else, decimals included. */
export function readWhole(input: string): number | null | undefined {
  const plain = plainNumber(input);
  if (!plain) return plain === "" ? null : undefined;
  const value = Number(plain);
  return !plain.includes(".") && Number.isSafeInteger(value) ? value : undefined;
}

/** A free number (an owner's own number field): any decimals, and it may be below zero. */
export function readDecimal(input: string): number | null | undefined {
  const text = plainDigits(input).trim();
  const below = text.startsWith("-");
  const plain = plainNumber(below ? text.slice(1) : text);
  if (!plain) return plain === "" && !below ? null : undefined;
  const value = Number(plain);
  return Number.isFinite(value) ? (below ? -value : value) : undefined;
}

export const priceHint = (locale: "en" | "ar") => locale === "en" ? "Enter a price such as 150 or 12.50." : "أدخل سعرًا مثل 150 أو 12.50.";
/** A price box's own error: something is typed that is not a clear amount. An empty box is not an error here. */
export const priceProblem = (input: string, locale: "en" | "ar"): string | null => readHundredths(input) === undefined ? priceHint(locale) : null;
