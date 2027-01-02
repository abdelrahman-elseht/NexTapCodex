import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClosedAnswer } from "../../workers/phase1-foundation/src/bot/models";
import { queuePublisher } from "../../workers/phase1-foundation/src/bot/publish-queue";
import { findBotPerson } from "../../workers/phase1-foundation/src/bot/links";
import { botText, offerText, reportText } from "../../workers/phase1-foundation/src/bot/texts";
import { timedAskText as ask, timedOfferText as words } from "../../workers/phase1-foundation/src/bot/timed-offer-texts";
import { SCHEDULE_CATALOG_CRON } from "../../workers/phase1-foundation/src/cron-schedules";
import type { OrderDeal } from "../../workers/phase1-foundation/src/domain/order-deals";
import { PRICING_PATHS, priceOrder, pricingSource } from "../../workers/phase1-foundation/src/domain/order-pricing";
import app from "../../workers/phase1-foundation/src/index";
import { processScheduledWork } from "../../workers/phase1-foundation/src/scheduled-work";
import { CAIRO, at } from "../fixtures/order-sales-cafe";
import { questionsCafe, staff, type QuestionsCafe } from "../fixtures/telegram-questions-cafe";
// Covers making and ending an offer on one item or a meal by message, as the owner meets it: each form with its exact confirmation, what is
// stored and what guests then pay on the published page, each missing part asked, refusals and warnings, and Undo. The reader's own cases are
// tests/unit/telegram-timed-offer-read.test.ts; the writes, phase1-telegram-bot-timed-offers.test.ts. 30 December 2026 is a Wednesday.

const { yes, no, undo } = botText.buttons, PAGE = "/admin/businesses/nb/pages/np";
const product = (id: string, ar: string, en: string, priceMinor: number, extra: Record<string, unknown> = {}) => ({ id, productCode: id, title: { ar, en }, options: [] as unknown[], priceMinor, visible: true, priceVisible: true, categoryIds: ["mains"], ...extra });
const MENU = [product("cap", "كابتشينو", "Cappuccino", 5000, { options: [{ id: "size", title: { ar: "الحجم" }, values: ["صغير", { label: "كبير", priceMinorDelta: 1000 }] }] }),
  product("latte", "لاتيه", "Latte", 6000), product("cro", "كرواسون", "Croissant", 5000), product("mocha", "موكا", "Mocha", 8000), product("hidden", "مخفي", "Hidden", 5000, { visible: false })];
const answer = (questionId: string, ...ranked: Array<[string, number]>): ClosedAnswer => ({ questionId, ranked: ranked.map(([optionId, confidence]) => ({ optionId, confidence })) });
const normal = answer("guard", ["normal", 0.97]);

