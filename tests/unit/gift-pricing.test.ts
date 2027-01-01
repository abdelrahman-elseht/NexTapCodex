// The money of a loyalty gift: what each kind takes off, with the page's offers, service, tax and delivery fee, and the guest's cart (public site
// gift.js) equal to the server (domain/gift-pricing.ts) to the minor unit over many made-up carts, so staff charge what the guest saw.
// Also a gift's saved shape and its items on another branch's menu (domain/loyalty-gift.ts). Excludes who may use it (phase1-loyalty-gift).
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { withGift, withGifts, type GiftLine, type PersonGift } from "../../workers/phase1-foundation/src/domain/gift-pricing";
import { giftOnMenu, validateGift, type MenuGift, type SavedGift } from "../../workers/phase1-foundation/src/domain/loyalty-gift";
import { minAfterOffersLast, type OrderDeal, type OrderDealMode } from "../../workers/phase1-foundation/src/domain/order-deals";
import { orderAmounts, type PricingSource } from "../../workers/phase1-foundation/src/domain/order-pricing";

const publicDir = new URL("../../workers/phase1-foundation/public/profile-assets/", import.meta.url);
const context = createContext({ URL, __nextapSiteData: { catalog: { pageId: "page" } }, SiteEscape: { html: String }, SiteCopy: { t: String },
  document: { documentElement: { lang: "en" }, createElement: () => ({}) } });
context.window = context;
for (const file of ["profile-cart-routing.js", "site/cart-order.js", "site/gift.js", "site/cart-split.js", "site/friend-gifts.js"]) runInContext(readFileSync(new URL(file, publicDir), "utf8"), context);
type GuestAmounts = { totalMinor: number; subtotalMinor: number; serviceMinor: number; taxMinor: number; deliveryFeeMinor: number; saved?: number; deals: Array<{ id: string; kind: string; minor: number; who?: string }> };
const guest = context as unknown as { SiteGift: { amounts(lines: unknown[], charges: unknown, mode: string, gift: unknown, now: Date): GuestAmounts; why(reason: string, language: string): string };
  SiteCartOrder: { amounts(lines: unknown[], charges: unknown, mode: string, now: Date): GuestAmounts; chargeRows(charges: unknown, mode: string, sums: GuestAmounts): unknown };
  SiteFriendGifts: { amounts(lines: unknown[], charges: unknown, mode: string, people: unknown[], now: Date): GuestAmounts };
  SiteSplit: { shares(people: unknown[], plain: GuestAmounts, fees: unknown, total: number, gifts?: unknown[]): Array<{ total: number }> } };

const NOW = new Date("2026-12-28T12:00:00Z");
const charges = { onsite: { taxPercent: 14, servicePercent: 12 }, delivery: { taxPercent: 14, deliveryFeeMinor: 2500 }, pickup: {} };
const deal = (change: Partial<OrderDeal>): OrderDeal => ({ id: "gift", kind: "buy_get", on: true, ...change });
const line = (productId: string, priceMinor: number, qty = 1, own?: number): GiftLine => ({ productId, priceMinor, qty, ...(own === undefined ? {} : { own }) });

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

