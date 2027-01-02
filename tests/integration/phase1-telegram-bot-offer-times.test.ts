import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { botText, offerText } from "../../workers/phase1-foundation/src/bot/texts";
import { dealIsLive, type OrderDeal } from "../../workers/phase1-foundation/src/domain/order-deals";
import { at, CAIRO } from "../fixtures/order-sales-cafe";
import { questionsCafe, type QuestionsCafe } from "../fixtures/telegram-questions-cafe";
// Covers checkout offers made by message with a last day, week days, hours or one day: the sentences, what the yes shows, the stored offer and
// when the order route's own judge (dealIsLive) has it on, hours with no morning or evening, refused dates, what stays in the app, and Undo.
// 30 December 2026 is a Wednesday. The words of an offer without any of these are phase1-telegram-bot-offers.test.ts's.

const { yes, undo } = botText.buttons;
const ORDER = "خصم 10% على الاوردر", LINE = "خصم 10% على الطلب";
const live = (deal: OrderDeal, day: number, hour: number, minute = 0) => dealIsLive(deal, new Date(at(day, hour, minute)), CAIRO);

describe("Telegram bot checkout offers with days, hours or an end", () => {
  let cafe: QuestionsCafe, say: QuestionsCafe["say"], press: QuestionsCafe["press"], last: QuestionsCafe["last"];
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: at(30, 15) });
    cafe = await questionsCafe();
    ({ say, press, last } = cafe);
    await cafe.setPublished("$.catalog.categories", [{ id: "menu", title: { ar: "المنيو" } }]);
    for (const index of [0, 1, 2]) await cafe.setPublished(`$.catalog.products[${index}].categoryIds`, ["menu"]);
    await clear();
  });
  afterEach(async () => { vi.useRealTimers(); expect([cafe.decisionCalls.length, cafe.state.textCalls]).toEqual([0, 0]); await cafe.miniflare.dispose(); });

  const clear = () => cafe.env.DB.prepare(`UPDATE page_sections SET content_json=json_set(content_json,'$.orderDeals',json('[]')),published_content_json=json_set(published_content_json,'$.orderDeals',json('[]'))
    WHERE page_id='np' AND section_kind='profile-view'`).run();
  const stored = async () => {
    const row = await cafe.env.DB.prepare("SELECT json_extract(content_json,'$.orderDeals') AS draft, json_extract(published_content_json,'$.orderDeals') AS live FROM page_sections WHERE page_id='np' AND section_kind='profile-view'").first<{ draft: string; live: string }>();
    expect(row!.draft).toBe(row!.live);
    return JSON.parse(row!.live) as OrderDeal[];
  };
  const buttons = () => cafe.sent.at(-1)?.buttons?.flat().map((button) => button.text) ?? [];

  it("reads each way of saying it, shows it before the yes and stores just that", async () => {
    for (const [message, when, shown] of [
      [`${ORDER} لحد الخميس`, { to: "2026-12-31" }, "لحد 31/12"],
      [`${ORDER} لمدة أسبوع`, { to: "2027-01-05" }, "لحد 5/1"],
      [`${ORDER} لمدة 3 أيام`, { to: "2027-01-01" }, "لحد 1/1"],
      [`${ORDER} لآخر الشهر`, { to: "2026-12-31" }, "لحد 31/12"],
      ["10% off orders until Friday", { to: "2027-01-01" }, "لحد 1/1"],
      [`${ORDER} كل جمعة`, { days: [5] }, "كل جمعة، لحد ما توقفه"],
      [`${ORDER} من الأحد للأربعاء`, { days: [0, 1, 2, 3] }, "كل أحد واثنين وثلاثاء وأربعاء، لحد ما توقفه"],
      [`${ORDER} من 4 العصر لـ 7 المغرب`, { hours: [960, 1140] }, "من 4 م لـ 7 م، لحد ما توقفه"],
      [`${ORDER} كل يوم من 4 م لـ 7 م`, { hours: [960, 1140] }, "من 4 م لـ 7 م، لحد ما توقفه"],
      [`${ORDER} النهارده بس`, { from: "2026-12-30", to: "2026-12-30" }, "النهارده بس (30/12)"],
      [`${ORDER} بكرة بس`, { from: "2026-12-31", to: "2026-12-31" }, "يوم 31/12 بس"],
      [`${ORDER} من 5/1 لـ 10/1`, { from: "2027-01-05", to: "2027-01-10" }, "من 5/1 لـ 10/1"],
      [`${ORDER} كل جمعة من 4 م لـ 7 م لحد 30/1`, { to: "2027-01-30", days: [5], hours: [960, 1140] }, "كل جمعة، من 4 م لـ 7 م، لحد 30/1"],
      // two days ago: the next one, and its year is said
      [`${ORDER} لحد 28/12/2027`, { to: "2027-12-28" }, "لحد 28/12/2027"],
    ] as const) {
      await clear();
      await say(message);
      expect(last(), message).toBe(`عرض جديد:\n${LINE}\nعلى أي طلب، من غير حد أدنى.\nهيشتغل: ${shown}.\nأشغّله؟`);
      expect(await stored(), message).toEqual([]);
      await press(yes);
      const [deal] = await stored();
      expect(deal, message).toEqual({ id: deal!.id, kind: "order_off", on: true, pct: 10, ...when });
    }
  });

  it("is on for guests exactly on the days and hours written, and Undo switches it off", async () => {
    await say("اشتري 2 لاتيه وخد 1 كرواسون هدية كل خميس وجمعة من 10 بالليل لـ 2 بالليل لحد 1/1");
    expect(last()).toBe("عرض جديد:\nاشتري 2 لاتيه وخد 1 كرواسون ببلاش\nبيتكرر في نفس الطلب كل ما العدد يكمل.\nهيشتغل: كل خميس وجمعة، من 10 م لـ 2 ص، لحد 1/1.\nأشغّله؟");
    await press(yes);
    expect(last()).toBe(offerText.made("اشتري 2 لاتيه وخد 1 كرواسون ببلاش (كل خميس وجمعة، من 10 م لـ 2 ص، لحد 1/1)"));
    const [deal] = await stored();
    // Wednesday night, Thursday before and from 10, the night after Friday the last day, and the next Thursday (day 38 is 7 January)
    expect([live(deal!, 30, 23), live(deal!, 31, 21, 59), live(deal!, 31, 22), live(deal!, 33, 1, 59), live(deal!, 33, 2), live(deal!, 38, 23)]).toEqual([false, false, true, true, false, false]);
    await press(undo);
    expect(last()).toBe(offerText.undoneNew("اشتري 2 لاتيه وخد 1 كرواسون ببلاش (كل خميس وجمعة، من 10 م لـ 2 ص، لحد 1/1)"));
    expect((await stored())[0]!.on).toBe(false);
  });

  it("asks with two buttons when the hours may be morning or evening, after what else is missing", async () => {
    await say("خصم 95% على الاوردر من 4 لـ 7");
    expect(last()).toBe(offerText.whichPercent(90));
    await say("20");
    expect([last(), buttons()]).toEqual([offerText.whichHours, ["من 4 ص لـ 7 ص", "من 4 م لـ 7 م"]]);
    await press("من 4 م لـ 7 م");
    expect(last()).toContain("هيشتغل: من 4 م لـ 7 م، لحد ما توقفه.");
    await press(yes);
    const [deal] = await stored();
    expect(deal!.hours).toEqual([960, 1140]);
    expect([live(deal!, 30, 15, 59), live(deal!, 30, 16), live(deal!, 30, 18, 59), live(deal!, 30, 19)]).toEqual([false, true, true, false]);
    await say(`${ORDER} من 10 لـ 2`);
    expect(buttons()).toEqual(["من 10 ص لـ 2 م", "من 10 م لـ 2 ص"]);
    await say("بالليل");
    expect(last()).toContain("هيشتغل: من 10 م لـ 2 ص");
  });

  it("refuses a date that is over, an end before the start, and days or hours that never come", async () => {
    for (const wrong of ["لحد 1/12/2026", "من 10/1 لـ 5/1", "من 10/1/2027 لـ 5/1/2027", "لحد 31/2"]) {
      await say(`${ORDER} ${wrong}`);
      expect(last(), wrong).toBe(offerText.badDates);
    }
    await say(`${ORDER} كل جمعة لحد الخميس`);
    expect(last()).toBe(offerText.neverRuns("كل جمعة، لحد 31/12"));
    await say(`${ORDER} النهارده من 10 الصبح لـ 2 الضهر`);
    expect(last()).toBe(offerText.neverRuns("من 10 ص لـ 2 م، النهارده بس (30/12)"));
    expect(await stored()).toEqual([]);
  });

  it("leaves to the app what it cannot keep, and an item whose name has a day", async () => {
    for (const message of [`${ORDER} دليفري كل جمعة`, `${ORDER} لحد الساعة 7`, `${ORDER} كل يوم ما عدا الجمعة`, `${ORDER} مش يوم الجمعة`, "buy 1 friday latte get 1 croissant free", "اشتري 2 لاتيه وخد 1 كرواسون لأول 50 عميل النهارده هدية"]) {
      cafe.state.script = ({ questions }) => questions[0]!.id === "offer" ? [{ questionId: "offer", ranked: [{ optionId: "order_off", confidence: 0.95 }] }]
        : [{ questionId: "guard", ranked: [{ optionId: "normal", confidence: 0.97 }] }, { questionId: "intent", ranked: [{ optionId: "new_offer", confidence: 0.95 }] }];
      await say(message);
      expect(last(), message).toBe(offerText.inApp.conditions);
      cafe.decisionCalls.length = 0;
    }
    expect(await stored()).toEqual([]);
  });

  it("ends the offer it names by its days", async () => {
    await say(`${ORDER} كل جمعة`); await press(yes);
    await say(`${ORDER} كل سبت`); await press(yes);
    await say("وقف العرض");
    expect(buttons()).toEqual([`${LINE} (كل جمعة)`, `${LINE} (كل سبت)`]);
  });
});
