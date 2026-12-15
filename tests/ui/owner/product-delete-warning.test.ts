// Deleting a product says what else uses it (job 7: a product named by offers and offered as a choice was deleted with no word).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import { productDeleteWarning } from "@/apps/owner/screens/live-editor/editors/catalog-products-editor";

const product = (id: string, title: string, choiceOf: string[] = []): CatalogProduct => ({
  id, title: { en: title, ar: title }, options: choiceOf.length ? [{ id: "addons", title: { en: "Add-ons" }, values: choiceOf.map((productId) => ({ label: "x", productId })) }] : [],
  priceMinor: 100, visible: true, priceVisible: true, categoryIds: ["c"],
} as unknown as CatalogProduct);

describe("productDeleteWarning", () => {
  it("names its offer, the checkout offers and the products that offer it as a choice", () => {
    const products = [product("bun", "Bun"), product("latte", "Latte", ["bun"]), product("mocha", "Mocha", ["bun"])];
    const deals = [{ productIds: ["bun"] }, { freeIds: ["bun"] }, { productIds: ["latte"] }];
    expect(productDeleteWarning("bun", products, deals, true, "en"))
      .toBe("Its offer ends too. 2 checkout offers name it and will skip it. It's a choice on Latte, Mocha, which will no longer show it.");
    expect(productDeleteWarning("latte", products, deals, false, "en")).toBe("A checkout offer names it and will skip it.");
    expect(productDeleteWarning("mocha", products, [], false, "en")).toBeNull();
  });

  it("is shown in the delete confirm", () => {
    expect(readFileSync("apps/owner/screens/live-editor/editors/editor-footer.tsx", "utf8")).toContain("{deleteWarning && <p role=\"alert\"");
  });
});
