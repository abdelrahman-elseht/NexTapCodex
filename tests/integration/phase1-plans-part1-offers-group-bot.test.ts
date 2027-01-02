// Offers, group orders and the Telegram bot on the new plans (part 1, job 5). Offers start at Tier 2: saving or publishing one,
// and adding a checkout offer to the page, are refused below it, while hours, cancelling and a page's other edits stay open.
// A group order and a friend's live connection are refused by name below Tier 2. The bot is Tier 3 with Pro: no new link code
// without it, a linked café keeps its link and is told the plan does not include it, and /revoke and Disconnect still work.
import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { botText } from "../../workers/phase1-foundation/src/bot/texts";
import { updateSection } from "../../workers/phase1-foundation/src/domain/drafts";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";

const migrationDirectory = "infra/cloudflare/d1/migrations";
const staff = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const owner = { "content-type": "application/json", "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "owner@example.test",
  "x-owner-grant-revision": "3", "x-owner-service-revision": "1" };
const root = "/admin/businesses/nb/pages/np";
const secret = "s".repeat(40);

let runtime: Miniflare;
let env: Env;
let sent: Array<{ method: string; text?: string }>;
let updateId = 1;

beforeEach(async () => {
  sent = [];
  runtime = new Miniflare(convertV4MiniflareOptions({
    script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "plans-part1-offers-group-bot" },
    r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false,
  }));
  const DB = await runtime.getD1Database("DB") as unknown as Env["DB"];
  for (const name of (await readdir(migrationDirectory)).filter((file) => file.endsWith(".sql")).sort()) {
    const source = (await readFile(`${migrationDirectory}/${name}`, "utf8")).replace(/^\s*--.*$/gm, "");
    for (const sql of source.split(";").map((part) => part.trim()).filter(Boolean)) {
      if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(sql)) await DB.prepare(sql).run();
    }
  }
  await DB.prepare("INSERT INTO staff_identities(subject,role,active,created_at,updated_at) VALUES ('test-admin','administrator',1,'now','now')").run();
  const allow = { limit: async () => ({ success: true }) };
  env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
    PUBLIC_OUTPUT: await runtime.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"],
    PRIVATE_MEDIA: await runtime.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
    LOOKUP_CACHE: await runtime.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
    ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"],
    OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience",
    TELEGRAM_BOT_TOKEN: "test-token", TELEGRAM_WEBHOOK_SECRET: secret, TELEGRAM_BOT_USERNAME: "NexTapOpsBot",
    TELEGRAM_API: { fetch: async (url: string, init?: RequestInit) => {
      sent.push({ method: String(url).split("/").at(-1) ?? "", ...(JSON.parse(String(init?.body ?? "{}")) as { text?: string }) });
      return new Response(JSON.stringify({ ok: true, result: {} }));
    } } as unknown as NonNullable<Env["TELEGRAM_API"]>,
    VAPID_PUBLIC_KEY: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
    VAPID_PRIVATE_KEY: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", VAPID_SUBJECT: "mailto:pager@example.test",
    PAGER_IP_LIMITER: allow, PAGER_PAGE_LIMITER: allow, PAGER_DEDUPE_LIMITER: allow, PAGER_PHONE_LIMITER: allow,
    PAGER_ORDER_IP_LIMITER: allow, PAGER_ORDER_PAGE_LIMITER: allow };
  expect((await call("/admin/businesses", "POST", { businessId: "nb", name: "Plans", imagePlanTier: "T3" })).status).toBe(201);
  expect((await call("/admin/businesses/nb/pages", "POST", { pageId: "np", title: "Main", slug: "main", language: "en",
    templateId: "profile-default", initialProfile: northsideDemoProfile })).status).toBe(201);
  expect((await call(`${root}/catalog`, "PUT", { expectedRevision: 1, products: [
    { id: "tea", productCode: "tea", title: { en: "Tea", ar: "شاي" }, options: [], priceMinor: 1000, visible: true, priceVisible: true }] })).status).toBe(200);
  await DB.batch([
    DB.prepare(`INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at)
      VALUES ('oi','https://owner.cloudflareaccess.com','owner-subject','owner@example.test','owner@example.test','now','now')`),
    DB.prepare(`INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at)
      VALUES ('om','oi','nb','owner',3,'now','now')`),
  ]);
});
afterEach(async () => { vi.useRealTimers(); vi.unstubAllGlobals(); await runtime?.dispose(); });

