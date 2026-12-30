// Owns the guest order limits as configured (owner, 2026-12-17): per phone 6, per IP 45 and per page 60 orders a minute,
// with the Wi-Fi form and loyalty card limits unchanged. Runs the real order route against Miniflare's rate-limit simulator
// at the limits wrangler.jsonc sets. Its windows follow the wall clock, so each check sends enough requests that one
// window must hold more than the limit, wherever a minute boundary falls.
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";

const migrations = resolve("infra/cloudflare/d1/migrations");
const receiverPublic = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
const authSecret = "BTBZMqHH6r4Tts7J_aSIgg";
const names = ["PAGER_IP_LIMITER", "PAGER_PAGE_LIMITER", "PAGER_DEDUPE_LIMITER", "PAGER_PHONE_LIMITER", "PAGER_ORDER_IP_LIMITER", "PAGER_ORDER_PAGE_LIMITER"] as const;

async function readLimits(file = "wrangler.jsonc"): Promise<Record<string, { limit: number; period: number }>> {
  const text = await readFile(resolve(file), "utf8");
  const out: Record<string, { limit: number; period: number }> = {};
  for (const name of names) {
    const match = new RegExp(`"name": "${name}"[^}]*"limit": (\\d+), "period": (\\d+)`).exec(text);
    if (!match) throw new Error(`no ${name} in ${file}`);
    out[name] = { limit: Number(match[1]), period: Number(match[2]) };
  }
  return out;
}

type Outcome = { status: number; code: string; orderId?: string };
let miniflare: Miniflare | undefined;

async function setup(): Promise<{ env: Env; lastRefuser: () => string; calls: string[] }> {
  const limits = await readLimits();
  miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
    d1Databases: { DB: `phone-limit-${crypto.randomUUID()}` }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false,
    ratelimits: Object.fromEntries(names.map((name, i) => [name, { namespace_id: String(1001 + i), simple: limits[name]! }])) } as never));
  const bindings = await miniflare.getBindings<Record<string, { limit(o: { key: string }): Promise<{ success: boolean }> }>>();
  let refuser = "";
  const calls: string[] = [];   // every limiter asked, as "NAME key"
  const wrap = (name: string) => ({ limit: async (options: { key: string }) => {
    calls.push(`${name} ${options.key}`);
    const result = await bindings[name]!.limit(options); if (!result.success) refuser = name; return result; } });
  const DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
  for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
    const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
    for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
      if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
    }
  }
  await DB.batch([
    DB.prepare("INSERT INTO businesses (id,name,plan_tier,plan_pro,created_at,updated_at) VALUES ('cafe','Cafe','T3',1,'now','now')"),
    DB.prepare("INSERT INTO business_pages (id,business_id,title,slug,page_kind,created_at,updated_at) VALUES ('cafe-main','cafe','Main','cafe-main','main','now','now')"),
    DB.prepare(`INSERT INTO page_publications (id,page_id,business_id,version,snapshot_json,manifest_json,html_key,html_sha256,html_bytes,verified_at,created_at)
      VALUES ('cafe-pub','cafe-main','cafe',1,'{}','{}','cafe.html','${"a".repeat(64)}',0,'now','now')`),
    DB.prepare("UPDATE business_pages SET published_publication_id='cafe-pub' WHERE id='cafe-main'"),
    DB.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('cafe-main','cafe-main','canonical','now')"),
    DB.prepare(`INSERT INTO pager_push_subscriptions(id,page_id,endpoint,p256dh,auth,created_at,updated_at)
      VALUES ('s1','cafe-main','https://push.example.test/s1','${receiverPublic}','${authSecret}','now','now')`),
  ]);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 201 })));
  const env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false",
    OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience", DB,
    PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT"), PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA"),
    LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE"), ASSETS: { fetch: async () => new Response("not found", { status: 404 }) },
    VAPID_PUBLIC_KEY: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
    VAPID_PRIVATE_KEY: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", VAPID_SUBJECT: "mailto:pager@example.test",
    ...Object.fromEntries(names.map((name) => [name, wrap(name)])),
  } as unknown as Env;
  return { env, lastRefuser: () => refuser, calls };
}

