import { describe, expect, it } from "vitest";
import { toCatalogPayload, type CatalogDraft } from "@/apps/owner/screens/catalog/catalog-model";
import { validateCatalogInputForLanguage } from "@/workers/phase1-foundation/src/domain/catalog-validation";
import { editJoined, flavourGroup, flavoursOf, joinAll, joinPicked, split, type Flavours } from "@/apps/owner/screens/setup/screens/menu-flavours";
import { dropIdea, ideasFor, suggestSections, takeIdea } from "@/apps/owner/screens/setup/screens/menu-lists";
import { addList, readList, readPaste, removeSection, say, takeReading, unreadPages } from "@/apps/owner/screens/setup/screens/menu-model";

const empty = (): CatalogDraft => ({ categories: [], products: [], revision: 0 }) as unknown as CatalogDraft;
const row = (section: string, name: string, price: string, extra: Record<string, unknown> = {}) => ({ values: { section, "name EN": name, price }, ...extra });
const names = (draft: CatalogDraft) => draft.products.map((product) => product.title.en);
const state = (draft: CatalogDraft): Flavours => ({ draft, joined: {}, apart: [] });
/** The Worker's own check, on what a save really sends. */
const accepted = (draft: CatalogDraft) => () => validateCatalogInputForLanguage(toCatalogPayload(draft) as never, "en");
const coffee = () => addList(empty(), readList("Coffee:\nLatte 50\nVanilla Latte 60\nCaramel Latte 65\nEspresso 30"), "en");

describe("new setup, menu from a reading", () => {
  it("keeps a row with no heading or no readable price, and never guesses the price", () => {
    const result = takeReading(empty(), { rows: [row("", "Latte", "55"), row("Coffee", "Mocha", ""), row("Coffee", "Cortado", "??")] }, "en", new Set());
    expect(names(result.draft)).toEqual(["Latte", "Mocha", "Cortado"]);
    expect(result.draft.categories.map((category) => category.title.en)).toEqual(["Menu", "Coffee"]);
    expect(result.draft.products.map((product) => product.priceMinor)).toEqual([5500, null, null]);
    expect(Object.values(result.unsure)).toEqual([["price"], ["price"]]);
  });

  it("adds nothing twice when a page is read again or the item was typed meanwhile", () => {
    const typed = addList(empty(), readList("Coffee:\nMocha 70"), "en");
    const read = { rows: [row("Coffee", "Latte", "55"), row("Coffee", "Mocha", "70")] };
    const first = takeReading(typed, read, "en", new Set());
    expect(names(first.draft)).toEqual(["Mocha", "Latte"]);
    expect(takeReading(first.draft, read, "en", new Set(first.keys)).added).toEqual([]);
  });

  it("makes one item of a dish printed on two pages, and marks two different prices to check", () => {
    const milk = (name: string) => ({ id: "read-1", title: { en: "Milk" }, selection: "single" as const, values: [{ label: { en: name } }] });
    const read = { rows: [
      row("Coffee", "Flat white", "95", { options: [milk("Oat")] }), row("Coffee", "Latte", "90"), row("Cold", "Latte", "90"),
      row("Coffee", "flat white", "95", { options: [milk("Almond")] }), row("Coffee", "Latte", "100"),
    ] };
    const result = takeReading(empty(), read, "en", new Set());
    expect(result.draft.products.map((product) => [product.title.en, product.priceMinor])).toEqual([["Flat white", 9500], ["Latte", 9000], ["Latte", 9000]]);
    expect(result.draft.products[0]!.options.map((group) => group.values.map((value) => (value as { label: { en: string } }).label.en))).toEqual([["Oat", "Almond"]]);
    expect(result.unsure).toEqual({ [result.draft.products[1]!.id]: ["price"] });
    expect(accepted(result.draft)).not.toThrow();
    expect(takeReading(result.draft, read, "en", new Set(result.keys)).added).toEqual([]);
  });

  it("names the pages that gave no items", () => {
    expect(unreadPages([{ status: "menu_read", rows: 4 }, { status: "not_clear", rows: 0 }, { status: "not_menu", rows: 0 }])).toEqual([2]);
  });
});

describe("new setup, menu by hand", () => {
  it("reads a pasted list with its headings and prices", () => {
    expect(readList("Coffee\nLatte 55 EGP\nقهوة تركي ٣٠\nSweets\nBrownie 90")).toEqual([
      { section: "Coffee", name: "Latte", priceMinor: 5500 }, { section: "Coffee", name: "قهوة تركي", priceMinor: 3000 }, { section: "Sweets", name: "Brownie", priceMinor: 9000 },
    ]);
  });

  it("takes a currency off a price only, so a heading keeps its last letters", () => {
    expect(readList("Waffle\nNutella 90 LE\nApple\nJuice 45le\nDouble\nShot ٤٠ ج").map((entry) => [entry.section, entry.name, entry.priceMinor])).toEqual([
      ["Waffle", "Nutella", 9000], ["Apple", "Juice", 4500], ["Double", "Shot", 4000],
    ]);
  });

  it("names a line with no price that nothing is under, and adds it as an item when asked", () => {
    const list = "Coffee\nLatte 90\nBaklava";
    expect(readPaste(list).empty).toEqual(["Baklava"]);
    expect(readPaste(list, new Set(["Baklava"]))).toEqual({ empty: [], items: [
      { section: "Coffee", name: "Latte", priceMinor: 9000 }, { section: "Coffee", name: "Baklava", priceMinor: null },
    ] });
  });

  it("moves a deleted section's items into another one", () => {
    const draft = addList(empty(), readList("Coffee:\nLatte 55\nCold:\nIced latte 60"), "en");
    const [first, second] = draft.categories;
    const after = removeSection(draft, second!.id, first!.id);
    expect(after.categories).toHaveLength(1);
    expect(after.products.every((product) => product.categoryIds![0] === first!.id)).toBe(true);
  });

  it("suggests a section for items that belong together, and unticking puts them back", () => {
    const draft = addList(empty(), readList("Coffee:\nLatte 55\nCheesecake 90\nChocolate cake 80"), "en");
    const [idea] = suggestSections(draft);
    expect(idea?.title.en).toBe("Sweets");
    const taken = takeIdea(draft, idea!);
    expect(taken.draft.categories).toHaveLength(2);
    expect(suggestSections(taken.draft)).toEqual([]);
    expect(dropIdea(taken.draft, taken.moved)).toEqual(draft);
  });

  it("does not suggest a section again once the owner merged or deleted it", () => {
    const draft = addList(empty(), readList("Coffee:\nLatte 55\nCheesecake 90\nChocolate cake 80"), "en");
    const taken = takeIdea(draft, suggestSections(draft)[0]!);
    const section = taken.draft.categories.at(-1)!;
    const merged = removeSection(taken.draft, section.id, draft.categories[0]!.id);
    expect(suggestSections(merged, ideasFor(section.title))).toEqual([]);
  });
});