const call = (path: string, method: string, body?: unknown, headers: Record<string, string> = staff) =>
  app.request(path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, env);
const setPlan = (tier: number, pro: boolean) => env.DB.prepare("UPDATE businesses SET plan_tier=?,plan_pro=? WHERE id='nb'").bind(`T${tier}`, Number(pro)).run();
const refusal = async (response: Response) => ({ status: response.status, body: await response.json() });

describe("offers start at Tier 2", () => {
  const offerDraft = { productIds: ["tea"], discount: { type: "percent", value: 20 } };
  const window = { startsAtUtc: new Date(Date.now() - 60_000).toISOString(), endsAtUtc: new Date(Date.now() + 86_400_000).toISOString() };
  const save = (id: string, kind: string, draft: unknown, extra: Record<string, unknown> = {}) => call(`${root}/schedules/${id}`, "PUT",
    { kind, expectedRevision: 0, expectedGeneration: 0, timezone: "UTC", allDay: false, draft, idempotencyKey: `save-${id}`, ...extra });
  const publish = (id: string, saved: { revision: number; generation: number }) => call(`${root}/schedules/${id}/publish`, "POST",
    { expectedRevision: saved.revision, expectedGeneration: saved.generation, operationId: `publish-${id}`, idempotencyKey: `publish-${id}` });
  const notInPlan = { status: 403, body: { error: "feature_not_entitled", feature: "offers", requiredTier: 2 } };

  it("refuses saving and publishing an offer on T1, keeps hours and cancelling open, and lets T2 do both", async () => {
    await setPlan(2, false);
    const early = await (await save("early", "offer", offerDraft, window)).json() as { revision: number; generation: number };
    expect(early.revision).toBe(1);

    await setPlan(1, false);
    expect(await refusal(await save("deal", "offer", offerDraft, window))).toMatchObject(notInPlan);
    expect(await refusal(await publish("early", early))).toMatchObject(notInPlan);
    expect((await save("hours", "weekly_hours", [{ weekday: 1, startMinute: 420, endMinute: 1080, allDay: false }])).status).toBe(200);
    expect((await call(`${root}/schedules/early/cancel`, "POST", { expectedRevision: early.revision, expectedGeneration: early.generation,
      idempotencyKey: "cancel-early" })).status).toBe(200);

    await setPlan(2, false);
    const saved = await save("deal", "offer", offerDraft, window);
    expect(saved.status).toBe(200);
    expect((await publish("deal", await saved.json() as { revision: number; generation: number })).status).toBe(200);
  });

  it("refuses a T1 page save that adds a checkout offer, and still takes its other edits and removals", async () => {
    const stored = async () => JSON.parse((await env.DB.prepare("SELECT content_json AS json FROM page_sections WHERE page_id='np' AND section_kind='profile-view'")
      .first<{ json: string }>())!.json) as Record<string, unknown>;
    const revision = async () => (await env.DB.prepare("SELECT draft_revision AS r FROM business_pages WHERE id='np'").first<{ r: number }>())!.r;
    const write = async (content: Record<string, unknown>) => updateSection(env.DB, { pageId: "np", businessId: "nb", sectionKind: "profile-view",
      actorId: "owner-1", content, expectedRevision: await revision() });
    const deal = (id: string) => ({ id, kind: "order_off", on: true, pct: 10 });
    const refused = { code: "feature_not_entitled", status: 403 };

    await setPlan(2, false);
    await write({ ...await stored(), orderDeals: [deal("one"), deal("two")] });
    await setPlan(1, false);
    await write({ ...await stored(), location: "New street" });
    await expect(write({ ...await stored(), orderDeals: [deal("one"), deal("two"), deal("three")] })).rejects.toMatchObject(refused);
    expect((await stored()).orderDeals).toHaveLength(2);
    await write({ ...await stored(), orderDeals: [deal("one")] });
    await write({ ...await stored(), orderDeals: [] });
    await expect(write({ ...await stored(), orderDeals: [deal("one")] })).rejects.toMatchObject(refused);
    await setPlan(2, false);
    await write({ ...await stored(), orderDeals: [deal("one")] });
  });
});

