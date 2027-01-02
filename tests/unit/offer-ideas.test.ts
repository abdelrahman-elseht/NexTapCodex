// Owns which offers are suggested from the sales (domain/offer-ideas.ts, domain/offer-clashes.ts), when each is ready, what
// leaves one out, that the quiet hours and the fallen item are the Sales page's own, and the words of each reason.
import { describe, expect, it } from "vitest";
import type { OrderDeal } from "../../workers/phase1-foundation/src/domain/order-deals";
import type { Product } from "../../workers/phase1-foundation/src/domain/order-pricing";
import { offerIdeas, type OfferIdeasInput } from "../../workers/phase1-foundation/src/domain/offer-ideas";
import { ideaText, offerIdeasLines } from "../../workers/phase1-foundation/src/bot/offer-ideas-texts";
import falling from "../../apps/owner/order-history/advice/falling";
import quiet from "../../apps/owner/order-history/advice/quiet";
import type { AdviceInput } from "../../apps/owner/order-history/advice/types";

const TODAY = "2027-01-31", NOW = new Date("2027-01-31T10:00:00Z");
const TUESDAY = 2;
type Days = OfferIdeasInput["days"];
type Sale = { hours: Record<string, number>; items?: Array<[id: string, quantity: number, minor: number]>; currency?: string };
/** The `count` days before today, oldest first; `ago` is 1 for yesterday. */
const past = (count: number, make: (weekday: number, ago: number) => Sale): Days => Array.from({ length: count }, (_, index) => {
  const ago = count - index, day = new Date(Date.parse(TODAY) - ago * 86_400_000).toISOString().slice(0, 10);
  const { hours, items = [], currency = "EGP" } = make(new Date(day).getUTCDay(), ago);
  return { day, confirmed: 1, items: items.map(([id, quantity, minor]) => [id, quantity, minor, { 9: quantity }, { id, money: {} }]),
    sales: { total: { [currency]: Object.values(hours).reduce((a, b) => a + b, 0) }, unpriced: 0, hours: { [currency]: hours }, count: {},
      lost: { cancelled: [0, {}], ignored: [0, {}], waiting: [0, {}] }, modes: { dine_in: [0, 0, {}], delivery: [0, 0, {}], pickup: [0, 0, {}] }, tables: {}, offers: [], pairs: [] } } as Days[number];
});
/** Tuesdays from 2 to 4 PM sell little; the latte sells half of what it did; the tea never sold. */
const busyCafe = () => past(56, (weekday, ago) => ({ hours: { 9: 50_000, 14: weekday === TUESDAY ? 10_000 : 41_000 },
  items: [["latte", ago > 28 ? 4 : 2, ago > 28 ? 28_000 : 14_000], ["cake", 4, 36_000]] }));
const steady = () => past(56, () => ({ hours: { 9: 50_000, 14: 41_000 }, items: [["latte", 4, 28_000], ["cake", 4, 36_000], ["tea", 1, 3_000]] }));

const product = (id: string, priceMinor: number | null, extra: Partial<Product> = {}): Product => ({ id, title: { en: id, ar: `${id}-ع` }, priceMinor, categoryIds: ["all"], ...extra });
const menuOf = (products: Product[]) => products.map((each): [string, string, string, 1?] => each.visible === false ? [each.id, each.id, `${each.id}-ع`, 1] : [each.id, each.id, `${each.id}-ع`]);
const PAIR = { item: { id: "latte", name: "latte" }, orders: 340, partner: { id: "cake", name: "cake", minor: 9_000, currency: "EGP" } };
type Over = Partial<Omit<OfferIdeasInput, "source">> & { products?: Product[]; source?: Partial<OfferIdeasInput["source"]> };
function input({ products = [product("latte", 7_000), product("cake", 9_000), product("tea", 3_000)], source, ...over }: Over = {}): OfferIdeasInput {
  return { today: TODAY, now: NOW, currency: "EGP", age: 61, days: busyCafe(), menu: menuOf(products), advice: { confirmed: 500, together: null }, offered: new Set(), unavailable: new Set(), week: null, ...over,
    source: { products, categories: [{ id: "all" }], offers: [], liveOffers: null, deals: [], ...source } };
}
const ideas = (over: Over = {}) => offerIdeas(input(over)).ideas;
const kinds = (over: Over = {}) => ideas(over).map((idea) => idea.kind === "quiet" ? "quiet" : `${idea.kind} ${idea.itemId}`);
const deal = (extra: Partial<OrderDeal>): { source: { deals: OrderDeal[] } } => ({ source: { deals: [{ id: "d", kind: "order_off", on: true, pct: 10, ...extra }] } });

