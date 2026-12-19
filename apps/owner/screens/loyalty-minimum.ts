// Owns the owner app's side of the loyalty minimum (Worker: domain/loyalty-minimum.ts): the amount the owner types (in
// the page's money, up to 2 decimals) to and from minor units, and how the amount reads to staff. No currency sign: the
// program is per business and the owner types it in their page's money.
import { typedDigits } from "./counter/counter-api";

/** Same bound as the Worker (MAX_MIN_ORDER_MINOR): 1,000,000.00. */
export const MAX_MIN_ORDER_MINOR = 100_000_000;

/** Minor units from what was typed ("150", "150.5", Arabic digits too); "" is 0 (off). Null when it isn't an amount. */
export function minorFromTyped(raw: string): number | null {
  const text = typedDigits(raw).trim().replace(/[٫,]/g, ".");
  if (text === "") return 0;
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(text)) return null;
  const [whole, part = ""] = text.split(".");
  const minor = Number(whole) * 100 + Number(part.padEnd(2, "0"));
  return minor <= MAX_MIN_ORDER_MINOR ? minor : null;
}

/** The saved amount as the box shows it: "150" or "150.50"; "0" when off. */
export function typedFromMinor(minor: number): string {
  return minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2);
}

/** The amount as staff read it, in their language's digits: "150" or "١٥٠". */
export function amountText(minor: number, ar: boolean): string {
  return new Intl.NumberFormat(ar ? "ar-EG" : "en-US", { maximumFractionDigits: 2 }).format(minor / 100);
}

/** Why the Worker gave no stamp for the minimum, in staff's words; null for any other answer. */
export function minimumRefusal(error: string, body: { minimumMinor?: unknown; totalMinor?: unknown }, ar: boolean): string | null {
  const min = typeof body.minimumMinor === "number" ? amountText(body.minimumMinor, ar) : null;
  if (error === "below_minimum") {
    const total = typeof body.totalMinor === "number" ? amountText(body.totalMinor, ar) : null;
    return ar ? `الطلب ${total ?? ""} أقل من الحد الأدنى للختم (${min ?? ""})، فلا يُعطى ختم.`.replace(/\s+/g, " ")
      : `This order (${total ?? "?"}) is under the minimum for a stamp (${min ?? "?"}), so no stamp is given.`;
  }
  if (error === "minimum_confirm_required") {
    return ar ? `الختم لطلب ${min ?? ""} أو أكثر فقط. تأكد من الفاتورة قبل الختم.`.replace(/\s+/g, " ")
      : `Stamps are only for orders of ${min ?? "?"} or more. Check the bill before stamping.`;
  }
  return null;
}
