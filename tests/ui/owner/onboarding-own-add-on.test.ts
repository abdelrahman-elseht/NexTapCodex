// Covers the options step's own add-on group (apps/owner/screens/onboarding/options.ts optionFor): browser test 851aa6d, an Arabic "حجم الكوب" group (صغير +0, كبير +10)
// was refused with 400 invalid_catalog_options. The Worker now checks a menu in the page's own language (domain/page-language.ts), and the group takes the owner's words
// with their other language from the finish route, so an English page view shows no Arabic copy (one language per page view). Excludes the route (onboarding-menu-suggest.test.ts).
import { describe, expect, it } from "vitest";
import { optionFor, type AddOnCard } from "@/apps/owner/screens/onboarding/options";
import { validateOptions } from "@/workers/phase1-foundation/src/domain/catalog-validation";
import type { CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";

const card: AddOnCard = { uid: "own-1", categoryKey: "c1", sectionTitle: "Coffee", title: "حجم الكوب", names: ["صغير", "كبير"], prices: ["0", "10"], applyTo: ["p1"], tooBig: [], ticked: true, own: true, edited: true };
const product = { id: "p1", productCode: "p1", title: { ar: "لاتيه", en: "Latte" }, options: [], priceMinor: 5000, visible: true, priceVisible: true, categoryIds: ["c1"] } as unknown as CatalogProduct;
const finished = { id: "own-c1", title: { ar: "حجم الكوب", en: "Cup size" }, values: [{ ar: "صغير", en: "Small" }, { ar: "كبير", en: "Large" }], selection: "multi" as const, max: 2 };

describe("own add-on group", () => {
  it("takes the owner's words with their other language from the finish route", () => {
    const option = optionFor({ ...card, finished }, null, product, "ar");
    expect(() => validateOptions([option], "ar")).not.toThrow();
    expect(() => validateOptions([option], "en")).not.toThrow();
    expect(option.title).toEqual({ ar: "حجم الكوب", en: "Cup size" });
    expect(option.values).toEqual([{ ar: "صغير", en: "Small" }, { label: { ar: "كبير", en: "Large" }, priceMinorDelta: 1000 }]);
  });

  it("never copies a word into the other language: one the route didn't write stays in the page language only", () => {
    const option = optionFor(card, null, product, "ar");
    expect(() => validateOptions([option], "ar")).not.toThrow();
    expect(option.title).toEqual({ ar: "حجم الكوب" });
    expect(option.values).toEqual([{ ar: "صغير" }, { label: { ar: "كبير" }, priceMinorDelta: 1000 }]);
  });
});