describe("the offers to suggest", () => {
  it("gives each idea its numbers and its proposal, the biggest amount first", () => {
    expect(offerIdeas(input())).toEqual({ later: [], ideas: [
      { kind: "falling", itemId: "latte", before: 112, now: 56, pct: 15, days: 7 },
      { kind: "quiet", weekday: TUESDAY, from: 14, to: 16, monthlyMinor: 132_800, pct: 15 },
      { kind: "unsold", itemId: "tea", pct: 15, days: 7 }] });
    expect(ideas({ days: steady(), advice: { confirmed: 100, together: PAIR } })).toEqual([
      { kind: "together", itemId: "latte", partnerId: "cake", aloneOrders: 340, sumMinor: 16_000, priceMinor: 14_000 }]);
  });

  it("names no item twice and never more than three", () => {
    // falling 392,000 and the meal 306,000 both hold the latte: only the bigger stays
    expect(kinds({ advice: { confirmed: 500, together: PAIR } })).toEqual(["falling latte", "quiet", "unsold tea"]);
    expect(kinds({ advice: { confirmed: 500, together: { ...PAIR, orders: 900 } } })).toEqual(["together latte", "quiet", "unsold tea"]);
    const products = ["latte", "cake", "tea", "water"].map((id) => product(id, 5_000)), water = { ...PAIR, item: { id: "water", name: "water" }, orders: 20 };
    expect(kinds({ products, advice: { confirmed: 500, together: water } })).toEqual(["falling latte", "quiet", "together water"]);
    // an item that stopped selling altogether is the fallen one, so another is the unsold one
    const gone = past(56, (_, ago) => ({ hours: { 9: 50_000 }, items: ago > 31 ? [["latte", 4, 28_000], ["cake", 4, 36_000]] : [["cake", 4, 36_000]] }));
    expect(kinds({ days: gone })).toEqual(["falling latte", "unsold tea"]);
  });

  it("says how long is left instead of guessing, at the Sales page's thresholds", () => {
    expect(offerIdeas(input({ age: 20, advice: { confirmed: 40, together: PAIR } }))).toEqual({ ideas: [],
      later: [{ id: "quiet", days: 8 }, { id: "together", orders: 60 }, { id: "falling", days: 36 }, { id: "unsold", days: 10 }] });
    const ready = (age: number) => offerIdeas(input({ age })).later.map((each) => each.id);
    expect([27, 28, 29, 30, 55, 56].map(ready)).toEqual([["quiet", "falling", "unsold"], ["falling", "unsold"], ["falling", "unsold"], ["falling"], ["falling"], []]);
    expect(offerIdeas(input({ advice: { confirmed: 99, together: PAIR } })).later).toEqual([{ id: "together", orders: 1 }]);
  });

  it("calls an hour quiet only under 60% of the other days, and an item fallen only from 10 sold to 70% or less", () => {
    const slow = (minor: number) => kinds({ days: past(56, (weekday) => ({ hours: { 9: 50_000, 14: weekday === TUESDAY ? minor : 40_000 }, items: [["latte", 1, 1], ["cake", 1, 1], ["tea", 1, 1]] })) });
    expect([slow(24_000), slow(23_900)]).toEqual([[], ["quiet"]]);
    const fell = (before: number, now: number) => kinds({ days: past(56, (_, ago) => ({ hours: { 9: 50_000 },
      items: [["cake", 1, 1], ["tea", 1, 1], ...(ago === 40 ? [["latte", before, before * 7_000]] : ago === 5 ? [["latte", now, now * 7_000]] : []) as Sale["items"] & object] })) });
    expect([fell(10, 7), fell(10, 8), fell(9, 1)]).toEqual([["falling latte"], [], []]);
  });

  it("proposes a meal price about 10% under the sum in whole 5 pounds, and none when rounding would take too much", () => {
    const meal = (latte: number, cake: number) => ideas({ days: steady(), products: [product("latte", latte), product("cake", cake)], advice: { confirmed: 100, together: PAIR } })[0];
    const price = (latte: number, cake: number) => { const idea = meal(latte, cake); return idea?.kind === "together" ? [idea.sumMinor, idea.priceMinor] : null; };
    expect([price(7_000, 9_000), price(7_550, 4_525), price(5_000, 5_000), price(1_500, 1_000)]).toEqual([[16_000, 14_000], [12_075, 10_500], [10_000, 9_000], [2_500, 2_000]]);
    expect([price(500, 500), price(200, 300), price(1, 1)]).toEqual([[1_000, undefined], [500, undefined], [2, undefined]]);
  });

  it("picks the dearest unsold item, then the menu's order, and never one that sold by name, in a meal or today", () => {
    const with_ = (extra: Product[], days = steady()) => kinds({ days, products: [product("latte", 7_000), product("cake", 9_000), product("tea", 3_000), ...extra] });
    expect(with_([product("a", 5_000), product("b", 8_000), product("c", 8_000)])).toEqual(["unsold b"]);
    const sold = [...steady()], last = sold.pop()!;
    const meal: Days[number] = { ...last, day: TODAY, items: [["Meal", 1, 9_000, { 9: 1 }, { meal: 1, members: ["b"], money: {} }], ["c-ع", 1, 8_000, { 9: 1 }]] };
    expect(with_([product("a", 5_000), product("b", 8_000), product("c", 8_000)], [...sold, last, meal])).toEqual(["unsold a"]);
  });
});

