import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reportText } from "../../workers/phase1-foundation/src/bot/texts";
import { orderBook } from "../../workers/phase1-foundation/src/domain/order-book";
import { at, type Line } from "../fixtures/order-sales-cafe";
import { latte, line, questionsCafe, type QuestionsCafe } from "../fixtures/telegram-questions-cafe";
// Covers the less common answers of the bot's sales and offer questions: offers on one item and meal offers, checkout offer
// wording, cancelled and unpriced orders, two currencies, and missing or special opening hours.
// Every order and amount is made up.

/** Wednesday 30 December 2026, 17:00 in Cairo. */
const NOW = at(30, 17);
const text = (...lines: string[]) => lines.join("\n");

describe("Telegram bot sales and offer answers in less common cases", () => {
  let cafe: QuestionsCafe;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    cafe = await questionsCafe();
  });

  afterEach(async () => { await cafe?.miniflare.dispose(); vi.useRealTimers(); });

  it("lists the offers on one item and the meal offers guests can see, and no ended or hidden one", async () => {
    const ends = "2026-12-31T12:00:00Z", ended = "2026-12-30T10:00:00Z";
    const item = (id: string, ar: string, extra: object = {}) => ({ id, title: { en: id, ar }, categoryIds: ["drinks"], ...extra });
    await cafe.setPublished("$.profile.orderDeals", []);
    await cafe.setPublished("$.catalog.categories", [{ id: "drinks" }]);
    await cafe.setPublished("$.catalog.products", [item("latte", "لاتيه"), item("mocha", "موكا"), item("croissant", "كرواسون"),
      item("tea", "شاي"), item("secret", "مخفي", { visible: false })]);
    await cafe.setPublished("$.profile.liveOffers", {
      products: { latte: { priceMinorBefore: 7_500, priceMinorAfter: 6_000, endsAtUtc: ends }, mocha: { discount: { type: "percent", value: 20 }, endsAtUtc: ends },
        croissant: { discount: { type: "fixed", value: 1_000 }, endsAtUtc: ends }, tea: { priceMinorAfter: 100, endsAtUtc: ended },
        secret: { priceMinorAfter: 100, endsAtUtc: ends } },
      offers: [
        { productIds: ["latte", "croissant"], titleAr: "فطار", priceMinor: 9_000, priceMinorBefore: 11_500, endsAtUtc: ends },
        { productIds: ["mocha", "croissant"], priceMinor: 10_000, endsAtUtc: ends },
        { productIds: ["latte"], item: "latte", priceMinor: 6_000, endsAtUtc: ends },
        { productIds: ["latte"], titleAr: "انتهى", priceMinor: 100, endsAtUtc: ended },
        { productIds: ["latte", "gone"], titleAr: "صنف اتمسح", priceMinor: 100, endsAtUtc: ends },
      ] });
    await cafe.say("ايه العروض اللي عندنا");
    expect(cafe.last()).toBe(text(reportText.offersNow,
      reportText.onItems, "• لاتيه: 60 جنيه بدل 75 جنيه (لحد 31/12)", "• موكا: خصم 20% (لحد 31/12)", "• كرواسون: خصم 10 جنيه (لحد 31/12)",
      reportText.meals, "• فطار: 90 جنيه بدل 115 جنيه (لحد 31/12)", "• موكا + كرواسون: 100 جنيه (لحد 31/12)"));
  });

  it("words free delivery, buy and get, and amount offers with their conditions", async () => {
    const buyGet = { kind: "buy_get", on: true, productIds: ["latte"] };
    const cases: Array<[deal: object, line: string]> = [
      [{ kind: "free_delivery", on: true, modes: ["delivery"], minSubtotalMinor: 20_000 }, "توصيل مجاني (لأقل طلب 200 جنيه)"],
      [{ ...buyGet, buy: 2, get: 1 }, "اشتري 2 وخد 1 ببلاش (أصناف محددة)"],
      [{ ...buyGet, buy: 1, get: 1, pct: 50 }, "اشتري 1 وخد 1 بخصم 50% (أصناف محددة)"],
      [{ ...buyGet, buy: 0, get: 0, pct: 20, hours: [900, 1140] }, "أصناف محددة بخصم 20% (من 3 م لـ 7 م)"],
      [{ kind: "order_off", on: true, amountMinor: 2_000, modes: ["dine_in", "pickup"], to: "2026-12-31", name: "Treat", i18n: { ar: { name: "هدية" } } },
        "هدية: خصم 20 جنيه على الطلب (في المكان واستلام، لحد 31/12)"],
    ];
    const off = { kind: "order_off", on: false, pct: 90 };
    await cafe.setPublished("$.profile.orderDeals", [...cases.map(([deal]) => deal), off].map((deal, index) => ({ id: `deal-${index}`, ...deal })));
    await cafe.say("ايه العروض اللي عندنا");
    expect(cafe.last()).toBe(text(reportText.offersNow, reportText.onOrder, ...cases.map(([, words]) => `• ${words}`)));
  });

  it("counts a meal offer's money, and its items as sold", async () => {
    await cafe.sell(at(30, 9), [{ name: "Breakfast box", minor: 10_000, members: ["latte", "croissant"] }]);
    await cafe.say("ايه أحسن العروض النهاردة");
    expect(cafe.last()).toContain(text(reportText.meals, "• Breakfast box: اتباعت مرة واحدة بـ 100 جنيه"));
    await cafe.say("ايه اللي ما باعش النهارده");
    expect(cafe.last()).toContain("(1):\n• موكا مثلجة");
  });

  it("leaves a cancelled order out, and counts an unpriced one without money", async () => {
    await cafe.sell(at(30, 9), [latte()]);
    await cafe.sell(at(30, 10), [latte()], { total: null });
    const cancelled = await cafe.sell(at(30, 11), [latte()]);
    await orderBook(cafe.env, "np").staffCancel(cancelled, "Mona", 0, at(30, 11, 30));
    await cafe.say("مبيعات النهارده");
    expect(cafe.last()).toBe(text(reportText.sales(reportText.soFar), "طلبين متأكدين · 75 جنيه", reportText.unpriced(1), reportText.cancelled(1)));
    await cafe.say("ايه الحاجات اللي باعت كتير النهارده");
    expect(cafe.last()).toContain("1. لاتيه: 2");
  });

  it("keeps two currencies apart, with no percent change and no discount figure", async () => {
    const dollars = { prices: { subtotalMinor: 2_000, serviceMinor: 0, taxMinor: 0, deliveryFeeMinor: 0, totalMinor: 2_000, currency: "USD" } };
    const offer = { offers: ["خصم"], offerIds: ["deal-1"], offerMinors: [500] };
    await cafe.sell(at(28, 10), [latte()]);
    await cafe.sell(at(29, 10), [latte()], offer);
    await cafe.sell(at(29, 11), [line("Latte", "latte", 2_000)], { ...offer, ...dollars });
    await cafe.say("بعنا كام امبارح");
    const when = `${reportText.periods.yesterday} (29/12)`;
    expect(cafe.last()).toBe(text(reportText.sales(when), "طلبين متأكدين · 75 جنيه + 20 USD", `${reportText.before.yesterday}: طلب واحد، 75 جنيه`));
    await cafe.say("ايه أحسن العروض امبارح");
    expect(cafe.last()).toBe(text(reportText.used(when), "1. خصم: اتستخدم مرتين، الطلبات اللي استخدمته وصلت 75 جنيه + 20 USD", reportText.itemOffersNotCounted));
  });

  it("reads the page's opening hours for quiet hours: none published, and closed on a special date", async () => {
    await cafe.sell(at(30, 9), [latte()]);
    await cafe.sell(at(30, 11), [latte()]);
    const question = "ايه الفترات اللي ما كانش فيها اوردرات";
    await cafe.setPublished("$.profile.openingHours", []);
    await cafe.setPublished("$.profile.openingWeek", null);
    await cafe.say(question);
    expect(cafe.last()).toBe(text(reportText.quietByOrders(reportText.soFar), "• من 10 ص لـ 11 ص"));
    await cafe.setPublished("$.profile.openingWeek", { timezone: "Africa/Cairo", intervals: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: 540, endMinute: 1_320 })) });
    await cafe.setPublished("$.profile.openingExceptions", [{ from: "2026-12-30", to: "2026-12-30", hours: [] }]);
    await cafe.say(question);
    expect(cafe.last()).toBe(reportText.noOpenHours(reportText.soFar));
  });

  it("gives a quiet stretch across midnight as one line when no opening hours are published", async () => {
    await cafe.sell(at(29, 1), [latte()]);
    await cafe.sell(at(29, 22), [latte()]);
    await cafe.setPublished("$.profile.openingHours", []);
    await cafe.setPublished("$.profile.openingWeek", null);
    await cafe.say("ايه الفترات اللي ما كانش فيها اوردرات امبارح");
    expect(cafe.last()).toBe(text(reportText.quietByOrders(`${reportText.periods.yesterday} (29/12)`), "• من 11 م لـ 1 ص"));
  });

  it("never adds a meal offer's money in two currencies together", async () => {
    const box: Line = { name: "Breakfast box", minor: 10_000, members: ["latte", "croissant"] };
    const dollars = { prices: { subtotalMinor: 2_000, serviceMinor: 0, taxMinor: 0, deliveryFeeMinor: 0, totalMinor: 2_000, currency: "USD" } };
    await cafe.sell(at(29, 10), [box]);
    await cafe.sell(at(30, 9), [box]);
    await cafe.sell(at(30, 10), [{ ...box, minor: 2_000 }], dollars);
    await cafe.say("ايه أحسن العروض الاسبوع");
    expect(cafe.last()).toContain(text(reportText.meals, "• Breakfast box: اتباعت مرتين بـ 200 جنيه",
      "• Breakfast box: اتباعت مرة واحدة بـ 20 USD", reportText.itemOffersNotCounted));
  });
});
