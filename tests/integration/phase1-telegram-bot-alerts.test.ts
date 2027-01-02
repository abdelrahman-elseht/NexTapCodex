import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFile } from "node:fs/promises";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { closeLink, consumeLinkCode, createLinkCode } from "../../workers/phase1-foundation/src/bot/links";
import { runDueNotices } from "../../workers/phase1-foundation/src/bot/notice-run";
import { nextEnding, nextMorning, readNotice, saveNotice, type NoticeKind } from "../../workers/phase1-foundation/src/bot/notices";
import { telegramClient } from "../../workers/phase1-foundation/src/bot/telegram-api";
import { botText } from "../../workers/phase1-foundation/src/bot/texts";
import { BOT_PUBLISH_CRON } from "../../workers/phase1-foundation/src/cron-schedules";
import { processScheduledWork } from "../../workers/phase1-foundation/src/scheduled-work";
import { at, CAIRO } from "../fixtures/order-sales-cafe";
import { questionsCafe, type QuestionsCafe } from "../fixtures/telegram-questions-cafe";
// Covers two alerts of the Telegram bot through the once-a-minute cron and the real Telegram client: orders still stopped
// (due from the stop itself, by the owner app's route and by message) and what ends tomorrow; one message a day, by day only,
// each once. Every offer is made up. 30 December 2026 is a Wednesday.

const HALF_HOUR = 30 * 60_000;
const OPEN = "▶️ رجّع الطلبات";
const ENDS = "⏳ بيخلص بكرة، يوم الخميس 31/12:";
const DEAL = { id: "d1", kind: "order_off", on: true, pct: 10, to: "2026-12-31" };
const DEAL_LINE = "• خصم 10% على الطلب: آخر يوم بكرة";

