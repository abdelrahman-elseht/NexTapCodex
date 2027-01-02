import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { guardRetentionMs } from "../../workers/phase1-foundation/src/domain/pager-order-guard";
import { orderBook, type OrderBook } from "../../workers/phase1-foundation/src/domain/order-book";
import { pagerPublicKeyCacheBust, sendPager } from "../../workers/phase1-foundation/src/domain/pager-push";
import { forgetOrderPages } from "../../workers/phase1-foundation/src/domain/order-page-memory";

vi.mock("../../workers/phase1-foundation/src/domain/pager-push", async (original) => {
  const real: Record<string, unknown> = await original();
  return { ...real, sendPager: vi.fn(real.sendPager as (...args: unknown[]) => unknown) };
});

const migrations = resolve("infra/cloudflare/d1/migrations");
const headersFor = (subject: string) => ({ "content-type": "application/json", "x-local-test-owner": subject,
  "x-local-test-owner-email": `${subject}@example.test`, "x-owner-grant-revision": "1", "x-owner-service-revision": "1",
  "x-owner-assignment-revision": "1", "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" });
const owner = headersFor("loyal-owner");
const page = "/owner/businesses/loyal-business/pages/loyal-branch";
const settings = page + "/loyalty";
const counter = page + "/counter";
const phone = "+20 101 234 5678";
const old = "2000-01-01T00:00:00.000Z";
const receiverPublic = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
const testVapidPublic = "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
const testVapidPrivate = "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw";
const authSecret = "BTBZMqHH6r4Tts7J_aSIgg";
const items = [{ name: "Latte", quantity: 1 }];

