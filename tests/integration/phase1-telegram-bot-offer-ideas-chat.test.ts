import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../../workers/phase1-foundation/src/index";
import { ModelUnavailableError, type ClosedAnswer } from "../../workers/phase1-foundation/src/bot/models";
import { offerIdeasText as words } from "../../workers/phase1-foundation/src/bot/offer-ideas-texts";
import type { SessionState } from "../../workers/phase1-foundation/src/bot/session";
import { botText, offerText, reportText } from "../../workers/phase1-foundation/src/bot/texts";
import { timedAskText, timedOfferText } from "../../workers/phase1-foundation/src/bot/timed-offer-texts";
import { MAX_ORDER_OFF_PCT, type OrderDeal } from "../../workers/phase1-foundation/src/domain/order-deals";
import { at } from "../fixtures/order-sales-cafe";
import { latte, line, questionsCafe, staff, type QuestionsCafe } from "../fixtures/telegram-questions-cafe";
// Covers the Telegram conversation that suggests offers (bot/offer-ideas-chat.ts) by message and button: the whole answer, the
// offer each button starts, the quiet hours' offer made and undone, another percent or price, a message that says its own
// offer, no sales, nothing to suggest, permission, plan, a page that takes no orders, and that plain messages need no model.

/** Thursday 31 December 2026 in Cairo. */
const NOW = at(31, 12), DAY = 86_400_000;
const { yes, no, undo } = botText.buttons;
const ASK = "عندك اقتراح لأوفرات ممكن نعملها";
const QUIET = "اعمل رقم 1: خصم يوم التلات من 2 م لـ 4 م", MEAL = "اعمل رقم 2: وجبة «لاتيه» مع «موكا مثلجة»", UNSOLD = "اعمل رقم 3: خصم على «كرواسون»";
const answer = (questionId: string, optionId: string): ClosedAnswer => ({ questionId, ranked: [{ optionId, confidence: 0.97 }] });

