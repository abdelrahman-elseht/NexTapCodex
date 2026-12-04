import { describe, expect, it } from "vitest";
import { saveCatalog, type CatalogProductInput } from "../../workers/phase1-foundation/src/domain/catalog";

const product = (overrides: Partial<CatalogProductInput> = {}): CatalogProductInput => ({
  id: "p1", productCode: "coffee", title: { en: "Coffee", ar: "قهوة" }, options: [], priceMinor: 1250,
  visible: true, priceVisible: true, ...overrides,
});

describe("catalog domain", () => {
  it("rejects duplicate product codes before persistence", async () => {
    await expect(saveCatalog({} as never, {
      businessId: "b1", pageId: "pg1", expectedRevision: 1, updatedAt: "2026-01-01T00:00:00Z",
      products: [product(), product({ id: "p2" })],
    })).rejects.toMatchObject({ code: "invalid_catalog_product", status: 400 });
  });

  it("enforces the 100 product limit", async () => {
    const products = Array.from({ length: 101 }, (_, index) => product({ id: `p${index}`, productCode: `c${index}` }));
    await expect(saveCatalog({} as never, {
      businessId: "b1", pageId: "pg1", expectedRevision: 1, updatedAt: "2026-01-01T00:00:00Z", products,
    })).rejects.toMatchObject({ code: "catalog_product_limit", status: 400 });
  });

  it("rejects invalid minor-unit prices", async () => {
    await expect(saveCatalog({} as never, {
      businessId: "b1", pageId: "pg1", expectedRevision: 1, updatedAt: "2026-01-01T00:00:00Z",
      products: [product({ priceMinor: 12.5 })],
    })).rejects.toMatchObject({ code: "invalid_catalog_price", status: 400 });
  });
});
