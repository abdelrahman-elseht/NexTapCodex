import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { handleBotEvent } from "../../workers/phase1-foundation/src/bot/conversation";
import { makeCommandHandler } from "../../workers/phase1-foundation/src/bot/commands";
import { unconfiguredDecisionModel, unconfiguredTextModel } from "../../workers/phase1-foundation/src/bot/models";
import { queuePublisher, publishPageNow, runDueBotPublishes } from "../../workers/phase1-foundation/src/bot/publish-queue";
import type { TelegramButton } from "../../workers/phase1-foundation/src/bot/telegram-api";
import type { BotEvent } from "../../workers/phase1-foundation/src/bot/updates";
import { botText } from "../../workers/phase1-foundation/src/bot/texts";
import { getCatalog } from "../../workers/phase1-foundation/src/domain/catalog";
import { orderBook } from "../../workers/phase1-foundation/src/domain/order-book";
// Covers the bot's batched publishing and Undo on the real queue: a change joins the page's two-minute batch, the
// minute cron publishes it once, "publish now", nothing new means no publish, a busy day lengthens the window, failed
// publishes retry and then tell the person, and Undo puts a change back once within 30 minutes.
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";

const migrations = resolve("infra/cloudflare/d1/migrations");
const staff = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
type Sent = { text: string; buttons?: TelegramButton[][] };

