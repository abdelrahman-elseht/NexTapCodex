import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClosedAnswer } from "../../workers/phase1-foundation/src/bot/models";
import { offerChatText } from "../../workers/phase1-foundation/src/bot/offer-chat-texts";
import { queuePublisher } from "../../workers/phase1-foundation/src/bot/publish-queue";
import { botText, offerText, reportText } from "../../workers/phase1-foundation/src/bot/texts";
import { timedAskText as ask } from "../../workers/phase1-foundation/src/bot/timed-offer-texts";
import type { OrderDeal } from "../../workers/phase1-foundation/src/domain/order-deals";
import app from "../../workers/phase1-foundation/src/index";
import { at } from "../fixtures/order-sales-cafe";
import { questionsCafe, staff, type QuestionsCafe } from "../fixtures/telegram-questions-cafe";
// Covers what owners' first tries of the offers chat showed: one week day is a date or asked, hours and ends in full words, leftover time words,
// a question about the offers, a button of a conversation that is over, which order offers are warned of, the offer a name and its days pick, and
// who may start one. 30 December 2026 is a Wednesday. Latte is 75 and has a dearer size, Iced mocha 80, Croissant 40.

const { yes, no, undo } = botText.buttons;
const answer = (questionId: string, ...ranked: Array<[string, number]>): ClosedAnswer => ({ questionId, ranked: ranked.map(([optionId, confidence]) => ({ optionId, confidence })) });
const ORDER = "خصم 10% على الاوردر", CRO = "خصم 20% على الكرواسون";

