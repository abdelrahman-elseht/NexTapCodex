import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { closeLink } from "../../workers/phase1-foundation/src/bot/links";
import { buildBotDeps } from "../../workers/phase1-foundation/src/bot/bot-deps";
import { handleBotEvent } from "../../workers/phase1-foundation/src/bot/conversation";
import { runDueNotices } from "../../workers/phase1-foundation/src/bot/notice-run";
import { DEFAULT_REPORT, saveNotice } from "../../workers/phase1-foundation/src/bot/notices";
import { telegramClient } from "../../workers/phase1-foundation/src/bot/telegram-api";
import { reportText } from "../../workers/phase1-foundation/src/bot/texts";
import { orderBook, type OrderBook } from "../../workers/phase1-foundation/src/domain/order-book";
import { REPORT_DAYS, type ReportPageAnswer } from "../../workers/phase1-foundation/src/domain/report-page";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { suggest } from "../../apps/owner/order-history/advice";
import type { AdviceAnswer } from "../../apps/owner/order-history/advice/types";
import { summarise, type SalesData } from "../../apps/owner/order-history/sales";
import { at, CAIRO, order, type Line } from "../fixtures/order-sales-cafe";
import { latte, line, mocha, questionsCafe, staff, type QuestionsCafe } from "../fixtures/telegram-questions-cafe";
import { signedInitData } from "../fixtures/telegram-init-data";
// Covers POST /telegram/report through the whole Worker: who is answered, the Sales page's own figures, the bot's own
// answers, late and lost orders, the advice with nobody in it, what one opening reads, and the button that opens the page. Every order, name, number and token is made up.

const TOKEN = "123456:secret-token", NOW = at(31, 0, 10), MINUTE = 60_000;
const NAME = "Mona Guest", PHONE = "01012345678";

