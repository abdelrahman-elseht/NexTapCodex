// Checkout offers on the whole menu or on categories: the saved offer holds only the choice, the guest page and the server
// fill in the ids from the same published menu (domain/order-deals.ts resolveDealItems), and both reach the same total.
// Offers that list their items one by one are passed through untouched.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { resolveDealItems, validateOrderDeals, type OrderDeal } from "../../workers/phase1-foundation/src/domain/order-deals";
import { priceOrder, type PricingItem, type PricingSource } from "../../workers/phase1-foundation/src/domain/order-pricing";
import { siteCartSettings } from "../../workers/phase1-foundation/src/profile-ui/site/site-cart-settings";
import type { BusinessProfileViewModel } from "../../workers/phase1-foundation/src/profile-ui/profile-view-model";
import { dealOf, draftOf, savableDeals, sharedItemOffers } from "../../apps/owner/screens/live-editor/editors/order-deal-builder";

const publicDir = new URL("../../workers/phase1-foundation/public/profile-assets/", import.meta.url);
const context = createContext({ URL });
for (const file of ["profile-cart-routing.js", "site/cart-order.js"]) runInContext(readFileSync(new URL(file, publicDir), "utf8"), context);
type Amounts = { totalMinor: number; subtotalMinor: number; taxMinor: number; serviceMinor: number; deals: Array<{ id: string; minor: number }> };
const cart = (context as unknown as { SiteCartOrder: { amounts(lines: unknown[], charges: unknown, mode: string, now: Date): Amounts } }).SiteCartOrder;

const NOW = new Date("2026-12-16T10:00:00Z");
const product = (id: string, priceMinor: number, categoryIds: string[]) => ({ id, productCode: id.toUpperCase(), title: { en: id, ar: id }, options: [], categoryIds, priceMinor });
const categories = [{ id: "coffee" }, { id: "bakery" }, { id: "cold" }];
const menu = [product("latte", 7500, ["coffee"]), product("mocha", 8500, ["coffee"]), product("tea", 3005, ["coffee", "cold"]), product("cookie", 4000, ["bakery"]),
  product("croissant", 5500, ["bakery"]), product("juice", 6000, ["cold"])];
const charges = { delivery: { taxPercent: 14, deliveryFeeMinor: 2000 }, onsite: { taxPercent: 14, servicePercent: 12 }, pickup: {} };

const choices: OrderDeal[] = [
  { id: "all-bogo", kind: "buy_get", on: true, allItems: true, buy: 2, get: 1 },
  { id: "coffee-half", kind: "buy_get", on: true, categoryIds: ["coffee"], buy: 1, get: 1, pct: 50 },
  { id: "two-cats", kind: "buy_get", on: true, categoryIds: ["coffee", "bakery"], buy: 0, get: 0, pct: 20 },
  { id: "any-cookie", kind: "buy_get", on: true, allItems: true, freeIds: ["cookie"], buy: 1, get: 1 },
  { id: "cat-cat", kind: "buy_get", on: true, categoryIds: ["coffee"], freeCategoryIds: ["cold"], buy: 1, get: 1 },
  { id: "item-all", kind: "buy_get", on: true, productIds: ["latte"], freeAllItems: true, buy: 1, get: 1, pct: 30 },
  { id: "gift", kind: "buy_get", on: true, categoryIds: ["bakery"], buy: 0, get: 1, minSubtotalMinor: 20000 },
  { id: "after", kind: "buy_get", on: true, allItems: true, buy: 0, get: 2, pct: 50, minSubtotalMinor: 15000, minAfterOffers: true },
  { id: "list", kind: "buy_get", on: true, productIds: ["juice", "mocha"], buy: 1, get: 1 },
  { id: "ten", kind: "order_off", on: true, pct: 10, minSubtotalMinor: 15000 },
  { id: "free", kind: "free_delivery", on: true, minSubtotalMinor: 20000 },
];

const source = (deals: OrderDeal[], products = menu): PricingSource => ({ products: products as never, categories, offers: [], liveOffers: null, charges, deals, best: false, currency: "EGP" });
const guestCharges = (deals: OrderDeal[], products = menu) => siteCartSettings({ orderDeals: deals, orderCharges: charges, contact: {}, businessName: "Cafe", branches: [], language: "en" } as unknown as BusinessProfileViewModel, products).charges;
const random = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed / 2 ** 31; };
const pickDeals = (next: () => number) => { const taken = choices.filter(() => next() < 0.25); return taken.length ? taken : [choices[Math.floor(next() * choices.length)]!]; };

