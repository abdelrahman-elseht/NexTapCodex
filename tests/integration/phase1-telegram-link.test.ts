import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { botMay, closeLink, consumeLinkCode, createLinkCode, findBotPerson } from "../../workers/phase1-foundation/src/bot/links";
import { botDepsFactory } from "../../workers/phase1-foundation/src/routes/telegram-webhook";
import { noticeText } from "../../workers/phase1-foundation/src/bot/notice-texts";
import { DEFAULT_REPORT } from "../../workers/phase1-foundation/src/bot/notices";
import { botText } from "../../workers/phase1-foundation/src/bot/texts";
import { getCatalog, saveCatalog } from "../../workers/phase1-foundation/src/domain/catalog";
// Covers linking the Telegram bot to one person per business through the Worker: the owner's link code, /start, the
// webhook secret, running an update once, handing the bot to a collaborator, /revoke, and a removed collaborator; a crashed
// handler answering a linked person once (and nobody else), and the bot's model calls logged with the business id. Also who may
// not link, what a code checks again when it is used, what the next person never inherits, who is told, and the account shown.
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
  /** Telegram's answer to getChat. */
  let chat: () => Promise<Response>;

  beforeEach(async () => {
    sent = [];
    chat = async () => Response.json({ ok: true, result: { id: 555, type: "private", first_name: "Mona", last_name: "Adel", username: "mona_cafe" } });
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
        if (String(url).endsWith("/getChat")) return chat();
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
    expect(lastText()).toBe(`${botText.linked("New business")}\nوهبعتلك التقرير اليومي كل يوم الساعة 12 نص الليل. تقدر تغيّر الميعاد أو توقفه برسالة.`);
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
    expect(lastText()).toBe(botText.linked("New business"));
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
  const other = { ...ownerHeaders, "x-local-test-owner": "other-subject", "x-local-test-owner-email": "other@example.test", "x-owner-grant-revision": "1" };
  /** A second café with its own page and owner. */
  const secondCafe = async () => {
    await app.request("/admin/businesses", { method: "POST", headers: staff, body: JSON.stringify({ businessId: "b2", name: "Café\nTwo \u202e" + "x".repeat(90), imagePlanTier: "T3" }) }, env);
    await app.request("/admin/businesses/b2/pages", { method: "POST", headers: staff, body: JSON.stringify({ pageId: "p2", title: "Two", slug: "two", language: "en",
      templateId: "profile-default", initialProfile: northsideDemoProfile }) }, env);
    await env.DB.batch([
      env.DB.prepare("UPDATE businesses SET plan_pro=1 WHERE id='b2'"),
      env.DB.prepare(`INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES ('xi','https://owner.cloudflareaccess.com','other-subject','other@example.test','other@example.test','now','now')`),
      env.DB.prepare(`INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('xm','xi','b2','owner',1,'now','now')`),
    ]);
  };
  const codeOfSecond = () => createLinkCode(env.DB, { businessId: "b2", membershipId: "xm", pageId: "p2", createdBy: "xi", now: new Date() });
  const bot = (method = "GET", headers = ownerHeaders, part = "", from = env) => app.request(`/owner/businesses/nb/telegram${part}`,
    { method, headers, ...(method === "POST" ? { body: JSON.stringify({ pageId: "np" }) } : {}) }, from);
  const messages = () => sent.filter((call) => call.method === "sendMessage").map((call) => [call.body.chat_id, call.body.text]);
  const open = (userId: number, url?: string) => text(userId, `/start ${codeOf(url)}`);
  const count = async (table: string) => (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())!.n;

  const withReport = (linked: string) => `${linked}\n${noticeText.promise(DEFAULT_REPORT)}`;

  it("is the café's owner's alone, for the café's own page", async () => {
    await secondCafe();
    for (const who of [other, collaboratorHeaders]) {
      expect([(await bot("GET", who)).status, (await bot("POST", who, "/link-code")).status, (await bot("DELETE", who, "/link")).status]).toEqual([403, 403, 403]);
    }
    expect(await linkCode(ownerHeaders, { pageId: "p2" })).toMatchObject({ status: 404, body: { error: "telegram_link_target_not_found" } });
    expect(await count("telegram_link_codes")).toBe(0);
  });

  it("checks again, when a code is used, everything that was checked when it was made", async () => {
    const helper = { pageId: "np", membershipId: "hm" };
    for (const [body, breaks, mends] of [
      [helper, "UPDATE owner_page_grants SET active=0 WHERE membership_id='hm' AND capability='page:read'", "UPDATE owner_page_grants SET active=1 WHERE membership_id='hm'"],
      [helper, "UPDATE owner_memberships SET active=0 WHERE id='hm'", "UPDATE owner_memberships SET active=1 WHERE id='hm'"],
      [helper, "UPDATE owner_memberships SET active=0 WHERE id='om'", "UPDATE owner_memberships SET active=1 WHERE id='om'"],
      [helper, "UPDATE owner_memberships SET membership_kind='staff' WHERE id='om'", "UPDATE owner_memberships SET membership_kind='owner' WHERE id='om'"],
      [helper, "UPDATE owner_identities SET active=0 WHERE id='oi'", "UPDATE owner_identities SET active=1 WHERE id='oi'"],
      [{ pageId: "np" }, "UPDATE business_pages SET archived_at='now' WHERE id='np'", "UPDATE business_pages SET archived_at=NULL WHERE id='np'"],
      [{ pageId: "np" }, "UPDATE business_pages SET deleted_at='now' WHERE id='np'", "UPDATE business_pages SET deleted_at=NULL WHERE id='np'"],
    ] as const) {
      const code = await linkCode(ownerHeaders, body);
      expect(code.status, breaks).toBe(201);
      await env.DB.prepare(breaks).run();
      await open(888, code.body.url);
      expect([lastText(), await count("telegram_bot_links")], breaks).toEqual([botText.invalidCode, 0]);
      await env.DB.prepare(mends).run();
    }
    const replaced = await linkCode(), latest = await linkCode(ownerHeaders, helper);
    await open(888, replaced.body.url);
    expect(lastText()).toBe(botText.invalidCode);
    await open(888, latest.body.url);
    expect(lastText()).toBe(botText.linked("New business"));
  });

  it("ends an unused code with Disconnect, linked or not", async () => {
    const code = await linkCode();
    expect(await (await bot("DELETE", ownerHeaders, "/link")).json()).toEqual({ closed: false });
    await open(555, code.body.url);
    expect([lastText(), await count("telegram_bot_links")]).toEqual([botText.invalidCode, 0]);
  });

  it("links an account to a second café only after /revoke, with the same code, and names the café in one line", async () => {
    await secondCafe();
    await open(555, (await linkCode()).body.url);
    const { code } = await codeOfSecond();
    await text(555, `/start ${code}`);
    expect(lastText()).toBe(botText.linkedElsewhere);
    await text(555, "/revoke");
    await text(555, `/start ${code}`);
    expect(lastText()).toBe(withReport(botText.linked(`Café Two ${"x".repeat(71)}`)));
    expect(await findBotPerson(env.DB, "555")).toMatchObject({ person: { businessId: "b2" } });
  });

  it("gives an account one café when it opens two cafés' codes at once, and the other code stays usable", async () => {
    await secondCafe();
    const first = codeOf((await linkCode()).body.url), { code: second } = await codeOfSecond(), now = new Date();
    // Without the turns of the webhook, and the second one's batch held until the first is linked.
    const batch = env.DB.batch.bind(env.DB);
    const late = new Proxy(env.DB, { get: (db, key) => key === "batch" ? async (list: Parameters<typeof batch>[0]) => {
      expect(await consumeLinkCode(env.DB, { code: first, telegramUserId: "555", chatId: "555", now })).toMatchObject({ ok: true });
      return batch(list);
    } : key === "prepare" ? db.prepare.bind(db) : Reflect.get(db, key) as unknown });
    expect(await consumeLinkCode(late, { code: second, telegramUserId: "555", chatId: "555", now })).toEqual({ ok: false, reason: "linked_elsewhere" });
    await text(555, "/revoke");
    await text(555, `/start ${second}`);
    expect(await findBotPerson(env.DB, "555")).toMatchObject({ person: { businessId: "b2" } });
  });

  it("gives the next person none of the earlier chat, and tells the one who lost the link", async () => {
    await saveCatalog(env.DB, { businessId: "nb", pageId: "np", expectedRevision: 1, updatedAt: new Date().toISOString(),
      products: [{ id: "latte", productCode: "latte", title: { en: "Latte", ar: "لاتيه" }, options: [], priceMinor: 7_500, visible: true, priceVisible: true }] });
    const price = async () => (await getCatalog(env.DB, { businessId: "nb", pageId: "np" }))!.products[0]!.priceMinor;
    const session = () => env.DB.prepare("SELECT state_json FROM telegram_bot_sessions").first<string>("state_json");
    await open(555, (await linkCode()).body.url);
    await text(555, "سعر اللاتيه 300");
    expect(await session()).toContain('"awaiting":"confirm"');
    sent.length = 0;
    await open(888, (await linkCode(ownerHeaders, { pageId: "np", membershipId: "hm" })).body.url);
    expect(messages()).toEqual([["555", botText.unlinkedFromApp], ["888", botText.linked("New business")]]);
    await text(888, "تمام");
    expect(await price()).toBe(7_500);

    await text(888, "سعر اللاتيه 300");
    expect(await session()).toContain('"awaiting":"confirm"');
    sent.length = 0;
    expect(await (await bot("DELETE", ownerHeaders, "/link")).json()).toEqual({ closed: true });
    expect([messages(), await session()]).toEqual([[["888", botText.unlinkedFromApp]], null]);

    // The same account linking again is not told it lost anything.
    await open(555, (await linkCode()).body.url);
    sent.length = 0;
    await open(555, (await linkCode()).body.url);
    expect(messages()).toEqual([["555", withReport(botText.linked("New business"))]]);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    env.TELEGRAM_API = { fetch: async () => { throw new Error("telegram down"); } } as unknown as NonNullable<Env["TELEGRAM_API"]>;
    expect(await (await bot("DELETE", ownerHeaders, "/link")).json()).toEqual({ closed: true });
    vi.restoreAllMocks();
  });

  it("leaves the next person nothing of a command that ends after the link passed on", async () => {
    await saveCatalog(env.DB, { businessId: "nb", pageId: "np", expectedRevision: 1, updatedAt: new Date().toISOString(),
      products: [{ id: "latte", productCode: "latte", title: { en: "Latte", ar: "لاتيه" }, options: [], priceMinor: 7_500, visible: true, priceVisible: true }] });
    const price = async () => (await getCatalog(env.DB, { businessId: "nb", pageId: "np" }))!.products[0]!.priceMinor;
    const saved = () => env.DB.prepare("SELECT state_json FROM telegram_bot_sessions").first<string>("state_json");
    await open(555, (await linkCode()).body.url);
    const helper = (await linkCode(ownerHeaders, { pageId: "np", membershipId: "hm" })).body.url;
    // The link passes on while the owner's own confirmation is on its way, so the owner's state is saved after it.
    const api = env.TELEGRAM_API!;
    let passed = false;
    env.TELEGRAM_API = { fetch: async (url: string, init?: RequestInit) => {
      if (!passed) { passed = true; await open(888, helper); }
      return api.fetch(url, init as never);
    } } as unknown as typeof api;
    await text(555, "سعر اللاتيه 300");
    expect(await saved()).toContain('"awaiting":"confirm"');
    await text(888, "تمام");
    expect(await price()).toBe(7_500);
    // The new person's own request still works, and a state from before owners were kept is read.
    await text(888, "سعر اللاتيه 300");
    await env.DB.prepare("UPDATE telegram_bot_sessions SET state_json=json_remove(state_json,'$.owner')").run();
    await text(888, "تمام");
    expect(await price()).toBe(30_000);
  });

  it("says when the report comes only to who will get it", async () => {
    await env.DB.prepare("INSERT INTO telegram_notices (business_id,kind,enabled,at_minute,weekdays,updated_at) VALUES ('nb','daily_report',0,540,127,'now')").run();
    await open(555, (await linkCode()).body.url);
    expect(lastText()).toBe(botText.linked("New business"));
    await env.DB.prepare("UPDATE telegram_notices SET enabled=1, weekdays=95 WHERE kind='daily_report'").run();
    await open(555, (await linkCode()).body.url);
    expect(lastText()).toBe(`${botText.linked("New business")}\nوهبعتلك التقرير اليومي كل يوم ما عدا الجمعة الساعة 9 ص. تقدر تغيّر الميعاد أو توقفه برسالة.`);
    const helper = { pageId: "np", membershipId: "hm" };
    await open(888, (await linkCode(ownerHeaders, helper)).body.url); // may not edit the page
    expect(lastText()).toBe(botText.linked("New business"));
  });

  it("closes only the link of the account that asked", async () => {
    await open(555, (await linkCode()).body.url);
    await open(888, (await linkCode(ownerHeaders, { pageId: "np", membershipId: "hm" })).body.url);
    for (const reason of ["person_revoked", "membership_inactive"] as const) {
      expect(await closeLink(env.DB, { businessId: "nb", actorId: "oi", reason, telegramUserId: "555", now: new Date() })).toBeNull();
    }
    expect((await findBotPerson(env.DB, "888")).status).toBe("active");
    expect(await env.DB.prepare("SELECT due_at FROM telegram_notices WHERE business_id='nb'").first("due_at")).not.toBeNull();
  });

  it("is configured only with the name, the token and a long enough secret", async () => {
    const configured = async (from: Env) => [(await (await bot("GET", ownerHeaders, "", from)).json() as { configured: boolean }).configured, (await bot("POST", ownerHeaders, "/link-code", from)).status];
    expect(await configured(env)).toEqual([true, 201]);
    for (const missing of ["TELEGRAM_BOT_USERNAME", "TELEGRAM_BOT_TOKEN", "TELEGRAM_WEBHOOK_SECRET"] as const) {
      const copy = { ...env };
      delete copy[missing];
      expect(await configured(copy), missing).toEqual([false, 503]);
    }
    expect(await configured({ ...env, TELEGRAM_WEBHOOK_SECRET: "s".repeat(31) })).toEqual([false, 503]);
  });

  it("shows the owner which Telegram account is connected, and nothing when Telegram does not say", async () => {
    const status = async () => await (await bot()).json() as { link: Record<string, unknown> | null; account: unknown };
    expect(await status()).toEqual({ configured: true, link: null, account: null });
    await open(555, (await linkCode()).body.url);
    expect(await status()).toMatchObject({ account: { name: "Mona Adel", username: "mona_cafe" } });
    expect(Object.keys((await status()).link!).sort()).toEqual(["email", "linkedAt", "membershipId", "membershipKind", "pageId"]);
    chat = async () => Response.json({ ok: true, result: { first_name: "Mona" } });
    expect((await status()).account).toEqual({ name: "Mona", username: null });
    chat = async () => new Response("{}", { status: 400 });
    expect(await status()).toMatchObject({ link: { email: "owner@example.test" }, account: null });
    chat = () => new Promise(() => undefined);
    const started = performance.now();
    expect((await status()).account).toBeNull();
    expect(performance.now() - started).toBeLessThan(4_500);
  });

  it("does nothing in a group, even with a good code", async () => {
    const code = codeOf((await linkCode()).body.url);
    expect((await webhook({ update_id: 900, message: { message_id: 1, from: { id: 555, is_bot: false }, chat: { id: -100, type: "group" }, text: `/start ${code}` } })).status).toBe(200);
    expect([sent, await count("telegram_bot_links")]).toEqual([[], 0]);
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
