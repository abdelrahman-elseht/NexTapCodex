// Owns the lines of the last checkpoint's list ("orders-ready"): what each part of setup holds, in a few words, in both
// languages. Pure.
import { arCount, enCount } from "@/apps/shared/plural";
import type { Locale } from "../../onboarding/types";
import type { Ways } from "./arrive-model";

export function menuWords(sections: number, items: number, locale: Locale): string {
  return locale === "en" ? `${enCount(sections, "section")}, ${enCount(items, "item")}`
    : `${arCount(sections, ["قسم واحد", "قسمان", "أقسام", "قسمًا"])}، ${arCount(items, ["صنف واحد", "صنفان", "أصناف", "صنفًا"])}`;
}

/** The highest tax any way of ordering adds; 0 when tax is off. */
export function taxPercent(charges: Partial<Record<"onsite" | "delivery" | "pickup", { taxPercent?: number }>> | undefined): number {
  return Math.max(0, ...Object.values(charges ?? {}).map((way) => way?.taxPercent ?? 0));
}

export function orderWords(ways: Ways, tax: number, locale: Locale): string {
  const names = [
    ways.tables && (locale === "en" ? "table" : "طاولة"),
    ways.delivery && (locale === "en" ? "delivery" : "توصيل"),
    ways.pickup && (locale === "en" ? "pick up" : "استلام"),
  ].filter((name): name is string => Boolean(name));
  const list = locale === "en" ? names.join(", ").replace(/^./, (first) => first.toUpperCase()) : names.join(" و");
  const taxed = tax > 0 ? (locale === "en" ? `tax ${tax}%` : `ضريبة ${tax}%`) : "";
  return [list, taxed].filter(Boolean).join(" · ");
}

/** "2 offers · 8 stamps = a free coffee"; empty when there is neither. `stamps` is the card's own line, or empty. */
export function offerLine(offers: number, stamps: string, locale: Locale): string {
  const counted = !offers ? "" : locale === "en" ? enCount(offers, "offer") : arCount(offers, ["عرض واحد", "عرضان", "عروض", "عرضًا"]);
  return [counted, stamps].filter(Boolean).join(" · ");
}

/** "3 at the café, 1 helper"; "Just you for now" when nobody was added. */
export function peopleWords(staff: number, helpers: number, locale: Locale): string {
  const en = locale === "en";
  const parts = [
    staff > 0 && (en ? `${staff} at the café` : `${arCount(staff, ["شخص واحد", "شخصان", "أشخاص", "شخصًا"])} في المقهى`),
    helpers > 0 && (en ? enCount(helpers, "helper") : arCount(helpers, ["مساعد واحد", "مساعدان", "مساعدين", "مساعدًا"])),
  ].filter((part): part is string => Boolean(part));
  if (!parts.length) return en ? "Just you for now" : "أنت فقط الآن";
  return parts.join(en ? ", " : "، ");
}