describe("Telegram bot offer suggestions", () => {
  let cafe: QuestionsCafe;
  let say: QuestionsCafe["say"], press: QuestionsCafe["press"], last: QuestionsCafe["last"];
  const buttons = () => cafe.sent.at(-1)?.buttons?.flat().map((button) => button.text) ?? [];
  const session = async () => JSON.parse((await cafe.env.DB.prepare("SELECT state_json AS state FROM telegram_bot_sessions WHERE business_id='nb'").first<{ state: string }>())!.state) as SessionState;
  const stored = async () => {
    const row = await cafe.env.DB.prepare("SELECT json_extract(content_json,'$.orderDeals') AS draft, json_extract(published_content_json,'$.orderDeals') AS live FROM page_sections WHERE page_id='np' AND section_kind='profile-view'").first<{ draft: string; live: string }>();
    return { draft: JSON.parse(row!.draft) as OrderDeal[], live: JSON.parse(row!.live) as OrderDeal[] };
  };
  const clearDeals = () => cafe.env.DB.prepare("UPDATE page_sections SET content_json=json_set(content_json,'$.orderDeals',json('[]')), published_content_json=json_set(published_content_json,'$.orderDeals',json('[]')) WHERE page_id='np' AND section_kind='profile-view'").run();

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    cafe = await questionsCafe();
    ({ say, press, last } = cafe);
    // the fixture's menu in a section, so guests see its items
    const admin = async (path: string, method: string, body: unknown) => expect((await app.request(`/admin/businesses/nb/pages/np/${path}`, { method, headers: staff, body: JSON.stringify(body) }, cafe.env)).status).toBeLessThan(300);
    const item = (id: string, en: string, ar: string, priceMinor: number) => ({ id, productCode: id, title: { en, ar }, options: [], priceMinor, visible: true, priceVisible: true, categoryIds: ["menu"] });
    await admin("catalog", "PUT", { expectedRevision: 2, categories: [{ id: "menu", title: { ar: "المنيو" } }], products: [item("latte", "Latte", "لاتيه", 7_500), item("mocha", "Iced mocha", "موكا مثلجة", 8_000), item("croissant", "Croissant", "كرواسون", 4_000)] });
    await admin("catalog/publish", "POST", { expectedRevision: 3 });
    await clearDeals();
    await admin("publish", "POST", { expectedDraftRevision: 1, operationId: "menu-publish", idempotencyKey: "menu-publish" });
    await cafe.setPublished("$.profile.openingWeek", { timezone: "Africa/Cairo", intervals: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: 480, endMinute: 1_320, allDay: false })) });
  }, 120_000);
  beforeEach(async () => {
    vi.setSystemTime(NOW);
    cafe.decisionCalls.length = 0;
    cafe.state.script = () => { throw new Error("the model should not be asked"); };
    await cafe.env.DB.prepare("DELETE FROM telegram_bot_sessions").run();
    await clearDeals();
  });
  afterAll(async () => { vi.useRealTimers(); await cafe?.miniflare.dispose(); expect(cafe.state.textCalls).toBe(0); });

  it("says what still needs sales when there is none yet, with no button", async () => {
    await say(ASK);
    expect(last()).toBe([words.nothing, "", words.laterTitle, "• عرض على الساعات الهادية: لسه محتاج مبيعات 4 أسابيع كمان", "• وجبة من صنفين: لسه محتاج 100 طلب متأكد كمان",
      "• خصم على صنف بيعه قل: لسه محتاج مبيعات 8 أسابيع كمان", "• خصم على صنف ما اتباعش: لسه محتاج مبيعات 5 أسابيع كمان"].join("\n"));
    expect(buttons()).toEqual([]);
    expect((await session()).draft).toBeUndefined();
  });

  describe("with a month of sales", () => {
    beforeAll(async () => {
      // as phase1-telegram-bot-offer-ideas.test.ts: almost nothing on Tuesday afternoons, no croissant
      for (let ago = 32; ago >= 1; ago -= 1) {
        const noon = NOW - ago * DAY, tuesday = new Date(noon).getUTCDay() === 2;
        await cafe.sell(noon - 3 * 3_600_000, [latte()]);
        await cafe.sell(noon + 2 * 3_600_000, [tuesday ? latte() : latte(4)]);
        await cafe.sell(noon + 7 * 3_600_000, [latte(), line("Iced mocha", "mocha", 8_000)]);
        if (ago % 4 === 0) await cafe.sell(noon + 8 * 3_600_000, [latte()]);
      }
    }, 120_000);

    it("answers each way of asking with the same ideas, their reasons and a button for each, and no model", async () => {
      for (const message of [ASK, "اقترح عليا عرض", "suggest an offer"]) {
        await say(message);
        expect(last(), message).toBe([words.intro,
          "1. يوم التلات من 2 م لـ 4 م بيبيع أقل من باقي الأيام في نفس الساعات بحوالي 964 جنيه في الشهر. خصم 15% على الطلب في الوقت ده؟",
          "2. «لاتيه» اتطلب لوحده في 67 طلب آخر 30 يوم، وأكتر حاجة بتتطلب معاه «موكا مثلجة». وجبة من الاتنين بـ 135 جنيه بدل 155 جنيه؟",
          "3. «كرواسون» مش متسجل له بيع في آخر 30 يوم (لو لسه نازل المنيو جديد ده طبيعي). خصم 15% عليه لمدة أسبوع؟",
          "", words.laterTitle, "• خصم على صنف بيعه قل: لسه محتاج مبيعات 4 أسابيع كمان"].join("\n"));
        expect(buttons(), message).toEqual([QUIET, MEAL, UNSOLD, words.notNow]);
      }
      await press(words.notNow);
      expect(last()).toBe(botText.cancelled);
      expect((await session()).draft).toBeUndefined();
      expect(cafe.decisionCalls).toHaveLength(0);
    });

    it("makes the quiet hours' offer only after its full confirmation, and undoes it", async () => {
      await say(ASK);
      const old = cafe.sent.at(-1)!.buttons!.flat()[0]!.callbackData;
      await press(QUIET);
      expect(last()).toBe([offerText.confirmNew("خصم 15% على الطلب"), offerText.anyOrder, offerText.runs(`كل ثلاثاء، ${reportText.hoursOf(840, 960)}، ${offerText.untilStopped}`), offerText.startIt].join("\n"));
      expect(buttons()).toEqual([yes, no, words.otherPercent]);
      expect(await stored()).toEqual({ draft: [], live: [] });
      const count = cafe.sent.length;
      cafe.sent.push({ text: "old", buttons: [[{ text: "old", callbackData: old }]] });
      await press("old");
      expect(cafe.sent.length).toBe(count + 1);
      cafe.sent.pop();
      await press(yes);
      const { draft, live } = await stored();
      expect(live).toEqual([{ id: expect.any(String) as string, kind: "order_off", on: true, pct: 15, days: [2], hours: [840, 960] }]);
      expect(draft).toEqual(live);
      await press(undo);
      expect(last()).toBe(offerText.undoneNew("خصم 15% على الطلب (كل ثلاثاء، من 2 م لـ 4 م)"));
      expect((await stored()).live[0]).toMatchObject({ on: false });
      expect(cafe.decisionCalls).toHaveLength(0);
    });

    it("asks only for another percent and keeps the day and the hours", async () => {
      for (const give of [() => press("20%"), () => say("20")]) {
        await clearDeals();
        await say(ASK);
        await press(QUIET);
        await press(words.otherPercent);
        expect(last()).toBe(offerText.whichPercent(MAX_ORDER_OFF_PCT));
        await give();
        expect(last()).toContain("خصم 20% على الطلب");
        await press(yes);
        expect((await stored()).live).toEqual([{ id: expect.any(String) as string, kind: "order_off", on: true, pct: 20, days: [2], hours: [840, 960] }]);
      }
    });

    it("hands an offer on an item or a meal to its own conversation, today as the first day of the week", async () => {
      await say(ASK);
      await press(MEAL);
      expect((await session()).draft).toEqual({ intent: "new_offer", offer: { suggested: true, timed: { itemIds: ["latte", "mocha"], meal: true, priceMinor: 13_500, shown: expect.any(String) as string }, when: { to: "2027-01-06" } } });
      // listed before midnight, pressed after it
      vi.setSystemTime(NOW + 11.8 * 3_600_000);
      await say(ASK);
      vi.setSystemTime(NOW + 12.2 * 3_600_000);
      await press(buttons().find((label) => label.includes("كرواسون"))!);
      expect((await session()).draft?.offer).toEqual({ suggested: true, timed: { itemIds: ["croissant"], pct: 15, shown: expect.any(String) as string }, when: { to: "2027-01-07" } });
    });

    it("shows an item's and a meal's offer in full with three buttons, again with another value, makes it on yes and undoes it", async () => {
      const made = async () => (await cafe.env.DB.prepare("SELECT state, json_extract(draft_json,'$.discount') AS discount FROM page_schedules WHERE schedule_kind='offer' ORDER BY created_at DESC, rowid DESC").all<{ state: string; discount: string }>()).results;
      for (const [idea, other, question, value, first, second, discount] of [
        [UNSOLD, words.otherPercent, timedAskText.value, "20%", "كرواسون بـ 34 جنيه بدل 40", "كرواسون بـ 32 جنيه بدل 40", { type: "percent", value: 20 }],
        [MEAL, words.otherPrice, timedAskText.mealPrice, "120", "لاتيه + موكا مثلجة بـ 135 جنيه بدل 155", "لاتيه + موكا مثلجة بـ 120 جنيه بدل 155", { type: "price", value: 12_000 }],
      ] as const) {
        const count = (await made()).length;
        const confirms = (offer: string) => {
          expect(last(), idea).toMatch(/^عرض جديد:\n/);
          expect(last(), idea).toContain(offer);
          expect(last(), idea).toContain("لحد الأربعاء 6/1");
          expect(last().endsWith(offerText.startIt), idea).toBe(true);
          expect(buttons(), idea).toEqual([yes, no, other]);
        };
        await say(ASK);
        await press(idea);
        confirms(first);
        await press(other);
        expect(last(), idea).toBe(question);
        await say(value);
        confirms(second);
        expect(await made(), idea).toHaveLength(count);
        await press(yes);
        const line = last().split(": ").slice(1).join(": ").replace(/\.$/, ""), [offer, ...rest] = await made();
        expect(rest, idea).toHaveLength(count);
        expect(offer!.state, idea).toBe("active");
        expect(JSON.parse(offer!.discount), idea).toEqual(discount);
        await press(undo);
        expect(last(), idea).toBe(timedOfferText.undoneMake(line));
        expect((await made()).filter(({ state }) => state === "active"), idea).toEqual([]);
      }
      expect(cafe.decisionCalls).toHaveLength(0);
    });

    it("takes the suggestion the decision model read as a question or a new offer, and with no model at all", async () => {
      for (const intent of ["analytics", "new_offer"]) {
        cafe.state.script = () => [answer("guard", "normal"), answer("intent", intent)];
        await say("اقترحلي حاجة حلوة أعملها عروض للناس");
        expect(buttons(), intent).toContain(QUIET);
      }
      cafe.state.script = () => { throw new ModelUnavailableError("decision"); };
      await say("اقترحلي حاجة حلوة أعملها عروض للناس");
      expect(buttons()).toContain(QUIET);
    });

    it("still makes the offer a message says", async () => {
      await say("نعمل عرض خصم 10% على الأوردر");
      expect(last()).toContain(offerText.confirmNew("خصم 10% على الطلب"));
      expect(buttons()).toEqual([yes, no]);
      expect(cafe.decisionCalls).toHaveLength(0);
      cafe.state.script = ({ questions }) => questions.map(({ id }) => answer(id, id === "guard" ? "normal" : id === "intent" ? "analytics" : "item"));
      await say("نعمل عرض على اللاتيه");
      expect(last()).not.toContain(words.intro);
      expect(last()).not.toBe(reportText.whichReport);
    });

    it("starts fresh over an open question, whose typed answer it is not", async () => {
      cafe.state.script = ({ questions }) => questions.map(({ id }) => answer(id, id === "guard" ? "normal" : id === "intent" ? "new_offer" : "buy_get"));
      await say("ابدأ حاجة للزباين");
      expect(last()).toBe(offerText.whichBought);
      await say(ASK);
      expect(buttons()).toContain(QUIET);
    });

    it("says there is nothing to suggest when offers already cover it", async () => {
      await cafe.env.DB.prepare(`INSERT INTO page_schedules(id,page_id,schedule_kind,state,timezone,ends_at_utc,draft_json,created_at,updated_at) VALUES ('offer-1','np','offer','active','Africa/Cairo','2027-01-10T00:00:00.000Z',?,'now','now')`)
        .bind(JSON.stringify({ productIds: ["mocha", "croissant"], discount: { type: "percent", value: 10 } })).run();
      await cafe.setPublished("$.profile.orderDeals", [{ id: "d1", kind: "order_off", on: true, pct: 10 }]);
      await say(ASK);
      expect(last().split("\n")[0]).toBe(words.nothing);
      expect(buttons()).toEqual([]);
      await cafe.setPublished("$.profile.orderDeals", []);
      await cafe.env.DB.prepare("DELETE FROM page_schedules WHERE id='offer-1'").run();
    });

    it("gives the ideas without buttons to someone who may not publish, and nothing without the Sales page's permission or a plan with offers", async () => {
      const DB = cafe.env.DB;
      const grant = (...capabilities: string[]) => DB.batch(capabilities.map((each) => DB.prepare("INSERT INTO owner_page_grants (membership_id,business_id,page_id,capability,active,revision,updated_at) VALUES ('om','nb','np',?,1,1,'now')").bind(each)));
      await DB.prepare("UPDATE owner_memberships SET membership_kind='staff' WHERE id='om'").run();
      await say(ASK);
      expect(last()).toBe(botText.notAllowed);
      await grant("page:read", "page:edit");
      await say(ASK);
      expect(last().split("\n")[0]).toBe(words.intro);
      expect(buttons()).toEqual([]);
      await grant("page:publish");
      await say(ASK);
      expect(buttons()).toEqual([QUIET, words.notNow]);
      await grant("catalog:offers_edit");
      await say(ASK);
      expect(buttons()).toEqual([QUIET, MEAL, UNSOLD, words.notNow]);
      await DB.prepare("UPDATE owner_memberships SET membership_kind='owner' WHERE id='om'").run();
      cafe.env.DB = { prepare: (sql: string) => DB.prepare(sql.replace("SELECT plan_tier FROM businesses", "SELECT 'T1' AS plan_tier FROM businesses")), batch: (each: Parameters<typeof DB.batch>[0]) => DB.batch(each) } as unknown as typeof DB;
      await say(ASK);
      cafe.env.DB = DB;
      expect(last()).toBe(offerText.notInPlan);
    });

    it("says why the main page of a business with branches has none", async () => {
      await cafe.env.DB.prepare(`INSERT INTO business_pages(id,business_id,page_kind,parent_page_id,title,slug,language,template_id,created_at,updated_at)
        SELECT 'branch',business_id,'branch','np','Branch','branch',language,template_id,created_at,updated_at FROM business_pages WHERE id='np'`).run();
      await say(ASK);
      expect(last()).toBe(reportText.notOperating);
      expect(buttons()).toEqual([]);
    });
  });
});
