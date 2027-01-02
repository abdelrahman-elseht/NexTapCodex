import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import type { BotEvent } from "../../workers/phase1-foundation/src/bot/updates";
import { turnWait } from "../../workers/phase1-foundation/src/bot/turns";
import { specialText } from "../../workers/phase1-foundation/src/bot/special-menu-texts";
import { botText } from "../../workers/phase1-foundation/src/bot/texts";
import { botDepsFactory } from "../../workers/phase1-foundation/src/routes/telegram-webhook";
import { getCatalog, saveCatalog } from "../../workers/phase1-foundation/src/domain/catalog";
import { questionsCafe, type QuestionsCafe } from "../fixtures/telegram-questions-cafe";
// Covers one person's messages running one at a time (bot/turns.ts), through the webhook: ten quick ticks on a special menu all
// counted, Telegram's order, two cafés that do not wait for each other, a run that died, a turn that never comes, and strangers.

const secret = "s".repeat(40), { buttons } = specialText;
type Keyboard = { inline_keyboard: Array<Array<{ text: string; callback_data: string }>> };
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

describe("Telegram bot turns", () => {
  const original = botDepsFactory.make;
  let cafe: QuestionsCafe, env: Env, updateId = 1_000;
  let sent: Array<{ chat: string; text: string; keyboard?: Keyboard | undefined }>;
  beforeAll(async () => {
    cafe = await questionsCafe();
    env = { ...cafe.env, TELEGRAM_BOT_TOKEN: "test-token", TELEGRAM_WEBHOOK_SECRET: secret, TELEGRAM_BOT_USERNAME: "NexTapOpsBot",
      TELEGRAM_API: { fetch: async (_url: string, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body)) as { chat_id?: string; text?: string; reply_markup?: Keyboard };
        if (body.chat_id && body.text) sent.push({ chat: body.chat_id, text: body.text, keyboard: body.reply_markup });
        return Response.json({ ok: true, result: {} });
      } } as unknown as NonNullable<Env["TELEGRAM_API"]> };
    await app.request("/admin/businesses", { method: "POST", headers: { "content-type": "application/json", "x-local-test-staff": "test-admin" },
      body: JSON.stringify({ businessId: "b2", name: "Two", imagePlanTier: "T3" }) }, env);
    // The other café's account ends like the first one's, 555.
    await env.DB.batch([
      env.DB.prepare("UPDATE businesses SET plan_pro=1 WHERE id='b2'"),
      env.DB.prepare("INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('m2','oi','b2','owner',1,'now','now')"),
      env.DB.prepare(`INSERT INTO telegram_bot_links(business_id,membership_id,identity_id,page_id,telegram_user_id,telegram_chat_id,linked_by,linked_at)
        VALUES ('b2','m2','oi','np','1555','1555','oi','now')`),
    ]);
  });
  beforeEach(async () => { sent = []; await env.DB.batch([env.DB.prepare("DELETE FROM telegram_updates"), env.DB.prepare("DELETE FROM telegram_bot_sessions")]); });
  afterEach(() => { botDepsFactory.make = original; vi.restoreAllMocks(); });
  afterAll(async () => cafe?.miniflare.dispose());

  const post = (body: Record<string, unknown>) => app.request("/telegram/webhook", { method: "POST",
    headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": secret }, body: JSON.stringify(body) }, env);
  const from = (userId: number) => ({ from: { id: userId, is_bot: false } }), chat = (userId: number) => ({ chat: { id: userId, type: "private" } });
  const say = (text: string, userId = 555, id = updateId++) => post({ update_id: id, message: { message_id: id, ...from(userId), ...chat(userId), text } });
  const press = (data: string, userId = 555, id = updateId++) => post({ update_id: id, callback_query: { id: `cb${id}`, ...from(userId), data, message: { message_id: 7, ...chat(userId) } } });
  const keys = () => sent.at(-1)!.keyboard!.inline_keyboard.flat();
  const tap = (label: string) => press(keys().find((key) => key.text.replace(/^(?:✅|▫️) /, "") === label)!.callback_data);
  const marks = async () => (await env.DB.prepare("SELECT received_at FROM telegram_updates ORDER BY update_id").all<{ received_at: string }>()).results.map((row) => row.received_at.slice(24));
  /** An update left by a run that died, marked `ago` milliseconds before now. */
  const left = (id: number, mark: string, ago: number) => env.DB.prepare("INSERT INTO telegram_updates VALUES (?,?)").bind(id, new Date(Date.now() - ago).toISOString() + mark).run();
  /** The bot with a command that only writes down what ran. */
  const recorded = (run: (event: BotEvent) => Promise<void>) => { botDepsFactory.make = (e) => ({ ...original(e), handleCommand: (_person, event) => run(event) }); };
  const textOf = (event: BotEvent) => event.kind === "text" ? event.text : event.kind;

  it("counts ten ticks sent at once", async () => {
    const SCOPE = { businessId: "nb", pageId: "np" };
    await saveCatalog(env.DB, { ...SCOPE, expectedRevision: (await getCatalog(env.DB, SCOPE))!.revision, updatedAt: new Date().toISOString(),
      products: Array.from({ length: 10 }, (_, index) => ({ id: `i${index}`, productCode: `i${index}`, title: { en: `Item ${index}`, ar: `صنف ${index}` }, options: [], priceMinor: 5_000, visible: true, priceVisible: true })) });
    await say("عايز منيو رمضان");
    await tap(buttons.ok);
    await tap(specialText.only);
    const ticks = keys().filter((key) => key.text.startsWith("▫️"));
    expect(ticks).toHaveLength(10);
    await Promise.all(ticks.map((key) => press(key.callback_data)));
    expect(keys().filter((key) => key.text.startsWith("✅"))).toHaveLength(10);
    expect((await marks()).every((mark) => mark === "")).toBe(true);
  }, 30_000);

  it("runs a person's messages in Telegram's order, never two together, and another café's at once", async () => {
    const ran: string[] = [];
    let open = 0, most = 0, letGo = () => {};
    const held = new Promise<void>((resolve) => { letGo = resolve; });
    recorded(async (event) => {
      if (event.userId === "1555") { ran.push("other"); return; }
      most = Math.max(most, open += 1);
      if (textOf(event) === "1") await held;
      ran.push(textOf(event));
      open -= 1;
    });
    const first = say("1", 555, 1);
    while (!(await marks()).includes(" r555")) await wait(10);
    const third = say("3", 555, 3);
    while (!(await marks()).includes(" w555")) await wait(10);
    const second = say("2", 555, 2);
    while ((await marks()).length < 3) await wait(10);
    await say("x", 1555, 4);
    expect(ran).toEqual(["other"]);
    letGo();
    await Promise.all([first, second, third]);
    expect([ran, most]).toEqual([["other", "1", "2", "3"], 1]);
  }, 30_000);

  it("is not held by a run or a wait that died two minutes ago, by another account, or by a later message", async () => {
    const ran: string[] = [];
    recorded(async (event) => { ran.push(textOf(event)); });
    await Promise.all([left(1, " r555", 121_000), left(2, " w555", 121_000), left(3, " r55", 0), left(4, " r1555", 0), left(9_000, " w555", 0)]);
    const started = performance.now();
    await say("go", 555, 5);
    expect(ran).toEqual(["go"]);
    expect(performance.now() - started).toBeLessThan(5_000);
  });

  it("does not run what never gets its turn, and says so", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const ran: string[] = [];
    recorded(async (event) => { ran.push(textOf(event)); });
    expect(turnWait.maxMs).toBe(45_000);
    turnWait.maxMs = 300;
    try {
      await Promise.all([left(1, " r555", 0), left(2, " w555", 0)]);
      expect((await say("go", 555, 3)).status).toBe(200);
    } finally { turnWait.maxMs = 45_000; }
    expect([ran, sent.map((one) => [one.chat, one.text]), await marks()]).toEqual([[], [["555", botText.somethingWrong]], [" r555", " w555", ""]]);
  });

  it("gives a stranger no turn and no answer, and makes only an account that is linking wait", async () => {
    const ran: string[] = [];
    recorded(async (event) => { ran.push(textOf(event)); });
    expect([(await say("hello", 999, 1)).status, sent, await marks()]).toEqual([200, [], [""]]);
    await left(2, " r999", 0); // its /start is running: what it sends next waits for the link
    const next = say("go", 999, 3);
    while ((await marks()).length < 3) await wait(10);
    expect((await marks())[2]).toBe(" w999");
    await env.DB.batch([env.DB.prepare("UPDATE telegram_bot_links SET telegram_user_id='999' WHERE business_id='b2'"),
      env.DB.prepare("UPDATE telegram_updates SET received_at=substr(received_at,1,24) WHERE update_id=2")]);
    await next;
    expect(ran).toEqual(["go"]);
  });

  it("looks for other turns in the last two minutes only, by the time index", async () => {
    const plan = await env.DB.prepare(`EXPLAIN QUERY PLAN SELECT 1 FROM telegram_updates WHERE received_at>='x' AND (substr(received_at,25)=' r1' OR (substr(received_at,25)=' w1' AND +update_id<5))`).all<{ detail: string }>();
    expect(plan.results.map((row) => row.detail).join()).toContain("telegram_updates_received_idx");
  });
});
