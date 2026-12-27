// Verifies catalog editor transformations and field-level validation without a browser.
import { describe, expect, it } from "vitest";
import { duplicateProduct, pageLanguageOfDraft, reorder, toCatalogPayload, validateCatalogDraft, validateOwnerCatalog, type CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";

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

  it("requires only the page language's title and a non-negative price", () => {
    const invalid = { ...product, title: { en: " ", ar: "" }, priceMinor: -1 };
    expect(validateCatalogDraft({ categories: [], products: [invalid] }, "en", "en")).toEqual({ "p1:title.en": "English title is required.", "p1:priceMinor": "Price must be at least 0." });
    expect(validateCatalogDraft({ categories: [], products: [invalid] }, "en", "ar")).toEqual({ "p1:title.ar": "Arabic title is required.", "p1:priceMinor": "Price must be at least 0." });
    expect(validateCatalogDraft({ categories: [], products: [invalid] }, "ar", "ar")).toMatchObject({ "p1:title.ar": "العنوان بالعربية مطلوب." });
    expect(validateCatalogDraft({ categories: [], products: [product] }, "ar", "en")).toEqual({});
  });

  it("accepts an item with only the page language's title (the other is optional, as the payload rule)", () => {
    const englishOnly = { ...product, title: { en: "Flat white" } as unknown as CatalogProduct["title"] };
    const arabicOnly = { ...product, title: { ar: "فلات وايت", en: "" } };
    expect(validateCatalogDraft({ categories: [], products: [englishOnly] }, "en", "en")).toEqual({});
    expect(validateCatalogDraft({ categories: [], products: [arabicOnly] }, "en", "ar")).toEqual({});
    // an item with only the other language's title is still refused
    expect(validateCatalogDraft({ categories: [], products: [englishOnly] }, "en", "ar")).toEqual({ "p1:title.ar": "Arabic title is required." });
    expect(toCatalogPayload({ categories: [], products: [englishOnly] }).products[0]?.title).toEqual({ en: "Flat white" });
  });

  it("without the page language, asks for at least one title and never throws on a missing one", () => {
    const englishOnly = { ...product, title: { en: "Flat white" } as unknown as CatalogProduct["title"] };
    expect(validateCatalogDraft({ categories: [], products: [englishOnly] }, "en")).toEqual({});
    expect(validateCatalogDraft({ categories: [], products: [{ ...product, title: { en: "", ar: " " } }] }, "en")).toEqual({
      "p1:title.en": "Enter a title in English or Arabic.", "p1:title.ar": "Enter a title in English or Arabic." });
  });

  it("refuses a thirteenth or an over-long \"What's included\" line with words, not counting blank ones", () => {
    const check = (includes: Array<{ en?: string }>) => validateCatalogDraft({ categories: [], products: [{ ...product, details: { includes } }] } as never, "en")["p1:includes"];
    const lines = Array.from({ length: 12 }, (_, at) => ({ en: `Line ${at}` }));
    expect(check([...lines, {}, { en: " " }])).toBeUndefined();
    expect(check([...lines, { en: "One more" }])).toBe("Up to 12 lines. Remove 1 to save.");
    expect(check([{ en: "x".repeat(80) }])).toBeUndefined();
    expect(check([{ en: "x".repeat(81) }])).toBe("Each line can be up to 80 letters.");
  });

  it("reads the page's language from its draft", () => {
    expect(pageLanguageOfDraft({ sections: [{ kind: "hero" }, { kind: "profile-view", content: { language: "ar" } }] })).toBe("ar");
    expect(pageLanguageOfDraft({ sections: [{ kind: "profile-view", content: { language: "en" } }] })).toBe("en");
    expect(pageLanguageOfDraft({ sections: [{ kind: "profile-view", content: {} }] })).toBeUndefined();
    expect(pageLanguageOfDraft(null)).toBeUndefined();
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
