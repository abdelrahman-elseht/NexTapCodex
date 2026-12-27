// Owns the offer control shared by the product and offers editors: None, percent off or new price, optional title and description, plus one badge,
// and (in the product editor) when the offer starts and ends.
// Excludes saving (offers-api.ts) and the catalog price itself (catalog-api.ts); converts between the form and the stored offer draft.
import { Input } from "@/apps/shared/components/ui/input";
import { pick, type Locale } from "../copy";
import { zoneWords } from "@/apps/shared/clock";
import { localInputToUtc, utcToLocalInput } from "@/apps/shared/schedule-time";
import { offerStickerTextFor, type OfferStickerText } from "@/workers/phase1-foundation/src/domain/offer-stickers";
import type { OfferBadge, OfferDraft, OfferSchedule, OfferWindow } from "./offers-api";
import { Chips, Field, Segmented } from "./controls";
import { plainDigits, readHundredths, readWhole } from "@/apps/owner/number-text";

export type OfferMode = "none" | "percent" | "price";
/** startsAt and endsAt are a local date and time as a date-time box shows them ("2026-12-14T09:00"); empty means now, and 7 days. */
/** stickerText: the words on the sticker, at most 16 letters a language; absent means the kind's own words. */
export type OfferChoice = { mode: OfferMode; amount: string; badge: OfferBadge | null; title?: string; description?: string; startsAt?: string; endsAt?: string; stickerText?: OfferStickerText };

export const NO_OFFER: OfferChoice = { mode: "none", amount: "", badge: null };

/** Reads the form choice from a stored offer; a new price is derived from the catalog price in minor units. With a
 *  `timeZone` (the page's), the boxes hold that place's clock; without one, the device's. */
export function choiceFrom(offer: OfferSchedule | null, priceMinor: number | null, timeZone?: string): OfferChoice {
  if (!offer) return NO_OFFER;
  const { discount, badge, title = "", description = "" } = offer.draft;
  const written = (utc: string | null | undefined) => timeZone ? utcToLocalInput(utc, timeZone) : localInputFrom(utc);
  const startsAt = written(offer.startsAtUtc);
  const endsAt = written(offer.endsAtUtc);
  const when = { ...(startsAt ? { startsAt } : {}), ...(endsAt ? { endsAt } : {}), ...(offer.draft.stickerText ? { stickerText: offer.draft.stickerText } : {}) };
  if (discount.type === "percent") return { mode: "percent", amount: String(discount.value), badge, title, description, ...when };
  if (discount.type === "price") return { mode: "price", amount: String(discount.value / 100), badge, title, description, ...when };
  const newPriceMinor = priceMinor === null ? 0 : Math.max(0, priceMinor - discount.value);
  return { mode: "price", amount: String(newPriceMinor / 100), badge, title, description, ...when };
}

const pad = (value: number) => String(value).padStart(2, "0");

