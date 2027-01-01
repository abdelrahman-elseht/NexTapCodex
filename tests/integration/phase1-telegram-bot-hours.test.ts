import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../../workers/phase1-foundation/src/index";
import { hoursText } from "../../workers/phase1-foundation/src/bot/hours-texts";
import { queuePublisher } from "../../workers/phase1-foundation/src/bot/publish-queue";
import { botText } from "../../workers/phase1-foundation/src/bot/texts";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { forgetOrderPages } from "../../workers/phase1-foundation/src/domain/order-page-memory";
import { pagerPublicKeyCacheBust } from "../../workers/phase1-foundation/src/domain/pager-push";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { fakeOrderBook } from "../fixtures/order-book-object-fake";
import { at } from "../fixtures/order-sales-cafe";
import { questionsCafe, staff, type QuestionsCafe } from "../fixtures/telegram-questions-cafe";
// Covers seeing and changing the opening hours, closing for today, and stopping and resuming orders by message: the exact confirmations, what is
// asked, what the real order route then answers, one audit row and at most one publish, Undo and its refusal, permission, and nothing stored
// before a yes. The rules of the hours themselves are the order-times and schedule tests'.

const { yes, no, undo } = botText.buttons;
// 2026-12-30, a Wednesday
const WEDNESDAY = 3;

