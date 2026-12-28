// The money of a loyalty gift: what each kind takes off, with the page's offers, service, tax and delivery fee, and the guest's cart (public site
// gift.js) equal to the server (domain/gift-pricing.ts) to the minor unit over many made-up carts, so staff charge what the guest saw.
// Also a gift's saved shape and its items on another branch's menu (domain/loyalty-gift.ts). Excludes who may use it (phase1-loyalty-gift).
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { withGift, type GiftLine } from "../../workers/phase1-foundation/src/domain/gift-pricing";
import { giftOnMenu, validateGift, type MenuGift, type SavedGift } from "../../workers/phase1-foundation/src/domain/loyalty-gift";
import { minAfterOffersLast, type OrderDeal, type OrderDealMode } from "../../workers/phase1-foundation/src/domain/order-deals";
import { orderAmounts, type PricingSource } from "../../workers/phase1-foundation/src/domain/order-pricing";

const publicDir = new URL("../../workers/phase1-foundation/public/profile-assets/", import.meta.url);
const context = createContext({ URL });
for (const file of ["profile-cart-routing.js", "site/cart-order.js", "site/gift.js"]) runInContext(readFileSync(new URL(file, publicDir), "utf8"), context);
type GuestAmounts = { totalMinor: number; subtotalMinor: number; serviceMinor: number; taxMinor: number; deliveryFeeMinor: number; saved?: number; deals: Array<{ id: string; kind: string; minor: number }> };
const guest = context as unknown as { SiteGift: { amounts(lines: unknown[], charges: unknown, mode: string, gift: unknown, now: Date): GuestAmounts; why(reason: string, language: string): string } };

const NOW = new Date("2026-12-28T12:00:00Z");
const charges = { onsite: { taxPercent: 14, servicePercent: 12 }, delivery: { taxPercent: 14, deliveryFeeMinor: 2500 }, pickup: {} };
const deal = (change: Partial<OrderDeal>): OrderDeal => ({ id: "gift", kind: "buy_get", on: true, ...change });
const line = (productId: string, priceMinor: number, qty = 1): GiftLine => ({ productId, priceMinor, qty });

function server(lines: GiftLine[], gift: MenuGift, mode: OrderDealMode = "pickup", deals: OrderDeal[] = [], best = false) {
  const source = { charges, deals, best } as unknown as PricingSource;
  return withGift(lines, gift, mode, (counted, offers) => orderAmounts(counted, offers ? source : { ...source, deals: [] }, mode, () => true));
}
const cart = (lines: GiftLine[], gift: MenuGift, mode: OrderDealMode = "pickup", deals: OrderDeal[] = [], best = false) =>
  guest.SiteGift.amounts(lines, { ...charges, deals: minAfterOffersLast(deals), best }, mode, gift, NOW);

