// The demo café's 15 sample checkout offers (profile-ui/demo-order-deals.ts): valid, seeded unchanged into the public demo
// (tests/fixtures/public-demo/owner-link.sql), each one made and read back by the owner's offer builder
// (order-deal-builder.ts), and each one applied by the guest's cart (public site cart-order.js) in an order that fits it.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { validateOrderDeals, type OrderDeal } from "../../workers/phase1-foundation/src/domain/order-deals";
import { demoOrderDeals } from "../../workers/phase1-foundation/src/profile-ui/demo-order-deals";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { siteDataFixture } from "../../workers/phase1-foundation/src/profile-ui/site/site-data-fixture";
import { SHORTCUTS, dealOf, dealSentence, draftFromShortcut, draftOf, savableDeals, sharedItemOffers } from "../../apps/owner/screens/live-editor/editors/order-deal-builder";

const publicDir = new URL("../../workers/phase1-foundation/public/profile-assets/", import.meta.url);
const context = createContext({ URL });
runInContext(readFileSync(new URL("profile-cart-routing.js", publicDir), "utf8"), context);
runInContext(readFileSync(new URL("site/cart-order.js", publicDir), "utf8"), context);
type Applied = { id: string; minor: number };
const cart = (context as unknown as { SiteCartOrder: { amounts(lines: unknown[], charges: unknown, modeId: string, now?: Date): { deals: Applied[]; totalMinor: number } } }).SiteCartOrder;

const deals = demoOrderDeals("en");
const price = (id: string) => (siteDataFixture.catalog.products as unknown as Array<{ id: string; priceMinor: number }>).find((product) => product.id === id)!.priceMinor;
const line = (productId: string, qty = 1) => ({ productId, priceMinor: price(productId), qty });
const charges = { delivery: { deliveryFeeMinor: 114 }, onsite: {}, pickup: {} };
/** Applies one sample offer alone, so each is checked on its own. */
const apply = (id: string, lines: unknown[], mode: string, now: Date) => {
  const deal = deals.find((entry) => entry.id === id)!;
  return cart.amounts(lines, { ...charges, deals: [deal] }, mode, now).deals.find((entry) => entry.id === id)?.minor ?? 0;
};
// Local times on the test machine's clock, as the cart reads them.
const mon9 = new Date(2026, 11, 14, 9, 0), wed16 = new Date(2026, 11, 16, 16, 0), fri12 = new Date(2026, 11, 18, 12, 0), tue20 = new Date(2026, 11, 15, 20, 0);

