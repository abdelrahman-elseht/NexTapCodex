import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { runDueReports } from "../../workers/phase1-foundation/src/bot/daily-report";
import { closeLink, consumeLinkCode, createLinkCode } from "../../workers/phase1-foundation/src/bot/links";
import { DEFAULT_REPORT, nextDue, readNotice, saveNotice, type NoticeSettings } from "../../workers/phase1-foundation/src/bot/notices";
import { telegramClient } from "../../workers/phase1-foundation/src/bot/telegram-api";
import { BOT_PUBLISH_CRON } from "../../workers/phase1-foundation/src/cron-schedules";
import { setProductSoldOut } from "../../workers/phase1-foundation/src/domain/catalog-sold-out";
import { archiveOldSnapshots } from "../../workers/phase1-foundation/src/domain/publication-archive";
import { republishLivePage } from "../../workers/phase1-foundation/src/domain/schedule-republish";
import { processScheduledWork } from "../../workers/phase1-foundation/src/scheduled-work";
import { summarise, type SalesData } from "../../apps/owner/order-history/sales";
import { at, CAIRO } from "../fixtures/order-sales-cafe";
import { latte, mocha, questionsCafe, type QuestionsCafe } from "../fixtures/telegram-questions-cafe";
// Covers the Telegram bot's daily report through the once-a-minute cron and the real Telegram client: the day it covers, the
// Sales page's own figures, the comparison with last week, sold-out items, each report once, retries, late runs, who gets
// none, and due times across the clock change. Every order and amount is made up.

/** The start of Thursday 31 December 2026 in Cairo: the report of Wednesday the 30th. */
const MIDNIGHT = at(31, 0);
const MINUTE = 60_000, HOUR = 60 * MINUTE;
const TOKEN = "123456:secret-token";

