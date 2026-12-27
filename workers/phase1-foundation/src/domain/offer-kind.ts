// Owns which offers are one product's own, set from the product itself, and which are bundles built in the Offers editor.
// The Worker (schedule-effects.ts) prices by it and the owner's Products list (offer-view.ts) shows by it, so what the
// owner reads is what the customer pays. Pure: the owner app imports it.

/** Only what a product's offer form holds: one product and none of a bundle's own content. A field added to that form
 *  has to leave this list, or its offers turn into bundles. The sticker's words are one of its fields; a sticker picture
 *  of the owner's own is not yet. */
export function isOneProductOffer(offer: {
  productIds: readonly string[]; titleAr?: string | undefined; descriptionAr?: string | undefined; priceMinorBefore?: number | undefined;
  stickerAssetId?: string | undefined; imageAssetId?: string | undefined; details?: unknown; options?: readonly unknown[] | undefined;
}): boolean {
  return offer.productIds.length === 1 && !offer.titleAr && !offer.descriptionAr && offer.priceMinorBefore === undefined
    && !offer.stickerAssetId && !offer.imageAssetId && !offer.details && !offer.options?.length;
}
