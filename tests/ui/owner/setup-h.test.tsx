import { describe, expect, it } from "vitest";
import { toCatalogPayload, type CatalogDraft } from "@/apps/owner/screens/catalog/catalog-model";
import { validateCatalogInputForLanguage } from "@/workers/phase1-foundation/src/domain/catalog-validation";
import { addList, readList } from "@/apps/owner/screens/setup/screens/menu-model";
import { applyTyped, bulk, doubtfulFirst, itemsOf, subLine } from "@/apps/owner/screens/setup/screens/prices-model";

const empty = (): CatalogDraft => ({ categories: [], products: [], revision: 0 }) as unknown as CatalogDraft;
const menu = () => addList(empty(), readList("Coffee:\nLatte 55\nMocha 70\nEspresso 30\nCold:\nIced latte 60"), "en");
/** The Worker's own check, on what a save really sends. */
const accepted = (draft: CatalogDraft) => () => validateCatalogInputForLanguage(toCatalogPayload(draft) as never, "en");
const names = (items: CatalogDraft["products"]) => items.map((product) => product.title.en);

describe("new setup, prices: what was typed", () => {
  it("puts a typed price and name on the item", () => {
    const draft = menu();
    const [latte] = draft.products;
    const { next, used, bad } = applyTyped(draft, latte!, { price: "65.50", en: " Flat white " }, "en");
    expect(next).toMatchObject({ priceMinor: 6550, title: { en: "Flat white" } });
    expect(used).toEqual(["price", "en"]);
    expect(bad).toEqual([]);
    expect(accepted({ ...draft, products: [next, ...draft.products.slice(1)] })).not.toThrow();
  });

  it("keeps back only what the Worker would refuse, and saves the rest", () => {
    const draft = menu();
    const [latte, mocha] = draft.products;
    const { next, used, bad } = applyTyped(draft, latte!, { price: "12..", en: "", descEn: "With milk", code: mocha!.productCode }, "en");
    expect(used).toEqual(["descEn"]);
    expect(bad).toEqual(["price", "en", "code"]);
    expect(next).toMatchObject({ priceMinor: 5500, title: latte!.title, productCode: latte!.productCode, description: { en: "With milk" } });
  });

  it("shows a price once an item without one gets it, and takes it away when the box is emptied", () => {
    const draft = addList(empty(), readList("Coffee:\nCortado"), "en");
    const [cortado] = draft.products;
    const priced = applyTyped(draft, cortado!, { price: "45" }, "en").next;
    expect(priced).toMatchObject({ priceMinor: 4500, priceVisible: true });
    expect(applyTyped(draft, priced, { price: "" }, "en").next.priceMinor).toBeNull();
  });
});

describe("new setup, prices: the list", () => {
  it("shows what was hard to read first and keeps the rest in order", () => {
    const draft = menu();
    const coffee = itemsOf(draft, draft.categories[0]!.id);
    expect(names(coffee)).toEqual(["Latte", "Mocha", "Espresso"]);
    expect(names(doubtfulFirst(coffee, new Set([coffee[2]!.id])))).toEqual(["Espresso", "Latte", "Mocha"]);
    expect(itemsOf(draft, "")).toEqual([]);
    expect(names(itemsOf({ ...draft, categories: draft.categories.slice(1) }, ""))).toEqual(["Latte", "Mocha", "Espresso"]);
  });

  it("writes the description under a name, else the choices", () => {
    const [latte] = menu().products;
    expect(subLine(latte!, "en")).toBe("");
    expect(subLine({ ...latte!, description: { en: "With milk" } }, "en")).toBe("With milk");
  });
});

describe("new setup, prices: several at once", () => {
  const draft = menu();
  const ids = new Set([draft.products[0]!.id, draft.products[2]!.id]);

  it.each([
    { kind: "move", to: draft.categories[1]!.id } as const,
    { kind: "price", priceMinor: 8000 } as const,
    { kind: "visible", on: false } as const,
    { kind: "delete" } as const,
  ])("does $kind to the chosen ones and takes it back", (action) => {
    const made = bulk(draft, ids, action);
    const after = made.change(draft);
    expect(after).not.toEqual(draft);
    expect(made.change(after)).toEqual(after);
    expect(accepted(after)).not.toThrow();
    expect(made.undo(after)).toEqual(draft);
    expect(made.undo(made.undo(after))).toEqual(draft);
  });
});