describe("group orders start at Tier 2", () => {
  const order = (members?: Array<{ phone: string }>) => app.request("/api/pager/main", { method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.10", cookie: `nx_pager=${crypto.randomUUID()}` },
    body: JSON.stringify({ idempotencyKey: crypto.randomUUID(), tableNumber: "4", customerName: "Sara", items: [{ name: "Tea", quantity: 1 }],
      ...(members ? { members } : {}) }) }, env);
  const friend = () => {
    const proof = "0123456789abcdef".repeat(2), id = createHash("sha256").update(Buffer.from(proof, "hex")).digest("hex").slice(0, 8);
    const namespace = { idFromName: (name: string) => name, get: () => ({ fetch: async () => new Response("open") }) };
    return app.request("/api/pager/main/friend", { headers: { Upgrade: "websocket", "Sec-WebSocket-Protocol": `${id}1798372800000, ${proof}` } },
      { ...env, ORDER_BOOK: namespace as unknown as NonNullable<Env["ORDER_BOOK"]> });
  };

  it("refuses a group order and a friend's connection by name on T1, and takes both on T2", async () => {
    // A fixed afternoon inside the demo page's opening hours, or the order is refused as closed.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-30T15:00:00Z"));
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 201 })));
    expect((await call(`${root}/publish`, "POST", { expectedDraftRevision: 1, operationId: "first", idempotencyKey: "first" })).status).toBe(200);
    await env.DB.prepare(`INSERT INTO pager_push_subscriptions(id,page_id,endpoint,p256dh,auth,created_at,updated_at)
      VALUES ('s1','np','https://push.example.test/s1','BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4','BTBZMqHH6r4Tts7J_aSIgg','now','now')`).run();
    const members = [{ phone: "01022222222" }];
    const notInPlan = { status: 403, body: { error: "feature_not_entitled", feature: "groupOrders", requiredTier: 2 } };

    await setPlan(1, true);
    expect(await refusal(await order(members))).toEqual(notInPlan);
    expect(await refusal(await order())).toEqual({ status: 403, body: { error: "feature_not_entitled", feature: "cashierRing", requiredTier: 2 } });
    expect(await refusal(await friend())).toEqual(notInPlan);

    await setPlan(2, false);
    expect((await order(members)).status).toBe(202);
    expect((await friend()).status).toBe(200);
  });
});

describe("the Telegram bot is Tier 3 with Pro", () => {
  const linkCode = () => call("/owner/businesses/nb/telegram/link-code", "POST", { pageId: "np" }, owner);
  const text = (value: string) => {
    const id = updateId++;
    return app.request("/telegram/webhook", { method: "POST", headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": secret },
      body: JSON.stringify({ update_id: id, message: { message_id: id, from: { id: 555, is_bot: false }, chat: { id: 555, type: "private" }, text: value } }) }, env);
  };
  const lastText = () => sent.filter((message) => message.method === "sendMessage").at(-1)?.text;
  const link = async () => {
    const code = await linkCode();
    expect(code.status).toBe(201);
    await text(`/start ${new URL((await code.json() as { url: string }).url).searchParams.get("start")}`);
    expect(lastText()).toContain(botText.linked("Plans"));
  };
  const links = async () => (await env.DB.prepare("SELECT COUNT(*) AS n FROM telegram_bot_links WHERE business_id='nb'").first<{ n: number }>())!.n;

  it("gives a link code only on T3 with Pro", async () => {
    for (const [tier, pro, requiredPro] of [[3, false, true], [2, true, false], [1, false, true]] as const) {
      await setPlan(tier, pro);
      expect(await refusal(await linkCode())).toEqual({ status: 403,
        body: { error: "feature_not_entitled", feature: "telegramBot", requiredTier: 3, ...(requiredPro ? { requiredPro: true } : {}) } });
    }
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM telegram_link_codes").first<{ n: number }>())!.n).toBe(0);
    await setPlan(3, true);
    expect((await linkCode()).status).toBe(201);
  });

  it("keeps the link without the plan, says the plan does not include the bot, and lets /revoke and Disconnect work", async () => {
    await setPlan(3, true);
    await link();
    await text("مساعدة");
    expect(lastText()).toBe(botText.help);

    await setPlan(3, false);
    for (const message of ["مساعدة", "تراجع", "سعر Tea 20"]) {
      await text(message);
      expect(lastText()).toBe(botText.botNotInPlan);
    }
    expect(await links()).toBe(1);
    await text("/revoke");
    expect(lastText()).toBe(botText.revoked);
    expect(await links()).toBe(0);

    await setPlan(3, true);
    await link();
    await setPlan(2, true);
    const disconnect = await call("/owner/businesses/nb/telegram/link", "DELETE", undefined, owner);
    expect(await disconnect.json()).toEqual({ closed: true });
    expect(await links()).toBe(0);
  });
});
