// Owns catalog input validation against a page's primary language; persistence stays in catalog.ts.
import { CATALOG_DESCRIPTION_MAX_LENGTH, CATALOG_PRODUCT_LIMIT, CATALOG_STATUS_LABEL_MAX_LENGTH, CATALOG_TITLE_MAX_LENGTH } from "./catalog-limits";
import { DomainError } from "./errors";
import { MEDIA_ASSET_ID_MAX_LENGTH } from "./media-slots";
import { MORE_PRODUCT_PHOTOS } from "./catalog-limits";
import { validateSizeChart } from "./size-chart";
import { validateMenuTimes, type MenuTime } from "./menu-times";
import type { CatalogCategoryInput, CatalogProductInput } from "./catalog";

/** A catalog holds at most CATALOG_PRODUCT_LIMIT products. Routes call this on the raw body before their schema, so one product over answers
 *  catalog_product_limit (which the owner editor explains) and not the schema's generic invalid_request. */
export function assertCatalogProductCount(count: number): void {
  if (count > CATALOG_PRODUCT_LIMIT) throw new DomainError("catalog_product_limit", 400);
}

export function validateCatalogInputForLanguage(
  input: { products: CatalogProductInput[]; categories?: CatalogCategoryInput[]; menuTimes?: MenuTime[] }, language: "en" | "ar",
): void {
  const products = input.products;
  const categories = input.categories ?? [];
  assertCatalogProductCount(products.length);
  // which section and item follows which time is checked against the stored times (menu-times.ts savedMenuTimes)
  if (input.menuTimes !== undefined) validateMenuTimes(input.menuTimes, language);
  const ids = new Set<string>();
  const codes = new Set<string>();
  const categoryIds = new Set<string>();
  for (const category of categories) {
    if (!category.id.trim() || categoryIds.has(category.id)) throw new DomainError("invalid_catalog_category", 400);
    validateCatalogTitle(category.title, language);
    if (category.imageAssetId !== undefined && category.imageAssetId !== null &&
      (typeof category.imageAssetId !== "string" || !category.imageAssetId.trim() || category.imageAssetId.length > MEDIA_ASSET_ID_MAX_LENGTH)) {
      throw new DomainError("invalid_catalog_media", 400);
    }
    categoryIds.add(category.id);
  }
  for (const product of products) {
    if (!product.id.trim() || !product.productCode.trim() || ids.has(product.id) || codes.has(product.productCode)) {
      throw new DomainError("invalid_catalog_product", 400);
    }
    if (product.priceMinor !== null && (!Number.isSafeInteger(product.priceMinor) || product.priceMinor < 0)) {
      throw new DomainError("invalid_catalog_price", 400);
    }
    validateCatalogTitle(product.title, language);
    if (product.description !== undefined) validateCatalogDescription(product.description, language);
    validateOptions(product.options, language);
    validateDetails(product.details, language);
    validateStatusLabels(product.statusLabels ?? {});
    if (product.imageAssetId !== undefined && product.imageAssetId !== null && !product.imageAssetId.trim()) {
      throw new DomainError("invalid_catalog_media", 400);
    }
    const productCategories = product.categoryIds ?? [];
    if (new Set(productCategories).size !== productCategories.length || productCategories.some((categoryId) => !categoryIds.has(categoryId))) {
      throw new DomainError("invalid_catalog_category", 400);
    }
    ids.add(product.id);
    codes.add(product.productCode);
  }
}

/** A product or category title: the page's language is required, the other is optional, each non-blank and within 200 characters. Throws `invalid_catalog_localized_text`. */
export function validateCatalogTitle(title: Record<string, string>, language: "en" | "ar"): void {
  validateLocalized(title, language, "invalid_catalog_localized_text", CATALOG_TITLE_MAX_LENGTH);
}

/** A product description: only en and ar keys, the page's language present when any is, each non-blank and within 2000 characters. Throws `invalid_catalog_description`. */
export function validateCatalogDescription(description: Record<string, string>, language: "en" | "ar"): void {
  if (Object.keys(description).some((key) => key !== "en" && key !== "ar") ||
    Object.keys(description).length > 0 && !description[language]?.trim() ||
    Object.values(description).some((text) => typeof text !== "string" || !text.trim() || text.length > CATALOG_DESCRIPTION_MAX_LENGTH)) {
    throw new DomainError("invalid_catalog_description", 400);
  }
}

