// Covers the flavour merge offer in the menu import preview (apps/owner/screens/live-editor/editors/flavour-merge.tsx): one card per family, with Merge and Keep separate,
// shown only when there is a family; a merge leaves one row for the family named the dish at the lowest price, whose product the catalog accepts. Excludes finding families (unit test).
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FlavourMerge, mergeRows } from "@/apps/owner/screens/live-editor/editors/flavour-merge";
import type { ImportPreviewRow } from "@/apps/owner/screens/live-editor/editors/catalog-import";
import { flavourFamilies } from "@/workers/phase1-foundation/src/onboarding/flavour-families";
import { validateOptions } from "@/workers/phase1-foundation/src/domain/catalog-validation";

const row = (index: number, id: string, en: string, ar: string, price: number): ImportPreviewRow => ({ row: index, errors: [], warnings: [], addOnsAttached: 0,
  values: { section: "Waffles", "name EN": en, "name AR": ar, "description EN": "", "description AR": "", price: String(price / 100), "original price": "", tags: "", "option groups": "", "sold out": "" },
  product: { id, productCode: id, title: { en, ar }, options: [], priceMinor: price, visible: true, priceVisible: true, categoryIds: ["waffles"] } });
const rows = [row(1, "w1", "Nutella Waffle", "وافل نوتيلا", 9000), row(2, "w2", "Strawberry Waffle", "وافل فراولة", 8500), row(3, "c1", "Cappuccino", "كابتشينو", 5000)];

describe("flavour merge in the menu import", () => {
  it("offers each family as a card the owner merges or keeps", () => {
    const html = renderToStaticMarkup(<FlavourMerge rows={rows} language="ar" locale="ar" onRows={() => undefined} />);
    expect(html.match(/data-testid="flavour-family"/g)).toHaveLength(1);
    expect(html).toContain("وافل");
    expect(html).toContain("ادمج");
    expect(html).toContain("اتركها منفصلة");
    expect(renderToStaticMarkup(<FlavourMerge rows={[rows[2]!]} language="ar" locale="ar" onRows={() => undefined} />)).toBe("");
  });

  it("leaves one row for the family, named the dish at the lowest price, with a choice the catalog accepts", () => {
    const merged = mergeRows(rows, flavourFamilies(rows.map((entry) => entry.product!), "ar")[0]!);
    expect(merged.map((entry) => entry.product!.id)).toEqual(["w1", "c1"]);
    expect(merged[0]!.values).toMatchObject({ "name EN": "Waffle", "name AR": "وافل", price: "85" });
    expect(merged[0]!.product).toMatchObject({ title: { en: "Waffle", ar: "وافل" }, priceMinor: 8500 });
    expect(() => validateOptions(merged[0]!.product!.options, "ar")).not.toThrow();
  });
});