describe("what a gift takes off", () => {
  const latte = { deal: deal({ productIds: ["latte"], buy: 0, get: 1 }) };

  it("gives one of the item free, the cheapest one, and nothing when the cart has none", () => {
    expect(server([line("latte", 6500), line("latte", 5000, 2), line("cake", 8000)], latte)).toMatchObject({ minor: 5000, amounts: { totalMinor: 19500 } });
    expect(server([line("cake", 8000)], latte)).toBeNull();
  });

  it("takes service and tax off with it", () => {
    // 50 + 80, latte free: 80 + 12% + 14% on both = 102.14
    expect(server([line("latte", 5000), line("cake", 8000)], latte, "dine_in")).toMatchObject({ minor: 5000, amounts: { totalMinor: 10214, serviceMinor: 960, taxMinor: 1254 }, without: { totalMinor: 16598 } });
  });

  it("never takes more than the owner's maximum", () => {
    expect(server([line("latte", 9000)], { ...latte, maxMinor: 6000 })).toMatchObject({ minor: 6000, amounts: { totalMinor: 3000 } });
  });

  it("money off, by percent or an amount, on what is left after the offers; never below nothing", () => {
    expect(server([line("cake", 8000)], { deal: deal({ kind: "order_off", pct: 10 }) })).toMatchObject({ minor: 800, amounts: { totalMinor: 7200 } });
    expect(server([line("cake", 8000)], { deal: deal({ kind: "order_off", pct: 50 }), maxMinor: 3000 })).toMatchObject({ minor: 3000 });
    expect(server([line("tea", 3000)], { deal: deal({ kind: "order_off", amountMinor: 5000 }) })).toMatchObject({ minor: 3000, amounts: { totalMinor: 0 } });
    const offer = deal({ id: "ten", kind: "order_off", pct: 10 });
    expect(server([line("cake", 10000)], { deal: deal({ kind: "order_off", pct: 50 }) }, "pickup", [offer])).toMatchObject({ minor: 4500, amounts: { totalMinor: 4500, discountMinor: 5500 } });
  });

  it("free delivery takes the fee off a delivery order only, and not when an offer already did", () => {
    const free = { deal: deal({ kind: "free_delivery" }) };
    expect(server([line("cake", 8000)], free, "delivery")).toMatchObject({ minor: 2500, amounts: { totalMinor: 9120 } });
    expect(server([line("cake", 8000)], free, "pickup")).toBeNull();
    expect(server([line("cake", 8000)], free, "delivery", [deal({ id: "fd", kind: "free_delivery" })])).toBeNull();
  });

  it("buy some, get some: needs them all in the cart", () => {
    const gift = { deal: deal({ productIds: ["latte"], freeIds: ["cookie"], buy: 2, get: 1 }) };
    expect(server([line("latte", 5000, 2), line("cookie", 2000)], gift)).toMatchObject({ minor: 2000 });
    expect(server([line("latte", 5000), line("cookie", 2000)], gift)).toBeNull();
    expect(server([line("latte", 5000, 3)], { deal: deal({ productIds: ["latte"], buy: 2, get: 1 }) })).toMatchObject({ minor: 5000 });
  });

  it("items together at one price", () => {
    const combo = { ids: ["latte", "cake"], priceMinor: 10000 };
    expect(server([line("latte", 5000), line("cake", 8000), line("tea", 3000)], combo)).toMatchObject({ minor: 3000, amounts: { totalMinor: 13000 } });
    expect(server([line("latte", 5000)], combo)).toBeNull();
    expect(server([line("latte", 4000), line("cake", 5000)], combo)).toBeNull();
  });

  it("alone: the page's offers step aside, and it is not used when they do more", () => {
    const offer = deal({ id: "ten", kind: "order_off", pct: 10 });
    expect(server([line("cake", 10000)], { deal: deal({ kind: "order_off", pct: 30 }), alone: true }, "pickup", [offer])).toMatchObject({ minor: 3000, amounts: { totalMinor: 7000 } });
    expect(server([line("cake", 10000)], { deal: deal({ kind: "order_off", pct: 5 }), alone: true }, "pickup", [offer])).toBeNull();
  });

  it("its own minimum counts the cart before discounts", () => {
    const gift = { deal: deal({ kind: "order_off", pct: 10, minSubtotalMinor: 8000 }) };
    expect(server([line("cake", 8000)], gift)).toMatchObject({ minor: 800 });
    expect(server([line("cake", 7999)], gift)).toBeNull();
  });
});

describe("the guest's cart and the server", () => {
  // a fixed sequence, so a failure can be read again
  let seed = 20261228;
  const next = (max: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * max); };
  const some = <T>(list: readonly T[]): T => list[next(list.length)]!;
  const ids = ["a", "b", "c", "d"];
  const anyDeal = (id: string): OrderDeal => {
    const kind = next(3);
    if (kind === 0) return deal({ id, kind: "order_off", ...(next(2) ? { pct: 1 + next(60) } : { amountMinor: 1 + next(9000) }), ...(next(2) ? { minSubtotalMinor: 1 + next(20000) } : {}) });
    if (kind === 1) return deal({ id, kind: "free_delivery", ...(next(2) ? { minSubtotalMinor: 1 + next(20000) } : {}) });
    const buy = next(3), other = buy > 0 && next(2) === 0;
    return deal({ id, productIds: other ? ["a", "b"] : [some(ids), some(ids)].filter((one, at, all) => all.indexOf(one) === at), ...(other ? { freeIds: ["c"] } : {}), buy, get: 1 + next(2),
      ...(next(2) ? { pct: 1 + next(99) } : {}), ...(next(3) === 0 ? { minSubtotalMinor: 1 + next(15000), ...(next(2) ? { minAfterOffers: true } : {}) } : {}) });
  };

  it("reach the same gift, tax, service and total over 4,000 carts", () => {
    let withOne = 0;
    for (let n = 0; n < 4000; n += 1) {
      const lines = Array.from({ length: 1 + next(4) }, () => { const qty = 1 + next(4); return line(some(ids), next(4) === 0 ? (1 + next(30000)) / qty : 100 + next(12000), qty); });
      const deals = Array.from({ length: next(4) }, (_, at) => anyDeal(`o${at}`)), best = next(2) === 0, mode = some(["dine_in", "delivery", "pickup"] as const);
      const own = { ...anyDeal("gift"), minAfterOffers: undefined };
      const gift: MenuGift = { ...(next(5) === 0 ? { ids: ["a", "b"], priceMinor: 1 + next(15000) } : { deal: own, ...(next(3) === 0 ? { maxMinor: 1 + next(5000) } : {}) }), ...(next(3) === 0 ? { alone: true as const } : {}) } as MenuGift;
      const here = server(lines, gift, mode, deals, best), there = cart(lines, gift, mode, deals, best);
      const plain = orderAmounts(lines, { charges, deals, best } as unknown as PricingSource, mode, () => true), expected = here?.amounts ?? plain;
      const mine = there.deals.find((one) => one.id === "loyalty-gift");
      const say = JSON.stringify({ n, lines, gift, deals, best, mode });
      expect([there.totalMinor, there.subtotalMinor, there.serviceMinor, there.taxMinor, there.deliveryFeeMinor, mine?.minor], say)
        .toEqual([expected.totalMinor, expected.subtotalMinor, expected.serviceMinor, expected.taxMinor, expected.deliveryFeeMinor, here?.minor]);
      expect(there.deals.filter((one) => one !== mine).map((one) => [one.id, one.minor]), say).toEqual(expected.applied.map((one) => [one.deal.id, one.minor]));
      if (here) { withOne += 1; expect(there.totalMinor, say).toBeGreaterThanOrEqual(0); expect(there.totalMinor, say).toBeLessThan(plain.totalMinor); }
    }
    expect(withOne).toBeGreaterThan(1000);
  });

  it("says why a gift is not on the order, in both languages", () => {
    for (const reason of ["used", "held", "off", "words", "cart", "invalid"]) {
      expect(guest.SiteGift.why(reason, "en")).toMatch(/[a-z]\.$/);
      expect(guest.SiteGift.why(reason, "ar")).toMatch(/[\u0600-\u06FF]\.$/);
    }
  });
});

