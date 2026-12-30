// Owner checkout offers: the Worker's validation and "on today" rule (domain/order-deals.ts), the site settings that carry them,
// and the cart's math (public site cart-order.js amounts, chargeRows and orderMessage), loaded as the page loads it.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { dealIsLive, minAfterOffersLast, validateOrderDeals, validateOrderDealsBestOnly, verifiedOfferLines, type OrderDeal } from "../../workers/phase1-foundation/src/domain/order-deals";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { siteCartSettings } from "../../workers/phase1-foundation/src/profile-ui/site/site-cart-settings";

const publicDir = new URL("../../workers/phase1-foundation/public/profile-assets/", import.meta.url);
const context = createContext({ URL });
runInContext(readFileSync(new URL("profile-cart-routing.js", publicDir), "utf8"), context);
runInContext(readFileSync(new URL("site/cart-order.js", publicDir), "utf8"), context);
type Deal = { id?: string; kind: string; minor: number; buy?: number; get?: number };
type Amounts = { subtotalMinor: number; taxMinor: number; deliveryFeeMinor: number; totalMinor: number; deals: Deal[]; hint: number };
const cart = (context as unknown as { SiteCartOrder: {
  amounts(lines: unknown[], charges: unknown, modeId: string, now?: Date): Amounts;
  chargeRows(charges: unknown, modeId: string, computed: unknown): { deals: Deal[] };
  orderMessage(input: unknown): string;
} }).SiteCartOrder;

const friday = new Date(2026, 11, 18, 12); // a Friday, local time
const bogo: OrderDeal = { id: "bogo", kind: "buy_get", on: true, productIds: ["latte"], buy: 1, get: 1 };
const freeOver: OrderDeal = { id: "fd", kind: "free_delivery", on: true, minSubtotalMinor: 20_000 };

