import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { CATALOG_PRODUCT_LIMIT } from "../../workers/phase1-foundation/src/domain/catalog-limits";
import { validateCatalogInputForLanguage } from "../../workers/phase1-foundation/src/domain/catalog-validation";
import type { CatalogProductInput } from "../../workers/phase1-foundation/src/domain/catalog";
import { toCatalogPayload, type CatalogDraft } from "../../apps/owner/screens/catalog/catalog-model";

const product = (overrides: Partial<CatalogProductInput> = {}): CatalogProductInput => ({
  id: "p1", productCode: "coffee", title: { en: "Coffee", ar: "قهوة" }, options: [], priceMinor: 1250,
  visible: true, priceVisible: true, ...overrides,
});

describe("catalog domain", () => {
  it("keeps the owner journey's seeded product bilingual", async () => {
    const seed = await readFile("tests/fixtures/phase2/seed.sql", "utf8");
    const title = seed.match(/'synthetic-item', '([^']+)'/u)?.[1];

    expect(title).toBeDefined();
    expect(JSON.parse(title!)).toEqual({ en: "Synthetic item", ar: "منتج تجريبي" });
  });

  it("rejects duplicate product codes before persistence", async () => {
    expect(() => validateCatalogInputForLanguage({ products: [product(), product({ id: "p2" })] }, "en"))
      .toThrow(expect.objectContaining({ code: "invalid_catalog_product", status: 400 }));
  });

  it("accepts 300 products and refuses a 301st with catalog_product_limit", async () => {
    expect(CATALOG_PRODUCT_LIMIT).toBe(300);
    const products = (count: number) => Array.from({ length: count }, (_, index) => product({ id: `p${index}`, productCode: `c${index}` }));
    expect(() => validateCatalogInputForLanguage({ products: products(300) }, "en")).not.toThrow();
    expect(() => validateCatalogInputForLanguage({ products: products(301) }, "en"))
      .toThrow(expect.objectContaining({ code: "catalog_product_limit", status: 400 }));
  });

  it("rejects invalid minor-unit prices", async () => {
    expect(() => validateCatalogInputForLanguage({ products: [product({ priceMinor: 12.5 })] }, "en"))
      .toThrow(expect.objectContaining({ code: "invalid_catalog_price", status: 400 }));
  });

  it.each([
    ["en", { en: "Coffee" }, { en: "Hot drink" }, { en: "Drinks" }],
    ["ar", { ar: "قهوة" }, { ar: "مشروب ساخن" }, { ar: "مشروبات" }],
  ] as const)("accepts only the page language (%s) and permits omitted translation", (language, title, description, categoryTitle) => {
    expect(() => validateCatalogInputForLanguage({ products: [product({ title, description })], categories: [{ id: "c1", title: categoryTitle }] }, language)).not.toThrow();
  });

  it("requires the primary page language for catalog labels and descriptions", () => {
    expect(() => validateCatalogInputForLanguage({ products: [product({ title: { ar: "قهوة" } })] }, "en"))
      .toThrow(expect.objectContaining({ code: "invalid_catalog_localized_text" }));
    expect(() => validateCatalogInputForLanguage({ products: [product({ description: { ar: "مشروب" } })] }, "en"))
      .toThrow(expect.objectContaining({ code: "invalid_catalog_description" }));
  });

  it("accepts options whose page-language name and choices are filled, and rejects incomplete ones", () => {
    const option = (values: unknown[], title: Record<string, string> = { en: "Milk" }) => ({ id: "milk", title, values });
    expect(() => validateCatalogInputForLanguage({ products: [product({ options: [option([{ en: "Oat" }, "Dairy"])] })] }, "en")).not.toThrow();
    expect(() => validateCatalogInputForLanguage({ products: [product({ options: [option([{ en: "Oat" }], { ar: "حليب" })] })] }, "en"))
      .toThrow(expect.objectContaining({ code: "invalid_catalog_options" }));
    expect(() => validateCatalogInputForLanguage({ products: [product({ options: [option([{ ar: "شوفان" }])] })] }, "en"))
      .toThrow(expect.objectContaining({ code: "invalid_catalog_options" }));
    expect(() => validateCatalogInputForLanguage({ products: [product({ options: [option(["  "])] })] }, "en"))
      .toThrow(expect.objectContaining({ code: "invalid_catalog_options" }));
  });

  it("sends owner option labels in the page language only, and the payload passes the server validator", () => {
    const draft: CatalogDraft = {
      categories: [],
      products: [{ id: "p1", productCode: "P1", title: { en: "Latte", ar: "" }, priceMinor: 500, visible: true, priceVisible: true,
        options: [{ id: "milk", title: { en: "Milk", ar: " " }, values: [{ en: "Oat", ar: "" }, { en: "", ar: "" }] }] }],
    };
    const payload = toCatalogPayload(draft);
    expect(payload.products[0]!.title).toEqual({ en: "Latte" });
    expect(payload.products[0]!.options).toEqual([{ id: "milk", title: { en: "Milk" }, values: [{ en: "Oat" }] }]);
    expect(() => validateCatalogInputForLanguage({ products: payload.products as unknown as CatalogProductInput[] }, "en")).not.toThrow();
  });

  it("accepts priced and sold-out choices with single and multi selection", () => {
    const options = [
      { id: "size", title: { en: "Size" }, values: ["Small", { label: { en: "Large" }, priceMinorDelta: 125, soldOut: true }], defaultValue: "Small" },
      { id: "extras", title: { en: "Extras" }, selection: "multi", max: 2, required: false,
        values: [{ label: "Milk", priceMinorDelta: 50 }, "Sugar"] },
    ];
    expect(() => validateCatalogInputForLanguage({ products: [product({ options })] }, "en")).not.toThrow();
  });

  it("accepts a choice linked to another item, and rejects a malformed link", () => {
    const linked = (productId: unknown) => [{ id: "addons", title: { en: "Add-ons" }, values: [{ label: { en: "Fries" }, productId, priceMinorDelta: 0 }] }];
    expect(() => validateCatalogInputForLanguage({ products: [product({ options: linked("p2") })] }, "en")).not.toThrow();
    for (const bad of ["", " ", 7, "x".repeat(101)]) expect(() => validateCatalogInputForLanguage({ products: [product({ options: linked(bad) })] }, "en"))
      .toThrow(expect.objectContaining({ code: "invalid_catalog_options", status: 400 }));
  });

  it("rejects invalid option bounds and defaults with the existing error code", () => {
    for (const options of [
      [{ id: "g", title: { en: "Group" }, values: ["A"], defaultValue: "B" }],
      [{ id: "g", title: { en: "Group" }, selection: "multi", max: 2, values: ["A"] }],
      [{ id: "g", title: { en: "Group" }, values: [{ label: "A", priceMinorDelta: 100000001 }] }],
    ]) expect(() => validateCatalogInputForLanguage({ products: [product({ options })] }, "en"))
      .toThrow(expect.objectContaining({ code: "invalid_catalog_options", status: 400 }));
  });

  it("validates bounded bilingual product details and allows legacy products", () => {
    expect(() => validateCatalogInputForLanguage({ products: [product(), product({ id: "legacy", productCode: "legacy" })] }, "en"))
      .not.toThrow();
    expect(() => validateCatalogInputForLanguage({ products: [product({ details: {
      tags: [{ en: "Popular", ar: "رائج" }], facts: [{ label: { en: "Origin" }, value: { en: "Cairo" } }], includes: [{ en: "Delivery" }],
    } })] }, "en")).not.toThrow();
    expect(() => validateCatalogInputForLanguage({ products: [product({ details: { tags: Array.from({ length: 7 }, () => ({ en: "tag" })) } })] }, "en"))
      .toThrow(expect.objectContaining({ code: "invalid_catalog_details", status: 400 }));
    expect(() => validateCatalogInputForLanguage({ products: [product({ details: { tags: [{ en: "English only" }] } })] }, "ar"))
      .toThrow(expect.objectContaining({ code: "invalid_catalog_details", status: 400 }));
  });
});
