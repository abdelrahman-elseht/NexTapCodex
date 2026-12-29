// Covers the guest item window's option rules (owner, Dec 16): every group opens empty (the owner's stored default is not
// used), "Add to cart" pressed with a required group still open adds nothing and names that group (owner, Dec 29; it was a grey
// "Pick your options" before), and an edited cart line keeps its choices. Runs catalog.js's own selectedFor/missingChoice/syncOptionGroups with stand-in page elements, and
// reads openSheet from the source. Excludes the real window drawing (tests/e2e/customer-view.spec.ts).
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { SITE_COPY_AR } from "../../workers/phase1-foundation/src/profile-ui/site/site-copy";
import { siteDataFixture } from "../../workers/phase1-foundation/src/profile-ui/site/site-data-fixture";
import type { SiteData } from "../../workers/phase1-foundation/src/profile-ui/site/site-data";

const site = new URL("../../workers/phase1-foundation/public/profile-assets/site/", import.meta.url);
const source = readFileSync(new URL("catalog.js", site), "utf8");
const NOW = Date.parse("2026-12-08T18:35:00Z");

interface Choice { id: string; label: string; soldOut?: boolean }
interface Group { id: string; label: string; required?: boolean; selection?: string; max?: number; choices: Choice[] }
interface Product { options: Group[]; soldOut?: boolean }

// The window's option code, cut from catalog.js between selectedFor and choiceRow, with stand-in page elements.
function windowWith(product: Product, choices: Record<string, string[]>, editing: unknown = null) {
  const code = source.slice(source.indexOf("const selectedFor"), source.indexOf("// One row that is picked"));
  const row = () => ({ attrs: {} as Record<string, string>, setAttribute(k: string, v: string) { this.attrs[k] = v; }, removeAttribute(k: string) { delete this.attrs[k]; } });
  const addCartBtn = { disabled: false, textContent: "" };
  const wraps = product.options.map((group) => {
    const rows = { children: group.choices.map(row) }, badge = { firstChild: { data: group.required ? "Required" : "Optional" } }, on = new Set<string>();
    return { offsetTop: 0, on, badge, classList: { contains: (name: string) => on.has(name), toggle: (name: string, want: boolean) => { if (want) on.add(name); else on.delete(name); } },
      querySelector: (selector: string) => (selector === ".og-req" ? badge : rows) };
  });
  const context = createContext({
    SiteCopy: { t: (key: string, vars?: { name: string }) => key.replace("{name}", vars?.name ?? "") }, el: () => ({}),
    current: product, sheetState: { qty: 1, choices }, editing, addLabelTimer: undefined as unknown, addCartBtn,
    builtGroups: new Map([[product, wraps]]), sheetBox: { scrollTo() {}, contains: () => true }, reduceMotion: { matches: true }, move() {}, updatePrice: () => {}, noteBox: {},
  });
  runInContext(`${code}\nthis.sync = syncOptionGroups; this.press = askMissing;`, context);
  return { addCartBtn, wraps, press: () => (context as unknown as { press(): boolean }).press(), sync: () => (context as unknown as { sync(): void }).sync(), context: context as unknown as Record<string, unknown> };
}

const latte: Product = {
  options: [
    { id: "size", label: "Size", required: true, selection: "single", choices: [{ id: "Small", label: "Small" }, { id: "Large", label: "Large" }] },
    { id: "milk", label: "Milk", required: true, selection: "single", choices: [{ id: "Whole", label: "Whole" }, { id: "Oat", label: "Oat" }] },
    { id: "extras", label: "Extras", selection: "multi", max: 2, choices: [{ id: "Shot", label: "Shot" }] },
  ],
};