describe("Telegram report page", () => {
  let cafe: QuestionsCafe, env: Env, logged: string[], orders: number;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at(28, 12));
    cafe = await questionsCafe();
    env = cafe.env;
    env.TELEGRAM_BOT_TOKEN = TOKEN;
    logged = []; orders = 0;
    for (const level of ["error", "warn", "log", "info"] as const) vi.spyOn(console, level).mockImplementation((...line: unknown[]) => { logged.push(JSON.stringify(line)); });
    vi.setSystemTime(NOW);
  });
  afterEach(async () => {
    vi.restoreAllMocks(); vi.useRealTimers();
    expect(logged.join()).not.toMatch(/secret-token|auth_date|hash=/);
    await cafe.miniflare.dispose();
  });

  const post = (body: unknown, on = env) => {
    const text = typeof body === "string" ? body : JSON.stringify(body);
    return app.request("/telegram/report", { method: "POST", headers: { "content-type": "application/json", "content-length": String(new TextEncoder().encode(text).length) }, body: text }, on);
  };
  const good = (token = TOKEN, user = 555, when = NOW) => signedInitData(token, { at: when, user: JSON.stringify({ id: user, first_name: "Owner" }) });
  const report = async (user = 555) => {
    const response = await post({ initData: good(TOKEN, user) });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("set-cookie")).toBeNull();
    return await response.json() as ReportPageAnswer;
  };
  const refused = async (response: Response) => {
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "forbidden" });
    expect(response.headers.get("cache-control")).toBe("no-store");
  };
  /** An order of a named guest, confirmed after `wait` minutes, cancelled by the guest, marked fake, or left waiting. */
  const place = async (when: number, lines: Line[], answer: number | "cancel" | "wait" | "fake" = 1, phone = PHONE, page = "np") => {
    const book = orderBook(env, page), id = `page-order-${orders += 1}`;
    expect((await book.guard({ table: `t${orders}`, device: id, orderId: id, now: when, timeZone: CAIRO, limits: { tableWaitingMax: 9, phoneGapMinutes: 0 },
      record: order(lines, { customerName: NAME, phone, note: "ring the bell" }) })).ok).toBe(true);
    if (answer === "cancel") await book.cancel(id, when + MINUTE);
    else if (answer === "fake") await book.mark(id, "ignore", "Mona", when + 40 * MINUTE);
    else if (answer !== "wait") await book.mark(id, "done", "Mona", when + answer * MINUTE);
  };
  const ownerGet = async (path: string) => {
    await env.DB.batch(["owner_business_grant_state (business_id,revision,updated_at) VALUES ('nb',3,'now')", "owner_service_settings (business_id,enabled,grant_revision,updated_at) VALUES ('nb',1,1,'now')",
      "owner_page_assignment_state (page_id,revision,updated_at) VALUES ('np',1,'now')", "owner_page_module_assignments (page_id,module_id,assigned,revision,updated_at) VALUES ('np','profile',1,1,'now')"]
      .map((row) => env.DB.prepare(`INSERT OR REPLACE INTO ${row}`)));
    const response = await app.request(`/owner/businesses/nb/pages/np/pager/${path}`, { headers: { "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "owner@example.test",
      "x-owner-grant-revision": "3", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1", "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" } }, env);
    expect(response.status).toBe(200);
    return response.json();
  };

  it("answers the Sales page's own figures for the day that ended, the week before, lost and late orders", async () => {
    await place(at(23, 10), [latte()]);
    await place(at(30, 9), [latte(2)], 5);          // 5 minutes exactly is not late
    await place(at(30, 21), [mocha()], 6);
    await place(at(30, 21, 30), [mocha()], 20);
    await place(at(30, 22), [latte()], "cancel");
    await place(at(30, 23), [mocha()], "wait");
    const page = await report(), DAY = "2026-12-30";
    expect([page.businessId, page.pageId, page.cafe]).toEqual(["nb", "np", { en: northsideDemoProfile.businessName, ar: northsideDemoProfile.businessName }]);
    expect(page.sales).toEqual(await ownerGet("sales"));
    const sum = summarise(page.sales.days.filter((day) => day.day === DAY) as SalesData["days"], page.sales.today);
    expect([sum.orders, sum.money, sum.lost]).toEqual([3, { EGP: 31_000 }, { cancelled: { orders: 1, money: { EGP: 7_500 } }, waiting: { orders: 1, money: { EGP: 8_000 } } }]);
    expect(Object.keys(page.week)).toHaveLength(REPORT_DAYS);
    expect([page.week[DAY], page.week["2026-12-29"]]).toEqual([{ now: { orders: 3, money: { EGP: 31_000 } }, was: { orders: 1, money: { EGP: 7_500 } }, hour: null }, null]);
    expect(page.times.minutes).toBe(5);
    expect(page.times.days.at(-1)).toEqual({ day: DAY, late: { 21: 2 }, lost: { 22: 1, 23: 1 }, list: [
      { at: at(30, 21, 30), hour: 21, seconds: 1_200, table: "4", total: 8_000, currency: "EGP" }, { at: at(30, 21), hour: 21, seconds: 360, table: "4", total: 8_000, currency: "EGP" }],
      lostList: [{ at: at(30, 22), hour: 22, reason: "cancelled", total: 7_500, currency: "EGP" }, { at: at(30, 23), hour: 23, reason: "unanswered", total: 8_000, currency: "EGP" }] });
  });

  it("counts late by the café's own minutes, and lost as the Sales page does, for saved days and today", async () => {
    vi.setSystemTime(at(30, 17));
    await place(at(29, 13), [latte()], 12);
    await place(at(29, 14), [latte()], "wait");
    await place(at(29, 15), [latte()], "fake");
    await place(at(29, 16), [latte()], "cancel");
    await (orderBook(env, "np") as unknown as OrderBook).nightly(env.DB, at(30, 0, 15));
    await place(at(30, 9), [latte()], "cancel");
    await place(at(30, 10), [latte()], 30);
    await place(at(30, 16, 50), [latte()], "wait");   // still waiting today: not lost
    await env.DB.prepare("INSERT INTO page_order_days (page_id,day,orders,confirmed,cancelled,ignored,blocked,dine_in,delivery,pickup,stamped,by_hour,items_json,updated_at) VALUES ('np','2026-12-28',2,2,0,0,0,2,0,0,0,'[]','[]','now')").run();
    await env.DB.prepare("INSERT OR REPLACE INTO business_counter_settings (business_id,late_after_minutes,updated_at) VALUES ('nb',15,'now')").run();
    const open = async () => { const response = await post({ initData: good(TOKEN, 555, Date.now()) }); return await response.json() as ReportPageAnswer; };
    const { times, sales } = await open();
    // the 28th has totals with no full orders behind them: nothing is guessed for it
    expect([times.minutes, times.days.map(({ day, late, lost }) => [day, late, lost])]).toEqual([15, [["2026-12-29", {}, { 14: 1, 16: 1 }], ["2026-12-30", { 10: 1 }, { 9: 1 }]]]);
    for (const { day, lost } of times.days) {
      const counted = summarise(sales.days.filter((entry) => entry.day === day) as SalesData["days"], sales.today).lost;
      expect(Object.values(lost).reduce((sum, count) => sum + count, 0), day).toBe(counted.cancelled.orders + counted.waiting.orders);
    }
  });

  it("says what the bot answers about sales and empty hours", async () => {
    for (const [day, hour] of [[22, 12], [29, 10], [30, 9], [30, 11]] as const) await place(at(day, hour), [latte()]);
    const { quiet, sales } = await report();
    expect([Object.keys(quiet.days).length, Object.keys(quiet.days)[0]]).toEqual([REPORT_DAYS, "2026-12-18"]);
    await cafe.say("مبيعات امبارح");
    const sum = summarise(sales.days.filter((day) => day.day === "2026-12-30") as SalesData["days"], sales.today);
    expect([sum.orders, cafe.last()]).toEqual([2, expect.stringContaining(`طلبين متأكدين · ${sum.money.EGP! / 100} جنيه`)]);
    for (const [asked, answer] of [["امبارح", quiet.days["2026-12-30"]!], ["الاسبوع", quiet["7"]], ["الشهر", quiet["30"]]] as const) {
      await cafe.say(`ايه الفترات اللي ما كانش فيها اوردرات ${asked}`);
      const spans: number[][] = [];
      for (const hour of answer.quiet) { const last = spans.at(-1); if (last?.at(-1) === hour - 1) last.push(hour); else spans.push([hour]); }
      expect(spans.length, asked).toBeGreaterThan(0);
      expect(cafe.last().split("\n").slice(1), asked).toEqual(spans.map((hours) => `• ${reportText.span(hours[0]!, (hours.at(-1)! + 1) % 24)}`));
    }
  });

  it("gives each linked person their own café only, whatever else the request says", async () => {
    await app.request("/admin/businesses", { method: "POST", headers: staff, body: JSON.stringify({ businessId: "other", name: "Other café", imagePlanTier: "T3", pro: true }) }, env);
    await app.request("/admin/businesses/other/pages", { method: "POST", headers: staff, body: JSON.stringify({ pageId: "op", title: "Other", slug: "other", language: "ar",
      templateId: "profile-default", initialProfile: northsideDemoProfile }) }, env);
    await env.DB.batch(["owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at) VALUES ('oi2','https://owner.cloudflareaccess.com','other-subject','other@example.test','other@example.test','now','now')",
      "owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('om2','oi2','other','owner',1,'now','now')",
      "telegram_bot_links(business_id,membership_id,identity_id,page_id,telegram_user_id,telegram_chat_id,linked_by,linked_at) VALUES ('other','om2','oi2','op','777','777','oi2','now')",
      "owner_business_grant_state (business_id,revision,updated_at) VALUES ('other',1,'now')", "owner_service_settings (business_id,enabled,grant_revision,updated_at) VALUES ('other',1,1,'now')",
      "owner_page_assignment_state (page_id,revision,updated_at) VALUES ('op',1,'now')", "owner_page_module_assignments (page_id,module_id,assigned,revision,updated_at) VALUES ('op','profile',1,1,'now')"]
      .map((row) => env.DB.prepare(`INSERT OR REPLACE INTO ${row}`)));
    await place(at(30, 9), [latte()]);
    await place(at(30, 10), [line("Secret dish", "secret", 999_900)], 20, PHONE, "op");
    const mine = await (await post({ initData: good(), businessId: "other", pageId: "op", userId: "777" })).text(), other = await report(777);
    expect(JSON.parse(mine)).toMatchObject({ businessId: "nb", pageId: "np" });
    expect(mine).not.toMatch(/Secret|999900|Other café/);
    expect([other.businessId, other.pageId, other.cafe.ar]).toEqual(["other", "op", "Other café"]);
    expect(other.sales.days.map((day) => [day.day, day.confirmed, day.sales?.total])).toEqual([["2026-12-30", 1, { EGP: 999_900 }]]);
    expect(other.times.days.map((day) => day.late)).toEqual([{ 10: 1 }]);
    expect(JSON.stringify(other)).not.toMatch(/Latte|"np"|"nb"/);
  });

  it("gives the app's suggestions the same advice as the Sales page, with no name or phone anywhere", async () => {
    // a regular who stopped, one who came once, enough days for every suggestion
    for (const day of [1, 2, 3]) await place(at(day, 12), [latte()]);
    await place(at(4, 12), [mocha()], 1, "01099999999");
    for (let n = 0; n < 4; n += 1) await place(at(28, 14, n), [latte()], "wait", "01088888888");
    const page = await report(), own = await ownerGet("sales/advice") as AdviceAnswer;
    expect([own.stopped.length, own.once.list.length, own.waiting.list.length]).toEqual([1, 1, 4]);
    const list = (advice: AdviceAnswer) => suggest({ advice, data: page.sales as unknown as SalesData, currency: "EGP", locale: "ar", age: 40, itemName: (item) => item.name, skipped: new Set() });
    expect(list(page.advice as AdviceAnswer)).toEqual(list(own));
    expect(list(own).list.map((each) => each.id)).toEqual(expect.arrayContaining(["stopped", "once", "waiting"]));
    const text = JSON.stringify(page);
    for (const private_ of [NAME, "Mona", "ring the bell", PHONE, "01099999999", "01088888888"]) expect(text).not.toContain(private_);
  });

  it("refuses everyone else with the same plain answer", async () => {
    await refused(await post({ initData: good().replace("555", "556") }));
    const old = await post({ initData: good(TOKEN, 555, NOW - 61 * MINUTE) });
    expect([old.status, await old.json()]).toEqual([401, { error: "launch_expired" }]);
    await refused(await post({ initData: good("999:other-token", 555, NOW - 61 * MINUTE) }));
    await refused(await post({ initData: good("999:other-token") }));
    await refused(await post({ initData: good(TOKEN, 777) }));
    for (const body of ["", "{", "null", { day: "2026-12-30" }, { initData: 5 }, { initData: good(), more: "x".repeat(7_000) }]) await refused(await post(body));
    await refused(await app.request("/telegram/report", { method: "POST", body: JSON.stringify({ initData: good() }) }, env));   // no length given
    await refused(await post({ initData: good() }, { ...env, TELEGRAM_BOT_TOKEN: undefined } as unknown as Env));
    expect((await post({ initData: good() })).status).toBe(200);
  });

  it.each<[string, () => Promise<unknown>]>([
    ["the link was closed", () => closeLink(env.DB, { businessId: "nb", actorId: "oi", reason: "owner_revoked", now: new Date() })],
    ["the membership ended", () => env.DB.prepare("UPDATE owner_memberships SET active=0 WHERE id='om'").run()],
    ["the page's permission was taken away", () => env.DB.prepare("UPDATE owner_page_module_assignments SET assigned=0 WHERE page_id='np' AND module_id='profile'").run()],
    ["the plan has no bot any more", () => env.DB.prepare("UPDATE businesses SET plan_pro=0 WHERE id='nb'").run()],
  ])("refuses when %s", async (_name, take) => {
    expect((await post({ initData: good() })).status).toBe(200);
    await take();
    await refused(await post({ initData: good() }));
  });

  it("says so for a page that takes no orders", async () => {
    await app.request("/admin/businesses/nb/pages", { method: "POST", headers: staff, body: JSON.stringify({ pageId: "branch", parentPageId: "np", title: "Branch", slug: "branch", language: "ar",
      templateId: "profile-default", initialProfile: northsideDemoProfile }) }, env);
    const response = await post({ initData: good() });
    expect([response.status, await response.json()]).toEqual([409, { error: "not_operating" }]);
  });

  it("asks the limiter by the signed person, and not before the signature is good", async () => {
    const keys: string[] = [], limited = { ...env, PAGER_IP_LIMITER: { limit: async ({ key }: { key: string }) => { keys.push(key); return { success: false }; } } } as unknown as Env;
    await refused(await post({ initData: good("999:other-token") }, limited));
    expect(keys).toEqual([]);
    expect((await post({ initData: good() }, limited)).status).toBe(429);
    expect(keys).toEqual(["tgreport:555"]);
  });

  it("reads little and writes nothing", async () => {
    await place(at(30, 9), [latte()]);
    const asked: string[] = [], DB = new Proxy(env.DB, { get: (db, name) => {
      const value = Reflect.get(db, name) as unknown;
      if (name === "prepare") return (sql: string) => { asked.push(sql); return db.prepare(sql); };
      return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(db) : value;
    } });
    expect((await post({ initData: good() }, { ...env, DB } as Env)).status).toBe(200);
    // without the page's object the order book is a D1 table: live, its two reads (the orders, the booked ones) are two object calls
    const book = asked.filter((sql) => /FROM order_book /.test(sql)), d1 = asked.filter((sql) => !/order_book/.test(sql));
    expect(book).toHaveLength(2);
    expect(book.filter((sql) => /due_at>/.test(sql))).toHaveLength(1);
    expect(d1.filter((sql) => !/^\s*SELECT/i.test(sql))).toEqual([]);
    expect(d1).toHaveLength(16);   // one for what ends, three for the stamp card, and one for each of today's and yesterday's sold-out items
    expect(d1.filter((sql) => /page_order_records/.test(sql))).toHaveLength(2);   // the Sales read's own days, then the full orders once
  });

  it("has its button first on the daily report and under the sales answer, only with orders and an address to open", async () => {
    const sent: Array<{ reply_markup?: { inline_keyboard: Array<Array<Record<string, unknown>>> } }> = [], BUTTON = "افتح التقرير";
    env.TELEGRAM_API = { fetch: async (_url: string, init?: RequestInit) => { sent.push(JSON.parse(String(init?.body))); return Response.json({ ok: true, result: {} }); } } as unknown as NonNullable<Env["TELEGRAM_API"]>;
    const keyboard = () => sent.at(-1)?.reply_markup?.inline_keyboard ?? [], opens = () => keyboard().flat().filter((button) => button.web_app);
    const ask = async (text: string) => { vi.setSystemTime(at(30, 17)); await handleBotEvent(buildBotDeps(env), { kind: "text", text, userId: "555", chatId: "555" } as Parameters<typeof handleBotEvent>[1]); };
    const daily = async () => {
      await saveNotice(env.DB, { businessId: "nb", kind: "daily_report", settings: DEFAULT_REPORT, timeZone: CAIRO, now: new Date(at(30, 17)) });
      vi.setSystemTime(at(31, 0));
      expect(await runDueNotices(env, new Date(at(31, 0)), telegramClient(env))).toBe(1);
    };
    env.OWNER_INVITATION_URL_TEMPLATE = "https://owner.example/owner/invitations/{{token}}";
    await ask("مبيعات النهارده");
    expect(opens()).toEqual([]);
    await daily();
    expect(opens()).toEqual([]);
    await place(at(29, 10), [latte()]);
    await place(at(30, 9), [latte()]);
    for (const [text, query] of [["مبيعات النهارده", "day=2026-12-30"], ["بعنا كام امبارح", "day=2026-12-29"], ["مبيعات الاسبوع", "range=7"], ["مبيعات الشهر", "range=30"], ["ايه مكسبنا النهارده", "day=2026-12-30"]] as const) {
      await ask(text);
      expect(keyboard()[0], text).toEqual([{ text: BUTTON, web_app: { url: `https://owner.example/report/?${query}` } }]);
      expect(opens()).toHaveLength(1);
    }
    await ask("ايه الحاجات اللي باعت كتير النهارده");
    expect(opens()).toEqual([]);
    await daily();
    expect(keyboard()[0]).toEqual([{ text: BUTTON, web_app: { url: "https://owner.example/report/?day=2026-12-30" } }]);
    expect(keyboard()[1]![0]).toHaveProperty("callback_data", "q:items:yesterday");
    delete env.OWNER_INVITATION_URL_TEMPLATE;
    await daily();
    expect([keyboard().length > 0, opens()]).toEqual([true, []]);
    await ask("مبيعات النهارده");
    expect(opens()).toEqual([]);
  });
});
