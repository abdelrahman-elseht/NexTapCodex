// The cashier phone's Sold out today page (apps/owner/screens/counter/sold-out-page.tsx): items under their categories,
// a sold-out one with Sell again, a failed save said on its row, and the search. No DOM here: the server side is
// tests/integration/phase1-owner-sold-out.test.ts.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { menuGroups, SoldOutPage } from "@/apps/owner/screens/counter/sold-out-page";
import type { SoldMenu, SoldOut } from "@/apps/owner/screens/counter/use-sold-out";

const menu: SoldMenu = { published: true, categories: [{ id: "coffee", title: { en: "Coffee", ar: "قهوة" } }, { id: "cold", title: { en: "Cold", ar: "بارد" } }],
  products: [
    { id: "latte", title: { en: "Latte", ar: "لاتيه" }, categoryIds: ["coffee", "cold"], soldOutUntilUtc: new Date(Date.now() + 3_600_000).toISOString() },
    { id: "tea", title: { en: "Tea", ar: "شاي" }, categoryIds: ["cold"] },
    { id: "cake", title: { en: "Cake" }, categoryIds: [] },
  ] };
const state = (more: Partial<SoldOut> = {}): SoldOut => ({ menu, loadFailed: false, load: async () => undefined, saving: [], problems: {}, toast: null, set: async () => undefined, count: 1, ...more });
const page = (value: SoldOut, ar = false) => renderToStaticMarkup(createElement(SoldOutPage, { ar, soldOut: value, onBack: () => undefined }));

describe("the cashier's Sold out today page", () => {
  it("lists each item once under its first category, with Sell again only on the sold-out one", () => {
    expect(menuGroups(menu, "", false).map((group) => [group.name, group.items.map((item) => item.id)]))
      .toEqual([["Coffee", ["latte"]], ["Cold", ["tea"]], ["Other items", ["cake"]]]);
    const html = page(state());
    expect(html.match(/Sell again/g)).toHaveLength(1);
    expect(html).toContain("Sold out until 4 AM");
    expect(html.match(/>Sold out<\/button>/g)).toHaveLength(2);
  });

  it("finds an item by either language and says on the row what was not saved", () => {
    expect(menuGroups(menu, "شاي", false).flatMap((group) => group.items.map((item) => item.id))).toEqual(["tea"]);
    expect(menuGroups(menu, "latte", true).flatMap((group) => group.items.map((item) => item.id))).toEqual(["latte"]);
    expect(page(state({ problems: { tea: { kind: "offline", soldOut: true } } }), true)).toContain("لا يوجد إنترنت. لم يُحفظ.");
  });
});
