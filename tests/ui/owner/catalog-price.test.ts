// Locks down decimal-to-minor-unit parsing used by the owner catalog form.
import { describe, expect, it } from "vitest";
import { parseCatalogPriceMinor, validateOwnerCatalog } from "../../../apps/owner/screens/catalog/catalog-model";

describe("owner catalog price input", () => {
  it("keeps a blank optional price absent", () => {
    expect(parseCatalogPriceMinor("  ")).toBeNull();
  });

  it.each([
    ["0.29", 29],
    ["0.57", 57],
    ["1.15", 115],
    ["12", 1200],
    ["12.3", 1230],
  ])("parses %s exactly to cents", (input, expected) => {
    expect(parseCatalogPriceMinor(input)).toBe(expected);
  });

  it.each(["-0.01", "1.001", "1e2", "NaN", "Infinity", "90071992547409.92"])(
    "rejects invalid price %s",
    (input) => {
      expect(parseCatalogPriceMinor(input)).toBeUndefined();
    },
  );
});

describe("owner catalog custom field validation", () => {
  const definitions = { optionGroups: [{ id: "sizes", options: [{ value: "small" }, { value: "large" }] }], customFields: [
    { fieldKey: "size", valueType: "select", required: true, optionGroupId: "sizes" },
    { fieldKey: "extras", valueType: "multi_select", required: false, optionGroupId: "sizes" },
  ] };
  const product = (customFields: Record<string, unknown>) => ({ id: "p1", customFields, categoryIds: [] });

  it("accepts configured single and multiple options", () => {
    expect(validateOwnerCatalog({ categories: [], products: [product({ size: "small", extras: ["large"] })] }, definitions, "en")).toBeNull();
  });
  it("rejects missing required fields, unknown fields, invalid options and duplicate multi-select values in both locales", () => {
    for (const customFields of [{}, { size: "small", surprise: "x" }, { size: "other" }, { size: "small", extras: ["large", "large"] }]) {
      expect(validateOwnerCatalog({ categories: [], products: [product(customFields)] }, definitions, "en")).toBeTruthy();
      expect(validateOwnerCatalog({ categories: [], products: [product(customFields)] }, definitions, "ar")).toBeTruthy();
    }
  });
  it("rejects duplicate category identifiers and references to unknown categories", () => {
    const duplicate = [{ id: "c", title: {} }, { id: "c", title: {} }];
    expect(validateOwnerCatalog({ categories: duplicate, products: [] }, definitions, "en")).toMatch(/unique/);
    expect(validateOwnerCatalog({ categories: [], products: [{ ...product({ size: "small" }), categoryIds: ["missing"] }] }, definitions, "en")).toMatch(/existing/);
  });
});
