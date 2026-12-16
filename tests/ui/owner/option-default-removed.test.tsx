// Covers the owner catalog option editor after the "default choice" control was removed (owner, Dec 16): the guest page opens
// every group empty, so the control did nothing. Excludes the guest page (tests/unit/site-item-window-picks.test.ts).
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProductAdvanced } from "@/apps/owner/screens/catalog/product-advanced";
import type { CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";

const product: CatalogProduct = {
  id: "p1", productCode: "latte", title: { en: "Latte", ar: "لاتيه" }, priceMinor: 5000, visible: true, priceVisible: true,
  options: [
    { id: "size", title: { en: "Size", ar: "الحجم" }, values: ["Small", "Large"], defaultValue: "Small", required: true },
    { id: "extras", title: { en: "Extras", ar: "إضافات" }, values: ["Shot", "Syrup"], selection: "multi", max: 2 },
  ],
};

describe("owner option editor", () => {
  it.each(["en", "ar"] as const)("offers no default choice control in %s, for a group with or without a stored default", (locale) => {
    const html = renderToStaticMarkup(<ProductAdvanced product={product} locale={locale} onChange={() => {}} />);
    expect(html).not.toContain("Default choice");
    expect(html).not.toContain("No default");
    expect(html).not.toContain("الخيار الافتراضي");
    expect(html).not.toContain("بلا خيار افتراضي");
  });

  it("still shows the rest of each group: selection, Required, and the limit of a multiple-choice group", () => {
    const html = renderToStaticMarkup(<ProductAdvanced product={product} locale="en" onChange={() => {}} />);
    expect(html).toContain("Selection");
    expect(html).toContain("Required");
    expect(html).toContain("Choose up to");
  });
});
