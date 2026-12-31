// Covers which category pages get the Filters button (catalog.js, addSift): from two items up, when there is something to
// sort or filter. Runs catalog.js on a stand-in page. Excludes what the button does (tests/e2e/journey-j5-guest.spec.ts).
import { describe, expect, it } from "vitest";
import { loadMenu } from "./site-menu-load";

/** For each category's page, whether it was built with a Filters button. */
function filtersOn(menu: number[][]) {
  const { made, page } = loadMenu(menu);
  const bars = () => made.filter((node) => node.className === "sift").length;
  return menu.map((_, i) => { const before = bars(); page(i + 1); return bars() > before; });
}

describe("category filters", () => {
  it("shows on a category of two items with different prices, and not on a single item", () => {
    expect(filtersOn([[1000, 2000], [1000]])).toEqual([true, false]);
  });

  it("stays away when two items leave nothing to sort or filter", () => {
    expect(filtersOn([[1000, 1000], [1000, 2000]])).toEqual([false, true]);
  });
});
