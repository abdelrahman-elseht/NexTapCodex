// Covers the options step's own add-on group (apps/owner/screens/onboarding/options.ts optionFor): browser test 851aa6d, an Arabic "حجم الكوب" group (صغير +0, كبير +10)
// on a page saved as English was refused with 400 invalid_catalog_options and Continue did nothing. The group now holds the owner's words in both languages, so the Worker's check passes
// whatever language the page was saved in.
import { describe, expect, it } from "vitest";
import { optionFor, type AddOnCard } from "@/apps/owner/screens/onboarding/options";
import { validateOptions } from "@/workers/phase1-foundation/src/domain/catalog-validation";
import type { CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";

const card: AddOnCard = { uid: "own-1", categoryKey: "c1", sectionTitle: "Coffee", title: "حجم الكوب", names: ["صغير", "كبير"], prices: ["0", "10"], applyTo: ["p1"], tooBig: [], ticked: true, own: true, edited: true };
const product = { id: "p1", productCode: "p1", title: { ar: "لاتيه", en: "Latte" }, options: [], priceMinor: 5000, visible: true, priceVisible: true, categoryIds: ["c1"] } as unknown as CatalogProduct;

describe("own add-on group", () => {
  it.each(["ar", "en"] as const)("passes the Worker's options check on a page saved as %s", (pageLanguage) => {
    const option = optionFor(card, null, product, "ar");
    expect(() => validateOptions([option], pageLanguage)).not.toThrow();
    expect(option.title).toEqual({ ar: "حجم الكوب", en: "حجم الكوب" });
    expect(option.values).toEqual([{ ar: "صغير", en: "صغير" }, { label: { ar: "كبير", en: "كبير" }, priceMinorDelta: 1000 }]);
  });
});
