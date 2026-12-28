import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CatalogDraft } from "@/apps/owner/screens/catalog/catalog-model";
import type { MenuReading } from "@/apps/owner/screens/onboarding/api";
import { joinMenu, type MenuPart } from "@/apps/owner/screens/onboarding/menu-parts";
import { addDoubts, takeReading } from "@/apps/owner/screens/setup/screens/menu-model";
import PricesScreen from "@/apps/owner/screens/setup/screens/prices";

/** What the screen is given: the frame's page and the menu step's draft and marks. */
const given = vi.hoisted(() => ({ locale: "en", menu: null as unknown, unsure: {} as unknown }));

vi.mock("@/apps/owner/screens/setup/step", () => ({
  useSetup: () => ({ locale: given.locale, model: { language: "en" }, businessId: "b1", pageId: "p1", go: vi.fn() }),
  useStepFrame: vi.fn(),
}));
vi.mock("@/apps/owner/screens/setup/reading", () => ({ useUploads: () => ({ menu: [] }) }));
vi.mock("@/apps/owner/screens/setup/screens/use-menu", () => ({
  useMenu: () => ({ menu: given.menu, marks: { unsure: given.unsure }, arriving: false, problem: "", language: "en", change: vi.fn(), flush: vi.fn(), mark: vi.fn(), retry: vi.fn() }),
}));

const row = (price: string) => ({ values: { section: "Coffee", "name EN": "Iced latte", price } });
const part = (id: string, ...prices: string[]): MenuPart => ({ ids: [id], reading: { rows: prices.map(row), addOns: [], csv: "section,name EN,price", images: [{ imageId: id, status: "menu_read", rows: prices.length }] } as unknown as MenuReading });

/** The path of the app: the readings are joined, the menu step takes them in, the prices screen draws what it marked. */
function pricesAfter(presses: MenuPart[][], locale = "en") {
  let menu = { categories: [], products: [], revision: 0 } as unknown as CatalogDraft;
  let unsure: ReturnType<typeof takeReading>["unsure"] = {};
  const taken = new Set<string>();
  for (const parts of presses) {
    const result = takeReading(menu, joinMenu(parts, parts.flatMap((each) => each.ids))!, "en", taken);
    menu = result.draft;
    unsure = addDoubts(unsure, result.unsure);
    for (const key of result.keys) taken.add(key);
  }
  Object.assign(given, { locale, menu, unsure });
  return { menu, markup: renderToStaticMarkup(<PricesScreen />) };
}

describe("new setup, one dish printed at two prices", () => {
  it.each([["en", "1 price was hard to read"], ["ar", "سعر واحد لم يظهر بوضوح"]])("says which price to check when both are in one press (%s)", (locale, words) => {
    const { menu, markup } = pricesAfter([[part("a", "80", "90")]], locale);
    expect(menu.products.map((product) => product.priceMinor)).toEqual([8000]);
    expect(markup).toContain('data-doubts="1"');
    expect(markup).toContain(words);
  });

  it("says it too when the other price is on a page read later, and keeps the price the menu has", () => {
    const first = part("a", "80");
    expect(pricesAfter([[first]]).markup).not.toContain("data-doubts");
    const { menu, markup } = pricesAfter([[first], [first, part("b", "90")]]);
    expect(menu.products.map((product) => product.priceMinor)).toEqual([8000]);
    expect(markup).toContain('data-doubts="1"');
  });

  it("says nothing when the later page prints the same price", () => {
    const first = part("a", "80");
    expect(pricesAfter([[first], [first, part("b", "80")]]).markup).not.toContain("data-doubts");
  });
});