describe("the 15 sample offers", () => {
  it("are 15 valid offers with different ids, in both page languages", () => {
    expect(deals).toHaveLength(15);
    expect(() => validateOrderDeals(deals)).not.toThrow();
    expect(() => validateOrderDeals(demoOrderDeals("ar"))).not.toThrow();
    expect(new Set(deals.map((deal) => deal.id)).size).toBe(15);
    expect(northsideDemoProfile.orderDeals).toEqual(deals);
  });

  it("cover every reward and condition the builder offers", () => {
    const has = (test: (deal: OrderDeal) => boolean) => deals.some(test);
    expect(new Set(deals.map((deal) => deal.kind))).toEqual(new Set(["free_delivery", "buy_get", "order_off"]));
    expect([has((d) => Boolean(d.freeIds)), has((d) => d.buy === 0 && d.get === 0), has((d) => d.buy === 0 && d.get! > 0), has((d) => Boolean(d.pct) && d.kind === "buy_get"),
      has((d) => Boolean(d.amountMinor)), has((d) => Boolean(d.hours)), has((d) => Boolean(d.modes)), has((d) => Boolean(d.days)), has((d) => Boolean(d.from && d.to)),
      has((d) => Boolean(d.minSubtotalMinor))]).not.toContain(false);
  });

  it("only use items of the demo menu", () => {
    const ids = new Set((siteDataFixture.catalog.products as unknown as Array<{ id: string }>).map((product) => product.id));
    for (const deal of deals) for (const id of [...(deal.productIds ?? []), ...(deal.freeIds ?? [])]) expect(ids.has(id), `${deal.id}: ${id}`).toBe(true);
  });

  it("are seeded unchanged into the public demo's page", () => {
    const sql = readFileSync(new URL("../fixtures/public-demo/owner-link.sql", import.meta.url), "utf8");
    const seeded = /'\$\.orderDeals',json\('(.*)'\)\)/.exec(sql)?.[1];
    expect(JSON.parse(seeded!.replace(/''/g, "'"))).toEqual(deals);
  });

  it("each read back by the owner's builder unchanged", () => {
    for (const deal of [...deals, ...demoOrderDeals("ar")]) expect(dealOf(draftOf(deal), "en")).toEqual(deal);
  });

  it.each([
    ["fd-over", [line("market-focaccia", 3)], "delivery", tue20, 114],
    ["fd-weekend", [line("cappuccino")], "delivery", fri12, 114],
    ["b2g1-hot", [line("cappuccino", 2), line("flat-white")], "pickup", tue20, price("cappuccino")],
    ["bogo-croissant", [line("butter-croissant", 2)], "pickup", mon9, price("butter-croissant")],
    ["b3g2-cold", [line("iced-caramel-latte", 5)], "pickup", tue20, 2 * price("iced-caramel-latte")],
    ["coffee-bun", [line("flat-white"), line("cardamom-bun", 2)], "pickup", tue20, price("cardamom-bun")],
    ["beans-half", [line("house-blend"), line("ethiopia-beans")], "pickup", tue20, price("ethiopia-beans") / 2],
    ["bakery-am", [line("market-focaccia")], "pickup", mon9, Math.round(price("market-focaccia") * 0.2)],
    ["happy-hour", [line("pour-over")], "dine_in", wed16, Math.round(price("pour-over") * 0.2)],
    ["spend-30", [line("house-blend")], "pickup", tue20, Math.round(price("house-blend") * 0.1)],
    ["spend-50", [line("house-blend", 2)], "pickup", tue20, 500],
    ["pickup-10", [line("cold-brew")], "pickup", tue20, Math.round(price("cold-brew") * 0.1)],
    ["gift-bun", [line("halloumi-eggs", 3), line("cardamom-bun", 2)], "pickup", tue20, price("cardamom-bun")],
    ["breakfast", [line("halloumi-eggs", 2)], "dine_in", mon9, Math.round(price("halloumi-eggs") * 2 * 0.15)],
    ["family-fri", [line("house-blend", 3)], "pickup", fri12, 1000],
  ] as const)("%s applies in an order that fits it", (id, lines, mode, now, minor) => {
    expect(apply(id, [...lines], mode, now)).toBe(minor);
  });

  it.each([
    ["fd-over", [line("cappuccino")], "delivery", tue20],
    ["bogo-croissant", [line("butter-croissant", 2)], "pickup", tue20],
    ["bakery-am", [line("market-focaccia")], "pickup", tue20],
    ["happy-hour", [line("pour-over")], "dine_in", tue20],
    ["pickup-10", [line("cold-brew")], "delivery", tue20],
    ["breakfast", [line("halloumi-eggs", 2)], "pickup", mon9],
    ["family-fri", [line("house-blend", 3)], "pickup", tue20],
    ["gift-bun", [line("cardamom-bun")], "pickup", tue20],
  ] as const)("%s stays off when the order or the time does not fit", (id, lines, mode, now) => {
    expect(apply(id, [...lines], mode, now)).toBe(0);
  });
});