function validateLocalized(value: Record<string, string>, language: "en" | "ar", code: string, maxLength: number): void {
  if (!value[language]?.trim() || Object.keys(value).some((key) => key !== "en" && key !== "ar") ||
      Object.values(value).some((text) => typeof text !== "string" || !text.trim() || text.length > maxLength)) {
    throw new DomainError(code, 400);
  }
}

function validateStatusLabels(labels: Record<string, string>): void {
  if (Object.keys(labels).length !== 0 && Object.keys(labels).length !== 2) throw new DomainError("invalid_catalog_status_labels", 400);
  for (const [language, label] of Object.entries(labels)) {
    if ((language !== "en" && language !== "ar") || !label.trim() || label.length > CATALOG_STATUS_LABEL_MAX_LENGTH) {
      throw new DomainError("invalid_catalog_status_labels", 400);
    }
  }
}

/** The database refuses a product whose option groups are over 8192 bytes of JSON (catalog_products.options_json CHECK); AI suggestions are checked against it before they are offered. */
export const CATALOG_OPTIONS_MAX_BYTES = 8192;
export const catalogOptionsBytes = (options: unknown[]): number => new TextEncoder().encode(JSON.stringify(options)).byteLength;

export function validateOptions(options: unknown[], language: "en" | "ar"): void {
  if (options.length > 100) throw new DomainError("invalid_catalog_options", 400);
  for (const option of options) {
    if (!option || typeof option !== "object" || Array.isArray(option)) throw new DomainError("invalid_catalog_options", 400);
    const record = option as Record<string, unknown>;
    if (typeof record.id !== "string" || !record.id.trim() || !record.title || typeof record.title !== "object" || Array.isArray(record.title)) {
      throw new DomainError("invalid_catalog_options", 400);
    }
    validateLocalized(record.title as Record<string, string>, language, "invalid_catalog_options", 200);
    const selection = record.selection ?? "single";
    if (selection !== "single" && selection !== "multi") throw new DomainError("invalid_catalog_options", 400);
    const values = record.values ?? [];
    if (selection === "multi" && record.defaultValue !== undefined) throw new DomainError("invalid_catalog_options", 400);
    if (!Array.isArray(values) || values.length > 100 || values.length === 0 ||
      (record.defaultValue !== undefined && (typeof record.defaultValue !== "string" || !values.some((value) => optionValue(value, language) === record.defaultValue)))) {
      throw new DomainError("invalid_catalog_options", 400);
    }
    if (selection === "single" && record.max !== undefined) throw new DomainError("invalid_catalog_options", 400);
    if (selection === "multi" && (!Number.isInteger(record.max) || (record.max as number) < 1 || (record.max as number) > 20 || (record.max as number) > values.length)) {
      throw new DomainError("invalid_catalog_options", 400);
    }
    if (record.required !== undefined && typeof record.required !== "boolean") throw new DomainError("invalid_catalog_options", 400);
    for (const value of values) {
      if (typeof value === "string") {
        if (!value.trim() || value.length > 200) throw new DomainError("invalid_catalog_options", 400);
      } else if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw new DomainError("invalid_catalog_options", 400);
      } else {
        const item = value as Record<string, unknown>;
        if (Object.hasOwn(item, "label")) {
          // productId links the choice to another item of the catalog: the page shows that item's name, photo and price.
          // imageAssetId is the choice's own photo, shown in the item window when the choice is picked.
          if (Object.keys(item).some((key) => !["label", "priceMinorDelta", "soldOut", "productId", "imageAssetId"].includes(key)) ||
            (item.productId !== undefined && (typeof item.productId !== "string" || !item.productId.trim() || item.productId.length > 100)) ||
            (item.imageAssetId !== undefined && (typeof item.imageAssetId !== "string" || !item.imageAssetId.trim() || item.imageAssetId.length > MEDIA_ASSET_ID_MAX_LENGTH)) ||
            (item.priceMinorDelta !== undefined && (!Number.isInteger(item.priceMinorDelta) || (item.priceMinorDelta as number) < 0 || (item.priceMinorDelta as number) > 100000000)) ||
            (item.soldOut !== undefined && typeof item.soldOut !== "boolean")) throw new DomainError("invalid_catalog_options", 400);
          if (typeof item.label === "string") {
            if (!item.label.trim() || item.label.length > 200) throw new DomainError("invalid_catalog_options", 400);
          } else if (item.label && typeof item.label === "object" && !Array.isArray(item.label)) {
            validateLocalized(item.label as Record<string, string>, language, "invalid_catalog_options", 200);
          } else throw new DomainError("invalid_catalog_options", 400);
        } else {
          validateLocalized(value as Record<string, string>, language, "invalid_catalog_options", 200);
        }
      }
    }
  }
}

