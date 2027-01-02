import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { DAILY_AI_CALLS } from "../../workers/phase1-foundation/src/bot/ai-limit";
import { runDueNotices } from "../../workers/phase1-foundation/src/bot/notice-run";
import { DEFAULT_REPORT, saveNotice } from "../../workers/phase1-foundation/src/bot/notices";
import { telegramClient } from "../../workers/phase1-foundation/src/bot/telegram-api";
import { orderBook, type OrderBook } from "../../workers/phase1-foundation/src/domain/order-book";
import type { ReportPageAnswer } from "../../workers/phase1-foundation/src/domain/report-page";
import { at, CAIRO, order, type Line } from "../fixtures/order-sales-cafe";
import { signedInitData } from "../fixtures/telegram-init-data";
import { latte, mocha, questionsCafe, type QuestionsCafe } from "../fixtures/telegram-questions-cafe";
// Covers the report's night ideas through the run that sends the daily report, a made-up model and the report page's route: one
// call a night, nothing about a guest in it, and a report that is sent whatever the model or KV does. Every order is made up.

const MIDNIGHT = at(31, 0), MINUTE = 60_000, TOKEN = "123456:secret-token", NAME = "Mona Guest", PHONE = "01012345678", DAY = "2026-12-30", KEY = "report-ideas:v1:np";
const GOOD = { do_en: "Tonight from 8 to 10 PM, receive orders on a second phone too.", do_ar: "الليلة من 8 إلى 10 مساءً، استقبل الطلبات على هاتف ثانٍ أيضًا.", action: "add_phone", facts: ["f1"] };
const IDEA = { area: "lost", en: GOOD.do_en, ar: GOOD.do_ar, action: { kind: "add_phone" }, why: { en: "2 orders were lost from 8 to 10 PM, worth EGP 155.", ar: "ضاع طلبان من 8 إلى 10 مساءً، قيمتهما 155 ج.م." } };

