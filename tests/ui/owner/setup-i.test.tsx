import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { toCatalogPayload, type CatalogDraft, type CatalogOption, type CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import { validateCatalogInputForLanguage } from "@/workers/phase1-foundation/src/domain/catalog-validation";
import { blanksIn, choiceKey, lacks, missingNames } from "@/apps/owner/screens/setup/screens/choice-checks";
import { ruleIdeas } from "@/apps/owner/screens/setup/screens/choice-ideas";
import { GroupCard } from "@/apps/owner/screens/setup/screens/choice-parts";
import { cardsFor, editGroup, itemsOf, looseExtras, putBack, setExtra, setItems, tick, untick } from "@/apps/owner/screens/setup/screens/menu-choices";
import { takeReading } from "@/apps/owner/screens/setup/screens/menu-model";

const size = (large: number): CatalogOption => ({ id: "read-size", title: { en: "Size", ar: "الحجم" }, selection: "single",
  values: [{ label: { en: "Small", ar: "صغير" }, priceMinorDelta: 0 }, { label: { en: "Large", ar: "كبير" }, priceMinorDelta: large }] });
const item = (id: string, options: CatalogOption[] = []): CatalogProduct => ({ id, productCode: id, title: { en: id, ar: id }, options, priceMinor: 5000, visible: true, priceVisible: true, categoryIds: ["coffee"] });
const menu = (...products: CatalogProduct[]): CatalogDraft => ({ categories: [{ id: "coffee", title: { en: "Coffee", ar: "القهوة" } }], products });
const three = () => menu(item("latte", [size(2000)]), item("mocha", [size(2500)]), item("espresso"));
const ideas = ruleIdeas({ en: "Coffee", ar: "القهوة" })!;
const card = (draft: CatalogDraft, key: string) => cardsFor(draft, "coffee", { ideas }).find((entry) => entry.key === key)!;
const options = (draft: CatalogDraft, id: string) => draft.products.find((product) => product.id === id)!.options;
/** The Worker's own check, on what a save really sends. */
const accepted = (draft: CatalogDraft) => () => validateCatalogInputForLanguage(toCatalogPayload(draft) as never, "en");

describe("new setup, choices offered", () => {
  it("gives a coffee section its own milk group, picked once, and no price", () => {
    expect(ideas.map((idea) => idea.group.title.en)).toEqual(["Milk", "Extras"]);
    expect(ideas[0]!.group).toMatchObject({ selection: "multi", max: 1, required: false });
    expect(JSON.stringify(ideas)).not.toContain("priceMinorDelta");
    expect(ruleIdeas({ en: "Sweets" })).toBeNull();
  });

  it("shows the menu's own group first, on the items that have it, and says when the price differs", () => {
    const cards = cardsFor(three(), "coffee", { ideas });
    expect(cards.map((entry) => [entry.key, entry.on])).toEqual([["menu:size", true], ["suggested:milk", false], ["suggested:extras", false]]);
    expect(cards[0]).toMatchObject({ holders: ["latte", "mocha"], varies: [1] });
  });

  it("offers the add-on groups no item has, and never one the menu already put on items", () => {
    const addOn = (id: string, name: string, value: string) => ({ group: { id, title: { en: name }, selection: "multi" as const, values: [{ en: value }] }, sections: [], suggested: true as const, needsPrice: true });
    const read = [addOn("read-addon-1", "Add-ons", "Honey"), addOn("read-addon-2", "add ons", "Cream")];
    const [loose, ...more] = looseExtras(three(), read, [], []);
    expect(more).toEqual([]);
    expect(loose!.group.values).toEqual([{ en: "Honey" }, { en: "Cream" }]);

    const placed = tick(three(), "coffee", { origin: "extra", slug: loose!.slug, group: loose!.group }).draft;
    expect(looseExtras(placed, read, [], [])).toHaveLength(1);
    const printed = menu(item("latte", [{ ...loose!.group, id: "read-addon-1", title: { en: "Toppings" } }]));
    expect(looseExtras(printed, read, [], [])).toEqual([]);
    const { draft: off, shelf } = untick(printed, "coffee", cardsFor(printed, "coffee", {})[0]!);
    expect(looseExtras(off, read, [shelf], [])).toEqual([]);
  });
});

describe("new setup, one dish printed twice in one press, the second print with an extra", () => {
  it("puts the extra on that dish alone, also once the suggested choices are ticked for the whole section", () => {
    const shot: CatalogOption = { id: "extra-shot", title: { en: "Extra shot", ar: "جرعة إضافية" }, selection: "single", values: [{ label: { en: "Extra shot", ar: "جرعة إضافية" }, priceMinorDelta: 500 }] };
    const row = (name: string, price: string, group?: CatalogOption) => ({ values: { section: "Coffee", "name EN": name, price }, ...(group ? { options: [group as never] } : {}) });
    const taken = takeReading(menu(), { rows: [row("Cappuccino", "80"), row("Flat white", "65"), row("Cappuccino", "90", shot)] }, "en", new Set());
    const section = taken.draft.categories[0]!.id;
    const holders = (draft: CatalogDraft) => draft.products.filter((product) => product.options.some((group) => group.title.en === "Extra shot")).map((product) => product.title.en);
    expect(holders(taken.draft)).toEqual(["Cappuccino"]);

    const extras = looseExtras(taken.draft, taken.more, [], []);
    expect(extras).toEqual([]);
    let draft = taken.draft;
    for (const offered of cardsFor(draft, section, { extras, ideas }).filter((entry) => !entry.on)) draft = tick(draft, section, offered).draft;
    expect(holders(draft)).toEqual(["Cappuccino"]);
    expect(cardsFor(draft, section, { ideas }).find((entry) => entry.key === "menu:extra_shot")!.holders).toEqual([draft.products[0]!.id]);
  });
});

describe("new setup, a later page's choices for a dish already read", () => {
  const milk = (name: string): CatalogOption => ({ id: "read-0", title: { en: "Milk", ar: "الحليب" }, selection: "multi", max: 1, values: [{ label: { en: name, ar: name }, priceMinorDelta: 1500 }] });
  const row = (name: string, extra: string) => ({ values: { section: "Coffee", "name EN": name, price: "50" }, options: [milk(extra) as never] });

  it("offers it on the choices screen and, ticked, joins it to that dish's own group only", () => {
    const first = takeReading(menu(), { rows: [row("Latte", "Oat"), row("Mocha", "Oat")] }, "en", new Set());
    const both = { rows: [row("Latte", "Oat"), row("Mocha", "Oat"), row("Latte", "Almond")] };
    const second = takeReading(first.draft, both, "en", new Set(first.keys));
    expect(second.added).toEqual([]);
    expect(second.more.map((addOn) => [addOn.dishes![0]!.en, addOn.group.values.length])).toEqual([["Latte", 1]]);
    // read again, it is not offered twice
    expect(takeReading(second.draft, both, "en", new Set([...first.keys, ...second.keys])).more).toEqual([]);

    const section = second.draft.categories[0]!.id;
    const extras = looseExtras(second.draft, second.more, [], []);
    const offered = cardsFor(second.draft, section, { extras }).find((entry) => !entry.on)!;
    expect(offered.only).toEqual([second.draft.products[0]!.id]);
    const ticked = tick(second.draft, section, offered).draft;
    expect(ticked.products.map((product) => product.options[0]!.values.length)).toEqual([2, 1]);
    expect(accepted(ticked)).not.toThrow();
    expect(cardsFor(ticked, section, { extras: looseExtras(ticked, second.more, [], []) }).map((entry) => entry.on)).toEqual([true]);
  });
});

describe("new setup, choices on items", () => {
  it("puts a ticked group on the chosen items only, in a catalog the Worker accepts", () => {
    const { draft, full } = tick(three(), "coffee", card(three(), "suggested:milk"), ["espresso"]);
    expect(full).toBe(0);
    expect(options(draft, "espresso")).toEqual([]);
    expect(options(draft, "latte").map((group) => group.title.en)).toEqual(["Size", "Milk"]);
    expect(card(draft, "suggested:milk").on).toBe(true);
    expect(accepted(draft)).not.toThrow();
  });

  it("types one price for every item, and leaves a choice without one at no extra", () => {
    const ticked = tick(three(), "coffee", card(three(), "suggested:milk")).draft;
    const milk = card(ticked, "suggested:milk").group;
    const draft = setExtra(ticked, "coffee", milk.title, milk.values[0]!, 1500);
    expect(card(draft, "suggested:milk").group.values).toEqual([{ label: { en: "Oat", ar: "شوفان" }, priceMinorDelta: 1500 }, { en: "Almond", ar: "لوز" }]);
    expect(card(draft, "suggested:milk").varies).toEqual([]);
    expect(accepted(draft)).not.toThrow();
  });

  it("gives each item its own printed price back when a group is ticked again, where it stood", () => {
    const withMilk = tick(three(), "coffee", card(three(), "suggested:milk")).draft;
    const { draft: off, shelf } = untick(withMilk, "coffee", card(withMilk, "menu:size"));
    expect(options(off, "latte").map((group) => group.title.en)).toEqual(["Milk"]);
    const listed = cardsFor(off, "coffee", { ideas, shelf: [shelf] }).find((entry) => entry.key === "menu:size")!;
    expect(listed.on).toBe(false);
    const back = tick(off, "coffee", listed, [], shelf).draft;
    expect(options(back, "latte")).toEqual(options(withMilk, "latte"));
    expect(options(back, "mocha")).toEqual(options(withMilk, "mocha"));
    expect(options(back, "espresso").map((group) => group.title.en)).toEqual(["Milk"]);
  });

  it("keeps each item's price when the window renames a choice or adds one", () => {
    const draft = three();
    const before = card(draft, "menu:size").group;
    const after: CatalogOption = { ...before, title: { en: "Cup", ar: "الكوب" }, values: [before.values[0]!, { label: { en: "Big", ar: "كبير" } }, { en: "Huge", ar: "ضخم" }] };
    const next = editGroup(draft, "coffee", before, after);
    expect(options(next, "latte")[0]!.values).toEqual([size(0).values[0], { label: { en: "Big", ar: "كبير" }, priceMinorDelta: 2000 }, { en: "Huge", ar: "ضخم" }]);
    expect((options(next, "mocha")[0]!.values[1] as { priceMinorDelta: number }).priceMinorDelta).toBe(2500);
    expect(options(next, "espresso")).toEqual([]);
    expect(accepted(next)).not.toThrow();
  });

  it("moves the placed groups between items and never the printed ones", () => {
    const draft = tick(three(), "coffee", card(three(), "suggested:milk")).draft;
    const cards = cardsFor(draft, "coffee", { ideas });
    const next = setItems(draft, "coffee", cards, ["espresso"]).draft;
    expect(options(next, "latte").map((group) => group.title.en)).toEqual(["Size"]);
    expect(options(next, "espresso").map((group) => group.title.en)).toEqual(["Milk"]);
    expect(itemsOf(next.products, cardsFor(next, "coffee", { ideas }), [])).toEqual(["espresso"]);
  });
});

describe("new setup, choices checked before moving on", () => {
  it("asks about a choice with no price until the owner says it is free, never about the base size", () => {
    const draft = tick(three(), "coffee", card(three(), "suggested:milk")).draft;
    const priced = setExtra(draft, "coffee", card(draft, "suggested:milk").group.title, card(draft, "suggested:milk").group.values[0]!, 1500);
    const blanks = blanksIn("coffee", cardsFor(priced, "coffee", { ideas }), []);
    expect(blanks.map((entry) => entry.label.en)).toEqual(["Almond"]);
    expect(blanksIn("coffee", cardsFor(priced, "coffee", { ideas }), [blanks[0]!.key])).toEqual([]);
  });

  it("writes the word free in the box of a choice said to be free, so a typed 0 does not look empty", () => {
    const draft = tick(three(), "coffee", card(three(), "suggested:milk")).draft;
    const milk = card(draft, "suggested:milk");
    const nothing = () => undefined;
    const box = (free: string[], locale: "en" | "ar") => renderToStaticMarkup(<GroupCard locale={locale} sectionId="coffee" card={milk} tag="" products={draft.products} typed={{}} free={free}
      onToggle={nothing} onEdit={nothing} onType={nothing} onDone={nothing} />);
    expect(box([], "en")).not.toContain('value="free"');
    expect(box([choiceKey("coffee", milk.group.title, milk.group.values[0]!)], "en")).toContain('value="free"');
    expect(box([choiceKey("coffee", milk.group.title, milk.group.values[0]!)], "ar")).toContain('value="مجانًا"');
  });

  it("puts a removed group back on the items that had it and no others", () => {
    const draft = setItems(tick(three(), "coffee", card(three(), "suggested:milk")).draft, "coffee", cardsFor(tick(three(), "coffee", card(three(), "suggested:milk")).draft, "coffee", { ideas }), ["latte"]).draft;
    const { draft: off, shelf } = untick(draft, "coffee", card(draft, "suggested:milk"));
    const back = putBack(off, shelf);
    expect(options(back, "latte")).toEqual(options(draft, "latte"));
    expect(options(back, "mocha").map((group) => group.title.en)).toEqual(["Size"]);
  });

  it("says which names the screen's language lacks, a copy of the other language included", () => {
    expect([lacks({ en: "Honey" }, "ar"), lacks({ en: "Honey", ar: "Honey" }, "ar"), lacks({ en: "Honey", ar: "عسل" }, "ar"), lacks({ en: "عسل", ar: "عسل" }, "en")]).toEqual([true, true, false, true]);
    const draft = menu(item("latte", [{ id: "read-addon-1", title: { en: "Add-ons", ar: "الإضافات" }, selection: "multi", values: [{ en: "Honey" }] }]));
    expect(missingNames(cardsFor(draft, "coffee", {})[0]!, "ar")).toEqual(["Honey"]);
  });
});