describe("offers on the whole menu and on categories", () => {
  it("are valid as saved, and keep their 50-item limit on lists only", () => {
    expect(() => validateOrderDeals(choices)).not.toThrow();
    const many = Array.from({ length: 80 }, (_, index) => product(`p${index}`, 1000, ["coffee"]));
    const [filled] = resolveDealItems([choices[0]!], many);
    expect(filled!.productIds).toHaveLength(80);
  });

  it.each([
    ["no items at all", { buy: 1, get: 1 }],
    ["a list and the whole menu", { buy: 1, get: 1, productIds: ["latte"], allItems: true }],
    ["the whole menu twice", { buy: 1, get: 1, allItems: true, freeAllItems: true }],
    ["the same category bought and given", { buy: 1, get: 1, categoryIds: ["coffee"], freeCategoryIds: ["coffee"] }],
    ["something given with nothing bought", { buy: 0, get: 1, productIds: ["latte"], freeAllItems: true }],
    ["a flag that is not true", { buy: 1, get: 1, allItems: false }],
    ["an empty category list", { buy: 1, get: 1, categoryIds: [] }],
  ])("refuses %s", (_name, fields) => {
    expect(() => validateOrderDeals([{ id: "x", kind: "buy_get", on: true, ...fields }])).toThrow("invalid_order_deals");
  });

  it("leaves offers with listed items exactly as they were", () => {
    const listed: OrderDeal[] = [{ id: "a", kind: "buy_get", on: true, productIds: ["latte"], buy: 1, get: 1 }, { id: "b", kind: "order_off", on: true, pct: 5 }];
    expect(resolveDealItems(listed, menu)).toEqual(listed);
    expect(resolveDealItems(listed, menu)[0]).toBe(listed[0]);
    expect(resolveDealItems(listed, [])).toEqual(listed);
  });

  it("give the narrower choice the items both sides name, and drop an offer with nothing left", () => {
    const of = (id: string) => resolveDealItems([choices.find((deal) => deal.id === id)!], menu)[0]!;
    expect(of("any-cookie").productIds).toEqual(["latte", "mocha", "tea", "croissant", "juice"]);
    expect(of("item-all").freeIds).toEqual(["mocha", "tea", "cookie", "croissant", "juice"]);
    expect(of("cat-cat")).toMatchObject({ productIds: ["latte", "mocha"], freeIds: ["tea", "juice"] });
    expect(resolveDealItems([{ id: "gone", kind: "buy_get", on: true, categoryIds: ["removed"], buy: 1, get: 1 }], menu)).toEqual([]);
  });

  it("send the guest page ids only, and no offer at all when none is left", () => {
    const sent = guestCharges(choices)!.deals!;
    expect(sent).toHaveLength(choices.length);
    for (const deal of sent) expect(Object.keys(deal).filter((key) => /allItems|categoryIds|freeAll|freeCategory/i.test(key))).toEqual([]);
    expect(guestCharges([{ id: "gone", kind: "buy_get", on: true, categoryIds: ["removed"], buy: 1, get: 1 }])).toEqual(charges);
  });

  it("take in an item added to the menu later, on both sides", () => {
    const grown = [...menu, product("flat", 8000, ["coffee"])];
    const half = choices.filter((deal) => deal.id === "coffee-half");
    const lines = [{ productId: "flat", priceMinor: 8000, qty: 2 }];
    expect(cart.amounts(lines, guestCharges(half, grown), "pickup", NOW).totalMinor).toBe(12000);
    const priced = priceOrder(source(half, grown), [{ id: "flat", name: "flat", quantity: 2 }], { mode: "pickup", now: NOW, timeZone: "Africa/Cairo", language: "en" });
    expect(priced!.totalMinor).toBe(12000);
  });

  it("price 2000 random carts the same on the guest's phone and the server", () => {
    const next = random(41);
    for (let round = 0; round < 2000; round += 1) {
      const deals = pickDeals(next);
      const mode = (["delivery", "dine_in", "pickup"] as const)[round % 3]!;
      const items: PricingItem[] = menu.filter(() => next() < 0.5).map((item) => ({ id: item.id, name: item.id, quantity: 1 + Math.floor(next() * 5) }));
      if (!items.length) continue;
      const lines = items.map((item) => ({ productId: item.id!, priceMinor: menu.find((one) => one.id === item.id)!.priceMinor, qty: item.quantity }));
      const guest = cart.amounts(lines, guestCharges(deals), mode, NOW);
      const server = priceOrder(source(deals), items, { mode, now: NOW, timeZone: "Africa/Cairo", language: "en" })!;
      const note = `round ${round}: ${deals.map((deal) => deal.id).join(",")} ${mode}`;
      expect(server.totalMinor, note).toBe(guest.totalMinor);
      expect(server.offers.map(({ id, minor }) => ({ id, minor })), note).toEqual(guest.deals.map(({ id, minor }) => ({ id, minor })));
    }
  });

  it("are read back and saved again unchanged by the owner's card", () => {
    for (const deal of choices) expect(dealOf(draftOf(deal), "en"), deal.id).toEqual(deal);
    expect(savableDeals(choices.map((deal) => dealOf(draftOf(deal), "en")))).toEqual(choices);
  });

  it("warn about items shared through a category", () => {
    const drafts = [choices.find((deal) => deal.id === "coffee-half")!, choices.find((deal) => deal.id === "list")!].map(draftOf);
    expect(sharedItemOffers(drafts, menu).get("list")?.itemIds).toEqual(["mocha"]);
  });
});
