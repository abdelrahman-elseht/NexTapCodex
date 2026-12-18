// Verifies catalog editor transformations and field-level validation without a browser.
import { describe, expect, it } from "vitest";
import { duplicateProduct, reorder, toCatalogPayload, validateCatalogDraft, validateOwnerCatalog, type CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";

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

  it("asks for a missing Arabic title instead of throwing (items made in the page editor keep one language)", () => {
    const oneLanguage = { ...product, title: { en: "Flat white" } as unknown as CatalogProduct["title"] };
    expect(validateCatalogDraft({ categories: [], products: [oneLanguage] }, "en")).toEqual({ "p1:title.ar": "Arabic title is required." });
  });

  it("round trips new option and detail fields while preserving legacy choices unchanged", () => {
    const legacy = { id: "size", title: { en: "Size", ar: "المقاس" }, values: ["S", { en: "M", ar: "متوسط" }] };
    const extended = { id: "extras", title: { en: "Extras", ar: "إضافات" }, selection: "multi" as const, max: 2, required: true, values: [{ label: { en: "Oat", ar: "شوفان" }, priceMinorDelta: 125, soldOut: true }] };
    const details = { tags: [{ en: "Fresh", ar: "طازج" }], facts: [{ label: { en: "Origin", ar: "المصدر" }, value: { en: "Egypt", ar: "مصر" } }], includes: [{ en: "Two cups", ar: "كوبان" }] };
    const source = { categories: [], products: [{ ...product, options: [legacy, extended], details }] };
    const payload = toCatalogPayload(source);
    expect(payload.products[0]?.options).toEqual([legacy, extended]);
    expect(payload.products[0]?.details).toEqual(details);
  });

  it("rejects option and detail values beyond backend limits", () => {
    const definitions = { customFields: [], optionGroups: [] };
    expect(validateOwnerCatalog({ categories: [], products: [{ ...product, details: { tags: Array.from({ length: 7 }, () => ({ en: "x" })) } }] }, definitions, "en")).not.toBeNull();
    expect(validateOwnerCatalog({ categories: [], products: [{ ...product, options: [{ id: "x", title: { en: "Extras" }, selection: "multi", max: 21, values: [{ label: "A" }] }] }] }, definitions, "en")).not.toBeNull();
    expect(validateOwnerCatalog({ categories: [], products: [{ ...product, options: [{ id: "x", title: { en: "Extras" }, values: [{ label: "A", priceMinorDelta: 100000001 }] }] }] }, definitions, "en")).not.toBeNull();
  });
});