describe("order deals validation", () => {
  it("accepts both kinds with days, dates and a minimum", () => {
    expect(() => validateOrderDeals([bogo, { ...freeOver, days: [5], from: "2026-12-01", to: "2026-12-31" }])).not.toThrow();
    expect(() => validateOrderDeals(undefined)).not.toThrow();
  });
  it.each([
    [{ ...bogo, productIds: [] }],
    [{ ...bogo, buy: 10 }],
    [{ ...bogo, buy: 1, get: 0 }],
    [{ ...bogo, buy: 0, freeIds: ["cake"] }],
    [{ ...bogo, freeIds: ["latte"] }],
    [{ ...bogo, pct: 100 }],
    [{ ...bogo, amountMinor: 100 }],
    [{ id: "o", kind: "order_off", on: true }],
    [{ id: "o", kind: "order_off", on: true, pct: 10, amountMinor: 100 }],
    [{ id: "o", kind: "order_off", on: true, pct: 91 }],
    [{ id: "o", kind: "order_off", on: true, pct: 10, productIds: ["latte"] }],
    [{ ...freeOver, hours: [600, 600] }],
    [{ ...freeOver, hours: [600, 1440] }],
    [{ ...freeOver, modes: ["pickup"] }],
    [{ ...bogo, modes: ["takeaway"] }],
    [{ ...bogo, name: " padded " }],
    [{ ...bogo, name: "x".repeat(41) }],
    [{ ...freeOver, productIds: ["latte"] }],
    [{ ...freeOver, days: [7] }],
    [{ ...freeOver, from: "2026-12-31", to: "2026-12-01" }],
    [{ ...freeOver, minSubtotalMinor: 0 }],
    [{ ...freeOver, extra: 1 }],
  ])("refuses %j", (deal) => expect(() => validateOrderDeals([deal])).toThrow());
  it("takes a name in the other language and nothing else beside it", () => {
    expect(() => validateOrderDeals([{ ...bogo, name: "Two for one", i18n: { ar: { name: "اثنان بواحد" } } }])).not.toThrow();
    for (const i18n of [{ fr: { name: "Deux" } }, { ar: { title: "x" } }, { ar: { name: " x " } }, { ar: { name: "x".repeat(41) } }, { ar: "x" }, "x", []])
      expect(() => validateOrderDeals([{ ...bogo, i18n }]), JSON.stringify(i18n)).toThrow();
  });

  it("names a staff line in the language it is written in", () => {
    const named: OrderDeal = { ...bogo, name: "Two for one", i18n: { ar: { name: "اثنان بواحد" } } };
    // on a page shown first in Arabic the two are the other way round
    const turned: OrderDeal = { ...bogo, name: "اثنان بواحد", i18n: { en: { name: "Two for one" } } };
    const line = (deal: OrderDeal, language: "en" | "ar") => verifiedOfferLines([deal], ["bogo"], { mode: "dine_in", now: friday, timeZone: "Africa/Cairo", language });
    expect([line(named, "en"), line(named, "ar")]).toEqual([["Two for one"], ["اثنان بواحد"]]);
    expect([line(turned, "en"), line(turned, "ar")]).toEqual([["Two for one"], ["اثنان بواحد"]]);
    expect(line({ ...bogo, name: "Two for one" }, "ar")).toEqual(["Two for one"]);
  });

  it("takes the after-other-discounts box only as true, on an item offer with a minimum", () => {
    const gift = { ...bogo, id: "g", buy: 0, get: 1, minSubtotalMinor: 60_000 };
    expect(() => validateOrderDeals([{ ...gift, minAfterOffers: true }])).not.toThrow();
    expect(() => validateOrderDeals([{ ...gift, minAfterOffers: false }])).toThrow();
    expect(() => validateOrderDeals([{ ...gift, minSubtotalMinor: undefined, minAfterOffers: true }])).toThrow();
    expect(() => validateOrderDeals([{ ...freeOver, minAfterOffers: true }])).toThrow();
    expect(() => validateOrderDeals([{ id: "o", kind: "order_off", on: true, pct: 10, minSubtotalMinor: 100, minAfterOffers: true }])).toThrow();
  });

  it("refuses duplicate ids and more than twenty offers", () => {
    expect(() => validateOrderDeals([freeOver, freeOver])).toThrow();
    expect(() => validateOrderDeals(Array.from({ length: 20 }, (_, i) => ({ ...freeOver, id: `d${i}` })))).not.toThrow();
    expect(() => validateOrderDeals(Array.from({ length: 21 }, (_, i) => ({ ...freeOver, id: `d${i}` })))).toThrow();
  });
  it("is live only inside its hours (past midnight too) and for its order types", () => {
    expect(dealIsLive({ ...bogo, hours: [660, 780] }, friday)).toBe(true);
    expect(dealIsLive({ ...bogo, hours: [780, 840] }, friday)).toBe(false);
    expect(dealIsLive({ ...bogo, hours: [1320, 780] }, friday)).toBe(true);
    expect(dealIsLive({ ...bogo, modes: ["pickup"] }, friday, undefined, "pickup")).toBe(true);
    expect(dealIsLive({ ...bogo, modes: ["pickup"] }, friday, undefined, "delivery")).toBe(false);
  });
  it("is live only when on, inside its dates and on a listed day", () => {
    expect(dealIsLive({ ...freeOver, days: [5] }, friday)).toBe(true);
    expect(dealIsLive({ ...freeOver, days: [6] }, friday)).toBe(false);
    expect(dealIsLive({ ...freeOver, on: false }, friday)).toBe(false);
    expect(dealIsLive({ ...freeOver, from: "2026-12-18", to: "2026-12-18" }, friday)).toBe(true);
    expect(dealIsLive({ ...freeOver, to: "2026-12-17" }, friday)).toBe(false);
  });
});