describe("all 15 sample offers on one cart", () => {
  const all = (lines: unknown[], mode = "pickup", now = tue20) => cart.amounts(lines, { ...charges, deals }, mode, now).deals.map((entry) => [entry.id, entry.minor]);

  it("leaves buns for the free-bun gift when no coffee paid for one", () => {
    // buns only, over the 40 minimum: coffee-plus-bun needs a coffee, so it must not hold the buns back from the gift
    const buns = Math.ceil(4_000 / price("cardamom-bun"));
    expect(all([line("cardamom-bun", buns)])).toEqual(expect.arrayContaining([["gift-bun", price("cardamom-bun")]]));
    expect(all([line("cardamom-bun", buns)]).map(([id]) => id)).not.toContain("coffee-bun");
  });

  it("lets a fourth coffee pay for the bun after three coffees made one free", () => {
    const applied = all([line("cappuccino", 4), line("cardamom-bun")]);
    expect(applied).toEqual(expect.arrayContaining([["b2g1-hot", price("cappuccino")], ["coffee-bun", price("cardamom-bun")]]));
  });

  it("checks every whole-order minimum against the cart after item offers, not after earlier discounts", () => {
    // an item no offer covers, so the cart total is what the guest sees
    const plain = (minor: number) => ({ productId: "plain", priceMinor: minor, qty: 1 });
    // cart A, on-site 52.80: 10% off over 30 (5.28) and 5 off over 50 both apply
    expect(all([plain(5_280)], "dine_in")).toEqual([["spend-30", 528], ["spend-50", 500]]);
    // cart F, 31.40 in happy hour: 20% off (6.28), and spend-30 still applies on the 25.12 left (2.51)
    expect(all([plain(3_140)], "dine_in", wed16)).toEqual([["happy-hour", 628], ["spend-30", 251]]);
  });

  it("does not let one coffee both pay for a free coffee and a free bun", () => {
    const applied = all([line("cappuccino", 3), line("cardamom-bun")]);
    expect(applied).toEqual(expect.arrayContaining([["b2g1-hot", price("cappuccino")]]));
    expect(applied.map(([id]) => id)).not.toContain("coffee-bun");
  });
});

