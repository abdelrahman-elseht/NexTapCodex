import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { DAILY_AI_CALLS } from "../../workers/phase1-foundation/src/bot/ai-limit";
import { announcementWords } from "../../workers/phase1-foundation/src/bot/announcement-texts";
import { buildBotDeps } from "../../workers/phase1-foundation/src/bot/bot-deps";
import { handleBotEvent } from "../../workers/phase1-foundation/src/bot/conversation";
import type { TelegramButton, TelegramClient } from "../../workers/phase1-foundation/src/bot/telegram-api";
import { botText, offerText } from "../../workers/phase1-foundation/src/bot/texts";
import type { BotEvent } from "../../workers/phase1-foundation/src/bot/updates";
import { at } from "../fixtures/order-sales-cafe";
import { questionsCafe, staff, type QuestionsCafe, type Sent } from "../fixtures/telegram-questions-cafe";
// Covers the café's daily limit of AI model calls through the bot's own dependencies (buildBotDeps) and the real OpenRouter adapter over a
// fake network: what still works after it, what is said, the café's day, calls at the same time, a broken counter and another café.

const NOON = at(30, 12), TODAY = "2026-12-30", { decision: DECISIONS, text: TEXTS } = DAILY_AI_CALLS;
/** No pattern reads these: only the model can. */
const WISH = "مبقاش عندنا موكا", SPLIT_WISH = "الموكا كده والكرواسون كده";