describe("site settings carry switched-on offers", () => {
  it("carries the owner's best-only choice, and accepts only a yes or no for it", () => {
    expect(siteCartSettings({ ...northsideDemoProfile, orderDeals: [freeOver], orderDealsBestOnly: true }).charges).toMatchObject({ best: 1 });
    expect(siteCartSettings({ ...northsideDemoProfile, orderDeals: [freeOver] }).charges).not.toHaveProperty("best");
    // the café's time zone rides with the deals, so the phone checks their days and hours on the café's clock (job 7 item 6)
    expect(siteCartSettings({ ...northsideDemoProfile, orderDeals: [freeOver], pageTimeZone: "Africa/Cairo" }).charges).toMatchObject({ tz: "Africa/Cairo" });
    expect(siteCartSettings({ ...northsideDemoProfile, orderDeals: [], pageTimeZone: "Africa/Cairo" }).charges).not.toHaveProperty("tz");
    expect(() => validateOrderDealsBestOnly(undefined)).not.toThrow();
    expect(() => validateOrderDealsBestOnly(false)).not.toThrow();
    expect(() => validateOrderDealsBestOnly("yes")).toThrow();
  });

  it("lists item offers counted after other discounts last, the rest in the owner's order", () => {
    const late: OrderDeal = { ...bogo, id: "late", buy: 0, get: 1, minSubtotalMinor: 60_000, minAfterOffers: true };
    expect(minAfterOffersLast([late, freeOver, bogo]).map((deal) => deal.id)).toEqual(["fd", "bogo", "late"]);
    expect(siteCartSettings({ ...northsideDemoProfile, orderDeals: [late, bogo] }).charges?.deals?.map((deal) => deal.id)).toEqual(["bogo", "late"]);
  });

  it("adds live deals beside the charges and leaves off ones out", () => {
    const charges = siteCartSettings({ ...northsideDemoProfile, orderDeals: [freeOver, { ...bogo, on: false }] }).charges;
    expect(charges?.deals).toEqual([freeOver]);
    expect(charges?.delivery).toEqual(northsideDemoProfile.orderCharges?.delivery);
    expect(siteCartSettings({ ...northsideDemoProfile, orderDeals: [] }).charges).toEqual(northsideDemoProfile.orderCharges);
  });
});

