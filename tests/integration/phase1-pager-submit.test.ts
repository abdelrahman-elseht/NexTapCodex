// Owns public pager submission, push cleanup, limiter, and test-ring integration coverage.
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { ORDER_BODY_MAX_BYTES } from "../../workers/phase1-foundation/src/routes/pager";
import { orderBook, type OrderBook } from "../../workers/phase1-foundation/src/domain/order-book";
import type * as PagerPush from "../../workers/phase1-foundation/src/domain/pager-push";
import { forgetOrderPages } from "../../workers/phase1-foundation/src/domain/order-page-memory";
type PagerPushModule = typeof PagerPush;

// Wraps the real sender so tests can read the message each order sent (what staff phones get), not just that one went out.
vi.mock("../../workers/phase1-foundation/src/domain/pager-push", async (original) => {
  const real: Record<string, unknown> = await original();
  return { ...real, sendPager: vi.fn(real.sendPager as (...args: unknown[]) => unknown) };
});

const migrations = resolve("infra/cloudflare/d1/migrations");
const submitUrl = "/api/pager/pager-branch";
const ownerHeaders = { "content-type": "application/json", "x-local-test-owner": "pager-owner",
  "x-local-test-owner-email": "pager-owner@example.test", "x-owner-grant-revision": "1", "x-owner-service-revision": "1",
  "x-owner-assignment-revision": "1", "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" };
const ownerBase = "/owner/businesses/pager-business/pages/pager-branch/pager";
const goodBody = { idempotencyKey: "11111111-1111-4111-8111-111111111111", tableNumber: "A3", customerName: "Ahmed", items: [{ name: "Falafel wrap", quantity: 2 }] };
const receiverPublic = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
const testVapidPublic = "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
const testVapidPrivate = "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw";
const authSecret = "BTBZMqHH6r4Tts7J_aSIgg";