describe("Telegram bot's daily limit of AI calls", () => {
  let cafe: QuestionsCafe, env: Env, sent: Sent[], intent: string, parts: string[], asked: { decision: number; text: number }, logged: string[], statements: string[];

  beforeAll(async () => {
    cafe = await questionsCafe();
    expect((await app.request("/admin/businesses", { method: "POST", headers: staff, body: JSON.stringify({ businessId: "nc", name: "Other", imagePlanTier: "T3" }) }, cafe.env)).status).toBeLessThan(300);
    // an offer's items are picked from the menu on the page, which needs a section
    const page = (path: string, method: string, body: unknown) => app.request(`/admin/businesses/nb/pages/np${path}`, { method, headers: staff, body: JSON.stringify(body) }, cafe.env);
    const item = (id: string, en: string, ar: string) => ({ id, productCode: id, title: { en, ar }, options: [], priceMinor: 6_000, visible: true, priceVisible: true, categoryIds: ["menu"] });
    expect((await page("/catalog", "PUT", { expectedRevision: 2, categories: [{ id: "menu", title: { ar: "المنيو" } }],
      products: [item("latte", "Latte", "لاتيه"), item("mocha", "Iced mocha", "موكا مثلجة"), item("croissant", "Croissant", "كرواسون")] })).status).toBe(200);
    expect((await page("/catalog/publish", "POST", { expectedRevision: 3 })).status).toBe(200);
    expect((await page("/publish", "POST", { expectedDraftRevision: 1, operationId: "menu-publish", idempotencyKey: "menu-publish" })).status).toBeLessThan(300);
  });
  afterAll(async () => { await cafe.miniflare.dispose(); });
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOON);
    sent = []; intent = "sold out"; parts = []; asked = { decision: 0, text: 0 }; logged = []; statements = [];
    for (const level of ["log", "warn", "error"] as const) vi.spyOn(console, level).mockImplementation((line: string) => { logged.push(String(line)); });
    await cafe.env.DB.batch(["telegram_ai_usage", "telegram_bot_sessions", "catalog_sold_out", "bot_publish_queue"].map((table) => cafe.env.DB.prepare(`DELETE FROM ${table}`)));
    const DB = new Proxy(cafe.env.DB, { get: (target, name) => {
      const value = (target as unknown as Record<string | symbol, unknown>)[name];
      if (name === "prepare") return (sql: string) => { statements.push(sql); return target.prepare(sql); };
      return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
    } });
    env = { ...cafe.env, DB, OPENROUTER_API_KEY: "test-key", AI_MODELS_ENABLED: "true", OPENROUTER_API: { fetch: async (url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as { questions: Record<string, { instructions: string; criteria: Record<string, string> }> };
      if (!url.endsWith("/decisions")) { asked.text += 1; return Response.json({ choices: [{ message: { content: JSON.stringify({ parts }) } }], usage: {} }); }
      asked.decision += 1;
      const answers = Object.fromEntries(Object.entries(body.questions).map(([key, { criteria }]) => {
        const option = Object.keys(criteria).find((id) => [intent, "normal", "موكا"].some((label) => criteria[id]!.includes(label))) ?? Object.keys(criteria)[0]!;
        return [key, { type: "choice", choice: option, probabilities: { [option]: 0.97 }, confidence: 0.97 }];
      }));
      return Response.json({ answers, usage: {} });
    } } as unknown as NonNullable<Env["OPENROUTER_API"]> };
  });
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

  const telegram: TelegramClient = { sendMessage: async (_chat: string, text: string, buttons?: TelegramButton[][]) => { sent.push({ text, ...(buttons ? { buttons } : {}) }); },
    answerCallback: async () => undefined, downloadFile: async () => null };
  const send = (event: Record<string, unknown>) => handleBotEvent(buildBotDeps(env, { telegram }), { userId: "555", chatId: "555", ...event } as BotEvent);
  /** The replies to one typed message. */
  const say = async (text: string) => { const from = sent.length; await send({ kind: "text", text }); return sent.slice(from).map((message) => message.text); };
  const press = async (label: string) => {
    const button = sent.at(-1)!.buttons!.flat().find((entry) => entry.text === label)!, from = sent.length;
    await send({ kind: "button", callbackId: "cb", data: button.callbackData, messageId: 1 });
    return sent.slice(from).map((message) => message.text);
  };
  const used = (decision: number, text = 0) => cafe.env.DB.prepare("INSERT OR REPLACE INTO telegram_ai_usage (business_id,local_day,decision_calls,text_calls) VALUES ('nb',?,?,?)").bind(TODAY, decision, text).run();
  const row = (business = "nb") => cafe.env.DB.prepare("SELECT local_day AS day, decision_calls AS decision, text_calls AS text FROM telegram_ai_usage WHERE business_id=?").bind(business).first();
  const soldOut = () => cafe.env.DB.prepare("SELECT product_id FROM catalog_sold_out").all<{ product_id: string }>().then(({ results }) => results.map((entry) => entry.product_id));
  const limitLines = () => logged.filter((line) => line.includes("ai_limit_reached"));

  it("does a typed wish below and at the limit, and answers the one above it with the limit text and no call", async () => {
    await used(DECISIONS - 2);
    expect(await say(WISH)).not.toContain(botText.aiLimit);
    expect(await soldOut()).toEqual(["mocha"]);
    expect([asked.decision, await row(), limitLines()]).toEqual([1, { day: TODAY, decision: DECISIONS - 1, text: 0 }, []]);
    expect(statements.filter((sql) => sql.includes("telegram_ai_usage"))).toHaveLength(1);

    await cafe.env.DB.prepare("DELETE FROM catalog_sold_out").run();
    await say(WISH);
    expect(await soldOut()).toEqual(["mocha"]);
    expect(asked.decision).toBe(2);
    expect(limitLines()).toEqual([JSON.stringify({ event: "telegram.ai_limit_reached", businessId: "nb" })]);

    await cafe.env.DB.prepare("DELETE FROM catalog_sold_out").run();
    expect(await say(WISH)).toEqual([botText.aiLimit]);
    expect(await say(WISH)).toEqual([botText.aiLimit]);
    expect([asked.decision, await soldOut(), limitLines().length]).toEqual([2, [], 1]);
  });

  it("still does patterns, buttons and figures after the limit, and counts nothing for them", async () => {
    await used(DECISIONS, TEXTS);
    await say("الكرواسون خلص");
    expect(await soldOut()).toEqual(["croissant"]);
    await press(botText.buttons.undo);
    expect(await soldOut()).toEqual([]);
    expect((await say("بعنا بكام النهارده"))[0]).toContain("النهارده");
    expect(JSON.stringify(sent)).not.toContain(botText.aiLimit);
    expect([asked, await row()]).toEqual([{ decision: 0, text: 0 }, { day: TODAY, decision: DECISIONS, text: TEXTS }]);
    expect(statements.filter((sql) => sql.includes("telegram_ai_usage"))).toEqual([]);
  });

  it("goes on with questions and buttons where a step would have asked the model", async () => {
    await used(DECISIONS, TEXTS);
    expect(await say("الموكاا خلصت")).toEqual([botText.whichItem]);
    expect(await say("اشتري البن بلبن وخد المخبوز هدية")).toEqual([offerText.whichBought]);
    await say("إلغاء");
    // the announcement's guard and its other language
    await say("نزل إعلان: عندنا ماتش بكره");
    expect((await press(announcementWords.untilRemoved))[0]).toContain(announcementWords.missing("en"));
    expect(JSON.stringify(sent)).not.toContain(botText.aiLimit);
    expect(asked).toEqual({ decision: 0, text: 0 });
  });

  it("says it once for a message of several requests", async () => {
    await used(DECISIONS - 1);
    intent = "more than one"; parts = ["حاجة غريبة", "حاجة تانية", "الكرواسون خلص"];
    expect((await say(SPLIT_WISH)).filter((text) => text === botText.aiLimit)).toHaveLength(1);
    expect(await soldOut()).toEqual(["croissant"]);
    expect(asked).toEqual({ decision: 1, text: 1 });
  });

  it("asks for one request at a time when only the text calls are used up", async () => {
    await used(5, TEXTS);
    intent = "more than one";
    expect(await say(SPLIT_WISH)).toEqual([botText.sendOneByOne]);
    expect([asked, limitLines()]).toEqual([{ decision: 1, text: 0 }, []]);
  });

  it("starts again at the café's own midnight", async () => {
    await used(DECISIONS, TEXTS);
    vi.setSystemTime(at(30, 23, 59));
    expect(await say(WISH)).toEqual([botText.aiLimit]);
    vi.setSystemTime(at(31, 0, 1));
    await say(WISH);
    expect([await soldOut(), await row()]).toEqual([["mocha"], { day: "2026-12-31", decision: 1, text: 0 }]);
  });

  it("counts two messages at once as two, and lets only one of them have the last call", async () => {
    await used(DECISIONS - 1);
    await Promise.all([say(WISH), say(WISH)]);
    expect([asked.decision, await row()]).toEqual([1, { day: TODAY, decision: DECISIONS + 1, text: 0 }]);
    expect(sent.filter((message) => message.text === botText.aiLimit)).toHaveLength(1);
    expect(limitLines()).toHaveLength(1);
  });

  it("lets the call go on when the counter fails, and logs it", async () => {
    await cafe.env.DB.prepare("ALTER TABLE telegram_ai_usage RENAME TO telegram_ai_usage_gone").run();
    try { await say(WISH); } finally { await cafe.env.DB.prepare("ALTER TABLE telegram_ai_usage_gone RENAME TO telegram_ai_usage").run(); }
    expect([asked.decision, await soldOut()]).toEqual([1, ["mocha"]]);
    expect(logged.filter((line) => line.includes("telegram.ai_count_failed"))).toHaveLength(1);
  });

  it("keeps each café's calls apart", async () => {
    await used(DECISIONS);
    const person = { businessId: "nc", pageId: "none", membershipId: "m", membershipKind: "owner" as const, chatId: "777", timeZone: null, actor: { identityId: "i", issuer: "i", subject: "s", email: "e@example.test" } };
    await buildBotDeps(env, { telegram }).handleCommand!(person, { kind: "text", userId: "777", chatId: "777", text: WISH });
    expect([asked.decision, await row("nc"), await row()]).toEqual([1, { day: TODAY, decision: 1, text: 0 }, { day: TODAY, decision: DECISIONS, text: 0 }]);
  });
});