describe("a gift's saved shape", () => {
  const refused = (value: unknown) => expect(() => validateGift(value), JSON.stringify(value)).toThrow("invalid_gift");

  it("takes each kind, and a saved one sent back", () => {
    const free = { kind: "deal", deal: { kind: "buy_get", productIds: ["p1"], buy: 0, get: 1 }, maxMinor: 5000, alone: true };
    expect(validateGift(free)).toEqual(free);
    expect(validateGift({ v: 1, ...free, items: [{ id: "p1", en: "Latte", ar: "لاتيه" }] })).toEqual(free);
    expect(validateGift({ kind: "text" })).toEqual({ kind: "text" });
    expect(validateGift({ kind: "combo", ids: ["a", "b"], priceMinor: 100 })).toEqual({ kind: "combo", ids: ["a", "b"], priceMinor: 100 });
  });

  it("refuses what a gift cannot be", () => {
    for (const value of [null, "x", {}, { kind: "cash" }, { kind: "text", alone: true }, { kind: "combo", ids: ["a"], priceMinor: 100 }, { kind: "combo", ids: ["a", "a"], priceMinor: 100 }, { kind: "combo", ids: ["a", "b"], priceMinor: 0 },
      { kind: "deal", deal: { kind: "buy_get", productIds: ["a"], buy: 0, get: 0 } }, { kind: "deal", deal: { kind: "order_off", pct: 10, from: "2026-01-01" } }, { kind: "deal", deal: { kind: "order_off", pct: 200 } },
      { kind: "deal", deal: { kind: "free_delivery" }, maxMinor: 100 }, { kind: "deal", deal: { kind: "order_off", pct: 10 }, maxMinor: -1 }, { kind: "deal", deal: { kind: "order_off", pct: 10 }, alone: false }]) refused(value);
  });

  it("finds its items on another branch's menu by code and name, or by a name only one item has", () => {
    const gift: SavedGift = { v: 1, kind: "deal", deal: { kind: "buy_get", productIds: ["p1"], buy: 0, get: 1 }, items: [{ id: "p1", code: "L1", en: "Latte", ar: "لاتيه" }] };
    const on = (products: Array<{ id: string; title: string; productCode?: string }>) => { const found = giftOnMenu(gift, { products, categories: [] }); return found && "deal" in found ? found.deal.productIds : null; };
    expect(on([{ id: "p1", title: "Renamed" }])).toEqual(["p1"]);
    expect(on([{ id: "x", title: "Latte", productCode: "L1" }, { id: "y", title: "Latte", productCode: "L2" }])).toEqual(["x"]);
    expect(on([{ id: "y", title: "Latte", productCode: "OTHER" }])).toEqual(["y"]);
    expect(on([{ id: "y", title: "Latte", productCode: "L8" }, { id: "z", title: "Latte", productCode: "L9" }])).toBeNull();
    expect(on([{ id: "y", title: "Mocha", productCode: "L1" }])).toBeNull();
  });
});