async function order(env: Env, lastRefuser: () => string, o: { ip: string; cookie?: string; table: string; key?: string }): Promise<Outcome> {
  const headers: Record<string, string> = { "content-type": "application/json", "cf-connecting-ip": o.ip };
  if (o.cookie) headers.cookie = `nx_pager=${o.cookie}`;
  const body = { idempotencyKey: o.key ?? crypto.randomUUID(), tableNumber: o.table, customerName: "Guest", items: [{ name: "Tea", quantity: 1 }] };
  const response = await app.request("/api/pager/cafe-main", { method: "POST", headers, body: JSON.stringify(body) }, env);
  const json = await response.json() as { error?: string; reason?: string; orderId?: string };
  const code = response.status === 202 ? "accepted" : json.error === "rate_limited" ? `rate_limited:${lastRefuser()}` : `${json.error}${json.reason ? `:${json.reason}` : ""}`;
  return { status: response.status, code, ...(json.orderId ? { orderId: json.orderId } : {}) };
}

// The guest page's order status check and cancel (sent-order.js). An unknown order id answers 404 once past the limits.
async function check(env: Env, lastRefuser: () => string, o: { ip: string; cookie?: string; path?: "status" | "cancel" }): Promise<Outcome> {
  const headers: Record<string, string> = { "content-type": "application/json", "cf-connecting-ip": o.ip };
  if (o.cookie) headers.cookie = `nx_pager=${o.cookie}`;
  const response = await app.request(`/api/pager/cafe-main/${o.path ?? "status"}`, { method: "POST", headers, body: JSON.stringify({ orderId: crypto.randomUUID() }) }, env);
  return { status: response.status, code: response.status === 429 ? `rate_limited:${lastRefuser()}` : "answered" };
}

afterEach(async () => { vi.unstubAllGlobals(); await miniflare?.dispose(); miniflare = undefined; });
const accepted = (outcomes: Outcome[]) => outcomes.filter((outcome) => outcome.status === 202).length;

