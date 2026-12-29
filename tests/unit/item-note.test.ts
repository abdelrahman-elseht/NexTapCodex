// The guest's own note on an item (the item window's Note line). It travels as the line's last option, named Note, so it must:
// keep two lines with different notes apart, cross a friend's code whole in any script, cost nothing on the server's price,
// and stay out of the sales totals (a day's row is kept for good and holds no guest's words).
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { priceOrder, type PricingSource } from "../../workers/phase1-foundation/src/domain/order-pricing";
import { summarise } from "../../workers/phase1-foundation/src/domain/order-day-summary";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { renderSitePage } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";

const site = (file: string) => readFileSync(new URL(`../../workers/phase1-foundation/public/profile-assets/${file}`, import.meta.url), "utf8");
type Option = { name: string; value: string };
type Line = { productId: string; name: string; qty: number; options: Option[]; priceMinor: number };
const page = (lang: "en" | "ar") => {
  const json = /id="nextap-site-data">([\s\S]*?)<\/script>/.exec(renderSitePage(northsideDemoProfile, {}))![1]!;
  const ctx = createContext({ URL,
    document: { documentElement: { lang, dataset: {}, style: { getPropertyValue: () => "" } }, addEventListener: () => undefined, getElementById: (id: string) => (id === "nextap-site-data" ? { textContent: json } : null), querySelector: () => null, querySelectorAll: () => [] },
    location: { origin: "https://demo.example", pathname: "/", search: "", hash: "" }, localStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined },
    addEventListener: () => undefined, TextEncoder, TextDecoder, btoa, atob, crypto, Date, JSON, Math, Uint32Array, Uint8ClampedArray }) as Record<string, unknown>;
  ctx.window = ctx; ctx.globalThis = ctx;
  for (const file of ["profile-cart-routing.js", "site/catalog-data.js", "site/cart-order.js", "site/group-cart.js", "site/pager-request.js"]) runInContext(site(file), ctx);
  return ctx as unknown as {
    SiteCatalogData: { embedded(): { PRODUCTS: Array<{ id: string }> } };
    SiteCartOrder: { isValidLine(line: Line, products: unknown): boolean; itemFromLine(line: Line, products: unknown): { key: string; options: Option[] } };
    SitePagerRequest: { body(input: unknown): { items: Array<{ options?: string[] }> } };
    SiteGroup: { toCode(line: Line): [number, number, number, number[][]]; fromCode(code: unknown): Line | null | false; encode(code: unknown): string; decode(text: string): { l: unknown[] } | null };
  };
};
const latte = (note: string, name = "Note"): Line => ({ productId: "honey-oat-latte", name: "Honey oat latte", qty: 1, priceMinor: 900,
  options: [{ name: "Size", value: "Small" }, { name: "Milk", value: "Full cream" }, { name: "Temperature", value: "Hot" }, ...(note ? [{ name, value: note }] : [])] });

describe("the note on an item", () => {
  it("is a valid line, and different notes are different lines", () => {
    const { SiteCartOrder: order, SiteCatalogData } = page("en"), { PRODUCTS } = SiteCatalogData.embedded();
    expect(order.isValidLine(latte("no sugar"), PRODUCTS)).toBe(true);
    expect(order.isValidLine(latte("بدون سكر", "ملاحظة"), PRODUCTS)).toBe(true);
    expect(order.isValidLine(latte("x", "Milk 2"), PRODUCTS)).toBe(false);
    const keys = ["", "no sugar", "extra hot"].map((note) => order.itemFromLine(latte(note), PRODUCTS).key);
    expect(new Set(keys).size).toBe(3);
  });

  it.each(["a", "no sugar", "سكر أقل، بدون ثلج", "🧊 none, please ☕", "ا".repeat(50), "日".repeat(50)])("crosses a friend's code whole: %s", (note) => {
    for (const lang of ["en", "ar"] as const) {
      const { SiteGroup } = page(lang), code = SiteGroup.encode({ f: "0a0b0c0d", t: 1_797_000_000, n: "Mona", p: "", l: [SiteGroup.toCode(latte("")), SiteGroup.toCode(latte(note))] });
      const [plain, noted] = SiteGroup.decode(code)!.l.map((line) => SiteGroup.fromCode(line) as Line);
      expect(plain!.options).toHaveLength(3);
      expect(noted!.options).toHaveLength(4);
      expect(noted!.options[3]).toEqual({ name: lang === "ar" ? "ملاحظة" : "Note", value: note });
    }
  });

  it("still refuses a choice the menu no longer has", () => {
    const { SiteGroup } = page("en"), line = latte("");
    line.options[1] = { name: "Milk", value: "Gone" };
    const code = SiteGroup.encode({ f: "0a0b0c0d", t: 1_797_000_000, n: "", p: "", l: [SiteGroup.toCode(line)] });
    expect(SiteGroup.fromCode(SiteGroup.decode(code)!.l[0])).toBe(false);
    line.options[1] = { name: "No such group", value: "Gone" };
    expect(SiteGroup.fromCode(SiteGroup.decode(SiteGroup.encode({ f: "0a0b0c0d", t: 1_797_000_000, n: "", p: "", l: [SiteGroup.toCode(line)] }))!.l[0])).toBe(false);
  });

  it("goes to the server uncut at its 50 characters", () => {
    const { SitePagerRequest } = page("ar"), note = "ا".repeat(50);
    expect(SitePagerRequest.body({ items: [latte(note, "ملاحظة")] }).items[0]!.options!.at(-1)).toBe(`ملاحظة: ${note}`);
  });

  const source = { currency: "EGP", deals: [], offers: [], categories: [{ id: "c", title: { en: "Coffee" } }], products: [{ id: "tea", title: { en: "Tea" }, categoryIds: ["c"], priceMinor: 3000,
    options: [{ id: "s", title: { en: "Size" }, required: true, values: [{ label: { en: "Large" }, priceMinorDelta: 500 }] }] }] } as unknown as PricingSource;
  const price = (...options: string[]) => priceOrder(source, [{ id: "tea", name: "Tea", quantity: 2, options }], { mode: "dine_in", now: new Date("2026-12-29T10:00:00Z"), timeZone: "UTC", language: "en" })!;

  it("costs nothing on the server, only as the last option, and never stands for a required choice", () => {
    expect(price("Size: Large", "Note: no sugar").lines[0]).toMatchObject({ lineMinor: 7000, options: ["Size: Large", "Note: no sugar"] });
    expect(price("Size: Large", "ملاحظة: بدون سكر").totalMinor).toBe(7000);
    expect(price("Size: Large", "Note: no sugar").detail.lines[0]!.optionMinors).toEqual([1000, 0]);
    expect(price("Note: no sugar", "Size: Large").lines[0]!.problem).toBe("option");
    expect(price("Note: no sugar").lines[0]!.problem).toBe("option");
    expect(price("Size: Large", "Note: ").lines[0]!.problem).toBe("option");
  });

  it("stays out of the day's totals, where the choices are counted", () => {
    const line = { n: "Tea", q: 2, k: "tea", p: 7000, o: ["Size: Large", "Note: no sugar"], om: [1000, 0] };
    const order = { id: "o", at: 1, state: "confirmed", kind: "dine_in", sale: { table: "4", items: [line] } } as unknown as Parameters<typeof summarise>[0][number];
    const text = JSON.stringify(summarise([order], () => 9));
    expect(text).toContain("Size: Large");
    expect(text).not.toContain("no sugar");
  });
});