describe("what leaves an item out", () => {
  const latteLeft = (latte: Partial<Product>, over: Over = {}) => kinds({ products: [product("latte", 7_000, latte), product("cake", 9_000)], ...over });
  it("hidden, no price, no section or sold out", () => {
    expect(latteLeft({})).toEqual(["falling latte", "quiet"]);
    for (const extra of [{ visible: false }, { priceVisible: false }, { priceMinor: null }, { priceMinor: 0 }, { categoryIds: [] }, { categoryIds: ["gone"] }, { soldOutUntilUtc: "2027-02-01T02:00:00Z" }]) {
      expect([extra, latteLeft(extra)]).toEqual([extra, ["quiet"]]);
      expect(latteLeft(extra, { days: steady(), advice: { confirmed: 500, together: PAIR } })).toEqual([]);
    }
    expect(latteLeft({ soldOutUntilUtc: "2027-01-31T02:00:00Z" })).toEqual(["falling latte", "quiet"]);
    expect(latteLeft({}, { unavailable: new Set(["latte"]) })).toEqual(["quiet"]);
  });

  it("an offer on it that runs or is planned, never one that ended", () => {
    const ends = "2027-02-05T00:00:00Z", ended = "2027-01-30T00:00:00Z", meal = (endsAtUtc: string) => ({ productIds: ["latte", "cake"], priceMinor: 100, endsAtUtc });
    expect(latteLeft({}, { offered: new Set(["latte"]) })).toEqual(["quiet"]);
    expect([latteLeft({ offer: { endsAtUtc: ends } }), latteLeft({ offer: { endsAtUtc: ended } })]).toEqual([["quiet"], ["falling latte", "quiet"]]);
    expect(latteLeft({}, { source: { liveOffers: { products: { latte: { endsAtUtc: ends } } } } })).toEqual(["quiet"]);
    expect([latteLeft({}, { source: { offers: [meal(ends)] } }), latteLeft({}, { source: { liveOffers: { offers: [meal(ends)] } } }), latteLeft({}, { source: { offers: [meal(ended)] } })])
      .toEqual([["quiet"], ["quiet"], ["falling latte", "quiet"]]);
    const buy = (extra: Partial<OrderDeal>) => latteLeft({}, { source: { deals: [{ id: "d", kind: "buy_get", on: true, buy: 2, get: 1, ...extra }] } });
    expect([buy({ productIds: ["latte"] }), buy({ categoryIds: ["all"] }), buy({ allItems: true }), buy({ productIds: ["latte"], on: false }), buy({ productIds: ["latte"], to: "2027-01-30" })])
      .toEqual([["quiet"], ["quiet"], ["falling latte", "quiet"], ["falling latte", "quiet"], ["falling latte", "quiet"]]);
  });

  it("gives the place to the next item that fell by the same rule", () => {
    const both = past(56, (_, ago) => ({ hours: { 9: 50_000 }, items: [["latte", ago > 28 ? 4 : 2, ago > 28 ? 28_000 : 14_000], ["cake", ago > 28 ? 4 : 2, ago > 28 ? 20_000 : 10_000]] }));
    expect([latteLeft({}, { days: both }), latteLeft({ visible: false }, { days: both })]).toEqual([["falling latte"], ["falling cake"]]);
  });
});

