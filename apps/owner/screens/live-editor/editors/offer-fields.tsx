// Owns the offer control shared by the product and offers editors: None, percent off or new price, optional title and description, plus one badge.
// Excludes saving (offers-api.ts) and the catalog price itself (catalog-api.ts); converts between the form and the stored offer draft.
import { Input } from "@/apps/shared/components/ui/input";
import { pick, type Locale } from "../copy";
import type { OfferBadge, OfferDraft, OfferSchedule } from "./offers-api";
import { Chips, Field, Segmented } from "./controls";

export type OfferMode = "none" | "percent" | "price";
export type OfferChoice = { mode: OfferMode; amount: string; badge: OfferBadge | null; title?: string; description?: string };

export const NO_OFFER: OfferChoice = { mode: "none", amount: "", badge: null };

/** Reads the form choice from a stored offer; a new price is derived from the catalog price in minor units. */
export function choiceFrom(offer: OfferSchedule | null, priceMinor: number | null): OfferChoice {
  if (!offer) return NO_OFFER;
  const { discount, badge, title = "", description = "" } = offer.draft;
  if (discount.type === "percent") return { mode: "percent", amount: String(discount.value), badge, title, description };
  if (discount.type === "price") return { mode: "price", amount: String(discount.value / 100), badge, title, description };
  const newPriceMinor = priceMinor === null ? 0 : Math.max(0, priceMinor - discount.value);
  return { mode: "price", amount: String(newPriceMinor / 100), badge, title, description };
}

/** Builds the stored draft for an offer covering productIds (the full list; the Worker replaces the draft). Null means no offer. Throws a plain sentence when the form is invalid. */
export function draftFromChoice(choice: OfferChoice, productIds: string[], priceMinor: number | null, locale: Locale): OfferDraft | null {
  if (choice.mode === "none") return null;
  if (productIds.length < 1 || productIds.length > 50) throw new Error(pick(locale, "Choose between 1 and 50 products.", "اختر من منتج إلى 50 منتجًا."));
  const title = (choice.title ?? "").trim();
  const description = (choice.description ?? "").trim();
  if (title.length > 80) throw new Error(pick(locale, "The title can be up to 80 characters.", "العنوان حتى 80 حرفًا."));
  if (description.length > 160) throw new Error(pick(locale, "The description can be up to 160 characters.", "الوصف حتى 160 حرفًا."));
  const copy = { ...(title ? { title } : {}), ...(description ? { description } : {}) };
  const amount = Number(choice.amount);
  if (choice.mode === "percent") {
    if (!Number.isInteger(amount) || amount < 1 || amount > 90) throw new Error(pick(locale, "Enter a whole percent from 1 to 90.", "أدخل نسبة خصم من 1 إلى 90."));
    return { productIds, discount: { type: "percent", value: amount }, badge: choice.badge, ...copy };
  }
  const newPriceMinor = Math.round(amount * 100);
  if (!Number.isFinite(amount) || amount <= 0 || newPriceMinor > 100_000_000) throw new Error(pick(locale, "Enter a new price above 0.", "أدخل سعرًا جديدًا أكبر من 0."));
  // One product keeps its own old price, so a new price must sit below it; several products share one fixed price.
  if (productIds.length === 1 && priceMinor !== null && newPriceMinor >= priceMinor) throw new Error(pick(locale, "The new price must be lower than the price.", "يجب أن يكون السعر الجديد أقل من السعر."));
  return { productIds, discount: { type: "price", value: newPriceMinor }, badge: choice.badge, ...copy };
}

const BADGES: Array<{ value: OfferBadge; en: string; ar: string }> = [
  { value: "hot", en: "Hot deal", ar: "عرض ساخن" },
  { value: "new", en: "New", ar: "جديد" },
  { value: "limited", en: "Limited time", ar: "لفترة محدودة" },
  { value: "bestseller", en: "Best seller", ar: "الأكثر مبيعًا" },
];

export function OfferFields({ locale, value, onChange }: { locale: Locale; value: OfferChoice; onChange: (next: OfferChoice) => void }) {
  return (
    <div className="grid gap-3">
      <Segmented
        label={pick(locale, "Offer", "العرض")}
        value={value.mode}
        options={[
          { value: "none", label: pick(locale, "No offer", "بلا عرض") },
          { value: "percent", label: pick(locale, "% off", "خصم %") },
          { value: "price" as const, label: pick(locale, "New price", "سعر جديد") },
        ]}
        onChange={(mode) => onChange({ ...value, mode })}
      />
      {value.mode !== "none" && (
        <Field id="offer-amount" label={value.mode === "percent" ? pick(locale, "Percent off", "نسبة الخصم") : pick(locale, "New price for the chosen products (EGP)", "السعر الجديد للمنتجات المختارة (ج.م)")}>
          <Input id="offer-amount" inputMode="decimal" value={value.amount} onChange={(event) => onChange({ ...value, amount: event.target.value.replace(/[^\d.]/g, "") })} className="min-h-11" />
        </Field>
      )}
      {value.mode !== "none" && (
        <>
          <Field id="offer-title" label={pick(locale, "Title (optional)", "العنوان (اختياري)")}>
            <Input id="offer-title" value={value.title ?? ""} maxLength={80} onChange={(event) => onChange({ ...value, title: event.target.value })} className="min-h-11" />
          </Field>
          <Field id="offer-description" label={pick(locale, "Description (optional)", "الوصف (اختياري)")}>
            <Input id="offer-description" value={value.description ?? ""} maxLength={160} onChange={(event) => onChange({ ...value, description: event.target.value })} className="min-h-11" />
          </Field>
        </>
      )}
      {value.mode !== "none" && (
        <Chips
          label={pick(locale, "Badge", "الشارة")}
          selected={value.badge ? [value.badge] : []}
          options={BADGES.map((badge) => ({ value: badge.value, label: pick(locale, badge.en, badge.ar) }))}
          onToggle={(badge) => onChange({ ...value, badge: value.badge === badge ? null : badge })}
        />
      )}
    </div>
  );
}
