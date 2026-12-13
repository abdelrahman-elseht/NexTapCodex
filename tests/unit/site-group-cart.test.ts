import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

// Exercises how a friend's group-cart code is applied to the collecting phone's cart, without a DOM.
const script = new URL("../../workers/phase1-foundation/public/profile-assets/site/group-cart.js", import.meta.url);
const context = createContext({
  document: { documentElement: { lang: "en" } },
  addEventListener: () => undefined,
  __nextapSiteData: { catalog: { pageId: "page-1" } },
  SiteEscape: { html: (value: string) => value },
  SiteCartOrder: {},
});
(context as { window?: unknown }).window = context;
runInContext(readFileSync(script, "utf8"), context);

type Line = { productId: string; name: string; qty: number; options: { name: string; value: string }[] };
type Applied = { mine: Line[]; gone: Line[]; added: Line[] };
const apply = (context as unknown as { SiteGroup: { apply(mine: Line[], before: [string, number][] | undefined, lines: Line[]): Applied } }).SiteGroup.apply;

const line = (productId: string, name: string, qty: number): Line => ({ productId, name, qty, options: [] });
const key = (l: Line) => JSON.stringify([l.productId, []]);
const sent = (lines: Line[]): [string, number][] => lines.map(l => [key(l), l.qty]);

describe("group cart: applying a friend's code", () => {
  it("adds a first code to what the collector already has, never replacing it", () => {
    const result = apply([line("tea", "Tea", 1)], undefined, [line("latte", "Latte", 1), line("tea", "Tea", 1)]);
    expect(result.mine.map(l => [l.name, l.qty])).toEqual([["Tea", 2], ["Latte", 1]]);
    expect(result.gone).toEqual([]);
  });

  it("replaces only that friend's earlier items when they send again: 1 then 2 leaves 2, not 3", () => {
    const first = [line("latte", "Latte", 1)];
    const cart = apply([line("tea", "Tea", 1)], undefined, first).mine;
    const result = apply(cart, sent(first), [line("latte", "Latte", 2)]);
    expect(result.mine.map(l => [l.name, l.qty])).toEqual([["Tea", 1], ["Latte", 2]]);
    expect(result.gone).toEqual([]);
    expect(result.added.map(l => [l.name, l.qty])).toEqual([["Latte", 1]]);
  });

  it("reports what the friend dropped, so the collector can keep the cappuccino when they only added a Pepsi", () => {
    const first = [line("cap", "Cappuccino", 1)];
    const cart = apply([], undefined, first).mine;
    const result = apply(cart, sent(first), [line("pepsi", "Pepsi", 1)]);
    expect(result.mine.map(l => [l.name, l.qty])).toEqual([["Pepsi", 1]]);
    expect(result.gone.map(l => [l.name, l.qty])).toEqual([["Cappuccino", 1]]);
    expect(result.added.map(l => [l.name, l.qty])).toEqual([["Pepsi", 1]]);
  });

  it("never offers back more than the cart held, and offers nothing the collector already removed", () => {
    const first = [line("cap", "Cappuccino", 2), line("cake", "Cake", 1)];
    const cart = apply([], undefined, first).mine.filter(l => l.productId !== "cake");
    cart[0]!.qty = 1;
    const result = apply(cart, sent(first), [line("pepsi", "Pepsi", 1)]);
    expect(result.gone.map(l => [l.name, l.qty])).toEqual([["Cappuccino", 1]]);
    expect(result.mine.map(l => l.name)).toEqual(["Pepsi"]);
  });
});