describe("Telegram bot, an offer on an item or a meal by message", () => {
  let cafe: QuestionsCafe, env: QuestionsCafe["env"], say: QuestionsCafe["say"], press: QuestionsCafe["press"], last: QuestionsCafe["last"];
  const buttons = () => cafe.sent.at(-1)?.buttons?.flat().map((button) => button.text) ?? [];
  const schedules = async () => (await env.DB.prepare("SELECT state, draft_json, starts_at_utc AS starts, ends_at_utc AS ends FROM page_schedules ORDER BY rowid").all<{ state: string; draft_json: string; starts: string; ends: string }>()).results
    .map(({ draft_json, ...row }) => ({ ...row, ...JSON.parse(draft_json) as { productIds: string[]; discount: unknown } }));
  const deals = async () => {
    const row = await env.DB.prepare("SELECT json_extract(content_json,'$.orderDeals') AS draft, json_extract(published_content_json,'$.orderDeals') AS live FROM page_sections WHERE page_id='np' AND section_kind='profile-view'").first<{ draft: string; live: string }>();
    expect(row!.draft).toBe(row!.live);
    return JSON.parse(row!.live) as OrderDeal[];
  };
  const setDeals = (list: unknown[]) => env.DB.prepare("UPDATE page_sections SET content_json=json_set(content_json,'$.orderDeals',json(?1)),published_content_json=json_set(published_content_json,'$.orderDeals',json(?1)) WHERE page_id='np' AND section_kind='profile-view'").bind(JSON.stringify(list)).run();
  const nothing = async () => expect([await schedules(), await deals()]).toEqual([[], []]);
  /** What a guest's order comes to on the page as published. */
  async function total(items: Array<{ id: string; quantity?: number; options?: string[] }>, when = new Date()) {
    const row = await env.DB.prepare(`SELECT json_extract(pp.snapshot_json,${PRICING_PATHS.map((path) => `'${path}'`).join(",")}) AS pricing FROM business_pages p JOIN page_publications pp ON pp.id=p.published_publication_id WHERE p.id='np'`).first<{ pricing: string }>();
    const priced = priceOrder({ ...pricingSource(row!.pricing)!, charges: null }, items.map((item) => ({ name: item.id, quantity: 1, ...item })), { mode: "dine_in", now: when, timeZone: CAIRO, language: "ar" })!;
    return priced.lines.find((line) => line.problem)?.problem ?? priced.totalMinor;
  }
  async function saveMenu(products: unknown[]) {
    const { revision } = (await env.DB.prepare("SELECT revision FROM page_catalogs WHERE page_id='np'").first<{ revision: number }>())!;
    expect((await app.request(`${PAGE}/catalog`, { method: "PUT", headers: staff, body: JSON.stringify({ expectedRevision: revision, categories: [{ id: "mains", title: { ar: "مشروبات" } }], products }) }, env)).status).toBe(200);
    const found = await findBotPerson(env.DB, "555");
    if (found.status !== "active") throw new Error("no linked person");
    await queuePublisher(env, () => new Date()).publishCatalog(found.person, "instant");
  }

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: at(30, 12) });
    cafe = await questionsCafe();
    ({ env, say, press, last } = cafe);
    cafe.state.publisher = queuePublisher(env, () => new Date());
  });
  beforeEach(async () => {
    vi.setSystemTime(at(30, 12));
    await env.DB.batch(["page_schedule_work", "page_schedules", "audit_events", "operation_receipts", "telegram_bot_sessions"].map((table) => env.DB.prepare(`DELETE FROM ${table}`)));
    await setDeals([]);
    await saveMenu(MENU);
    cafe.sent.length = 0; cafe.decisionCalls.length = 0;
    cafe.state.script = () => { throw new Error("the model should not be asked"); };
  });
  afterAll(async () => { vi.useRealTimers(); expect(cafe?.state.textCalls).toBe(0); await cafe?.miniflare.dispose(); });

  const CHOICES = words.warned.choices(["كابتشينو"]);

  it("makes a percent off one item until a day: shown in full, nothing before the yes, charged as said, and full again after it", async () => {
    await say("خصم 20% على الكابتشينو لحد الجمعة");
    expect(last()).toBe(`عرض جديد:\nكابتشينو بـ 40 جنيه بدل 50 (خصم 20%) لحد الجمعة 1/1 الساعة 11:59 م\n${CHOICES}\nأشغّله؟`);
    await nothing();
    await press(yes);
    expect(last()).toBe("تمام، عملت العرض: كابتشينو بـ 40 جنيه بدل 50 (خصم 20%) لحد الجمعة 1/1 الساعة 11:59 م.");
    expect(await schedules()).toMatchObject([{ state: "active", productIds: ["cap"], discount: { type: "percent", value: 20 }, ends: "2027-01-01T21:59:00.000Z" }]);
    expect([await total([{ id: "cap" }]), await total([{ id: "cap", options: ["الحجم: كبير"] }]), await total([{ id: "cap" }], new Date("2027-01-01T21:58:59Z")), await total([{ id: "cap" }], new Date("2027-01-01T21:59:00Z"))]).toEqual([4000, 5000, 4000, 5000]);
    await press(undo);
    expect([last(), await total([{ id: "cap" }])]).toEqual([words.undoneMake("كابتشينو بـ 40 جنيه بدل 50 (خصم 20%) لحد الجمعة 1/1 الساعة 11:59 م"), 5000]);
    expect(cafe.decisionCalls).toHaveLength(0);
  });

  it("makes a new price, asks for the end, and asks when the price said is not today's", async () => {
    await say("الكابتشينو بـ 40 بدل 50 الأسبوع ده");
    expect([last(), buttons()]).toEqual([ask.end, ["النهارده بس", "أسبوع", "شهر"]]);
    await press("أسبوع");
    expect(last()).toBe(`عرض جديد:\nكابتشينو بـ 40 جنيه بدل 50 لحد الثلاثاء 5/1 الساعة 11:59 م\n${CHOICES}\nأشغّله؟`);
    await say("تمام");
    expect(await total([{ id: "cap" }])).toBe(4000);

    await say("اللاتيه بـ 40 بدل 50 لحد الجمعة");
    expect([last(), buttons()]).toEqual(["سعر لاتيه دلوقتي 60 جنيه مش 50 جنيه. أكمّل العرض على السعر ده؟", [yes, no]]);
    await say("تمام");
    expect(last()).toBe("عرض جديد:\nلاتيه بـ 40 جنيه بدل 60 لحد الجمعة 1/1 الساعة 11:59 م\nأشغّله؟");
    await press(no);
    expect([last(), (await schedules()).length]).toEqual([botText.cancelled, 1]);
  });

  it("makes a meal at one price, asks whether two items at one price are one, and for its price", async () => {
    await say("كابتشينو وكرواسون بـ 90 لمدة أسبوع");
    expect(last()).toBe(`عرض جديد:\nكابتشينو + كرواسون بـ 90 جنيه بدل 100 لحد الثلاثاء 5/1 الساعة 11:59 م\n${CHOICES}\nأشغّله؟`);
    await press(yes);
    expect(await schedules()).toMatchObject([{ productIds: ["cap", "cro"], discount: { type: "price", value: 9000 }, state: "active" }]);
    expect([await total([{ id: "__bundle_offer_0" }]), await total([{ id: "cap" }, { id: "cro" }]), await total([{ id: "__bundle_offer_0" }], new Date("2027-01-05T21:59:00Z"))]).toEqual([9000, 10_000, "gone"]);

    await say("لاتيه وموكا بـ 120");
    expect([last(), buttons()]).toEqual([ask.oneMeal(["لاتيه", "موكا"], "120 جنيه"), [yes, no]]);
    await press(yes);
    expect(last()).toBe(ask.end);
    await say("الجمعة");
    expect(last()).toContain("لاتيه + موكا بـ 120 جنيه بدل 140 لحد الجمعة 1/1");
    await say("وجبة لاتيه وموكا بـ 150 لحد الجمعة");
    expect(last()).toBe(`${words.refused.meal_not_lower("140 جنيه")}\n${ask.mealPrice}`);
    await say("130");
    expect(last()).toContain("لاتيه + موكا بـ 130 جنيه بدل 140");
  });

  it("makes a percent that comes again every day as a discount in the cart, and says so", async () => {
    await say("20% off latte every day from 3 to 5");
    expect([last(), buttons()]).toEqual([offerText.whichHours, ["من 3 ص لـ 5 ص", "من 3 م لـ 5 م"]]);
    await press("من 3 م لـ 5 م");
    expect(last()).toBe(`عرض جديد:\nخصم 20% على لاتيه\nيعني بـ 48 جنيه بدل 60.\nهيشتغل: من 3 م لـ 5 م، لحد ما توقفه.\n${ask.inCart}\nأشغّله؟`);
    await nothing();
    await press(yes);
    expect(last()).toBe("تمام، عملت العرض: خصم 20% على لاتيه (من 3 م لـ 5 م).");
    const [deal] = await deals();
    expect(deal).toEqual({ id: deal!.id, kind: "buy_get", on: true, buy: 0, get: 0, pct: 20, productIds: ["latte"], hours: [900, 1020] });
    const order = [{ id: "latte", quantity: 3 }, { id: "mocha" }];
    expect([await total(order, new Date(at(30, 14, 59))), await total(order, new Date(at(30, 15))), await total(order, new Date(at(31, 16, 59))), await total(order, new Date(at(30, 17)))]).toEqual([26_000, 3 * 4800 + 8000, 3 * 4800 + 8000, 26_000]);
    await say("ايه العروض الشغالة");
    expect(last()).toBe(reportText.noOffersNow);
    await say("خصم 20% على اللاتيه كل يوم من 3 م لـ 5 م");
    expect(last()).toBe(offerText.already("خصم 20% على لاتيه (من 3 م لـ 5 م)"));
    await say("خصم 10% على الكابتشينو كل جمعة لحد 30/1");
    expect(last()).toBe(`عرض جديد:\nخصم 10% على كابتشينو\nيعني بـ 45 جنيه بدل 50.\nهيشتغل: كل جمعة، لحد 30/1.\n${ask.inCart}\n${ask.onChoices}\nأشغّله؟`);
    await press(yes);
    expect([await total([{ id: "cap", options: ["الحجم: كبير"] }], new Date(at(32, 12))), await total([{ id: "cap" }], new Date(at(33, 12)))]).toEqual([5400, 5000]);
  });

  it("takes one day's hours as one stretch, and a first day as a planned start", async () => {
    await say("خصم 50% على اللاتيه النهارده من 3 لـ 5");
    expect(last()).toBe("عرض جديد:\nلاتيه بـ 30 جنيه بدل 60 (خصم 50%) من الأربعاء 30/12 الساعة 3 م لحد الأربعاء 30/12 الساعة 5 م\nأشغّله؟");
    await press(yes);
    expect(await schedules()).toMatchObject([{ state: "scheduled", starts: new Date(at(30, 15)).toISOString(), ends: new Date(at(30, 17)).toISOString() }]);
    expect(await total([{ id: "latte" }])).toBe(6000);
    vi.setSystemTime(at(30, 15, 1));
    await processScheduledWork(env, Date.now(), SCHEDULE_CATALOG_CRON);
    expect([await total([{ id: "latte" }]), await total([{ id: "latte" }], new Date(at(30, 17)))]).toEqual([3000, 6000]);

    await say("خصم 10% على الموكا من الجمعة لمدة أسبوع");
    expect(last()).toBe("عرض جديد:\nموكا بـ 72 جنيه بدل 80 (خصم 10%) من الجمعة 1/1 الساعة 12 ص لحد الخميس 7/1 الساعة 11:59 م\nأشغّله؟");
    await press(yes);
    await say("وقف عرض الموكا");
    expect(last()).toBe(offerText.confirmEnd("موكا بـ 72 جنيه بدل 80 (خصم 10%) من الجمعة 1/1 الساعة 12 ص لحد الخميس 7/1 الساعة 11:59 م"));
  });

  it("asks for the item, the value and the end, one by one", async () => {
    await say("خصم 15%");
    await press(offerText.kinds.item);
    expect([last(), buttons()]).toEqual([ask.whichItem, ["كابتشينو", "لاتيه", "كرواسون"]]);
    await say("الموكا");
    expect(last()).toBe(ask.end);

    cafe.state.script = ({ questions }) => questions[0]!.id === "offer" ? [answer("offer", ["item", 0.95])] : [normal, answer("intent", ["new_offer", 0.95])];
    await say("عايز اعمل عرض على اللاتيه");
    expect([last(), buttons()]).toEqual([ask.value, ["10%", "15%", "20%", "25%"]]);
    await say("45");
    expect([last(), buttons()]).toEqual([ask.percentOrPrice(45), ["خصم 45%", "السعر 45 جنيه"]]);
    await press("السعر 45 جنيه");
    await press("النهارده بس");
    expect(last()).toBe("عرض جديد:\nلاتيه بـ 45 جنيه بدل 60 لحد الأربعاء 30/12 الساعة 11:59 م\nأشغّله؟");

    // words no item has: the model is sure of one, and unsure of the other
    cafe.state.script = ({ text }) => [normal, text === "القهوه بالشوكولاته" ? answer("item", ["item:mocha", 0.95]) : answer("item", ["item:cap", 0.5], ["item:latte", 0.4])];
    await say("خصم 20% على القهوة بالشوكولاتة لحد الجمعة");
    expect(last()).toContain("موكا بـ 64 جنيه بدل 80 (خصم 20%)");
    await say("خصم 20% على القهوة باللبن لحد الجمعة");
    expect([last(), buttons()]).toEqual([ask.whichMeant("القهوه باللبن"), ["كابتشينو", "لاتيه"]]);
    await press("لاتيه");
    expect(last()).toContain("لاتيه بـ 48 جنيه بدل 60 (خصم 20%)");
    await nothing();
  });

  it("refuses, asks again for what one answer puts right, and never drops a count, a size or a condition", async () => {
    for (const [message, text] of [
      ["2 كابتشينو وكرواسون بـ 90 لمدة أسبوع", ask.count], ["خصم 20% على الكابتشينو الكبير", offerText.inApp.size], ["خصم 20% على الكابتشينو واللاتيه", offerText.inApp.item], ["خصم 20% على المشروبات", offerText.inApp.item],
      ["خصم 20% على الكابتشينو دليفري بس", offerText.inApp.conditions], ["خصم 20% على الكابتشينو للطلبة", ask.unread("للطلبه")], ["خصم 10 جنيه على الكابتشينو", ask.amount],
      ["كابتشينو وكرواسون بـ 90 كل جمعة", ask.mealRepeats], ["خصم 20% على المخفي لحد الجمعة", words.refused.not_shown(["مخفي"])], ["خصم 20% على اللاتيه كل جمعة لحد الخميس", offerText.neverRuns("كل جمعة، لحد 31/12")],
    ] as const) { await say(message); expect(last(), message).toBe(text); }
    await say("اللاتيه بـ 70 لحد الجمعة");
    expect(last()).toBe(`${words.refused.not_lower("لاتيه", "60 جنيه")}\n${ask.value}`);
    // a bare number above the percents, for an item that costs no more, is a percent too high
    await say("95");
    expect(last()).toBe(`${words.refused.bad_percent}\n${ask.value}`);
    await say("95 جنيه");
    expect(last()).toBe(`${words.refused.not_lower("لاتيه", "60 جنيه")}\n${ask.value}`);
    await say("50 جنيه");
    expect(last()).toContain("لاتيه بـ 50 جنيه بدل 60");
    await say("خصم 95% على اللاتيه لحد الجمعة");
    expect(last()).toBe(`${words.refused.bad_percent}\n${ask.value}`);
    await say("اللاتيه بـ 50 بدل 60 النهارده من 8 ص لـ 10 ص");
    expect(last()).toBe(`${words.refused.ended}\n${ask.end}`);
    await say("الكابتشينو بـ 40 بدل 50 كل جمعة");
    expect([last(), buttons()]).toEqual([ask.priceRepeats({ percent: 20, price: "40 جنيه" }), ["خصم 20%", no]]);
    await press("خصم 20%");
    expect(last()).toContain("خصم 20% على كابتشينو\nيعني بـ 40 جنيه بدل 50.\nهيشتغل: كل جمعة، لحد ما توقفه.");
    await nothing();
    // a price with no offer word, end or "instead of" stays a price change
    cafe.state.script = () => [normal, answer("intent", ["price", 0.95])];
    for (const message of ["الكابتشينو بـ 40", "سعر الكابتشينو 40"]) { await say(message); expect(last(), message).not.toMatch(/عرض|لحد/); expect(last(), message).toContain("40"); await say("لا"); }
  });

  it("warns of an offer of the other kind, refuses one on top of the same kind, and refuses a yes after the price changed", async () => {
    await say("خصم 20% على اللاتيه لحد الجمعة");
    await press(yes);
    const line = "لاتيه بـ 48 جنيه بدل 60 (خصم 20%) لحد الجمعة 1/1 الساعة 11:59 م";
    await say("خصم 10% على اللاتيه لحد الخميس");
    expect(last()).toBe(words.refused.overlap(line));
    await say("خصم 10% على اللاتيه كل جمعة");
    expect(last()).toContain(`\n${ask.itemOfferToo([line])}\n`);
    await press(yes);
    // both count on Friday: 10% off the 48 the item costs then
    expect([await total([{ id: "latte" }], new Date(at(32, 12))), await total([{ id: "latte" }], new Date(at(39, 12)))]).toEqual([4320, 5400]);
    await say("وقف العرض");
    expect(buttons()).toEqual(["خصم 10% على لاتيه (كل جمعة)", line]);
    await press(line);
    expect(last()).toBe(offerText.confirmEnd(line));
    await press(yes);
    expect([last(), await total([{ id: "latte" }])]).toEqual([words.ended(line), 6000]);
    await say("خصم 10% على اللاتيه لحد الجمعة");
    expect(last()).toContain(words.warned.checkout(["خصم 10% على لاتيه (كل جمعة)"]));

    for (const message of ["خصم 20% على الموكا لحد الجمعة", "خصم 20% على الموكا كل جمعة"]) {
      await saveMenu(MENU);
      await say(message);
      await saveMenu(MENU.map((each) => each.id === "mocha" ? { ...each, priceMinor: 9000 } : each));
      await press(yes);
      expect(last(), message).toBe(words.changedMeanwhile);
    }
  });

  it("ends the offer a message names, says when that item has none, and Undo brings it back", async () => {
    await say("وقف عرض الكابتشينو");
    expect(last()).toBe(ask.noneOnAny(["كابتشينو"]));
    for (const message of ["خصم 20% على الكابتشينو لحد الجمعة", "كرواسون ولاتيه بـ 90 لحد الجمعة", "خصم 10% على الموكا كل جمعة", "خصم 5% على الاوردر"]) { await say(message); await press(yes); }
    await say("وقف العرض");
    expect(buttons()).toHaveLength(4);
    await say("stop the cappuccino offer");
    expect(last()).toContain("أوقف العرض ده؟\nكابتشينو بـ 40 جنيه بدل 50");
    await press(yes);
    // with the 5% off the order
    expect(await total([{ id: "cap" }])).toBe(4750);
    await press(undo);
    expect([last(), await total([{ id: "cap" }])]).toEqual([words.undoneEnd("كابتشينو بـ 40 جنيه بدل 50 (خصم 20%) لحد الجمعة 1/1 الساعة 11:59 م"), 3800]);
    await say("وقف عرض الموكا");
    await press(yes);
    expect(last()).toBe(offerText.ended("خصم 10% على موكا (كل جمعة)"));
    await say("وقف عرض الموكا");
    expect([last(), buttons().length]).toEqual([ask.noneOn(["موكا"]), 3]);
  });
});