describe("what leaves the quiet hours out", () => {
  const isLeft = (over: Over) => kinds({ days: past(28, (weekday) => ({ hours: { 9: 50_000, 14: weekday === TUESDAY ? 10_000 : 41_000 }, items: [["latte", 1, 1], ["cake", 1, 1], ["tea", 1, 1]] })), age: 29, ...over }).includes("quiet");
  it("a checkout offer that reaches them, or money off every order all the time", () => {
    expect(isLeft({})).toBe(true);
    for (const extra of [{}, { amountMinor: 500 }, { minSubtotalMinor: 20_000 }, { days: [TUESDAY] }, { hours: [840, 960] }, { hours: [930, 1_080] }, { days: [1], hours: [1_320, 900] }, { from: "2027-02-10" },
      { kind: "free_delivery", hours: [840, 900] }, { kind: "buy_get", buy: 1, get: 1, allItems: true, days: [TUESDAY] }] as Array<Partial<OrderDeal>>) {
      expect([extra, isLeft(deal(extra))]).toEqual([extra, false]);
    }
    for (const extra of [{ on: false }, { to: "2027-01-30" }, { days: [1, 3] }, { hours: [960, 1_080] }, { days: [1], hours: [1_320, 840] }, { from: "2027-02-03", to: "2027-02-04" }, { kind: "free_delivery" },
      { kind: "buy_get", buy: 1, get: 1, allItems: true }] as Array<Partial<OrderDeal>>) {
      expect([extra, isLeft(deal(extra))]).toEqual([extra, true]);
    }
  });

  it("hours the café is closed in, when its week is known", () => {
    const week = (tuesday: Array<[number, number, number]>) => isLeft({ week: [[1, 480, 1_320], ...tuesday] });
    expect([week([]), week([[2, 900, 1_320]]), week([[2, 480, 120]]), isLeft({ week: [] }), isLeft({ week: [[1, 480, 960]] })]).toEqual([false, false, true, true, false]);
  });
});

describe("several currencies", () => {
  it("counts only the page's, and compares no item over days paid in another", () => {
    const mixed = past(56, (weekday, ago) => ({ hours: { 9: 50_000, 14: weekday === TUESDAY ? 10_000 : 41_000 }, currency: ago > 50 ? "USD" : "EGP",
      items: [["latte", ago > 28 ? 4 : 2, ago > 28 ? 28_000 : 14_000], ["cake", 4, 36_000], ["tea", 1, 3_000]] }));
    expect(kinds({ days: mixed })).toEqual(["quiet"]);
    expect(kinds({ days: busyCafe(), currency: "USD" })).toEqual(["unsold tea"]);
    expect(kinds({ days: steady(), advice: { confirmed: 500, together: { ...PAIR, partner: { ...PAIR.partner, currency: "USD" } } } })).toEqual([]);
  });
});

