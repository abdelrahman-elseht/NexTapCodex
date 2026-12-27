// What the Products screen's option window writes back (screens/catalog/option-model.ts), the two limits it shows the owner,
// and moving a category's items before it is deleted. Excludes the window itself.
import { describe, expect, it } from "vitest";
import { moveItems } from "@/apps/owner/screens/catalog/category-sheet";
import type { CatalogOption, CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import { draftFromOption, groupProblems, newGroup, optionFromDraft, optionsProblem, orderLimit, rowFromItem } from "@/apps/owner/screens/catalog/option-model";

const item: CatalogProduct = { id: "bun", productCode: "bun", title: { en: "Bun", ar: "كعكة" }, options: [], priceMinor: 500, visible: true, priceVisible: true };
const stored: CatalogOption[] = [
  { id: "size", title: { en: "Size", ar: "الحجم" }, values: ["Small", { label: { en: "Large", ar: "كبير" }, priceMinorDelta: 2000, soldOut: true }], required: true, defaultValue: "Small" },
  { id: "milk", title: { en: "Milk" }, values: [{ label: "Oat", imageAssetId: "photo-1" }, "Full"], selection: "single" },
  { id: "add", title: { en: "Add" }, values: [{ label: { en: "Bun" }, productId: "bun" }, { label: { en: "Cake" }, productId: "cake", priceMinorDelta: 0 }], selection: "multi", max: 2, required: false },
];
const kept = (option: CatalogOption) => optionFromDraft(draftFromOption(option), "en");
const group = (id: string, patch: Partial<CatalogOption> = {}): CatalogOption => ({ id, title: { en: id }, values: ["a", "b"], ...patch });

describe("a stored group opened and pressed Done", () => {
  it.each(stored)("is written back as it was: $id", (option) => {
    // The window reads a title as { en, ar } with blank ones dropped; everything else comes back unchanged.
    expect(kept(option)).toEqual(option);
  });

  it("renames the stored default with its choice, and drops it with the choice", () => {
    const draft = draftFromOption(stored[0]!);
    const renamed = { ...draft, rows: draft.rows.map((row, at) => at ? row : { ...row, en: "Tiny", touched: true }) };
    expect(optionFromDraft(renamed, "en").defaultValue).toBe("Tiny");
    expect(optionFromDraft({ ...draft, rows: draft.rows.slice(1) }, "en")).not.toHaveProperty("defaultValue");
  });
});

describe("a new group", () => {
  it("stores an optional single choice as up to 1, which a customer can take back", () => {
    const draft = newGroup("choice");
    const option = optionFromDraft({ ...draft, en: "Sauce", required: false, rows: [{ ...draft.rows[0]!, en: "Honey" }] }, "en");
    expect(option).toMatchObject({ selection: "multi", max: 1, required: false, values: [{ en: "Honey" }] });
  });

  it("keeps a menu item's own price unless the owner sets one", () => {
    const draft = newGroup("items");
    const value = (patch: object) => optionFromDraft({ ...draft, rows: [{ ...rowFromItem(item), ...patch }] }, "en").values[0];
    expect(value({})).toEqual({ label: { en: "Bun", ar: "كعكة" }, productId: "bun" });
    expect(value({ link: "free" })).toEqual({ label: { en: "Bun", ar: "كعكة" }, productId: "bun", priceMinorDelta: 0 });
    expect(value({ link: "other", price: "3.50" })).toEqual({ label: { en: "Bun", ar: "كعكة" }, productId: "bun", priceMinorDelta: 350 });
  });

  it("needs a name in the page's language and at least one choice", () => {
    expect(groupProblems(newGroup("choice"), "en", "ar")).toMatchObject({ name: "Name this group in Arabic.", rows: "Add at least one choice." });
  });
});

describe("the 8 choices one order holds", () => {
  const required = (count: number) => Array.from({ length: count }, (_, at) => group(`g${at}`, { required: true }));

  it("blocks more required groups than that, and warns when everything allowed is more", () => {
    expect(orderLimit(required(8), "en")).toEqual({ blocked: null, warning: null });
    expect(orderLimit(required(9), "en").blocked).toContain("nobody could order it");
    expect(orderLimit([...required(7), group("x", { selection: "multi", max: 2 })], "en").warning).toContain("up to 9 choices");
  });

  it("refuses a change that makes it worse, and lets one that makes it better through", () => {
    expect(optionsProblem(required(9), required(8), "en")).toContain("nobody could order it");
    expect(optionsProblem(required(9), required(10), "en")).toBeNull();
  });
});

it("moves a category's items before the category goes, keeping their other categories", () => {
  const products = [{ ...item, categoryIds: ["old"] }, { ...item, id: "both", categoryIds: ["old", "new"] }, { ...item, id: "other", categoryIds: ["x"] }];
  expect(moveItems(products, "old", "new").map((product) => product.categoryIds)).toEqual([["new"], ["new"], ["x"]]);
});