describe("cart applies the offers", () => {
  const charges = { delivery: { taxPercent: 10, deliveryFeeMinor: 2_500 }, pickup: { taxPercent: 10 }, deals: [bogo, freeOver] };
  const latte = (qty: number, priceMinor = 5_000) => ({ productId: "latte", priceMinor, qty });

  it("buy 1 get 1 frees the cheapest covered units before tax", () => {
    const result = cart.amounts([latte(1, 6_000), latte(2), { productId: "cake", priceMinor: 3_000, qty: 1 }], charges, "pickup", friday);
    // 3 lattes: one pair, the cheapest (5000) is free; tax 10% on 19000 - 5000
    expect(result.deals).toEqual([expect.objectContaining({ kind: "buy_get", minor: 5_000 })]);
    expect(result).toMatchObject({ subtotalMinor: 14_000, taxMinor: 1_400, totalMinor: 15_400 });
  });

  it("free delivery drops the fee once the subtotal reaches the minimum, else says how much is left", () => {
    const short = cart.amounts([{ productId: "cake", priceMinor: 15_000, qty: 1 }], charges, "delivery", friday);
    expect(short).toMatchObject({ deals: [], hint: 5_000, totalMinor: 15_000 + 1_500 + 2_500 });
    const enough = cart.amounts([{ productId: "cake", priceMinor: 20_000, qty: 1 }], charges, "delivery", friday);
    expect(enough).toMatchObject({ deals: [{ kind: "free_delivery", minor: 2_500 }], hint: 0, totalMinor: 22_000 });
  });

  it("ignores offers that are not on today", () => {
    const saturdayOnly = { ...charges, deals: [{ ...bogo, days: [6] }] };
    expect(cart.amounts([latte(2)], saturdayOnly, "pickup", friday).deals).toEqual([]);
  });

  it("gives other items (freeIds) free per set bought, at most what is in the cart", () => {
    const bun = { id: "bun", kind: "buy_get", on: true, productIds: ["latte"], freeIds: ["bun"], buy: 1, get: 1 };
    const result = cart.amounts([latte(2), { productId: "bun", priceMinor: 2_000, qty: 3 }], { pickup: {}, deals: [bun] }, "pickup", friday);
    expect(result.deals).toEqual([expect.objectContaining({ id: "bun", minor: 4_000 })]);
  });

  it("takes a percent off the given units, and buy 0 discounts the items themselves (all, or up to get)", () => {
    const half = { id: "h", kind: "buy_get", on: true, productIds: ["latte"], buy: 1, get: 1, pct: 50 };
    expect(cart.amounts([latte(1, 6_000), latte(1)], { pickup: {}, deals: [half] }, "pickup", friday).deals[0]!.minor).toBe(2_500);
    const all = { id: "a", kind: "buy_get", on: true, productIds: ["latte"], buy: 0, get: 0, pct: 20 };
    expect(cart.amounts([latte(3)], { pickup: {}, deals: [all] }, "pickup", friday).deals[0]!.minor).toBe(3_000);
    const gift = { id: "g", kind: "buy_get", on: true, productIds: ["latte"], buy: 0, get: 1, minSubtotalMinor: 10_000 };
    expect(cart.amounts([latte(2)], { pickup: {}, deals: [gift] }, "pickup", friday).deals[0]!.minor).toBe(5_000);
    expect(cart.amounts([latte(1)], { pickup: {}, deals: [gift] }, "pickup", friday).deals).toEqual([]);
  });

  it("checks an item offer's minimum before other item offers, or after them when the owner ticked the box", () => {
    // free bun over 600 with lattes at half price: 8 lattes = 800 gross, 600 after the half-price offer (job 7 item 11)
    const half = { id: "h", kind: "buy_get", on: true, productIds: ["latte"], buy: 0, get: 0, pct: 25 };
    const gift = { id: "g", kind: "buy_get", on: true, productIds: ["bun"], buy: 0, get: 1, minSubtotalMinor: 60_000 };
    const bun = { productId: "bun", priceMinor: 2_000, qty: 1 };
    const ids = (lines: unknown[], deals: unknown[]) => cart.amounts(lines, { pickup: {}, deals }, "pickup", friday).deals.map((deal) => [deal.id, deal.minor]);
    // 7 lattes (700) + bun (20) = 720 gross; after 25% off the lattes (175) it is 545
    expect(ids([latte(7, 10_000), bun], [half, gift])).toEqual([["h", 17_500], ["g", 2_000]]);
    expect(ids([latte(7, 10_000), bun], [half, { ...gift, minAfterOffers: true }])).toEqual([["h", 17_500]]);
    // 9 lattes (900) + bun = 920 gross, 695 after the lattes' offer: both apply either way
    expect(ids([latte(9, 10_000), bun], [half, { ...gift, minAfterOffers: true }])).toEqual([["h", 22_500], ["g", 2_000]]);
    // its own discount does not count against it: 600 exactly after the other offer still gets the bun
    expect(ids([latte(5, 10_000), { ...bun, priceMinor: 22_500 }], [half, { ...gift, minAfterOffers: true }])).toEqual([["h", 12_500], ["g", 22_500]]);
  });

  it("takes a percent or an amount off the order after item offers, only for its order types and hours", () => {
    const pct = { id: "p", kind: "order_off", on: true, pct: 10, minSubtotalMinor: 5_000 };
    const amount = { id: "m", kind: "order_off", on: true, amountMinor: 99_000 };
    const both = cart.amounts([latte(2)], { pickup: { taxPercent: 10 }, deals: [bogo, pct] }, "pickup", friday);
    // the pair leaves 5000, which reaches the minimum: 10% of it is 500
    expect(both.deals.map((deal) => deal.minor)).toEqual([5_000, 500]);
    expect(both).toMatchObject({ subtotalMinor: 4_500, taxMinor: 450 });
    expect(cart.amounts([latte(1)], { pickup: {}, deals: [amount] }, "pickup", friday)).toMatchObject({ totalMinor: 0 });
    const pickupOnly = { ...pct, minSubtotalMinor: undefined, modes: ["pickup"] };
    expect(cart.amounts([latte(1)], { delivery: {}, deals: [pickupOnly] }, "delivery", friday).deals).toEqual([]);
    const evening = { ...pickupOnly, hours: [1080, 1200] };
    expect(cart.amounts([latte(1)], { pickup: {}, deals: [evening] }, "pickup", friday).deals).toEqual([]);
  });

  it("uses up only the units an offer takes, so the rest of the same line still counts for the next offer", () => {
    const bun: OrderDeal = { id: "bun", kind: "buy_get", on: true, productIds: ["latte"], freeIds: ["bun"], buy: 1, get: 1 };
    const bunLine = { productId: "bun", priceMinor: 2_000, qty: 1 };
    // buy one get one on four lattes leaves nothing; on five, the fifth latte pays for the bun
    expect(cart.amounts([latte(4), bunLine], { pickup: {}, deals: [bogo, bun] }, "pickup", friday).deals.map((deal) => deal.minor)).toEqual([10_000]);
    expect(cart.amounts([latte(5), bunLine], { pickup: {}, deals: [bogo, bun] }, "pickup", friday).deals.map((deal) => deal.minor)).toEqual([10_000, 2_000]);
    // an offer that applies to nothing holds nothing back
    const gift: OrderDeal = { id: "gift", kind: "buy_get", on: true, productIds: ["bun"], buy: 0, get: 1 };
    expect(cart.amounts([bunLine], { pickup: {}, deals: [bun, gift] }, "pickup", friday).deals.map((deal) => deal.id)).toEqual(["gift"]);
  });

  it("adds whole-order discounts up by default, and gives only the biggest when the owner unticked that", () => {
    const tenPct = { id: "p", kind: "order_off", on: true, pct: 10 };
    const fifty = { id: "m", kind: "order_off", on: true, amountMinor: 1_500 };
    const deals = [bogo, tenPct, fifty];
    // the pair leaves 5000: stacked, 10% (500) then 1500 off what is left; best only, the 1500 alone; the item offer stays
    const stacked = cart.amounts([latte(2)], { pickup: {}, deals }, "pickup", friday);
    expect(stacked.deals.map((deal) => deal.minor)).toEqual([5_000, 500, 1_500]);
    const best = cart.amounts([latte(2)], { pickup: {}, deals, best: 1 }, "pickup", friday);
    expect(best.deals.map((deal) => [deal.kind, deal.minor])).toEqual([["buy_get", 5_000], ["order_off", 1_500]]);
    expect(best.subtotalMinor).toBe(3_500);
    // the 10% wins on a bigger order, and free delivery still applies on top
    const big = cart.amounts([latte(10)], { delivery: { deliveryFeeMinor: 300 }, deals: [tenPct, fifty, { ...freeOver, minSubtotalMinor: 0 }], best: 1 }, "delivery", friday);
    expect(big.deals.map((deal) => [deal.kind, deal.minor])).toEqual([["order_off", 5_000], ["free_delivery", 300]]);
    expect(cart.amounts([latte(1)], { pickup: {}, deals: [{ ...fifty, minSubtotalMinor: 9_000 }], best: 1 }, "pickup", friday).deals).toEqual([]);
  });

  it("names offers by the owner's name, else a made-up label like the server's", () => {
    const words = { free_delivery: "Free delivery", buy_get: "Buy {b} get {g} free", order_off: "Discount" };
    const label = (deal: Record<string, unknown>) => (cart as unknown as { dealLabel(d: unknown, w: unknown): string }).dealLabel(deal, words);
    expect(label({ kind: "buy_get", buy: 2, get: 1, name: "Happy hour" })).toBe("Happy hour");
    expect(label({ kind: "buy_get", buy: 2, get: 1 })).toBe("Buy 2 get 1 free");
    expect(label({ kind: "buy_get", buy: 1, get: 1, pct: 50 })).toBe("Discount 50%");
    expect(label({ kind: "order_off", amountMinor: 500 })).toBe("Discount");
  });

  it("writes the applied offers into the WhatsApp text", () => {
    const computed = cart.amounts([latte(2)], charges, "pickup", friday);
    const text = cart.orderMessage({ language: "en", modeId: "pickup", details: "x", orderNo: 1, items: [], rows: cart.chargeRows(charges, "pickup", computed), totalMinor: computed.totalMinor, currency: "EGP", words: {} });
    expect(text).toContain("Buy 1 get 1 free: -50.00 EGP");
    expect(text).toContain("Total: 55.00 EGP");
  });
});