describe("Telegram bot, the offers chat as owners talk", () => {
  let cafe: QuestionsCafe, env: QuestionsCafe["env"], say: QuestionsCafe["say"], press: QuestionsCafe["press"], last: QuestionsCafe["last"];
  const buttons = () => cafe.sent.at(-1)?.buttons?.flat().map((button) => button.text) ?? [];
  const schedules = async () => (await env.DB.prepare("SELECT state, starts_at_utc AS starts, ends_at_utc AS ends FROM page_schedules ORDER BY rowid").all()).results;
  const deals = async () => JSON.parse((await env.DB.prepare("SELECT json_extract(published_content_json,'$.orderDeals') AS live FROM page_sections WHERE page_id='np' AND section_kind='profile-view'").first<{ live: string }>())!.live) as OrderDeal[];
  const setDeals = async (list: unknown[]) => {
    await env.DB.prepare("UPDATE page_sections SET content_json=json_set(content_json,'$.orderDeals',json(?1)),published_content_json=json_set(published_content_json,'$.orderDeals',json(?1)) WHERE page_id='np' AND section_kind='profile-view'").bind(JSON.stringify(list)).run();
    await cafe.setPublished("$.profile.orderDeals", list);
  };
  const nothing = async () => expect([await schedules(), await deals()]).toEqual([[], []]);

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: at(30, 12) });
    cafe = await questionsCafe();
    ({ env, say, press, last } = cafe);
    cafe.state.publisher = queuePublisher(env, () => new Date());
    const send = (path: string, method: string, body: unknown) => app.request(`/admin/businesses/nb/pages/np/${path}`, { method, headers: staff, body: JSON.stringify(body) }, env);
    const item = (id: string, ar: string, en: string, priceMinor: number, options: unknown[] = []) => ({ id, productCode: id, title: { ar, en }, options, priceMinor, visible: true, priceVisible: true, categoryIds: ["menu"] });
    expect((await send("catalog", "PUT", { expectedRevision: 2, categories: [{ id: "menu", title: { ar: "المنيو" } }], products: [item("latte", "لاتيه", "Latte", 7500), item("mocha", "موكا مثلجة", "Iced mocha", 8000), item("croissant", "كرواسون", "Croissant", 4000)] })).status).toBe(200);
    expect((await send("catalog/publish", "POST", { expectedRevision: 3 })).status).toBe(200);
    expect((await send("publish", "POST", { expectedDraftRevision: 1, operationId: "menu", idempotencyKey: "menu" })).status).toBeLessThan(300);
  });
  beforeEach(async () => {
    vi.setSystemTime(at(30, 12));
    await env.DB.batch(["page_schedule_work", "page_schedules", "audit_events", "operation_receipts", "telegram_bot_sessions", "owner_page_grants"].map((table) => env.DB.prepare(`DELETE FROM ${table}`)));
    await env.DB.prepare("UPDATE owner_memberships SET membership_kind='owner' WHERE id='om'").run();
    await setDeals([]);
    cafe.sent.length = 0; cafe.decisionCalls.length = 0;
    cafe.state.script = () => { throw new Error("the model should not be asked"); };
  });
  afterAll(async () => { vi.useRealTimers(); expect(cafe?.state.textCalls).toBe(0); await cafe?.miniflare.dispose(); });

  it("makes one week day with 'only' that one date, and asks when it may be every week", async () => {
    const dated = `عرض جديد:\nكرواسون بـ 32 جنيه بدل 40 (خصم 20%) من الخميس 31/12 الساعة 12 ص لحد الخميس 31/12 الساعة 11:59 م\nأشغّله؟`;
    await say(`${CRO} يوم الخميس بس`);
    expect(last()).toBe(dated);
    await press(yes);
    expect(await schedules()).toEqual([{ state: "scheduled", starts: new Date(at(31, 0)).toISOString(), ends: new Date(at(31, 23, 59)).toISOString() }]);
    await press(undo);

    await say(`${CRO} يوم الخميس`);
    expect([last(), buttons()]).toEqual(["العرض يوم الخميس مرة واحدة بس، ولا كل أسبوع؟", ["الخميس 31/12 بس", "كل خميس"]]);
    await press("الخميس 31/12 بس");
    expect(last()).toBe(dated);
    await say(`${CRO} يوم الخميس`);
    await press("كل خميس");
    expect(last()).toContain("\nهيشتغل: كل خميس، لحد ما توقفه.\n");
    await say("20% off croissant on Friday from 4 to 7");
    await say("الجمعة دي");
    expect([last(), buttons()]).toEqual([offerText.whichHours, ["من 4 ص لـ 7 ص", "من 4 م لـ 7 م"]]);
    await press("من 4 م لـ 7 م");
    expect(last()).toContain("من الجمعة 1/1 الساعة 4 م لحد الجمعة 1/1 الساعة 7 م");

    await say(`${ORDER} يوم الخميس بس`);
    expect(last()).toContain("\nهيشتغل: يوم 31/12 بس.\n");
    await say(`${ORDER} يوم الخميس`);
    expect(buttons()).toEqual(["الخميس 31/12 بس", "كل خميس"]);
    await say("كل أسبوع");
    expect(last()).toContain("\nهيشتغل: كل خميس، لحد ما توقفه.\n");
    await say(`${ORDER} يوم الخميس`);
    await press("الخميس 31/12 بس");
    await press(yes);
    expect(await deals()).toMatchObject([{ kind: "order_off", pct: 10, from: "2026-12-31", to: "2026-12-31" }]);
    expect((await deals())[0]).not.toHaveProperty("days");
  });

  it("asks the day of a new price before saying that a price cannot come again", async () => {
    await say("الكرواسون بـ 30 بدل 40 يوم الخميس");
    expect(buttons()).toEqual(["الخميس 31/12 بس", "كل خميس"]);
    await press("الخميس 31/12 بس");
    expect(last()).toContain("كرواسون بـ 30 جنيه بدل 40 من الخميس 31/12");
    await say("لاتيه وكرواسون بـ 90 يوم الخميس");
    await press("كل خميس");
    expect(last()).toBe(ask.mealRepeats);
    await nothing();
  });

  it("reads hours and ends in full words, and says that an offer has no end at an hour", async () => {
    for (const [message, runs] of [[`${CRO} من ٤ عصراً لـ ٧ مساءً`, "من 4 م لـ 7 م، لحد ما توقفه"], [`${CRO} من 4 عصرا لـ 7 مساء`, "من 4 م لـ 7 م، لحد ما توقفه"], ["croissant 20% off from 3 to 6 pm every day", "من 3 م لـ 6 م، لحد ما توقفه"],
      [`${CRO} كل خميس لحد نهاية يناير`, "كل خميس، لحد 31/1"], [`${ORDER} لحد نهاية يناير`, "لحد 31/1"]] as const) { await say(message); expect(last(), message).toContain(`\nهيشتغل: ${runs}.\n`); }
    await say(`${CRO} لحد نهاية يناير`);
    expect(last()).toContain("لحد الأحد 31/1 الساعة 11:59 م");
    for (const message of [`${CRO} لحد 30 يناير الساعة 10 الصبح`, `${ORDER} لحد 30 يناير الساعة 10 الصبح`]) { await say(message); expect(last(), message).toBe(offerChatText.endHour); }
    await nothing();
  });

  it("never takes a leftover time word for an item or a count", async () => {
    for (const message of [`${CRO} من 4 كده لـ 7 مساء`, `${CRO} من 4 كده لـ 7`, `${CRO} عند العصر`, "croissant 20% off around 4 pm"]) { await say(message); expect(last(), message).toBe(offerText.inApp.conditions); }
    expect(cafe.decisionCalls).toHaveLength(0);
  });

  it("answers a question about the offers with the running ones, beside an open request too", async () => {
    await say(`${CRO} لحد الجمعة`);
    for (const message of ["هل فيه عرض على الموكا؟", "ليه الكرواسون مش عليه عرض؟"]) { await say(message); expect(last(), message).toBe(reportText.noOffersNow); }
    await say("تمام");
    expect(last()).toContain("تمام، عملت العرض: كرواسون بـ 32 جنيه");
    await say("هل فيه عرض على الموكا؟");
    expect(last()).toBe(`${reportText.offersNow}\n${reportText.onItems}\n• كرواسون: 32 جنيه بدل 40 جنيه (لحد 1/1)`);
    expect([(await schedules()).length, cafe.decisionCalls.length]).toEqual([1, 0]);
  });

  it("says once that a button's conversation is over, and stays silent for a second yes", async () => {
    await say(`${ORDER} كل جمعة`);
    const card = cafe.sent.at(-1)!, again = async () => { cafe.sent.push(card); const count = cafe.sent.length; await press(yes); return cafe.sent.slice(count).map(({ text }) => text); };
    vi.setSystemTime(at(30, 13, 1));
    expect(await again()).toEqual([offerChatText.oldMessage]);
    expect(await again()).toEqual([]);
    await nothing();
    await say(`${ORDER} كل جمعة`);
    const made = cafe.sent.at(-1)!;
    await press(yes);
    cafe.sent.push(made);
    const count = cafe.sent.length;
    await press(yes);
    expect([cafe.sent.length, (await deals()).length]).toEqual([count, 1]);
    // the housekeeping deletes idle conversations
    await env.DB.prepare("DELETE FROM telegram_bot_sessions").run();
    expect(await again()).toEqual([offerChatText.oldMessage]);
  });

  it("warns only of an order offer that can be on at the same time", async () => {
    const off = (more: object) => ({ id: "x", kind: "order_off", on: true, pct: 15, ...more }), SUNDAY = { days: [0] };
    for (const [deal, message, warned] of [
      [SUNDAY, `${CRO} لحد الجمعة`, false], [SUNDAY, `${CRO} لحد الأحد`, true], [SUNDAY, `${CRO} كل خميس`, false], [SUNDAY, `${CRO} كل أحد`, true], [{}, `${CRO} كل خميس`, true],
      // Saturday night goes on into Sunday morning
      [{ days: [6], hours: [1320, 120] }, `${CRO} كل أحد`, true], [{ days: [6], hours: [600, 660] }, `${CRO} كل أحد`, false],
      [{ hours: [600, 660] }, `${CRO} كل يوم من 4 م لـ 7 م`, false], [{ hours: [600, 1000] }, `${CRO} كل يوم من 4 م لـ 7 م`, true],
      [{ to: "2026-12-31" }, `${CRO} كل جمعة`, false], [{ from: "2027-02-01" }, `${CRO} كل جمعة`, true], [{ from: "2027-02-01" }, `${CRO} كل جمعة لحد 30/1`, false],
    ] as const) { await setDeals([off(deal)]); await say(message); expect(last(), message).toContain(offerText.startIt); expect(last().includes("خد بالك"), `${JSON.stringify(deal)} ${message}`).toBe(warned); }
  });

  it("ends the offer that a name and its days pick", async () => {
    for (const message of ["لاتيه وكرواسون بـ 90 لمدة أسبوع", "خصم 10% على اللاتيه كل سبت", "خصم 10% على الموكا المثلجة كل سبت"]) { await say(message); await press(yes); }
    await say("وقف عرض اللاتيه");
    expect(buttons()).toHaveLength(2);
    await say("وقف عرض اللاتيه كل سبت");
    expect(last()).toBe(offerText.confirmEnd("خصم 10% على لاتيه (كل سبت)"));
    await say("وقف عرض الكرواسون كل سبت");
    expect(last()).toContain("أوقف العرض ده؟\nلاتيه + كرواسون بـ 90 جنيه");
    await say("وقف عرض السبت");
    expect(buttons()).toEqual(["خصم 10% على لاتيه (كل سبت)", "خصم 10% على موكا مثلجة (كل سبت)"]);
  });

  it("refuses at the start someone who may edit and not publish, and by kind someone who may not make that one", async () => {
    await setDeals([{ id: "x", kind: "order_off", on: true, pct: 15 }]);
    const grant = (capability: string) => env.DB.prepare("INSERT INTO owner_page_grants (membership_id,business_id,page_id,capability,active,revision,updated_at) VALUES ('om','nb','np',?,1,1,'now')").bind(capability).run();
    await env.DB.prepare("UPDATE owner_memberships SET membership_kind='staff' WHERE id='om'").run();
    for (const each of ["page:read", "page:edit", "catalog:offers_edit"]) await grant(each);
    for (const message of [`${CRO} لحد الجمعة`, CRO, `${CRO} كل جمعة`, ORDER, "خصم 15%", "اشتري 2 لاتيه وخد 1 كرواسون هدية", "وقف العرض"]) { await say(message); expect([last(), buttons()], message).toEqual([botText.notAllowed, []]); }
    cafe.state.script = () => [answer("guard", ["normal", 0.97]), answer("intent", ["new_offer", 0.95])];
    await say("عايز اعمل عرض على اللاتيه");
    expect(last()).toBe(botText.notAllowed);
    await grant("page:publish");
    await env.DB.prepare("DELETE FROM owner_page_grants WHERE capability='catalog:offers_edit'").run();
    await say(`${CRO} لحد الجمعة`);
    expect([last(), buttons()]).toEqual([botText.notAllowed, []]);
    await say(`${CRO} كل جمعة`);
    expect(buttons()).toEqual([yes, no]);
  });
});
