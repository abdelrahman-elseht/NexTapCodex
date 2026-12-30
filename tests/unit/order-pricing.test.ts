// The server's order price (domain/order-pricing.ts) against the guest's own cart: the same published catalog goes through the
// guest page's mapping (site-data.ts siteCatalogData, then public catalog-data.js) and the cart's math (cart-order.js
// amounts), and the server must reach the same line prices, offers and total. Also: lines the page no longer offers, the
// café's clock for offers, option lines cut at 60 characters, and old guest pages that send no item ids.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { priceOrder, pricingSource, PRICING_PATHS, type PricingItem, type PricingSource } from "../../workers/phase1-foundation/src/domain/order-pricing";
import { validateOrderDeals, type OrderDeal } from "../../workers/phase1-foundation/src/domain/order-deals";
import { siteCatalogData, type SiteData } from "../../workers/phase1-foundation/src/profile-ui/site/site-data";
import { siteDataFixture } from "../../workers/phase1-foundation/src/profile-ui/site/site-data-fixture";
import type { PublishedCatalog } from "../../workers/phase1-foundation/src/domain/catalog";
import type { LiveOffers } from "../../workers/phase1-foundation/src/profile-ui/profile-view-model";

const publicDir = new URL("../../workers/phase1-foundation/public/profile-assets/", import.meta.url);
const context = createContext({ URL });
for (const file of ["profile-cart-routing.js", "site/cart-order.js", "site/catalog-data.js"]) runInContext(readFileSync(new URL(file, publicDir), "utf8"), context);
type Choice = { id: string; label: string; price: number; soldOut: boolean };
type Group = { label: string; choices: Choice[]; selection: string; max?: number; required?: boolean };
type Mapped = { PRODUCTS: Array<{ id: string; name: string; price: number; options: Group[]; soldOut?: boolean }>; OFFERS: Array<{ cartProductId?: string; title: string; priceMinor?: number; options?: Group[]; soldOut?: boolean }> };
const guest = context as unknown as {
  SiteCatalogData: { map(data: unknown, now: number): Mapped };
  SiteCartOrder: { amounts(lines: unknown[], charges: unknown, mode: string, now: Date): { totalMinor: number; subtotalMinor: number; serviceMinor: number; taxMinor: number; deliveryFeeMinor: number; deals: Array<{ id: string; minor: number }> } };
};

const NOW = new Date("2026-12-16T10:00:00Z");
const future = "2027-06-01T00:00:00.000Z", past = "2026-12-01T00:00:00.000Z";
const g = (en: string, ar: string, values: unknown[], extra: Record<string, unknown> = {}) => ({ id: en.toLowerCase(), title: { en, ar }, values, ...extra });
const v = (en: string, ar: string, priceMinorDelta?: number, extra: Record<string, unknown> = {}) => ({ label: { en, ar }, ...(priceMinorDelta === undefined ? {} : { priceMinorDelta }), ...extra });
const product = (id: string, priceMinor: number, extra: Record<string, unknown> = {}) => ({ id, productCode: id.toUpperCase(), title: { en: `${id} en`, ar: `${id} ar` }, options: [] as unknown[],
  position: 0, statusLabels: {}, imageAssetId: null, categoryIds: ["c1"], priceMinor, ...extra });