describe("guest order limits on one café Wi-Fi", () => {
  it("lets 30 guests on one IP, each with their own phone, all order within the minute", async () => {
    const { env, lastRefuser } = await setup();
    const outcomes: Outcome[] = [];
    for (let i = 1; i <= 30; i += 1) outcomes.push(await order(env, lastRefuser, { ip: "198.51.100.7", cookie: crypto.randomUUID(), table: `T${i}` }));
    // Before 2026-12-17 the IP limit (15 a minute) refused the 16th guest here.
    expect(outcomes.map((outcome) => outcome.code)).toEqual(Array(30).fill("accepted"));
  });

  it("stops one phone at its own limit, and other guests on the same IP still order", async () => {
    const { env, lastRefuser } = await setup();
    const phone = crypto.randomUUID();
    const spam: Outcome[] = [];
    for (let i = 1; i <= 13; i += 1) spam.push(await order(env, lastRefuser, { ip: "198.51.100.7", cookie: phone, table: `S${i}` }));
    expect(spam.map((outcome) => outcome.code)).toContain("rate_limited:PAGER_PHONE_LIMITER");
    expect(accepted(spam)).toBeLessThanOrEqual(2);   // the order book's one order per phone every 2 minutes
    const others: Outcome[] = [];
    for (let i = 1; i <= 10; i += 1) others.push(await order(env, lastRefuser, { ip: "198.51.100.7", cookie: crypto.randomUUID(), table: `G${i}` }));
    expect(others.map((outcome) => outcome.code)).toEqual(Array(10).fill("accepted"));
  });

  it("holds requests with no phone cookie on one IP to the IP ceiling", async () => {
    const { env, lastRefuser } = await setup();
    const outcomes: Outcome[] = [];
    for (let i = 1; i <= 100; i += 1) outcomes.push(await order(env, lastRefuser, { ip: "198.51.100.66", table: `T${i}` }));
    expect(outcomes.map((outcome) => outcome.code)).toContain("rate_limited:PAGER_ORDER_IP_LIMITER");
    expect(accepted(outcomes)).toBeLessThanOrEqual(90);
  });

  it("holds one café's orders from many IPs to the page limit", async () => {
    const { env, lastRefuser } = await setup();
    const outcomes: Outcome[] = [];
    for (let i = 1; i <= 130; i += 1) outcomes.push(await order(env, lastRefuser, { ip: `192.0.2.${i}`, cookie: crypto.randomUUID(), table: `T${i}` }));
    expect(outcomes.map((outcome) => outcome.code)).toContain("rate_limited:PAGER_ORDER_PAGE_LIMITER");
    expect(accepted(outcomes)).toBeLessThanOrEqual(120);
  });

  it("configures the same limits for local, the owner demo, the hosted demo and staging, and keeps the Wi-Fi form and loyalty limits", async () => {
    const expected = { PAGER_PHONE_LIMITER: 6, PAGER_ORDER_IP_LIMITER: 45, PAGER_ORDER_PAGE_LIMITER: 60, PAGER_IP_LIMITER: 15, PAGER_PAGE_LIMITER: 30, PAGER_DEDUPE_LIMITER: 1 };
    for (const file of ["wrangler.jsonc", "wrangler.owner-demo.jsonc"]) {
      const limits = await readLimits(file);
      expect(Object.fromEntries(Object.entries(limits).map(([name, value]) => [name, value.limit])), file).toEqual(expected);
      expect(Object.values(limits).every((value) => value.period === 60), file).toBe(true);
    }
    for (const file of ["scripts/build-demo-hosted.mjs", "scripts/build-staging-hosted.mjs"]) {
      const text = await readFile(resolve(file), "utf8");
      for (const [name, limit] of Object.entries(expected)) {
        expect(text, `${file} ${name}`).toMatch(new RegExp(`name: "${name}", namespace_id: "\\d+", simple: \\{ limit: ${limit}, period: 60 \\}`));
      }
      const ids = [...text.matchAll(/namespace_id: "(\d+)"/g)].map((match) => match[1]);
      expect(new Set(ids).size, `${file} namespace ids are unique`).toBe(ids.length);
    }
  });
});

describe("guest order status and cancel on one café Wi-Fi", () => {
  it("answers 30 guests on one IP, each with their own phone, checking their orders within the minute", async () => {
    const { env, lastRefuser } = await setup();
    const outcomes: Outcome[] = [];
    for (let i = 1; i <= 30; i += 1) outcomes.push(await check(env, lastRefuser, { ip: "198.51.100.7", cookie: crypto.randomUUID(), path: i % 5 ? "status" : "cancel" }));
    // Before 2026-12-17 status and cancel shared 15 a minute per IP, so the 16th guest here waited.
    expect(outcomes.map((outcome) => outcome.code)).toEqual(Array(30).fill("answered"));
  });

  it("stops one phone checking over and over at its own limit, and other guests on the same IP are still answered", async () => {
    const { env, lastRefuser } = await setup();
    const phone = crypto.randomUUID();
    const spam: Outcome[] = [];
    for (let i = 1; i <= 13; i += 1) spam.push(await check(env, lastRefuser, { ip: "198.51.100.7", cookie: phone }));
    expect(spam.map((outcome) => outcome.code)).toContain("rate_limited:PAGER_PHONE_LIMITER");
    const others: Outcome[] = [];
    for (let i = 1; i <= 10; i += 1) others.push(await check(env, lastRefuser, { ip: "198.51.100.7", cookie: crypto.randomUUID() }));
    expect(others.map((outcome) => outcome.code)).toEqual(Array(10).fill("answered"));
  });

  it("holds checks with no phone cookie on one IP to the IP ceiling", async () => {
    const { env, lastRefuser } = await setup();
    const outcomes: Outcome[] = [];
    for (let i = 1; i <= 100; i += 1) outcomes.push(await check(env, lastRefuser, { ip: "198.51.100.66" }));
    expect(outcomes.map((outcome) => outcome.code)).toContain("rate_limited:PAGER_ORDER_IP_LIMITER");
    expect(outcomes.filter((outcome) => outcome.code === "answered").length).toBeLessThanOrEqual(90);
  });

  it("counts checks apart from orders, so a phone that checked its last order can still order", async () => {
    const { env, lastRefuser } = await setup();
    const phone = crypto.randomUUID();
    for (let i = 1; i <= 6; i += 1) await check(env, lastRefuser, { ip: "198.51.100.7", cookie: phone });
    expect((await order(env, lastRefuser, { ip: "198.51.100.7", cookie: phone, table: "T1" })).code).toBe("accepted");
  });
});

