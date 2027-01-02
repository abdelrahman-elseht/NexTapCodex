import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { offerGuardText as guard } from "../../workers/phase1-foundation/src/bot/offer-guard-texts";
import { botText, offerText } from "../../workers/phase1-foundation/src/bot/texts";
import { timedAskText } from "../../workers/phase1-foundation/src/bot/timed-offer-texts";
import { at } from "../fixtures/order-sales-cafe";
import { questionsCafe, type QuestionsCafe } from "../fixtures/telegram-questions-cafe";
// Covers that no checkout offer or new price is wider than the message (bot/offer-guard.ts): conditions, days that are over and unknown words are
// answered and nothing is shown for a yes, whether patterns read the message, the decision model chose the kind, a button did, or the words came in
// a typed answer; and that polite words still make the offer. 30 December 2026 is a Wednesday. Latte is 75, Iced mocha 80, Croissant 40.

const { conditions, item, other } = offerText.inApp, { badDates, kinds } = offerText;
const DEAL = "خصم 10% على الطلب", BUY = "اشتري 2 لاتيه وخد 1", FREE = "اشتري 2 لاتيه وخد 1 لاتيه ببلاش";

describe("an offer or price is never wider than the message", () => {
  let cafe: QuestionsCafe, say: QuestionsCafe["say"], press: QuestionsCafe["press"], last: QuestionsCafe["last"];
  /** The decision model says the intent and the kind of offer; below the gate the kind is asked with buttons. */
  const model = (intent: string, kind = "other", confidence = 0.97) => { cafe.state.script = ({ questions }) => questions.map(({ id }) => ({ questionId: id,
    ranked: [{ optionId: id === "guard" ? "normal" : id === "intent" ? intent : id === "offer" ? kind : "item:latte", confidence: id === "offer" ? confidence : 0.97 }] })); };
  const stored = async () => (await cafe.env.DB.prepare(`SELECT json_extract(content_json,'$.orderDeals')||json_extract(published_content_json,'$.orderDeals')||(SELECT group_concat(price_minor) FROM catalog_products)||(SELECT count(*) FROM page_schedules) AS all_of
    FROM page_sections WHERE page_id='np' AND section_kind='profile-view'`).first<{ all_of: string }>())!.all_of;
  /** The answer, with nothing left for a yes to make. */
  const refused = async (message: string, line: string) => {
    await say(message);
    expect(last(), message).toBe(line);
    expect(JSON.stringify(cafe.sent.at(-1)!.buttons ?? []), message).not.toContain(botText.buttons.yes);
    expect(await stored(), message).toBe(before);
    await cafe.env.DB.prepare("DELETE FROM telegram_bot_sessions").run();
  };
  let before = "";

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: at(30, 15) });
    cafe = await questionsCafe();
    ({ say, press, last } = cafe);
    await cafe.setPublished("$.catalog.categories", [{ id: "menu", title: { ar: "المنيو" } }]);
    for (const index of [0, 1, 2]) await cafe.setPublished(`$.catalog.products[${index}].categoryIds`, ["menu"]);
    await cafe.env.DB.prepare(`UPDATE page_sections SET content_json=json_set(content_json,'$.orderDeals',json('[]')),published_content_json=json_set(published_content_json,'$.orderDeals',json('[]')) WHERE page_id='np' AND section_kind='profile-view'`).run();
    before = await stored();
  }, 120_000);
  beforeEach(async () => { await cafe.env.DB.prepare("DELETE FROM telegram_bot_sessions").run(); });
  afterAll(async () => { vi.useRealTimers(); await cafe?.miniflare.dispose(); expect(cafe.state.textCalls).toBe(0); });

  it("on the whole order", async () => {
    model("new_offer", "order_off");
    for (const [message, line] of [
      ["خصم 20% على الاوردر امبارح", badDates], ["خصم 10% على الاوردر الاسبوع اللي فات", badDates], ["10% off orders last week", badDates], ["10% off orders yesterday", badDates],
      ["خصم 10% على الاوردر على الدليفري", conditions], ["خصم 10% على الاوردر استلام بس", conditions], ["خصم 10% على الاوردرات في الصالة", conditions], ["10% off delivery orders", conditions], ["10% off pickup orders", conditions],
      ["10% off orders for dine in", conditions], ["10% off orders except Friday", conditions], ["خصم 10% على الاوردر ما عدا الجمعة", conditions], ["خصم 10% على الاوردر في يناير", conditions],
      ["خصم 10% على الاوردرات اللي تعدي 200 جنيه", offerText.whichMinimum], ["10% off orders for 200", offerText.whichMinimum],
      ["خصم 20% على الاوردر بحد أقصى 50 جنيه", guard.limit("بحد اقصي 50 جنيه")], ["خصم 20% على الاوردر ميزيدش عن 50 جنيه", guard.limit("ميزيدش عن 50")], ["20% off orders, not more than 50.5", guard.limit("not more than 50.5")],
      ["خصم 10% على الاوردر في فرع المعادي", guard.limit("فرع المعادي")], ["خصم 10% على الاوردر للعملاء الجداد", guard.limit("للعملاء الجداد")], ["10% off orders for new customers only", guard.limit("new customers")],
      ["خصم 10% على الاوردر للطلبة", guard.limit("للطلبه")], ["خصم 10% على الاوردر للطلبة فوق 200", guard.limit("للطلبه")], ["خصم 10% لأول أوردر", guard.limit("لاول اوردر")], ["10% off first order", guard.limit("first order")],
      ["خصم 10% على الاوردر لو الدفع كاش", guard.limit("كاش")], ["10% off orders only with cash", guard.limit("cash")], ["خصم 10% على الاوردر لترابيزة 5", guard.limit("لترابيزه 5")], ["خصم 10% على الاوردر مرة واحدة لكل عميل", guard.limit("مره واحده لكل عميل")],
      ["خصم 10% على الاوردر و20% لو فوق 500", guard.oneByOne], ["خصم 10% على اوردرات قسم المشروبات", item], ["خصم 20 جنيه على الاوردر", other],
      ["خصم 10% على الاوردر للمهندسين", guard.unread("للمهندسين")], ["10% off orders for doctors", guard.unread("doctors")],
    ] as const) await refused(message, line);
  }, 120_000);

  it("on buy and get", async () => {
    model("new_offer", "buy_get");
    for (const [message, line] of [
      [`${BUY} امبارح`, badDates], ["buy 2 latte get 1 free yesterday", badDates], [`${BUY} على الدليفري`, conditions], ["buy 2 latte get 1 free on delivery", conditions], [`${BUY} لو فوق 200`, conditions], [`${BUY} ما عدا الجمعة`, conditions],
      [`${BUY} للطلبة`, guard.limit("للطلبه")], [`للطلبة ${BUY} هدية`, guard.limit("للطلبه")], [`${BUY} لأول طلب`, guard.limit("لاول طلب")], [`${BUY} كرواسون كاش بس`, guard.limit("كاش")], ["buy 2 latte get 1 free at table 5", guard.limit("table 5")],
      ["buy 2 latte get 1 free one per customer", guard.limit("one per customer")], [`${BUY} من قسم الحلويات`, item], [`${BUY} كرواسون للمهندسين`, guard.unread("للمهندسين")], ["buy 2 latte get 1 free for doctors", guard.unread("for doctors")],
      ["اشتري 2 حاجة غريبة للمهندسين وخد 1 كرواسون", guard.unread("للمهندسين")], ["عرض هدية للطلبة", guard.limit("للطلبه")], ["عرض هدية مع القهوة", guard.unread("القهوه")],
    ] as const) await refused(message, line);
  }, 120_000);

  it("still makes what it knows, polite words and all", async () => {
    for (const [kind, line, messages] of [
      ["order_off", DEAL, ["من فضلك يا ريت خصم 10% على الاوردر للناس كلها النهارده بس", "عايز اعمل خصم 10% على كل الطلبات عندنا من بكرة", "please give everyone 10% off all orders today only", "ممكن تعملي خصم 10% على اجمالي الفاتورة يا باشا", "عايز خصم 10% للزباين", "خصم 10% عالاوردر لحد الجمعة"]],
      ["buy_get", FREE, [`من فضلك ${BUY} هدية للناس كلها النهارده بس`, "يا ريت تعمل عرض اشتري 2 لاتيه وخد واحد كمان ببلاش", "اشتري 2 لاتيه وخد التالت ببلاش", "please make an offer: buy 2 latte and get 1 latte for free today only"]],
    ] as const) for (const message of messages) {
      model("new_offer", kind);
      await say(message);
      expect(last(), message).toContain(`${offerText.confirmNew(line)}\n`);
      await say("لا");
    }
  }, 120_000);

  it("reads \"200 or more\" as the smallest order, with no model", async () => {
    cafe.state.script = () => { throw new Error("no model"); };
    for (const said of ["خصم 15% على الأوردر لو الطلب 200 جنيه أو أكتر", "خصم 15% على الأوردر لو الطلب 200 وطالع", "خصم 15% على الأوردر 200 جنيه فيما فوق", "خصم 15% على الأوردر لو الطلب 200 جنيه على الأقل", "15% off orders 200 EGP and above", "15% off orders of 200 or more"]) {
      await say(said);
      expect(last(), said).toContain(`${offerText.confirmNew("خصم 15% على الطلب (لأقل طلب 200 جنيه)")}\n`);
      await say("لا");
    }
    // a part of the price, or a condition, on "buy and get" is never answered as a price change
    for (const said of ["اشتري 2 كرواسون وخد الثاني بنص السعر ماعدا يوم الجمعة", "اشتري 2 لاتيه وخد 1 بنص السعر للطلاب وكرواسون مجاناً", "اشتري 2 لاتيه وخد 1 بنفس السعر"]) await refused(said, other);
    await refused(`${BUY} وسعر اللاتيه 60`, botText.sendOneByOne);
  }, 120_000);

  it("says a day that has just passed is over", async () => {
    vi.setSystemTime(at(31, 12));
    for (const said of [`${DEAL} لحد 28/12`, `${DEAL} لحد 30/12`, `${DEAL} من 20/12 لحد 25/12`, `${DEAL} لحد نهاية نوفمبر`, `${BUY} لحد 28/12`, "الكرواسون بـ 30 لحد 28/12", "خصم 10% على الكرواسون لحد 28/12"]) await refused(said, badDates);
    await say(`${DEAL} لحد 5/1`);
    expect(last()).toContain("هيشتغل: لحد 5/1");
    vi.setSystemTime(at(30, 15));
  }, 120_000);

  it("reads the message's words also when a button chose the kind", async () => {
    model("new_offer", "order_off", 0.4);
    for (const [message, kind, line] of [
      ["عايز 10% للمهندسين", kinds.order_off, guard.unread("للمهندسين")], ["عرض حلو للمهندسين", kinds.buy_get, guard.unread("للمهندسين")], ["عايز 10% على اللاتيه", kinds.order_off, guard.unread("اللاتيه")],
    ] as const) {
      await say(message);
      await press(kind);
      expect(last(), message).toBe(line);
    }
    // what is a condition for every kind is said at once
    await refused("عايز 10% للطلبة", guard.limit("للطلبه"));
    await say("عايز 10% للزباين لحد الجمعة");
    await press(kinds.order_off);
    expect(last()).toContain(`${DEAL}\nعلى أي طلب، من غير حد أدنى.\nهيشتغل: لحد 1/1.`);
  });

  it("keeps or refuses what a typed answer says beside the answer", async () => {
    model("new_offer", "order_off");
    const answer = async (start: string, text: string) => { await cafe.env.DB.prepare("DELETE FROM telegram_bot_sessions").run(); await say(start); await say(text); return last(); };
    const percent = "خصم 95% على الاوردر", minimum = "10% off orders for 200", gift = "اشتري 2 لاتيه وخد هدية";
    expect(await answer(percent, "20 للطلبة")).toBe(guard.limit("للطلبه"));
    expect(await answer(percent, "20 على الدليفري")).toBe(conditions);
    expect(await answer(percent, "20 للمهندسين")).toBe(guard.unread("للمهندسين"));
    expect(await answer(percent, "20 لحد الجمعة")).toContain("هيشتغل: لحد 1/1.");
    expect(await answer(`${percent} لحد الخميس`, "20 كل جمعة")).toBe(conditions);
    expect(await answer(minimum, "200 جنيه امبارح")).toBe(badDates);
    expect(await answer(minimum, "فوق 200 جنيه")).toContain("لأقل طلب 200 جنيه");
    expect(await answer(gift, "1 للطلبة")).toBe(guard.limit("للطلبه"));
    model("new_offer", "buy_get");
    expect(await answer("ابدأ حاجة للزباين", "اللاتيه للمهندسين")).toBe(guard.unread("للمهندسين"));
    expect(await answer("ابدأ حاجة للزباين", "اللاتيه")).toBe(offerText.howManyBought("لاتيه", 9));
    model("new_offer", "item");
    expect(await answer("عايز اعمل عرض على صنف", "اللاتيه للمهندسين")).toBe(guard.unread("للمهندسين"));
    expect(await answer("عايز اعمل عرض على صنف", "اللاتيه")).toBe(timedAskText.value);
    expect(await stored()).toBe(before);
  });

  it("never changes a price now that was said for later, for a time or for some orders", async () => {
    model("price");
    for (const message of ["سعر اللاتيه 40 من بكرة", "latte price 40 from tomorrow", "سعر اللاتيه 60 بالليل بس", "سعر اللاتيه 60 من 5/1", "سعر اللاتيه 60 من الاسبوع الجاي", "latte price 60 after 6pm", "سعر اللاتيه 60 على الدليفري", "سعر اللاتيه 60 للطلبة",
      "سعر اللاتيه 60 في فرع المعادي", "خلي البتاع 60 بكرة",
      "اللاتيه بـ 60 جنيه بس لو اشترى كرواسون", "سعر اللاتيه 60 لو الطلب كبير", "سعر اللاتيه 60 إذا خد كرواسون", "سعر اللاتيه 60 لما ياخد كرواسون", "سعر اللاتيه 60 مع أي حلو", "سعر اللاتيه 60 بس للمهندسين", "سعر اللاتيه 60 للمهندسين بس", "latte price 60 if they pay early", "latte price 60 when ordered twice", "latte price 60 with any dessert", "latte price 60 only for doctors", "لو سمحت سعر اللاتيه 60 لو الجو حر"]) await refused(message, guard.priceNow);
    for (const message of ["خلي اللاتيه 60 لحد الجمعة", "latte price 60 until Friday"]) { await say(message); expect(last(), message).toContain("لاتيه بـ 60 جنيه بدل 75 لحد الجمعة 1/1"); await say("لا"); }
    await say("سعر اللاتيه 90 لحد الجمعة");
    expect(last()).toContain("سعر العرض لازم يبقى أقل من سعر لاتيه");
    await say("لا");
    await say("سعر اللاتيه");
    expect(last()).toBe(botText.typePrice);
    await say("60 من بكرة");
    expect(last()).toBe(guard.priceNow);
    for (const message of ["سعر اللاتيه 60", "سعر اللاتيه 60 دلوقتي", "سعر اللاتيه بقى 60 من النهارده", "خلي القهوة بلبن بـ 60 لو سمحت", "لو سمحت سعر اللاتيه 60", "سعر اللاتيه 60 بس لو سمحت", "latte price 60 if possible", "سعر اللاتيه 60 بس", "سعر اللاتيه 60 للكل بس", "غير سعر اللاتيه بس لـ 60"]) { await say(message); expect(last(), message).toBe("لاتيه من 75 جنيه لـ 60 جنيه؟"); await say("لا"); }
    expect(await stored()).toBe(before);
  }, 120_000);
});