describe("guest pager submission", () => {
  let miniflare: Miniflare;
  let env: Env;
  let deniedLimiter: string | null;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    forgetOrderPages();   // every test opens a new database with the same slugs and publication ids
    deniedLimiter = null;
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-pager-submit" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    const DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false",
      OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience", DB,
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"],
      PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
      ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"],
      VAPID_PUBLIC_KEY: testVapidPublic, VAPID_PRIVATE_KEY: testVapidPrivate, VAPID_SUBJECT: "mailto:pager@example.test",
      PAGER_IP_LIMITER: { limit: async () => ({ success: deniedLimiter !== "ip" }) },
      PAGER_PAGE_LIMITER: { limit: async () => ({ success: deniedLimiter !== "page" }) },
      PAGER_DEDUPE_LIMITER: { limit: async () => ({ success: deniedLimiter !== "dedupe" }) },
      // The order route's own limits (owner decision 2026-12-17): per phone, a ceiling per guest address, and per page.
      PAGER_PHONE_LIMITER: { limit: async () => ({ success: deniedLimiter !== "phone" }) },
      PAGER_ORDER_IP_LIMITER: { limit: async () => ({ success: deniedLimiter !== "ip" }) },
      PAGER_ORDER_PAGE_LIMITER: { limit: async () => ({ success: deniedLimiter !== "page" }) },
    };
    await DB.batch([
      DB.prepare("INSERT INTO businesses (id,name,plan_tier,plan_pro,created_at,updated_at) VALUES ('pager-business','Pager','T3',1,'now','now')"),
      DB.prepare("INSERT INTO business_pages (id,business_id,title,slug,page_kind,created_at,updated_at) VALUES ('pager-main','pager-business','Main','pager-main','main','now','now')"),
      DB.prepare("INSERT INTO business_pages (id,business_id,parent_page_id,title,slug,page_kind,created_at,updated_at) VALUES ('pager-branch','pager-business','pager-main','Branch','pager-branch','branch','now','now')"),
      // One main page per business is a schema invariant, so the main-page 404 case uses its own business.
      DB.prepare("INSERT INTO businesses (id,name,plan_tier,plan_pro,created_at,updated_at) VALUES ('pager-other-business','Other','T3',1,'now','now')"),
      DB.prepare("INSERT INTO business_pages (id,business_id,title,slug,page_kind,created_at,updated_at) VALUES ('pager-other-main','pager-other-business','Other Main','pager-other-main','main','now','now')"),
      DB.prepare(`INSERT INTO page_publications (id,page_id,business_id,version,snapshot_json,manifest_json,html_key,html_sha256,html_bytes,verified_at,created_at)
        VALUES ('pager-pub','pager-branch','pager-business',1,'{}','{}','pager.html','${"a".repeat(64)}',0,'now','now')`),
      DB.prepare("UPDATE business_pages SET published_publication_id='pager-pub' WHERE id='pager-branch'"),
      DB.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('pager-branch','pager-branch','canonical','now'),('pager-other-main','pager-other-main','canonical','now')"),
      DB.prepare("INSERT INTO owner_business_grant_state (business_id,revision,updated_at) VALUES ('pager-business',1,'now')"),
      DB.prepare("INSERT INTO owner_identities (id,issuer,subject,verified_email,email_key,created_at,updated_at) VALUES ('pager-owner-id','https://owner.cloudflareaccess.com','pager-owner','pager-owner@example.test','pager-owner@example.test','now','now')"),
      DB.prepare("INSERT INTO owner_identities (id,issuer,subject,verified_email,email_key,created_at,updated_at) VALUES ('pager-collab-id','https://owner.cloudflareaccess.com','pager-collab','pager-collab@example.test','pager-collab@example.test','now','now')"),
      DB.prepare("INSERT INTO owner_memberships (id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('pager-owner-member','pager-owner-id','pager-business','owner',1,'now','now'),('pager-collab-member','pager-collab-id','pager-business','staff',1,'now','now')"),
      DB.prepare("INSERT INTO owner_service_settings (business_id,enabled,grant_revision,updated_at) VALUES ('pager-business',1,1,'now')"),
      DB.prepare("INSERT INTO owner_page_assignment_state (page_id,revision,updated_at) VALUES ('pager-branch',1,'now')"),
      DB.prepare("INSERT INTO owner_page_module_assignments (page_id,module_id,assigned,revision,updated_at) VALUES ('pager-branch','profile',1,1,'now')"),
      DB.prepare("INSERT INTO owner_page_grants (membership_id,business_id,page_id,capability,active,revision,updated_at) VALUES ('pager-collab-member','pager-business','pager-branch','page:read',1,1,'now')"),
    ]);
    fetchMock = vi.fn(async () => new Response(null, { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const push = await import("../../workers/phase1-foundation/src/domain/pager-push");
    push.pagerPublicKeyCacheBust();
  });

  afterEach(async () => { vi.unstubAllGlobals(); vi.restoreAllMocks(); await miniflare?.dispose(); });

  async function addSubscription(id: string): Promise<void> {
    await env.DB.prepare(`INSERT INTO pager_push_subscriptions(id,page_id,endpoint,p256dh,auth,created_at,updated_at)
      VALUES (?, 'pager-branch', ?, ?, ?, 'now','now')`).bind(id, `https://push.example.test/${id}`, receiverPublic, authSecret).run();
    const push = await import("../../workers/phase1-foundation/src/domain/pager-push"); push.pagerPublicKeyCacheBust("pager-branch");
  }
  // Each call is a new guest phone unless the body names one, so the one-order-per-phone limit stays out of the other tests.
  const newPhone = () => ({ cookie: `nx_pager=${crypto.randomUUID()}` });
  const submit = (body: unknown = goodBody) => app.request(submitUrl, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.10", ...newPhone() }, body: JSON.stringify(body) }, env);

  // Taking a helper's orders away does not know which phone is theirs (a phone is not tied to a person), so the owner
  // removes it in the same step (apps/owner/screens/team/remove-phones.tsx). This is what that removal must do.
  it("sends a helper's phone nothing once their order access is taken away and the owner removes it", async () => {
    const helper = { ...ownerHeaders, "x-local-test-owner": "pager-collab", "x-local-test-owner-email": "pager-collab@example.test" };
    const grants = "/owner/businesses/pager-business/collaborators/pager-collab-member/grants";
    let fences: Record<string, string> = ownerHeaders;
    const save = async (capabilities: string[], membershipRevision: number) => {
      const state = await env.DB.prepare("SELECT revision FROM owner_business_grant_state WHERE business_id='pager-business'").first<{ revision: number }>();
      const response = await app.request(grants, { method: "PUT", headers: { ...fences, "x-expected-grant-revision": String(state!.revision), "idempotency-key": crypto.randomUUID() },
        body: JSON.stringify({ pageId: "pager-branch", expectedMembershipRevision: membershipRevision, capabilities }) }, env);
      expect(response.status).toBe(200);
      fences = { ...fences, "x-owner-grant-revision": response.headers.get("x-owner-grant-revision")! };
    };
    // A helper's request carries the revisions their membership and grants have now.
    const asHelper = async () => ({ ...helper,
      "x-owner-grant-revision": String((await env.DB.prepare("SELECT grant_revision AS r FROM owner_memberships WHERE id='pager-collab-member'").first<{ r: number }>())!.r),
      "x-owner-page-grant-revision": String((await env.DB.prepare("SELECT MAX(revision) AS r FROM owner_page_grants WHERE membership_id='pager-collab-member'").first<{ r: number }>())!.r) });
    const connect = async (headers: Record<string, string>, name: string) => app.request(`${ownerBase}/subscriptions`, { method: "POST", headers,
      body: JSON.stringify({ endpoint: `https://push.example.test/${name}`, keys: { p256dh: receiverPublic, auth: authSecret } }) }, env);
    const rung = () => fetchMock.mock.calls.map(([url]) => String(url).split("/").pop()).sort();

    expect((await connect(ownerHeaders, "owner-phone")).status).toBe(201);
    await save(["page:read", "page:edit"], 1);
    const connected = await connect(await asHelper(), "helper-phone");
    expect(connected.status).toBe(201);
    const { id } = await connected.json() as { id: string };
    expect((await submit()).status).toBe(202);
    expect(rung()).toEqual(["helper-phone", "owner-phone"]);

    await save([], 2);
    expect((await app.request(`${ownerBase}/subscriptions/${id}`, { method: "DELETE", headers: fences }, env)).status).toBe(204);
    fetchMock.mockClear();
    expect((await submit({ ...goodBody, idempotencyKey: "22222222-2222-4222-8222-222222222222", tableNumber: "A4" })).status).toBe(202);
    expect(rung()).toEqual(["owner-phone"]);
    // Nor can the helper connect it again, or open the live connection that hears of orders which rang no phone.
    expect((await connect(await asHelper(), "helper-phone")).status).toBe(403);
    const now = await asHelper();
    // A live connection names its revisions in the address.
    const live = `${ownerBase}/live?g=${now["x-owner-grant-revision"]}&s=1&a=1&m=1&pg=${now["x-owner-page-grant-revision"]}`;
    expect((await app.request(live, { headers: { ...helper, upgrade: "websocket", origin: "http://localhost" } }, env)).status).toBe(403);
  });

  it("returns 202 when delivered and when one of several devices fails", async () => {
    await addSubscription("s1");
    expect((await submit()).status).toBe(202);
    await addSubscription("s2");
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => String(input).endsWith("/s2") ? new Response(null, { status: 503 }) : new Response(null, { status: 201 }));
    expect((await submit({ ...goodBody, idempotencyKey: "22222222-2222-4222-8222-222222222222" })).status).toBe(202);
  });

  it("sets a returning phone's cookie again on an accepted order, the same value on the path the gift PIN's calls are under", async () => {
    await addSubscription("s1");
    const { cookie } = newPhone();
    const response = await app.request(submitUrl, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(goodBody) }, env);
    expect(response.status).toBe(202);
    expect(response.headers.get("set-cookie")).toContain(`${cookie}; Max-Age=2592000; Path=/api; HttpOnly; Secure; SameSite=Strict`);
  });

  it("answers the guest once one phone has it and retries the failed phone once after the response", async () => {
    await addSubscription("s1"); await addSubscription("s2");
    let s2Calls = 0;
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => String(input).endsWith("/s2") && ++s2Calls === 1 ? new Response(null, { status: 503 }) : new Response(null, { status: 201 }));
    const later: Promise<unknown>[] = [];
    const ctx = { waitUntil: (work: Promise<unknown>) => { later.push(work); }, passThroughOnException: () => {}, props: {} };
    const response = await app.request(submitUrl, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.10" }, body: JSON.stringify(goodBody) }, env, ctx as never);
    expect(response.status).toBe(202); expect(s2Calls).toBe(1); expect(later).toHaveLength(1);
    await Promise.all(later);
    expect(s2Calls).toBe(2); expect(fetchMock.mock.calls.filter(([input]) => String(input).endsWith("/s1"))).toHaveLength(1);
  });

  it("retries a lone phone before answering, so a brief push-service error does not lose the order", async () => {
    await addSubscription("s1");
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 502 }));
    expect((await submit()).status).toBe(202);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns 503 when every delivery fails or times out, and when there are no subscriptions", async () => {
    expect((await submit()).status).toBe(503);
    await addSubscription("failed"); fetchMock.mockResolvedValue(new Response(null, { status: 500 }));
    expect((await submit({ ...goodBody, idempotencyKey: "33333333-3333-4333-8333-333333333333" })).status).toBe(503);
    fetchMock.mockRejectedValue(new DOMException("timeout", "TimeoutError"));
    expect((await submit({ ...goodBody, idempotencyKey: "44444444-4444-4444-8444-444444444444" })).status).toBe(503);
  });

  it.each([404, 410])("removes subscriptions returned as HTTP %i", async (status) => {
    await addSubscription(`dead-${status}`); fetchMock.mockResolvedValue(new Response(null, { status }));
    expect((await submit()).status).toBe(503);
    expect(await env.DB.prepare("SELECT id FROM pager_push_subscriptions WHERE id=?").bind(`dead-${status}`).first()).toBeNull();
  });

  // A refused dedupe is a retry of an order id seen this minute: it reads the slug's page and that page's order book
  // (phase1-pager-phone-limit.test.ts answers the phone that sent it); an id no order took answers 429 as before.
  it("returns 429 to a repeated order id that no order took, with one read of the slug", async () => {
    deniedLimiter = "dedupe";
    const queries: string[] = [], DB = env.DB;
    env = { ...env, DB: new Proxy(DB, { get: (target, name) => name === "prepare"
      ? (query: string) => { queries.push(query); return target.prepare(query); }
      : (Reflect.get(target, name) as unknown) }) };
    const response = await submit();
    expect(response.status).toBe(429); expect(response.headers.get("Retry-After")).toBe("60");
    // (without the ORDER_BOOK binding the order book is D1, and its tables are made on first use)
    expect(queries.filter((query) => !/order_book|order_held|order_ring/.test(query))).toEqual(["SELECT page_id AS pageId FROM slug_registry WHERE slug=?"]);
    expect(queries.some((query) => /FROM order_book WHERE id=/.test(query))).toBe(true);
  });

  it.each(["phone", "ip", "page"] as const)("returns 429 for the %s limiter before any D1 read", async (limiter) => {
    deniedLimiter = limiter;
    const read = vi.spyOn(env.DB, "prepare");
    const response = await submit();
    expect(response.status).toBe(429); expect(response.headers.get("Retry-After")).toBe("60"); expect(read).not.toHaveBeenCalled();
  });

  it.each([
    [{ ...goodBody, idempotencyKey: "bad" }], [{ ...goodBody, unexpected: true }], [{ ...goodBody, tableNumber: "bad table" }],
    [{ ...goodBody, items: [] }], [{ ...goodBody, items: [{ name: "", quantity: 1 }] }],
    [{ ...goodBody, items: [{ name: "x", quantity: 100 }] }], [{ ...goodBody, items: [{ name: "x", quantity: 1, options: Array(9).fill("x") }] }],
    [{ ...goodBody, note: "x".repeat(101) }], [{ ...goodBody, customerName: undefined }], [{ ...goodBody, customerName: "  " }],
    [{ ...goodBody, customerName: "x".repeat(41) }], [{ ...goodBody, customerName: "Ahmed\nTable 9" }],
  ])("rejects malformed submit bodies", async (body) => { expect((await submit(body)).status).toBe(400); });

  // The biggest order the customer page can send (pager-request.js cuts by characters): 40 lines, each an 80 character name
  // and 8 choices of 60, a full delivery form and a full group. Arabic takes 2 bytes a letter, an emoji 4.
  const biggestOrder = (letter: string) => {
    const text = (length: number) => letter.repeat(length);
    return { idempotencyKey: "55555555-5555-4555-8555-555555555555", mode: "delivery", customerName: text(40), phone: "01012345678",
      details: "x".repeat(200), building: "x".repeat(100), instructions: "x".repeat(100), note: "x".repeat(100),
      offers: Array.from({ length: 10 }, (_, index) => `offer-${index}`.padEnd(24, "x")),
      items: Array.from({ length: 40 }, () => ({ id: "i".repeat(64), name: text(80), quantity: 99, options: Array<string>(8).fill(text(60)) })),
      members: Array.from({ length: 30 }, () => ({ phone: "01012345678", name: text(40) })) };
  };

  it.each([["Arabic", "ق"], ["Chinese", "茶"]])("takes the biggest %s order the page allows, and its push still fits", async (_, letter) => {
    await addSubscription("s1");
    const order = biggestOrder(letter);
    expect((await submit(order)).status).toBe(202);
    const push = await import("../../workers/phase1-foundation/src/domain/pager-push");
    const { formatPagerPayload } = await vi.importActual<PagerPushModule>("../../workers/phase1-foundation/src/domain/pager-push");
    const message = vi.mocked(push.sendPager).mock.calls.at(-1)![2];
    expect(message.items).toHaveLength(40);
    expect(message.items![39]!.options).toHaveLength(8);
    expect(formatPagerPayload(message).length).toBeLessThanOrEqual(3993);
  });

  it("counts a line's name and choices in characters, as the page cuts them, so emoji are not refused", async () => {
    await addSubscription("s1");
    const body = (name: number, choice: number) => ({ ...goodBody, items: [{ name: "☕".concat("🍋".repeat(name - 1)), quantity: 1, options: ["🍋".repeat(choice)] }] });
    expect((await submit(body(80, 60))).status).toBe(202);
    expect((await submit({ ...body(81, 60), idempotencyKey: "55555555-5555-4555-8555-555555555551" })).status).toBe(400);
    expect((await submit({ ...body(80, 61), idempotencyKey: "55555555-5555-4555-8555-555555555552" })).status).toBe(400);
  });

  it("refuses a body over the limit, declared or not", async () => {
    await addSubscription("s1");
    const send = (body: string, headers: Record<string, string> = {}) => app.request(submitUrl, { method: "POST", headers: { "content-type": "application/json", ...newPhone(), ...headers }, body }, env);
    const fits = JSON.stringify(goodBody);
    const padded = fits + " ".repeat(ORDER_BODY_MAX_BYTES - new TextEncoder().encode(fits).length);
    expect((await send(padded)).status).toBe(202);
    expect((await send(`${padded} `)).status).toBe(400);
    expect((await send(fits, { "content-length": String(ORDER_BODY_MAX_BYTES + 1) })).status).toBe(400);
  });

  const submitTo = (slug: string) => app.request(`/api/pager/${slug}`, { method: "POST", headers: { "content-type": "application/json", ...newPhone() }, body: JSON.stringify(goodBody) }, env);
  const publish = (pageId: string, businessId: string) => env.DB.batch([
    env.DB.prepare(`INSERT INTO page_publications (id,page_id,business_id,version,snapshot_json,manifest_json,html_key,html_sha256,html_bytes,verified_at,created_at)
      VALUES (?,?,?,1,'{}','{}','main.html','${"b".repeat(64)}',0,'now','now')`).bind(`${pageId}-pub`, pageId, businessId),
    env.DB.prepare("UPDATE business_pages SET published_publication_id=? WHERE id=?").bind(`${pageId}-pub`, pageId),
  ]);

  it("returns 404 for unpublished pages", async () => {
    await env.DB.prepare("UPDATE business_pages SET published_publication_id=NULL WHERE id='pager-branch'").run();
    expect((await submit()).status).toBe(404);
    expect((await submitTo("pager-other-main")).status).toBe(404);
  });

  it("takes orders for the demo's own unpublished page only in a local or demo Worker", async () => {
    // The hosted demo's customer page is /local/preview/site; its page is never published, and orders must still ring.
    await env.DB.prepare("UPDATE business_pages SET published_publication_id=NULL WHERE id='pager-branch'").run();
    await addSubscription("demo-phone");
    const send = (key: string, overrides: Partial<Env>) => app.request(submitUrl, { method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.10", ...newPhone() },
      body: JSON.stringify({ ...goodBody, idempotencyKey: key }) }, { ...env, ...overrides });
    expect((await send("55555555-5555-4555-8555-555555555551", { LOCAL_DEMO_PAGE_SLUG: "pager-other-main" })).status).toBe(404);
    expect((await send("55555555-5555-4555-8555-555555555552", { APP_ENV: "production", LOCAL_DEMO_PAGE_SLUG: "pager-branch" })).status).toBe(404);
    expect((await send("55555555-5555-4555-8555-555555555553", { LOCAL_DEMO_PAGE_SLUG: "pager-branch" })).status).toBe(202);
  });

  it("refuses live orders below tier 2, except on the demo's own page", async () => {
    await addSubscription("tier-phone");
    await env.DB.prepare("UPDATE businesses SET plan_tier='T1' WHERE id='pager-business'").run();
    const refused = await submit({ ...goodBody, idempotencyKey: "66666666-6666-4666-8666-666666666661" });
    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual({ error: "feature_not_entitled", feature: "cashierRing", requiredTier: 2 });
    expect(fetchMock).not.toHaveBeenCalled();
    const demo = await app.request(submitUrl, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.10", ...newPhone() },
      body: JSON.stringify({ ...goodBody, idempotencyKey: "66666666-6666-4666-8666-666666666662" }) }, { ...env, LOCAL_DEMO_PAGE_SLUG: "pager-branch" });
    expect(demo.status).toBe(202);
    await env.DB.prepare("UPDATE businesses SET plan_tier='T2' WHERE id='pager-business'").run();
    expect((await submit({ ...goodBody, idempotencyKey: "66666666-6666-4666-8666-666666666663" })).status).toBe(202);
  });

  it("returns 404 for a main page whose business has branches", async () => {
    await env.DB.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('pager-main','pager-main','canonical','now')").run();
    await publish("pager-main", "pager-business");
    expect((await submitTo("pager-main")).status).toBe(404);
  });

  it("accepts the main page of a business with no branches", async () => {
    await publish("pager-other-main", "pager-other-business");
    // No device is connected to that page, so the page is found and the guest is told staff are unavailable.
    const response = await submitTo("pager-other-main");
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "staff_unavailable" });
  });

  it("returns staff_unavailable when VAPID configuration is missing", async () => {
    delete env.VAPID_PRIVATE_KEY;
    const response = await submit(); expect(response.status).toBe(503); expect(await response.json()).toEqual({ error: "staff_unavailable" });
    // The owner's test ring names the cause, so the screen can say the server is not set up.
    const ring = await app.request(`${ownerBase}/test-ring`, { method: "POST", headers: ownerHeaders, body: "{}" }, env);
    expect(ring.status).toBe(503); expect(await ring.json()).toEqual({ error: "pager_not_configured" });
  });

  it("supports test-ring success, failure, and authorization denial", async () => {
    const path = `${ownerBase}/test-ring`;
    await addSubscription("ring");
    expect((await app.request(path, { method: "POST", headers: ownerHeaders, body: "{}" }, env)).status).toBe(202);
    fetchMock.mockResolvedValue(new Response(null, { status: 503 }));
    const failed = await app.request(path, { method: "POST", headers: ownerHeaders, body: "{}" }, env);
    expect(failed.status).toBe(503);
    expect(await failed.json()).toEqual({ error: "ring_failed" });
    const collaborator = { ...ownerHeaders, "x-local-test-owner": "pager-collab", "x-local-test-owner-email": "pager-collab@example.test" };
    expect((await app.request(path, { method: "POST", headers: collaborator, body: "{}" }, env)).status).toBe(403);
  });

  describe("table count and waiter sections", () => {
    const tableBody = (table: string, key: string) => ({ ...goodBody, tableNumber: table, idempotencyKey: key });
    const owner = (path: string, method: string, body: unknown) => app.request(`${ownerBase}${path}`, { method, headers: ownerHeaders, body: JSON.stringify(body) }, env);
    const rung = () => fetchMock.mock.calls.map(([input]) => String(input).split("/").pop()).sort();

    it("accepts only tables 1 to the owner's count", async () => {
      await addSubscription("s1");
      expect((await owner("/settings", "PUT", { tableCount: 10 })).status).toBe(200);
      const outside = await submit(tableBody("11", "a1111111-1111-4111-8111-111111111111"));
      expect(outside.status).toBe(422);
      expect(await outside.json()).toEqual({ error: "table_out_of_range", tableCount: 10 });
      expect((await submit(tableBody("A3", "a2222222-2222-4222-8222-222222222222"))).status).toBe(422);
      expect((await submit(tableBody("10", "a3333333-3333-4333-8333-333333333333"))).status).toBe(202);
      expect((await owner("/settings", "PUT", { tableCount: null })).status).toBe(200);
      expect((await submit(tableBody("A3", "a4444444-4444-4444-8444-444444444444"))).status).toBe(202);
    });

    it("holds guests to a count saved on tier 2", async () => {
      await env.DB.prepare("UPDATE businesses SET plan_tier='T2' WHERE id='pager-business'").run();
      await addSubscription("s1");
      expect((await owner("/settings", "PUT", { tableCount: 6 })).status).toBe(200);
      const outside = await submit(tableBody("7", "a5555555-5555-4555-8555-555555555555"));
      expect(await outside.json()).toEqual({ error: "table_out_of_range", tableCount: 6 });
      expect((await submit(tableBody("6", "a6666666-6666-4666-8666-666666666666"))).status).toBe(202);
    });

    it("reads 05 and Arabic digits as the same table, for the count, the waiting limit and the waiter's section", async () => {
      for (const id of ["w1", "w2"]) await addSubscription(id);
      await owner("/settings", "PUT", { tableCount: 10 });
      await owner("/subscriptions/w1", "PATCH", { label: null, tables: "1-5" });
      await owner("/subscriptions/w2", "PATCH", { label: null, tables: "6-10" });
      fetchMock.mockClear();
      expect((await submit(tableBody("05", "d1111111-1111-4111-8111-111111111111"))).status).toBe(202);
      expect((await submit(tableBody("٥", "d2222222-2222-4222-8222-222222222222"))).status).toBe(202);
      expect(rung()).toEqual(["w1", "w1"]);
      expect((await submit(tableBody("5", "d3333333-3333-4333-8333-333333333333"))).status).toBe(202);
      // Three orders already wait for table 5, however it was typed.
      const fourth = await submit(tableBody("0005", "d4444444-4444-4444-8444-444444444444"));
      expect(fourth.status).toBe(429);
      expect(await fourth.json()).toMatchObject({ reason: "table" });
      expect((await submit(tableBody("١١", "d5555555-5555-4555-8555-555555555555"))).status).toBe(422);
      expect((await submit(tableBody("0", "d6666666-6666-4666-8666-666666666666"))).status).toBe(422);
    });

    it("rings the waiter for that table, phones with every table, and everyone for a table no one has", async () => {
      for (const id of ["w1", "w2", "all"]) await addSubscription(id);
      await owner("/settings", "PUT", { tableCount: 20 });
      expect((await owner("/subscriptions/w1", "PATCH", { label: "Ahmed", tables: "1-5" })).status).toBe(200);
      expect((await owner("/subscriptions/w2", "PATCH", { label: "Mona", tables: "4-8, 10" })).status).toBe(200);
      fetchMock.mockClear();
      await submit(tableBody("2", "b1111111-1111-4111-8111-111111111111"));
      expect(rung()).toEqual(["all", "w1"]);
      fetchMock.mockClear();
      await submit(tableBody("5", "b2222222-2222-4222-8222-222222222222"));
      expect(rung()).toEqual(["all", "w1", "w2"]);
      // Only sections left: a table no section has rings every phone.
      await owner("/subscriptions/all", "PATCH", { label: null, tables: "11-12" });
      fetchMock.mockClear();
      await submit(tableBody("15", "b3333333-3333-4333-8333-333333333333"));
      expect(rung()).toEqual(["all", "w1", "w2"]);
    });

    it("rings the other phones when the waiter's phone cannot be reached", async () => {
      for (const id of ["w1", "w2"]) await addSubscription(id);
      await owner("/subscriptions/w1", "PATCH", { label: null, tables: "1-5" });
      await owner("/subscriptions/w2", "PATCH", { label: null, tables: "6-10" });
      fetchMock.mockImplementation(async (input: RequestInfo | URL) => new Response(null, { status: String(input).endsWith("/w1") ? 410 : 201 }));
      expect((await submit(tableBody("3", "c1111111-1111-4111-8111-111111111111"))).status).toBe(202);
      expect(rung()).toEqual(["w1", "w2"]);
      // The unreachable phone was removed, so table 3 now has no waiter and rings everyone.
      expect(((await (await owner("/subscriptions", "GET", undefined)).json()) as { subscriptions: Array<{ id: string }> }).subscriptions.map((row) => row.id)).toEqual(["w2"]);
    });

    it("validates sections and trims them when the table count goes down", async () => {
      await addSubscription("w1"); await addSubscription("w2");
      await owner("/settings", "PUT", { tableCount: 12 });
      expect((await owner("/subscriptions/w1", "PATCH", { label: null, tables: "13" })).status).toBe(422);
      expect((await owner("/subscriptions/w1", "PATCH", { label: null, tables: "2-x" })).status).toBe(422);
      expect((await owner("/subscriptions/missing", "PATCH", { label: null, tables: null })).status).toBe(404);
      await owner("/subscriptions/w1", "PATCH", { label: " Ahmed ", tables: "\u0661-\u0663, 9 10" });
      await owner("/subscriptions/w2", "PATCH", { label: null, tables: "11-12" });
      const lowered = await owner("/settings", "PUT", { tableCount: 9 });
      expect(await lowered.json()).toEqual({ tableCount: 9, clipped: 2 });
      const list = await (await app.request(`${ownerBase}/subscriptions`, { headers: ownerHeaders }, env)).json() as { tableCount: number; subscriptions: Array<{ id: string; label: string | null; tables: string | null }> };
      expect(list.tableCount).toBe(9);
      expect(list.subscriptions.map(({ id, label, tables }) => ({ id, label, tables }))).toEqual([
        { id: "w1", label: "Ahmed", tables: "1-3,9" }, { id: "w2", label: null, tables: null }]);
      expect((await owner("/settings", "PUT", { tableCount: 0 })).status).toBe(400);
    });
  });

  describe("counter mode and delivery details", () => {
    const sent = async () => {
      const push = await import("../../workers/phase1-foundation/src/domain/pager-push");
      return vi.mocked(push.sendPager).mock.calls.map((call) => call[2]);
    };
    const delivery = (extra: Record<string, unknown> = {}) => ({ idempotencyKey: crypto.randomUUID(), mode: "delivery", phone: "01012345678",
      details: "12 Nile St, Maadi", building: "Building 1, floor 3, flat 4", instructions: "Gate code 55", note: "Extra napkins", items: [{ name: "Tea", quantity: 1 }], ...extra });
    const setRing = (ringRemote: unknown) => app.request(`${ownerBase}/counter-settings`, { method: "PUT", headers: ownerHeaders, body: JSON.stringify({ ringRemote }) }, env);
    const settings = async () => (await (await app.request(`${ownerBase}/subscriptions`, { headers: ownerHeaders }, env)).json() as { counterRingRemote: boolean }).counterRingRemote;

    beforeEach(async () => { vi.mocked((await import("../../workers/phase1-foundation/src/domain/pager-push")).sendPager).mockClear(); });

    it("keeps the street and area, the building / floor / apartment, the delivery instructions and the note apart", async () => {
      await addSubscription("s1");
      expect((await submit(delivery())).status).toBe(202);
      expect((await sent()).at(-1)).toMatchObject({ details: "12 Nile St, Maadi", building: "Building 1, floor 3, flat 4", instructions: "Gate code 55", note: "Extra napkins" });
      expect((await submit(delivery({ building: "x".repeat(101) }))).status).toBe(400);
      expect((await submit(delivery({ building: "Building 1\nfloor 3" }))).status).toBe(400);
      // instructions belong to a delivery only; a table order with them still goes, without them
      expect((await submit({ ...goodBody, idempotencyKey: crypto.randomUUID(), instructions: "Gate code 55" })).status).toBe(202);
      expect((await sent()).at(-1)).not.toHaveProperty("instructions");
      expect((await submit({ ...goodBody, idempotencyKey: crypto.randomUUID(), building: "Apt 4" })).status).toBe(202);
      expect((await sent()).at(-1)).not.toHaveProperty("building");
      expect((await submit(delivery({ instructions: "x".repeat(101) }))).status).toBe(400);
    });

    it("tells a delivery guest with too many waiting orders about their orders, not about a table", async () => {
      await addSubscription("s1");
      await env.DB.prepare("INSERT OR REPLACE INTO business_counter_settings (business_id, table_waiting_max, phone_gap_minutes, updated_at) SELECT business_id, 1, 0, '2026-01-01T00:00:00Z' FROM business_pages LIMIT 1").run();
      expect((await submit(delivery())).status).toBe(202);
      const second = await submit(delivery({ items: [{ name: "Coffee", quantity: 1 }] }));
      expect(await second.json()).toMatchObject({ reason: "table", message: "You already have orders waiting. Please contact us before you send another." });
    });

    it("sends staff only the published offers that are live today, named by the server", async () => {
      await addSubscription("s1");
      const orderDeals = [{ id: "bogo", kind: "buy_get", on: true, buy: 1, get: 1, productIds: ["p1"] }, { id: "fd", kind: "free_delivery", on: true },
        { id: "old", kind: "free_delivery", on: true, to: "2020-01-01" }, { id: "off", kind: "buy_get", on: false, buy: 2, get: 1, productIds: ["p1"] }];
      await env.DB.prepare("UPDATE page_publications SET snapshot_json=? WHERE id='pager-pub'").bind(JSON.stringify({ profile: { orderDeals } })).run();
      forgetOrderPages();
      expect((await submit(delivery({ offers: ["bogo", "fd", "old", "off", "made-up"] }))).status).toBe(202);
      expect((await sent()).at(-1)).toMatchObject({ offers: ["Buy 1 get 1 free", "Free delivery"] });
      // free delivery never shows on a table order; an order whose offers are all unknown shows none
      expect((await submit({ ...goodBody, idempotencyKey: crypto.randomUUID(), offers: ["fd", "bogo"] })).status).toBe(202);
      expect((await sent()).at(-1)).toMatchObject({ offers: ["Buy 1 get 1 free"] });
      expect((await submit(delivery({ offers: ["made-up"] }))).status).toBe(202);
      expect((await sent()).at(-1)).not.toHaveProperty("offers");
      // free text (an invented discount) is refused outright
      expect((await submit(delivery({ offers: ["Everything free -500 EGP"] }))).status).toBe(400);
    });

    it("prices an order with item ids from the published menu: staff get the menu's names, line prices, the server's offers and the total", async () => {
      await addSubscription("s1");
      const at = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
      const catalog = { categories: [{ id: "c1" }], products: [
        { id: "tea", title: { en: "Mint tea", ar: "شاي بالنعناع" }, priceMinor: 3000, categoryIds: ["c1"] },
        { id: "latte", title: { en: "Latte", ar: "لاتيه" }, priceMinor: 5000, categoryIds: ["c1"],
          options: [{ title: { en: "Size", ar: "الحجم" }, values: [{ label: { en: "Large", ar: "كبير" }, priceMinorDelta: 1500 }] }] },
        { id: "cake", title: { en: "Cake" }, priceMinor: 4500, categoryIds: ["c1"], soldOutUntilUtc: at(1) },
        { id: "waffle", title: { en: "Waffle" }, priceMinor: 3500, categoryIds: ["c1"], offer: { priceMinorAfter: 2000, endsAtUtc: at(-1) } }] };
      const profile = { orderCharges: { delivery: { taxPercent: 14, deliveryFeeMinor: 2500 } },
        orderDeals: [{ id: "ten", kind: "order_off", on: true, pct: 10, minSubtotalMinor: 10000 }, { id: "old", kind: "free_delivery", on: true, to: "2020-01-01" }] };
      await env.DB.prepare("UPDATE page_publications SET snapshot_json=? WHERE id='pager-pub'").bind(JSON.stringify({ catalog, profile })).run();
      forgetOrderPages();
      // the guest's page sent old names, an offer that ended and an offer the page never had; one line's item sold out, one
      // choice is not on the menu
      const items = [{ id: "tea", name: "Tea (old name)", quantity: 2 }, { id: "latte", name: "Latte", quantity: 1, options: ["Size: Large"] },
        { id: "waffle", name: "Waffle", quantity: 1 }, { id: "cake", name: "Cake", quantity: 1 }, { id: "latte", name: "Latte", quantity: 1, options: ["Size: Huge"] }];
      expect((await submit(delivery({ items, offers: ["old", "made-up"] }))).status).toBe(202);
      expect((await sent()).at(-1)).toMatchObject({
        items: [{ name: "Mint tea", quantity: 2, minor: 6000 }, { name: "Latte", quantity: 1, options: ["Size: Large"], minor: 6500 }, { name: "Waffle", quantity: 1, minor: 3500 },
          { name: "Cake", quantity: 1, problem: "sold_out" }, { name: "Latte", quantity: 1, options: ["Size: Huge"], problem: "option" }],
        // 160.00 at the menu's prices, 10% off, then 14% tax on 144.00 and the 25.00 delivery fee
        offers: ["Discount 10%"], offerMinors: [1600],
        prices: { subtotalMinor: 16000, serviceMinor: 0, taxMinor: 2016, deliveryFeeMinor: 2500, totalMinor: 18916, currency: "EGP" } });
      // the push staff phones get carries the names, line prices and totals in its own short keys
      const { formatPagerPayload } = await vi.importActual<PagerPushModule>("../../workers/phase1-foundation/src/domain/pager-push");
      const payload = JSON.parse(new TextDecoder().decode(formatPagerPayload((await sent()).at(-1)!)));
      expect(payload).toMatchObject({ items: [{ n: "Mint tea", q: 2, p: 6000 }, { n: "Latte", p: 6500 }, { n: "Waffle", p: 3500 }, { n: "Cake", x: "sold_out" }, { n: "Latte", x: "option" }],
        of: ["Discount 10%"], om: [1600], pr: { s: 16000, tx: 2016, df: 2500, t: 18916, c: "EGP" } });
      // a guest page from before server pricing (no item ids) still sends its order: the names it sent, no prices, and each
      // line marked as not checked, also when another line has its id
      expect((await submit(delivery({ items: [{ name: "Tea (old name)", quantity: 2 }, { id: "tea", name: "Mint tea", quantity: 1 }] }))).status).toBe(202);
      expect((await sent()).at(-1)).toMatchObject({ items: [{ name: "Tea (old name)", quantity: 2, problem: "unchecked" }, { name: "Mint tea", problem: "unchecked" }] });
      expect((await sent()).at(-1)).not.toHaveProperty("prices");
      // an item id longer than any the menu uses is refused
      expect((await submit(delivery({ items: [{ id: "x".repeat(65), name: "Tea", quantity: 1 }] }))).status).toBe(400);
    });

    it("refuses a cart priced from an older menu (409 prices_changed), writing and ringing nothing, and returns the server's prices on 202 (Job 8 items 1, 2)", async () => {
      await addSubscription("s1");
      const at = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
      const publish = (products: unknown[]) => (forgetOrderPages(), env.DB.prepare("UPDATE page_publications SET snapshot_json=? WHERE id='pager-pub'")
        .bind(JSON.stringify({ catalog: { categories: [{ id: "c1" }], products } })).run());
      const tea = { id: "tea", title: { en: "Mint tea" }, priceMinor: 3000, categoryIds: ["c1"] };
      const croissant = { id: "croissant", title: { en: "Croissant" }, priceMinor: 3200, categoryIds: ["c1"] };
      const items = [{ id: "tea", name: "Mint tea", quantity: 2 }, { id: "croissant", name: "Croissant", quantity: 1 }];
      const order = (expectTotalMinor?: number) => ({ ...goodBody, idempotencyKey: crypto.randomUUID(), items, ...(expectTotalMinor === undefined ? {} : { expectTotalMinor }) });
      const book = orderBook(env, "pager-branch");
      const pushes = async () => (await sent()).length;

      // the cart's total matches the published menu: sent, and the reply carries the server's lines and total
      await publish([tea, croissant]);
      const matching = await submit(order(9200));
      expect(matching.status).toBe(202);
      expect(await matching.json()).toMatchObject({ accepted: true,
        lines: [{ name: "Mint tea", quantity: 2, lineMinor: 6000 }, { name: "Croissant", quantity: 1, lineMinor: 3200 }],
        totals: { subtotalMinor: 9200, totalMinor: 9200, currency: "EGP" } });
      const rung = await pushes();

      // the owner repriced tea to 32.00 while the guest's cart still showed 30.00: refused with the server's lines and
      // totals, nothing in the order book, no push
      await publish([{ ...tea, priceMinor: 3200 }, croissant]);
      const repriced = order(9200);
      const refused = await submit(repriced);
      expect(refused.status).toBe(409);
      expect(await refused.json()).toEqual({ error: "prices_changed",
        lines: [{ name: "Mint tea", quantity: 2, lineMinor: 6400 }, { name: "Croissant", quantity: 1, lineMinor: 3200 }],
        totals: { subtotalMinor: 9600, serviceMinor: 0, taxMinor: 0, deliveryFeeMinor: 0, totalMinor: 9600, currency: "EGP" } });
      expect(await book.state(repriced.idempotencyKey)).toBeNull();
      expect(await pushes()).toBe(rung);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // the croissant sold out: even with the total of the lines left, the line is flagged and nothing goes
      await publish([tea, { ...croissant, soldOutUntilUtc: at(1) }]);
      const soldOut = order(6000);
      const flagged = await submit(soldOut);
      expect(flagged.status).toBe(429);
      // answered with words that name it, so the guest knows what to remove (the guest page shows them and keeps the cart)
      expect(await flagged.json()).toEqual({ error: "not_orderable", message: "Sold out: Croissant. Remove it from your order, then send it again." });
      expect(await book.state(soldOut.idempotencyKey)).toBeNull();
      expect(await pushes()).toBe(rung);

      // the guest removes it and confirms again (a fresh id): sent at the server's total
      const again = await submit({ ...order(6000), items: items.slice(0, 1) });
      expect(again.status).toBe(202);
      expect(await again.json()).toMatchObject({ totals: { totalMinor: 6000 } });
      expect(await pushes()).toBe(rung + 1);

      // the only line cannot be taken: the page would empty the cart and hide its own message, so the answer carries words
      // it shows with the cart kept, in the page's language
      const only = { ...order(3200), items: items.slice(1) };
      const kept = await submit(only);
      expect(kept.status).toBe(429);
      expect(await kept.json()).toEqual({ error: "not_orderable", message: "Sold out: Croissant. Remove it from your order, then send it again." });
      expect(await book.state(only.idempotencyKey)).toBeNull();
      const arabic = await app.request(`${submitUrl}?l=ar`, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.10", ...newPhone() }, body: JSON.stringify({ ...only, idempotencyKey: crypto.randomUUID() }) }, env);
      expect(await arabic.json()).toMatchObject({ message: "نفد: Croissant. احذف ما نفد من طلبك ثم أرسله مرة أخرى." });
      // the name is the one the guest's cart sent, so a guest reading the other language gets it in that language
      const named = await app.request(`${submitUrl}?l=ar`, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.10", ...newPhone() },
        body: JSON.stringify({ ...order(6000), items: [items[0], { ...items[1], name: "كرواسون" }] }) }, env);
      expect(await named.json()).toMatchObject({ message: "نفد: كرواسون. احذف ما نفد من طلبك ثم أرسله مرة أخرى." });
      expect(await pushes()).toBe(rung + 1);

      // a guest page from before (no expectTotalMinor) keeps today's behaviour: sent, the sold-out line flagged for staff
      const old = await submit(order());
      expect(old.status).toBe(202);
      expect((await sent()).at(-1)).toMatchObject({ items: [{ name: "Mint tea", minor: 6000 }, { name: "Croissant", problem: "sold_out" }], prices: { totalMinor: 6000 } });
      // the expected total is a whole number of minor units
      expect((await submit({ ...order(), expectTotalMinor: 60.5 })).status).toBe(400);
    });

    it("checks a published price change before reporting that no staff phone is subscribed", async () => {
      const publish = (priceMinor: number) => (forgetOrderPages(), env.DB.prepare("UPDATE page_publications SET snapshot_json=? WHERE id='pager-pub'")
        .bind(JSON.stringify({ catalog: { categories: [{ id: "c1" }], products: [{ id: "latte", title: { en: "Latte" }, priceMinor, categoryIds: ["c1"] }] } })).run());
      await publish(6000);
      await publish(6500);
      const body = { ...goodBody, idempotencyKey: crypto.randomUUID(), items: [{ id: "latte", name: "Latte", quantity: 1 }], expectTotalMinor: 6000 };
      const response = await submit(body);
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ error: "prices_changed", lines: [{ name: "Latte", lineMinor: 6500 }], totals: { totalMinor: 6500 } });
      expect(await orderBook(env, "pager-branch").state(body.idempotencyKey)).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("lets the owner choose whether counter mode rings for delivery and pickup orders, and remembers it", async () => {
      await addSubscription("s1");
      expect(await settings()).toBe(true);
      await submit(delivery());
      expect((await sent()).at(-1)).not.toHaveProperty("counterQuiet");
      expect((await setRing(false)).status).toBe(200);
      expect(await settings()).toBe(false);
      await submit(delivery());
      expect((await sent()).at(-1)).toMatchObject({ counterQuiet: true });
      // table orders always ring
      await submit({ ...goodBody, idempotencyKey: crypto.randomUUID() });
      expect((await sent()).at(-1)).not.toHaveProperty("counterQuiet");
      expect((await setRing(true)).status).toBe(200);
      expect(await settings()).toBe(true);
      expect((await setRing("no")).status).toBe(400);
    });

    it("keeps the choice to the owner: a staff member with read access can't change it", async () => {
      const staff = { ...ownerHeaders, "x-local-test-owner": "pager-collab", "x-local-test-owner-email": "pager-collab@example.test", "x-owner-page-grant-revision": "1" };
      const response = await app.request(`${ownerBase}/counter-settings`, { method: "PUT", headers: staff, body: JSON.stringify({ ringRemote: false }) }, env);
      expect(response.status).toBeGreaterThanOrEqual(401);
      expect(response.status).toBeLessThan(500);
      expect(await settings()).toBe(true);
    });

    it("sends ten orders that arrive together to every staff phone, and lets an 11th guest on the same Wi-Fi order too", async () => {
      // Cloudflare's order limits as set in wrangler.jsonc: 6 a minute per phone, 45 per guest address and page, 60 per page.
      const counts = new Map<string, number>();
      const counter = (limit: number) => ({ limit: async ({ key }: { key: string }) => { counts.set(`${limit}:${key}`, (counts.get(`${limit}:${key}`) ?? 0) + 1); return { success: counts.get(`${limit}:${key}`)! <= limit }; } });
      env.PAGER_PHONE_LIMITER = counter(6) as unknown as NonNullable<Env["PAGER_PHONE_LIMITER"]>;
      env.PAGER_ORDER_IP_LIMITER = counter(45) as unknown as NonNullable<Env["PAGER_ORDER_IP_LIMITER"]>;
      env.PAGER_ORDER_PAGE_LIMITER = counter(60) as unknown as NonNullable<Env["PAGER_ORDER_PAGE_LIMITER"]>;
      await addSubscription("s1"); await addSubscription("s2"); await addSubscription("s3");
      const tables = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"];
      const replies = await Promise.all(tables.map((table) => submit({ ...goodBody, tableNumber: table, idempotencyKey: crypto.randomUUID() })));
      expect(replies.map((reply) => reply.status)).toEqual(tables.map(() => 202));
      // each order reached each of the three phones once
      const pushes = fetchMock.mock.calls.map(([input]) => String(input).split("/").pop());
      expect(pushes.filter((id) => id === "s1")).toHaveLength(10);
      expect(pushes.filter((id) => id === "s2")).toHaveLength(10);
      expect(pushes.filter((id) => id === "s3")).toHaveLength(10);
      const orders = await sent();
      expect(new Set(orders.map((order) => order.orderId)).size).toBe(10);
      expect(orders.map((order) => order.tableNumber).sort()).toEqual([...tables].sort());
      // an 11th guest on the same Wi-Fi in the same minute is another phone, so it goes through; so does a guest on mobile data
      expect((await submit({ ...goodBody, tableNumber: "11", idempotencyKey: crypto.randomUUID() })).status).toBe(202);
      const other = await app.request(submitUrl, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "198.51.100.7", ...newPhone() },
        body: JSON.stringify({ ...goodBody, tableNumber: "11", idempotencyKey: crypto.randomUUID() }) }, env);
      expect(other.status).toBe(202);
    });

    it("stops a flood from one address at its own limit without using up the page's shared limit", async () => {
      const counts = new Map<string, number>();
      const counter = (limit: number) => ({ limit: async ({ key }: { key: string }) => { counts.set(`${limit}:${key}`, (counts.get(`${limit}:${key}`) ?? 0) + 1); return { success: counts.get(`${limit}:${key}`)! <= limit }; } });
      env.PAGER_ORDER_IP_LIMITER = counter(45) as unknown as NonNullable<Env["PAGER_ORDER_IP_LIMITER"]>;
      env.PAGER_ORDER_PAGE_LIMITER = counter(60) as unknown as NonNullable<Env["PAGER_ORDER_PAGE_LIMITER"]>;
      await addSubscription("s1");
      // 60 cookie phones from one address, 3 to a table so the table limit never refuses one
      const flood = await Promise.all(Array.from({ length: 60 }, (_, i) => app.request(submitUrl, { method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.66", ...newPhone() },
        body: JSON.stringify({ ...goodBody, tableNumber: String((i % 20) + 1), idempotencyKey: crypto.randomUUID() }) }, env)));
      expect(flood.filter((reply) => reply.status === 429)).toHaveLength(15);
      // only the 45 the address's own ceiling let through were counted against the page
      expect(counts.get("60:pager-branch")).toBe(45);
      const guest = await app.request(submitUrl, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "198.51.100.40", ...newPhone() },
        body: JSON.stringify({ ...goodBody, tableNumber: "12", idempotencyKey: crypto.randomUUID() }) }, env);
      expect(guest.status).toBe(202);
    });

    it("sends fifteen orders that arrive together when guests are on different networks, and holds the 46th from one Wi-Fi", async () => {
      const counts = new Map<string, number>();
      const counter = (limit: number) => ({ limit: async ({ key }: { key: string }) => { counts.set(`${limit}:${key}`, (counts.get(`${limit}:${key}`) ?? 0) + 1); return { success: counts.get(`${limit}:${key}`)! <= limit }; } });
      env.PAGER_PHONE_LIMITER = counter(6) as unknown as NonNullable<Env["PAGER_PHONE_LIMITER"]>;
      env.PAGER_ORDER_IP_LIMITER = counter(45) as unknown as NonNullable<Env["PAGER_ORDER_IP_LIMITER"]>;
      env.PAGER_ORDER_PAGE_LIMITER = counter(60) as unknown as NonNullable<Env["PAGER_ORDER_PAGE_LIMITER"]>;
      await addSubscription("s1"); await addSubscription("s2");
      const tables = Array.from({ length: 15 }, (_, i) => String(i + 1));
      const from = (table: string, ip: string) => app.request(submitUrl, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": ip, ...newPhone() },
        body: JSON.stringify({ ...goodBody, tableNumber: table, idempotencyKey: crypto.randomUUID() }) }, env);
      // 10 guests on the restaurant's Wi-Fi and 5 on mobile data, all in the same moment
      const replies = await Promise.all(tables.map((table, i) => from(table, i < 10 ? "192.0.2.10" : `198.51.100.${i}`)));
      expect(replies.map((reply) => reply.status)).toEqual(tables.map(() => 202));
      const pushes = fetchMock.mock.calls.map(([input]) => String(input).split("/").pop());
      expect(pushes.filter((id) => id === "s1")).toHaveLength(15);
      expect(pushes.filter((id) => id === "s2")).toHaveLength(15);
      expect(new Set((await sent()).map((order) => order.orderId)).size).toBe(15);
      // 50 guests all on one Wi-Fi in the same minute (another page's counts): the first 45 go through, the rest are asked to wait
      counts.clear();
      const sameWifi = await Promise.all(Array.from({ length: 50 }, (_, i) => from(String(i + 1), "203.0.113.5")));
      const statuses = sameWifi.map((reply) => reply.status);
      expect(statuses.filter((status) => status === 202)).toHaveLength(45);
      expect(statuses.filter((status) => status === 429)).toHaveLength(5);
    });

    it("counts a guest's order checks per phone and per address and page, so one mobile network across many cafés is not held back", async () => {
      const keys: string[] = [];
      const record = { limit: async ({ key }: { key: string }) => { keys.push(key); return { success: true }; } };
      env.PAGER_PHONE_LIMITER = record as unknown as NonNullable<Env["PAGER_PHONE_LIMITER"]>;
      env.PAGER_ORDER_IP_LIMITER = record as unknown as NonNullable<Env["PAGER_ORDER_IP_LIMITER"]>;
      env.PAGER_IP_LIMITER = record as unknown as NonNullable<Env["PAGER_IP_LIMITER"]>;
      const orderId = crypto.randomUUID();
      const phone = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
      await app.request(`${submitUrl}/status`, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.9", cookie: `nx_pager=${phone}` },
        body: JSON.stringify({ orderId }) }, env);
      expect(keys).toEqual([`check:${phone}:pager-branch`, "check:203.0.113.9:pager-branch"]);
      // a config without the order limiters keeps the address limit of 15 under its old key
      keys.length = 0;
      delete env.PAGER_PHONE_LIMITER; delete env.PAGER_ORDER_IP_LIMITER;
      await app.request(`${submitUrl}/status`, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.9" },
        body: JSON.stringify({ orderId }) }, env);
      expect(keys).toEqual(["order:203.0.113.9:pager-branch"]);
    });
  });

  describe("the guest's countdown", () => {
    const product = (id: string, minutes?: number) => ({ id, title: { en: id }, priceMinor: 1000, categoryIds: ["c1"],
      ...(minutes ? { details: { facts: [{ label: { en: "Ready in" }, value: { en: `${minutes} min` } }] } } : {}) });
    const save = (body: unknown) => app.request("/owner/businesses/pager-business/pages/pager-branch/ready-buffer", { method: "PUT", headers: ownerHeaders, body: JSON.stringify(body) }, env);
    // Sends the order, confirms it as staff, and reads the number staff got (the push) and the one the guest's page is told.
    const counted = async (ids: (string | null)[]) => {
      const items = ids.map((id) => ({ ...(id ? { id } : {}), name: id ?? "Tea", quantity: 1 }));
      const response = await submit({ ...goodBody, idempotencyKey: crypto.randomUUID(), tableNumber: String(1 + Math.floor(Math.random() * 1e9)), items });
      expect(response.status).toBe(202);
      const { orderId } = await response.json() as { orderId: string };
      const push = await import("../../workers/phase1-foundation/src/domain/pager-push");
      const staff = vi.mocked(push.sendPager).mock.calls.at(-1)![2].readyInMinutes;
      expect((await app.request(`${ownerBase}/orders/${orderId}`, { method: "POST", headers: ownerHeaders, body: JSON.stringify({ action: "done" }) }, env)).status).toBe(204);
      const status = await app.request(`${submitUrl}/status`, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.10" }, body: JSON.stringify({ orderId }) }, env);
      return { staff, guest: (await status.json() as { in?: number }).in };
    };

    beforeEach(async () => {
      await addSubscription("s1");
      await env.DB.prepare("UPDATE page_publications SET snapshot_json=? WHERE id='pager-pub'")
        .bind(JSON.stringify({ catalog: { categories: [{ id: "c1" }], products: [product("tea"), product("pizza", 25)] } })).run();
      forgetOrderPages();
    });

    it("gives an order with no item time the café's default, to the guest and the staff, without the extra minutes", async () => {
      expect(await counted(["tea"])).toEqual({ staff: 15, guest: 15 });
      // an order whose menu was not read for pricing (a line with no item id) has no known time either
      expect(await counted([null])).toEqual({ staff: 15, guest: 15 });
      expect(await counted(["tea", "pizza"])).toEqual({ staff: 30, guest: 30 });
      expect((await save({ defaultMinutes: 40 })).status).toBe(200);
      expect(await counted(["tea"])).toEqual({ staff: 40, guest: 40 });
      expect(await counted(["tea", "pizza"])).toEqual({ staff: 30, guest: 30 });
    });

    it("gives no countdown to an order with no item time once the owner turns the default off", async () => {
      expect((await save({ defaultMinutes: 0 })).status).toBe(200);
      expect(await counted(["tea"])).toEqual({ staff: undefined, guest: undefined });
      expect(await counted(["pizza"])).toEqual({ staff: 30, guest: 30 });
    });
  });

  describe("order limits and spam flags", () => {
    const phoneA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const order = (table: string, deviceId: string | undefined, ip = "192.0.2.10") => app.request(submitUrl, { method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": ip, ...(deviceId ? { cookie: `nx_pager=${deviceId}` } : {}) },
      body: JSON.stringify({ ...goodBody, tableNumber: table, idempotencyKey: crypto.randomUUID() }) }, env);
    const pushedOrderIds = () => fetchMock.mock.calls.length;
    const guardRows = async () => (await env.DB.prepare("SELECT state, table_key FROM order_book ORDER BY created_at, state").all<{ state: string; table_key: string }>()).results;
    const ownerMark = (orderId: string, action: string) => app.request(`${ownerBase}/orders/${orderId}`, { method: "POST", headers: ownerHeaders, body: JSON.stringify({ action }) }, env);
    const lastOrderId = async () => (await env.DB.prepare("SELECT id FROM order_book WHERE state!='blocked' ORDER BY created_at DESC, rowid DESC LIMIT 1").first<{ id: string }>())!.id;

    it("lets one phone send one order, then asks it to wait about 2 minutes", async () => {
      await addSubscription("s1");
      expect((await order("4", phoneA)).status).toBe(202);
      const second = await order("4", phoneA);
      expect(second.status).toBe(429);
      const reply = await second.json() as { error: string; reason: string; retryAfterSeconds: number };
      expect(reply).toMatchObject({ error: "order_limit", reason: "device", n: 2, nAr: "دقيقتين" });
      expect(reply.retryAfterSeconds).toBeGreaterThan(100); expect(reply.retryAfterSeconds).toBeLessThanOrEqual(120);
      expect(Number(second.headers.get("Retry-After"))).toBe(reply.retryAfterSeconds);
      expect(pushedOrderIds()).toBe(1);
      // Another phone on the same cafe Wi-Fi is not held back.
      expect((await order("5", crypto.randomUUID())).status).toBe(202);
    });

    it("gives a phone without the cookie its own id, which then holds that phone's next order", async () => {
      await addSubscription("s1");
      const first = await order("4", undefined);
      expect(first.status).toBe(202);
      const cookie = first.headers.get("set-cookie") ?? "";
      expect(cookie).toMatch(/^nx_pager=[0-9a-f-]{36};/);
      expect(cookie).toMatch(/Path=\/api;/); expect(cookie).toMatch(/HttpOnly/); expect(cookie).toMatch(/Secure/); expect(cookie).toMatch(/SameSite=Strict/);
      const id = /^nx_pager=([0-9a-f-]{36})/.exec(cookie)![1]!;
      expect((await order("6", id)).status).toBe(429);
      // A phone that already has the cookie is not given a new one (its own is set again, same value, once its order is
      // accepted); another first-time guest on the same Wi-Fi is not held.
      expect((await order("6", phoneA)).headers.get("set-cookie")).toContain(`nx_pager=${phoneA};`);
      expect((await order("6", undefined)).status).toBe(202);
    });

    it("holds a 4th waiting order on one table until staff mark one done", async () => {
      await addSubscription("s1");
      for (let i = 0; i < 3; i++) expect((await order("7", crypto.randomUUID())).status).toBe(202);
      const fourth = await order("7", crypto.randomUUID());
      expect(fourth.status).toBe(429);
      expect(await fourth.json()).toMatchObject({ error: "order_limit", reason: "table" });
      // "a7" is the same table key as "A7"; table 8 is unaffected.
      expect((await order("8", crypto.randomUUID())).status).toBe(202);
      expect((await ownerMark(await (await env.DB.prepare("SELECT id FROM order_book WHERE table_key='7' AND state='waiting' LIMIT 1").first<{ id: string }>())!.id, "done")).status).toBe(204);
      expect((await order("7", crypto.randomUUID())).status).toBe(202);
    });

    // The owner's limits (business_counter_settings, migration 0036) replace the defaults of 3 orders and 2 minutes.
    const setLimits = (tableWaitingMax: number, phoneGapMinutes: number) => env.DB.prepare(`INSERT INTO business_counter_settings
      (business_id,table_waiting_max,phone_gap_minutes,updated_at) VALUES ('pager-business',?,?,'now')`).bind(tableWaitingMax, phoneGapMinutes).run();

    it("holds a table at the owner's waiting limit instead of 3", async () => {
      await addSubscription("s1");
      await setLimits(1, 2);
      expect((await order("7", crypto.randomUUID())).status).toBe(202);
      const second = await order("7", crypto.randomUUID());
      expect(second.status).toBe(429);
      expect(await second.json()).toMatchObject({ error: "order_limit", reason: "table" });
      await env.DB.prepare("UPDATE business_counter_settings SET table_waiting_max=5").run();
      for (let i = 0; i < 4; i++) expect((await order("7", crypto.randomUUID())).status).toBe(202);
      expect((await order("7", crypto.randomUUID())).status).toBe(429);
    });

    it("asks a phone to wait the owner's minutes, and not at all with 0", async () => {
      await addSubscription("s1");
      await setLimits(20, 10);
      expect((await order("4", phoneA)).status).toBe(202);
      const second = await order("4", phoneA);
      expect(second.status).toBe(429);
      const reply = await second.json() as { reason: string; retryAfterSeconds: number; n: number };
      expect(reply.reason).toBe("device");
      expect(reply.retryAfterSeconds).toBeGreaterThan(590); expect(reply.retryAfterSeconds).toBeLessThanOrEqual(600);
      expect(reply.n).toBe(10);
      // Past 2 minutes (the default) the phone is still held, because the owner chose 10.
      await env.DB.prepare("UPDATE order_book SET created_at=created_at-130000").run();
      expect((await order("4", phoneA)).status).toBe(429);
      await env.DB.prepare("UPDATE business_counter_settings SET phone_gap_minutes=0").run();
      for (let i = 0; i < 3; i++) expect((await order(String(10 + i), phoneA)).status).toBe(202);
    });

    it("uses the defaults through guardOrder when no limits are given, and a custom gap when they are", async () => {
      const guard = await import("../../workers/phase1-foundation/src/domain/pager-order-guard");
      const now = Date.UTC(2026, 11, 13, 9, 0, 0);
      const device = await guard.deviceKey("pager-branch", phoneA, "192.0.2.10");
      expect((await orderBook(env, "pager-branch").guard({ table: "2", device, now })).ok).toBe(true);
      expect(await orderBook(env, "pager-branch").guard({ table: "2", device, now: now + 1000 })).toMatchObject({ ok: false, reason: "device", retryAfterSeconds: 119 });
      expect((await orderBook(env, "pager-branch").guard({ table: "2", device, now: now + 2 * 60_000 + 1 })).ok).toBe(true);
      expect(await orderBook(env, "pager-branch").guard({ table: "2", device, now: now + 2 * 60_000 + 2, limits: { tableWaitingMax: 20, phoneGapMinutes: 5 } }))
        .toMatchObject({ ok: false, reason: "device", retryAfterSeconds: 300 });
      // Invalid stored values fall back to the defaults: 2 orders wait on table 2, a 3rd from a new phone fits, a 4th does not.
      const other = () => guard.deviceKey("pager-branch", crypto.randomUUID(), "192.0.2.10");
      expect((await orderBook(env, "pager-branch").guard({ table: "2", device: await other(), now: now + 3 * 60_000, limits: { tableWaitingMax: 0, phoneGapMinutes: 99 } })).ok).toBe(true);
      expect(await orderBook(env, "pager-branch").guard({ table: "2", device: await other(), now: now + 3 * 60_000, limits: { tableWaitingMax: null, phoneGapMinutes: null } }))
        .toMatchObject({ ok: false, reason: "table" });
    });

    it("does not hold the phone or the table when the ring reached nobody", async () => {
      expect((await order("4", phoneA)).status).toBe(503);
      expect(await guardRows()).toEqual([]);
      await addSubscription("s1");
      expect((await order("4", phoneA)).status).toBe(202);
    });

    // The flag travels inside the encrypted push, so these read the guard's answer for the phone's next order directly.
    const nextOrderFlag = async (deviceId: string) => {
      const guard = await import("../../workers/phase1-foundation/src/domain/pager-order-guard");
      const result = await orderBook(env, "pager-branch").guard({ table: "9", device: await guard.deviceKey("pager-branch", deviceId, "192.0.2.10") });
      expect(result.ok).toBe(true);
      return result.ok && result.flagged;
    };

    it("flags the next orders of a phone whose order staff ignored", async () => {
      await addSubscription("s1");
      expect((await order("4", phoneA)).status).toBe(202);
      expect((await ownerMark(await lastOrderId(), "ignore")).status).toBe(204);
      await env.DB.prepare("UPDATE order_book SET created_at=created_at-130000").run();
      expect(await nextOrderFlag(phoneA)).toBe(true);
      expect(await nextOrderFlag(crypto.randomUUID())).toBe(false);
    });

    it("flags a new phone from the address of an order staff ignored, so dropping the cookie does not hide a prank", async () => {
      await addSubscription("s1");
      expect((await order("4", undefined, "203.0.113.20")).status).toBe(202);
      expect((await ownerMark(await lastOrderId(), "ignore")).status).toBe(204);
      await env.DB.prepare("UPDATE order_book SET created_at=created_at-130000").run();
      const guard = await import("../../workers/phase1-foundation/src/domain/pager-order-guard");
      let table = 10;
      const next = async (ip: string, newDevice: boolean) => {
        const result = await orderBook(env, "pager-branch").guard({ table: String(table++), device: await guard.deviceKey("pager-branch", crypto.randomUUID(), ip),
          address: await guard.addressKey("pager-branch", ip), newDevice });
        expect(result.ok).toBe(true);
        return result.ok && result.flagged;
      };
      expect(await next("203.0.113.20", true)).toBe(true);
      // a guest whose phone already had its cookie, and a new phone on another address, are not flagged
      expect(await next("203.0.113.20", false)).toBe(false);
      expect(await next("203.0.113.21", true)).toBe(false);
      // the address's strike only counts for half an hour (guests share a cafe's Wi-Fi)
      await env.DB.prepare("UPDATE order_book SET created_at=created_at-1800000 WHERE state='ignored'").run();
      expect(await next("203.0.113.20", true)).toBe(false);
      // the address is stored only as a hash
      expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM order_book WHERE ip_key LIKE '%203.0.113%'").first("n")).toBe(0);
    });

    it("flags a phone that kept hitting the limit, writing at most one stopped row a minute", async () => {
      await addSubscription("s1");
      expect((await order("4", phoneA)).status).toBe(202);
      for (let i = 0; i < 5; i++) expect((await order("4", phoneA)).status).toBe(429);
      expect((await guardRows()).filter((row) => row.state === "blocked")).toHaveLength(1);
      // Two more stopped minutes: three in the last day.
      for (let minute = 0; minute < 2; minute++) {
        await env.DB.prepare("UPDATE order_book SET created_at=created_at-61000 WHERE state='blocked'").run();
        expect((await order("4", phoneA)).status).toBe(429);
      }
      expect((await guardRows()).filter((row) => row.state === "blocked")).toHaveLength(3);
      await env.DB.prepare("UPDATE order_book SET created_at=created_at-130000").run();
      expect(await nextOrderFlag(phoneA)).toBe(true);
    });

    it("lets only the page's staff mark its orders, and a cashier phone only its own page", async () => {
      await addSubscription("s1");
      expect((await order("4", phoneA)).status).toBe(202);
      const id = await lastOrderId();
      const collaborator = { ...ownerHeaders, "x-local-test-owner": "pager-collab", "x-local-test-owner-email": "pager-collab@example.test" };
      expect((await app.request(`${ownerBase}/orders/${id}`, { method: "POST", headers: collaborator, body: JSON.stringify({ action: "done" }) }, env)).status).toBe(403);
      expect((await ownerMark(id, "delete")).status).toBe(400);
      expect((await ownerMark("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "done")).status).toBe(404);
      expect((await app.request(`/owner/businesses/pager-other-business/pages/pager-other-main/pager/orders/${id}`, { method: "POST", headers: ownerHeaders, body: JSON.stringify({ action: "done" }) }, env)).status).not.toBe(204);
      expect((await ownerMark(id, "ignore")).status).toBe(204);
      expect((await ownerMark(id, "done")).status).toBe(204);
      expect((await guardRows()).map((row) => row.state)).toEqual(["done"]);
    });

    it("lets the guest read the status, the first confirm win, the guest cancel a waiting order, and the scan refuse its code", async () => {
      await addSubscription("s1");
      const sent = await order("4", phoneA);
      expect(sent.status).toBe(202);
      const { orderId } = await sent.json() as { orderId: string };
      expect(orderId).toBe(await lastOrderId());
      const guest = (path: string, id = orderId) => app.request(`${submitUrl}/${path}`, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.10" }, body: JSON.stringify({ orderId: id }) }, env);
      expect(await (await guest("status")).json()).toEqual({ state: "waiting" });
      expect((await guest("status", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb")).status).toBe(404);
      // An order staff ignored reads ignored to the guest (owner, 2026-12-14), and a later confirm still wins.
      expect((await ownerMark(orderId, "ignore")).status).toBe(204);
      expect(await (await guest("status")).json()).toEqual({ state: "ignored" });
      await env.DB.prepare("UPDATE pager_push_subscriptions SET label='Ahmed' WHERE id='s1'").run();
      const first = await app.request(`${ownerBase}/orders/${orderId}`, { method: "POST", headers: ownerHeaders, body: JSON.stringify({ action: "done", deviceId: "s1" }) }, env);
      expect(first.status).toBe(204);
      expect(await (await guest("status")).json()).toEqual({ state: "confirmed", made: expect.any(Number), in: 15 });
      const second = await ownerMark(orderId, "done");
      expect(second.status).toBe(200);
      expect(await second.json()).toEqual({ already: { by: "Ahmed", guestCancelled: false } });
      // A confirmed order can no longer be cancelled by the guest.
      expect((await guest("cancel")).status).toBe(409);
      // A second, waiting order: the guest cancels it, staff get the notice, and a later confirm says so.
      await env.DB.prepare("UPDATE order_book SET created_at=created_at-130000").run();
      const again = await order("4", phoneA);
      const next = (await again.json() as { orderId: string }).orderId;
      const pushes = fetchMock.mock.calls.length;
      expect(await (await guest("cancel", next)).json()).toEqual({ state: "cancelled" });
      expect(fetchMock.mock.calls.length).toBe(pushes + 1);
      expect(await (await guest("status", next)).json()).toEqual({ state: "cancelled" });
      expect(await (await ownerMark(next, "done")).json()).toEqual({ already: { by: "", guestCancelled: true } });
      // The waiter scans the order codes: a cancelled one stops working, one that arrived adds nothing, a new one goes in.
      const scan = (orderId: string) => orderBook(env, "pager-branch").takeScanned({ table: "4", device: "f".repeat(32), orderId });
      expect(await scan(next)).toBe("cancelled");
      expect(await scan(orderId)).toBe("already");
      expect(await scan("cccccccc-cccc-4ccc-8ccc-cccccccccccc")).toBe("taken");
      expect(await scan("cccccccc-cccc-4ccc-8ccc-cccccccccccc")).toBe("already");
      expect(await (await guest("status", next)).json()).toEqual({ state: "cancelled" });
    });

    it("cancels only in the first 10 minutes, and flags a phone, or a new phone's address, after 2 cancels in 30 minutes", async () => {
      await addSubscription("s1");
      const cancel = (orderId: string) => app.request(`${submitUrl}/cancel`, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.10" }, body: JSON.stringify({ orderId }) }, env);
      const sent = async (deviceId: string | undefined, ip = "192.0.2.20") => { expect((await order("4", deviceId, ip)).status).toBe(202); return lastOrderId(); };
      const flagOf = async () => { const calls = vi.mocked((await import("../../workers/phase1-foundation/src/domain/pager-push")).sendPager).mock.calls;
        return Boolean((calls.at(-1)?.[2] as { flagged?: boolean } | undefined)?.flagged); };
      const ageAll = (ms: number) => env.DB.prepare("UPDATE order_book SET created_at=created_at-?").bind(ms).run();
      // past 10 minutes the guest's cancel is refused, and the order reads waiting (staff may already have made it)
      const old = await sent(phoneA);
      await ageAll(11 * 60_000);
      const late = await cancel(old);
      expect(late.status).toBe(409);
      expect(await late.json()).toEqual({ state: "waiting" });
      // the same phone cancels twice: its third order reaches staff flagged
      for (let round = 0; round < 2; round += 1) { expect((await cancel(await sent(phoneA))).status).toBe(200); await ageAll(3 * 60_000); }
      await sent(phoneA);
      expect(await flagOf()).toBe(true);
      // another phone with its cookie on the same Wi-Fi is not flagged by those cancels
      await sent("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
      expect(await flagOf()).toBe(false);
      // a script that drops its cookie: two cancels from its address flag its next order
      await ageAll(31 * 60_000);
      for (let round = 0; round < 2; round += 1) expect((await cancel(await sent(undefined, "198.51.100.7"))).status).toBe(200);
      await sent(undefined, "198.51.100.7");
      expect(await flagOf()).toBe(true);
    });

    it("marks the same items from the same table within 10 minutes as a possible repeat", async () => {
      const guard = await import("../../workers/phase1-foundation/src/domain/pager-order-guard");
      const lines = [{ name: "Falafel wrap", quantity: 2 }];
      const key = await guard.repeatKey("pager-branch", "5", lines);
      const send = async (repeatKey: string) => orderBook(env, "pager-branch").guard({ table: "5", device: await guard.deviceKey("pager-branch", crypto.randomUUID(), "192.0.2.10"), repeatKey });
      expect(await send(key)).toMatchObject({ ok: true, repeat: false });
      expect(await send(key)).toMatchObject({ ok: true, repeat: true });
      expect(await send(await guard.repeatKey("pager-branch", "5", [{ name: "Falafel wrap", quantity: 3 }]))).toMatchObject({ ok: true, repeat: false });
      await env.DB.prepare("UPDATE order_book SET created_at=created_at-660000").run();
      expect(await send(key)).toMatchObject({ ok: true, repeat: false });
    });

    it("the nightly run removes rows older than 2 days", async () => {
      await addSubscription("s1");
      expect((await order("4", phoneA)).status).toBe(202);
      const { guardRetentionMs } = await import("../../workers/phase1-foundation/src/domain/pager-order-guard");
      const book = orderBook(env, "pager-branch") as OrderBook;
      expect(await book.prune(Date.now() + 47 * 3_600_000 - guardRetentionMs)).toBe(0);
      expect(await book.prune(Date.now() + 49 * 3_600_000 - guardRetentionMs)).toBe(1);
    });
  });
});
