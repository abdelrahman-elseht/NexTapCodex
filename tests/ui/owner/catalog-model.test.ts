// Verifies catalog editor transformations and field-level validation without a browser.
import { describe, expect, it } from "vitest";
import { duplicateProduct, reorder, validateCatalogDraft, type CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";

const product: CatalogProduct = {
  id: "p1", productCode: "shirt", title: { en: "Shirt", ar: "قميص" }, options: [], priceMinor: 1250,
  visible: true, priceVisible: true, categoryIds: ["tops"], customFields: { size: "M" },
};

describe("catalog editor model", () => {
  it("reorders within bounds and preserves the original list", () => {
    const items = ["a", "b", "c"];
    expect(reorder(items, 1, -1)).toEqual(["b", "a", "c"]);
    expect(reorder(items, 0, -1)).toBe(items);
    expect(items).toEqual(["a", "b", "c"]);
  });

  it("duplicates bilingual product data with a unique code suffix", () => {
    const copy = duplicateProduct(product, new Set(["shirt-copy"]));
    expect(copy).toMatchObject({ productCode: "shirt-copy-2", title: { en: "Shirt (copy)", ar: "قميص (نسخة)" }, categoryIds: ["tops"], customFields: { size: "M" } });
    expect(copy.id).not.toBe(product.id);
    expect(copy.categoryIds).not.toBe(product.categoryIds);
  });

  it("validates both required title translations and non-negative prices", () => {
    const invalid = { ...product, title: { en: " ", ar: "" }, priceMinor: -1 };
    expect(validateCatalogDraft({ categories: [], products: [invalid] }, "en")).toEqual({
      "p1:title.en": "English title is required.", "p1:title.ar": "Arabic title is required.", "p1:priceMinor": "Price must be at least 0.",
    });
    expect(validateCatalogDraft({ categories: [], products: [product] }, "ar")).toEqual({});
  });
});