describe("Telegram bot publishing and Undo", () => {
  let miniflare: Miniflare;
  let env: Env;
  let sent: Sent[];
  let clock: number;

  beforeEach(async () => {
    sent = []; clock = Date.parse("2026-12-20T10:00:00.000Z");
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-telegram-bot-publish" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    const DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    await DB.prepare("INSERT INTO staff_identities(subject,role,active,created_at,updated_at) VALUES ('test-admin','administrator',1,'now','now')").run();
    env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"],
      PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
      ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"] };
    await app.request("/admin/businesses", { method: "POST", headers: staff, body: JSON.stringify({ businessId: "nb", name: "New business", imagePlanTier: "T3" }) }, env);
    await env.DB.prepare("UPDATE businesses SET plan_pro=1 WHERE id='nb'").run();
    await app.request("/admin/businesses/nb/pages", { method: "POST", headers: staff, body: JSON.stringify({ pageId: "np", title: "Main", slug: "main", language: "ar",
      templateId: "profile-default", initialProfile: northsideDemoProfile }) }, env);
    expect((await app.request("/admin/businesses/nb/pages/np/catalog", { method: "PUT", headers: staff, body: JSON.stringify({ expectedRevision: 1,
      products: [
        { id: "latte", productCode: "latte", title: { en: "Latte", ar: "لاتيه" }, options: [{ id: "size", title: { ar: "الحجم" }, values: ["صغير", { label: "كبير", priceMinorDelta: 1000 }] }],
          priceMinor: 7500, visible: true, priceVisible: true },
        { id: "mocha", productCode: "mocha", title: { en: "Iced mocha", ar: "موكا مثلجة" }, options: [], priceMinor: 8000, visible: true, priceVisible: true },
        { id: "croissant", productCode: "croissant", title: { en: "Croissant", ar: "كرواسون" }, options: [], priceMinor: 4000, visible: true, priceVisible: true },
      ] }) }, env)).status).toBe(200);
    expect((await app.request("/admin/businesses/nb/pages/np/catalog/publish", { method: "POST", headers: staff, body: JSON.stringify({ expectedRevision: 2 }) }, env)).status).toBe(200);
    await DB.batch([
      DB.prepare(`INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES ('oi','https://owner.cloudflareaccess.com','owner-subject','owner@example.test','owner@example.test','now','now')`),
      DB.prepare(`INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('om','oi','nb','owner',3,'now','now')`),
      DB.prepare(`INSERT INTO telegram_bot_links(business_id,membership_id,identity_id,page_id,telegram_user_id,telegram_chat_id,linked_by,linked_at)
        VALUES ('nb','om','oi','np','555','555','oi','now')`),
    ]);
  });

  afterEach(async () => miniflare?.dispose());

  const now = () => new Date(clock);
  const telegram = { sendMessage: async (_chat: string, text: string, buttons?: TelegramButton[][]) => { sent.push({ text, ...(buttons ? { buttons } : {}) }); },
    answerCallback: async () => undefined, downloadFile: async () => null };
  const deps = () => ({ db: env.DB, telegram, now, handleCommand: makeCommandHandler({ db: env.DB, telegram, publisher: queuePublisher(env, now),
    decision: unconfiguredDecisionModel, text: unconfiguredTextModel, now, orders: (pageId) => orderBook(env, pageId),
    publishNow: (person) => publishPageNow(env, { businessId: person.businessId, pageId: person.pageId, actorId: person.actor.identityId, now: now() }) }) });
  const send = (event: Record<string, unknown>) => handleBotEvent(deps(), { userId: "555", chatId: "555", ...event } as BotEvent);
  const say = (text: string) => send({ kind: "text", text });
  const pressIn = (message: Sent | undefined, label: string) => {
    const button = message?.buttons?.flat().find((entry) => entry.text === label);
    if (!button) throw new Error(`no button ${label} in ${JSON.stringify(message)}`);
    return send({ kind: "button", callbackId: "cb", data: button.callbackData });
  };
  const press = (label: string) => pressIn(sent.at(-1), label);
  const last = () => sent.at(-1)?.text ?? "";
  const catalogState = async () => env.DB.prepare("SELECT revision, published_revision AS published FROM page_catalogs WHERE page_id='np'").first<{ revision: number; published: number }>();
  const queue = async () => env.DB.prepare("SELECT due_at AS dueAt, requests, attempts, publishes_count AS count, notified_at AS notifiedAt FROM bot_publish_queue WHERE page_id='np'")
    .first<{ dueAt: string | null; requests: number; attempts: number; count: number; notifiedAt: string | null }>();
  const price = async (id: string) => (await getCatalog(env.DB, { businessId: "nb", pageId: "np" }))?.products.find((entry) => entry.id === id)?.priceMinor;
  const confirmPrice = async (text: string) => { await say(text); await press(botText.buttons.yes); };

  it("batches changes for two minutes, publishes once from the minute cron, and skips a page with nothing new", async () => {
    await confirmPrice("سعر الكرواسون 45");
    expect(last()).toBe("كرواسون بقى 45 جنيه. هنشره بعد دقيقتين، لو عندك تعديل تاني ابعته.");
    expect(sent.at(-1)?.buttons?.flat().map((button) => button.text)).toEqual([botText.buttons.publishNow, botText.buttons.undo]);
    const first = await queue();
    expect(first?.dueAt).toBe("2026-12-20T10:02:00.000Z");
    clock += 60_000;
    await confirmPrice("سعر الموكا المثلجة 85");
    expect(last()).toContain("هنشره بعد دقيقة");
    expect(await queue()).toMatchObject({ dueAt: "2026-12-20T10:02:00.000Z", requests: 2 });

    expect(await runDueBotPublishes(env, new Date(clock), telegram)).toBe(0);
    expect((await catalogState())?.published).toBe(2);
    clock += 60_000;
    expect(await runDueBotPublishes(env, new Date(clock), telegram)).toBe(1);
    const state = await catalogState();
    expect(state?.published).toBe(state?.revision);
    expect(await queue()).toMatchObject({ dueAt: null, requests: 0, count: 1 });
    expect(await publishPageNow(env, { businessId: "nb", pageId: "np", actorId: "oi", now: now() })).toEqual({ status: "unchanged" });
  });

  it("holds the batch when the owner app edited the menu after the bot, until the person says to publish everything", async () => {
    await confirmPrice("سعر الكرواسون 45");
    await env.DB.prepare("UPDATE page_catalogs SET revision=revision+1 WHERE page_id='np'").run(); // an app edit after the bot's change
    clock += 2 * 60_000;
    expect(await runDueBotPublishes(env, new Date(clock), telegram)).toBe(0);
    expect(last()).toContain("منشرتش");
    expect((await catalogState())?.published).toBe(2);
    await press("انشر الكل");
    expect(last()).toBe(botText.publishedNow);
  });

  it("publishes at once on Publish now, and lengthens the window past 50 publishes in a day", async () => {
    await confirmPrice("سعر الكرواسون 45");
    const scheduled = sent.at(-1);
    await pressIn(scheduled, botText.buttons.publishNow);
    expect(last()).toBe(botText.publishedNow);
    expect((await catalogState())?.published).toBe((await catalogState())?.revision);
    await pressIn(scheduled, botText.buttons.publishNow);
    expect(last()).toBe(botText.nothingToPublish);

    await env.DB.prepare("UPDATE bot_publish_queue SET publishes_count=50").run();
    await confirmPrice("سعر الكرواسون 50");
    expect(last()).toContain("هنشره بعد 10 دقيقة");
    expect((await queue())?.dueAt).toBe("2026-12-20T10:10:00.000Z");
  });

  it("keeps a change whose publish fails, retries twice, then tells the person once with Try again", async () => {
    await confirmPrice("سعر الكرواسون 45");
    await env.DB.prepare("UPDATE businesses SET plan_tier='T1' WHERE id='nb'").run(); // no menu on T1: publishing fails
    for (let run = 0; run < 3; run += 1) { clock += 2 * 60_000; await runDueBotPublishes(env, new Date(clock), telegram); }
    expect(await queue()).toMatchObject({ attempts: 3, dueAt: null });
    expect(last()).toContain("النشر وقع");
    clock += 2 * 60_000;
    await runDueBotPublishes(env, new Date(clock), telegram);
    expect(sent.filter((message) => message.text.includes("النشر وقع"))).toHaveLength(1);
    await env.DB.prepare("UPDATE businesses SET plan_tier='T3' WHERE id='nb'").run();
    await press("جرّب تاني");
    expect(last()).toBe(botText.publishedNow);
    expect(await price("croissant")).toBe(4500);
  });

  it("undoes a price change once, refuses after the item changed or after 30 minutes, and undoes sold out", async () => {
    await confirmPrice("سعر الكرواسون 45");
    const changed = sent.at(-1);
    await pressIn(changed, botText.buttons.undo);
    expect(last()).toContain("رجّعت كرواسون زي ما كان");
    expect(await price("croissant")).toBe(4000);
    await pressIn(changed, botText.buttons.undo);
    expect(last()).toBe(botText.undoNothing);

    await confirmPrice("سعر الموكا المثلجة 85");
    const mocha = sent.at(-1);
    await app.request("/admin/businesses/nb/pages/np/catalog", { method: "GET", headers: staff }, env);
    await env.DB.prepare("UPDATE catalog_products SET price_minor=9900 WHERE id='mocha'").run(); // changed in the app since
    await pressIn(mocha, botText.buttons.undo);
    expect(last()).toBe(botText.undoChangedSince);

    await confirmPrice("سعر الكرواسون 50");
    const late = sent.at(-1);
    clock += 31 * 60_000;
    await pressIn(late, botText.buttons.undo);
    expect(last()).toBe(botText.undoExpired);

    await say("اللاتيه خلص");
    await press(botText.buttons.undo);
    expect(last()).toContain("رجّعت لاتيه");
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM catalog_sold_out WHERE page_id='np'").first<{ n: number }>()).toEqual({ n: 0 });
    await say("/undo");
    expect(last()).toBe(botText.undoNothing);
  });

  it("undoes from the typed Arabic word, with or without punctuation, but not from a longer word", async () => {
    await confirmPrice("سعر الكرواسون 45");
    await say("تراجعت");
    expect(last()).toBe(botText.notUnderstood);
    expect(await price("croissant")).toBe(4500);
    await say("تراجع");
    expect(last()).toContain("رجّعت كرواسون زي ما كان");
    expect(await price("croissant")).toBe(4000);

    clock += 1000; // typed undo takes the newest change, so each change needs its own second
    await confirmPrice("سعر الموكا المثلجة 85");
    await say("تراجع!");
    expect(last()).toContain("رجّعت موكا مثلجة زي ما كان");
    expect(await price("mocha")).toBe(8000);

    clock += 1000;
    await confirmPrice("سعر اللاتيه 80");
    await say("undone");
    expect(last()).toBe(botText.notUnderstood);
    await say("/undo@NexTapBot");
    expect(last()).toContain("رجّعت لاتيه زي ما كان");
    expect(await price("latte")).toBe(7500);
  });
});