describe("item window: no preselected choices", () => {
  it("a product with required groups and owner defaults maps without any default, so the window starts with nothing picked", () => {
    const data = structuredClone(siteDataFixture) as unknown as SiteData;
    (data.catalog.products[0] as unknown as { options: unknown[] }).options = [
      { id: "size", title: { en: "Size" }, values: ["Small", "Large"], defaultValue: "Small", required: true },
      { id: "milk", title: { en: "Milk" }, values: [{ label: { en: "Whole" } }, { label: { en: "Oat" } }], defaultValue: "Oat", required: true },
    ];
    const adapterContext = createContext({});
    runInContext(readFileSync(new URL("catalog-data.js", site), "utf8"), adapterContext);
    const { PRODUCTS } = (adapterContext as unknown as { SiteCatalogData: { map(d: SiteData, n: number): { PRODUCTS: Array<{ options: object[] }> } } }).SiteCatalogData.map(data, NOW);
    expect(PRODUCTS[0]!.options.every((group) => !("defaultId" in group) && !("defaultIds" in group))).toBe(true);
    // startChoices seeds each group from the edited cart line only; adding starts every group empty, in the window and on a turned card
    const open = source.slice(source.indexOf("function startChoices"), source.indexOf("window.sheetCarousel?.reset()"));
    expect(open).toMatch(/choices: Object\.fromEntries\(p\.options\.map\(\(group\) => \[group\.id, edit\s+\? [^\n]+\n\s+: \[\]\]\)\)/);
    expect(source).not.toMatch(/defaultIds?\b/);
  });

  it("stays Add to cart with a required group open, and a press names that group, marks it and adds nothing", () => {
    const { addCartBtn, sync, press, wraps, context } = windowWith(latte, { size: [], milk: [], extras: [] });
    sync();
    expect(addCartBtn).toMatchObject({ disabled: false, textContent: "Add to cart" });
    expect(press()).toBe(true);   // the add stops here (addToCart: if (askMissing()) return)
    expect(source).toContain("if (askMissing()) return;");
    expect(addCartBtn.textContent).toBe("Choose: Size");
    expect(wraps[0]).toMatchObject({ badge: { firstChild: { data: "Choose one" } } });
    expect([...wraps[0]!.on]).toEqual(["is-missing"]);
    // the pick clears it, and the button names the next one still open
    (context.sheetState as { choices: Record<string, string[]> }).choices.size = ["Large"];
    sync();
    expect([[...wraps[0]!.on], wraps[0]!.badge.firstChild.data, addCartBtn.textContent]).toEqual([[], "Required", "Choose: Milk"]);
    (context.sheetState as { choices: Record<string, string[]> }).choices.milk = ["Oat"];
    expect(press()).toBe(false);
    sync();
    expect(addCartBtn).toMatchObject({ disabled: false, textContent: "Add to cart" });
  });

  it("an optional-only product is ready at once, and a sold out product stays Sold out", () => {
    const plain = windowWith({ options: [latte.options[2]!] }, { extras: [] });
    plain.sync();
    expect(plain.addCartBtn).toMatchObject({ disabled: false, textContent: "Add to cart" });
    const sold = windowWith({ ...latte, soldOut: true }, { size: ["Large"], milk: ["Oat"], extras: [] });
    sold.sync();
    expect(sold.addCartBtn).toMatchObject({ disabled: true, textContent: "Sold out" });
  });

  it("editing a cart line says Update item and keeps that line's choices", () => {
    const edit = windowWith(latte, { size: ["Large"], milk: ["Oat"], extras: [] }, { item: {} });
    edit.sync();
    expect(edit.addCartBtn).toMatchObject({ disabled: false, textContent: "Update item" });
    const open = source.slice(source.indexOf("function startChoices"), source.indexOf("window.sheetCarousel?.reset()"));
    expect(open).toContain("edit.item.options.some((option) => option.name === group.label && option.value === choice.label)");
  });

  it("leaves the Added and Add another labels alone after an add", () => {
    const after = windowWith(latte, { size: ["Large"], milk: ["Oat"], extras: [] });
    after.context.addLabelTimer = 7;
    after.addCartBtn.textContent = "Add another";
    after.sync();
    expect(after.addCartBtn.textContent).toBe("Add another");
  });

  it("has the Arabic words for the missing choice", () => {
    expect(SITE_COPY_AR["Choose: {name}"]).toBe("اختر {name}");
    expect(SITE_COPY_AR["Choose one"]).toBe("اختر واحدًا");
  });
});
