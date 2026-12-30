import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { siteDataFixture } from "../../workers/phase1-foundation/src/profile-ui/site/site-data-fixture";
import type { SiteData } from "../../workers/phase1-foundation/src/profile-ui/site/site-data";

// An item in several categories on the guest page: a copy under each, and one in All, search and the counts.
const site = "workers/phase1-foundation/public/profile-assets/site/";
const source = readFileSync(`${site}catalog.js`, "utf8");

interface Item { id: string; section: string }

/** catalog.js's own lines that build the lists, run over what catalog-data.js maps. */
function lists(data: SiteData) {
  const context = createContext({});
  runInContext(readFileSync(`${site}catalog-data.js`, "utf8"), context);
  Object.assign(context, { data, NOW: Date.parse("2026-12-08T18:35:00Z") });
  const line = (start: string) => source.split("\n").find((each) => each.startsWith(start)) ?? "";
  const code = [line("  const inSection ="), line("  const items ="), line("  const listOf =")].join("\n");
  return runInContext(`const mapped = SiteCatalogData.map(data, NOW), PRODUCTS = mapped.PRODUCTS, CHIPS = mapped.CHIPS;
    ${code}
    Object.fromEntries(CHIPS.map((chip, i) => [chip.category ?? "all", listOf(i).map((p) => p.id)]));`, context) as Record<string, string[]>;
}

const product = (id: string, position: number, ...categoryIds: string[]) =>
  ({ id, productCode: id, title: { en: id }, options: [], position, imageAssetId: null, categoryIds, priceMinor: 500 });

describe("the guest menu with an item in several categories", () => {
  it("lists it in each of its categories, once in All, and the copies share id, price and sold out", () => {
    const data = { ...siteDataFixture, liveOffers: undefined, presentation: undefined, catalog: { offers: [],
      categories: [{ id: "breakfast", title: { en: "Breakfast" }, position: 0 }, { id: "bakery", title: { en: "Bakery" }, position: 1 }, { id: "coffee", title: { en: "Coffee" }, position: 2 }],
      products: [{ ...product("croissant", 0, "bakery", "breakfast"), soldOutUntilUtc: "2027-01-01T00:00:00Z" }, product("bun", 1, "bakery"), product("latte", 2, "coffee", "breakfast")] } } as unknown as SiteData;
    expect(lists(data)).toEqual({ all: ["croissant", "latte", "bun"], breakfast: ["croissant", "latte"], bakery: ["croissant", "bun"], coffee: ["latte"] });

    const context = createContext({});
    runInContext(readFileSync(`${site}catalog-data.js`, "utf8"), context);
    const mapped = (context as unknown as { SiteCatalogData: { map(d: SiteData, now: number): { PRODUCTS: Array<Item & { price: number; soldOut?: boolean }> } } }).SiteCatalogData.map(data, Date.parse("2026-12-08T18:35:00Z"));
    const copies = mapped.PRODUCTS.filter((each) => each.id === "croissant");
    expect(copies.map((each) => [each.section, each.price, each.soldOut])).toEqual([["breakfast", 5, true], ["bakery", 5, true]]);
  });

  it("goes over the single list for All's cards, the search and the counts under a category", () => {
    expect(source).toContain("CHIPS[i].category === null ? items : inSection(CHIPS[i].category)");
    expect(source).toContain("itemsText(listOf(n).length)");
    expect(readFileSync(`${site}quick-add.js`, "utf8")).toContain("q.id !== p.id");
  });
});
