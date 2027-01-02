// The café the bot-question tests talk to: the whole Worker's database with one published café, its linked owner, fake
// Telegram, models and publisher, and orders written as the order route writes them. Used by
// phase1-telegram-bot-question*.test.ts, phase1-telegram-bot-offer-ideas*.test.ts, phase1-telegram-bot-offers.test.ts, phase1-telegram-bot-loyalty.test.ts, phase1-telegram-bot-hours.test.ts, phase1-telegram-bot-notices.test.ts, phase1-telegram-bot-announcement.test.ts, phase1-telegram-bot-special-menu*.test.ts and phase1-order-deal-edit.test.ts.
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expect } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { handleBotEvent } from "../../workers/phase1-foundation/src/bot/conversation";
import { makeCommandHandler } from "../../workers/phase1-foundation/src/bot/commands";
import type { ClosedAnswer, DecisionInput, DecisionModel, TextModel } from "../../workers/phase1-foundation/src/bot/models";
import type { Publisher, PublishOutcome } from "../../workers/phase1-foundation/src/bot/publisher";
import type { TelegramButton } from "../../workers/phase1-foundation/src/bot/telegram-api";
import type { BotEvent } from "../../workers/phase1-foundation/src/bot/updates";
import { orderBook } from "../../workers/phase1-foundation/src/domain/order-book";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { CAIRO, order, type Line } from "./order-sales-cafe";

const migrations = resolve("infra/cloudflare/d1/migrations");
export const staff = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
export type Sent = { text: string; buttons?: TelegramButton[][] };
export const line = (name: string, id: string, minor: number, quantity = 1): Line => ({ name, id, minor, quantity });
export const latte = (quantity = 1) => line("Latte", "latte", 7_500 * quantity, quantity);
export const mocha = () => line("Iced mocha", "mocha", 8_000);

