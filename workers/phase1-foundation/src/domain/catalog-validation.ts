// Owns catalog input validation against a page's primary language; persistence stays in catalog.ts.
import { DomainError } from "./errors";
import type { CatalogCategoryInput, CatalogProductInput } from "./catalog";

export function validateCatalogInputForLanguage(
  input: { products: CatalogProductInput[]; categories?: CatalogCategoryInput[] }, language: "en" | "ar",
): void {
  const products = input.products;
  const categories = input.categories ?? [];
  if (products.length > 100) throw new DomainError("catalog_product_limit", 400);
  const ids = new Set<string>();
  const codes = new Set<string>();
  const categoryIds = new Set<string>();
  for (const category of categories) {
    if (!category.id.trim() || categoryIds.has(category.id)) throw new DomainError("invalid_catalog_category", 400);
    validateLocalized(category.title, language, "invalid_catalog_localized_text", 200);
    categoryIds.add(category.id);
  }
  for (const product of products) {
    if (!product.id.trim() || !product.productCode.trim() || ids.has(product.id) || codes.has(product.productCode)) {
      throw new DomainError("invalid_catalog_product", 400);
    }
    if (product.priceMinor !== null && (!Number.isSafeInteger(product.priceMinor) || product.priceMinor < 0)) {
      throw new DomainError("invalid_catalog_price", 400);
    }
    validateLocalized(product.title, language, "invalid_catalog_localized_text", 200);
    if (product.description !== undefined && (Object.keys(product.description).some((key) => key !== "en" && key !== "ar") ||
      Object.keys(product.description).length > 0 && !product.description[language]?.trim() ||
      Object.values(product.description).some((description) => typeof description !== "string" || !description.trim() || description.length > 2000))) {
      throw new DomainError("invalid_catalog_description", 400);
    }
    validateOptions(product.options, language);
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

function validateLocalized(value: Record<string, string>, language: "en" | "ar", code: string, maxLength: number): void {
  if (!value[language]?.trim() || Object.keys(value).some((key) => key !== "en" && key !== "ar") ||
      Object.values(value).some((text) => typeof text !== "string" || !text.trim() || text.length > maxLength)) {
    throw new DomainError(code, 400);
  }
}

function validateStatusLabels(labels: Record<string, string>): void {
  if (Object.keys(labels).length !== 0 && Object.keys(labels).length !== 2) throw new DomainError("invalid_catalog_status_labels", 400);
  for (const [language, label] of Object.entries(labels)) {
    if ((language !== "en" && language !== "ar") || !label.trim() || label.length > 40) {
      throw new DomainError("invalid_catalog_status_labels", 400);
    }
  }
}

function validateOptions(options: unknown[], language: "en" | "ar"): void {
  if (options.length > 100) throw new DomainError("invalid_catalog_options", 400);
  for (const option of options) {
    if (!option || typeof option !== "object" || Array.isArray(option)) throw new DomainError("invalid_catalog_options", 400);
    const record = option as Record<string, unknown>;
    if (typeof record.id !== "string" || !record.id.trim() || !record.title || typeof record.title !== "object" || Array.isArray(record.title)) {
      throw new DomainError("invalid_catalog_options", 400);
    }
    validateLocalized(record.title as Record<string, string>, language, "invalid_catalog_options", 200);
    if (record.values !== undefined && (!Array.isArray(record.values) || record.values.length > 100)) {
      throw new DomainError("invalid_catalog_options", 400);
    }
    for (const value of record.values ?? []) {
      // A choice is a plain string or a localized label whose page-language text is required.
      if (typeof value === "string") {
        if (!value.trim() || value.length > 200) throw new DomainError("invalid_catalog_options", 400);
      } else if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw new DomainError("invalid_catalog_options", 400);
      } else {
        validateLocalized(value as Record<string, string>, language, "invalid_catalog_options", 200);
      }
    }
  }
}
