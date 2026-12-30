// The owner's table of plans (NexTap plans, part 1, 2026-12-30), whole: every row at its limit and one above it, for all six
// plans, asked only through the server's routes on one café whose staff change its plan. What each part does in detail is in
// the other phase1-plans-part1-* files; this one is for gaps between them. The page editing row is part 3 and is not here.
// The plans run in order over one database, so each `it` first puts back what it is about to count.
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { hourIn } from "../../workers/phase1-foundation/src/domain/order-book";
import { summarise } from "../../workers/phase1-foundation/src/domain/order-day-summary";
import { dayWrites } from "../../workers/phase1-foundation/src/domain/order-history-store";
import { orderRecord, shiftDay, type SavedOrder } from "../../workers/phase1-foundation/src/domain/order-records";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";

const migrationDirectory = "infra/cloudflare/d1/migrations";
const publicFolder = new URL("../../workers/phase1-foundation/public", import.meta.url);
const staff = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const owner = { "content-type": "application/json", "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "owner@example.test",
  "x-owner-grant-revision": "3", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1", "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" };
const base = "/owner/businesses/nb/pages/np", root = "/admin/businesses/nb/pages/np";
// a fixed afternoon inside the demo page's opening hours, or its orders are refused as closed
const TODAY = "2026-12-30", NOW = Date.parse(`${TODAY}T15:00:00Z`), DAY_MS = 86_400_000, ZONE = "Africa/Cairo";
const keys = { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" };

let runtime: Miniflare;
let env: Env;
let pin = 1000;
let table = 0;

const call = (path: string, method = "GET", body?: unknown, headers: Record<string, string> = owner) =>
  app.request(path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, env);
/** The status and the body of an answer, read once. */
async function ask(path: string, method = "GET", body?: unknown, headers: Record<string, string> = owner) {
  const answer = await call(path, method, body, headers), text = await answer.text();
  let json: Record<string, unknown> = {};
  try { json = JSON.parse(text) as Record<string, unknown>; } catch { /* a page, not JSON */ }
  return { status: answer.status, body: json, text };
}
const notInPlan = (feature: string, requiredTier: number, requiredPro = false) =>
  ({ status: 403, body: { error: "feature_not_entitled", feature, requiredTier, ...(requiredPro ? { requiredPro: true } : {}) } });
const overLimit = (error: string, limit: number) => ({ status: 409, body: { error, limit, requiredTier: 3 } });
const run = (...statements: string[]) => env.DB.batch(statements.map((sql) => env.DB.prepare(sql)));

/** The café's confirmed orders by age in days. Within the 7 days four items sold, the fourth least; older days have their own. */
const SAMIR = { name: "Samir Stopped", phone: "01055500002" };
const sold: Array<{ age: number; item: string; quantity: number; name: string; phone: string }> = [
  ...["Dish one", "Dish two", "Dish three", "Dish four"].map((item, i) => ({ age: 6, item, quantity: 9 - i, name: `Week guest ${i}`, phone: `0106660000${i}` })),
  ...[44, 43, 42].map((age) => ({ age, item: "Old tea", quantity: 1, ...SAMIR })),
  ...[7, 44, 46, 100].map((age) => ({ age, item: `Dish aged ${age}`, quantity: 1, name: `Guest aged ${age}`, phone: `010777${String(age).padStart(5, "0")}` })),
];
const dayAt = (age: number) => shiftDay(TODAY, -age);
const saved = (age: number): SavedOrder[] => sold.filter((one) => one.age === age).map((one, i) => {
  const minor = one.quantity * 1_000, at = NOW - age * DAY_MS;
  const record = orderRecord({ tableNumber: "4", customerName: one.name, phone: one.phone, items: [{ name: one.item, quantity: one.quantity, minor }],
    prices: { subtotalMinor: minor, serviceMinor: 0, taxMinor: 0, deliveryFeeMinor: 0, totalMinor: minor, currency: "EGP" } },
  { lines: [{ id: one.item.toLowerCase().replaceAll(" ", "-") }], offerIds: [] });
  return { id: `past-${age}-${i}`, at, state: "confirmed", doneAt: at + 90_000, kind: "dine_in", sale: record.sale, who: record.who! };
});
/** Nothing from before the last 7 days: no day, dish, guest or number. */
function expectNothingOld(text: string) {
  for (const age of [7, 42, 43, 44, 46, 100]) expect(text, `${age} days ago`).not.toContain(dayAt(age));
  expect(text).not.toMatch(/aged|Old tea|Samir|010555|010777/);
}

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  runtime = new Miniflare(convertV4MiniflareOptions({
    script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "plans-part1-matrix" },
    r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false,
  }));
  const DB = await runtime.getD1Database("DB") as unknown as Env["DB"];
  for (const name of (await readdir(migrationDirectory)).filter((file) => file.endsWith(".sql")).sort()) {
    const source = (await readFile(`${migrationDirectory}/${name}`, "utf8")).replace(/^\s*--.*$/gm, "");
    for (const sql of source.split(";").map((part) => part.trim()).filter(Boolean)) {
      if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(sql)) await DB.prepare(sql).run();
    }
  }
  const allow = { limit: async () => ({ success: true }) };
  const ASSETS = { fetch: async (input: string) => {
    try { return new Response(await readFile(new URL(`.${new URL(input).pathname}`, `${publicFolder.href}/`))); }
    catch { return new Response("missing", { status: 404 }); }
  } };
  env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB, ASSETS,
    PUBLIC_OUTPUT: await runtime.getR2Bucket("PUBLIC_OUTPUT"), PRIVATE_MEDIA: await runtime.getR2Bucket("PRIVATE_MEDIA"),
    LOOKUP_CACHE: await runtime.getKVNamespace("LOOKUP_CACHE"),
    OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience",
    TELEGRAM_BOT_TOKEN: "test-token", TELEGRAM_WEBHOOK_SECRET: "s".repeat(40), TELEGRAM_BOT_USERNAME: "NexTapOpsBot",
    VAPID_PUBLIC_KEY: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
    VAPID_PRIVATE_KEY: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", VAPID_SUBJECT: "mailto:pager@example.test",
    PAGER_IP_LIMITER: allow, PAGER_PAGE_LIMITER: allow, PAGER_DEDUPE_LIMITER: allow, PAGER_PHONE_LIMITER: allow,
    PAGER_ORDER_IP_LIMITER: allow, PAGER_ORDER_PAGE_LIMITER: allow } as unknown as Env;
  await run("INSERT INTO staff_identities(subject,role,active,created_at,updated_at) VALUES ('test-admin','administrator',1,'now','now')",
    "INSERT INTO staff_slug_capabilities (subject,granted_by,granted_at) VALUES ('test-admin','test-admin','now')");

  // the café is made and published on the top tier; from here on staff change its plan
  expect((await ask("/admin/businesses", "POST", { businessId: "nb", name: "Matrix Cafe", imagePlanTier: "T3" }, staff)).status).toBe(201);
  expect((await ask("/admin/businesses/nb/pages", "POST", { pageId: "np", title: "Main", slug: "main", language: "en",
    templateId: "profile-default", initialProfile: northsideDemoProfile }, staff)).status).toBe(201);
  expect((await ask(`${root}/catalog`, "PUT", { expectedRevision: 1, categories: [{ id: "drinks", title: { en: "Drinks" } }],
    products: [{ ...item("tea"), categoryIds: ["drinks"] }] }, staff)).status).toBe(200);
  expect([200, 202]).toContain((await ask(`${root}/catalog/publish`, "POST", { expectedRevision: 2 }, staff)).status);
  expect((await ask(`${root}/publish`, "POST", { expectedDraftRevision: 1, operationId: "first", idempotencyKey: "first" }, staff)).status).toBe(200);
  await run(`INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at)
      VALUES ('oi','https://owner.cloudflareaccess.com','owner-subject','owner@example.test','owner@example.test','now','now')`,
    "INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('om','oi','nb','owner',3,'now','now')",
    ...Array.from({ length: 125 }, (_, i) => `INSERT INTO media_assets (id,business_id,page_id,privacy,media_role,object_key,content_type,byte_length,sha256,created_at)
      VALUES ('photo-${i}','nb','np','private','original','private/nb/np/photo-${i}','image/avif',1,'${"a".repeat(64)}','now')`));
  for (const age of new Set(sold.map((one) => one.age))) {
    const orders = saved(age);
    await DB.batch(await dayWrites(DB, "np", dayAt(age), summarise(orders, (at) => hourIn(at, ZONE)), 0, orders, "now"));
  }
});
afterAll(async () => { vi.useRealTimers(); await runtime?.dispose(); });
// a push service that takes every ring
beforeEach(() => { vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 201 }))); return () => { vi.unstubAllGlobals(); }; });