describe("the Sales page", () => {
  it("names the same quiet hours and the same fallen item", () => {
    const given = input(), app = { advice: {}, currency: "EGP", locale: "en", age: 61, itemName: (item: { name: string }) => item.name, skipped: new Set(),
      data: { today: TODAY, hour: 12, since: "2026-12-01", days: given.days, menu: given.menu } } as unknown as AdviceInput;
    const [fell, slot] = offerIdeas(given).ideas;
    expect(slot).toMatchObject({ kind: "quiet", monthlyMinor: (quiet(app) as { amount: number }).amount });
    expect(quiet(app)).toMatchObject({ start: { kind: "day", weekday: TUESDAY, from: 14, to: 16 } });
    expect(falling(app)).toMatchObject({ key: "i:latte", amount: 392_000, line: "latte sold 56 in the last 4 weeks, down from 112 in the 4 before: EGP\u00a03,920 less." });
    expect(fell).toMatchObject({ itemId: "latte", before: 112, now: 56 });
  });
});

describe("the words", () => {
  const shown = { names: new Map([["latte", "لاتيه"], ["cake", "تشيز\u202e كيك"]]), currency: "EGP" };
  const reason = (idea: Parameters<typeof ideaText>[0]) => ideaText(idea, shown).reason;
  it("say each reason with its numbers and ask about the offer", () => {
    expect(reason({ kind: "quiet", weekday: 2, from: 22, to: 24, monthlyMinor: 90_000, pct: 15 })).toBe("يوم التلات من 10 م لـ 12 ص بيبيع أقل من باقي الأيام في نفس الساعات بحوالي 900 جنيه في الشهر. خصم 15% على الطلب في الوقت ده؟");
    expect(reason({ kind: "together", itemId: "latte", partnerId: "cake", aloneOrders: 34, sumMinor: 16_000, priceMinor: 14_000 }))
      .toBe("«لاتيه» اتطلب لوحده في 34 طلب آخر 30 يوم، وأكتر حاجة بتتطلب معاه «تشيز كيك». وجبة من الاتنين بـ 140 جنيه بدل 160 جنيه؟");
    expect(reason({ kind: "together", itemId: "latte", partnerId: "cake", aloneOrders: 34, sumMinor: 500 })).toContain("سعرهم لوحدهم 5 جنيه. تعملهم وجبة بسعر أقل؟");
    expect(reason({ kind: "falling", itemId: "latte", before: 112, now: 56, pct: 15, days: 7 })).toBe("«لاتيه» اتباع منه 56 في آخر 4 أسابيع، وكان 112 في الـ 4 أسابيع اللي قبلهم. خصم 15% عليه لمدة أسبوع؟");
    expect(reason({ kind: "unsold", itemId: "latte", pct: 15, days: 7 })).toBe("«لاتيه» مش متسجل له بيع في آخر 30 يوم (لو لسه نازل المنيو جديد ده طبيعي). خصم 15% عليه لمدة أسبوع؟");
  });

  it("say what is missing, and honestly that there is nothing", () => {
    expect(offerIdeasLines({ ...shown, today: TODAY, ideas: [], later: [{ id: "quiet", days: 14 }, { id: "together", orders: 60 }, { id: "unsold", days: 3 }] })).toEqual([
      "مفيش عرض واضح أقترحه دلوقتي من المبيعات المتسجلة.", "", "لسه محتاج مبيعات أكتر عشان أقترح:", "• عرض على الساعات الهادية: لسه محتاج مبيعات أسبوعين كمان",
      "• وجبة من صنفين: لسه محتاج 60 طلب متأكد كمان", "• خصم على صنف ما اتباعش: لسه محتاج مبيعات 3 أيام كمان"]);
  });
});