// A phone on weak Wi-Fi sends its order again with the same idempotency key when the answer never came (cart.js keeps the
// key for the same cart). The order went through the first time: the retry gets the same answer, uses none of the order
// limits and rings no one again. Only the same phone (its cookie, or its address when the cookie never arrived) gets it.
describe("a retry of an order that went through", () => {
  const pushes = () => (fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls.filter(([url]) => String(url).startsWith("https://push.example.test/")).length;
  /** The windows follow the wall clock: an order and its retries go in one minute, so none starts in the last seconds of it. */
  const inOneMinute = async () => { const left = 60_000 - Date.now() % 60_000; if (left < 8_000) await new Promise((done) => setTimeout(done, left + 100)); };
  const orderLimits = (calls: string[]) => calls.filter((call) => /^PAGER_ORDER_(IP|PAGE)_LIMITER /.test(call) || /^PAGER_PHONE_LIMITER (?!replay:)/.test(call));

  it("answers the same phone 202 with the same order id, rings staff once and counts no order limit", async () => {
    const { env, lastRefuser, calls } = await setup();
    const phone = crypto.randomUUID(), key = crypto.randomUUID();
    await inOneMinute();
    const first = await order(env, lastRefuser, { ip: "198.51.100.7", cookie: phone, table: "T1", key });
    expect(first).toEqual({ status: 202, code: "accepted", orderId: key });
    const countedBefore = orderLimits(calls).length;
    const retries: Outcome[] = [];
    for (let i = 1; i <= 3; i += 1) retries.push(await order(env, lastRefuser, { ip: "198.51.100.7", cookie: phone, table: "T1", key }));
    expect(retries).toEqual(Array(3).fill({ status: 202, code: "accepted", orderId: key }));
    expect(orderLimits(calls).length).toBe(countedBefore);
    expect(pushes()).toBe(1);
  });

  it("answers a phone whose first answer (and its cookie) was lost by its address", async () => {
    const { env, lastRefuser } = await setup();
    const key = crypto.randomUUID();
    await inOneMinute();
    expect((await order(env, lastRefuser, { ip: "198.51.100.8", table: "T2", key })).code).toBe("accepted");
    expect(await order(env, lastRefuser, { ip: "198.51.100.8", table: "T2", key })).toEqual({ status: 202, code: "accepted", orderId: key });
    expect(pushes()).toBe(1);
  });

  it("does not answer another phone that sends the same order id", async () => {
    const { env, lastRefuser } = await setup();
    const key = crypto.randomUUID();
    await inOneMinute();
    expect((await order(env, lastRefuser, { ip: "198.51.100.9", cookie: crypto.randomUUID(), table: "T3", key })).code).toBe("accepted");
    // another phone on the same Wi-Fi, a phone without a cookie elsewhere, and another phone elsewhere
    for (const other of [{ ip: "198.51.100.9", cookie: crypto.randomUUID() }, { ip: "203.0.113.4" }, { ip: "203.0.113.5", cookie: crypto.randomUUID() }]) {
      const outcome = await order(env, lastRefuser, { ...other, table: "T3", key });
      expect(outcome.status).toBe(429);
      expect(outcome.orderId).toBeUndefined();
    }
    expect(pushes()).toBe(1);
  });
});