const group = (id: string, answers = 2) => ({ id, title: { en: id }, values: Array.from({ length: answers }, (_, i) => `Answer ${i + 1}`) });
const groups = (count: number) => Array.from({ length: count }, (_, i) => group(`g${i + 1}`));
function item(id: string, options: unknown[] = []) { return { id, productCode: id, title: { en: id }, options, priceMinor: 1000, visible: true, priceVisible: true }; }
const items = (count: number) => Array.from({ length: count }, (_, i) => item(`item-${i + 1}`));
async function saveMenu(products: unknown[]) {
  const row = await env.DB.prepare("SELECT revision FROM page_catalogs WHERE page_id='np'").first<{ revision: number }>();
  return ask(`${base}/catalog`, "PUT", { expectedRevision: row!.revision, products });
}
/** Saves the page's draft with these parts changed. */
async function savePage(change: Record<string, unknown>) {
  const row = await env.DB.prepare(`SELECT s.content_json AS json,p.draft_revision AS revision FROM page_sections s JOIN business_pages p ON p.id=s.page_id
    WHERE s.page_id='np' AND s.section_kind='profile-view'`).first<{ json: string; revision: number }>();
  return ask(`${base}/sections/profile-view`, "PUT", { expectedRevision: row!.revision, content: { ...JSON.parse(row!.json) as Record<string, unknown>, ...change } });
}

