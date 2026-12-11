import { describe, expect, it } from "vitest";
import { optionDraftsFrom, optionsFrom } from "../../apps/owner/screens/live-editor/editors/option-groups-editor";
import type { CatalogOption } from "../../apps/owner/screens/catalog/catalog-model";

describe("owner option groups form", () => {
  // A plain text choice reads the same in both languages, as it did before.
  it("keeps prices, sold out, linked items and group rules through an edit", () => {
    const options: CatalogOption[] = [
      { id: "size", title: { en: "Size", ar: "الحجم" }, values: ["Small", { label: { en: "Large" }, priceMinorDelta: 250, soldOut: true }], defaultValue: "Small", required: true },
      { id: "addons", title: { en: "Add-ons" }, selection: "multi", max: 2, values: [{ label: { en: "Fries", ar: "بطاطس" }, productId: "fries" }, { label: { en: "Cola" }, productId: "cola", priceMinorDelta: 0 }] },
    ];
    expect(optionsFrom(optionDraftsFrom(options, "en"), "en")).toEqual([
      { id: "size", title: { en: "Size", ar: "الحجم" }, values: [{ en: "Small", ar: "Small" }, { label: { en: "Large" }, priceMinorDelta: 250, soldOut: true }], defaultValue: "Small", required: true },
      { id: "addons", title: { en: "Add-ons" }, selection: "multi", max: 2, values: [{ label: { en: "Fries", ar: "بطاطس" }, productId: "fries" }, { label: { en: "Cola" }, productId: "cola", priceMinorDelta: 0 }] },
    ]);
  });

  it("drops a default that was removed and fits a multi group's limit to its choices", () => {
    const drafts = optionDraftsFrom([{ id: "g", title: { en: "G" }, selection: "multi", max: 3, values: ["A", "B", "C"] }, { id: "h", title: { en: "H" }, values: ["X", "Y"], defaultValue: "Y" }], "en");
    drafts[0]!.values = drafts[0]!.values.slice(0, 2);
    drafts[1]!.values = drafts[1]!.values.slice(0, 1);
    expect(optionsFrom(drafts, "en")).toEqual([
      { id: "g", title: { en: "G" }, selection: "multi", max: 2, values: [{ en: "A", ar: "A" }, { en: "B", ar: "B" }] },
      { id: "h", title: { en: "H" }, values: [{ en: "X", ar: "X" }] },
    ]);
  });
});