describe("in a shared cart, the sender's own items only", () => {
  const half = { deal: deal({ kind: "order_off", pct: 50 }) }, latte = { deal: deal({ productIds: ["latte"], buy: 0, get: 1 }) };
  const tenOff = deal({ id: "ten", kind: "order_off", pct: 10 }), friendsLattes = deal({ id: "two", productIds: ["latte"], buy: 1, get: 1 });
  // Ahmed sends: kebab is his, fatta is Sara's
  const ahmed = line("kebab", 20000, 1, 1), sara = line("fatta", 10000, 1, 0);
  it.each<[string, GiftLine[], MenuGift, OrderDealMode, OrderDeal[], { minor: number; total: number } | null]>([
    ["half off his 200 and not her 100", [ahmed, sara], half, "pickup", [], { minor: 10000, total: 20000 }],
    ["the same item from both: his 4 of 6", [line("latte", 5000, 6, 4)], half, "pickup", [], { minor: 10000, total: 20000 }],
    // 300 less 10% is 270, his part 180: 90 off; then 12% and 14% on 180 (21.60 + 28.22)
    ["an offer, service and tax around it", [ahmed, sara], half, "dine_in", [tenOff], { minor: 9000, total: 22982 }],
    // her free latte is hers: his part is his whole 200
    ["an offer on her items only", [ahmed, line("latte", 5000, 2, 0)], half, "pickup", [friendsLattes], { minor: 10000, total: 15000 }],
    ["an amount stops at his part", [line("tea", 3000, 1, 1), sara], { deal: deal({ kind: "order_off", amountMinor: 5000 }) }, "pickup", [], { minor: 3000, total: 10000 }],
    ["the cap", [ahmed, sara], { ...half, maxMinor: 4000 }, "pickup", [], { minor: 4000, total: 26000 }],
    ["his items under the gift's minimum, the cart over it", [ahmed, sara], { deal: deal({ kind: "order_off", pct: 50, minSubtotalMinor: 25000 }) }, "pickup", [], null],
    ["a free item that only she has", [ahmed, line("latte", 5000, 1, 0)], latte, "pickup", [], null],
    ["buy 2 get 1, one of the three hers", [line("latte", 5000, 3, 2)], { deal: deal({ productIds: ["latte"], buy: 2, get: 1 }) }, "pickup", [], null],
    ["items together, one of them hers", [ahmed, sara], { ids: ["kebab", "fatta"], priceMinor: 1000 }, "pickup", [], null],
    // his part of the 25 fee, by his 200 of 300; the 300 carries 14% tax
    ["free delivery", [ahmed, sara], { deal: deal({ kind: "free_delivery" }) }, "delivery", [], { minor: 1666, total: 35034 }],
    // 100 off 150 leaves his latte 16.66; free, it would leave 100 off her 100, and nothing to pay
    ["never more than his part when the offers would move to her items", [line("latte", 5000, 1, 1), sara], latte, "pickup", [deal({ id: "hundred", kind: "order_off", amountMinor: 10000 })], { minor: 1666, total: 3334 }],
  ])("%s", (_, lines, gift, mode, deals, result) => {
    const here = server(lines, gift, mode, deals);
    expect(here && { minor: here.minor, total: here.amounts.totalMinor }).toEqual(result);
  });
});

const several = (lines: GiftLine[], people: PersonGift[], mode: OrderDealMode = "pickup", deals: OrderDeal[] = [], best = false) => {
  const source = { charges, deals, best } as unknown as PricingSource;
  return withGifts(lines, people, mode, (counted, offers) => orderAmounts(counted, offers ? source : { ...source, deals: [] }, mode, () => true));
};

/** The same on the guest's page (site/friend-gifts.js): the first person is the phone that sends. */
const friendly = (lines: GiftLine[], people: PersonGift[], mode: OrderDealMode = "pickup", deals: OrderDeal[] = [], best = false) => {
  const sums = guest.SiteFriendGifts.amounts(lines, { ...charges, deals: minAfterOffersLast(deals), best }, mode, people.map((one, at) => ({ ...one, who: at ? `friend${at}` : "" })), NOW);
  return { ...sums, minors: people.map((_, at) => sums.deals.find((one) => one.kind === "gift" && (one.who ?? "") === (at ? `friend${at}` : ""))?.minor ?? 0) };
};