describe("Telegram bot opening hours", () => {
  let cafe: QuestionsCafe, env: Env, say: QuestionsCafe["say"], press: QuestionsCafe["press"], last: QuestionsCafe["last"];

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at(30, 17));
    cafe = await questionsCafe();
    ({ env, say, press, last } = cafe);
    const allow = { limit: async () => ({ success: true }) };
    Object.assign(env, { VAPID_PUBLIC_KEY: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
      VAPID_PRIVATE_KEY: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", VAPID_SUBJECT: "mailto:pager@example.test",
      PAGER_IP_LIMITER: allow, PAGER_PAGE_LIMITER: allow, PAGER_DEDUPE_LIMITER: allow, PAGER_PHONE_LIMITER: allow, PAGER_ORDER_IP_LIMITER: allow, PAGER_ORDER_PAGE_LIMITER: allow,
      ORDER_BOOK: fakeOrderBook(env.DB).namespace });
    await env.DB.prepare("UPDATE business_pages SET business_type_preset_id='restaurant' WHERE id='np'").run();
    await env.DB.prepare(`INSERT INTO pager_push_subscriptions(id,page_id,endpoint,p256dh,auth,created_at,updated_at)
      VALUES ('s1','np','https://push.example.test/s1','BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4','BTBZMqHH6r4Tts7J_aSIgg','now','now')`).run();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 201 })));
    pagerPublicKeyCacheBust();
  });
  beforeEach(async () => {
    vi.setSystemTime(at(30, 17));
    await env.DB.batch(["page_order_stops", "audit_events", "telegram_bot_sessions"].map((table) => env.DB.prepare(`DELETE FROM ${table}`)));
    cafe.sent.length = cafe.decisionCalls.length = 0;
    await inApp({});
    cafe.state.liveRepublishes = cafe.state.stopSyncs = 0;
    cafe.state.publisher = undefined;
  });
  afterEach(() => { expect(cafe.state.textCalls).toBe(0); expect(cafe.decisionCalls).toHaveLength(0); });
  afterAll(async () => { vi.useRealTimers(); vi.unstubAllGlobals(); await cafe?.miniflare.dispose(); });

  let published = 0;
  async function staffSend(path: string, method: string, body: unknown) {
    const response = await app.request(`/admin/businesses/nb/pages/np/${path}`, { method, headers: staff, body: JSON.stringify(body) }, env);
    expect(response.status, await response.clone().text()).toBeLessThan(300);
  }
  const revision = async () => (await env.DB.prepare("SELECT draft_revision AS r FROM business_pages WHERE id='np'").first<{ r: number }>())!.r;
  /** The hours as the app saves them, 10:00 to 23:00 every day; published unless said otherwise. */
  async function inApp(extra: object, publish = true) {
    await staffSend("sections/profile-view", "PUT", { expectedRevision: await revision(), content: { ...northsideDemoProfile, wifi: undefined,
      openingWeek: { timezone: "Africa/Cairo", intervals: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: 600, endMinute: 1380, allDay: false })) }, ...extra } });
    if (publish) await staffSend("publish", "POST", { expectedDraftRevision: await revision(), operationId: `app-${published += 1}`, idempotencyKey: `app-${published}` });
  }
  const copies = async () => (await env.DB.prepare("SELECT content_json AS draft, published_content_json AS live FROM page_sections WHERE page_id='np' AND section_kind='profile-view'").first<{ draft: string; live: string }>())!;
  type Saved = { openingWeek: { intervals: Array<{ weekday: number; startMinute: number; endMinute: number }> }; openingExceptions?: unknown[] };
  const hoursOf = (json: string, weekday: number) => (JSON.parse(json) as Saved).openingWeek.intervals.filter((each) => each.weekday === weekday).map((each) => [each.startMinute, each.endMinute]);
  const audits = async () => (await env.DB.prepare("SELECT operation FROM audit_events WHERE operation LIKE 'telegram.%' OR operation LIKE 'page.order_stops%' ORDER BY rowid").all<{ operation: string }>()).results.map((row) => row.operation);

  let tables = 0;
  /** An order at a table through the real route. */
  async function order() {
    forgetOrderPages();
    const response = await app.request("/api/pager/main?t=1&l=ar&c=1", { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.10", cookie: `nx_pager=${crypto.randomUUID()}` },
      body: JSON.stringify({ idempotencyKey: crypto.randomUUID(), customerName: "Sara", items: [{ name: "Latte", quantity: 1 }], tableNumber: String(tables += 1) }) }, env);
    return { status: response.status, ...await response.json() as { reason?: string } };
  }

  it("shows the hours, and today's alone when only today is asked", async () => {
    await inApp({ openingExceptions: [{ from: "2027-01-01", to: "2027-01-01", hours: [] }] });
    for (const text of ["مواعيدنا ايه", "what are our hours"]) {
      await say(text);
      expect(last()).toMatchInlineSnapshot(`
        "مواعيدك:
        • كل يوم: من 10 ص لـ 11 م
        أيام مواعيدها مختلفة:
        • الجمعة، 1 يناير: مقفول
        دلوقتي فاتحين، وبنقفل الساعة 11 م."
      `);
    }
    await say("احنا فاتحين لحد امتى النهارده");
    expect(last()).toMatchInlineSnapshot(`
      "• النهارده (الأربعاء، 30 ديسمبر): من 10 ص لـ 11 م
      دلوقتي فاتحين، وبنقفل الساعة 11 م."
    `);
  });

  it("changes several days past midnight after showing old and new, publishes once, and puts them back exactly", async () => {
    await cafe.setPublished("$.catalog.menuTimes", [{ id: "breakfast", name: { ar: "فطار" }, hours: [[480, 690]], items: ["latte"] }]);
    const before = await copies();
    await say("نفتح من 11 الصبح لـ 2 بالليل من الحد للخميس");
    expect(last()).toMatchInlineSnapshot(`
      "تعديل مواعيدك، كل أسبوع:
      • الأحد – الخميس: من 10 ص لـ 11 م ← من 11 ص لـ 2 ص
      خد بالك: "فطار" (من 8 ص لـ 11:30 ص) جزء منه هيبقى بره المواعيد الجديدة.
      أعدّل؟"
    `);
    expect(await copies()).toEqual(before);
    expect(cafe.state.liveRepublishes).toBe(0);
    await press(yes);
    expect(last()).toMatchInlineSnapshot(`
      "تمام، عدّلت المواعيد:
      • الأحد – الخميس: من 11 ص لـ 2 ص"
    `);
    const after = await copies();
    for (const copy of [after.draft, after.live]) { expect(hoursOf(copy, 0)).toEqual([[660, 120]]); expect(hoursOf(copy, 5)).toEqual([[600, 1380]]); }
    expect([cafe.state.liveRepublishes, await audits()]).toEqual([1, ["telegram.hours.change"]]);
    await press(undo);
    expect(last()).toBe(hoursText.undone);
    const back = await copies(), parse = (copy: typeof back) => [JSON.parse(copy.draft), JSON.parse(copy.live)] as unknown[];
    expect(parse(back)).toEqual(parse(before));
  });

  it("asks which days, and morning or evening, before anything else", async () => {
    await say("غير المواعيد");
    expect(last()).toBe(hoursText.whichDays);
    await say("الجمعة والسبت");
    expect(last()).toBe(hoursText.whichTimes);
    await say("من 9 لـ 12 بالليل");
    expect(last()).toBe(hoursText.morningOrNight("9"));
    await press("9 ص");
    expect(last()).toMatchInlineSnapshot(`
      "تعديل مواعيدك، كل أسبوع:
      • الجمعة – السبت: من 10 ص لـ 11 م ← من 9 ص لـ 12 ص
      أعدّل؟"
    `);
    await press(no);
    expect(hoursOf((await copies()).live, 5)).toEqual([[600, 1380]]);
    await say("الجمعة من 1 الظهر");
    expect(last()).toMatchInlineSnapshot(`
      "تعديل مواعيدك، كل أسبوع:
      • الجمعة: من 10 ص لـ 11 م ← من 1 م لـ 11 م
      أعدّل؟"
    `);
    await say("الجمعة من 10 الصبح لـ 1 الظهر ومن 4 العصر لـ 11 بالليل");
    expect(last()).toMatchInlineSnapshot(`
      "تعديل مواعيدك، كل أسبوع:
      • الجمعة: من 10 ص لـ 11 م ← من 10 ص لـ 1 م، ومن 4 م لـ 11 م
      أعدّل؟"
    `);
  });

  it("warns when a change closes the café now, and refuses a week with no open day", async () => {
    await say("نفتح من 6 مساء لـ 2 بالليل كل يوم");
    expect(last()).toContain(hoursText.closedNow("الساعة 6 م"));
    await say("مقفول كل يوم");
    expect(last()).toBe(hoursText.allClosed);
  });

  it("closes for today only: orders are refused, tomorrow is open again, and opening again or Undo brings today back", async () => {
    cafe.state.publisher = queuePublisher(env, () => new Date());
    expect((await order()).status).toBe(202);
    await say("قافلين النهارده");
    expect(last()).toMatchInlineSnapshot(`
      "هقفل الكافيه النهارده (الأربعاء، 30 ديسمبر):
      • من 10 ص لـ 11 م ← مقفول
      الصفحة هتقول مقفول، ومفيش طلبات جديدة لحد ما تفتح.
      هيفتح لوحده بكرة الساعة 10 ص.
      الطلبات اللي وصلتك قبل كده، حتى المحجوز منها لبعدين، زي ما هي. كمّلها أو اعتذر عنها.
      ولو دليفري أو استلام كان بيتبعت وقتها، ممكن يوصل لحد دقيقتين.
      أقفل؟"
    `);
    expect((await order()).status).toBe(202);
    await press(yes);
    expect(last()).toMatchInlineSnapshot(`"تمام، الكافيه مقفول النهارده (الأربعاء، 30 ديسمبر). هيفتح لوحده بكرة الساعة 10 ص."`);
    vi.setSystemTime(at(30, 17, 10)); // past the grace of an order already being sent
    expect(await order()).toMatchObject({ status: 429, reason: "hours" });
    vi.setSystemTime(at(31, 12));
    expect((await order()).status).toBe(202);
    vi.setSystemTime(at(30, 17, 11));
    await say("we are closed today");
    expect(last()).toBe(hoursText.alreadyClosed);
    await say("افتح تاني");
    expect(last()).toMatchInlineSnapshot(`
      "هفتح الكافيه تاني النهارده (الأربعاء، 30 ديسمبر):
      • مقفول ← من 10 ص لـ 11 م
      أفتح؟"
    `);
    await press(yes);
    expect((await order()).status).toBe(202);
    await press(undo);
    vi.setSystemTime(at(30, 17, 30));
    expect(await order()).toMatchObject({ status: 429, reason: "hours" });
    expect((JSON.parse((await copies()).live) as Saved).openingExceptions).toEqual([{ from: "2026-12-30", to: "2026-12-30", hours: [] }]);
  });

  it("after midnight, while last night's hours still run, today is still last night", async () => {
    await say("نفتح من 10 الصبح لـ 3 بالليل كل يوم");
    await press(yes);
    await cafe.setPublished("$.profile.openingWeek", (JSON.parse((await copies()).live) as Saved).openingWeek);
    vi.setSystemTime(at(31, 1));
    await say("قافلين النهارده");
    expect(last()).toContain(hoursText.confirmToday("النهارده (الأربعاء، 30 ديسمبر)"));
    expect(last()).toContain(hoursText.reopens("الساعة 10 ص"));
  });

  it("changes one date and leaves its week day alone", async () => {
    await say("بكرة هنفتح من 4 العصر");
    expect(last()).toMatchInlineSnapshot(`
      "الخميس، 31 ديسمبر بس:
      • من 10 ص لـ 11 م ← من 4 م لـ 11 م
      وبعد اليوم ده المواعيد العادية بترجع لوحدها.
      أعدّل؟"
    `);
    await press(yes);
    const { live } = await copies();
    expect((JSON.parse(live) as Saved).openingExceptions).toEqual([{ from: "2026-12-31", to: "2026-12-31", hours: [{ startMinute: 960, endMinute: 1380 }] }]);
    expect(hoursOf(live, WEDNESDAY + 1)).toEqual([[600, 1380]]);
  });

  it("stops orders for half an hour with no publish, opens them again, and puts either back", async () => {
    await say("وقف الطلبات نص ساعة");
    expect(last()).toMatchInlineSnapshot(`
      "هوقف كل الطلبات، والصفحة والمنيو هيفضلوا مفتوحين.
      هترجع لوحدها بعد نص ساعة.
      الطلبات اللي وصلتك قبل كده، حتى المحجوز منها لبعدين، زي ما هي. كمّلها أو اعتذر عنها.
      ولو دليفري أو استلام كان بيتبعت وقتها، ممكن يوصل لحد دقيقتين.
      أوقف؟"
    `);
    expect((await order()).status).toBe(202);
    await press(yes);
    expect(last()).toMatchInlineSnapshot(`"تمام، وقفت كل الطلبات لحد الساعة 5:30 م، وبترجع لوحدها."`);
    expect([cafe.state.liveRepublishes, cafe.state.stopSyncs, await audits()]).toEqual([0, 1, ["page.order_stops.stop"]]);
    vi.setSystemTime(at(30, 17, 10));
    expect(await order()).toMatchObject({ status: 429, reason: "stopped" });
    await say("افتح تاني");
    expect(last()).toMatchInlineSnapshot(`"هرجّع الطلب في المكان والدليفري والاستلام دلوقتي. أفتح؟"`);
    await press(yes);
    expect((await order()).status).toBe(202);
    await press(undo);
    expect(last()).toBe(hoursText.stopUndone);
    vi.setSystemTime(at(30, 17, 16));
    expect(await order()).toMatchObject({ status: 429, reason: "stopped" });
    vi.setSystemTime(at(30, 17, 31));
    expect((await order()).status).toBe(202);
  });

  it("asks what is missing of a stop, offering only what the app offers", async () => {
    await say("وقف الأوردرات ساعتين");
    expect(last()).toBe(hoursText.onlyThese);
    await press(hoursText.durations.today);
    expect(last()).toContain(hoursText.stopBack("today", "بكرة الساعة 4 ص"));
    await press(no);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM page_order_stops").first("n")).toBe(0);
  });

  it("shows the change again when the app saved other hours first, and refuses an Undo over them", async () => {
    await say("قفل الحد");
    expect(last()).toMatchInlineSnapshot(`
      "تعديل مواعيدك، كل أسبوع:
      • الأحد: من 10 ص لـ 11 م ← مقفول
      أعدّل؟"
    `);
    await inApp({ openingWeek: { timezone: "Africa/Cairo", intervals: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: 720, endMinute: 1380, allDay: false })) } });
    await press(yes);
    expect(last()).toContain(hoursText.changedMeanwhile);
    await press(yes);
    expect(hoursOf((await copies()).live, 0)).toEqual([]);
    const done = cafe.sent.at(-1)!;
    await inApp({});
    const saved = await copies();
    cafe.sent.push(done);
    await press(undo);
    expect(last()).toBe(hoursText.changedSince);
    expect(await copies()).toEqual(saved);
  });

  it("does nothing for a person who may not edit the page", async () => {
    await env.DB.prepare("UPDATE owner_memberships SET membership_kind='staff' WHERE id='om'").run();
    try {
      for (const text of ["قافلين النهارده", "وقف الطلبات نص ساعة", "قفل الحد"]) { await say(text); expect(last()).toBe(botText.notAllowed); }
    } finally { await env.DB.prepare("UPDATE owner_memberships SET membership_kind='owner' WHERE id='om'").run(); }
  });
});