describe("Telegram report: the night's ideas", () => {
  let cafe: QuestionsCafe, env: Env, logged: string[], orders: number, events: string[], asked: string[], model: () => Response | Promise<Response>;
  const answer = (content: unknown) => () => Response.json({ provider: "Test", usage: { prompt_tokens: 1, completion_tokens: 1, cost: 0.0001 }, choices: [{ message: { content: typeof content === "string" ? content : JSON.stringify(content) } }] });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: at(28, 12) });
    cafe = await questionsCafe(); env = cafe.env;
    logged = []; orders = 0; events = []; asked = []; model = answer({ ideas: [GOOD] });
    for (const level of ["error", "log"] as const) vi.spyOn(console, level).mockImplementation((...line: unknown[]) => { logged.push(line.join()); });
    Object.assign(env, { TELEGRAM_BOT_TOKEN: TOKEN, OPENROUTER_API_KEY: "test-key", AI_MODELS_ENABLED: "true",
      TELEGRAM_API: { fetch: async () => { events.push("sent"); return Response.json({ ok: true, result: {} }); } },
      OPENROUTER_API: { fetch: async (_url: string, init: RequestInit) => { events.push("asked"); asked.push(String(init.body)); return model(); } } });
  });
  afterEach(async () => {
    vi.restoreAllMocks(); vi.useRealTimers();
    expect(logged.join()).not.toMatch(/Mona|010123|secret-token|test-key|second phone/);
    await cafe.miniflare.dispose();
  });

  const place = async (when: number, lines: Line[], result: "done" | "cancel" | "wait") => {
    const book = orderBook(env, "np") as unknown as OrderBook, id = `idea-${orders += 1}`;
    expect((await book.guard({ table: `t${orders}`, device: id, orderId: id, now: when, timeZone: CAIRO, limits: { tableWaitingMax: 9, phoneGapMinutes: 0 }, record: order(lines, { customerName: NAME, phone: PHONE, note: "ring the bell" }) })).ok).toBe(true);
    if (result === "done") await book.mark(id, "done", "Mona", when + MINUTE);
    if (result === "cancel") await book.cancel(id, when + MINUTE);
  };
  const badDay = async () => { await place(at(30, 13), [latte()], "done"); await place(at(30, 20), [latte()], "cancel"); await place(at(30, 21), [mocha()], "wait"); };
  const night = async (on = env, ideasMs?: number, when = MIDNIGHT) => {
    vi.setSystemTime(when - 12 * 60 * MINUTE);
    await saveNotice(env.DB, { businessId: "nb", kind: "daily_report", settings: DEFAULT_REPORT, timeZone: CAIRO, now: new Date() });
    vi.setSystemTime(when);
    return runDueNotices(on, new Date(when), telegramClient(on), ideasMs);
  };
  const open = async (on = env) => {
    const now = at(31, 9); vi.setSystemTime(now);
    const body = JSON.stringify({ initData: signedInitData(TOKEN, { at: now, user: JSON.stringify({ id: 555, first_name: "Owner" }) }) });
    const response = await app.request("/telegram/report", { method: "POST", headers: { "content-type": "application/json", "content-length": String(body.length) }, body }, on);
    expect(response.status).toBe(200);
    return await response.json() as ReportPageAnswer;
  };
  const kept = () => env.LOOKUP_CACHE.get<{ days: Record<string, unknown> }>(KEY, "json");
  const failures = () => logged.filter((line) => line.includes("report_ideas_failed")).map((line) => (JSON.parse(line) as { reason: string }).reason);

  it("asks once, after the report is sent, with no guest and no money in it, and the page shows the ideas", async () => {
    await badDay();
    expect(await night()).toBe(1);
    expect(events).toEqual(["sent", "asked"]);
    for (const secret of [NAME, "Mona", PHONE, "ring the bell", "EGP", "155"]) expect(asked[0]).not.toContain(secret);
    expect(asked[0]).toContain("2 orders lost from 8 to 10 PM: 1 cancelled, 1 never answered");
    expect((await open()).ideas).toEqual({ [DAY]: [IDEA] });
    expect(await env.DB.prepare("SELECT text_calls FROM telegram_ai_usage WHERE business_id='nb'").first("text_calls")).toBe(1);
    expect(logged.filter((line) => line.includes("ai.usage")).map((line) => JSON.parse(line) as object)).toEqual([expect.objectContaining({ businessId: "nb", purpose: "bot.report_ideas" })]);
    // the same day's report once more: its ideas are kept
    expect(await night()).toBe(1);
    expect(events).toEqual(["sent", "asked", "sent"]);
  });

  it("keeps an empty list when every idea is refused, and does not ask again", async () => {
    await badDay();
    model = answer({ ideas: [{ ...GOOD, do_en: "Tonight from 7 to 10 PM, receive orders on a second phone too." }] });
    await night(); await night();
    expect(events).toEqual(["sent", "asked", "sent"]);
    expect(await kept()).toEqual({ days: { [DAY]: [] } });
    expect(await open()).not.toHaveProperty("ideas");
    expect(logged.filter((line) => line.includes("report_ideas_refused")).map((line) => JSON.parse(line) as object)).toEqual([{ code: "report_ideas_refused", reasons: ["number"], businessId: "nb" }]);
  });

  it.each<[string, () => Response | Promise<Response>, string]>([
    ["refuses", () => Response.json({ error: { message: "no" } }, { status: 400 }), "model"],
    ["answers no JSON", answer("sorry"), "unreadable"],
    ["never answers", () => new Promise<Response>(() => undefined), "timeout"],
  ])("sends the report when the model %s", async (_what, broken, reason) => {
    await badDay();
    model = broken;
    expect(await night(env, 1_500)).toBe(1);
    expect([events, failures(), await kept()]).toEqual([["sent", "asked"], [reason], null]);
    expect(await open()).not.toHaveProperty("ideas");
  });

  it("sends the report and asks nothing when KV cannot be read, and the page shows the rest", async () => {
    await badDay();
    const broken = { ...env, LOOKUP_CACHE: { get: async () => { throw new Error(PHONE); }, put: async () => { throw new Error(PHONE); } } } as unknown as Env;
    expect(await night(broken)).toBe(1);
    expect([events, failures()]).toEqual([["sent"], ["not_made"]]);
    const page = await open(broken);
    expect([page.times.days.length, "ideas" in page]).toEqual([1, false]);
  });

  it("asks nothing with the models off, no call left, no order, a day with nothing to act on, or no right to the report", async () => {
    const run = async (on = env) => { events.length = 0; await night(on); return events.join(); };
    expect(await run()).toBe("sent");                                        // no order at all
    expect(await kept()).toBeNull();
    await place(at(30, 13), [latte()], "done");
    expect(await run()).toBe("sent");                                        // one good order
    expect(await kept()).toEqual({ days: { [DAY]: [] } });
    await env.LOOKUP_CACHE.delete(KEY);
    await badDay();
    expect(await run({ ...env, AI_MODELS_ENABLED: "false" })).toBe("sent");
    await env.DB.prepare("INSERT INTO telegram_ai_usage (business_id,local_day,decision_calls,text_calls) VALUES ('nb','2026-12-31',0,?)").bind(DAILY_AI_CALLS.text).run();
    expect(await run()).toBe("sent");
    expect(failures()).toEqual(["model"]);
    await env.DB.prepare("DELETE FROM telegram_ai_usage").run();
    await env.DB.prepare("UPDATE businesses SET plan_pro=0 WHERE id='nb'").run();
    expect(await run()).toBe("");
  });

  it("keeps the last 14 days in one value, and leaves out a part that is damaged or about an item that is gone", async () => {
    await badDay();
    const offer = { ...IDEA, area: "sales", action: { kind: "offer", items: ["latte", "gone"] } };
    await env.LOOKUP_CACHE.put(KEY, JSON.stringify({ days: { "2026-12-16": [IDEA], "2026-12-17": [IDEA], "2026-12-28": [IDEA, { ...IDEA, area: "other" }, { ...IDEA, action: { kind: "link", url: "x" } }], "2026-12-29": [offer], x: [IDEA] } }));
    await night();
    expect(Object.keys((await kept())!.days)).toEqual(["2026-12-17", "2026-12-28", "2026-12-29", DAY]);
    expect((await open()).ideas).toEqual({ "2026-12-28": [IDEA], [DAY]: [IDEA] });
    for (const damaged of ["{", "[]", JSON.stringify({ days: 5 })]) {
      await env.LOOKUP_CACHE.put(KEY, damaged);
      expect(await open()).not.toHaveProperty("ideas");
    }
  });
});
