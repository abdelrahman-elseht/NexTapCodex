// Owns staff's Confirm that gives the loyalty stamp by itself (owner, Dec 22), its Undo, the group guests counted after it, what
// the guest's status check answers after it, and the one-time code for the free item (routes owner-pager, owner-counter,
// owner-loyalty and pager; domain/loyalty-confirm.ts and loyalty-win.ts), on real D1. Excludes the screens (order-stamp-card,
// site-stamps, site-sent-order), the separate Stamp button (phase1-loyalty-orders) and the cost (phase1-order-feature-cost).
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { loyaltyCardSecret } from "../../workers/phase1-foundation/src/domain/loyalty-keys";
import { winCodeCard } from "../../workers/phase1-foundation/src/domain/loyalty-win";
import { pagerPublicKeyCacheBust } from "../../workers/phase1-foundation/src/domain/pager-push";

const migrations = resolve("infra/cloudflare/d1/migrations");
const headersFor = (subject: string) => ({ "content-type": "application/json", "x-local-test-owner": subject,
  "x-local-test-owner-email": `${subject}@example.test`, "x-owner-grant-revision": "1", "x-owner-service-revision": "1",
  "x-owner-assignment-revision": "1", "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" });
const owner = headersFor("loyal-owner");
const page = "/owner/businesses/loyal-business/pages/loyal-branch";
const settings = page + "/loyalty";
const counter = page + "/counter";
const phone = "+20 101 234 5678";
const receiverPublic = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
const testVapidPublic = "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
const testVapidPrivate = "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw";
const authSecret = "BTBZMqHH6r4Tts7J_aSIgg";
const LOCAL_KEY = loyaltyCardSecret({ APP_ENV: "local" });
const items = [{ name: "Latte", quantity: 1 }];