describe("Telegram bot alerts", () => {
  let cafe: QuestionsCafe, env: Env, telegram: () => Response, logged: string[];
  let sent: Array<{ text: string; reply_markup?: { inline_keyboard: Array<Array<{ text: string; callback_data: string }>> } }>;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: at(28, 12) });
    cafe = await questionsCafe(); env = cafe.env;
    sent = []; logged = []; telegram = () => Response.json({ ok: true, result: {} });
    vi.spyOn(console, "error").mockImplementation((line: string) => { logged.push(String(line)); });
    env.TELEGRAM_BOT_TOKEN = "123456:secret-token";
    env.TELEGRAM_API = { fetch: async (_url: string, init?: RequestInit) => { sent.push(JSON.parse(String(init?.body))); return telegram(); } } as unknown as NonNullable<Env["TELEGRAM_API"]>;
  });
  afterEach(async () => {
    vi.restoreAllMocks(); vi.useRealTimers();
    expect(JSON.stringify(logged)).not.toContain("secret-token");
    expect([cafe.decisionCalls.length, cafe.state.textCalls]).toEqual([0, 0]);
    await cafe.miniflare.dispose();
  });

  const iso = (when: number) => new Date(when).toISOString();
  const cron = async (when: number) => { vi.setSystemTime(when); await processScheduledWork(env, when, BOT_PUBLISH_CRON); };
  const due = async (kind: NoticeKind = "orders_stopped") => (await readNotice(env.DB, "nb", kind))?.dueAt;
  const turn = (kind: NoticeKind, enabled: boolean, when: number) => saveNotice(env.DB, { businessId: "nb", kind, settings: { enabled, minute: 0, weekdays: 127 }, timeZone: CAIRO, now: new Date(when) });
  const inApp = async (when: number, body: Record<string, string>) => { vi.setSystemTime(when); await cafe.orderStopsInApp(body); };
  const stop = (when: number, type = "all", duration = "until_on") => inApp(when, { action: "stop", type, duration });
  const resume = (when: number, type = "all") => inApp(when, { action: "resume", type });
  const deals = (...list: unknown[]) => cafe.setPublished("$.profile.orderDeals", list);
  const link = async (now: Date) => {
    const { code } = await createLinkCode(env.DB, { businessId: "nb", membershipId: "om", pageId: "np", createdBy: "oi", now });
    expect(await consumeLinkCode(env.DB, { code, telegramUserId: "555", chatId: "555", now })).toMatchObject({ ok: true });
  };

  // orders still stopped
  it("tells after 3 hours, once that day and again the next, with a button that opens them after a yes", async () => {
    await stop(at(30, 13));
    expect(await due()).toBe(iso(at(30, 16)));
    await cron(at(30, 15, 59));
    expect(sent).toHaveLength(0);
    for (const minute of [0, 1, 2, 60]) await cron(at(30, 16, minute));
    expect(sent.map(({ text }) => text)).toEqual(["⏸ لسه واقف: كل الطلبات، من النهارده الساعة 1 م. ومش هيرجع غير لما تفتحه."]);
    expect(sent[0]!.reply_markup!.inline_keyboard).toEqual([[{ text: OPEN, callback_data: "o:open:all" }]]);
    for (const when of [at(31, 9, 59), at(31, 10), at(31, 20)]) await cron(when);
    expect(sent.map(({ text }) => text).slice(1)).toEqual(["⏸ لسه واقف: كل الطلبات، من امبارح الساعة 1 م. ومش هيرجع غير لما تفتحه."]);
    cafe.sent.push({ text: "alert", buttons: [[{ text: OPEN, callbackData: "o:open:all" }]] });
    await cafe.press(OPEN);
    expect(cafe.last()).toContain("أفتح؟");
    expect(await due()).toBe(iso(at(32, 10)));
    await cafe.press(botText.buttons.yes);
    expect(cafe.last()).toContain("تمام، رجّعت");
    expect(await due()).toBeNull();
    await cron(at(32, 10));
    expect(sent).toHaveLength(2);
  });

  it("is due the same way from a stop by message, and names what is stopped and since when", async () => {
    vi.setSystemTime(at(30, 11));
    await cafe.say("وقف الدليفري لحد ما أفتحها");
    await cafe.press(botText.buttons.yes);
    expect(await due()).toBe(iso(at(30, 14)));
    await stop(at(30, 11, 30), "pickup");
    await stop(at(30, 12), "dine_in", "today");
    expect(await due()).toBe(iso(at(30, 14)));
    await cron(at(30, 14, 30));
    expect(sent[0]!.text).toBe("⏸ لسه واقف: الدليفري، من النهارده الساعة 11 ص. ومش هيرجع غير لما تفتحه.\n⏸ لسه واقف: الاستلام، من النهارده الساعة 11:30 ص. ومش هيرجع غير لما تفتحه.");
    await resume(at(30, 15), "delivery");
    await cron(at(30, 15, 1));
    expect(sent).toHaveLength(1);
    await cron(at(31, 10));
    expect(sent[1]!.reply_markup!.inline_keyboard[0]![0]!.callback_data).toBe("o:open:pickup");
  });

  it("says nothing about a stop that ends by itself, one turned on in time, or at night", async () => {
    for (const duration of ["30_minutes", "today"]) { await stop(at(29, 11), "all", duration); expect(await due()).toBeNull(); }
    await stop(at(29, 12));
    await resume(at(29, 14));
    expect(await due()).toBeNull();
    await cron(at(29, 15));
    // the row still says due, and the stop is read again
    await stop(at(29, 15, 30));
    await env.DB.prepare("UPDATE page_order_stops SET stops_json='{}'").run();
    await cron(at(29, 18, 30));
    expect([sent.length, await due()]).toEqual([0, null]);
    await stop(at(29, 19));
    for (const when of [at(29, 22), at(30, 3), at(30, 9, 59)]) await cron(when);
    expect([sent.length, await due()]).toEqual([0, iso(at(30, 10))]);
    await cron(at(30, 10));
    expect(sent).toHaveLength(1);
  });

  it("stays off while it is off, and turning it on finds the stop there is", async () => {
    await turn("orders_stopped", false, at(30, 10));
    await stop(at(30, 11));
    expect(await due()).toBeNull();
    await turn("orders_stopped", true, at(30, 12));
    expect(await due()).toBe(iso(at(30, 14)));
    await turn("orders_stopped", false, at(30, 13));
    await cron(at(30, 14));
    expect([sent.length, await due()]).toEqual([0, null]);
  });

  it("writes nothing for a business with no linked person, and starts when one links", async () => {
    await env.DB.prepare("DELETE FROM telegram_bot_links").run();
    await stop(at(30, 11));
    expect(await readNotice(env.DB, "nb", "orders_stopped")).toBeNull();
    await link(new Date(at(30, 12)));
    expect(await due()).toBe(iso(at(30, 14)));
  });

  it("adds exactly one statement to the batch that stops or resumes", async () => {
    const batches: number[] = [], real = env.DB;
    env.DB = { prepare: (sql: string) => real.prepare(sql), batch: (statements: Parameters<Env["DB"]["batch"]>[0]) => { batches.push(statements.length); return real.batch(statements); } } as unknown as Env["DB"];
    await stop(at(30, 11));
    await resume(at(30, 12));
    env.DB = real;
    // the stops, the history row, the page's queue row, and this alert's due time
    expect(batches.filter((size) => size >= 3)).toEqual([4, 4]);
  });

  // what ends tomorrow
  it("looks at 6 in the evening and lists checkout offers, item offers and special menus", async () => {
    await cafe.setPublished("$.catalog.categories", [{ id: "menu", title: { ar: "المنيو" } }]);
    for (const index of [0, 1, 2]) await cafe.setPublished(`$.catalog.products[${index}].categoryIds`, ["menu"]);
    await cafe.setPublished("$.catalog.products[2].visible", false);
    const menu = (id: string, ar: string, extra: object) => ({ id, name: { ar }, hours: [[0, 0]], only: true, ...extra });
    await cafe.setPublished("$.catalog.menuTimes", [menu("a", "رمضان", { from: "2026-12-01", to: "2026-12-31" }), menu("b", "يوم واحد", { from: "2026-12-31", to: "2026-12-31" }),
      menu("c", "كل خميس", { days: [4], from: "2026-12-01", to: "2027-01-03", hours: [[1200, 120]] }), menu("e", "لسه", { from: "2026-12-01", to: "2027-01-01" })]);
    await deals(DEAL, { ...DEAL, id: "off", on: false }, { ...DEAL, id: "late", to: "2027-01-01" }, { ...DEAL, id: "day", from: "2026-12-31" }, { ...DEAL, id: "friday", days: [5], to: "2026-12-31" });
    const offers: Array<[string, number, number, string, string]> = [["five", at(20, 9), at(31, 17), "latte", "active"], ["midnight", at(20, 9), at(32, 0), "mocha", "active"],
      ["today", at(20, 9), at(31, 0), "mocha", "active"], ["short", at(30, 17), at(31, 17), "latte", "active"], ["hidden", at(20, 9), at(31, 17), "croissant", "active"],
      ["stopped", at(20, 9), at(31, 17), "latte", "completed"], ["waiting", at(31, 9), at(31, 17), "latte", "scheduled"], ["unpublished", at(20, 9), at(31, 17), "latte", "active"]];
    await env.DB.batch(offers.map(([id, starts, ends, item, state]) => env.DB.prepare(`INSERT INTO page_schedules
      (id,page_id,schedule_kind,state,timezone,starts_at_utc,ends_at_utc,draft_json,published_json,created_at,updated_at) VALUES (?,'np','offer',?,'Africa/Cairo',?,?,'{}',?,'now','now')`)
      .bind(id, state, iso(starts), iso(ends), JSON.stringify({ productIds: [item], discount: { type: "percent", value: 20 } }))));
    await cafe.setPublished("$.scheduleEffects", offers.filter(([id]) => id !== "unpublished").map(([id, , ends]) => ({ id, endsAtUtc: iso(ends) })));
    await turn("offer_ending", true, at(30, 12));
    expect(await due("offer_ending")).toBe(iso(at(30, 18)));
    await cron(at(30, 17, 59));
    expect(sent).toHaveLength(0);
    await cron(at(30, 18));
    expect(sent.map(({ text }) => text)).toEqual([[ENDS, DEAL_LINE, "• عرض \"لاتيه\": بكرة الساعة 5 م", "• عرض \"موكا مثلجة\": آخر يوم بكرة",
      "• منيو خاص \"رمضان\": آخر يوم بكرة", "• منيو خاص \"كل خميس\": آخر يوم بكرة، لحد الساعة 2 ص بعد نص الليل"].join("\n")]);
    expect(sent[0]!.reply_markup!.inline_keyboard.map(([button]) => [button!.text, button!.callback_data.replace(/:[a-z0-9]{7}:/, ":*:")])).toEqual([["⏩ مدّد: خصم 10% على الطلب", "e:d:*:20261231"], ["⏩ مدّد: لاتيه", "e:o:*:20261231"],
      ["⏩ مدّد: موكا مثلجة", "e:o:*:20261231"], ["⏩ مدّد: رمضان", "e:m:*:20261231"], ["⏩ مدّد: كل خميس", "e:m:*:20270103"]]);
    expect(await due("offer_ending")).toBe(iso(at(31, 18)));
  });

  it("names five and counts the rest, and sends nothing when nothing ends", async () => {
    await deals(...[1, 2, 3, 4, 5, 6, 7].map((id) => ({ ...DEAL, id: `d${id}`, name: `عرض ${id}`, from: "2026-12-30" })));
    await turn("offer_ending", true, at(30, 12));
    await cron(at(30, 18));
    expect(sent[0]!.text.split("\n")).toHaveLength(7);
    expect(sent[0]!.text).toContain("• عرض 5: خصم 10% على الطلب: آخر يوم بكرة\nوكمان 2.");
    expect(sent[0]!.reply_markup!.inline_keyboard).toHaveLength(5);
    await cron(at(31, 18));
    expect([sent.length, await due("offer_ending")]).toEqual([1, iso(at(32, 18))]);
  });

  it("waits for the evening when the run comes a day late, and stays off while it is off", async () => {
    await deals({ ...DEAL, to: "2027-01-01" });
    await turn("offer_ending", true, at(30, 12));
    await cron(at(31, 11));
    expect([sent.length, await due("offer_ending")]).toEqual([0, iso(at(31, 18))]);
    await turn("offer_ending", false, at(31, 12));
    await cron(at(31, 18));
    expect([sent.length, await due("offer_ending")]).toEqual([0, null]);
  });

  // one message a day
  it("says both together, in the evening or when the stop is told first", async () => {
    await deals(DEAL);
    await turn("offer_ending", true, at(30, 12));
    await stop(at(30, 15));
    await cron(at(30, 18));
    const both = (hour: string) => [`⏸ لسه واقف: كل الطلبات، من النهارده الساعة ${hour}. ومش هيرجع غير لما تفتحه.`, "", ENDS, DEAL_LINE].join("\n");
    expect(sent.map(({ text }) => text)).toEqual([both("3 م")]);
    sent = [];
    await env.DB.prepare("UPDATE telegram_notices SET last_day=NULL").run();
    await turn("offer_ending", true, at(30, 9));
    await resume(at(30, 9));
    await stop(at(30, 10));
    for (let minute = 0; minute <= 6 * 60; minute += 30) await cron(at(30, 13, minute));
    expect(sent.map(({ text }) => text)).toEqual([both("10 ص")]);
  });

  it("keeps a stop that is 3 hours old after the evening message for the next morning", async () => {
    await deals(DEAL);
    await turn("offer_ending", true, at(30, 12));
    await stop(at(30, 16));
    await cron(at(30, 18));
    await cron(at(30, 19));
    expect(sent.map(({ text }) => text)).toEqual([[ENDS, DEAL_LINE].join("\n")]);
    await cron(at(31, 10));
    expect(sent[1]!.text).toContain("من امبارح الساعة 4 م");
  });

  it("sends once when runs overlap, tries again only after a clear refusal, and never after an unknown result", async () => {
    await deals(DEAL);
    const arm = async () => { await env.DB.prepare("UPDATE telegram_notices SET last_day=NULL, attempts=0").run(); await turn("offer_ending", true, at(30, 12)); await resume(at(30, 12)); await stop(at(30, 15)); sent = []; };
    const evening = async () => { for (let minute = 0; minute < 15; minute += 1) await cron(at(30, 18, minute)); return sent.length; };
    await arm();
    vi.setSystemTime(at(30, 18));
    await Promise.all([1, 2, 3].map(() => processScheduledWork(env, at(30, 18), BOT_PUBLISH_CRON)));
    expect(sent).toHaveLength(1);
    await arm();
    telegram = () => new Response("no", { status: 429 });
    expect(await evening()).toBe(3);
    expect(new Set(sent.map(({ text }) => text)).size).toBe(1);
    await arm();
    telegram = () => new Response("", { status: 502 });
    expect(await evening()).toBe(1);
    expect(logged.map((line) => JSON.parse(line).reason)).toEqual(["refused", "refused", "refused", "unknown"]);
  });

  it("tries again when the page could not be read", async () => {
    await deals(DEAL);
    await turn("offer_ending", true, at(30, 12));
    await env.DB.prepare("ALTER TABLE page_schedules RENAME TO away").run();
    await cron(at(30, 18));
    await env.DB.prepare("ALTER TABLE away RENAME TO page_schedules").run();
    expect(sent).toHaveLength(0);
    await cron(at(30, 18, 3));
    expect(sent).toHaveLength(1);
  });

  it("sends nothing without the permission, the plan or the link", async () => {
    await deals(DEAL);
    await stop(at(30, 11));
    const run = async (...sql: string[]) => { for (const statement of sql) await env.DB.prepare(statement).run(); await turn("offer_ending", true, at(30, 12)); await turn("orders_stopped", true, at(30, 12)); await cron(at(30, 18)); return sent.length; };
    expect(await run("UPDATE owner_memberships SET membership_kind='staff' WHERE id='om'")).toBe(0);
    expect(await run("UPDATE owner_memberships SET membership_kind='owner' WHERE id='om'", "UPDATE businesses SET plan_pro=0 WHERE id='nb'")).toBe(0);
    expect(await run("UPDATE businesses SET plan_pro=1 WHERE id='nb'", "UPDATE owner_memberships SET active=0 WHERE id='om'")).toBe(0);
    await run("UPDATE owner_memberships SET active=1 WHERE id='om'", "DELETE FROM telegram_bot_links");
    expect([sent.length, await due(), await due("offer_ending")]).toEqual([0, null, null]);
  });

  it("starts with the link, stops when it closes, and keeps the person's switches for the next link", async () => {
    await stop(at(29, 11));
    await link(new Date(at(29, 12)));
    expect([await due(), await due("offer_ending")]).toEqual([iso(at(29, 14)), iso(at(29, 18))]);
    await turn("offer_ending", false, at(29, 12));
    await closeLink(env.DB, { businessId: "nb", actorId: "oi", reason: "person_revoked", now: new Date(at(29, 13)) });
    await cron(at(29, 18));
    expect([sent.length, await due(), await due("offer_ending")]).toEqual([0, null, null]);
    await link(new Date(at(30, 12)));
    expect(await readNotice(env.DB, "nb", "offer_ending")).toMatchObject({ enabled: false, dueAt: null });
    expect(await due()).toBe(iso(at(29, 14)));
    await turn("orders_stopped", false, at(30, 12));
    await link(new Date(at(30, 13)));
    expect(await readNotice(env.DB, "nb", "orders_stopped")).toMatchObject({ enabled: false, dueAt: null });
  });

  it("reaches the cafés linked before the migration", async () => {
    await stop(at(30, 11));
    await env.DB.prepare("DELETE FROM telegram_notices").run();
    const sql = (await readFile("infra/cloudflare/d1/migrations/0065_telegram_notices.sql", "utf8")).replace(/^\s*--.*$/gm, "");
    await env.DB.prepare(sql.slice(sql.indexOf("INSERT INTO telegram_notices"), sql.lastIndexOf(";"))).run();
    await cron(at(30, 12));
    expect([await due(), await due("offer_ending"), await due("daily_report"), sent.length]).toEqual([iso(at(30, 14)), iso(at(30, 18)), iso(at(31, 0)), 0]);
  });

  it("keeps the café's hours when the clock changes", async () => {
    // Cairo goes an hour ahead as Friday 30 April 2027 starts, and back as Friday 29 October does
    expect([nextEnding(CAIRO, new Date("2027-04-29T12:00:00Z")), nextEnding(CAIRO, new Date("2027-04-29T16:00:00Z"))]).toEqual(["2027-04-29T16:00:00.000Z", "2027-04-30T15:00:00.000Z"]);
    expect([nextMorning(CAIRO, new Date("2027-04-29T12:00:00Z")), nextMorning(CAIRO, new Date("2027-10-28T12:00:00Z"))]).toEqual(["2027-04-30T07:00:00.000Z", "2027-10-29T08:00:00.000Z"]);
    await deals({ ...DEAL, to: "2027-04-30" });
    await turn("offer_ending", true, Date.parse("2027-04-29T12:00:00Z"));
    await stop(Date.parse("2027-04-29T18:30:00Z"));
    for (let when = Date.parse("2027-04-29T15:00:00Z"); when <= Date.parse("2027-04-30T20:00:00Z"); when += HALF_HOUR) await cron(when);
    expect(sent.map(({ text }) => text)).toEqual(["⏳ بيخلص بكرة، يوم الجمعة 30/4:\n" + DEAL_LINE, "⏸ لسه واقف: كل الطلبات، من امبارح الساعة 8:30 م. ومش هيرجع غير لما تفتحه."]);
  });

  it("asks one indexed query for every kind in a quiet minute", async () => {
    await link(new Date(at(30, 12)));
    await stop(at(30, 12));
    const queries: string[] = [];
    const DB = { prepare: (sql: string) => { queries.push(sql); return env.DB.prepare(sql); } } as unknown as Env["DB"];
    await runDueNotices({ ...env, DB }, new Date(at(30, 13)), telegramClient(env));
    expect(queries).toHaveLength(1);
  });
});