describe("verifiedOfferLines (the order route's check)", () => {
  const published: OrderDeal[] = [{ id: "mon", kind: "buy_get", on: true, buy: 1, get: 1, productIds: ["p1"], days: [1] },
    { id: "fd", kind: "free_delivery", on: true, from: "2026-12-14" }];
  // 23:30 UTC on Sunday Dec 13 is already Monday Dec 14 in Cairo: the page's zone decides, never the phone's clock
  const now = new Date("2026-12-13T23:30:00Z");
  const check = (ids: string[], mode: "dine_in" | "delivery" = "delivery", timeZone = "Africa/Cairo") =>
    verifiedOfferLines(published, ids, { mode, now, timeZone, language: "en" });

  it("keeps only published offers live today in the page's time zone", () => {
    expect(check(["mon", "fd", "nope"])).toEqual(["Buy 1 get 1 free", "Free delivery"]);
    expect(check(["mon", "fd"], "delivery", "UTC")).toEqual([]);
    expect(check(["fd"], "dine_in")).toEqual([]);
    expect(check(["mon", "mon"])).toEqual(["Buy 1 get 1 free"]);
    expect(verifiedOfferLines(published, ["mon"], { mode: "delivery", now, timeZone: "Africa/Cairo", language: "ar" })).toEqual(["اشترِ 1 واحصل على 1 مجانًا"]);
  });

  it("checks the hours in the page's time zone and the order's type", () => {
    const deals: OrderDeal[] = [{ id: "hh", kind: "order_off", on: true, pct: 20, hours: [60, 120], name: "Happy hour" },
      { id: "pk", kind: "order_off", on: true, amountMinor: 100, modes: ["pickup"] }];
    // 23:30 UTC is 01:30 in Cairo, inside 01:00 to 02:00
    expect(verifiedOfferLines(deals, ["hh", "pk"], { mode: "pickup", now, timeZone: "Africa/Cairo", language: "ar" })).toEqual(["Happy hour", "خصم"]);
    expect(verifiedOfferLines(deals, ["hh", "pk"], { mode: "delivery", now, timeZone: "UTC", language: "en" })).toEqual([]);
  });

  it("drops everything when the stored offers are missing or broken", () => {
    expect(verifiedOfferLines(undefined, ["mon"], { mode: "delivery", now, timeZone: "Africa/Cairo", language: "en" })).toEqual([]);
    expect(verifiedOfferLines([{ id: "x" }], ["x"], { mode: "delivery", now, timeZone: "Africa/Cairo", language: "en" })).toEqual([]);
  });
});

