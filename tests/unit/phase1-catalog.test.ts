import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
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

  it("enforces the 100 product limit", async () => {
    const products = Array.from({ length: 101 }, (_, index) => product({ id: `p${index}`, productCode: `c${index}` }));
    expect(() => validateCatalogInputForLanguage({ products }, "en"))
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
});