const plans = [1, 2, 3].flatMap((tier) => [false, true].map((pro) => ({ tier, pro, plan: `Tier ${tier}${pro ? " Pro" : ""}` })));

describe.each(plans)("$plan", ({ tier, pro }) => {
  const menu = tier >= 2, top = tier === 3;

  beforeAll(async () => {
    const { body } = await ask("/admin/businesses/nb/plan-tier", "GET", undefined, staff);
    const changed = await ask("/admin/businesses/nb/plan-tier", "PUT", { tier, pro, reason: "Matrix", expectedRevision: body.revision }, staff);
    expect(changed).toMatchObject({ status: 200, body: { tier, pro, republished: [{ pageId: "np", republished: true }] } });
  });

  it(`items: ${["no menu", "60", "300"][tier - 1]}`, async () => {
    if (!menu) return expect(await saveMenu([item("tea")])).toMatchObject({ status: 403, body: { error: "catalog_not_entitled" } });
    expect((await saveMenu([item("tea")])).status).toBe(200);
    expect((await saveMenu(items(top ? 300 : 60))).status).toBe(200);
    expect(await saveMenu(items(top ? 301 : 61))).toMatchObject(top ? { status: 400, body: { error: "catalog_product_limit" } } : overLimit("plan_item_limit", 60));
    expect((await saveMenu([item("tea")])).status).toBe(200);
  });

  it(`choices on one item and answers in one choice: ${["no menu", "3 and 20", "the technical limits"][tier - 1]}`, async () => {
    if (!menu) return expect(await saveMenu([item("a", groups(1))])).toMatchObject({ status: 403, body: { error: "catalog_not_entitled" } });
    expect((await saveMenu([item("tea")])).status).toBe(200);
    expect((await saveMenu([item("a", groups(3))])).status).toBe(200);
    expect(await saveMenu([item("a", groups(4))])).toMatchObject(top ? { status: 200 } : overLimit("plan_choice_limit", 3));
    expect((await saveMenu([item("b", [group("g1", 20)])])).status).toBe(200);
    expect(await saveMenu([item("b", [group("g1", 21)])])).toMatchObject(top ? { status: 200 } : overLimit("plan_answer_limit", 20));
    if (top) {
      expect((await saveMenu([item("b", [group("g1", 100)])])).status).toBe(200);
      expect(await saveMenu([item("b", [group("g1", 101)])])).toMatchObject({ status: 400, body: { error: "invalid_catalog_options" } });
    }
    expect((await saveMenu([item("tea")])).status).toBe(200);
  });

  it(`photos on one page: ${["35", "120", "no limit"][tier - 1]}`, async () => {
    const limit = tier === 1 ? 35 : 120;
    const gallery = (...ids: number[]) => ({ gallery: ids.map((id) => ({ src: "", alt: `Photo ${id}`, mediaAssetId: `photo-${id}` })) });
    await run("DELETE FROM page_media_references WHERE page_id='np' AND reference_key LIKE 'section:extra:%'");
    expect((await savePage(gallery())).status).toBe(200);
    await run(...Array.from({ length: limit - 1 }, (_, i) => `INSERT INTO page_media_references (page_id,media_asset_id,reference_key,created_at)
      VALUES ('np','photo-${i}','section:extra:${i}','now')`));
    expect((await savePage(gallery(limit - 1))).status).toBe(200);
    expect(await savePage(gallery(limit - 1, limit))).toMatchObject(top ? { status: 200 } : { status: 409, body: { error: "image_count_limit_exceeded" } });
    await run("DELETE FROM page_media_references WHERE page_id='np' AND reference_key LIKE 'section:extra:%'");
    expect((await savePage(gallery())).status).toBe(200);
  });

  it(`the live page: ${menu ? "live orders and the waiter page" : "no orders and no waiter page"}, the press counter ${pro ? "on" : "off"} it`, async () => {
    const row = await env.DB.prepare("SELECT pp.html_key AS htmlKey FROM business_pages p JOIN page_publications pp ON pp.id=p.published_publication_id WHERE p.id='np'")
      .first<{ htmlKey: string }>();
    const html = await (await env.PUBLIC_OUTPUT.get(row!.htmlKey))!.text();
    expect(html.includes('"publicPageSlug":"main"')).toBe(menu);
    expect(html.includes('"waiter":1')).toBe(menu);
    expect(html.includes("data-analytics-action=")).toBe(pro);
    expect((await call("/b/main/waiter")).status).toBe(menu ? 200 : 404);
  });

  it(`offers and checkout offers: ${menu ? "yes" : "no"}`, async () => {
    const id = `offer-${tier}-${pro ? "pro" : "plain"}`;
    if (menu) expect((await saveMenu([item("tea")])).status).toBe(200);
    const offer = await ask(`${base}/schedules/${id}`, "PUT", { kind: "offer", expectedRevision: 0, expectedGeneration: 0, timezone: "UTC", allDay: false,
      startsAtUtc: new Date(NOW + DAY_MS).toISOString(), endsAtUtc: new Date(NOW + 2 * DAY_MS).toISOString(),
      draft: { productIds: ["tea"], discount: { type: "percent", value: 20 } }, idempotencyKey: `save-${id}` });
    expect(offer).toMatchObject(menu ? { status: 200, body: { revision: 1 } } : notInPlan("offers", 2));

    expect((await savePage({ orderDeals: [] })).status).toBe(200);
    expect(await savePage({ orderDeals: [{ id: "one", kind: "order_off", on: true, pct: 10 }] })).toMatchObject(menu ? { status: 200 } : notInPlan("offers", 2));
    expect((await savePage({ orderDeals: [] })).status).toBe(200);
  });

  it(`live orders, group orders and the number of tables: ${menu ? "yes" : "no"}`, async () => {
    await run(`INSERT OR IGNORE INTO pager_push_subscriptions(id,page_id,endpoint,p256dh,auth,created_at,updated_at)
      VALUES ('ring','np','https://push.example.test/ring','${keys.p256dh}','${keys.auth}','now','now')`);
    const order = (members?: Array<{ phone: string }>) => ask("/api/pager/main", "POST", { idempotencyKey: crypto.randomUUID(), tableNumber: String(table += 1),
      customerName: "Sara", items: [{ name: "Tea", quantity: 1 }], ...(members ? { members } : {}) },
    { "content-type": "application/json", "cf-connecting-ip": "192.0.2.10", cookie: `nx_pager=${crypto.randomUUID()}` });
    const proof = "0123456789abcdef".repeat(2), friendId = createHash("sha256").update(Buffer.from(proof, "hex")).digest("hex").slice(0, 8);
    const live = { idFromName: (name: string) => name, get: () => ({ fetch: async () => new Response("open") }) };
    const friend = await app.request("/api/pager/main/friend", { headers: { Upgrade: "websocket", "Sec-WebSocket-Protocol": `${friendId}1798372800000, ${proof}` } },
      { ...env, ORDER_BOOK: live as unknown as NonNullable<Env["ORDER_BOOK"]> });

    expect(await ask(`${base}/pager/settings`, "PUT", { tableCount: 40 })).toMatchObject(menu ? { status: 200, body: { tableCount: 40 } } : notInPlan("cashierRing", 2));
    expect(await order()).toMatchObject(menu ? { status: 202, body: { accepted: true } } : notInPlan("cashierRing", 2));
    expect(await order([{ phone: "01022222222" }])).toMatchObject(menu ? { status: 202, body: { accepted: true } } : notInPlan("groupOrders", 2));
    expect(friend.status).toBe(menu ? 200 : 403);
  });

  it(`phones and staff: ${["none", "one phone, one cashier, one manager", "several phones, 50 staff"][tier - 1]}`, async () => {
    await run("DELETE FROM pager_push_subscriptions WHERE page_id='np'", "DELETE FROM counter_locks WHERE business_id='nb'", "DELETE FROM counter_cashiers WHERE business_id='nb'");
    const connect = (phone: string) => ask(`${base}/pager/subscriptions`, "POST", { endpoint: `https://push.example.test/${phone}`, keys });
    const hire = (name: string, role: "cashier" | "manager") => ask(`${base}/loyalty/cashiers`, "POST", { name, role, pin: String(pin += 1) });
    const counterPhone = (label: string) => ask(`${base}/loyalty/counter-phones`, "POST", { label });
    const limits = () => ask(`${base}/order-limits`, "PUT", { tableWaitingMax: 5, phoneGapMinutes: 1 });
    if (!menu) {
      for (const refused of [await connect("one"), await hire("Mona", "manager"), await counterPhone("Till")]) expect(refused).toMatchObject(notInPlan("cashierRing", 2));
      return expect(await limits()).toMatchObject(notInPlan("staffExtras", 3));
    }
    const second = (error: string) => top ? { status: 201 } : { status: 409, body: { error, requiredTier: 3 } };
    expect((await connect("one")).status).toBe(201);
    expect(await connect("two")).toMatchObject(top ? { status: 201 } : notInPlan("staffExtras", 3));
    expect((await hire("Mona", "manager")).status).toBe(201);
    expect((await hire("Omar", "cashier")).status).toBe(201);
    expect(await hire("Magdy", "manager")).toMatchObject(second("one_per_role_below_tier_4"));
    expect(await hire("Sara", "cashier")).toMatchObject(second("one_per_role_below_tier_4"));
    expect((await counterPhone("Till")).status).toBe(201);
    expect(await counterPhone("Garden")).toMatchObject(second("one_phone_below_tier_4"));
    expect(await limits()).toMatchObject(top ? { status: 200 } : notInPlan("staffExtras", 3));
    if (!top) return;
    await run(...Array.from({ length: 45 }, (_, i) => `INSERT INTO counter_cashiers (id,business_id,name,role,pin_salt,pin_hash,created_at,updated_at)
      VALUES ('staff-${i}','nb','Staff ${i}','cashier','${"0".repeat(32)}','${"0".repeat(64)}','now','now')`));
    expect((await hire("The fiftieth", "cashier")).status).toBe(201);
    expect(await hire("One more", "cashier")).toMatchObject({ status: 409, body: { error: "too_many_cashiers" } });
  });

  it(`loyalty and regular customers: ${top ? "yes" : "no"}`, async () => {
    const program = { enabled: true, stampsNeeded: 8, rewardEn: "A free coffee", rewardAr: "قهوة مجانية", cooldownMinutes: 60, cashierDailyCap: 100 };
    expect(await ask(`${base}/loyalty/settings`, "PUT", program)).toMatchObject(top ? { status: 200 } : notInPlan("loyalty", 3));
    const regulars = await ask(`${base}/pager/sales/regulars`);
    expect(regulars).toMatchObject(top ? { status: 200, body: { count: 1, customers: [{ ...SAMIR, orders: 3 }] } } : notInPlan("regulars", 3));
    expect(regulars.body.locked).toEqual(top && !pro ? { pro: true } : undefined);
  });

  it(`order history: ${menu ? pro ? "45 days" : "7 days" : "none"}`, async () => {
    const history = await ask(`${base}/pager/history`);
    if (!menu) return expect(history).toMatchObject(notInPlan("cashierRing", 2));
    expect(history).toMatchObject({ status: 200, body: { keptDays: pro ? 45 : 7 } });
    expect(history.body.locked).toEqual(pro ? undefined : { pro: true });
    // the last day inside the 7, and the first one past them
    expect(history.text).toContain("Week guest 0");
    const older = await ask(`${base}/pager/history?before=${dayAt(6)}`);
    expect(older.status).toBe(200);
    if (!pro) { expectNothingOld(history.text); return expectNothingOld(older.text); }
    expect(history.text + older.text).toContain("Guest aged 7");
    expect(history.text + older.text).toContain("Guest aged 44");
    expect(history.text + older.text).not.toContain("Guest aged 46");
  });

  it(`sales and best sellers: ${menu ? pro ? "all time and the full list" : "7 days and the top 3" : "none"}`, async () => {
    const sales = await ask(`${base}/pager/sales?all=1`);
    if (!menu) return expect(sales).toMatchObject(notInPlan("cashierRing", 2));
    expect(sales.status).toBe(200);
    if (!pro) {
      expectNothingOld(sales.text);
      expect(Object.keys(sales.body).sort()).toEqual(["days", "locked", "today", "top"]);
      expect((sales.body.top as Array<{ name: string }>).map((one) => one.name)).toEqual(["Dish one", "Dish two", "Dish three"]);
      return expect(sales.text).not.toContain("Dish four");
    }
    expect(sales.body.locked).toBeUndefined();
    for (const part of ["Dish four", "Dish aged 100", dayAt(100)]) expect(sales.text).toContain(part);
  });

  it(`advice: ${menu && pro ? top ? "with past guests" : "without past guests" : "none"}`, async () => {
    const advice = await ask(`${base}/pager/sales/advice`);
    if (!menu || !pro) return expect(advice).toMatchObject(notInPlan("fullSales", 2, !pro));
    expect(advice.status).toBe(200);
    expect(advice.text.includes(SAMIR.phone)).toBe(top);
    expect(advice.body.locked).toEqual(top ? undefined : { guests: { requiredTier: 3 } });
    if (!top) expect(advice.text).not.toMatch(/Samir|Guest aged|Week guest/);
  });

  it(`button presses and busy hours: ${pro ? "yes" : "no"}`, async () => {
    for (const path of ["tracking/report?lastDays=7", "orders/hours?lastDays=7"]) {
      expect(await ask(`${base}/${path}`), path).toMatchObject({ status: 200, body: pro ? { status: "available" } : { status: "not_in_plan", requiredTier: 1, requiredPro: true } });
    }
  });

  it(`the AI setup assistant: ${pro ? menu ? "all of it" : "the home page only" : "no"}`, async () => {
    const refused = notInPlan("aiOnboarding", 1, true);
    const brand = await ask(`${base}/onboarding/brand`, "POST", {});
    if (pro) expect(brand.status).not.toBe(403); else expect(brand).toMatchObject(refused);
    expect(await ask(`${base}/onboarding/menu`, "POST", {})).toMatchObject(!pro ? refused : menu ? { status: 400, body: { error: "nothing_to_read" } } : notInPlan("catalog", 2));
  });

  it(`the Telegram bot: ${top && pro ? "yes" : "no"}`, async () => {
    expect(await ask("/owner/businesses/nb/telegram/link-code", "POST", { pageId: "np" })).toMatchObject(top && pro ? { status: 201 } : notInPlan("telegramBot", 3, !pro));
  });
});
