// Owns what the Products list says about a product's offer: which offer is the product's, whether it can be changed from
// the product (a bundle belongs to the Offers editor), its words on the row, what the customer pays, and whether it still
// waits for a publish. Reads the same offer records as the page editor (../live-editor/editors/offers-api.ts).
import type { OfferSchedule } from "../live-editor/editors/offers-api";
import type { OfferChoice } from "../live-editor/editors/offer-fields";
import { isOneProductOffer } from "@/workers/phase1-foundation/src/domain/offer-kind";
import { readHundredths, readWhole } from "@/apps/owner/number-text";
import type { Locale } from "./catalog-model";

const text = (locale: Locale, en: string, ar: string) => locale === "en" ? en : ar;
export const money = (minor: number) => (minor / 100).toFixed(2);

/** The product's offer, the first one that holds it, as the page editor picks it (catalog-products-editor.tsx). */
export const offerFor = (offers: readonly OfferSchedule[], productId: string): OfferSchedule | null =>
  offers.find((offer) => offer.draft.productIds.includes(productId)) ?? null;

/** Made for this product alone with only what the product sheet can hold. Anything more was built in the Offers editor,
 *  and saving it from here would drop that, or change the other products' offer. */
export const isOwnOffer = (offer: OfferSchedule): boolean => isOneProductOffer(offer.draft);

const discounted = (offer: OfferSchedule, priceMinor: number | null) => offer.draft.discount.type === "price" ? offer.draft.discount.value
  : priceMinor === null ? null
    : offer.draft.discount.type === "percent" ? Math.round(priceMinor * (100 - offer.draft.discount.value) / 100)
      : Math.max(0, priceMinor - offer.draft.discount.value);

/** What the customer pays with the offer as typed; null while the box holds no usable number. */
export function customerPays(choice: Pick<OfferChoice, "mode" | "amount">, priceMinor: number | null): number | null {
  if (choice.mode === "price") { const minor = readHundredths(choice.amount); return typeof minor === "number" && minor > 0 ? minor : null; }
  const percent = choice.mode === "percent" ? readWhole(choice.amount) : null;
  return priceMinor !== null && typeof percent === "number" && percent >= 1 && percent <= 90 ? Math.round(priceMinor * (100 - percent) / 100) : null;
}

/** "Sun" within a week, else "12 Jan", in the device's time like the date boxes of the offer sheet. */
export function shortDay(utc: string, locale: Locale, now: number, timeZone?: string): string {
  const at = new Date(utc);
  const near = Math.abs(at.getTime() - now) < 6 * 86_400_000;
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { ...(near ? { weekday: locale === "ar" ? "long" : "short" } : { day: "numeric", month: "short" }), ...(timeZone ? { timeZone } : {}) }).format(at);
}

/** The price a product's own offer gives right now; null when none runs or it cannot be told from the product. */
export function offerPrice(offer: OfferSchedule | null, priceMinor: number | null, now = Date.now()): number | null {
  if (!offer || priceMinor === null || !isOwnOffer(offer) || (offer.startsAtUtc && Date.parse(offer.startsAtUtc) > now) || (offer.endsAtUtc && Date.parse(offer.endsAtUtc) <= now)) return null;
  return discounted(offer, priceMinor);
}

export type OfferCell = { label: string; value: string };

/** The row's Offer part: its value, and when it runs or why customers do not see it yet. */
export function offerCell(offer: OfferSchedule | null, priceMinor: number | null, locale: Locale, timeZone?: string, now = Date.now()): OfferCell {
  const name = text(locale, "Offer", "العرض");
  if (!offer) return { label: name, value: "+" };
  const later = Boolean(offer.startsAtUtc && Date.parse(offer.startsAtUtc) > now);
  const when = offer.state === "draft" ? text(locale, "not published", "غير منشور")
    : later ? text(locale, `from ${shortDay(offer.startsAtUtc!, locale, now, timeZone)}`, `من ${shortDay(offer.startsAtUtc!, locale, now, timeZone)}`)
      : offer.onPage === false ? text(locale, "not published", "غير منشور")
        : offer.endsAtUtc ? text(locale, `until ${shortDay(offer.endsAtUtc, locale, now, timeZone)}`, `حتى ${shortDay(offer.endsAtUtc, locale, now, timeZone)}`) : "";
  const pays = discounted(offer, priceMinor);
  const value = !isOwnOffer(offer) ? text(locale, "Bundle", "مجموعة")
    : offer.draft.discount.type === "percent" ? text(locale, `${offer.draft.discount.value}% off`, `خصم ${offer.draft.discount.value}%`)
      : pays === null ? text(locale, "Amount off", "خصم")
        : later ? text(locale, `New ${money(pays)}`, `الجديد ${money(pays)}`) : text(locale, `Now ${money(pays)}`, `الآن ${money(pays)}`);
  return { label: when ? `${name} · ${when}` : name, value };
}

/** Running offers customers do not see yet: they reach the page with its next publish. A later start needs none. */
export const waitingOffers = (offers: readonly OfferSchedule[], now = Date.now()): OfferSchedule[] =>
  offers.filter((offer) => offer.state === "active" && offer.onPage === false && !(offer.endsAtUtc && Date.parse(offer.endsAtUtc) <= now));