describe("loyalty for guest orders and the guest's own card", () => {
  let miniflare: Miniflare;
  let env: Env;
  let DB: Env["DB"];
  let pushed: Array<RequestInit | undefined>;

  const call = (path: string, init: { method?: string; body?: unknown; cookie?: string; headers?: Record<string, string> } = {}) =>
    app.request(path, { method: init.method ?? (init.body === undefined ? "GET" : "POST"),
      headers: { ...(init.headers ?? owner), ...(init.cookie ? { cookie: `nextap_counter=${init.cookie}` } : {}) },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }) }, env);
  // Response bodies are checked field by field below.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json = async (response: Response) => response.json() as Promise<Record<string, any>>;

  /** Program on (3 stamps per free item), a cashier and a manager, and this phone in cashier mode. Returns the cookie value. */
  async function lockedPhone(program: Record<string, unknown> = {}): Promise<{ cookie: string; mona: string; omar: string }> {
    expect((await call(settings + "/settings", { method: "PUT", body: { enabled: true, stampsNeeded: 3, rewardEn: "A free drink",
      rewardAr: "مشروب مجاني", cooldownMinutes: 30, cashierDailyCap: 200, ...program } })).status).toBe(200);
    const mona = (await json(await call(settings + "/cashiers", { body: { name: "Mona", role: "cashier", pin: "1234" } }))).id as string;
    const omar = (await json(await call(settings + "/cashiers", { body: { name: "Omar", role: "manager", pin: "9876" } }))).id as string;
    const locked = await call(settings + "/counter-phones", { body: { label: "Front counter" } });
    expect(locked.status).toBe(201);
    const cookie = /nextap_counter=([^;]+)/.exec(locked.headers.get("set-cookie") ?? "")?.[1];
    expect(locked.headers.get("set-cookie")).toMatch(/HttpOnly/i);
    expect(locked.headers.get("set-cookie")).toMatch(/Path=\/owner/);
    expect(cookie).toBeTruthy();
    return { cookie: cookie!, mona, omar };
  }

  beforeEach(async () => {
    forgetOrderPages();   // every test opens a new database with the same slugs and publication ids
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-loyalty-orders" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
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
      PAGER_IP_LIMITER: { limit: async () => ({ success: true }) }, PAGER_PAGE_LIMITER: { limit: async () => ({ success: true }) },
      PAGER_DEDUPE_LIMITER: { limit: async () => ({ success: true }) }, PAGER_PHONE_LIMITER: { limit: async () => ({ success: true }) },
      PAGER_ORDER_IP_LIMITER: { limit: async () => ({ success: true }) }, PAGER_ORDER_PAGE_LIMITER: { limit: async () => ({ success: true }) } };
    await DB.batch([
      DB.prepare("INSERT INTO businesses (id,name,plan_tier,plan_pro,created_at,updated_at) VALUES ('loyal-business','Loyal','T3',1,'now','now')"),
      DB.prepare("INSERT INTO business_pages (id,business_id,title,slug,page_kind,created_at,updated_at) VALUES ('loyal-main','loyal-business','Main','loyal-main','main','now','now')"),
      DB.prepare("INSERT INTO business_pages (id,business_id,parent_page_id,title,slug,page_kind,created_at,updated_at) VALUES ('loyal-branch','loyal-business','loyal-main','Zamalek','loyal-branch','branch','now','now')"),
      DB.prepare("INSERT INTO owner_business_grant_state (business_id,revision,updated_at) VALUES ('loyal-business',1,'now')"),
      ...["loyal-owner", "loyal-other"].map((subject) => DB.prepare(`INSERT INTO owner_identities (id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES (?,'https://owner.cloudflareaccess.com',?,?,?,'now','now')`).bind(subject + "-id", subject, `${subject}@example.test`, `${subject}@example.test`)),
      DB.prepare("INSERT INTO owner_memberships (id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('loyal-owner-member','loyal-owner-id','loyal-business','owner',1,'now','now')"),
      DB.prepare("INSERT INTO owner_memberships (id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('loyal-other-member','loyal-other-id','loyal-business','owner',1,'now','now')"),
      DB.prepare("INSERT INTO owner_service_settings (business_id,enabled,grant_revision,updated_at) VALUES ('loyal-business',1,1,'now')"),
      ...["loyal-branch", "loyal-main"].flatMap((pageId) => [
        DB.prepare("INSERT INTO owner_page_assignment_state (page_id,revision,updated_at) VALUES (?,1,'now')").bind(pageId),
        DB.prepare("INSERT INTO owner_page_module_assignments (page_id,module_id,assigned,revision,updated_at) VALUES (?,'profile',1,1,'now')").bind(pageId),
      ]),
      DB.prepare(`INSERT INTO page_publications (id,page_id,business_id,version,snapshot_json,manifest_json,html_key,html_sha256,html_bytes,verified_at,created_at)
        VALUES ('loyal-pub','loyal-branch','loyal-business',1,'{}','{}','loyal.html','${"a".repeat(64)}',0,'now','now')`),
      DB.prepare("UPDATE business_pages SET published_publication_id='loyal-pub' WHERE id='loyal-branch'"),
      DB.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('loyal-branch','loyal-branch','canonical','now'),('loyal-main','loyal-main','canonical','now')"),
      DB.prepare(`INSERT INTO pager_push_subscriptions(id,page_id,endpoint,p256dh,auth,created_at,updated_at)
        VALUES ('s1','loyal-branch','https://push.example.test/s1',?,?,'now','now')`).bind(receiverPublic, authSecret),
    ]);
    pagerPublicKeyCacheBust();
    pushed = [];
    vi.stubGlobal("fetch", vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => { pushed.push(init); return new Response(null, { status: 201 }); }));
  });

  afterEach(async () => { vi.unstubAllGlobals(); await miniflare?.dispose(); });

  const order = (body: Record<string, unknown>) => app.request("/api/pager/loyal-branch", { method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.10", cookie: `nx_pager=${crypto.randomUUID()}` },
    body: JSON.stringify({ idempotencyKey: crypto.randomUUID(), items, ...body }) }, env);
  const guestCard = (token: unknown, slug = "loyal-branch") => app.request(`/api/loyalty/card/${slug}`, { method: "POST",
    headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) }, env);
  const orderIdOf = async () => (await DB.prepare("SELECT id FROM order_book ORDER BY created_at DESC LIMIT 1").first<{ id: string }>())!.id;

  it("tells staff how the customer's card stands before an order: stamps, free items ready and free items taken", async () => {
    const { cookie, mona } = await lockedPhone();   // 3 stamps per free item
    const told = () => vi.mocked(sendPager).mock.calls.at(-1)![2].card;
    expect((await order({ tableNumber: "4", customerName: "Ali", phone })).status).toBe(202);
    expect(told()).toEqual({ stamps: 0, needed: 3, ready: 0, taken: 0 });
    await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie });
    expect((await call(`${counter}/orders/${await orderIdOf()}/stamp`, { body: { idempotencyKey: "order-0001" }, cookie })).status).toBe(201);
    await DB.prepare("UPDATE loyalty_cards SET stamps=7, rewards_redeemed=2").run();
    expect((await order({ tableNumber: "5", customerName: "Ali", phone })).status).toBe(202);
    expect(told()).toEqual({ stamps: 1, needed: 3, ready: 2, taken: 2, gift: { en: "A free drink", ar: "مشروب مجاني" } });
    expect((await order({ tableNumber: "6", customerName: "Guest" })).status).toBe(202);
    expect(told()).toBeUndefined();
  });

  it("takes delivery and pickup orders with a WhatsApp number, rings every phone, and stores no number", async () => {
    // Loyalty off: the order still goes, and no stamp claim or card token is made.
    const delivery = await order({ mode: "delivery", phone: "+20 101 234 5678", details: "12 Nile St, floor 3", customerName: "" });
    expect(delivery.status).toBe(202);
    expect(await json(delivery)).toEqual({ accepted: true, orderId: expect.stringMatching(/^[0-9a-f-]{36}$/) });
    expect(pushed).toHaveLength(1);
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM order_book WHERE claim_key IS NOT NULL").first("n")).toBe(0);
    const guard = await DB.prepare("SELECT table_key FROM order_book").first<{ table_key: string }>();
    expect(guard!.table_key).toMatch(/^D:[0-9A-F]{10}$/);
    // A delivery or pickup order needs a valid number; a pickup also needs a name; a table order still needs its table.
    expect((await order({ mode: "pickup", customerName: "Ali", details: "17:30" })).status).toBe(400);
    expect((await order({ mode: "pickup", phone: "12", customerName: "Ali" })).status).toBe(422);
    expect((await order({ mode: "pickup", phone: "01012345678" })).status).toBe(400);
    expect((await order({ customerName: "Ali" })).status).toBe(400);
    // A table order without a number is unchanged.
    expect((await order({ tableNumber: "4", customerName: "Ali" })).status).toBe(202);
  });

  it("stamps a delivery order with one tap, once, and then the guest's phone sees its card", async () => {
    const { cookie, mona } = await lockedPhone();
    const accepted = await order({ mode: "delivery", phone: "+20 101 234 5678", details: "12 Nile St", customerName: "Ali Hassan" });
    expect(accepted.status).toBe(202);
    const { cardToken } = await json(accepted);
    // A signed token (no row stored for it): the same guest always gets the same one.
    expect(cardToken).toMatch(/^[A-Za-z0-9_-]{64}$/);
    const claim = await DB.prepare("SELECT claim_key AS phone_key,claim_last3 AS phone_last3,claim_first_name AS first_name,claim_stamped_at AS stamped_at FROM order_book WHERE claim_key IS NOT NULL").first<Record<string, string>>();
    expect(claim!.phone_last3).toBe("678");
    expect(claim!.first_name).toBe("Ali");
    expect(JSON.stringify(claim)).not.toContain("1012345678");
    expect(JSON.stringify(claim)).not.toContain(cardToken);
    // Before the stamp the guest's card is waiting, and another page of another business does not know the token.
    expect(await json(await guestCard(cardToken))).toEqual({ state: "pending" });
    const orderId = await orderIdOf();

    expect(await DB.prepare("SELECT state FROM order_book WHERE id=?").bind(orderId).first("state")).toBe("waiting");
    // The cashier needs to be signed in; then one tap stamps with the order's number, and marks the order done.
    expect((await call(`${counter}/orders/${orderId}/stamp`, { body: { idempotencyKey: "order-0001" }, cookie })).status).toBe(401);
    await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie });
    const stamped = await call(`${counter}/orders/${orderId}/stamp`, { body: { idempotencyKey: "order-0001" }, cookie });
    expect(stamped.status).toBe(201);
    const result = await json(stamped);
    expect(result.card).toMatchObject({ stamps: 1, stampsNeeded: 3, firstName: "Ali", last3: "678" });
    expect(await DB.prepare("SELECT state FROM order_book WHERE id=?").bind(orderId).first("state")).toBe("done");
    // The answer carries the reward's name and the guest's card link for the WhatsApp message with the count.
    // The link's token only shows the count (domain/loyalty-win.ts shareCode); the order's own also sets a first PIN, so they differ.
    expect(result).toMatchObject({ rewardEn: "A free drink", rewardAr: "مشروب مجاني", link: { url: expect.stringMatching(/\/b\//) } });
    expect(result.link.token).not.toBe(cardToken);
    expect(await json(await guestCard(result.link.token))).toMatchObject({ state: "card", stamps: 1 });
    // The guest's next order brings the same token, so the phone keeps its count.
    const again = await order({ mode: "delivery", phone: "01012345678", details: "12 Nile St" });
    expect((await json(again)).cardToken).toBe(cardToken);
    // A second tap on the same order, from the owner app or the counter, gives no second stamp.
    expect((await call(`${counter}/orders/${orderId}/stamp`, { body: { idempotencyKey: "order-0002" }, cookie })).status).toBe(409);
    expect((await call(`${settings}/orders/${orderId}/stamp`, { body: { idempotencyKey: "order-0003" } })).status).toBe(409);
    // The same number typed at the counter finds the same card.
    expect((await json(await call(counter + "/lookup", { body: { phone: "01012345678" }, cookie }))).card.stamps).toBe(1);

    expect(await json(await guestCard(cardToken))).toEqual({ state: "card", stamps: 1, stampsNeeded: 3, rewardsReady: 0, rewardEn: "A free drink", rewardAr: "مشروب مجاني" });
    // Another business's page, a made-up token and a malformed one show nothing.
    expect((await guestCard(cardToken, "unknown-page")).status).toBe(404);
    expect((await guestCard("x".repeat(43))).status).toBe(404);
    // A token with another card's key or a changed signature shows nothing either.
    const forged = (cardToken as string).slice(0, 60) + ((cardToken as string).endsWith("A") ? "BBBB" : "AAAA");
    expect((await guestCard(forged)).status).toBe(404);
    // A new card key (after a token leaked) switches every token off; the card itself stays.
    env = { ...env, LOYALTY_CARD_KEY: "k".repeat(32) };
    expect((await guestCard(cardToken)).status).toBe(404);
    expect((await guestCard("short")).status).toBe(400);
  });

  it("lets the owner app stamp an order card, keeps the gap between stamps, and refuses old or unknown orders", async () => {
    await lockedPhone();
    const first = await order({ mode: "pickup", phone: "01012345678", details: "Today 17:30", customerName: "Mona" });
    expect(first.status).toBe(202);
    const orderId = await orderIdOf();
    const stamped = await call(`${settings}/orders/${orderId}/stamp`, { body: { idempotencyKey: "owner-0001" } });
    expect(stamped.status).toBe(201);
    expect(await DB.prepare("SELECT cashier_id, cashier_name FROM loyalty_events").first()).toEqual({ cashier_id: null, cashier_name: "Owner app" });
    // A second order from the same guest within the gap is refused as too soon.
    await order({ mode: "pickup", phone: "01012345678", customerName: "Mona" });
    const secondId = await DB.prepare("SELECT id AS order_id FROM order_book WHERE claim_key IS NOT NULL AND id!=?").bind(orderId).first<{ order_id: string }>();
    const soon = await call(`${settings}/orders/${secondId!.order_id}/stamp`, { body: { idempotencyKey: "owner-0002" } });
    expect(soon.status).toBe(409);
    expect((await json(soon)).error).toBe("too_soon");
    // A stamped order is done; an order staff marked fake stays fake when stamped.
    expect(await DB.prepare("SELECT state FROM order_book WHERE id=?").bind(orderId).first("state")).toBe("done");
    // Unknown, malformed and day-old orders are refused.
    expect((await call(`${settings}/orders/33333333-3333-4333-8333-333333333333/stamp`, { body: { idempotencyKey: "owner-0003" } })).status).toBe(404);
    expect((await call(`${settings}/orders/nope/stamp`, { body: { idempotencyKey: "owner-0004" } })).status).toBe(404);
    await DB.prepare("UPDATE order_book SET created_at=?").bind(Date.parse(old)).run();
    expect((await call(`${settings}/orders/${secondId!.order_id}/stamp`, { body: { idempotencyKey: "owner-0005" } })).status).toBe(404);
    // Old claims go with their orders when the page's order book removes rows past retention.
    await (orderBook(env, "loyal-branch") as OrderBook).prune(Date.now() - guardRetentionMs);
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM order_book WHERE claim_key IS NOT NULL").first("n")).toBe(0);
  });

  it("gives a stamp only for an order of at least the owner's minimum: its own total when priced, else staff's word", async () => {
    const { cookie, mona } = await lockedPhone({ cooldownMinutes: 0, minOrderMinor: 15_000 });
    expect((await json(await call(settings + "/settings"))).program).toMatchObject({ minOrderMinor: 15_000 });
    // an owner app from before the minimum sends none: the saved minimum stays
    expect((await call(settings + "/settings", { method: "PUT", body: { enabled: true, stampsNeeded: 3, rewardEn: "A free drink", rewardAr: "مشروب مجاني",
      cooldownMinutes: 0, cashierDailyCap: 200 } })).status).toBe(200);
    expect((await json(await call(settings + "/settings"))).program).toMatchObject({ minOrderMinor: 15_000 });

    // a priced order under the minimum: no stamp, even if staff say the bill reached it; the order can be stamped later
    expect((await order({ mode: "pickup", phone: "01012345678", details: "Today 17:30", customerName: "Mona" })).status).toBe(202);
    const priced = await orderIdOf();
    await DB.prepare("UPDATE order_book SET stamp_total_minor=12000 WHERE id=?").bind(priced).run();
    for (const body of [{ idempotencyKey: "min-0001" }, { idempotencyKey: "min-0002", meetsMinimum: true }]) {
      const under = await call(`${settings}/orders/${priced}/stamp`, { body });
      expect(under.status).toBe(409);
      expect(await json(under)).toEqual({ error: "below_minimum", minimumMinor: 15_000, totalMinor: 12_000 });
    }
    expect(await DB.prepare("SELECT claim_stamped_at FROM order_book WHERE id=?").bind(priced).first("claim_stamped_at")).toBeNull();
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM loyalty_events").first("n")).toBe(0);
    await DB.prepare("UPDATE order_book SET stamp_total_minor=15000 WHERE id=?").bind(priced).run();
    expect((await call(`${settings}/orders/${priced}/stamp`, { body: { idempotencyKey: "min-0003" } })).status).toBe(201);

    // an order with no server total: the cashier confirms the bill reached the minimum
    await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie });
    expect((await order({ mode: "pickup", phone: "01055555555", details: "Today 18:00", customerName: "Omar" })).status).toBe(202);
    const unpriced = await orderIdOf();
    const unknown = await call(`${counter}/orders/${unpriced}/stamp`, { body: { idempotencyKey: "min-0004" }, cookie });
    expect(unknown.status).toBe(409);
    expect(await json(unknown)).toEqual({ error: "minimum_confirm_required", minimumMinor: 15_000 });
    expect((await call(`${counter}/orders/${unpriced}/stamp`, { body: { idempotencyKey: "min-0005", meetsMinimum: true }, cookie })).status).toBe(201);

    // a stamp by number has no order total either
    const byNumber = await call(counter + "/stamp", { body: { phone: "01066666666", idempotencyKey: "min-0006" }, cookie });
    expect(byNumber.status).toBe(409);
    expect((await json(byNumber)).error).toBe("minimum_confirm_required");
    expect((await call(counter + "/stamp", { body: { phone: "01066666666", idempotencyKey: "min-0007", meetsMinimum: true }, cookie })).status).toBe(201);
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM loyalty_events WHERE kind='stamp'").first("n")).toBe(3);

    // turned off (0): every order is stamped again, with no confirmation
    expect((await call(settings + "/settings", { method: "PUT", body: { enabled: true, stampsNeeded: 3, rewardEn: "A free drink", rewardAr: "مشروب مجاني",
      cooldownMinutes: 0, cashierDailyCap: 200, minOrderMinor: 0 } })).status).toBe(200);
    expect((await call(counter + "/stamp", { body: { phone: "01077777777", idempotencyKey: "min-0008" }, cookie })).status).toBe(201);
    const audit = await DB.prepare("SELECT metadata_json AS meta FROM audit_events WHERE operation='loyalty_program_changed' ORDER BY rowid DESC LIMIT 1").first<{ meta: string }>();
    expect(JSON.parse(audit!.meta)).toEqual({ by: "owner", before: { minOrderMinor: 15_000 }, after: { minOrderMinor: 0 } });
  });

  it("counts a priced order towards the minimum without its delivery fee, charged or given free", async () => {
    await lockedPhone({ cooldownMinutes: 0, minOrderMinor: 11_000 });
    const snapshot = { catalog: { categories: [{ id: "c1" }], products: [
      { id: "meal", title: { en: "Meal" }, priceMinor: 10_000, categoryIds: ["c1"] }, { id: "bowl", title: { en: "Bowl" }, priceMinor: 9_000, categoryIds: ["c1"] }] },
    profile: { orderCharges: { onsite: { taxPercent: 10 }, delivery: { taxPercent: 10, deliveryFeeMinor: 2_500 } },
      orderDeals: [{ id: "free", kind: "free_delivery", on: true, minSubtotalMinor: 10_000 }] } };
    await DB.prepare("UPDATE page_publications SET snapshot_json=? WHERE id='loyal-pub'").bind(JSON.stringify(snapshot)).run();
    forgetOrderPages();
    /** Sends one priced item and taps the owner app's stamp on that order. */
    const stamp = async (id: string, body: Record<string, unknown>, key: string, typed: Record<string, string> = {}) => {
      expect((await order({ items: [{ id, name: id, quantity: 1 }], ...body })).status).toBe(202);
      return call(`${settings}/orders/${await orderIdOf()}/stamp`, { body: { idempotencyKey: key, ...typed } });
    };
    const delivery = { mode: "delivery", phone: "01012345678", details: "12 Nile St" };
    // free delivery, exactly the minimum: the guest pays 110.00 and no fee, so nothing more is taken off
    expect((await stamp("meal", delivery, "free-0001")).status).toBe(201);
    // a paid fee never counts: 99.00 plus the 25.00 fee is over the minimum, the order without it is not
    await DB.prepare("UPDATE order_book SET created_at=created_at-1000").run();
    const paid = await stamp("bowl", delivery, "paid-0001");
    expect(await json(paid)).toEqual({ error: "below_minimum", minimumMinor: 11_000, totalMinor: 9_900 });
    // a table order has no fee: its total counts as it is
    await DB.prepare("UPDATE order_book SET created_at=created_at-1000").run();
    expect((await stamp("meal", { tableNumber: "4", customerName: "Sara" }, "table-0001", { phone: "01012345678" })).status).toBe(201);
  });

  it("gives counter guests a private card link without a stored row, and removing the guest empties it", async () => {
    const { cookie, mona } = await lockedPhone();
    await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie });
    // No card yet: no link.
    expect((await call(counter + "/card-link", { body: { phone }, cookie })).status).toBe(404);
    await call(counter + "/stamp", { body: { phone, idempotencyKey: "stamp-0001" }, cookie });
    const link = await json(await call(counter + "/card-link", { body: { phone: "01012345678" }, cookie }));
    expect(link.token).toMatch(/^[A-Za-z0-9_-]{64}$/);
    expect(link.url).toBe("/local/live/b/loyal-branch");
    expect((await json(await guestCard(link.token))).stamps).toBe(1);
    // The owner app makes links too; a phone in cashier mode cannot reach the owner's route.
    const ownerLink = await json(await call(settings + "/card-link", { body: { phone } }));
    expect(ownerLink.token).toBe(link.token);
    expect((await call(settings + "/card-link", { body: { phone }, cookie })).status).toBe(423);
    // Removing the guest deletes the card: the link shows no count, and no number or stamps.
    expect((await call(settings + "/remove-guest", { body: { phone } })).status).toBe(200);
    expect(await json(await guestCard(link.token))).toEqual({ state: "pending" });
  });

  it("stamps a table order by the number staff type, once, from the owner app or a cashier phone", async () => {
    const { cookie, mona } = await lockedPhone();
    await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie });
    // A table order with no number: no claim yet, so a plain one-tap stamp finds nothing.
    expect((await order({ tableNumber: "4", customerName: "Sara Adel" })).status).toBe(202);
    const tableOrder = await orderIdOf();
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM order_book WHERE claim_key IS NOT NULL").first("n")).toBe(0);
    expect((await call(`${counter}/orders/${tableOrder}/stamp`, { body: { idempotencyKey: "table-0001" }, cookie })).status).toBe(404);
    // A bad number is refused before anything is written.
    expect((await call(`${counter}/orders/${tableOrder}/stamp`, { body: { idempotencyKey: "table-0002", phone: "12" }, cookie })).status).toBe(422);
    // The cashier types the guest's number (Arabic digits are fine): one stamp, the order's first name on the card, order done.
    const stamped = await call(`${counter}/orders/${tableOrder}/stamp`, { body: { idempotencyKey: "table-0003", phone: "٠١٠١٢٣٤٥٦٧٨", firstName: "Sara Adel" }, cookie });
    expect(stamped.status).toBe(201);
    const body = await json(stamped);
    expect(body.card).toMatchObject({ stamps: 1, firstName: "Sara" });
    expect(await DB.prepare("SELECT state FROM order_book WHERE id=?").bind(tableOrder).first("state")).toBe("done");
    // The same order cannot be stamped again, even with another number.
    expect((await call(`${counter}/orders/${tableOrder}/stamp`, { body: { idempotencyKey: "table-0004", phone: "01099999999" }, cookie })).status).toBe(409);
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM order_book WHERE claim_key IS NOT NULL").first("n")).toBe(1);
    // The owner app stamps another table order by number; the same guest's card grows (the gap between stamps is off here).
    await DB.prepare("UPDATE loyalty_programs SET cooldown_minutes=0").run();
    expect((await order({ tableNumber: "5", customerName: "Sara" })).status).toBe(202);
    const second = await call(`${settings}/orders/${await orderIdOf()}/stamp`, { body: { idempotencyKey: "table-0005", phone } });
    expect(second.status).toBe(201);
    expect((await json(second)).card.stamps).toBe(2);
    // An order that staff marked fake, an unknown order, or loyalty off: no claim and no stamp.
    expect((await order({ tableNumber: "6", customerName: "Spam" })).status).toBe(202);
    const ignored = await orderIdOf();
    expect((await call(`${counter}/orders/${ignored}`, { body: { action: "ignore" }, cookie })).status).toBe(204);
    expect((await call(`${counter}/orders/${ignored}/stamp`, { body: { idempotencyKey: "table-0006", phone }, cookie })).status).toBe(404);
    expect((await call(`${counter}/orders/${crypto.randomUUID()}/stamp`, { body: { idempotencyKey: "table-0007", phone }, cookie })).status).toBe(404);
    await call(settings + "/settings", { method: "PUT", body: { enabled: false, stampsNeeded: 3, rewardEn: "A free drink", rewardAr: "مشروب مجاني", cooldownMinutes: 30, cashierDailyCap: 200 } });
    expect((await order({ tableNumber: "7", customerName: "Ali" })).status).toBe(202);
    expect((await call(`${settings}/orders/${await orderIdOf()}/stamp`, { body: { idempotencyKey: "table-0008", phone } })).status).toBe(404);
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM order_book WHERE claim_key IS NOT NULL").first("n")).toBe(2);
  });

  it("stamps a table order that carries the guest's optional number with one tap, and a table order without a number still sends", async () => {
    const { cookie, mona } = await lockedPhone();
    await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie });
    // On-site checkout with the optional WhatsApp number filled in (Arabic digits are fine): same claim and card token as delivery.
    const withNumber = await order({ tableNumber: "4", customerName: "Sara Adel", phone: "٠١٠١٢٣٤٥٦٧٨" });
    expect(withNumber.status).toBe(202);
    const { cardToken } = await json(withNumber);
    expect(cardToken).toMatch(/^[A-Za-z0-9_-]{64}$/);
    const claim = await DB.prepare("SELECT claim_key AS phone_key,claim_last3 AS phone_last3,claim_first_name AS first_name,claim_stamped_at AS stamped_at FROM order_book WHERE claim_key IS NOT NULL").first<Record<string, string>>();
    expect(claim).toMatchObject({ phone_last3: "678", first_name: "Sara" });
    expect(JSON.stringify(claim)).not.toContain("1012345678");
    const tableOrder = await orderIdOf();
    expect(await DB.prepare("SELECT table_key FROM order_book WHERE id=?").bind(tableOrder).first("table_key")).toBe("4");
    // The staff card needs no typing: one tap stamps, the order is done, a second tap gives no second stamp.
    const stamped = await call(`${counter}/orders/${tableOrder}/stamp`, { body: { idempotencyKey: "number-0001" }, cookie });
    expect(stamped.status).toBe(201);
    expect((await json(stamped)).card).toMatchObject({ stamps: 1, stampsNeeded: 3, firstName: "Sara", last3: "678" });
    expect(await DB.prepare("SELECT state FROM order_book WHERE id=?").bind(tableOrder).first("state")).toBe("done");
    expect((await call(`${counter}/orders/${tableOrder}/stamp`, { body: { idempotencyKey: "number-0002" }, cookie })).status).toBe(409);
    // The guest's phone sees its stamp count like a delivery guest.
    expect(await json(await guestCard(cardToken))).toMatchObject({ state: "card", stamps: 1, stampsNeeded: 3 });

    // No number: the order sends exactly as before, with no card token and no claim, and staff can still type the number.
    const without = await order({ tableNumber: "5", customerName: "Omar" });
    expect(without.status).toBe(202);
    expect(await json(without)).toEqual({ accepted: true, orderId: expect.stringMatching(/^[0-9a-f-]{36}$/) });
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM order_book WHERE claim_key IS NOT NULL").first("n")).toBe(1);
    expect((await call(`${counter}/orders/${await orderIdOf()}/stamp`, { body: { idempotencyKey: "number-0003" }, cookie })).status).toBe(404);
    // One digit short of an Egyptian mobile: the order still goes, but starts no card; staff can type the right number.
    expect((await order({ tableNumber: "7", customerName: "Omar", phone: "0101234567" })).status).toBe(202);
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM order_book WHERE claim_key IS NOT NULL").first("n")).toBe(1);
    const short = await orderIdOf();
    expect((await call(`${counter}/orders/${short}/stamp`, { body: { idempotencyKey: "number-0004", phone: "0101234567" }, cookie })).status).toBe(422);
    expect((await call(counter + "/stamp", { body: { phone: "0101234567", idempotencyKey: "number-0005" }, cookie })).status).toBe(422);
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM loyalty_cards").first("n")).toBe(1);
    // A number that cannot be one is refused before the order is saved.
    const before = await DB.prepare("SELECT COUNT(*) AS n FROM order_book").first("n");
    expect((await order({ tableNumber: "6", customerName: "Omar", phone: "12" })).status).toBe(422);
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM order_book").first("n")).toBe(before);
  });

  it("tells a staff phone what became of an order it opens, on the owner app and a cashier phone, and changes nothing", async () => {
    const { cookie, mona } = await lockedPhone();
    await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie });
    expect((await order({ tableNumber: "4", customerName: "Sara" })).status).toBe(202);
    const id = await orderIdOf();
    const check = async (cashier: boolean) => {
      const response = await call(cashier ? `${counter}/orders/${id}` : `${page}/pager/orders/${id}`, { body: { action: "check" }, ...(cashier ? { cookie } : {}) });
      return response.status === 200 ? (await json(response)).order : response.status;
    };
    expect(await check(false)).toEqual({ state: "waiting" });
    expect(await DB.prepare("SELECT state FROM order_book WHERE id=?").bind(id).first("state")).toBe("waiting");
    expect((await call(`${counter}/orders/${id}`, { body: { action: "done" }, cookie })).status).toBe(204);
    expect(await check(false)).toEqual({ state: "confirmed", by: "Mona" });
    expect(await check(true)).toEqual({ state: "confirmed", by: "Mona" });
    expect((await call(`${counter}/orders/${id}/cancel`, { body: {}, cookie })).status).toBe(200);
    expect(await check(true)).toEqual({ state: "cancelled", cancelledBy: "staff" });
    // the same checks as the order's actions: an unknown order, a person without this page, a tier without the ring
    expect((await call(`${page}/pager/orders/${crypto.randomUUID()}`, { body: { action: "check" } })).status).toBe(404);
    expect((await call(`${page}/pager/orders/${id}`, { body: { action: "check" }, headers: headersFor("stranger") })).status).toBe(403);
    await DB.prepare("UPDATE businesses SET plan_tier='T1' WHERE id='loyal-business'").run();
    expect(await check(false)).toBe(403);
    // the owner route asks for the ring's tier; a cashier phone needs only its cookie, as for confirm and cancel
    expect((await call(`${counter}/orders/${id}`, { body: { action: "check" } })).status).toBe(403);
  });

  it("a cancelled order loses its stamp claims, so no tap stamps it, with its number or one staff type", async () => {
    const { cookie, mona } = await lockedPhone({ groupStamps: "members" });
    await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie });
    const cancel = (orderId: string) => app.request("/api/pager/loyal-branch/cancel", { method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.10" }, body: JSON.stringify({ orderId }) }, env);
    // a group order with the owner's number and a friend's: both claims go with the cancel
    const members = [{ phone: "01020000001", name: "Friend" }];
    expect((await order({ tableNumber: "4", customerName: "Sara", phone, items: [{ name: "Latte", quantity: 2 }], members })).status).toBe(202);
    const id = await orderIdOf();
    expect((await DB.prepare("SELECT json_array_length(group_members) AS n FROM order_book WHERE id=?").bind(id).first("n") ?? 0)).toBe(1);
    expect(await json(await cancel(id))).toEqual({ state: "cancelled" });
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM order_book WHERE claim_key IS NOT NULL AND id=?").bind(id).first("n")).toBe(0);
    expect((await DB.prepare("SELECT json_array_length(group_members) AS n FROM order_book WHERE id=?").bind(id).first("n") ?? 0)).toBe(0);
    const tap = await call(`${counter}/orders/${id}/stamp`, { body: { idempotencyKey: "cancel-0001", group: 1 }, cookie });
    expect(tap.status).toBe(409);
    expect((await json(tap)).error).toBe("order_cancelled");
    // a table order with no number: staff typing one gives no stamp either
    expect((await order({ tableNumber: "5", customerName: "Omar" })).status).toBe(202);
    const plain = await orderIdOf();
    expect((await cancel(plain)).status).toBe(200);
    const typed = await call(`${counter}/orders/${plain}/stamp`, { body: { idempotencyKey: "cancel-0002", phone: "01011111111" }, cookie });
    expect((await json(typed)).error).toBe("order_cancelled");
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM loyalty_cards").first("n")).toBe(0);
    // a stamped order cannot be cancelled: it is no longer waiting
    expect((await order({ tableNumber: "6", customerName: "Mona", phone: "01022222222" })).status).toBe(202);
    const kept = await orderIdOf();
    expect((await call(`${counter}/orders/${kept}/stamp`, { body: { idempotencyKey: "cancel-0003" }, cookie })).status).toBe(201);
    expect((await cancel(kept)).status).toBe(409);
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM order_book WHERE claim_key IS NOT NULL AND id=?").bind(kept).first("n")).toBe(1);
  });

  it("a group order of 20 claims 20 guests, and stamps only as many as staff approve at the table", async () => {
    const { cookie, mona } = await lockedPhone({ groupStamps: "members" });
    await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie });
    const members = Array.from({ length: 20 }, (_, i) => ({ phone: `010${String(20000000 + i)}`, name: `Guest ${i}` }));
    // one item each and one for the order owner: no business cap on the group, one stamp per item ordered
    const sent = await order({ tableNumber: "7", customerName: "Sara", phone, items: [{ name: "Latte", quantity: 21 }], members });
    expect(sent.status).toBe(202);
    const id = await orderIdOf();
    expect((await DB.prepare("SELECT json_array_length(group_members) AS n FROM order_book WHERE id=?").bind(id).first("n") ?? 0)).toBe(20);
    // staff counted 2 guests at the table: 2 cards stamped, the other 18 closed with no stamp
    const stamped = await call(`${counter}/orders/${id}/stamp`, { body: { idempotencyKey: "group-0001", group: 2 }, cookie });
    expect(stamped.status).toBe(201);
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM loyalty_cards").first("n")).toBe(3);
    expect((await DB.prepare("SELECT COUNT(*) AS n FROM order_book WHERE group_members IS NOT NULL").first("n"))).toBe(0);
    // fewer items than guests: the claims stop at the items
    expect((await order({ tableNumber: "8", customerName: "Omar", items: [{ name: "Latte", quantity: 3 }], members })).status).toBe(202);
    expect((await DB.prepare("SELECT json_array_length(group_members) AS n FROM order_book WHERE id=?").bind(await orderIdOf()).first("n") ?? 0)).toBe(3);
  });

  it("stamps a whole group in one batch: skips a card inside the gap, stops at the cashier's cap, never stamps twice", async () => {
    const { cookie, mona } = await lockedPhone({ groupStamps: "members", cashierDailyCap: 6 });
    await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie });
    const members = Array.from({ length: 8 }, (_, i) => ({ phone: `010${String(30000000 + i)}`, name: `Guest ${i}` }));
    // guest 0 was stamped a minute ago (inside the 30-minute gap): skipped, and it does not use up the cap
    await call(counter + "/stamp", { body: { phone: members[0]!.phone, idempotencyKey: "group-pre-1" }, cookie });
    expect((await order({ tableNumber: "9", customerName: "Sara", phone, items: [{ name: "Latte", quantity: 9 }], members })).status).toBe(202);
    const id = await orderIdOf();
    const stamped = await call(`${counter}/orders/${id}/stamp`, { body: { idempotencyKey: "group-0101", group: 8 }, cookie });
    // cap 6, one used before: the order owner's own stamp comes first, then guests 1 to 4; the cap stops guests 5 to 7
    expect(stamped.status).toBe(201);
    expect((await json(stamped)).groupStamped).toBe(4);
    const stampsOf = async (p: string) => (await DB.prepare("SELECT stamps FROM loyalty_cards WHERE phone_last3=? ORDER BY created_at DESC LIMIT 1")
      .bind(p.slice(-3)).first<{ stamps: number }>())?.stamps ?? 0;
    expect(await Promise.all(members.map((member) => stampsOf(member.phone)))).toEqual([1, 1, 1, 1, 1, 0, 0, 0]);
    expect(await stampsOf(phone)).toBe(1);
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM loyalty_events WHERE kind='stamp'").first("n")).toBe(6);
    // every claim read was closed with the stamps, so a second tap (cap raised) stamps nobody
    expect((await DB.prepare("SELECT json_array_length(group_members) AS n FROM order_book WHERE id=?").bind(id).first("n") ?? 0)).toBe(0);
    await DB.prepare("UPDATE loyalty_programs SET cashier_daily_cap=200").run();
    const again = await call(`${counter}/orders/${id}/stamp`, { body: { idempotencyKey: "group-0102", group: 8 }, cookie });
    expect([again.status, (await json(again)).error]).toEqual([409, "already_stamped"]);
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM loyalty_events WHERE kind='stamp'").first("n")).toBe(6);
    // The day's totals count each stamp once, group or not (domain/loyalty-history.ts).
    expect((await DB.prepare("SELECT cashier_name, stamps FROM loyalty_daily").all()).results).toEqual([{ cashier_name: "Mona", stamps: 6 }]);
    expect(await DB.prepare("SELECT length(round_marks) AS n FROM loyalty_cards WHERE phone_last3=?").bind(members[1]!.phone.slice(-3)).first("n")).toBe(5);
  });

  it("shows nothing when loyalty is turned off, and drops the claim when no staff phone took the order", async () => {
    const { cookie, mona } = await lockedPhone();
    await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie });
    const { cardToken } = await json(await order({ mode: "delivery", phone, details: "Home" }));
    await call(`${counter}/orders/${await orderIdOf()}/stamp`, { body: { idempotencyKey: "order-0001" }, cookie });
    await call(settings + "/settings", { method: "PUT", body: { enabled: false, stampsNeeded: 3, rewardEn: "A free drink", rewardAr: "مشروب مجاني", cooldownMinutes: 30, cashierDailyCap: 200 } });
    expect(await json(await guestCard(cardToken))).toEqual({ state: "off" });
    await call(settings + "/settings", { method: "PUT", body: { enabled: true, stampsNeeded: 3, rewardEn: "A free drink", rewardAr: "مشروب مجاني", cooldownMinutes: 30, cashierDailyCap: 200 } });
    await DB.prepare("DELETE FROM pager_push_subscriptions").run();
    pagerPublicKeyCacheBust();
    expect((await order({ mode: "delivery", phone: "01099999999", details: "Home" })).status).toBe(503);
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM order_book WHERE claim_key IS NOT NULL").first("n")).toBe(1);
  });

  it("gives one stamp for one order and one stamp for one key, even on a double tap with no gap between stamps", async () => {
    const { cookie, mona } = await lockedPhone({ cooldownMinutes: 0 });
    await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie });
    expect((await order({ mode: "delivery", phone, details: "12 Nile St" })).status).toBe(202);
    const orderId = await orderIdOf();
    // Two taps on the same order card at once (two keys, or the owner app and the counter): one stamp.
    const taps = await Promise.all([
      call(`${counter}/orders/${orderId}/stamp`, { body: { idempotencyKey: "race-0001" }, cookie }),
      call(`${settings}/orders/${orderId}/stamp`, { body: { idempotencyKey: "race-0002" } }),
    ]);
    expect(taps.map((tap) => tap.status).sort()).toEqual([201, 409]);
    const stampsOf = async () => (await DB.prepare("SELECT stamps FROM loyalty_cards").first<{ stamps: number }>())!.stamps;
    expect(await stampsOf()).toBe(1);
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM loyalty_events").first("n")).toBe(1);
    // The same counter stamp sent twice at once (a retry): one stamp, one event, and both answers name it.
    const retries = await Promise.all([1, 2].map(() => call(counter + "/stamp", { body: { phone, idempotencyKey: "race-0003" }, cookie })));
    expect(await stampsOf()).toBe(2);
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM loyalty_events").first("n")).toBe(2);
    expect(retries.map((retry) => retry.status).sort()).toEqual([200, 201]);
    // A stamp that failed (the program was turned off meanwhile) leaves the order free to stamp later.
    expect((await order({ mode: "delivery", phone, details: "12 Nile St" })).status).toBe(202);
    const laterId = await orderIdOf();
    await DB.prepare("UPDATE loyalty_programs SET enabled=0").run();
    expect((await call(`${settings}/orders/${laterId}/stamp`, { body: { idempotencyKey: "race-0004" } })).status).toBe(409);
    await DB.prepare("UPDATE loyalty_programs SET enabled=1").run();
    expect((await call(`${settings}/orders/${laterId}/stamp`, { body: { idempotencyKey: "race-0005" } })).status).toBe(201);
    expect(await stampsOf()).toBe(3);
  });
});