// A week day names the evening an offer starts in: Thursday 10 PM to 2 AM still runs at 1 AM on Friday, and has not begun at 1 AM on
// Thursday (that is Wednesday's night). The Worker's rule and the cart's, which must agree.
describe("an offer past midnight on one week day", () => {
  const night: OrderDeal = { id: "night", kind: "order_off", on: true, pct: 10, days: [4], hours: [1320, 120] };
  const local = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute); // December 17, 2026 is a Thursday
  const inCart = (deal: OrderDeal, now: Date) => cart.amounts([{ productId: "latte", priceMinor: 10_000, qty: 1 }], { currency: "EGP", deals: [deal] }, "onsite", now).deals.length === 1;
  it.each([
    ["1 AM on Friday", local(18, 1), true],
    ["1 AM on Thursday", local(17, 1), false],
    ["9:59 PM on Thursday", local(17, 21, 59), false],
    ["10 PM on Thursday", local(17, 22), true],
    ["1:59 AM on Friday", local(18, 1, 59), true],
    ["2 AM on Friday", local(18, 2), false],
    ["10 PM on Friday", local(18, 22), false],
  ])("%s", (_name, now, on) => {
    expect({ server: dealIsLive(night, now), cart: inCart(night, now) }).toEqual({ server: on, cart: on });
  });
  it("reads the same on the café's clock", () => {
    expect(dealIsLive(night, new Date("2026-12-18T01:00:00+02:00"), "Africa/Cairo")).toBe(true);
    expect(dealIsLive(night, new Date("2026-12-17T01:00:00+02:00"), "Africa/Cairo")).toBe(false);
  });
  it("counts its first and last date by the evening it starts in", () => {
    const one: OrderDeal = { id: "one", kind: "order_off", on: true, pct: 10, from: "2026-12-17", to: "2026-12-17", hours: [1320, 120] };
    for (const [now, on] of [[local(17, 1), false], [local(17, 23), true], [local(18, 1), true], [local(18, 23), false]] as const) {
      expect({ server: dealIsLive(one, now), cart: inCart(one, now) }).toEqual({ server: on, cart: on });
    }
  });
});
