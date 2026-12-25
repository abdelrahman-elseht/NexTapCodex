// Validates scheduled offer payloads (products, discount, badge, optional title, description and their Arabic copy, original price, sticker text, images, tags and facts, option groups) for schedules.ts; offer display math lives in schedule-effects.ts.
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { validateDetails, validateOptions } from "./catalog-validation";
import { parseOfferStickerText } from "./offer-stickers";
import { isOneProductOffer } from "./offer-kind";
import { offerChoicesOverLimit } from "./offer-options";

export async function validateOfferProducts(db: D1Database, pageId: string, draft: unknown): Promise<void> {
  const productIds = offerProductIds(draft);
  const placeholders = productIds.map(() => "?").join(", ");
  const products = await db.prepare(`SELECT id, options_json, price_minor FROM catalog_products WHERE page_id = ? AND id IN (${placeholders})`)
    .bind(pageId, ...productIds).all<{ id: string; options_json: string; price_minor: number | null }>();
  if ((products.results ?? []).length !== productIds.length) throw new DomainError("invalid_offer_products", 400);
  const page = await db.prepare("SELECT language FROM business_pages WHERE id = ?").bind(pageId).first<{ language: string | null }>();
  validateOfferDisplay(draft, page?.language === "ar" ? "ar" : "en");
  assertOrderable(draft as OfferShape, products.results ?? []);
}

type OfferShape = Parameters<typeof isOneProductOffer>[0] & { discount: { type: string }; options?: unknown[] };

/** An offer that is its own entry asks for its items' choices (schedule-effects.ts): refused when one order line cannot
 *  carry the required ones. Percent, amount-off and one item's new price sit on the item itself, so nothing is added. */
function assertOrderable(offer: OfferShape, rows: Array<{ id: string; options_json: string; price_minor: number | null }>): void {
  if (offer.discount.type !== "price" || (isOneProductOffer(offer) && typeof rows[0]?.price_minor === "number")) return;
  const products = rows.map((row) => ({ id: row.id, options: JSON.parse(row.options_json) as unknown }));
  if (offerChoicesOverLimit(offer, products)) throw new DomainError("invalid_offer_choices", 400);
}

/** A bundle's own tags, facts and option groups follow the product rules, in the page language. */
export function validateOfferDisplay(draft: unknown, language: "en" | "ar"): void {
  const offer = draft as Record<string, unknown>;
  if (offer.options !== undefined && !Array.isArray(offer.options)) throw new DomainError("invalid_offer", 400);
  try {
    if (offer.details !== undefined) validateDetails(offer.details, language);
    if (offer.options !== undefined) validateOptions(offer.options as unknown[], language);
  } catch (error) {
    if (error instanceof DomainError) throw new DomainError("invalid_offer", 400);
    throw error;
  }
}

export function offerProductIds(draft: unknown): string[] {
  if (!draft || typeof draft !== "object" || Array.isArray(draft)) throw new DomainError("invalid_offer", 400);
  const offer = draft as Record<string, unknown>;
  const productIds = offer.productIds;
  const discount = offer.discount;
  const badge = offer.badge;
  if (!discount || typeof discount !== "object" || Array.isArray(discount)) throw new DomainError("invalid_offer", 400);
  const discountRecord = discount as Record<string, unknown>;
  const value = discountRecord.value;
  const validValue = discountRecord.type === "percent" ? Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 90
    : discountRecord.type === "fixed" ? Number.isInteger(value) && Number(value) > 0
      : discountRecord.type === "price" ? Number.isInteger(value) && Number(value) > 0 && Number(value) <= 100_000_000 : false;
  if (!validValue) throw new DomainError("invalid_offer", 400);
  if (badge !== undefined && badge !== null && !["hot", "new", "limited", "bestseller", "discount", "family", "combo", "sticker"].includes(String(badge))) throw new DomainError("invalid_offer", 400);
  if (offer.imageAssetId !== undefined && (typeof offer.imageAssetId !== "string" || !offer.imageAssetId.trim())) throw new DomainError("invalid_offer", 400);
  if (offer.stickerAssetId !== undefined && (typeof offer.stickerAssetId !== "string" || !offer.stickerAssetId.trim())) throw new DomainError("invalid_offer", 400);
  // The original price is owner-entered and only a bundle (price) offer has one; it must sit above the offer price.
  if (offer.priceMinorBefore !== undefined && (discountRecord.type !== "price" || !Number.isInteger(offer.priceMinorBefore) ||
      Number(offer.priceMinorBefore) <= Number(value) || Number(offer.priceMinorBefore) > 100_000_000)) throw new DomainError("invalid_offer", 400);
  if (offer.stickerText !== undefined && !parseOfferStickerText(offer.stickerText)) throw new DomainError("invalid_offer", 400);
  if (offer.title !== undefined && (typeof offer.title !== "string" || !offer.title.trim() || offer.title.trim().length > 80)) throw new DomainError("invalid_offer", 400);
  if (offer.description !== undefined && (typeof offer.description !== "string" || offer.description.trim().length > 160)) throw new DomainError("invalid_offer", 400);
  // The Arabic copy of a bundle's title and description (optional; the page's own text shows when empty), same limits.
  if (offer.titleAr !== undefined && (typeof offer.titleAr !== "string" || !offer.titleAr.trim() || offer.titleAr.trim().length > 80)) throw new DomainError("invalid_offer", 400);
  if (offer.descriptionAr !== undefined && (typeof offer.descriptionAr !== "string" || offer.descriptionAr.trim().length > 160)) throw new DomainError("invalid_offer", 400);
  // A price offer is one fixed price over one or more products; percent and amount-off offers apply to each product.
  if (!Array.isArray(productIds) || productIds.length === 0 || productIds.length > 50 ||
      productIds.some((id) => typeof id !== "string" || !id.trim()) || new Set(productIds).size !== productIds.length) {
    throw new DomainError("invalid_offer_products", 400);
  }
  return productIds as string[];
}

/**
 * The photos an offer shows (its own photo and any photo inside its bundle groups), for the page image limit: an offer's
 * photos count like the page's other photos while the offer is saved (owner 2026-12-15). Stickers never count (owner
 * 2026-12-15): a sticker is a small badge, not a page photo.
 */
export function offerImageIds(draft: unknown): string[] {
  const ids = new Set<string>();
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) { value.forEach(visit); return; }
    if (!value || typeof value !== "object") return;
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if ((key === "imageAssetId" || key === "mediaAssetId") && typeof entry === "string" && entry.trim()) ids.add(entry.trim());
      else visit(entry);
    }
  };
  visit(draft);
  return [...ids];
}