// A published catalog in the shape the snapshot stores (catalog.ts PublicCatalogProduct), with every kind of price
const catalog = {
  pageId: "p", revision: 1, categories: [{ id: "c1", title: { en: "Coffee" }, position: 0 }, { id: "c2", title: { en: "Food" }, position: 1 }],
  products: [
    product("latte", 5000, { options: [g("Size", "الحجم", [v("Small", "صغير", 0), v("Large", "كبير", 1500)], { selection: "single", required: true }),
      g("Extras", "إضافات", [v("Shot", "شوت", 1000), v("Syrup", "سيروب", 500, { soldOut: true }), { label: { en: "Cookie" }, productId: "cookie" }, { label: { en: "Old cake" }, productId: "cake" }], { selection: "multi", max: 3 })] }),
    product("cookie", 2000, { categoryIds: ["c2"] }),
    product("tea", 3000),
    product("cake", 4500, { categoryIds: ["c2"], soldOutUntilUtc: future }),
    product("hidden", 1000, { visible: false }),
    product("loose", 1000, { categoryIds: [] }),
    product("croissant", 2500, { categoryIds: ["c2"], options: [{ id: "f", name: "Filling", options: [{ value: "choc", label: { en: "Chocolate", ar: "شوكولاتة" } }, { value: "plain", label: { en: "Plain", ar: "سادة" } }] }] }),
    product("milk", 4000, { options: [{ id: "m", title: { en: "Milk" }, values: ["Oat", "Soy"] }] }),
    product("long", 6000, { options: [g("A very long option group title that goes on and on", "عنوان", [v("and an even longer choice name that passes sixty", "اختيار", 700)])] }),
    product("waffle", 3500, { offer: { priceMinorBefore: 3500, priceMinorAfter: 2000, discount: { type: "fixed", value: 1500 }, badge: null, endsAtUtc: past } }),
  ],
  offers: [{ productIds: ["latte", "cookie"], title: "Morning combo", priceMinor: 6000, badge: null, endsAtUtc: future, options: [g("Drink size", "حجم", [v("Regular", "عادي", 0), v("Big", "كبير", 1000)])] },
    { productIds: ["tea"], priceMinor: 1000, badge: null, endsAtUtc: past }],
} as unknown as PublishedCatalog;
// the schedule's live prices as publication stores them (profile.liveOffers): tea is on offer, waffle's offer ended
const liveOffers = { products: { tea: { priceMinorBefore: 3000, priceMinorAfter: 2400, discount: { type: "fixed", value: 600 }, badge: null, endsAtUtc: future } },
  offers: catalog.offers! } as unknown as LiveOffers;
const charges = { delivery: { taxPercent: 14, deliveryFeeMinor: 2500 }, onsite: { taxPercent: 14, servicePercent: 12 }, pickup: { taxPercent: 14 } };
const ids = ["latte", "cookie", "tea", "croissant", "milk", "long", "waffle", "__bundle_offer_0"];
const deals: OrderDeal[] = [
  { id: "bogo", kind: "buy_get", on: true, buy: 2, get: 1, productIds: ["latte", "tea", "milk"] },
  { id: "side", kind: "buy_get", on: true, buy: 1, get: 1, productIds: ["croissant"], freeIds: ["cookie"], pct: 50 },
  { id: "half", kind: "buy_get", on: true, buy: 0, get: 2, pct: 50, productIds: ["waffle", "long"], minSubtotalMinor: 8000, minAfterOffers: true },
  { id: "ten", kind: "order_off", on: true, pct: 10, minSubtotalMinor: 15000 },
  { id: "fifty", kind: "order_off", on: true, amountMinor: 5000, minSubtotalMinor: 30000 },
  { id: "free", kind: "free_delivery", on: true, minSubtotalMinor: 20000 },
  { id: "off", kind: "order_off", on: false, pct: 50 },
];
validateOrderDeals(deals);
const sourceOf = (overrides: Partial<PricingSource> = {}): PricingSource => ({ products: catalog.products as never, categories: catalog.categories, offers: catalog.offers as never,
  liveOffers: liveOffers as never, charges, deals, best: false, currency: "EGP", ...overrides });

/** The guest page for this catalog in `language`: its products and bundles as catalog.js reads them. */
const guestPage = (language: "en" | "ar") => guest.SiteCatalogData.map({ ...siteCatalogData(catalog, liveOffers), language, currency: "EGP" } as unknown as SiteData, NOW.getTime());
/** A seeded pseudo-random number, so a failure repeats. */
const random = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed / 2 ** 31; };