describe("several people's gifts on one order", () => {
  const off = (change: Partial<OrderDeal>, more: object = {}) => ({ deal: deal({ kind: "order_off", ...change }), ...more }) as MenuGift;
  const half = off({ pct: 50 }), latte = { deal: deal({ productIds: ["latte"], buy: 0, get: 1 }) } as MenuGift, free = { deal: deal({ kind: "free_delivery" }) } as MenuGift;
  const ten = deal({ id: "ten", kind: "order_off", pct: 10 }), over200 = deal({ id: "over", kind: "order_off", amountMinor: 5000, minSubtotalMinor: 20000 });
  // Ahmed's 200, Sara's 100 and, where it is there, Omar's 50 with no gift
  const ahmed = line("kebab", 20000), sara = line("fatta", 10000), omar = line("tea", 5000);
  it.each<[string, GiftLine[], PersonGift[], OrderDealMode, OrderDeal[], number[], number]>([
    ["two halves of 200 and 100 come to 150, never to nothing", [ahmed, sara], [{ gift: half, own: [1, 0] }, { gift: half, own: [0, 1] }], "pickup", [], [10000, 5000], 15000],
    // 350 less 10% is 315, their parts 180 and 90: 90 and 45 off leave 180, then 12% and 14%
    ["offers first, then service and tax once", [ahmed, sara, omar], [{ gift: half, own: [1, 0, 0] }, { gift: half, own: [0, 1, 0] }], "dine_in", [ten], [9000, 4500], 22982],
    ["a free item costs what its person pays for it after the offers", [line("latte", 10000, 3)], [{ gift: latte, own: [2] }, { gift: latte, own: [1] }], "pickup", [ten], [9000, 9000], 9000],
    // 50 off 250: 80 each and 40. Without both lattes the cart is under 200, but the offer stays and nobody pays for it
    ["one person's free item does not take the offer from the others", [line("latte", 10000, 2), omar], [{ gift: latte, own: [1, 0] }, { gift: latte, own: [1, 0] }], "pickup", [over200], [8000, 8000], 4000],
    // his 30% of 200 is 60, less the 20 of the offer he gives up; Sara and Omar keep their 10%
    ["a gift not used with offers replaces its own person's share of them only", [ahmed, sara, omar], [{ gift: off({ pct: 30 }, { alone: true }), own: [1, 0, 0] }, { gift: half, own: [0, 1, 0] }], "pickup", [ten], [4000, 4500], 23000],
    ["and is not used when that share is more", [ahmed, sara], [{ gift: off({ pct: 5 }, { alone: true }), own: [1, 0] }, { gift: half, own: [0, 1] }], "pickup", [ten], [0, 4500], 22500],
    // 170 + 14% tax + 25, less Ahmed's two thirds of the fee
    ["a share of the delivery fee beside half off", [ahmed, sara], [{ gift: free, own: [1, 0] }, { gift: half, own: [0, 1] }], "delivery", [], [1666, 5000], 25000 + 3500 + 2500 - 1666],
  ])("%s", (_, lines, people, mode, deals, minors, total) => {
    const there = several(lines, people, mode, deals);
    expect(there && [there.minors, there.amounts.totalMinor]).toEqual([minors, total]);
    const here = friendly(lines, people, mode, deals);
    expect([here.minors, here.totalMinor]).toEqual([minors, total]);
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

  /** What the friends pay with this total, by the split of the bill under the cart (site/cart-split.js). */
  const friendsPay = (lines: GiftLine[], deals: OrderDeal[], best: boolean, mode: OrderDealMode, total?: number) => {
    const set = { ...charges, deals: minAfterOffersLast(deals), best }, plain = guest.SiteCartOrder.amounts(lines, set, mode, NOW);
    const rows = (units: (one: GiftLine) => number) => lines.map((one) => ({ it: one, valid: true, amt: units(one) / 100 }));
    const hers = (one: GiftLine) => Math.round(one.priceMinor * (one.qty - one.own!));
    return guest.SiteSplit.shares([{ id: "", rows: rows((one) => Math.round(one.priceMinor * one.qty) - hers(one)) }, { id: "friend", rows: rows(hers) }], plain,
      guest.SiteCartOrder.chargeRows(set, mode, plain), total ?? plain.totalMinor)[1]!.total;
  };

  it.each(["one person's", "shared"])("reach the same gift, tax, service and total over 4,000 %s carts", (whose) => {
    let withOne = 0;
    for (let n = 0; n < 4000; n += 1) {
      const shared = whose === "shared", lines = Array.from({ length: 1 + next(4) }, () => { const qty = 1 + next(4); return line(some(ids), next(4) === 0 ? (1 + next(30000)) / qty : 100 + next(12000), qty, shared ? next(qty + 1) : undefined); });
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
      // the friends' part is paid in full and is the same with the gift, to the rounding of service and tax
      if (here && shared) {
        const owed = friendsPay(lines, deals, best, mode);
        expect(there.totalMinor, say).toBeGreaterThanOrEqual(owed - 2);
        expect(Math.abs(friendsPay(lines, deals, best, mode, there.totalMinor) - owed), say).toBeLessThanOrEqual(2);
      }
      if (!shared) expect(server(lines.map((one) => ({ ...one, own: one.qty })), gift, mode, deals, best), say).toEqual(here);
    }
    expect(withOne).toBeGreaterThan(1000);
  });

  it("several gifts: the same on the page, their order changes nothing, each comes off its person's part of the bill, and who has none pays theirs in full, over 5,000 carts", () => {
    let used = 0;
    for (let n = 0; n < 5000; n += 1) {
      const count = 2 + next(2), owns: number[][] = Array.from({ length: count }, () => []), rest: number[] = [];
      const lines = Array.from({ length: 1 + next(4) }, () => {
        const qty = 1 + next(5), units = [...owns.map(() => 0), 0];
        for (let unit = 0; unit < qty; unit += 1) { const who = next(units.length); units[who] = units[who]! + 1; }
        owns.forEach((own, at) => own.push(units[at]!));
        rest.push(units[count]!);
        return line(some(ids), next(4) === 0 ? (1 + next(30000)) / qty : 100 + next(12000), qty);
      });
      const deals = Array.from({ length: next(4) }, (_, at) => anyDeal(`o${at}`)), best = next(2) === 0, mode = some(["dine_in", "delivery", "pickup"] as const);
      const people = owns.map((own, at): PersonGift => ({ own, gift: { deal: { ...anyDeal(`g${at}`), minAfterOffers: undefined }, ...(next(3) === 0 ? { alone: true } : {}), ...(next(4) === 0 ? { maxMinor: 1 + next(5000) } : {}) } as unknown as MenuGift }));
      const here = several(lines, people, mode, deals, best), back = several(lines, [...people].reverse(), mode, deals, best), say = JSON.stringify({ n, lines, people, deals, best, mode });
      expect(back && [back.minors.reverse(), back.amounts.totalMinor], say).toEqual(here && [here.minors, here.amounts.totalMinor]);
      const plain = orderAmounts(lines, { charges, deals, best } as unknown as PricingSource, mode, () => true), there = friendly(lines, people, mode, deals, best), same = here?.amounts ?? plain;
      expect([there.minors, there.totalMinor, there.subtotalMinor, there.serviceMinor, there.taxMinor, there.deliveryFeeMinor], say)
        .toEqual([here?.minors ?? people.map(() => 0), same.totalMinor, same.subtotalMinor, same.serviceMinor, same.taxMinor, same.deliveryFeeMinor]);
      if (!here || here.minors.filter((minor) => minor).length < 2) continue;
      used += 1;
      // the split of the bill: the parts add up, and only those whose gift it is pay less
      const set = { ...charges, deals: minAfterOffersLast(deals), best }, before = guest.SiteCartOrder.amounts(lines, set, mode, NOW), fees = guest.SiteCartOrder.chargeRows(set, mode, before);
      // as cart-split.js rows: a line is rounded once and its parts add up to it
      const all = [...owns, rest], partOf = (one: GiftLine, row: number, at: number, units: number) => { const upTo = (count: number) => Math.round(Math.round(one.priceMinor * one.qty) * count / one.qty), had = all.slice(0, at).reduce((sum, own) => sum + own[row]!, 0); return upTo(had + units) - upTo(had); };
      const parts = all.map((own, at) => ({ id: at ? `friend${at}` : "", rows: lines.map((one, row) => ({ it: one, valid: true, amt: partOf(one, row, at, own[row]!) / 100 })) }));
      const paid = (total: number, gifts?: unknown[]) => guest.SiteSplit.shares(parts, before, fees, total, gifts).map((part) => part.total);
      const was = paid(before.totalMinor, []), now = paid(there.totalMinor, there.deals.filter((one) => one.kind === "gift"));
      expect(now.reduce((sum, minor) => sum + minor, 0), say).toBe(there.totalMinor);
      now.forEach((minor, at) => here.minors[at] ? expect(minor, say).toBeLessThanOrEqual(was[at]! - here.minors[at]! + 3) : expect(Math.abs(minor - was[at]!), say).toBeLessThanOrEqual(3));
      const owed = friendsPay(lines.map((one, at) => ({ ...one, own: one.qty - rest[at]! })), deals, best, mode);
      expect(here.amounts.totalMinor, say).toBeLessThan(here.without.totalMinor);
      expect(here.amounts.totalMinor, say).toBeGreaterThanOrEqual(Math.max(0, owed - 2));
      expect(here.amounts.subtotalMinor, say).toBeGreaterThanOrEqual(0);
    }
    expect(used).toBeGreaterThan(700);
  });

  it("says why a gift is not on the order, in both languages", () => {
    for (const reason of ["used", "held", "off", "words", "cart", "own", "invalid"]) {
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
