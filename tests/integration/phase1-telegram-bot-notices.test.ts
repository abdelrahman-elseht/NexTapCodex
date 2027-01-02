import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { coveredDay } from "../../workers/phase1-foundation/src/bot/daily-report";
import type { ClosedAnswer } from "../../workers/phase1-foundation/src/bot/models";
import { noticeText } from "../../workers/phase1-foundation/src/bot/notice-texts";
import { readNotice, saveNotice, type NoticeKind } from "../../workers/phase1-foundation/src/bot/notices";
import { botText } from "../../workers/phase1-foundation/src/bot/texts";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { at, CAIRO } from "../fixtures/order-sales-cafe";
import { questionsCafe, type QuestionsCafe } from "../fixtures/telegram-questions-cafe";
// Covers seeing and changing by message what the bot sends without being asked: each way of saying it and the exact confirmation, the hour asked
// when it could be morning or evening, the saved next due time, yes, no, Undo and its refusal, buttons pressed one after another, permission, and
// that questions about the figures and messages on orders, offers, announcements and hours never become such a change. Sending is the report's test.

const { yes, no, undo } = botText.buttons;
const iso = (when: number) => new Date(when).toISOString();
const MIDNIGHT = "كل يوم الساعة 12 نص الليل";

describe("Telegram bot report and alert settings", () => {
  let cafe: QuestionsCafe, env: Env, say: QuestionsCafe["say"], press: QuestionsCafe["press"], last: QuestionsCafe["last"];

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at(30, 17));
    cafe = await questionsCafe();
    ({ env, say, press, last } = cafe);
  });
  beforeEach(async () => {
    // Wednesday 30 December 2026, 5 in the afternoon in Cairo
    vi.setSystemTime(at(30, 17));
    await env.DB.batch(["telegram_notices", "page_order_stops", "audit_events", "telegram_bot_sessions"].map((table) => env.DB.prepare(`DELETE FROM ${table}`)));
    await saveNotice(env.DB, { businessId: "nb", kind: "daily_report", settings: { enabled: true, minute: 0, weekdays: 127 }, timeZone: CAIRO, now: new Date() });
    cafe.sent.length = cafe.decisionCalls.length = 0;
    cafe.state.script = () => { throw new Error("the model should not be asked"); };
  });
  afterEach(() => { expect([cafe.state.textCalls, cafe.state.liveRepublishes, cafe.state.catalogPublishes, cafe.state.stopSyncs]).toEqual([0, 0, 0, 0]); });
  afterAll(async () => { vi.useRealTimers(); await cafe?.miniflare.dispose(); });

  const saved = (kind: NoticeKind = "daily_report") => readNotice(env.DB, "nb", kind);
  const all = async () => (await env.DB.prepare("SELECT kind,enabled,at_minute,weekdays,due_at FROM telegram_notices ORDER BY kind").all()).results;
  const audits = async () => (await env.DB.prepare("SELECT operation FROM audit_events ORDER BY rowid").all<{ operation: string }>()).results.map((row) => row.operation);
  const labels = () => cafe.sent.at(-1)?.buttons?.flat().map((button) => button.text);
  const answer = (questionId: string, optionId: string): ClosedAnswer => ({ questionId, ranked: [{ optionId, confidence: 0.95 }] });
  const reportChange = (after: string, before = MIDNIGHT) => `تعديل اللي ببعتهولك:\n• التقرير اليومي: ${before} ← ${after}\nأعدّل؟`;

  it("moves the report's hour after old and new and a yes, says when the next one comes, and puts it back", async () => {
    const before = await all();
    await say("عايزك كل يوم الساعة 9 بالليل تجيب لي تقرير باللي حصل النهاردة");
    expect(last()).toBe(reportChange("كل يوم الساعة 9 م"));
    expect(labels()).toEqual([yes, no]);
    expect(await all()).toEqual(before);
    await press(yes);
    expect(last()).toMatchInlineSnapshot(`
      "تمام، عدّلت:
      • التقرير اليومي: كل يوم الساعة 9 م
      التقرير الجاي الساعة 9 م يوم الأربعاء 30/12، وهيبقى عن نفس اليوم لحد وقتها."
    `);
    expect(await saved()).toEqual({ enabled: true, minute: 1260, weekdays: 127, dueAt: iso(at(30, 21)) });
    expect(await audits()).toEqual(["telegram.notices.change"]);
    await press(undo);
    expect(last()).toMatchInlineSnapshot(`
      "تمام، رجّعت الإعدادات زي ما كانت:
      • التقرير اليومي: كل يوم الساعة 12 نص الليل
      التقرير الجاي الساعة 12 نص الليل بعد ما يوم الأربعاء 30/12 يخلص، وهيبقى عن يوم الأربعاء 30/12."
    `);
    expect(await all()).toEqual(before);
    await say("تراجع");
    expect(last()).toBe(botText.undoNothing);
  });

  it.each([
    ["ابعتلي التقرير الساعة 1 بعد نص الليل", "كل يوم الساعة 1 ص", at(31, 1)],
    ["إبعتلي التقرير الساعة ١ بعد نص الليل", "كل يوم الساعة 1 ص", at(31, 1)],
    ["send me the report at 11 pm", "كل يوم الساعة 11 م", at(30, 23)],
    ["send me the report every day at 9:30 am", "كل يوم الساعة 9:30 ص", at(31, 9) + 30 * 60_000],
    ["التقرير الخميس والجمعة بس", "الخميس والجمعة بس الساعة 12 نص الليل (بعد ما اليوم يخلص)", at(32, 0)],
    ["التقرير كل يوم ما عدا الجمعة", "كل يوم ما عدا الجمعة الساعة 12 نص الليل (بعد ما اليوم يخلص)", at(31, 0)],
    ["the report every day except friday", "كل يوم ما عدا الجمعة الساعة 12 نص الليل (بعد ما اليوم يخلص)", at(31, 0)],
    ["متبعتليش التقرير يوم الأربع", "كل يوم ما عدا الأربعاء الساعة 12 نص الليل (بعد ما اليوم يخلص)", at(32, 0)],
  ])("%s", async (text, after, due) => {
    await say(text);
    expect(last()).toBe(reportChange(after));
    await press(yes);
    const now = await saved();
    expect(now!.dueAt).toBe(iso(due));
    // what the bot says it covers is what the report will cover
    const day = coveredDay({ dueAt: now!.dueAt!, timeZone: CAIRO, attempts: 0, lastDay: null });
    expect(last()).toContain(day === iso(due + 2 * 60 * 60_000).slice(0, 10) ? "وهيبقى عن نفس اليوم لحد وقتها." : `وهيبقى عن يوم ${day === "2026-12-30" ? "الأربعاء 30/12" : "الخميس 31/12"}.`);
  });

  it("keeps midnight as it is when that is what it is", async () => {
    await say("خلي التقرير الساعة 12 بالليل");
    expect(last()).toBe(`${noticeText.already}\n• التقرير اليومي: ${MIDNIGHT}`);
    expect(await audits()).toEqual([]);
  });

  it("asks morning or evening instead of guessing, by button or typed", async () => {
    await say("خلي التقرير الساعة 10");
    expect([last(), labels()]).toEqual([noticeText.morningOrNight("10"), ["10 ص", "10 م"]]);
    await press("10 ص");
    expect(last()).toBe(reportChange("كل يوم الساعة 10 ص"));
    await say("لا");
    expect([last(), (await saved())!.minute]).toEqual([botText.cancelled, 0]);
    await say("التقرير الجمعة الساعة 12");
    expect(labels()).toEqual(["12 نص الليل", "12 الضهر"]);
    await press("12 الضهر");
    await press(yes);
    expect(await saved()).toMatchObject({ minute: 720, weekdays: 32, dueAt: iso(at(32, 12)) });
    await say("send me the report at 8");
    await say("بالليل");
    expect(last()).toBe(reportChange("الجمعة بس الساعة 8 م", "الجمعة بس الساعة 12 الضهر"));
  });

  it("turns the report off and on again with the saved hour and days", async () => {
    await saveNotice(env.DB, { businessId: "nb", kind: "daily_report", settings: { enabled: true, minute: 1380, weekdays: 48 }, timeZone: CAIRO, now: new Date() });
    for (const text of ["وقف التقرير", "أوقف التقرير", "مش عايز تقرير يومي", "stop the daily report"]) {
      await say(text);
      expect(last(), text).toBe(reportChange("واقف", "الخميس والجمعة بس الساعة 11 م"));
    }
    await say("تمام");
    expect(last()).toBe(`${noticeText.done}\n• التقرير اليومي: واقف`);
    expect(await saved()).toEqual({ enabled: false, minute: 1380, weekdays: 48, dueAt: null });
    await say("شغل التقرير تاني");
    await press(yes);
    expect(last()).toMatchInlineSnapshot(`
      "تمام، عدّلت:
      • التقرير اليومي: الخميس والجمعة بس الساعة 11 م
      التقرير الجاي الساعة 11 م يوم الخميس 31/12، وهيبقى عن نفس اليوم لحد وقتها."
    `);
    expect(await saved()).toEqual({ enabled: true, minute: 1380, weekdays: 48, dueAt: iso(at(31, 23)) });
  });

  it("turns the named alert, or all of them, off and on", async () => {
    for (const [text, kinds] of [["وقف تنبيه الطلبات", ["order_waiting"]], ["وقف تنبيه الطلبات الواقفة", ["orders_stopped"]], ["متبعتليش لما العرض يقرب يخلص", ["offer_ending"]],
      ["stop the order alerts", ["order_waiting"]], ["stop the alerts", ["order_waiting", "orders_stopped", "offer_ending"]]] as Array<[string, NoticeKind[]]>) {
      await env.DB.prepare("DELETE FROM telegram_notices WHERE kind<>'daily_report'").run();
      await say(text);
      expect(last().match(/: شغال ← واقف/g), text).toHaveLength(kinds.length);
      expect(await all()).toHaveLength(1);
      await press(yes);
      expect((await all()).filter((row) => row.kind !== "daily_report").map((row) => [row.kind, row.enabled, row.due_at]), text).toEqual([...kinds].sort().map((kind) => [kind, 0, null]));
    }
    await press(undo);
    for (const kind of ["order_waiting", "orders_stopped", "offer_ending"] as const) expect((await saved(kind))!.enabled).toBe(true);
    await say("stop the alerts"); await press(yes);
    await say("شغل كل التنبيهات"); await press(yes);
    for (const kind of ["order_waiting", "orders_stopped", "offer_ending"] as const) expect((await saved(kind))!.enabled).toBe(true);
    expect((await saved())!.dueAt).toBe(iso(at(31, 0)));
  });

  it("lists everything with a button for each, and changes the hour from there", async () => {
    await say("وقف تنبيه الطلبات"); await press(yes);
    for (const text of ["ايه اللي بتبعتهولي", "إعدادات التقرير", "التنبيهات", "what do you send me"]) {
      await say(text);
      expect(last(), text).toMatchInlineSnapshot(`
        "اللي ببعتهولك من غير ما تطلب:
        • التقرير اليومي: شغال، كل يوم الساعة 12 نص الليل
        • تنبيه طلب لسه متأكدش بقاله 5 دقايق: واقف
        • تنبيه إن الطلبات لسه واقفة: شغال
        • تنبيه عرض أو منيو خاص بيخلص بكرة: شغال
        عايز التقرير في أيام معينة؟ ابعت مثلاً: "التقرير كل يوم ما عدا الجمعة"."
      `);
      expect(labels()).toMatchInlineSnapshot(`
        [
          "وقف التقرير",
          "غيّر ساعة التقرير",
          "شغّل تنبيه الطلب المستني",
          "وقف تنبيه الطلبات الواقفة",
          "وقف تنبيه العروض",
        ]
      `);
    }
    await press(noticeText.changeHour);
    expect([last(), labels()]).toEqual([noticeText.whichHour, ["9 م", "11 م", "12 نص الليل", "1 ص", noticeText.otherHour]]);
    await press(noticeText.otherHour);
    expect(last()).toBe(noticeText.typeHour);
    await say("10 بالليل");
    expect(last()).toBe(reportChange("كل يوم الساعة 10 م"));
    await press(yes);
    expect((await saved())!.dueAt).toBe(iso(at(30, 22)));
    await say("غير ساعة التقرير"); await press("1 ص"); await press(yes);
    expect((await saved())!.dueAt).toBe(iso(at(31, 1)));
  });

  it("takes two presses of one list, and one press twice, as what they are", async () => {
    await say("التنبيهات");
    const list = cafe.sent.at(-1)!;
    await press(noticeText.turn("daily_report", false));
    cafe.sent.push(list);
    await press(noticeText.turn("offer_ending", false));
    expect(last()).toContain("تنبيه عرض أو منيو خاص بيخلص بكرة: شغال ← واقف");
    expect(last()).not.toContain("التقرير");
    const question = cafe.sent.at(-1)!, count = cafe.sent.push(list);
    await press(noticeText.turn("offer_ending", false));
    expect(cafe.sent).toHaveLength(count);
    cafe.sent.push(question);
    await press(yes);
    cafe.sent.push(question);
    const after = cafe.sent.length;
    await press(yes);
    expect(cafe.sent).toHaveLength(after);
    expect([(await saved("offer_ending"))!.enabled, (await saved())!.enabled, await audits()]).toEqual([false, true, ["telegram.notices.change"]]);
  });

  it("drops an unanswered change, and asks again when the settings moved before the yes", async () => {
    await say("وقف التقرير");
    await press(no);
    expect([last(), (await saved())!.enabled, await audits()]).toEqual([botText.cancelled, true, []]);
    await say("وقف التقرير");
    await saveNotice(env.DB, { businessId: "nb", kind: "daily_report", settings: { enabled: true, minute: 60, weekdays: 127 }, timeZone: CAIRO, now: new Date() });
    await press(yes);
    expect(last()).toBe(`${noticeText.meanwhile}\n${reportChange("واقف", "كل يوم الساعة 1 ص")}`);
    await press(yes);
    const undoButton = cafe.sent.at(-1)!;
    await saveNotice(env.DB, { businessId: "nb", kind: "daily_report", settings: { enabled: true, minute: 60, weekdays: 127 }, timeZone: CAIRO, now: new Date() });
    cafe.sent.push(undoButton);
    await press(undo);
    expect([last(), (await saved())!.enabled]).toEqual([noticeText.changedSince, true]);
  });

  it("never takes a question, or a message on orders, offers, announcements or hours, for a change of these", async () => {
    const before = await all();
    for (const text of ["تقرير النهارده", "احنا بقينا كام النهارده", "التقرير"]) { await say(text); expect(last(), text).not.toContain("ببعتهولك"); }
    expect(cafe.decisionCalls).toHaveLength(0);
    // the model's intent is taken as given here, even a wrong one: the words still say it is a question
    for (const intent of ["analytics", "bot_messages"]) {
      cafe.state.script = ({ questions }) => questions.map(({ id }) => answer(id, id === "guard" ? "normal" : id === "intent" ? intent : id === "report" ? "sales" : id === "period" ? "yesterday" : "none"));
      for (const text of ["ابعتلي تقرير امبارح", "ابعتلي تقرير باللي حصل النهارده", "عايز تقرير الأسبوع", "send me today's report"]) {
        await say(text);
        expect(last(), text).not.toContain("ببعتهولك");
        expect(labels(), text).not.toContain(yes);
      }
    }
    cafe.state.script = ({ questions }) => questions.map(({ id }) => answer(id, id === "guard" ? "normal" : id === "intent" ? "unclear" : "none"));
    for (const text of ["وقف الطلبات", "وقف الطلبات نص ساعة", "وقف الطلبات الساعة 9 بالليل", "وقف الطلبات والتنبيهات", "وقف التنبيهات والطلبات", "stop orders and alerts", "وقف الطلبات وابعتلي التقرير الساعة 9 بالليل",
      "شغل الطلبات تاني", "وقف العرض", "وقف العروض كلها", "stop the offer", "نزل إعلان: التقرير كل يوم الساعة 9 بالليل", "شيل الإعلان", "ايه الإعلانات", "نفتح كل يوم الساعة 9 الصبح", "مواعيدنا ايه",
      "قافلين النهارده", "وقف التنبيهات ساعة", "مش عايز اوقف التقرير", "اللاتيه خلص"]) {
      await env.DB.prepare("DELETE FROM telegram_bot_sessions").run();
      await say(text);
      expect(last(), text).not.toMatch(/ببعتهولك|التقرير اليومي|تنبيه /);
    }
    expect(await all()).toEqual(before);
    cafe.state.stopSyncs = cafe.state.liveRepublishes = 0;
  });

  it("uses the words, then the list, when only the model knows what a message is about", async () => {
    cafe.state.script = ({ questions }) => questions.map(({ id }) => answer(id, id === "guard" ? "normal" : id === "intent" ? "bot_messages" : "none"));
    await say("بقولك ايه وقف التقرير ده عشان بيزعجني");
    expect(last()).toBe(reportChange("واقف"));
    for (const text of ["وقف التنبيهات ساعة", "انت كل شوية تزهقني برسايلك", "وقف التنبيهات والطلبات"]) { await say(text); expect(last(), text).toContain(noticeText.listTitle); }
  });

  it("answers only who may edit the page", async () => {
    await say("التنبيهات");
    const list = cafe.sent.at(-1)!;
    await say("وقف التقرير");
    const question = cafe.sent.at(-1)!;
    await env.DB.prepare("UPDATE owner_memberships SET membership_kind='staff' WHERE id='om'").run();
    try {
      for (const shown of [question, list]) { cafe.sent.push(shown); await press(shown === list ? noticeText.changeHour : yes); expect(last()).toBe(botText.notAllowed); }
      for (const text of ["وقف التقرير", "التنبيهات", "خلي التقرير الساعة 11 بالليل"]) { await say(text); expect(last()).toBe(botText.notAllowed); }
    } finally { await env.DB.prepare("UPDATE owner_memberships SET membership_kind='owner' WHERE id='om'").run(); }
    expect([(await saved())!.enabled, await audits()]).toEqual([true, []]);
  });

  it("names it in the help", async () => { await say("مساعدة"); expect(last()).toContain("وقف تنبيه الطلبات"); });
});
