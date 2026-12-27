// Owns what is typed in a product's two number boxes, price and Ready in, which the list row and the product's page
// share: the text stays as typed, and only a usable number goes into the draft.
import { parseCatalogPriceMinor, type CatalogProduct, type Locale } from "./catalog-model";
import { prepProblem, withTypedPrep } from "../live-editor/editors/prep-time-field";
import { prepMinutesOf } from "@/workers/phase1-foundation/src/domain/prep-time";

/** What is typed; a missing entry shows the stored value. */
export type Boxes = { price?: string | undefined; prep?: string | undefined };

export const priceText = (product: CatalogProduct, boxes: Boxes | undefined): string =>
  boxes?.price ?? (product.priceMinor == null ? "" : (product.priceMinor / 100).toFixed(2));
export const prepText = (product: CatalogProduct, boxes: Boxes | undefined): string =>
  boxes?.prep ?? String(prepMinutesOf(product.details) ?? "");

export const priceBoxProblem = (boxes: Boxes | undefined, locale: Locale): string | null =>
  boxes?.price?.trim() && parseCatalogPriceMinor(boxes.price) === undefined
    ? (locale === "en" ? "Price must be at least 0, with up to two decimal places." : "يجب ألا يقل السعر عن 0 وألا يتجاوز منزلتين عشريتين.") : null;
export const prepBoxProblem = (boxes: Boxes | undefined, locale: Locale): string | null => prepProblem(boxes?.prep ?? null, locale);

/** The product change the typed price makes; null when it is not a price, so the draft keeps the number from before. */
export function typedPrice(input: string): Partial<CatalogProduct> | null {
  if (!input.trim()) return { priceMinor: null, priceVisible: false };
  const minor = parseCatalogPriceMinor(input);
  return minor === undefined ? null : { priceMinor: minor, priceVisible: true };
}
export function typedPrep(product: CatalogProduct, input: string, locale: Locale): Partial<CatalogProduct> | null {
  return prepProblem(input, locale) ? null : { details: withTypedPrep(product.details ?? {}, input) };
}