export async function questionsCafe() {
  const sent: Sent[] = [], decisionCalls: DecisionInput[] = [];
  const state = { textCalls: 0, /** The text model's announcements: what was asked, and a test's answers. */ written: [] as string[], writer: undefined as ((words: string, to: "ar" | "en", better: boolean) => string | null) | undefined, live: { status: "published" } as PublishOutcome, liveRepublishes: 0, /** Instead of the counting one below: the real publisher, for a test that orders afterwards. */ publisher: undefined as Publisher | undefined, /** Times the stops were sent to the static page. */ stopSyncs: 0, /** Catalog publishes asked for. */ catalogPublishes: 0, /** Messages changed in place. */ edits: 0, script: ((): ClosedAnswer[] => { throw new Error("the model should not be asked"); }) as (input: DecisionInput) => ClosedAnswer[] };
  let orderNumber = 0;
  const miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-telegram-bot-questions" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
  const DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    await DB.prepare("INSERT INTO staff_identities(subject,role,active,created_at,updated_at) VALUES ('test-admin','administrator',1,'now','now')").run();
  const env: Env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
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
    expect((await app.request("/admin/businesses/nb/pages/np/publish", { method: "POST", headers: staff,
      body: JSON.stringify({ expectedDraftRevision: 1, operationId: "first-publish", idempotencyKey: "first-publish" }) }, env)).status).toBeLessThan(300);
    await DB.batch([
      DB.prepare(`INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES ('oi','https://owner.cloudflareaccess.com','owner-subject','owner@example.test','owner@example.test','now','now')`),
      DB.prepare(`INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('om','oi','nb','owner',3,'now','now')`),
      DB.prepare(`INSERT INTO telegram_bot_links(business_id,membership_id,identity_id,page_id,telegram_user_id,telegram_chat_id,linked_by,linked_at)
        VALUES ('nb','om','oi','np','555','555','oi','now')`),
    ]);

  const called = async (): Promise<never> => { state.textCalls += 1; throw new Error("the text model must not be called"); };
  const textModel: TextModel = { extractNewItem: called, splitCommands: called, translateName: called,
    writeAnnouncement: async (words, to, better) => { state.written.push(`${better ? "better" : "to"} ${to}: ${words}`); return state.writer ? state.writer(words, to, better) : called(); } };
  const decision: DecisionModel = { classify: async (input) => { decisionCalls.push(input); return state.script(input); } };
  const deps = () => {
    const telegram = { sendMessage: async (_chat: string, text: string, buttons?: TelegramButton[][]) => { sent.push({ text, ...(buttons ? { buttons } : {}) }); },
      editMessage: async (_chat: string, id: number, text: string, buttons: TelegramButton[][]) => { sent[id] = { text, buttons }; state.edits += 1; return true; },
      answerCallback: async () => undefined, downloadFile: async () => null };
    const now = () => new Date();
    const publisher: Publisher = state.publisher ?? { publishCatalog: async () => { state.catalogPublishes += 1; return { status: "published" as const }; }, republishLive: async () => { state.liveRepublishes += 1; return state.live; }, syncStops: async () => { state.stopSyncs += 1; } };
    return { db: env.DB, telegram, now, handleCommand: makeCommandHandler({ db: env.DB, telegram, publisher, decision, text: textModel, now,
      orders: (pageId) => orderBook(env, pageId), publishNow: async () => ({ status: "published" }) }) };
  };
  const send = (event: Record<string, unknown>) => handleBotEvent(deps(), { userId: "555", chatId: "555", ...event } as BotEvent);
  const say = (text: string) => send({ kind: "text", text });
  const press = (label: string) => {
    const button = sent.at(-1)?.buttons?.flat().find((entry) => entry.text === label);
    if (!button) throw new Error(`no button ${label} in ${JSON.stringify(sent.at(-1))}`);
    return send({ kind: "button", callbackId: "cb", data: button.callbackData, messageId: sent.length - 1 });
  };
  const last = () => sent.at(-1)?.text ?? "";
  /** A confirmed order, as the order route writes it. Returns its id. */
  const sell = async (when: number, lines: Line[], extra: Parameters<typeof order>[1] = {}, page = "np") => {
    const book = orderBook(env, page), id = `order-${orderNumber += 1}`;
    const placed = await book.guard({ table: String(orderNumber), device: id, orderId: id, now: when, timeZone: CAIRO, record: order(lines, extra),
      limits: { tableWaitingMax: 9, phoneGapMinutes: 0 } });
    expect(placed.ok).toBe(true);
    await book.mark(id, "done", "Mona", when + 60_000);
    return id;
  };
  /** Overwrites one part of the linked page's published snapshot. */
  const setPublished = async (path: string, value: unknown) => {
    await env.DB.prepare(`UPDATE page_publications SET snapshot_json=json_set(snapshot_json,?,json(?))
      WHERE id=(SELECT published_publication_id FROM business_pages WHERE id='np')`).bind(path, JSON.stringify(value)).run();
  };
  /** Stops or resumes orders through the owner app's own route. */
  const orderStopsInApp = async (body: Record<string, string>) => {
    for (const row of ["owner_business_grant_state (business_id,revision,updated_at) VALUES ('nb',3,'now')", "owner_service_settings (business_id,enabled,grant_revision,updated_at) VALUES ('nb',1,1,'now')",
      "owner_page_assignment_state (page_id,revision,updated_at) VALUES ('np',1,'now')", "owner_page_module_assignments (page_id,module_id,assigned,revision,updated_at) VALUES ('np','profile',1,1,'now')"]) await env.DB.prepare(`INSERT OR REPLACE INTO ${row}`).run();
    const response = await app.request("/owner/businesses/nb/pages/np/order-stops", { method: "PUT", headers: { "content-type": "application/json", "x-local-test-owner": "owner-subject",
      "x-local-test-owner-email": "owner@example.test", "x-owner-grant-revision": "3", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1", "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" },
      body: JSON.stringify(body) }, env);
    expect(response.status).toBe(200);
  };
  return { miniflare, env, sent, decisionCalls, state, say, press, last, sell, setPublished, orderStopsInApp };
}
export type QuestionsCafe = Awaited<ReturnType<typeof questionsCafe>>;