describe("the owner's offer builder", () => {
  it("makes a valid offer from every ready-made shortcut once items are picked", () => {
    for (const shortcut of SHORTCUTS) {
      const draft = { ...draftFromShortcut(shortcut, `s-${shortcut.replace("_", "-")}`), productIds: ["cappuccino"], freeIds: ["cardamom-bun"] };
      const deal = dealOf(draft, "en");
      expect(typeof deal, `${shortcut}: ${String(deal)}`).toBe("object");
      expect(() => validateOrderDeals([deal])).not.toThrow();
    }
  });

  it("says what is missing instead of making a broken offer", () => {
    const blank = draftFromShortcut("blank", "x");
    expect(dealOf(blank, "en")).toBe("Pick at least one item.");
    expect(dealOf({ ...blank, productIds: ["cappuccino"], hourFrom: "15:00" }, "en")).toMatch(/both times/);
    expect(dealOf({ ...draftFromShortcut("free_delivery", "x"), modes: ["pickup"] }, "en")).toMatch(/Delivery order type/);
    expect(dealOf({ ...draftFromShortcut("order_pct", "x"), off: "95" }, "ar")).toBe("أدخل نسبة من 1 إلى 90.");
    expect(dealOf({ ...blank, productIds: ["cappuccino"], other: true }, "en")).toBe("Pick the items they get.");
  });

  it("says each offer in one plain sentence", () => {
    const name = (id: string) => ({ cappuccino: "Cappuccino", "flat-white": "Flat white", "cardamom-bun": "Bun" } as Record<string, string>)[id] ?? id;
    const say = (deal: OrderDeal) => dealSentence(draftOf(deal), "en", name, "EGP");
    expect(say({ id: "a", kind: "buy_get", on: true, productIds: ["cappuccino", "flat-white"], freeIds: ["cardamom-bun"], buy: 1, get: 1, days: [5, 6] }))
      .toBe("Buy 1 of Cappuccino or Flat white, get 1 of Bun free · Sat, Fri");
    expect(say({ id: "b", kind: "order_off", on: true, pct: 20, hours: [900, 1020], modes: ["pickup"] })).toBe("20% off the order · pickup only · 3:00 PM to 5:00 PM");
    expect(say({ id: "c", kind: "buy_get", on: true, productIds: ["cappuccino"], buy: 0, get: 0, pct: 15, minSubtotalMinor: 5000 })).toBe("Cappuccino at 15% off · orders of 50 EGP or more");
    expect(say({ id: "d", kind: "buy_get", on: true, productIds: ["cardamom-bun"], buy: 0, get: 1, minSubtotalMinor: 60_000, minAfterOffers: true }))
      .toBe("1 × Bun free · orders of 600 EGP or more after other discounts");
    // the minimum is "or more" in both languages: the cart applies it at exactly the amount (job 7 "over 200")
    expect(dealSentence(draftOf({ id: "e", kind: "order_off", on: true, pct: 10, minSubtotalMinor: 20_000 }), "ar", name, "ج.م"))
      .toBe("خصم 10% على الطلب · للطلبات من 200 ج.م فأكثر");
  });

  it("warns on the later of two item offers that share items, the one the cart leaves short (job 7)", () => {
    const happy: OrderDeal = { id: "happy", kind: "buy_get", on: true, productIds: ["cappuccino", "flat-white"], buy: 0, get: 0, pct: 20 };
    const latte: OrderDeal = { id: "latte", kind: "buy_get", on: true, productIds: ["cappuccino"], buy: 0, get: 0, pct: 50 };
    const bun: OrderDeal = { id: "bun", kind: "buy_get", on: true, productIds: ["cardamom-bun"], buy: 0, get: 0, pct: 10 };
    const shared = sharedItemOffers([happy, latte, bun].map(draftOf));
    expect([...shared.keys()]).toEqual(["latte"]);
    expect(shared.get("latte")!.first.id).toBe("happy");
    expect(shared.get("latte")!.itemIds).toEqual(["cappuccino"]);
    // the cart agrees: with both on, the first takes the cappuccino and the later one gets nothing
    const lines = [{ productId: "cappuccino", priceMinor: 10_000, qty: 1 }];
    expect(cart.amounts(lines, { ...charges, deals: [happy, latte] }, "pickup", tue20).deals.map((entry) => entry.id)).toEqual(["happy"]);
    // an offer counting its minimum after other discounts goes last, so it is the one warned about even when listed first
    const after: OrderDeal = { ...latte, minSubtotalMinor: 1000, minAfterOffers: true };
    expect([...sharedItemOffers([after, happy].map(draftOf)).keys()]).toEqual(["latte"]);
    // an offer that is off, or a whole-order offer, warns nothing
    expect(sharedItemOffers([happy, { ...latte, on: false }].map(draftOf)).size).toBe(0);
    expect(sharedItemOffers([happy, { id: "o", kind: "order_off", on: true, pct: 10 } as OrderDeal].map(draftOf)).size).toBe(0);
  });

  it("keeps the after-other-discounts box only on an item offer with a minimum", () => {
    const gift = { ...draftFromShortcut("free_gift", "x"), productIds: ["cardamom-bun"] };
    expect(gift.minAfter).toBe(false);
    expect(dealOf(gift, "en")).not.toHaveProperty("minAfterOffers");
    const ticked = dealOf({ ...gift, minAfter: true }, "en");
    expect(ticked).toMatchObject({ minSubtotalMinor: 40_000, minAfterOffers: true });
    expect(draftOf(ticked as OrderDeal).minAfter).toBe(true);
    expect(dealOf({ ...gift, minAfter: true, min: "" }, "en")).not.toHaveProperty("minAfterOffers");
    expect(dealOf({ ...draftFromShortcut("order_pct", "x"), minAfter: true }, "en")).not.toHaveProperty("minAfterOffers");
  });
});

describe("offers editor saving (job 7: Done dropped every offer after an unfinished one)", () => {
  it("saves the finished offers and leaves out only the unfinished one", () => {
    const first = { ...draftFromShortcut("order_pct", "a"), off: "10" };
    const unfinished = draftFromShortcut("blank", "b");
    const third = { ...draftFromShortcut("free_delivery", "c") };
    const saved = savableDeals([first, unfinished, third].map((draft) => dealOf(draft, "en")));
    expect(saved?.map((deal) => deal.id)).toEqual(["a", "c"]);
    expect(savableDeals([dealOf(unfinished, "en")])).toEqual([]);
  });
});
