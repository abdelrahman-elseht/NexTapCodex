import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { siteDataForProfile } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { northsideDemoProfileAr } from "../../workers/phase1-foundation/src/profile-ui/site/site-demo-ar";
import type { SiteData } from "../../workers/phase1-foundation/src/profile-ui/site/site-data";

// The page's own scripts, as the page loads them: the catalog adapter, the charge routing, then the cart helpers.
const publicDir = new URL("../../workers/phase1-foundation/public/profile-assets/", import.meta.url);
const context = createContext({ URL });
for (const file of ["site/catalog-data.js", "profile-cart-routing.js", "site/cart-order.js"]) runInContext(readFileSync(new URL(file, publicDir), "utf8"), context);

interface Option { name: string; value: string }
interface Product { id: string; name: string; desc: string; longDesc: string; price: number; options: Array<{ label: string; choices: Array<{ label: string }> }>; details?: { tags: string[]; facts: Array<{ label: string; value: string }>; includes: string[] } }
interface Offer { title: string; detail: string }
interface Line { productId: string; name: string; qty: number; options: Option[]; priceMinor: number }
const { SiteCatalogData: adapter, SiteCartOrder: cart } = context as unknown as {
  SiteCatalogData: { map(data: SiteData, now: number): { PRODUCTS: Product[]; OFFERS: Offer[] } };
  SiteCartOrder: {
    itemFromLine(line: Line, products: Product[]): Line & { key: string };
    isValidLine(line: Line, products: Product[]): boolean;
    toStored(items: Line[], now: number): unknown;
    fromStored(saved: unknown, now: number): Line[] | null;
  };
};
const NOW = Date.parse("2026-12-12T03:00:00Z");
const english = adapter.map(siteDataForProfile(northsideDemoProfile), NOW).PRODUCTS;
const arabic = adapter.map(siteDataForProfile(northsideDemoProfileAr), NOW).PRODUCTS;

// What the guest's storage holds after the page saves, read back as the other page reads it.
const reopen = (items: Line[], products: Product[]) => cart.fromStored(JSON.parse(JSON.stringify(cart.toStored(items, NOW))), NOW)!.map((line) => cart.itemFromLine(line, products));
const pick = (products: Product[], id: string, choices: number[]): Line => {
  const product = products.find((candidate) => candidate.id === id)!;
  return { productId: id, name: product.name, qty: 1, priceMinor: Math.round(product.price * 100),
    options: choices.map((choice, group) => ({ name: product.options[group]!.label, value: product.options[group]!.choices[choice]!.label })) };
};

describe("a demo cart moves between the English and Arabic pages", () => {
  it("keeps English catalog text English while carrying Arabic labels for matching", () => {
    const mapped = adapter.map(siteDataForProfile(northsideDemoProfile), NOW);
    const shown = mapped.PRODUCTS.flatMap((product) => [product.name, product.desc, product.longDesc,
      ...product.options.flatMap((group) => [group.label, ...group.choices.map((choice) => choice.label)]),
      ...(product.details?.tags ?? []), ...(product.details?.facts ?? []).flatMap((fact) => [fact.label, fact.value]),
      ...(product.details?.includes ?? [])]);
    expect([...shown, ...mapped.OFFERS.flatMap((offer) => [offer.title, offer.detail])].some((text) => /[\u0600-\u06FF]/u.test(text))).toBe(false);
  });

  it("counts a cart saved in Arabic, after an item was removed there, on the English page", () => {
    const onArabic = reopen([pick(arabic, "cappuccino", [1, 2, 1]), pick(arabic, "honey-oat-latte", [0, 0])], arabic);
    expect(onArabic.every((item) => cart.isValidLine(item, arabic))).toBe(true);
    // the guest removes the latte while the page is in Arabic, so the cart is saved again in Arabic
    const onEnglish = reopen(onArabic.slice(0, 1), english);
    expect(onEnglish).toHaveLength(1);
    expect(onEnglish[0]!.name).toBe("House cappuccino");
    expect(onEnglish[0]!.options).toEqual([{ name: "Size", value: "Medium" }, { name: "Milk", value: "Oat" }, { name: "Temperature", value: "Iced" }]);
    expect(cart.isValidLine(onEnglish[0]!, english)).toBe(true);
  });

  it("counts a cart saved in English on the Arabic page, and back again", () => {
    const onArabic = reopen([pick(english, "cappuccino", [1, 2, 1])], arabic);
    expect(cart.isValidLine(onArabic[0]!, arabic)).toBe(true);
    expect(onArabic[0]!.options.map((option) => option.value)).not.toContain("Oat");
    const back = reopen(onArabic, english);
    expect(back[0]!.options.map((option) => option.value)).toEqual(["Medium", "Oat", "Iced"]);
    expect(cart.isValidLine(back[0]!, english)).toBe(true);
  });
});
