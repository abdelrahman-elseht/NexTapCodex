import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { botMay, findBotPerson } from "../../workers/phase1-foundation/src/bot/links";
import { botDepsFactory } from "../../workers/phase1-foundation/src/routes/telegram-webhook";
import { botText } from "../../workers/phase1-foundation/src/bot/texts";
// Covers linking the Telegram bot to one person per business through the Worker: the owner's link code, /start, the
// webhook secret, running an update once, handing the bot to a collaborator, /revoke, and a removed collaborator; a crashed
// handler answering a linked person once (and nobody else), and the bot's model calls logged with the business id.
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";

const migrations = resolve("infra/cloudflare/d1/migrations");
const staff = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const secret = "s".repeat(40);
const ownerHeaders = { "content-type": "application/json", "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "owner@example.test",
  "x-owner-grant-revision": "3", "x-owner-service-revision": "1" };
const collaboratorHeaders = { ...ownerHeaders, "x-local-test-owner": "helper-subject", "x-local-test-owner-email": "helper@example.test" };

describe("Telegram bot link", () => {
  let miniflare: Miniflare;
  let env: Env;
  let sent: Array<{ method: string; body: Record<string, unknown> }>;
  let updateId = 1;

  beforeEach(async () => {
    sent = [];
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-telegram-link" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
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
      ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"],
      OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience",
      TELEGRAM_BOT_TOKEN: "test-token", TELEGRAM_WEBHOOK_SECRET: secret, TELEGRAM_BOT_USERNAME: "NexTapOpsBot",
      TELEGRAM_API: { fetch: async (url: string, init?: RequestInit) => {
        sent.push({ method: String(url).split("/").at(-1) ?? "", body: JSON.parse(String(init?.body ?? "{}")) });
        return new Response(JSON.stringify({ ok: true, result: {} }));
      } } as unknown as NonNullable<Env["TELEGRAM_API"]> };
    await app.request("/admin/businesses", { method: "POST", headers: staff, body: JSON.stringify({ businessId: "nb", name: "New business", imagePlanTier: "T3" }) }, env);
    await env.DB.prepare("UPDATE businesses SET plan_pro=1 WHERE id='nb'").run();
    await app.request("/admin/businesses/nb/pages", { method: "POST", headers: staff, body: JSON.stringify({ pageId: "np", title: "Main", slug: "main", language: "en",
      templateId: "profile-default", initialProfile: northsideDemoProfile }) }, env);
    await DB.batch([
      DB.prepare(`INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES ('oi','https://owner.cloudflareaccess.com','owner-subject','owner@example.test','owner@example.test','now','now')`),
      DB.prepare(`INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at)
        VALUES ('om','oi','nb','owner',3,'now','now')`),
      DB.prepare(`INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES ('hi','https://owner.cloudflareaccess.com','helper-subject','helper@example.test','helper@example.test','now','now')`),
      DB.prepare(`INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at)
        VALUES ('hm','hi','nb','staff',1,'now','now')`),
      DB.prepare(`INSERT INTO owner_page_grants(membership_id,business_id,page_id,capability,active,revision,updated_at)
        VALUES ('hm','nb','np','page:read',1,1,'now'),('hm','nb','np','catalog:products_edit',1,1,'now')`),
    ]);
  });

  afterEach(async () => miniflare?.dispose());

  const webhook = (body: Record<string, unknown>, token = secret) => app.request("/telegram/webhook", { method: "POST",
    headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": token }, body: JSON.stringify(body) }, env);
  const text = (userId: number, value: string, id = updateId++) => webhook({ update_id: id,
    message: { message_id: id, from: { id: userId, is_bot: false }, chat: { id: userId, type: "private" }, text: value } });
  const lastText = () => sent.filter((call) => call.method === "sendMessage").at(-1)?.body.text;
  const linkCode = async (headers = ownerHeaders, body: Record<string, unknown> = { pageId: "np" }) => {
    const response = await app.request("/owner/businesses/nb/telegram/link-code", { method: "POST", headers, body: JSON.stringify(body) }, env);
    return { status: response.status, body: await response.json() as { url?: string; error?: string } };
  };
  const unconfigured = (): Env => { const copy = { ...env }; delete copy.TELEGRAM_WEBHOOK_SECRET; return copy; };
  const codeOf = (url = "") => new URL(url).searchParams.get("start") ?? "";

  it("refuses the webhook without the secret and when the bot is not configured", async () => {
    expect((await text(10, "/start x")).status).toBe(200);
    expect((await webhook({ update_id: 99 }, "wrong")).status).toBe(403);
    expect((await app.request("/telegram/webhook", { method: "POST", body: "{}" }, unconfigured())).status).toBe(404);
  });

  it("links the owner with a one-use code, answers once per update, and ignores strangers", async () => {
    const code = await linkCode();
    expect(code.status).toBe(201);
    expect(code.body.url).toMatch(/^https:\/\/t\.me\/NexTapOpsBot\?start=[A-Za-z0-9_-]{22}$/);

    expect((await text(555, "hello")).status).toBe(200);
    expect(sent).toHaveLength(0); // a stranger gets no answer

    await text(555, `/start ${codeOf(code.body.url)}`, 500);
    expect(lastText()).toBe(botText.linked);
    await text(555, `/start ${codeOf(code.body.url)}`, 500); // the same update redelivered: nothing runs
    expect(sent.filter((call) => call.method === "sendMessage")).toHaveLength(1);

    await text(777, `/start ${codeOf(code.body.url)}`); // used code
    expect(lastText()).toBe(botText.invalidCode);

    const found = await findBotPerson(env.DB, "555");
    expect(found.status).toBe("active");
    if (found.status === "active") expect(await botMay(env.DB, found.person, "catalog:products_edit")).toBe(true);
    const status = await (await app.request("/owner/businesses/nb/telegram", { headers: ownerHeaders }, env)).json() as { link: { email: string } };
    expect(status.link.email).toBe("owner@example.test");
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE operation='telegram.link'").first<{ n: number }>())?.n).toBe(1);
  });

  it("hands the bot to a collaborator, checks their grants, and closes it when they are removed", async () => {
    expect((await linkCode(collaboratorHeaders)).status).toBe(403); // only the owner makes codes
    const first = await linkCode();
    await text(555, `/start ${codeOf(first.body.url)}`);
    const handed = await linkCode(ownerHeaders, { pageId: "np", membershipId: "hm" });
    expect(handed.status).toBe(201);
    await text(888, `/start ${codeOf(handed.body.url)}`);
    expect(lastText()).toBe(botText.linked);
    expect((await findBotPerson(env.DB, "555")).status).toBe("none"); // one person per business

    const helper = await findBotPerson(env.DB, "888");
    if (helper.status !== "active") throw new Error("helper not linked");
    expect(await botMay(env.DB, helper.person, "catalog:products_edit")).toBe(true);
    expect(await botMay(env.DB, helper.person, "schedule:manage")).toBe(false);

    await env.DB.prepare("UPDATE owner_memberships SET active=0 WHERE id='hm'").run();
    await text(888, "اللاتيه خلص");
    expect(lastText()).toBe(botText.accessEnded);
    expect((await findBotPerson(env.DB, "888")).status).toBe("none");
  });

  it("refuses an expired code and a collaborator without page access, and unlinks on /revoke or Disconnect", async () => {
    await env.DB.prepare("UPDATE owner_page_grants SET active=0 WHERE membership_id='hm' AND capability='page:read'").run();
    expect((await linkCode(ownerHeaders, { pageId: "np", membershipId: "hm" })).body.error).toBe("telegram_link_target_no_page_access");

    const expired = await linkCode();
    await env.DB.prepare("UPDATE telegram_link_codes SET expires_at='2000-01-01T00:00:00.000Z'").run();
    await text(555, `/start ${codeOf(expired.body.url)}`);
    expect(lastText()).toBe(botText.invalidCode);

    const code = await linkCode();
    await text(555, `/start ${codeOf(code.body.url)}`);
    await text(555, "/revoke");
    expect(lastText()).toBe(botText.revoked);
    expect((await findBotPerson(env.DB, "555")).status).toBe("none");

    const again = await linkCode();
    await text(555, `/start ${codeOf(again.body.url)}`);
    const disconnect = await app.request("/owner/businesses/nb/telegram/link", { method: "DELETE", headers: ownerHeaders }, env);
    expect(await disconnect.json()).toEqual({ closed: true });
    expect((await findBotPerson(env.DB, "555")).status).toBe("none");
  });
  describe("when the handler crashes or models run", () => {
    const original = botDepsFactory.make;
    afterEach(() => { botDepsFactory.make = original; vi.restoreAllMocks(); });
    const linkOwner = async () => { await text(555, `/start ${codeOf((await linkCode()).body.url)}`); sent.length = 0; };

    it("tells a linked person once that something went wrong, with no error details, and keeps answering 200", async () => {
      await linkOwner();
      botDepsFactory.make = (e) => ({ ...original(e), handleCommand: async () => { throw new Error("secret internal detail"); } });
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      expect((await text(555, "اللاتيه خلص")).status).toBe(200);
      const messages = sent.filter((call) => call.method === "sendMessage");
      expect(messages).toHaveLength(1);
      expect(messages[0]?.body).toMatchObject({ chat_id: "555", text: botText.somethingWrong });
      expect(JSON.stringify(messages)).not.toContain("secret internal detail");
    });

    it("sends no apology to a stranger when handling crashes, and swallows a failing apology to a linked person", async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      let attempts = 0;
      botDepsFactory.make = (e) => ({ ...original(e), telegram: { ...original(e).telegram, sendMessage: async () => { attempts += 1; throw new Error("telegram down"); } },
        handleCommand: async () => { throw new Error("boom"); } });
      expect((await text(777, "/start")).status).toBe(200); // the stranger's own answer fails to send: one attempt, no apology
      expect(attempts).toBe(1);
      await linkOwner();
      attempts = 0;
      expect((await text(555, "اللاتيه خلص")).status).toBe(200); // the handler crashes; the apology fails too: one attempt, still 200
      expect(attempts).toBe(1);
    });

    it("logs each bot model call with the business id and never the message", async () => {
      await linkOwner();
      const logged: string[] = [];
      vi.spyOn(console, "log").mockImplementation((line: unknown) => { logged.push(String(line)); });
      const api = { fetch: async () => new Response(JSON.stringify({ answers: {}, usage: { input_tokens: 120, output_tokens: 0, cost: 0.00001 } })) };
      env = { ...env, OPENROUTER_API_KEY: "k", AI_MODELS_ENABLED: "true", OPENROUTER_API: api as unknown as NonNullable<Env["OPENROUTER_API"]> };
      expect((await text(555, "عايز حاجة غريبة كده يا باشا")).status).toBe(200);
      const usage = logged.filter((line) => line.includes("ai.usage")).map((line) => JSON.parse(line) as Record<string, unknown>);
      expect(usage.length).toBeGreaterThanOrEqual(1);
      expect(usage.every((entry) => entry.businessId === "nb" && entry.model === "liquid/d1.3-ultra")).toBe(true);
      expect(logged.join("\n")).not.toContain("غريبة");
    });
  });
});
