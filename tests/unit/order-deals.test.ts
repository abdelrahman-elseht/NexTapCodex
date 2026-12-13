// Owner checkout offers: the Worker's validation and "on today" rule (domain/order-deals.ts), the site settings that carry them,
// and the cart's math (public site cart-order.js amounts, chargeRows and orderMessage), loaded as the page loads it.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { dealIsLive, validateOrderDeals, verifiedOfferLines, type OrderDeal } from "../../workers/phase1-foundation/src/domain/order-deals";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { siteCartSettings } from "../../workers/phase1-foundation/src/profile-ui/site/site-cart-settings";

const publicDir = new URL("../../workers/phase1-foundation/public/profile-assets/", import.meta.url);
const context = createContext({ URL });
runInContext(readFileSync(new URL("profile-cart-routing.js", publicDir), "utf8"), context);
runInContext(readFileSync(new URL("site/cart-order.js", publicDir), "utf8"), context);
type Deal = { kind: string; minor: number; buy?: number; get?: number };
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
    [{ ...bogo, buy: 0 }],
    [{ ...freeOver, productIds: ["latte"] }],
    [{ ...freeOver, days: [7] }],
    [{ ...freeOver, from: "2026-12-31", to: "2026-12-01" }],
    [{ ...freeOver, minSubtotalMinor: 0 }],
    [{ ...freeOver, extra: 1 }],
  ])("refuses %j", (deal) => expect(() => validateOrderDeals([deal])).toThrow());
  it("refuses duplicate ids and more than ten offers", () => {
    expect(() => validateOrderDeals([freeOver, freeOver])).toThrow();
    expect(() => validateOrderDeals(Array.from({ length: 11 }, (_, i) => ({ ...freeOver, id: `d${i}` })))).toThrow();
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

  it("drops everything when the stored offers are missing or broken", () => {
    expect(verifiedOfferLines(undefined, ["mon"], { mode: "delivery", now, timeZone: "Africa/Cairo", language: "en" })).toEqual([]);
    expect(verifiedOfferLines([{ id: "x" }], ["x"], { mode: "delivery", now, timeZone: "Africa/Cairo", language: "en" })).toEqual([]);
  });
});