describe("server order price", () => {
  for (const language of ["en", "ar"] as const) for (const best of [false, true]) it(`matches the guest's cart on 300 random carts (${language}, ${best ? "biggest discount only" : "discounts add up"})`, () => {
    const page = guestPage(language);
    const items = [...page.PRODUCTS.filter((item) => !item.soldOut), ...page.OFFERS.filter((offer) => offer.cartProductId && !offer.soldOut)
      .map((offer) => ({ id: offer.cartProductId!, name: offer.title, price: offer.priceMinor! / 100, options: offer.options ?? [] }))];
    expect(items.map((item) => item.id).sort()).toEqual([...ids].sort());
    const next = random(language === "en" ? 7 : 11);
    for (let run = 0; run < 300; run += 1) {
      const lines = Array.from({ length: 1 + Math.floor(next() * 12) }, () => {
        const item = items[Math.floor(next() * items.length)]!;
        const chosen = item.options.flatMap((group) => {
          const open = group.choices.filter((choice) => !choice.soldOut);
          const picks = group.selection === "multi" ? Math.floor(next() * ((group.max ?? 1) + 1)) : next() < 0.8 ? 1 : 0;
          const count = group.required ? Math.max(1, picks) : picks;   // the window adds nothing with a required group open
          return open.sort(() => next() - 0.5).slice(0, count).map((choice) => ({ name: group.label, value: choice.label, price: choice.price }));
        });
        return { productId: item.id, name: item.name, qty: 1 + Math.floor(next() * 4), chosen,
          priceMinor: Math.round((Math.round((item.price + chosen.reduce((sum, choice) => sum + choice.price, 0)) * 100) / 100) * 100) };
      });
      for (const mode of ["dine_in", "delivery", "pickup"] as const) {
        const cart = guest.SiteCartOrder.amounts(lines, { ...charges, deals: deals.filter((deal) => deal.on), ...(best ? { best: 1 } : {}) }, mode, NOW);
        const wire: PricingItem[] = lines.map((line) => ({ id: line.productId, name: line.name, quantity: line.qty,
          options: line.chosen.map((choice) => Array.from(`${choice.name}: ${choice.value}`).slice(0, 60).join("")) }));
        const server = priceOrder(sourceOf({ best }), wire, { mode, now: NOW, timeZone: "UTC", language })!;
        expect(server.lines.filter((line) => line.problem)).toEqual([]);
        expect(server.lines.map((line) => line.lineMinor)).toEqual(lines.map((line) => line.priceMinor * line.qty));
        expect(server.offers.map(({ id, minor }) => ({ id, minor }))).toEqual(cart.deals.map(({ id, minor }) => ({ id, minor })));
        expect(server.totalMinor).toBe(cart.totalMinor);
        expect(server.subtotalMinor + server.serviceMinor + server.taxMinor + server.deliveryFeeMinor - server.offers.reduce((sum, offer) => sum + offer.minor, 0)).toBe(server.totalMinor);
      }
    }
  });

  it("prices the guest page's demo catalog the same way", () => {
    // the demo café's own catalog (site-data-fixture.ts): linked choices, combos, live offers
    const page = guest.SiteCatalogData.map(siteDataFixture, NOW.getTime());
    const fixture = siteDataFixture as unknown as { catalog: { products: never[]; categories: never[]; offers?: never[] }; liveOffers: never };
    const source = sourceOf({ products: fixture.catalog.products, categories: fixture.catalog.categories, offers: fixture.catalog.offers ?? [], liveOffers: fixture.liveOffers, deals: [] });
    let checked = 0;
    for (const item of page.PRODUCTS.filter((entry) => !entry.soldOut)) {
      const chosen = item.options.flatMap((group) => group.choices.filter((choice) => !choice.soldOut).slice(0, group.selection === "multi" ? group.max ?? 1 : 1));
      const priced = priceOrder(source, [{ id: item.id, name: item.name, quantity: 1, options: chosen.map((choice) => Array.from(`${item.options.find((group) => group.choices.includes(choice))!.label}: ${choice.label}`).slice(0, 60).join("")) }],
        { mode: "dine_in", now: NOW, timeZone: "UTC", language: "en" })!;
      expect(priced.lines[0], item.id).toMatchObject({ lineMinor: Math.round((item.price + chosen.reduce((sum, choice) => sum + choice.price, 0)) * 100) });
      checked += 1;
    }
    expect(checked).toBeGreaterThan(10);
  });

  it("names the lines the page no longer offers and leaves them out of the total", () => {
    const line = (id: string, options?: string[]) => ({ id, name: `${id} (guest)`, quantity: 2, ...(options ? { options } : {}) });
    const priced = priceOrder(sourceOf({ deals: [] }), [line("tea"), line("cake"), line("hidden"), line("loose"), line("nope"), line("__bundle_offer_1"),
      line("latte", ["Extras: Syrup"]), line("latte", ["Extras: cake en"]), line("latte", ["Size: Huge"]), line("waffle")], { mode: "pickup", now: NOW, timeZone: "UTC", language: "en" })!;
    expect(priced.lines.map((entry) => [entry.name, entry.problem ?? entry.lineMinor])).toEqual([
      ["tea en", 4800], ["cake en", "sold_out"], ["hidden en", "gone"], ["loose en", "gone"], ["nope (guest)", "gone"], ["tea en", "gone"],
      ["latte en", "sold_out"], ["latte en", "sold_out"], ["latte en", "option"], ["waffle en", 7000]]);
    // a choice that ran out is named apart from an item that did (the guest's refusal says which)
    expect(priced.lines.map((entry) => entry.soldChoice).filter(Boolean)).toEqual(["Extras: Syrup", "Extras: cake en"]);
    // tea at its live offer price (24.00), waffle at its full price (its offer ended); pickup: 14% tax only
    expect(priced).toMatchObject({ subtotalMinor: 11800, taxMinor: 1652, totalMinor: 13452, currency: "EGP" });
  });

  it("marks a line sold at an offer price, a meal offer included, and not one whose offer ended", () => {
    const line = (id: string) => ({ id, name: id, quantity: 1 });
    const priced = priceOrder(sourceOf({ deals: [] }), [line("tea"), line("__bundle_offer_0"), line("waffle"), line("cookie")], { mode: "pickup", now: NOW, timeZone: "UTC", language: "en" })!;
    expect(priced.lines.map((entry) => [entry.lineMinor, entry.offer ?? false])).toEqual([[2400, true], [6000, true], [3500, false], [2000, false]]);
  });

  it("takes option lines in either language, cut at 60 characters as the guest's request cuts them", () => {
    const long = Array.from("A very long option group title that goes on and on: and an even longer choice name that passes sixty").slice(0, 60).join("");
    const priced = priceOrder(sourceOf({ deals: [] }), [{ id: "long", name: "x", quantity: 1, options: [long] }, { id: "latte", name: "x", quantity: 1, options: ["الحجم: كبير", "Extras: cookie en"] },
      { id: "croissant", name: "x", quantity: 1, options: ["Filling: Chocolate"] }, { id: "milk", name: "x", quantity: 1, options: ["Milk: Soy"] }],
    { mode: "pickup", now: NOW, timeZone: "UTC", language: "en" })!;
    expect(priced.lines.map((entry) => entry.lineMinor)).toEqual([6700, 8500, 2500, 4000]);
  });

  it("ends a choice the request had to cut with …, and still matches one cut at a space", () => {
    const full = "A very long option group title that goes on and on: and an even longer choice name that passes sixty";
    const sent = Array.from(full).slice(0, 60).join("");
    const priced = priceOrder(sourceOf({ deals: [] }), [{ id: "long", name: "x", quantity: 1, options: [sent] }, { id: "latte", name: "x", quantity: 1, options: ["Size: Large"] }],
      { mode: "pickup", now: NOW, timeZone: "UTC", language: "en" })!;
    expect(priced.lines.map((entry) => entry.options)).toEqual([[`${Array.from(sent).slice(0, 59).join("").trimEnd()}…`], ["Size: Large"]]);
    expect(Array.from(priced.lines[0]!.options![0]!).length).toBeLessThanOrEqual(60);
    // the 60th letter is a space: the order routes trim it off what the guest sends
    const spaced = product("spaced", 1000, { options: [g("Bread", "خبز", [v("x".repeat(52) + " y and more", "ا", 100)])] });
    const wire = Array.from(`Bread: ${"x".repeat(52)} y and more`).slice(0, 60).join("");
    expect(wire.endsWith(" ")).toBe(true);
    const found = priceOrder(sourceOf({ deals: [], products: [spaced] as never, offers: [], liveOffers: null }), [{ id: "spaced", name: "x", quantity: 1, options: [wire.trim()] }],
      { mode: "pickup", now: NOW, timeZone: "UTC", language: "en" })!;
    expect(found.lines[0]).toMatchObject({ lineMinor: 1100, options: [`${wire.trim()}…`] });
  });

  it("runs the checkout offers on the café's clock, not the server's", () => {
    // 09:30 in Cairo is 07:30 UTC: a 9-to-10 happy hour is on in Cairo and off on a UTC clock
    const at = new Date("2026-12-16T07:30:00Z");
    const happy: OrderDeal[] = [{ id: "happy", kind: "order_off", on: true, pct: 20, hours: [540, 600] }];
    const order = [{ id: "tea", name: "Tea", quantity: 1 }];
    expect(priceOrder(sourceOf({ deals: happy }), order, { mode: "pickup", now: at, timeZone: "Africa/Cairo", language: "en" })!.offers).toEqual([{ id: "happy", label: "Discount 20%", minor: 480 }]);
    expect(priceOrder(sourceOf({ deals: happy }), order, { mode: "pickup", now: at, timeZone: "UTC", language: "en" })!.offers).toEqual([]);
  });

  it("rounds a percentage item offer once over the discounted units, on the server and in the guest's cart (Job 8 item 10)", () => {
    // 20 units at 20.05 with 50% off: exactly 200.50 off, where rounding each unit (10.025 to 10.03) came to 200.60
    const half: OrderDeal[] = [{ id: "half", kind: "buy_get", on: true, buy: 0, get: 0, pct: 50, productIds: ["bun"] }];
    validateOrderDeals(half);
    const bun = product("bun", 2005);
    const server = priceOrder(sourceOf({ products: [bun] as never, offers: [], liveOffers: null, charges: null, deals: half }), [{ id: "bun", name: "Bun", quantity: 20 }],
      { mode: "pickup", now: NOW, timeZone: "UTC", language: "en" })!;
    expect(server).toMatchObject({ subtotalMinor: 40100, discountMinor: 20050, totalMinor: 20050 });
    const cart = guest.SiteCartOrder.amounts([{ productId: "bun", priceMinor: 2005, qty: 20 }], { deals: half }, "pickup", NOW);
    expect(cart.deals.map(({ id, minor }) => ({ id, minor }))).toEqual([{ id: "half", minor: 20050 }]);
    expect(cart.totalMinor).toBe(20050);
  });

  it("rounds a live percentage product offer once across the line on the guest page and server", () => {
    const bun = product("bun", 2005);
    const offer = { products: { bun: { priceMinorBefore: 2005, priceMinorAfter: 1003, discount: { type: "percent", value: 50 }, endsAtUtc: future } }, offers: [] };
    const source = sourceOf({ products: [bun] as never, offers: [], liveOffers: offer as never, charges: null, deals: [] });
    const mapped = guest.SiteCatalogData.map({ ...siteCatalogData({ ...catalog, products: [bun] } as never, offer as never), language: "en", currency: "EGP" }, NOW.getTime());
    // the unit keeps its fraction (the card still reads 10.03); the cart's line is 20 x 10.025 rounded once (cart.js lineOf)
    expect(mapped.PRODUCTS[0]!.price).toBeCloseTo(10.025, 8);
    expect(mapped.PRODUCTS[0]!.price.toFixed(2)).toBe("10.03");
    const lineMajor = Math.round(mapped.PRODUCTS[0]!.price * 20 * 100) / 100;
    expect(guest.SiteCartOrder.amounts([{ productId: "bun", priceMinor: lineMajor * 100 / 20, qty: 20 }], {}, "pickup", NOW).totalMinor).toBe(20050);
    const server = priceOrder(source, [{ id: "bun", name: "Bun", quantity: 20 }], { mode: "pickup", now: NOW, timeZone: "UTC", language: "en" })!;
    expect(server).toMatchObject({ lines: [{ lineMinor: 20050 }], totalMinor: 20050 });
    // other prices, percentages, choices and quantities: the cart's line (cart.js lineOf, then validItems' priceMinor) and
    // the server's agree to the minor unit, with a buy-one-get-one and 14% tax on top
    const bogo: OrderDeal[] = [{ id: "bogo", kind: "buy_get", on: true, buy: 1, get: 1, productIds: ["p"] }];
    validateOrderDeals(bogo);
    for (const [price, pct, delta, qty] of [[2005, 50, 0, 20], [101, 25, 0, 14], [101, 10, 125, 5], [3333, 33, 50, 7], [1999, 15, 0, 3], [4567, 27, 1005, 99]] as const) {
      const after = Math.round(price * (100 - pct) / 100);
      const item = product("p", price, { options: [g("Add", "إضافة", [v("Yes", "نعم", delta)], { selection: "single" })] });
      const live = { products: { p: { priceMinorBefore: price, priceMinorAfter: after, discount: { type: "percent", value: pct }, endsAtUtc: future } }, offers: [] };
      const page = guest.SiteCatalogData.map({ ...siteCatalogData({ ...catalog, products: [item] } as never, live as never), language: "en", currency: "EGP" }, NOW.getTime()).PRODUCTS[0]!;
      const lineMajor = Math.round((page.price + delta / 100) * qty * 100) / 100;
      const cart = guest.SiteCartOrder.amounts([{ productId: "p", priceMinor: lineMajor * 100 / qty, qty }], { onsite: { taxPercent: 14 }, deals: bogo }, "dine_in", NOW);
      const priced = priceOrder(sourceOf({ products: [item] as never, offers: [], liveOffers: live as never, charges: { onsite: { taxPercent: 14 } } as never, deals: bogo }),
        [{ id: "p", name: "P", quantity: qty, options: ["Add: Yes"] }], { mode: "dine_in", now: NOW, timeZone: "UTC", language: "en" })!;
      expect(priced.lines[0]!.lineMinor, `${price} at ${pct}% x ${qty}`).toBe(Math.round(price * qty * (100 - pct) / 100) + delta * qty);
      expect(priced.totalMinor, `${price} at ${pct}% x ${qty}`).toBe(cart.totalMinor);
      expect(Number.isSafeInteger(priced.totalMinor)).toBe(true);
    }
  });

  it("leaves an order from an old guest page (no item ids) unpriced", () => {
    expect(priceOrder(sourceOf(), [{ id: "tea", name: "Tea", quantity: 1 }, { name: "Latte", quantity: 1 }], { mode: "pickup", now: NOW, timeZone: "UTC", language: "en" })).toBeNull();
  });

  it("reads the published page's pricing parts from D1's json_extract array", () => {
    const menuTimes = [{ id: "b", name: { en: "Breakfast" }, hours: [[480, 720]] }];
    const parts = [catalog.products, catalog.categories, catalog.offers, liveOffers, charges, deals, true, "USD", menuTimes];
    expect(PRICING_PATHS).toHaveLength(parts.length);
    expect(pricingSource(JSON.stringify(parts))).toMatchObject({ best: true, currency: "USD", charges, deals, menuTimes });
    expect(pricingSource(JSON.stringify([catalog.products, null, null, null, null, null, null, null]))).toMatchObject({ categories: [], offers: [], liveOffers: null, charges: null, deals: [], best: false, currency: "EGP" });
    // no catalog, a broken value, or offers that are not valid: no price
    expect(pricingSource(JSON.stringify([null, null, null, null, null, null, null, null]))).toBeNull();
    expect(pricingSource("{")).toBeNull();
    expect(pricingSource(JSON.stringify([[], null, null, null, null, [{ id: "x", kind: "nope", on: true }], null, null]))).toBeNull();
  });
});