describe("new setup, flavours", () => {
  it("joins one dish in several flavours and keeps each price, in a catalog the Worker accepts", () => {
    const joined = joinAll(state(coffee()), "en");
    expect(names(joined.draft)).toEqual(["Latte", "Espresso"]);
    expect(flavoursOf(joined.draft.products[0]!).map((flavour) => [say(flavour.name, "en"), flavour.priceMinor])).toEqual([["Plain", 5000], ["Vanilla", 6000], ["Caramel", 6500]]);
    expect(accepted(joined.draft)).not.toThrow();
  });

  it("keeps them apart when unticked, as they were, and does not join them again", () => {
    const before = coffee();
    const joined = joinAll(state(before), "en");
    const apart = split(joined, joined.draft.products[0]!.id, "en");
    expect(apart.draft.products).toEqual(before.products);
    expect(joinAll(apart, "en").draft).toBe(apart.draft);
  });

  it("makes a flavour taken out its own item, and leaves it that way", () => {
    const joined = joinAll(state(coffee()), "en");
    const id = joined.draft.products[0]!.id;
    const [plain, vanilla, caramel] = flavoursOf(joined.draft.products[0]!);
    const edited = editJoined(joined, id, { title: joined.draft.products[0]!.title, flavours: [plain!, vanilla!], out: [caramel!] }, "en");
    expect(names(edited.draft)).toEqual(["Latte", "Caramel Latte", "Espresso"]);
    expect(edited.draft.products[1]).toMatchObject({ priceMinor: 6500, options: [] });
    // the same edit made again on the same menu gives the same items
    expect(editJoined(joined, id, { title: joined.draft.products[0]!.title, flavours: [plain!, vanilla!], out: [caramel!] }, "en").draft).toEqual(edited.draft);
    const seen = new Set(edited.draft.products.map((product) => product.id));
    expect(joinAll(edited, "en", seen).draft).toBe(edited.draft);
    expect(accepted(edited.draft)).not.toThrow();
  });

  it("brings hand-joined items back under their own names on a phone that forgot them", () => {
    const draft = addList(empty(), readList("Drinks:\nEspresso 30\nLatte 50"), "en");
    const picked = joinPicked(state(draft), draft.products.map((product) => product.id), { en: "Coffee", ar: "" }, "en");
    const later = split({ ...picked, joined: {} }, picked.draft.products[0]!.id, "en");
    expect(later.draft.products.map((product) => product.title)).toEqual(draft.products.map((product) => product.title));
  });

  it("names a flavour taken out as the item it was", () => {
    const draft = addList(empty(), readList("Juices:\nMango juice 40\nOrange juice 35\nGuava juice 45"), "en");
    const picked = joinPicked(state(draft), draft.products.map((product) => product.id), { en: "Cup", ar: "" }, "en");
    const id = picked.draft.products[0]!.id;
    const [mango, orange, guava] = flavoursOf(picked.draft.products[0]!);
    const edited = editJoined(picked, id, { title: picked.draft.products[0]!.title, flavours: [mango!, orange!], out: [guava!] }, "en");
    expect(names(edited.draft)).toEqual(["Cup", "Guava juice"]);
  });

  it("only offers, unticked, to join dishes that share a general word", () => {
    const draft = addList(empty(), readList("Food:\nLabneh plate 60\nFalafel plate 55\nEggs on toast 70\nAvocado toast 90"), "en");
    const result = joinAll(state(draft), "en");
    expect(result.draft).toBe(draft);
    expect(result.apart).toHaveLength(2);
    expect(joinAll(result, "en").apart).toHaveLength(2);
  });

  it("joins items the owner picks under one name", () => {
    const draft = addList(empty(), readList("Juices:\nMango juice 40\nOrange juice 35"), "en");
    const picked = joinPicked(state(draft), draft.products.map((product) => product.id), { en: "Juice", ar: "عصير" }, "en");
    expect(picked.draft.products).toHaveLength(1);
    expect(flavourGroup(picked.draft.products[0]!)).toBeDefined();
    expect(flavoursOf(picked.draft.products[0]!).map((flavour) => flavour.priceMinor)).toEqual([4000, 3500]);
    expect(accepted(picked.draft)).not.toThrow();
  });
});
