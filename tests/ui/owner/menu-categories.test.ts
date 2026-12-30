import { describe, expect, it } from "vitest";
import { putInCategory, takeFromCategory, type CatalogDraft, type CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import { moveItems } from "@/apps/owner/screens/catalog/category-sheet";
import { headingOf } from "@/apps/owner/screens/catalog/product-list";
import { movedTo, removeSection } from "@/apps/owner/screens/setup/screens/menu-model";
import { dropIdea, takeIdea } from "@/apps/owner/screens/setup/screens/menu-lists";
import { bulk } from "@/apps/owner/screens/setup/screens/prices-model";
import { joinSections } from "@/apps/owner/screens/setup/screens/photos-model";

// One item in several categories: the first one is where it has its full row, and nothing that moves or deletes drops the others.
const item = (id: string, ...categoryIds: string[]): CatalogProduct =>
  ({ id, productCode: id, title: { en: id, ar: id }, options: [], priceMinor: 100, visible: true, priceVisible: true, categoryIds });
const category = (id: string) => ({ id, title: { en: id, ar: id } });
const ids = (products: CatalogProduct[]) => Object.fromEntries(products.map((product) => [product.id, product.categoryIds]));
const menu = (...products: CatalogProduct[]): CatalogDraft => ({ categories: ["breakfast", "bakery", "coffee"].map(category), products });

describe("an item in several categories", () => {
  it("has its full row under the category it was put in first, whatever order the categories stand in", () => {
    expect(headingOf(item("croissant", "coffee", "breakfast"), menu().categories)).toBe("coffee");
    expect(headingOf(item("croissant", "gone", "bakery"), menu().categories)).toBe("bakery");
    expect(headingOf(item("croissant"), menu().categories)).toBe("");
  });

  it("is added to a category from the menu without leaving its own, and Undo takes it out again", () => {
    const before = [item("croissant", "bakery"), item("latte", "coffee"), item("toast", "breakfast"), item("cake", "bakery")];
    const picked = new Set(["croissant", "latte", "toast"]);
    const added = putInCategory(before, picked, "breakfast");
    expect(ids(added)).toEqual({ croissant: ["bakery", "breakfast"], latte: ["coffee", "breakfast"], toast: ["breakfast"], cake: ["bakery"] });
    expect(ids(takeFromCategory(added, new Set(["croissant", "latte"]), "breakfast"))).toEqual(ids(before));
  });

  it("stays in its other categories when one is deleted; only an item nowhere else moves", () => {
    const products = [item("croissant", "bakery", "breakfast"), item("toast", "breakfast"), item("latte", "coffee")];
    expect(ids(moveItems(products, "breakfast", "coffee"))).toEqual({ croissant: ["bakery"], toast: ["coffee"], latte: ["coffee"] });
    expect(ids(removeSection(menu(...products), "breakfast", "coffee").products)).toEqual({ croissant: ["bakery"], toast: ["coffee"], latte: ["coffee"] });
    // merged, every item of it goes into the other
    expect(ids(removeSection(menu(...products), "breakfast", "coffee", true).products)).toEqual({ croissant: ["bakery", "coffee"], toast: ["coffee"], latte: ["coffee"] });
  });

  it("keeps its other categories when setup moves it", () => {
    const croissant = item("croissant", "bakery", "breakfast");
    expect(movedTo(croissant, "coffee")).toEqual(["coffee", "breakfast"]);
    expect(movedTo(croissant, "coffee", "breakfast")).toEqual(["bakery", "coffee"]);
    expect(movedTo(croissant, "breakfast")).toEqual(["breakfast"]);
    expect(movedTo(item("loose"), "coffee")).toEqual(["coffee"]);

    const several = bulk(menu(croissant), new Set(["croissant"]), { kind: "move", to: "coffee", from: "breakfast" });
    const moved = several.change(menu(croissant));
    expect(ids(moved.products)).toEqual({ croissant: ["bakery", "coffee"] });
    expect(ids(several.undo(moved).products)).toEqual(ids([croissant]));

    const draft = menu(croissant, item("muffin", "bakery"));
    const taken = takeIdea(draft, { title: { en: "Sweets", ar: "حلويات" }, items: draft.products });
    expect(taken.draft.products.map((product) => product.categoryIds)).toEqual([[taken.moved.section, "breakfast"], [taken.moved.section]]);
    expect(dropIdea(taken.draft, taken.moved)).toEqual(draft);

    const joined = joinSections({ categories: ["bakery", "made", "breakfast"].map(category), products: [item("croissant", "breakfast", "made")] }, "bakery", { made: ["made"], title: null });
    expect(ids(joined.products)).toEqual({ croissant: ["breakfast", "bakery"] });
  });
});