describe("Confirm gives the stamp", () => {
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
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-loyalty-confirm" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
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

  const FRIEND = "22222222-2222-4222-8222-222222222222";
  const guest = (path: string, body: unknown, device: string | null = null) => app.request(`/api/pager/loyal-branch${path}`, { method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.10", ...(device ? { cookie: `nx_pager=${device}` } : {}) }, body: JSON.stringify(body) }, env);
  /** The phone each order came from: a new one each time, since one phone sends no two orders in a row here. */
  const phones = new Map<string, string>();
  const order = async (body: Record<string, unknown> = {}, device: string = crypto.randomUUID()) => {
    const sent = await guest("", { idempotencyKey: crypto.randomUUID(), items, tableNumber: "4", customerName: "Sara Adel", ...body }, device);
    expect(sent.status).toBe(202);
    const { orderId } = await json(sent) as { orderId: string };
    phones.set(orderId, device);
    return orderId;
  };
  const status = async (orderId: string, device: string | null = phones.get(orderId)!) => json(await guest("/status", { orderId }, device));
  const appConfirm = (orderId: string, stamp: Record<string, unknown> | null = {}) => call(`${page}/pager/orders/${orderId}`, { body: { action: "done", ...(stamp ? { stamp } : {}) } });
  const confirm = (orderId: string, cookie: string, stamp: Record<string, unknown> | null = {}) => call(`${counter}/orders/${orderId}`, { body: { action: "done", ...(stamp ? { stamp } : {}) }, cookie });
  const stateOf = (orderId: string) => DB.prepare("SELECT state FROM order_book WHERE id=?").bind(orderId).first("state");
  const count = (sql: string) => DB.prepare(sql).first("n");
  const events = () => count("SELECT COUNT(*) AS n FROM loyalty_events WHERE kind='stamp' AND undone_at IS NULL");
  /** Mona signed in on the cashier phone. */
  const signedIn = async (program: Record<string, unknown> = {}) => {
    const locked = await lockedPhone({ cooldownMinutes: 0, ...program });
    expect((await call(counter + "/sign-in", { body: { cashierId: locked.mona, pin: "1234" }, cookie: locked.cookie })).status).toBe(200);
    return locked;
  };
  /** Only a manager gives a free item by the number alone. */
  const asManager = async ({ cookie, omar }: { cookie: string; omar: string }) => { expect((await call(counter + "/sign-in", { body: { cashierId: omar, pin: "9876" }, cookie })).status).toBe(200); };
  /** Confirms orders until the card is one stamp short of a free item (the program asks for 3). */
  const twoStamps = async (cookie: string) => { for (let n = 0; n < 2; n += 1) expect((await json(await confirm(await order({ phone }), cookie))).stamp.ok).toBe(true); };

  it("confirms and stamps in one request, from the cashier phone and the owner app", async () => {
    const { cookie } = await signedIn();
    const first = await order({ phone });
    const answer = await confirm(first, cookie);
    expect(answer.status).toBe(200);
    expect(await json(answer)).toEqual({ stamp: { ok: true, card: expect.objectContaining({ stamps: 1, stampsNeeded: 3, firstName: "Sara", last3: "678" }), eventId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      last3: "678", groupStamped: 0, rewardEn: "A free drink", rewardAr: "مشروب مجاني", link: expect.objectContaining({ token: expect.any(String) }) } });
    expect(await stateOf(first)).toBe("done");
    const second = await json(await appConfirm(await order({ mode: "delivery", phone, details: "12 Nile St" })));
    expect(second.stamp).toMatchObject({ ok: true, card: { stamps: 2 } });
    expect(await events()).toBe(2);
  });

  it("an app that does not ask for a stamp yet confirms as before, with no stamp", async () => {
    const { cookie } = await signedIn();
    const id = await order({ phone });
    expect((await confirm(id, cookie, null)).status).toBe(204);
    expect([await stateOf(id), await events()]).toEqual(["done", 0]);
    expect(await status(id)).toEqual({ state: "confirmed", made: expect.any(Number), in: 15 });
    // the stamp can still be given from the open card
    expect((await call(`${counter}/orders/${id}/stamp`, { body: { idempotencyKey: `order-${id}` }, cookie })).status).toBe(201);
  });

  describe("still confirms the order when there is no stamp, and says why", () => {
    const refused = async (answer: Response, id: string, error: string) => {
      expect(answer.status).toBe(200);
      const body = await json(answer);
      expect(body.stamp).toMatchObject({ ok: false, error });
      expect(await stateOf(id)).toBe("done");
      expect((await status(id)).state).toBe("confirmed");
      return body;
    };

    it("inside the gap between two stamps, with the time of the next one", async () => {
      const { cookie } = await signedIn({ cooldownMinutes: 30 });
      await confirm(await order({ phone }), cookie);
      const id = await order({ phone });
      expect((await refused(await confirm(id, cookie), id, "too_soon")).stamp.nextStampAt).toMatch(/^\d{4}-/);
      expect(await events()).toBe(1);
      // the refusal handed the order's claim back: once the gap is over staff can stamp it from the card
      await DB.prepare("UPDATE loyalty_programs SET cooldown_minutes=0").run();
      expect((await call(`${counter}/orders/${id}/stamp`, { body: { idempotencyKey: `order-${id}` }, cookie })).status).toBe(201);
    });

    it("under the owner's minimum, and with no known total until staff say the bill reached it", async () => {
      const { cookie } = await signedIn({ minOrderMinor: 10000 });
      const small = await order({ phone });
      await DB.prepare("UPDATE order_book SET stamp_total_minor=5000 WHERE id=?").bind(small).run();
      await refused(await confirm(small, cookie), small, "below_minimum");
      const unknown = await order({ phone });
      await refused(await confirm(unknown, cookie), unknown, "minimum_confirm_required");
      expect(await events()).toBe(0);
      const told = await call(`${counter}/orders/${unknown}/stamp`, { body: { idempotencyKey: `order-${unknown}`, meetsMinimum: true }, cookie });
      expect(told.status).toBe(201);
      const enough = await order({ phone });
      await DB.prepare("UPDATE order_book SET stamp_total_minor=10000 WHERE id=?").bind(enough).run();
      expect((await json(await confirm(enough, cookie))).stamp.ok).toBe(true);
    });

    it("after the cashier's daily limit, which the owner app does not have", async () => {
      const { cookie } = await signedIn({ cashierDailyCap: 1 });
      await confirm(await order({ phone }), cookie);
      const id = await order({ phone: "01099999999" });
      await refused(await confirm(id, cookie), id, "cashier_daily_cap");
      expect((await json(await appConfirm(await order({ phone: "01088888888" })))).stamp.ok).toBe(true);
    });

    it("with loyalty off since the order came", async () => {
      const { cookie } = await signedIn();
      const id = await order({ phone });
      await DB.prepare("UPDATE loyalty_programs SET enabled=0").run();
      await refused(await confirm(id, cookie), id, "loyalty_off");
    });

    it("on a cashier phone where nobody signed in with a PIN", async () => {
      const { cookie } = await lockedPhone();
      const id = await order({ phone });
      await refused(await confirm(id, cookie), id, "cashier_sign_in_required");
    });

    it("on tier 2, which has the cashier phone but no loyalty", async () => {
      const { cookie } = await signedIn();
      const id = await order({ phone });
      await DB.prepare("UPDATE businesses SET plan_tier='T2' WHERE id='loyal-business'").run();
      await refused(await confirm(id, cookie), id, "feature_not_entitled");
      expect(await events()).toBe(0);
    });

    it("for a table order with no number; the number staff type on the card stamps it, before or after Confirm", async () => {
      const { cookie } = await signedIn();
      const without = await order();
      await refused(await confirm(without, cookie), without, "no_number");
      expect((await call(`${counter}/orders/${without}/stamp`, { body: { idempotencyKey: `order-${without}`, phone, firstName: "Sara" }, cookie })).status).toBe(201);
      const wrong = await order();
      await refused(await confirm(wrong, cookie, { phone: "12" }), wrong, "invalid_phone");
      expect((await json(await confirm(await order(), cookie, { phone: "٠١٠١٢٣٤٥٦٧٨", firstName: "Sara Adel" }))).stamp).toMatchObject({ ok: true, card: { stamps: 2, firstName: "Sara" } });
    });

    it("when the stamp step fails (the loyalty tables cannot be written); a later tap still gives the one stamp", async () => {
      const { cookie } = await signedIn();
      const id = await order({ phone });
      const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
      await DB.prepare("CREATE TRIGGER broken BEFORE INSERT ON loyalty_events BEGIN SELECT RAISE(ABORT,'broken'); END").run();
      await refused(await confirm(id, cookie), id, "stamp_failed");
      await DB.prepare("DROP TRIGGER broken").run();
      expect(quiet).toHaveBeenCalled();
      quiet.mockRestore();
      expect((await call(`${counter}/orders/${id}/stamp`, { body: { idempotencyKey: `order-${id}` }, cookie })).status).toBe(201);
      expect(await events()).toBe(1);
    });
  });

  it("gives one stamp when two phones confirm at once, on a retry after a lost answer, and says who confirmed first", async () => {
    const { cookie } = await signedIn();
    const id = await order({ phone });
    const answers = await Promise.all([confirm(id, cookie), appConfirm(id), confirm(id, cookie)]);
    expect(answers.map((answer) => answer.status)).toEqual([200, 200, 200]);
    expect(await events()).toBe(1);
    const again = await json(await confirm(id, cookie));
    expect(again).toMatchObject({ already: { guestCancelled: false }, stamp: { ok: true, card: { stamps: 1 } } });
    expect(await events()).toBe(1);
  });

  it("gives no stamp for an order the guest cancelled or staff marked as fake, unless staff confirm the fake one after all", async () => {
    const { cookie } = await signedIn();
    const cancelled = await order({ phone });
    expect((await guest("/cancel", { orderId: cancelled })).status).toBe(200);
    expect(await json(await confirm(cancelled, cookie))).toMatchObject({ already: { guestCancelled: true } });
    const fake = await order({ phone });
    expect((await call(`${counter}/orders/${fake}`, { body: { action: "ignore" }, cookie })).status).toBe(204);
    expect(await status(fake)).toEqual({ state: "ignored" });
    expect(await events()).toBe(0);
    expect((await json(await confirm(fake, cookie))).stamp.ok).toBe(true);
    expect(await events()).toBe(1);
  });

  it("keeps a Confirm when a second phone, which has not heard of it, presses Ignore", async () => {
    const { cookie } = await signedIn();
    const id = await order({ phone });
    expect((await confirm(id, cookie)).status).toBe(200);
    const late = await call(`${counter}/orders/${id}`, { body: { action: "ignore" }, cookie });
    expect(late.status).toBe(200);
    expect(await json(late)).toEqual({ already: { by: "Mona", guestCancelled: false } });
    expect(await json(await call(`${page}/pager/orders/${id}`, { body: { action: "ignore" } }))).toEqual({ already: { by: "Mona", guestCancelled: false } });
    expect((await status(id)).state).toBe("confirmed");
    // cancelling on purpose works as before
    expect((await call(`${counter}/orders/${id}/cancel`, { body: {}, cookie })).status).toBe(200);
    expect(await status(id)).toMatchObject({ state: "cancelled", by: "staff" });
  });

  it("refuses a screen whose cashier the owner turned off, at once, and only a screen that had one", async () => {
    const { cookie, mona } = await signedIn();
    const shown = { ...owner, "x-nextap-cashier": "1" };
    const press = (path: string, body: object, headers: Record<string, string> = shown) => call(`${counter}/orders/${path}`, { body, cookie, headers });
    const confirmed = await order(), waiting = await order();
    expect((await press(confirmed, { action: "done" })).status).toBe(204);
    expect((await call(`${settings}/cashiers/${mona}`, { method: "PATCH", body: { active: false } })).status).toBeLessThan(300);
    for (const [path, body] of [[waiting, { action: "done" }], [waiting, { action: "ignore" }], [confirmed, { action: "ready" }], [`${confirmed}/cancel`, {}]] as const) {
      const refused = await press(path, body);
      expect(refused.status).toBe(401);
      expect(await json(refused)).toEqual({ error: "cashier_sign_in_required" });
    }
    expect(await stateOf(waiting)).toBe("waiting");
    expect((await status(confirmed)).state).toBe("confirmed");
    // the phone can still load, to show who may sign in, and a phone where nobody signed in still answers orders
    expect((await call(counter + "/state", { cookie, headers: shown })).status).toBe(200);
    expect((await press(waiting, { action: "done" }, owner)).status).toBe(204);
  });

  describe("Undo", () => {
    const undo = (orderId: string, eventId: string, cookie: string) => call(`${counter}/orders/${orderId}/undo-stamp`, { body: { eventId }, cookie });

    it("takes back the stamp and the free item it made, leaves the order confirmed, and lets staff stamp the right number", async () => {
      const { cookie } = await signedIn();
      await twoStamps(cookie);
      const id = await order({ phone });
      const { stamp } = await json(await confirm(id, cookie));
      expect(stamp.card).toMatchObject({ rewardsReady: 1 });
      const { code } = await status(id);
      expect((await undo(id, stamp.eventId, cookie)).status).toBe(200);
      expect(await stateOf(id)).toBe("done");
      const lookup = async (number: string) => (await json(await call(counter + "/lookup", { body: { phone: number }, cookie }))).card;
      expect(await lookup(phone)).toMatchObject({ stamps: 2, rewardsReady: 0 });
      // the guest's phone hears no stamp any more, and the code it already had gives nothing
      expect(await status(id)).toEqual({ state: "confirmed", made: expect.any(Number), in: 15 });
      expect((await call(counter + "/lookup-token", { body: { token: code }, cookie })).status).toBe(404);
      // safe to repeat after a lost answer
      expect((await undo(id, stamp.eventId, cookie)).status).toBe(200);
      expect(await lookup(phone)).toMatchObject({ stamps: 2 });
      expect((await call(`${counter}/orders/${id}/stamp`, { body: { idempotencyKey: "right-number", phone: "01077777777" }, cookie })).status).toBe(201);
      expect(await lookup("01077777777")).toMatchObject({ stamps: 1 });
      expect(await lookup(phone)).toMatchObject({ stamps: 2 });
    });

    it("is refused after the free item was given, after the undo minutes, and for another page's or an unknown stamp", async () => {
      const phoneOf = await signedIn();
      const { cookie } = phoneOf;
      await twoStamps(cookie);
      const id = await order({ phone });
      const { stamp } = await json(await confirm(id, cookie));
      expect((await undo(id, crypto.randomUUID(), cookie)).status).toBe(409);
      await asManager(phoneOf);
      expect((await call(counter + "/redeem", { body: { phone, expectedRewardsRedeemed: 0, idempotencyKey: "redeem-01" }, cookie })).status).toBe(200);
      expect((await undo(id, stamp.eventId, cookie)).status).toBe(409);
      const old2 = await order({ phone: "01066666666" });
      const stale = (await json(await confirm(old2, cookie))).stamp.eventId as string;
      await DB.prepare("UPDATE loyalty_events SET created_at='2020-01-01T00:00:00.000Z' WHERE id=?").bind(stale).run();
      expect((await undo(old2, stale, cookie)).status).toBe(409);
    });

    it("from the owner app too", async () => {
      await signedIn();
      const id = await order({ phone });
      const { stamp } = await json(await appConfirm(id));
      expect((await call(`${settings}/orders/${id}/undo-stamp`, { body: { eventId: stamp.eventId } })).status).toBe(200);
      expect(await events()).toBe(0);
    });
  });

  describe("a group order", () => {
    const members = [{ phone: "01020000001", name: "Ali" }, { phone: "01020000002", name: "Mai" }];
    const groupOrder = () => order({ phone, items: [{ name: "Latte", quantity: 3 }], members });

    it("stamps only the sender when staff left nobody else in the count, then the ones they add, once", async () => {
      const { cookie } = await signedIn({ groupStamps: "members" });
      const id = await groupOrder();
      expect((await json(await confirm(id, cookie))).stamp).toMatchObject({ ok: true, groupStamped: 0 });
      expect(await events()).toBe(1);
      const counted = await call(`${counter}/orders/${id}/stamp-group`, { body: { group: 1 }, cookie });
      expect([counted.status, await json(counted)]).toEqual([201, { groupStamped: 1 }]);
      expect(await events()).toBe(2);
      expect((await call(`${counter}/orders/${id}/stamp-group`, { body: { group: 2 }, cookie })).status).toBe(409);
      expect(await events()).toBe(2);
    });

    it("stamps the ones counted before Confirm with it, and Undo takes them all back so staff can count again", async () => {
      const { cookie } = await signedIn({ groupStamps: "members" });
      const id = await groupOrder();
      const { stamp } = await json(await confirm(id, cookie, { group: 2 }));
      expect(stamp).toMatchObject({ ok: true, groupStamped: 2 });
      // a lost answer: the same stamps, with the same count
      expect((await json(await confirm(id, cookie, { group: 2 }))).stamp).toMatchObject({ ok: true, eventId: stamp.eventId, groupStamped: 2 });
      expect(await events()).toBe(3);
      expect(await events()).toBe(3);
      expect(await json(await call(`${counter}/orders/${id}/undo-stamp`, { body: { eventId: stamp.eventId }, cookie }))).toEqual({ groupUndone: 2 });
      expect(await events()).toBe(0);
      expect((await call(`${counter}/orders/${id}/stamp`, { body: { idempotencyKey: "again-0001", phone, group: 1 }, cookie })).status).toBe(201);
      expect(await events()).toBe(2);
    });

    it("at the cashier's daily limit stamps the sender first, then as many friends as still fit", async () => {
      const { cookie } = await signedIn({ groupStamps: "members", cashierDailyCap: 2 });
      const id = await groupOrder();
      expect((await json(await confirm(id, cookie, { group: 2 }))).stamp).toMatchObject({ ok: true, groupStamped: 1, card: { last3: "678", stamps: 1 } });
      expect(await events()).toBe(2);
      expect(await stateOf(id)).toBe("done");
    });

    it("stamps the friends although the sender had a stamp a short while ago, and says both", async () => {
      const { cookie } = await signedIn({ groupStamps: "members", cooldownMinutes: 60 });
      await confirm(await order({ phone }), cookie);
      const { stamp } = await json(await confirm(await groupOrder(), cookie, { group: 2 }));
      expect(stamp).toMatchObject({ ok: false, error: "too_soon", groupStamped: 2 });
      expect(await events()).toBe(3);
    });
  });

  describe("the free item's code of a friend whose card a group order filled (owner, Dec 28)", () => {
    const friend = "01020000001", codeId = "0a1b2c3d1798372800000";
    const counterOf = (cookie: string) => ({
      lookup: (token: string) => call(counter + "/lookup-token", { body: { token }, cookie }),
      redeem: (token: string, expectedRewardsRedeemed: number, idempotencyKey: string) => call(counter + "/redeem-token", { body: { token, expectedRewardsRedeemed, idempotencyKey }, cookie }),
    });
    /** A group order whose friend's phone showed a code, confirmed with that friend in the count: what that phone is told, and the sender's stamp. */
    const groupStamp = async (cookie: string, sender = phone) => {
      const device = crypto.randomUUID();
      const sent = await app.request("/api/pager/loyal-branch", { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.10", cookie: `nx_pager=${device}`, "x-nextap-friends": codeId },
        body: JSON.stringify({ idempotencyKey: crypto.randomUUID(), items: [{ name: "Latte", quantity: 2 }], tableNumber: "4", customerName: "Sara Adel", phone: sender, members: [{ phone: friend, name: "Ali" }] }) }, env);
      expect(sent.status).toBe(202);
      const { orderId: id } = await json(sent) as { orderId: string };
      const { stamp } = await json(await confirm(id, cookie, { group: 1 }));
      expect(stamp).toMatchObject({ ok: true, groupStamped: 1 });
      const told = await DB.prepare("SELECT friends_stamped AS told FROM order_book WHERE id=?").bind(id).first<string>("told");
      expect(told!.startsWith(`${codeId} `)).toBe(true);
      return { id, stamp, news: JSON.parse(told!.slice(codeId.length + 1)) as { card: { rewardsReady: number }; won?: true; code?: string; cardToken: string } };
    };
    const filled = async (cookie: string) => { await groupStamp(cookie, "01030000001"); await groupStamp(cookie, "01030000002"); return groupStamp(cookie, "01030000003"); };
    const works = async (code: string) => (await json(await app.request("/api/loyalty/card/loyal-branch", { method: "POST", headers: { "cf-connecting-ip": "192.0.2.10" }, body: JSON.stringify({ code }) }, env))).code as boolean;

    it("scans as the sender's does, gives the item once, and a second scan is refused, also when another free item is ready", async () => {
      const { cookie } = await signedIn({ groupStamps: "members" }), at = counterOf(cookie);
      const first = await groupStamp(cookie, "01030000001");
      expect([first.news.won, first.news.code]).toEqual([undefined, undefined]);
      await groupStamp(cookie, "01030000002");
      const { news } = await groupStamp(cookie, "01030000003"), code = news.code!;
      expect(news).toMatchObject({ won: true, card: { stamps: 0, rewardsReady: 1 } });
      expect(await json(await at.lookup(code))).toMatchObject({ card: { rewardsReady: 1, rewardsRedeemed: 0, firstName: "Ali" }, last3: "001" });
      expect((await at.redeem(code, 0, "friend-01")).status).toBe(200);
      const next = (await filled(cookie)).news.code!;
      for (const answer of [await at.lookup(code), await at.redeem(code, 1, "friend-02"), await at.redeem(code, 0, "friend-03")]) {
        expect([answer.status, (await json(answer)).error]).toEqual([409, "already_redeemed"]);
      }
      expect((await at.redeem(next, 1, "friend-04")).status).toBe(200);
      expect(await count("SELECT rewards_redeemed AS n FROM loyalty_cards WHERE phone_last3='001' AND first_name='Ali'")).toBe(2);
    });

    it("stops with Undo, with a cancelled order, and when the friend told their number instead", async () => {
      const phoneOf = await signedIn({ groupStamps: "members" });
      const { cookie } = phoneOf, at = counterOf(cookie);
      const undone = await filled(cookie);
      expect(await works(undone.news.code!)).toBe(true);
      expect((await call(`${counter}/orders/${undone.id}/undo-stamp`, { body: { eventId: undone.stamp.eventId }, cookie })).status).toBe(200);
      expect(await works(undone.news.code!)).toBe(false);
      expect([(await at.lookup(undone.news.code!)).status, (await at.redeem(undone.news.code!, 0, "friend-05")).status]).toEqual([404, 404]);
      const cancelled = await groupStamp(cookie, "01030000004");
      expect(cancelled.news.code).toBeTruthy();
      expect((await call(`${counter}/orders/${cancelled.id}/cancel`, { body: {}, cookie })).status).toBe(200);
      expect((await at.lookup(cancelled.news.code!)).status).toBe(404);
      const told = await groupStamp(cookie, "01030000005");
      await asManager(phoneOf);
      expect((await call(counter + "/redeem", { body: { phone: friend, expectedRewardsRedeemed: 0, idempotencyKey: "number-02" }, cookie })).status).toBe(200);
      expect((await at.lookup(told.news.code!)).status).toBe(409);
    });

    it("comes only with the stamp that filled the card: a free item ready before the order gives none", async () => {
      const { cookie } = await signedIn({ groupStamps: "members" });
      await filled(cookie);
      const { news } = await groupStamp(cookie, "01030000004");
      expect(news.card).toMatchObject({ stamps: 1, rewardsReady: 1 });
      expect([news.won, news.code]).toEqual([undefined, undefined]);
    });
  });

  describe("staff cancel a confirmed order (owner, Dec 20)", () => {
    const cancel = (orderId: string, cookie?: string) => cookie ? call(`${counter}/orders/${orderId}/cancel`, { body: {}, cookie }) : call(`${page}/pager/orders/${orderId}/cancel`, { body: {} });
    const stamps = async (cookie: string, number = phone) => (await json(await call(counter + "/lookup", { body: { phone: number }, cookie }))).card?.stamps;
    /** The order and its stamp came this many hours ago. */
    const older = async (orderId: string, hours: number) => {
      const at = Date.now() - hours * 3_600_000;
      await DB.batch([DB.prepare("UPDATE order_book SET created_at=? WHERE id=?").bind(at, orderId),
        DB.prepare("UPDATE loyalty_events SET created_at=? WHERE idempotency_key=?").bind(new Date(at).toISOString(), `order-${orderId}`)]);
    };

    it("takes its stamp back hours later, tells the guest's page, and lets nobody stamp it again", async () => {
      const { cookie } = await signedIn();
      const earlier = await order({ phone });
      await confirm(earlier, cookie);
      await older(earlier, 6);
      const id = await order({ phone });
      await confirm(id, cookie);
      await older(id, 5);
      expect(await stamps(cookie)).toBe(2);
      expect(await json(await cancel(id))).toEqual({ cancelled: true, stampsRemoved: 1, stampsKept: 0 });
      expect([await stamps(cookie), await events()]).toEqual([1, 1]);
      expect(await status(id)).toEqual({ state: "cancelled", by: "staff" });
      // again after a lost answer: the same end, and nothing more goes
      expect(await json(await cancel(id, cookie))).toEqual({ cancelled: true, stampsRemoved: 0, stampsKept: 0 });
      expect(await stamps(cookie)).toBe(1);
      expect((await call(`${counter}/orders/${id}/stamp`, { body: { idempotencyKey: "after-cancel" }, cookie })).status).toBe(409);
      expect(await json(await confirm(id, cookie))).toEqual({ already: { by: "Mona", guestCancelled: false, staffCancelled: true } });
      expect(await events()).toBe(1);
      // it still counts as an order, in the nightly totals' state
      expect(await stateOf(id)).toBe("done");
    });

    it("takes back the free item its stamp completed, and the code for it stops working", async () => {
      const { cookie } = await signedIn();
      await twoStamps(cookie);
      const id = await order({ phone });
      await confirm(id, cookie);
      const { code } = await status(id) as { code: string };
      expect((await call(counter + "/lookup-token", { body: { token: code }, cookie })).status).toBe(200);
      expect(await json(await cancel(id, cookie))).toMatchObject({ stampsRemoved: 1, stampsKept: 0 });
      expect((await call(counter + "/lookup-token", { body: { token: code }, cookie })).status).toBe(404);
      expect(await stamps(cookie)).toBe(2);
    });

    it("leaves a stamp that has a newer one or a given free item after it, and says so", async () => {
      const phoneOf = await signedIn();
      const { cookie } = phoneOf;
      const first = await order({ phone });
      await confirm(first, cookie);
      await older(first, 2);
      await confirm(await order({ phone }), cookie);
      expect(await json(await cancel(first, cookie))).toEqual({ cancelled: true, stampsRemoved: 0, stampsKept: 1 });
      expect(await stamps(cookie)).toBe(2);
      // held: the guest's page keeps the count it has
      expect(await status(first)).toEqual({ state: "cancelled", by: "staff", held: true });
      const third = await order({ phone });
      await confirm(third, cookie);
      await asManager(phoneOf);
      await call(counter + "/redeem", { body: { phone, expectedRewardsRedeemed: 0, idempotencyKey: "gave-the-item" }, cookie });
      expect(await json(await cancel(third, cookie))).toMatchObject({ stampsRemoved: 0, stampsKept: 1 });
    });

    it("takes back a stamp given to a typed number after an Undo, and the whole group's", async () => {
      const { cookie } = await signedIn({ groupStamps: "members" });
      const id = await order({ phone, items: [{ name: "Latte", quantity: 3 }], members: [{ phone: "01022222222", name: "Omar" }, { phone: "01033333333", name: "Laila" }] });
      await confirm(id, cookie, { group: 2 });
      expect(await events()).toBe(3);
      expect(await json(await cancel(id, cookie))).toEqual({ cancelled: true, stampsRemoved: 3, stampsKept: 0 });
      expect(await events()).toBe(0);
      const other = await order({ phone });
      const { stamp } = await json(await confirm(other, cookie));
      await call(`${counter}/orders/${other}/undo-stamp`, { body: { eventId: stamp.eventId }, cookie });
      expect((await call(`${counter}/orders/${other}/stamp`, { body: { idempotencyKey: "typed-again", phone: "01044444444" }, cookie })).status).toBe(201);
      expect(await stamps(cookie, "01044444444")).toBe(1);
      expect(await json(await cancel(other, cookie))).toEqual({ cancelled: true, stampsRemoved: 1, stampsKept: 0 });
      expect(await events()).toBe(0);
    });

    it("refuses an order that waits, one the guest cancelled, one from yesterday, and another page's", async () => {
      const { cookie } = await signedIn();
      const waiting = await order({ phone });
      expect([(await cancel(waiting)).status, (await json(await cancel(waiting))).error]).toEqual([409, "order_not_confirmed"]);
      const gone = await order({ phone });
      await guest("/cancel", { orderId: gone }, phones.get(gone)!);
      expect((await json(await cancel(gone))).error).toBe("order_cancelled");
      const old = await order({ phone });
      await confirm(old, cookie);
      await older(old, 25);
      expect((await cancel(old, cookie)).status).toBe(404);
      expect((await call(`/owner/businesses/loyal-business/pages/loyal-main/pager/orders/${old}/cancel`, { body: {} })).status).toBe(404);
      expect(await events()).toBe(1);
    });

    it("an order staff cancelled can no longer be marked ready", async () => {
      const { cookie } = await signedIn();
      const id = await order({ tableNumber: "9" });
      await confirm(id, cookie, null);
      await cancel(id, cookie);
      expect((await call(`${counter}/orders/${id}`, { body: { action: "ready" }, cookie })).status).toBe(409);
    });
  });

  describe("the guest's status check", () => {
    it("carries the count after the stamp to any phone that asks, and the one-time code only to the phone that sent the order", async () => {
      const { cookie } = await signedIn();
      const first = await order({ phone });
      expect(await status(first)).toEqual({ state: "waiting" });
      await confirm(first, cookie);
      const card = { state: "card", stamps: 1, stampsNeeded: 3, rewardsReady: 0, rewardEn: "A free drink", rewardAr: "مشروب مجاني" };
      expect(await status(first)).toEqual({ state: "confirmed", made: expect.any(Number), in: 15, card });
      await confirm(await order({ phone }), cookie);
      const last = await order({ phone });
      await confirm(last, cookie);
      const full = { state: "confirmed", made: expect.any(Number), in: 15, card: { ...card, stamps: 0, rewardsReady: 1 }, won: true };
      expect(await status(last)).toEqual({ ...full, code: expect.stringMatching(/^[A-Za-z0-9_-]{44}$/) });
      expect(await status(last, FRIEND)).toEqual(full);
      expect(await status(last, null)).toEqual(full);
    });

    it("gives no code for a free item that was ready before this order", async () => {
      const { cookie } = await signedIn();
      await twoStamps(cookie);
      await confirm(await order({ phone }), cookie);
      const next = await order({ phone }, FRIEND);
      await confirm(next, cookie);
      expect(await status(next, FRIEND)).toEqual({ state: "confirmed", made: expect.any(Number), in: 15, card: expect.objectContaining({ stamps: 1, rewardsReady: 1 }) });
    });

    it("carries the count of a stamp given with the Stamp button too", async () => {
      const { cookie } = await signedIn();
      const id = await order();
      await call(`${counter}/orders/${id}/stamp`, { body: { idempotencyKey: `order-${id}`, phone }, cookie });
      expect(await status(id)).toMatchObject({ state: "confirmed", card: { stamps: 1 } });
    });

    it("says soon while the stamp is being written, for ten seconds at most", async () => {
      await signedIn();
      const id = await order({ phone });
      await DB.prepare("UPDATE order_book SET state='done',closed_at=?,claim_stamped_at=? WHERE id=?").bind(Date.now(), new Date().toISOString(), id).run();
      expect(await status(id)).toEqual({ state: "confirmed", made: expect.any(Number), in: 15, soon: true });
      await DB.prepare("UPDATE order_book SET closed_at=? WHERE id=?").bind(Date.now() - 11_000, id).run();
      // the stamp stands, with no count to show
      expect(await status(id)).toEqual({ state: "confirmed", made: expect.any(Number), in: 15, held: true });
    });
  });

  describe("the one-time code at the counter", () => {
    const wonCode = async (cookie: string) => { await twoStamps(cookie); const id = await order({ phone }); await confirm(id, cookie); return (await status(id)).code as string; };
    const lookup = (token: string, cookie: string) => call(counter + "/lookup-token", { body: { token }, cookie });
    const redeem = (token: string, cookie: string, expectedRewardsRedeemed: number, idempotencyKey: string) => call(counter + "/redeem-token", { body: { token, expectedRewardsRedeemed, idempotencyKey }, cookie });

    it("opens the guest's card and gives the free item once; the same picture again is refused, also after the next free item", async () => {
      const { cookie } = await signedIn();
      const code = await wonCode(cookie);
      expect(await json(await lookup(code, cookie))).toMatchObject({ card: { rewardsReady: 1, rewardsRedeemed: 0 }, last3: "678" });
      const given = await redeem(code, cookie, 0, "give-0001");
      expect(given.status).toBe(200);
      // a retry of the same tap after a lost answer is the same free item
      expect((await redeem(code, cookie, 0, "give-0001")).status).toBe(200);
      expect(await count("SELECT rewards_redeemed AS n FROM loyalty_cards")).toBe(1);
      const next = await wonCode(cookie);
      expect(next).not.toBe(code);
      for (const answer of [await lookup(code, cookie), await redeem(code, cookie, 1, "give-0002"), await redeem(code, cookie, 0, "give-0003")]) {
        expect(answer.status).toBe(409);
        expect((await json(answer)).error).toBe("already_redeemed");
      }
      expect((await redeem(next, cookie, 1, "give-0004")).status).toBe(200);
    });

    it("stops working when the guest told their number instead", async () => {
      const phoneOf = await signedIn();
      const { cookie } = phoneOf;
      const code = await wonCode(cookie);
      await asManager(phoneOf);
      expect((await call(counter + "/redeem", { body: { phone, expectedRewardsRedeemed: 0, idempotencyKey: "number-01" }, cookie })).status).toBe(200);
      expect((await lookup(code, cookie)).status).toBe(409);
    });

    it("is refused when changed, and when signed with another key or for another business", async () => {
      const { cookie } = await signedIn();
      const code = await wonCode(cookie);
      for (let at = 0; at < 44; at += 1) {
        const changed = code.slice(0, at) + (code[at] === "A" ? "B" : "A") + code.slice(at + 1);
        expect(await winCodeCard(DB, LOCAL_KEY, "loyal-business", changed)).toBeNull();
      }
      expect(await winCodeCard(DB, LOCAL_KEY, "loyal-business", code)).toMatchObject({ used: 0 });
      expect(await winCodeCard(DB, LOCAL_KEY, "another-business", code)).toBeNull();
      expect(await winCodeCard(DB, "k".repeat(32), "loyal-business", code)).toBeNull();
      expect((await lookup("A".repeat(44), cookie)).status).toBe(404);
      expect((await lookup("A".repeat(43), cookie)).status).toBe(400);
    });

    it("still works after the stamp log of 14 days is cleaned", async () => {
      const { cookie } = await signedIn();
      const code = await wonCode(cookie);
      await DB.prepare("DELETE FROM loyalty_events").run();
      expect((await lookup(code, cookie)).status).toBe(200);
    });

    describe("asked by the guest's page before it shows the code (POST /api/loyalty/card/<slug>)", () => {
      /** What the page sends (stamps.js): the card token it keeps, if any, and the code. No content-type header, as there. */
      const ask = (body: Record<string, unknown>, slug = "loyal-branch") => app.request(`/api/loyalty/card/${slug}`, { method: "POST", headers: { "cf-connecting-ip": "192.0.2.10" }, body: JSON.stringify(body) }, env);
      const tokenOf = async (cookie: string, number = phone) => (await json(await confirm(await order({ phone: number }), cookie))).stamp.link.token as string;
      const ready = { state: "card", stamps: 0, stampsNeeded: 3, rewardsReady: 1, rewardEn: "A free drink", rewardAr: "مشروب مجاني" };

      it("works until staff undo its stamp, with the card token or with the code alone", async () => {
        const { cookie } = await signedIn();
        const token = await tokenOf(cookie);
        await confirm(await order({ phone }), cookie);
        const id = await order({ phone });
        const { stamp } = await json(await confirm(id, cookie));
        const { code } = await status(id);
        expect(await json(await ask({ token, code }))).toEqual({ ...ready, code: true });
        expect(await json(await ask({ token: "", code }))).toEqual({ ...ready, code: true });
        // a page that sends no code hears nothing of one
        expect(await json(await ask({ token }))).toEqual(ready);
        expect((await call(`${counter}/orders/${id}/undo-stamp`, { body: { eventId: stamp.eventId }, cookie })).status).toBe(200);
        expect(await json(await ask({ token, code }))).toEqual({ ...ready, stamps: 2, rewardsReady: 0, code: false });
        // the number staff typed may have been someone else's: a phone with nothing but the code sees no count after Undo
        expect(await json(await ask({ code }))).toEqual({ state: "pending", code: false });
        // the free item is won again with a new stamp: the old picture still gives nothing
        await confirm(await order({ phone }), cookie);
        expect(await json(await ask({ token, code }))).toEqual({ ...ready, code: false });
      });

      it("stops once the free item was given, by the code or by the number, also when another one is ready", async () => {
        const phoneOf = await signedIn();
        const { cookie } = phoneOf;
        const first = await wonCode(cookie);
        expect((await redeem(first, cookie, 0, "give-0001")).status).toBe(200);
        expect(await json(await ask({ code: first }))).toEqual({ ...ready, rewardsReady: 0, code: false });
        const second = await wonCode(cookie);
        expect(await json(await ask({ code: second }))).toEqual({ ...ready, code: true });
        expect(await json(await ask({ code: first }))).toEqual({ ...ready, code: false });
        await asManager(phoneOf);
        expect((await call(counter + "/redeem", { body: { phone, expectedRewardsRedeemed: 1, idempotencyKey: "number-01" }, cookie })).status).toBe(200);
        expect(await json(await ask({ code: second }))).toEqual({ ...ready, rewardsReady: 0, code: false });
      });

      it("still works after the stamp log of 14 days is cleaned", async () => {
        const { cookie } = await signedIn();
        const code = await wonCode(cookie);
        await DB.prepare("DELETE FROM loyalty_events").run();
        expect(await json(await ask({ code }))).toEqual({ ...ready, code: true });
      });

      it("shows the phone's own card, with no working code, when the code is for another card", async () => {
        const { cookie } = await signedIn();
        const code = await wonCode(cookie), token = await tokenOf(cookie, "01077777777");
        expect(await json(await ask({ token, code }))).toEqual({ ...ready, stamps: 1, rewardsReady: 0, code: false });
      });

      it("opens nothing for a changed code, an unknown page or a malformed value, and nothing of a card with loyalty off", async () => {
        const { cookie } = await signedIn();
        const code = await wonCode(cookie), changed = code.slice(0, 43) + (code[43] === "A" ? "B" : "A");
        expect((await ask({ code: changed })).status).toBe(404);
        expect((await ask({ code }, "unknown-page")).status).toBe(404);
        const token = await tokenOf(cookie);
        expect(await json(await ask({ token, code: changed }))).toMatchObject({ rewardsReady: 1, code: false });
        for (const body of [{}, { code: "short" }, { token: "short", code }, { token, code: "short" }, { code: 7 }, { token: "", code: "" }]) expect((await ask(body)).status).toBe(400);
        await DB.prepare("UPDATE loyalty_programs SET enabled=0").run();
        expect(await json(await ask({ code }))).toEqual({ state: "off", code: false });
      });
    });

    it("shows a guest who typed someone else's number only the free item their own order completed", async () => {
      const { cookie } = await signedIn();
      // a card ready since yesterday; a stranger orders with its number
      await wonCode(cookie);
      const stranger = await order({ phone }, FRIEND);
      await confirm(stranger, cookie);
      expect(await status(stranger, FRIEND)).not.toHaveProperty("code");
    });
  });
});