function optionValue(value: unknown, language: "en" | "ar"): string | undefined {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    if (typeof record.label === "string") return record.label;
    if (record.label && typeof record.label === "object" && !Array.isArray(record.label)) {
      const localizedLabel = (record.label as Record<string, unknown>)[language];
      if (typeof localizedLabel === "string") return localizedLabel;
    }
  }
  return undefined;
}

export function validateDetails(details: unknown, language: "en" | "ar"): void {
  if (details === undefined) return;
  if (!details || typeof details !== "object" || Array.isArray(details)) throw new DomainError("invalid_catalog_details", 400);
  const record = details as Record<string, unknown>;
  if (Object.keys(record).some((key) => !["tags", "facts", "includes", "sizeChart", "photos"].includes(key))) throw new DomainError("invalid_catalog_details", 400);
  // the item's more photos (catalog.ts ProductMorePhoto): ids only (whose they are is checked with every other catalog photo), at most MORE_PRODUCT_PHOTOS, no repeats
  if (record.photos !== undefined && (!Array.isArray(record.photos) || record.photos.length > MORE_PRODUCT_PHOTOS || new Set(record.photos.map((photo) => (photo as { imageAssetId?: unknown } | null)?.imageAssetId)).size !== record.photos.length
    || record.photos.some((photo) => !photo || typeof photo !== "object" || Array.isArray(photo) || typeof (photo as Record<string, unknown>).imageAssetId !== "string"
      || !(photo as Record<string, string>).imageAssetId!.trim() || (photo as Record<string, string>).imageAssetId!.length > MEDIA_ASSET_ID_MAX_LENGTH || Object.keys(photo).some((key) => key !== "imageAssetId" && key !== "imageContentType")
      || ((photo as Record<string, unknown>).imageContentType !== undefined && !["image/avif", "image/webp"].includes((photo as Record<string, string>).imageContentType!))))) throw new DomainError("invalid_catalog_details", 400);
  if (record.sizeChart !== undefined) validateSizeChart(record.sizeChart);
  const localized = (value: unknown, max: number): boolean => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const item = value as Record<string, unknown>;
    return Boolean(item[language] && typeof item[language] === "string" && (item[language] as string).trim() &&
      Object.keys(item).every((key) => key === "en" || key === "ar") &&
      Object.values(item).every((text) => typeof text === "string" && text.trim() && text.length <= max));
  };
  if (record.tags !== undefined && (!Array.isArray(record.tags) || record.tags.length > 6 || record.tags.some((tag) => !localized(tag, 40)))) throw new DomainError("invalid_catalog_details", 400);
  if (record.facts !== undefined && (!Array.isArray(record.facts) || record.facts.length > 6 || record.facts.some((fact) =>
    !fact || typeof fact !== "object" || Array.isArray(fact) || !localized((fact as Record<string, unknown>).label, 40) ||
    !localized((fact as Record<string, unknown>).value, 40) || Object.keys(fact).some((key) => key !== "label" && key !== "value")))) throw new DomainError("invalid_catalog_details", 400);
  if (record.includes !== undefined && (!Array.isArray(record.includes) || record.includes.length > 12 || record.includes.some((item) => !localized(item, 80)))) throw new DomainError("invalid_catalog_details", 400);
  if (new TextEncoder().encode(JSON.stringify(details)).byteLength > 16384) throw new DomainError("invalid_catalog_details", 400);
}