describe("Telegram bot daily report", () => {
  let cafe: QuestionsCafe, env: Env, sell: QuestionsCafe["sell"];
  let sent: Array<{ chat_id: string; text: string; reply_markup?: { inline_keyboard: Array<Array<{ callback_data: string }>> } }>;
  let telegram: () => Response | Promise<Response>;
  let logged: string[];

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at(28, 12));
    cafe = await questionsCafe();
    ({ env, sell } = cafe);
    sent = []; logged = [];
    telegram = () => Response.json({ ok: true, result: {} });
    vi.spyOn(console, "error").mockImplementation((line: string) => { logged.push(String(line)); });
    env.TELEGRAM_BOT_TOKEN = TOKEN;
    env.TELEGRAM_API = { fetch: async (_url: string, init?: RequestInit) => { sent.push(JSON.parse(String(init?.body))); return telegram(); } } as unknown as NonNullable<Env["TELEGRAM_API"]>;
  });
  afterEach(async () => {
    vi.restoreAllMocks(); vi.useRealTimers();
    expect(JSON.stringify(logged)).not.toContain("secret-token");
    expect(cafe.decisionCalls).toHaveLength(0);
    await cafe.miniflare.dispose();
  });

  const arm = (from: number, settings: Partial<NoticeSettings> = {}) =>
    saveNotice(env.DB, { businessId: "nb", kind: "daily_report", settings: { ...DEFAULT_REPORT, ...settings }, timeZone: CAIRO, now: new Date(from) });
  const cron = async (when: number) => { vi.setSystemTime(when); await processScheduledWork(env, when, BOT_PUBLISH_CRON); };
  const due = async () => (await readNotice(env.DB, "nb", "daily_report"))?.dueAt;
  const iso = (when: number) => new Date(when).toISOString();
  const wednesdays = async (evening = true) => {
    await sell(at(22, 12), [latte()]);
    await sell(at(23, 10), [latte()]);
    await sell(at(23, 21), [latte()]);
    await sell(at(30, 9), [latte(2)]);
    if (evening) await sell(at(30, 21), [mocha()]);
  };

  it("covers the whole day that ended at midnight, with the Sales page's own sum, and is due again next midnight", async () => {
    await wednesdays();
    expect(await arm(at(30, 12))).toBe(iso(MIDNIGHT));
    await cron(MIDNIGHT - MINUTE);
    expect(sent).toHaveLength(0);
    await sell(MIDNIGHT + 1_000, [mocha(), mocha()]);
    await cron(MIDNIGHT);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.chat_id).toBe("555");
    expect(sent[0]!.text).toBe(["تقرير يوم الأربعاء 30/12:", "طلبين متأكدين · 230 جنيه", "نفس اليوم الأسبوع اللي فات: طلبين، 150 جنيه", "المبلغ زاد 53%",
      "", "أكتر حاجة اتباعت في اليوم ده:", "1. لاتيه: 2", "2. موكا مثلجة: 1", "", "أصناف ما اتباعتش في اليوم ده (1):", "كرواسون"].join("\n"));
    expect(sent[0]!.reply_markup!.inline_keyboard.flat().map((button) => button.callback_data)).toEqual(["q:items:yesterday", "q:unsold:yesterday", "q:hours:yesterday"]);
    expect(await due()).toBe(iso(MIDNIGHT + 24 * HOUR));

    await env.DB.batch([
      env.DB.prepare("INSERT OR REPLACE INTO owner_business_grant_state (business_id,revision,updated_at) VALUES ('nb',3,'now')"),
      env.DB.prepare("INSERT OR REPLACE INTO owner_service_settings (business_id,enabled,grant_revision,updated_at) VALUES ('nb',1,1,'now')"),
      env.DB.prepare("INSERT OR REPLACE INTO owner_page_assignment_state (page_id,revision,updated_at) VALUES ('np',1,'now')"),
      env.DB.prepare("INSERT OR REPLACE INTO owner_page_module_assignments (page_id,module_id,assigned,revision,updated_at) VALUES ('np','profile',1,1,'now')"),
    ]);
    const response = await app.request("/owner/businesses/nb/pages/np/pager/sales", { headers: { "x-local-test-owner": "owner-subject",
      "x-local-test-owner-email": "owner@example.test", "x-owner-grant-revision": "3", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1",
      "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" } }, env);
    expect(response.status).toBe(200);
    const page = await response.json() as SalesData;
    const sum = summarise(page.days.filter((day) => day.day === "2026-12-30"), page.today);
    expect([sum.orders, sum.money.EGP]).toEqual([2, 23_000]);
  });

  it("covers today so far from noon on, compared with last week up to the same full hour", async () => {
    await wednesdays(false);
    await arm(at(30, 12), { minute: 20 * 60 + 30 });
    await cron(at(30, 20, 30));
    expect(sent[0]!.text).toContain("تقرير يوم الأربعاء 30/12 لحد دلوقتي:\nطلب واحد متأكد · 150 جنيه\nنفس اليوم الأسبوع اللي فات (المقارنة لحد الساعة 8 م): طلب واحد، 75 جنيه\nالمبلغ زاد 100%");
    expect(sent[0]!.reply_markup!.inline_keyboard[0]![0]!.callback_data).toBe("q:items:today");
  });

  it("gives a day with no orders one line", async () => {
    await arm(at(30, 12));
    await cron(MIDNIGHT);
    expect(sent.map(({ text, reply_markup }) => [text, reply_markup])).toEqual([["مفيش طلبات متأكدة يوم الأربعاء 30/12.", undefined]]);
  });

  it("compares with last week only when that day is there with its money", async () => {
    await sell(at(24, 12), [latte()]);
    await sell(at(30, 9), [latte()]);
    await arm(at(30, 12));
    await cron(MIDNIGHT);
    expect(sent[0]!.text).not.toContain("الأسبوع اللي فات");
    const counted = (day: string, sales: string | null) => env.DB.prepare(`INSERT INTO page_order_days (page_id,day,orders,confirmed,cancelled,ignored,blocked,dine_in,delivery,pickup,stamped,by_hour,median_confirm_seconds,updated_at,sales_json)
      VALUES ('np',?,4,4,0,0,0,4,0,0,0,'[]',NULL,'now',?)`).bind(day, sales).run();
    await counted("2026-12-20", '{"total":{"EGP":1000}}');
    await counted("2026-12-23", null);
    await arm(at(30, 12));
    await cron(MIDNIGHT);
    expect(sent).toHaveLength(2);
    expect(sent[1]!.text).not.toContain("الأسبوع اللي فات");
  });

  it("sends one report when two runs overlap", async () => {
    await arm(at(30, 12));
    vi.setSystemTime(MIDNIGHT);
    await Promise.all([1, 2, 3].map(() => processScheduledWork(env, MIDNIGHT, BOT_PUBLISH_CRON)));
    expect(sent).toHaveLength(1);
  });

  it("tries again twice after a clear refusal, for the same day, and never after an unknown result", async () => {
    await arm(at(30, 12), { minute: 23 * 60 + 58 });
    telegram = () => new Response("no", { status: 429 });
    for (let minute = 0; minute < 30; minute += 1) await cron(MIDNIGHT + (minute - 2) * MINUTE);
    expect(sent.map(({ text }) => text)).toEqual(["مفيش طلبات متأكدة يوم الأربعاء 30/12 لحد دلوقتي.", "مفيش طلبات متأكدة يوم الأربعاء 30/12.", "مفيش طلبات متأكدة يوم الأربعاء 30/12."]);
    expect(await due()).toBe(iso(MIDNIGHT + 24 * HOUR - 2 * MINUTE));

    for (const unknown of [() => { throw new Error(`timeout https://api.telegram.org/bot${TOKEN}/sendMessage`); }, () => new Response("", { status: 502 })]) {
      sent = [];
      await arm(at(30, 12));
      telegram = unknown;
      for (let minute = 0; minute < 10; minute += 1) await cron(MIDNIGHT + minute * MINUTE);
      expect(sent).toHaveLength(1);
    }
    expect(logged.map((line) => JSON.parse(line).reason)).toEqual(["refused", "refused", "refused", "unknown", "unknown"]);
  });

  it("tries again when the figures could not be read", async () => {
    await arm(at(30, 12));
    await env.DB.prepare("ALTER TABLE page_order_days RENAME TO away").run();
    await cron(MIDNIGHT);
    expect(sent).toHaveLength(0);
    await env.DB.prepare("ALTER TABLE away RENAME TO page_order_days").run();
    await cron(MIDNIGHT + 3 * MINUTE);
    expect(sent).toHaveLength(1);
  });

  it("skips a report over 6 hours late and keeps one that is less", async () => {
    await arm(at(30, 12));
    await cron(MIDNIGHT + 6 * HOUR + MINUTE);
    expect(sent).toHaveLength(0);
    expect(await due()).toBe(iso(MIDNIGHT + 24 * HOUR));
    await arm(at(30, 12), { minute: 20 * 60 });
    await cron(MIDNIGHT + HOUR);
    expect(sent.map(({ text }) => text)).toEqual(["مفيش طلبات متأكدة يوم الأربعاء 30/12."]);
  });

  it("sends nothing without the link, the permission, the plan or a page that takes orders", async () => {
    const run = async (...sql: string[]) => { for (const statement of sql) await env.DB.prepare(statement).run(); await arm(at(30, 12)); await cron(MIDNIGHT); return sent.length; };
    expect(await run("UPDATE owner_memberships SET membership_kind='staff' WHERE id='om'")).toBe(0);
    expect(await run("UPDATE owner_memberships SET membership_kind='owner' WHERE id='om'", "UPDATE businesses SET plan_pro=0 WHERE id='nb'")).toBe(0);
    expect(await run("UPDATE businesses SET plan_pro=1 WHERE id='nb'", "UPDATE owner_memberships SET active=0 WHERE id='om'")).toBe(0);
    expect(await run("UPDATE owner_memberships SET active=1 WHERE id='om'")).toBe(1);
    await env.DB.prepare(`INSERT INTO business_pages (id,business_id,parent_page_id,page_kind,title,slug,language,template_id,timezone,created_at,updated_at)
      SELECT 'branch',business_id,id,'branch','Branch','branch',language,template_id,timezone,created_at,updated_at FROM business_pages WHERE id='np'`).run();
    expect(await run()).toBe(1);
    expect(await run("DELETE FROM telegram_bot_links")).toBe(1);
    expect(await due()).toBeNull();
    expect(logged).toEqual([]);
  });

  it("starts with the link, stops when it closes, and keeps the owner's settings for the next link", async () => {
    const link = async (now: Date) => {
      const { code } = await createLinkCode(env.DB, { businessId: "nb", membershipId: "om", pageId: "np", createdBy: "oi", now });
      expect(await consumeLinkCode(env.DB, { code, telegramUserId: "555", chatId: "555", now })).toMatchObject({ ok: true });
    };
    await link(new Date(at(28, 12)));
    expect(await readNotice(env.DB, "nb", "daily_report")).toEqual({ ...DEFAULT_REPORT, dueAt: iso(at(29, 0)) });
    await arm(at(28, 12), { minute: 9 * 60 });
    await closeLink(env.DB, { businessId: "nb", actorId: "oi", reason: "person_revoked", now: new Date(at(28, 13)) });
    expect(await due()).toBeNull();
    await cron(at(29, 9));
    expect(sent).toHaveLength(0);
    await link(new Date(at(30, 12)));
    expect(await readNotice(env.DB, "nb", "daily_report")).toEqual({ enabled: true, minute: 540, weekdays: 127, dueAt: iso(at(31, 9)) });
    await arm(at(30, 12), { enabled: false });
    await link(new Date(at(30, 13)));
    expect(await readNotice(env.DB, "nb", "daily_report")).toMatchObject({ enabled: false, dueAt: null });
  });

  it("handles 20 a run, oldest first, and asks one indexed query when nothing is due", async () => {
    await arm(at(30, 12));
    await env.DB.batch(Array.from({ length: 24 }, (_, index) => [
      env.DB.prepare("INSERT INTO businesses (id,name,created_at,updated_at) VALUES (?,'Other','now','now')").bind(`b${index}`),
      env.DB.prepare("INSERT INTO telegram_notices (business_id,kind,due_at,updated_at) VALUES (?,'daily_report',?,'now')").bind(`b${index}`, iso(MIDNIGHT - MINUTE)),
    ]).flat());
    const waiting = () => env.DB.prepare("SELECT COUNT(*) AS n FROM telegram_notices WHERE due_at<=?").bind(iso(MIDNIGHT)).first<number>("n");
    await cron(MIDNIGHT);
    expect([await waiting(), sent.length]).toEqual([5, 0]);
    await cron(MIDNIGHT);
    expect([await waiting(), sent.length]).toEqual([0, 1]);

    const queries: string[] = [];
    const DB = { prepare: (sql: string) => { queries.push(sql); return env.DB.prepare(sql); } } as unknown as Env["DB"];
    await runDueReports({ ...env, DB }, new Date(MIDNIGHT), telegramClient(env));
    expect(queries).toHaveLength(1);
    const plan = await env.DB.prepare(`EXPLAIN QUERY PLAN ${queries[0]}`).bind("daily_report", iso(MIDNIGHT), 20).all<{ detail: string }>();
    expect(plan.results[0]!.detail).toContain("telegram_notices_due_idx");
    expect(JSON.stringify(plan.results)).not.toMatch(/TEMP B-TREE|SCAN/);
  });

  it("is due once on the night with no midnight, and follows the week days", async () => {
    // Friday 30 April 2027: Cairo goes from 23:59 to 01:00
    const night = Date.UTC(2027, 3, 29, 22);
    expect(nextDue(DEFAULT_REPORT, CAIRO, new Date(night - 12 * HOUR))).toBe(iso(night));
    expect(nextDue(DEFAULT_REPORT, CAIRO, new Date(night))).toBe(iso(night + 23 * HOUR));
    await arm(night - 12 * HOUR);
    for (let minute = -61; minute <= 61; minute += 1) await cron(night + minute * MINUTE);
    expect(sent.map(({ text }) => text)).toEqual(["مفيش طلبات متأكدة يوم الخميس 29/4."]);
    // October, back an hour: midnight comes once, an hour later in UTC
    expect(nextDue(DEFAULT_REPORT, CAIRO, new Date(Date.UTC(2027, 9, 28, 12)))).toBe("2027-10-28T22:00:00.000Z");
    // Thursday only: at midnight as it ends, at 9 in the morning on the day itself
    const thursday = { enabled: true, weekdays: 1 << 4 };
    expect(nextDue({ ...thursday, minute: 0 }, CAIRO, new Date(at(28, 12)))).toBe(iso(at(32, 0)));
    expect(nextDue({ ...thursday, minute: 540 }, CAIRO, new Date(at(28, 12)))).toBe(iso(at(31, 9)));
  });

  it("names the items sold out on the day and the day before, from the saved rows and pages", async () => {
    let change = 0;
    const mark = async (when: number, productId: string, soldOut = true) => {
      vi.setSystemTime(when);
      await setProductSoldOut(env.DB, { businessId: "nb", pageId: "np", productId, soldOut, now: new Date(when) });
      expect(await republishLivePage(env, { businessId: "nb", pageId: "np", actorId: "oi", idempotencyKey: `mark-${change += 1}` }, "sold-out-republish")).not.toBeNull();
    };
    await mark(at(29, 12), "latte");
    await mark(at(29, 13), "mocha");
    await mark(at(29, 14), "croissant");
    await mark(at(29, 15), "croissant", false);
    await mark(at(30, 12), "latte");
    await mark(at(30, 13), "croissant");
    await arm(at(30, 14));
    await cron(MIDNIGHT);
    const line = "أصناف خلصانة يومين ورا بعض أو أكتر (1):\nلاتيه";
    expect(sent[0]!.text).toBe(`مفيش طلبات متأكدة يوم الأربعاء 30/12.\n\n${line}`);
    // a morning report: the rows are gone with today's first mark, and the older pages are moved to R2
    await mark(at(31, 8), "mocha");
    await mark(at(31, 8, 10), "mocha", false);
    await mark(at(31, 8, 20), "mocha");
    await mark(at(31, 8, 30), "mocha", false);
    expect(await archiveOldSnapshots(env)).toBeGreaterThan(3);
    await arm(at(30, 12), { minute: 9 * 60 });
    await env.DB.prepare("UPDATE telegram_notices SET due_at=?").bind(iso(at(31, 9))).run();
    await cron(at(31, 9));
    expect(sent[1]!.text).toContain(line);
  });
});