/** A UTC instant as the device-local value of a date-time box; empty when missing. */
export function localInputFrom(utc: string | null | undefined): string {
  const date = utc ? new Date(utc) : null;
  if (!date || Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * The window to save from the form's date-time boxes. Empty boxes are left out so saveOffer keeps its defaults.
 * A start in the past means now. Throws a plain sentence when the end is not after the start.
 */
export function windowFromChoice(choice: OfferChoice, now: Date, locale: Locale, timeZone?: string): Partial<OfferWindow> {
  const read = (value: string | undefined) => {
    if (!value) return undefined;
    const time = new Date(timeZone ? localInputToUtc(value, timeZone) : value).getTime();
    if (Number.isNaN(time)) throw new Error(pick(locale, "Check the offer dates.", "راجع تواريخ العرض."));
    return time;
  };
  const start = read(choice.startsAt);
  const end = read(choice.endsAt);
  const startAt = start === undefined || start < now.getTime() ? undefined : start;
  if (end !== undefined && end <= Math.max(startAt ?? now.getTime(), now.getTime())) {
    throw new Error(pick(locale, "The offer must end after it starts and after now.", "يجب أن ينتهي العرض بعد بدايته وبعد الآن."));
  }
  return { ...(startAt !== undefined ? { startsAtUtc: new Date(startAt).toISOString() } : {}), ...(end !== undefined ? { endsAtUtc: new Date(end).toISOString() } : {}) };
}

/** Why the offer's number box cannot be used, or null. */
export function offerAmountProblem(choice: Pick<OfferChoice, "mode" | "amount">, locale: Locale): string | null {
  if (choice.mode === "percent") {
    const percent = readWhole(choice.amount);
    return typeof percent === "number" && percent >= 1 && percent <= 90 ? null : pick(locale, "Enter a whole percent from 1 to 90.", "أدخل نسبة خصم من 1 إلى 90.");
  }
  const minor = readHundredths(choice.amount);
  return typeof minor === "number" && minor > 0 && minor <= 100_000_000 ? null : pick(locale, "Enter a new price above 0.", "أدخل سعرًا جديدًا أكبر من 0.");
}

/** Builds the stored draft for an offer covering productIds (the full list; the Worker replaces the draft). Null means no offer. Throws a plain sentence when the form is invalid. */
export function draftFromChoice(choice: OfferChoice, productIds: string[], priceMinor: number | null, locale: Locale): OfferDraft | null {
  if (choice.mode === "none") return null;
  if (productIds.length < 1 || productIds.length > 50) throw new Error(pick(locale, "Choose between 1 and 50 products.", "اختر من منتج إلى 50 منتجًا."));
  const title = (choice.title ?? "").trim();
  const description = (choice.description ?? "").trim();
  if (title.length > 80) throw new Error(pick(locale, "The title can be up to 80 characters.", "العنوان حتى 80 حرفًا."));
  if (description.length > 160) throw new Error(pick(locale, "The description can be up to 160 characters.", "الوصف حتى 160 حرفًا."));
  // One language typed: the other takes the kind's own words, since a sticker carries both.
  const words = choice.stickerText && (choice.stickerText.en.trim() || choice.stickerText.ar.trim()) ? choice.stickerText : null;
  const own = offerStickerTextFor(choice.badge);
  const stickerText = words ? { en: words.en.trim() || own.en, ar: words.ar.trim() || own.ar } : null;
  const copy = { ...(title ? { title } : {}), ...(description ? { description } : {}), ...(stickerText ? { stickerText } : {}) };
  const problem = offerAmountProblem(choice, locale);
  if (problem) throw new Error(problem);
  if (choice.mode === "percent") return { productIds, discount: { type: "percent", value: readWhole(choice.amount)! }, badge: choice.badge, ...copy };
  const newPriceMinor = readHundredths(choice.amount)!;
  // One product keeps its own old price, so a new price must sit below it; several products share one fixed price.
  if (productIds.length === 1 && priceMinor !== null && newPriceMinor >= priceMinor) throw new Error(pick(locale, "The new price must be lower than the price.", "يجب أن يكون السعر الجديد أقل من السعر."));
  return { productIds, discount: { type: "price", value: newPriceMinor }, badge: choice.badge, ...copy };
}

export const OFFER_BADGES: Array<{ value: OfferBadge; en: string; ar: string }> = [
  { value: "hot", en: "Hot deal", ar: "عرض ساخن" },
  { value: "new", en: "New", ar: "جديد" },
  { value: "limited", en: "Limited time", ar: "لفترة محدودة" },
  { value: "bestseller", en: "Best seller", ar: "الأكثر مبيعًا" },
];

/** `unit` is the page currency label for the new-price field. */
export function OfferFields({ locale, unit, value, onChange, timeZone }: { locale: Locale; unit: string; value: OfferChoice; onChange: (next: OfferChoice) => void;
  /** Given, the start and end boxes show, on this place's clock (choiceFrom and windowFromChoice take the same). */
  timeZone?: string }) {
  // An empty box is told at save; what is typed is checked at once.
  const amountProblem = value.mode !== "none" && value.amount.trim() ? offerAmountProblem(value, locale) : null;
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
        <Field id="offer-amount" label={value.mode === "percent" ? pick(locale, "Percent off", "نسبة الخصم") : pick(locale, `New price for the chosen products (${unit})`, `السعر الجديد للمنتجات المختارة (${unit})`)} {...(amountProblem ? { error: amountProblem } : {})}>
          <Input id="offer-amount" inputMode="decimal" value={value.amount} aria-invalid={Boolean(amountProblem)} onChange={(event) => onChange({ ...value, amount: plainDigits(event.target.value) })} className="min-h-11" />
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
      {timeZone && value.mode !== "none" && (
        <div className="grid grid-cols-2 gap-3">
          <Field id="offer-starts" label={pick(locale, "Starts", "يبدأ")} hint={`${zoneWords(timeZone, locale)}. ${pick(locale, "Empty means now.", "فارغ يعني الآن.")}`}>
            <Input id="offer-starts" type="datetime-local" value={value.startsAt ?? ""} onChange={(event) => onChange({ ...value, startsAt: event.target.value })} className="min-h-11" />
          </Field>
          <Field id="offer-ends" label={pick(locale, "Ends", "ينتهي")} hint={`${zoneWords(timeZone, locale)}. ${pick(locale, "If empty, the offer ends after 7 days.", "إذا تركته فارغًا ينتهي العرض بعد 7 أيام.")}`}>
            <Input id="offer-ends" type="datetime-local" value={value.endsAt ?? ""} onChange={(event) => onChange({ ...value, endsAt: event.target.value })} className="min-h-11" />
          </Field>
        </div>
      )}
      {value.mode !== "none" && (
        <Chips
          label={pick(locale, "Badge", "الشارة")}
          selected={value.badge ? [value.badge] : []}
          options={OFFER_BADGES.map((badge) => ({ value: badge.value, label: pick(locale, badge.en, badge.ar) }))}
          onToggle={(badge) => onChange({ ...value, badge: value.badge === badge ? null : badge })}
        />
      )}
    </div>
  );
}
