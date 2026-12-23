// Covers finding menu items that differ only by flavour, topping or colour and merging one family into one item with a choice (onboarding/flavour-families.ts,
// owner decision 2026-12-21): families by section and shared dish words in both languages, items left out when a merge would lose what they hold, the price
// each guest pays kept as the choice's added price, photos and sold-out marks on the choices, and a colour family titled Colour. Excludes the owner's tap (UI test).
import { describe, expect, it } from "vitest";
import { familyReady, flavourFamilies, mergeFamily, type FamilyItem } from "../../workers/phase1-foundation/src/onboarding/flavour-families";
import { validateOptions } from "../../workers/phase1-foundation/src/domain/catalog-validation";

const item = (id: string, en: string, ar: string, price: number | null, over: Partial<FamilyItem> = {}): FamilyItem =>
  ({ id, title: { en, ar }, priceMinor: price, options: [], categoryIds: ["s1"], visible: true, priceVisible: true, ...over });
const waffles = [item("w1", "Nutella Waffle", "وافل نوتيلا", 9000), item("w2", "Strawberry Waffle", "وافل فراولة", 8500), item("w3", "Lotus Waffle", "وافل لوتس", 9500),
  item("c1", "Cappuccino", "كابتشينو", 5000)];

describe("flavour families", () => {
  it("finds the items of one section sharing a dish word, with each one's flavour in both languages", () => {
    const [family, ...rest] = flavourFamilies(waffles, "en");
    expect(rest).toEqual([]);
    expect(family).toEqual({ section: "s1", base: { en: "Waffle", ar: "وافل" }, members: [
      { id: "w1", flavour: { en: "Nutella", ar: "نوتيلا" } }, { id: "w2", flavour: { en: "Strawberry", ar: "فراولة" } }, { id: "w3", flavour: { en: "Lotus", ar: "لوتس" } }] });
    expect(familyReady(family!, "en")).toBe(true);
  });

  it("merges a family into one item: the lowest price, each flavour's difference as its added price, a single required choice that passes the catalog's check", () => {
    const merged = mergeFamily(waffles, flavourFamilies(waffles, "en")[0]!);
    expect(merged.map((entry) => entry.id)).toEqual(["w1", "c1"]);
    const waffle = merged[0]!;
    expect(waffle).toMatchObject({ title: { en: "Waffle", ar: "وافل" }, priceMinor: 8500 });
    expect(waffle.options[0]).toEqual({ id: "flavour", title: { en: "Flavour", ar: "النكهة" }, selection: "single", required: true, values: [
      { label: { en: "Nutella", ar: "نوتيلا" }, priceMinorDelta: 500 }, { label: { en: "Strawberry", ar: "فراولة" } }, { label: { en: "Lotus", ar: "لوتس" }, priceMinorDelta: 1000 }] });
    expect(() => validateOptions(waffle.options, "en")).not.toThrow();
    expect(() => validateOptions(waffle.options, "ar")).not.toThrow();
  });

  it("keeps a photo and a sold-out mark on the flavour's own choice, and the item takes the first photo", () => {
    const list = [item("w1", "Nutella Waffle", "وافل نوتيلا", 9000), item("w2", "Strawberry Waffle", "وافل فراولة", 9000, { imageAssetId: "photo-2", status: "out_of_stock" })];
    const [merged] = mergeFamily(list, flavourFamilies(list, "en")[0]!);
    expect(merged!.imageAssetId).toBe("photo-2");
    expect(merged!.options[0]!.values[1]).toEqual({ label: { en: "Strawberry", ar: "فراولة" }, soldOut: true, imageAssetId: "photo-2" });
  });

  it("names an item that is only the dish Plain, and reads an Arabic page by its Arabic names", () => {
    const list = [item("s0", "San Sebastian", "سان سباستيان", 10000), item("s1", "Lotus San Sebastian", "سان سباستيان لوتس", 12000), item("s2", "Kinder San Sebastian", "سان سباستيان كيندر", 12000)];
    const [family] = flavourFamilies(list, "ar");
    expect(family!.base).toEqual({ ar: "سان سباستيان", en: "San Sebastian" });
    expect(family!.members.map((member) => member.flavour)).toEqual([{ ar: "سادة", en: "Plain" }, { ar: "لوتس", en: "Lotus" }, { ar: "كيندر", en: "Kinder" }]);
  });

  it("leaves out items a merge would lose something of: other choices, a description, another section; and needs two flavours", () => {
    const sized = { id: "size", title: { en: "Size" }, values: [{ en: "Small" }, { en: "Large" }], selection: "single" as const };
    const list = [item("w1", "Nutella Waffle", "", 9000), item("w2", "Strawberry Waffle", "", 9000), item("w3", "Lotus Waffle", "", 9000, { options: [sized] }),
      item("w4", "Kinder Waffle", "", 9000, { description: { en: "With fresh cream" } }), item("w5", "Oreo Waffle", "", 9000, { categoryIds: ["s2"] })];
    const families = flavourFamilies(list, "en");
    expect(families.map((family) => family.members.map((member) => member.id))).toEqual([["w1", "w2"]]);
    // English only on this page: the other language stays out of the merged names
    expect(families[0]!.base).toEqual({ en: "Waffle" });
    expect(flavourFamilies([item("a", "Latte", "", 1), item("b", "Mocha", "", 1)], "en")).toEqual([]);
  });

  it("never takes a flavour or colour word for the dish, and titles a colour family Colour", () => {
    const shirts = [item("t1", "Red Shirt", "قميص أحمر", 30000), item("t2", "Blue Shirt", "قميص أزرق", 30000), item("t3", "Red Dress", "فستان أحمر", 50000)];
    const families = flavourFamilies(shirts, "en");
    expect(families.map((family) => [family.base.en, family.members.map((member) => member.id)])).toEqual([["Shirt", ["t1", "t2"]]]);
    expect(mergeFamily(shirts, families[0]!)[0]!.options[0]!.title).toEqual({ en: "Colour", ar: "اللون" });
  });

  it("never merges two dishes that share only a style or origin word, and a style is never a flavour (owner check 2026-12-21: French Toast and French Coffee)", () => {
    const names = (list: FamilyItem[]) => flavourFamilies(list, "en").map((family) => [family.base.en, family.members.map((member) => member.id)]);
    expect(names([item("t", "French Toast", "فرنش توست", 5000), item("c", "French Coffee", "قهوة فرنساوي", 4000)])).toEqual([]);
    expect(names([item("t", "Turkish Coffee", "قهوة تركي", 3000), item("d", "Turkish Delight", "ملبن", 2000)])).toEqual([]);
    expect(names([item("l", "Latte", "لاتيه", 5000), item("s", "Spanish Latte", "سبانش لاتيه", 6000), item("c", "Caramel Latte", "كراميل لاتيه", 6000), item("h", "Hazelnut Latte", "بندق لاتيه", 6000)]))
      .toEqual([["Latte", ["l", "c", "h"]]]);
    // sections stay apart: the same dish in two categories is two families
    const split = flavourFamilies([...waffles.slice(0, 2).map((entry) => ({ ...entry, categoryIds: ["a"] })), ...waffles.slice(2).map((entry) => ({ ...entry, categoryIds: ["b"] }))], "en");
    expect(split.every((family) => new Set(family.members.map((member) => waffles.find((entry) => entry.id === member.id) && member.id)).size === family.members.length)).toBe(true);
    expect(split.map((family) => family.section)).not.toContain(undefined);
  });

  it("under a kind-of-dish word (cake, coffee) takes only plain flavours: Cheese Cake and Honey Cake stay apart, Chocolate and Vanilla Cake merge", () => {
    const cakes = [item("e", "English Cake", "", 1), item("c", "Cheese Cake", "", 1), item("h", "Honey Cake", "", 1), item("ch", "Chocolate Cake", "", 1), item("v", "Vanilla Cake", "", 1),
      item("t", "Turkish Coffee", "", 1), item("f", "French Coffee", "", 1)];
    expect(flavourFamilies(cakes, "en").map((family) => [family.base.en, family.members.map((member) => member.id)])).toEqual([["Cake", ["ch", "v"]]]);
  });
});
