import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { pruneLoyaltyEvents } from "../../workers/phase1-foundation/src/domain/loyalty";
import { d1OrderSql, migrateOrderBook, orderBook } from "../../workers/phase1-foundation/src/domain/order-book";
import { orderRecord } from "../../workers/phase1-foundation/src/domain/order-records";
import { pagerPublicKeyCacheBust, sendPager } from "../../workers/phase1-foundation/src/domain/pager-push";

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

describe("loyalty stamps and cashier mode", () => {
  let miniflare: Miniflare;
  let env: Env;
  let DB: Env["DB"];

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
      d1Databases: { DB: "phase1-loyalty-counter" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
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
      ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"] };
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
    ]);
  });

  afterEach(async () => miniflare?.dispose());

  it("lets a signed-in cashier read the lines of one order of this page, by its id, while it waits or for a day, and nothing else", async () => {
    const { cookie, mona, omar } = await lockedPhone();
    const uid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
    const put = (n: number, pageId = "loyal-branch") => orderBook(env, pageId).guard({ table: String(n), device: `phone-${n}`, orderId: uid(n),
      record: orderRecord({ tableNumber: String(n), customerName: "Sara", phone: "201012345678", note: "private", items: [{ name: "Latte", quantity: 2, options: ["Milk: Oat"] }] }) });
    for (const n of [1, 2, 3]) await put(n);
    await put(4, "loyal-main");
    const lines = (n: number, as: string | null = cookie, path = counter) => call(`${path}/orders/${uid(n)}/lines`, as ? { cookie: as } : {});
    const refused = async (response: Response, status: number, error?: string) => {
      expect(response.status).toBe(status);
      const body = await response.text();
      if (error) expect(body).toContain(error);
      expect(body).not.toContain("Latte");
    };

    await refused(await lines(1), 401, "cashier_sign_in_required");
    expect((await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie })).status).toBe(200);
    const read = await lines(1);
    expect(read.status).toBe(200);
    expect(read.headers.get("cache-control")).toBe("private, no-store");
    // the lines only: no name, number or note
    expect(await read.json()).toEqual({ items: [{ n: "Latte", q: 2, o: ["Milk: Oat"] }] });

    await refused(await lines(9), 404);                                   // a guessed number
    await refused(await lines(4), 404);                                   // another page's order, asked through this one
    await refused(await lines(4, cookie, "/owner/businesses/loyal-business/pages/loyal-main/counter"), 423, "counter_locked");
    await refused(await lines(1, cookie, "/owner/businesses/other-business/pages/other-page/counter"), 423, "counter_locked");
    await refused(await lines(1, null), 403, "counter_required");       // a signed-in owner phone that is not a cashier phone
    await refused(await lines(1, "x".repeat(40)), 403, "counter_required"); // a made-up cashier cookie
    await refused(await call(`${counter}/orders/${uid(1)}/lines`, { cookie, headers: { "content-type": "application/json" } }), 401); // signed out of the account
    await refused(await call(`${counter}/orders/${uid(1)}/lines`, { cookie, headers: headersFor("loyal-other") }), 403); // another person's account

    // sent more than a day ago: readable only while nobody has answered it
    const aged = Date.now() - 25 * 60 * 60_000;
    await DB.prepare("UPDATE order_book SET created_at=? WHERE id IN (?,?)").bind(aged, uid(2), uid(3)).run();
    await orderBook(env, "loyal-branch").mark(uid(3), "done", "Mona");
    expect((await lines(2)).status).toBe(200);
    await refused(await lines(3), 404);
    await orderBook(env, "loyal-branch").mark(uid(1), "done", "Mona");
    expect((await lines(1)).status).toBe(200);                            // answered today

    // five wrong PINs lock the phone for the next sign-in; signed out, it reads nothing
    expect((await call(counter + "/sign-out", { body: {}, cookie })).status).toBe(200);
    await refused(await lines(1), 401, "cashier_sign_in_required");
    for (let tries = 0; tries < 6; tries++) await call(counter + "/sign-in", { body: { cashierId: mona, pin: "0000" }, cookie });
    expect((await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie })).status).not.toBe(200);
    await refused(await lines(1), 401, "cashier_sign_in_required");

    // a cashier the owner removed, a plan without the cashier phone, and cashier mode turned off
    await DB.prepare("UPDATE counter_locks SET cashier_id=?").bind(omar).run();
    expect((await lines(1)).status).toBe(200);
    await DB.prepare("UPDATE counter_cashiers SET active=0 WHERE id=?").bind(omar).run();
    await refused(await lines(1), 401, "cashier_sign_in_required");
    await DB.prepare("UPDATE counter_cashiers SET active=1 WHERE id=?").bind(omar).run();
    await DB.prepare("UPDATE businesses SET plan_tier='T1'").run();
    await refused(await lines(1), 403, "feature_not_entitled");
    await DB.prepare("UPDATE businesses SET plan_tier='T3'").run();
    await DB.prepare("UPDATE counter_locks SET revoked_at='now'").run();
    await refused(await lines(1), 403, "counter_required");
  });

  it("keeps loyalty and the staff extras (more cashiers, waiter tables, more phones, late badge, order limits) on tier 3", async () => {
    await DB.prepare("UPDATE businesses SET plan_tier='T2' WHERE id='loyal-business'").run();
    const loyalty = { error: "feature_not_entitled", feature: "loyalty", requiredTier: 3 };
    const staff = { error: "feature_not_entitled", feature: "staffExtras", requiredTier: 3 };
    // the settings stay readable, so the owner app can show the lock
    expect((await call(settings + "/settings")).status).toBe(200);
    expect((await call(page + "/late-orders")).status).toBe(200);
    expect((await call(page + "/order-limits")).status).toBe(200);
    const refused: Array<[Response, unknown]> = [
      [await call(settings + "/settings", { method: "PUT", body: { enabled: true, stampsNeeded: 3, rewardEn: "A free drink", rewardAr: "مشروب مجاني" } }), loyalty],
      [await call(settings + "/summary"), loyalty],
      [await call(settings + "/guest-card", { body: { phone } }), loyalty],
      [await call(settings + "/cashiers", { body: { name: "Mona", role: "cashier", pin: "1234", tables: "1-4" } }), staff],
      [await call(page + "/late-orders", { method: "PUT", body: { minutes: 9 } }), staff],
      [await call(page + "/order-limits", { method: "PUT", body: { tableWaitingMax: 4, phoneGapMinutes: 3 } }), staff],
    ];
    for (const [response, body] of refused) {
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual(body);
    }
    await DB.prepare("UPDATE businesses SET plan_tier='T3' WHERE id='loyal-business'").run();
    expect((await call(page + "/late-orders", { method: "PUT", body: { minutes: 9 } })).status).toBe(200);
    expect((await call(settings + "/cashiers", { body: { name: "Mona", role: "cashier", pin: "1234", tables: "1-4" } })).status).toBe(201);
  });

  it("gives tier 2 one cashier PIN phone: one cashier, one manager, one phone, no tables, alerts but no stamps (owner, Dec 16)", async () => {
    const extras = { error: "feature_not_entitled", feature: "staffExtras", requiredTier: 3 };
    // tier 1 has no cashier phone at all
    await DB.prepare("UPDATE businesses SET plan_tier='T1'").run();
    expect(await json(await call(settings + "/cashiers", { body: { name: "Mona", role: "cashier", pin: "1234" } })))
      .toEqual({ error: "feature_not_entitled", feature: "cashierRing", requiredTier: 2 });
    await DB.prepare("UPDATE businesses SET plan_tier='T2'").run();
    const mona = (await json(await call(settings + "/cashiers", { body: { name: "Mona", role: "cashier", pin: "1234" } }))).id as string;
    expect(mona).toBeTruthy();
    const second = await call(settings + "/cashiers", { body: { name: "Sara", role: "cashier", pin: "5555" } });
    expect(second.status).toBe(409);
    expect(await second.json()).toEqual({ ...extras, error: "one_per_role_below_tier_4" });
    const omar = (await json(await call(settings + "/cashiers", { body: { name: "Omar", role: "manager", pin: "9876" } }))).id as string;
    expect((await call(settings + "/cashiers", { body: { name: "Hany", role: "manager", pin: "4444" } })).status).toBe(409);
    // no waiter tables, and no turning the manager into a second cashier
    expect((await call(settings + "/cashiers/" + mona, { method: "PATCH", body: { tables: "1-3" } })).status).toBe(403);
    expect((await call(settings + "/cashiers/" + omar, { method: "PATCH", body: { role: "cashier" } })).status).toBe(409);
    // a cashier who left can be replaced, and the one who left cannot come back while the new one is there
    expect((await call(settings + "/cashiers/" + mona, { method: "PATCH", body: { active: false } })).status).toBe(200);
    const nour = (await json(await call(settings + "/cashiers", { body: { name: "Nour", role: "cashier", pin: "2468" } }))).id as string;
    expect((await call(settings + "/cashiers/" + mona, { method: "PATCH", body: { active: true } })).status).toBe(409);

    const locked = await call(settings + "/counter-phones", { body: { label: "Counter" } });
    expect(locked.status).toBe(201);
    const cookie = /nextap_counter=([^;]+)/.exec(locked.headers.get("set-cookie") ?? "")![1]!;
    const another = await call(settings + "/counter-phones", { body: { label: "Bar" }, headers: headersFor("loyal-other") });
    expect(another.status).toBe(409);
    expect(await another.json()).toEqual({ ...extras, error: "one_phone_below_tier_4" });

    const state = await json(await call(counter + "/state", { cookie }));
    expect(state.loyalty).toBe(false);
    expect(state.cashiers.map((cashier: { name: string }) => cashier.name).sort()).toEqual(["Nour", "Omar"]);
    expect((await call(counter + "/sign-in", { body: { cashierId: nour, pin: "2468" }, cookie })).status).toBe(200);
    // the cashier's phone takes order alerts; loyalty stays tier 3
    const ring = await call(counter + "/pager-device", { body: { endpoint: "https://push.example.test/counter-t3", keys: { p256dh: "BPkey", auth: "authkey" } }, cookie });
    expect(ring.status).toBe(200);
    expect(await json(await call(counter + "/lookup", { body: { phone }, cookie }))).toEqual({ error: "feature_not_entitled", feature: "loyalty", requiredTier: 3 });
    expect((await call(counter + "/stamp", { body: { phone, idempotencyKey: "t3-stamp-1" }, cookie })).status).toBe(403);
    // leaving cashier mode still takes the manager PIN
    expect(await json(await call(counter + "/unlock", { body: { cashierId: omar, pin: "9876" }, cookie }))).toEqual({ locked: false });
  });

  it("after a move down to tier 2, only the first cashier and the first manager sign in; the rest wait for tier 3", async () => {
    const { cookie, mona, omar } = await lockedPhone();
    const sara = (await json(await call(settings + "/cashiers", { body: { name: "Sara", role: "cashier", pin: "5555", tables: "" } }))).id as string;
    await DB.prepare("UPDATE businesses SET plan_tier='T2'").run();
    const state = await json(await call(counter + "/state", { cookie }));
    expect(state.cashiers.map((cashier: { id: string }) => cashier.id).sort()).toEqual([mona, omar].sort());
    expect(await json(await call(counter + "/sign-in", { body: { cashierId: sara, pin: "5555" }, cookie })))
      .toEqual({ error: "feature_not_entitled", feature: "staffExtras", requiredTier: 3 });
    expect((await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie })).status).toBe(200);
    await DB.prepare("UPDATE businesses SET plan_tier='T3'").run();
    expect((await call(counter + "/sign-in", { body: { cashierId: sara, pin: "5555" }, cookie })).status).toBe(200);
  });

  it("after a move down to tier 2, the owner keeps one of each and the rest can no longer sign in or ring (owner, Dec 16)", async () => {
    // a tier 3 café: 2 cashiers, 2 managers, 3 counter phones (one linked to order alerts) and 2 phones connected in the owner app
    const { cookie: first, mona, omar } = await lockedPhone();
    const sara = (await json(await call(settings + "/cashiers", { body: { name: "Sara", role: "cashier", pin: "5555" } }))).id as string;
    const hany = (await json(await call(settings + "/cashiers", { body: { name: "Hany", role: "manager", pin: "4444" } }))).id as string;
    const cookieOf = (response: Response) => /nextap_counter=([^;]+)/.exec(response.headers.get("set-cookie") ?? "")![1]!;
    const second = cookieOf(await call(settings + "/counter-phones", { body: { label: "Bar" } }));
    const third = cookieOf(await call(settings + "/counter-phones", { body: { label: "Terrace" } }));
    expect((await call(counter + "/sign-in", { body: { cashierId: sara, pin: "5555" }, cookie: second })).status).toBe(200);
    expect((await call(counter + "/pager-device", { body: { endpoint: "https://push.example.test/bar", keys: { p256dh: "BKey_5", auth: "auth_5" } }, cookie: second })).status).toBe(200);
    await DB.batch(["a", "b"].map((name, n) => DB.prepare(`INSERT INTO pager_push_subscriptions (id,page_id,endpoint,p256dh,auth,created_at,updated_at)
      VALUES (?,'loyal-branch',?,'BKey_6','auth_6',?,'now')`).bind("device-" + name, "https://push.example.test/device-" + name, `2026-12-0${n + 1}T09:00:00Z`)));
    const credentials = { publicKey: "x", privateKey: "x", subject: "mailto:test@example.test" };
    const tried = async () => { pagerPublicKeyCacheBust(); const r = await sendPager(DB, "loyal-branch", { kind: "test" }, credentials, async () => new Response(null, { status: 201 })); return r.delivered + r.failed; };
    expect(await tried()).toBe(3);
    // tier 3 is within its limits: no card, and nothing to remove
    expect((await json(await call(settings + "/keep-staff"))).over).toBe(false);
    expect(await json(await call(settings + "/keep-staff", { body: { counterPhones: [], staff: [], devices: [] } }))).toEqual({ error: "staff_within_plan" });

    await DB.prepare("UPDATE businesses SET plan_tier='T2'").run();
    const listed = await json(await call(settings + "/keep-staff"));
    expect(listed.over).toBe(true);
    expect([listed.counterPhones.length, listed.cashiers.length, listed.managers.length, listed.devices.length]).toEqual([3, 2, 2, 2]);
    const front = (listed.counterPhones as Array<{ id: string; label: string }>).find((phone) => phone.label === "Front counter")!.id;
    const others = (listed.counterPhones as Array<{ id: string }>).map((phone) => phone.id).filter((id) => id !== front);
    // a keep-list still over the plan
    const over = await call(settings + "/keep-staff", { body: { counterPhones: [front, others[0]], staff: [mona, omar], devices: ["device-a"] } });
    expect(over.status).toBe(409);
    expect(await over.json()).toEqual({ error: "keep_over_plan_limit", feature: "staffExtras", requiredTier: 3 });
    expect((await call(settings + "/keep-staff", { body: { counterPhones: [front], staff: [mona, omar, sara], devices: [] } })).status).toBe(409);
    // another business's ids
    await DB.batch([
      DB.prepare("INSERT INTO businesses (id,name,plan_tier,plan_pro,created_at,updated_at) VALUES ('other-business','Other','T2',1,'now','now')"),
      DB.prepare("INSERT INTO counter_cashiers (id,business_id,name,role,pin_salt,pin_hash,created_at,updated_at) VALUES ('other-cashier','other-business','Zed','cashier',?,?,'now','now')")
        .bind("s".repeat(32), "h".repeat(64)),
    ]);
    const foreign = await call(settings + "/keep-staff", { body: { counterPhones: [front], staff: ["other-cashier", omar], devices: [] } });
    expect(foreign.status).toBe(404);
    expect(await foreign.json()).toEqual({ error: "staff_not_found" });
    // a collaborator with page edit access is not the owner
    await DB.batch([
      DB.prepare(`INSERT INTO owner_identities (id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES ('loyal-collab-id','https://owner.cloudflareaccess.com','loyal-collab','loyal-collab@example.test','loyal-collab@example.test','now','now')`),
      DB.prepare("INSERT INTO owner_memberships (id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('loyal-collab-member','loyal-collab-id','loyal-business','staff',1,'now','now')"),
      ...["page:read", "page:edit"].map((capability) => DB.prepare(`INSERT INTO owner_page_grants (membership_id,business_id,page_id,capability,active,revision,updated_at)
        VALUES ('loyal-collab-member','loyal-business','loyal-branch',?,1,1,'now')`).bind(capability)),
    ]);
    const collaborator = { ...headersFor("loyal-collab"), "x-owner-page-grant-revision": "1" };
    for (const method of ["GET", "POST"]) {
      const refused = await call(settings + "/keep-staff", { method, headers: collaborator, ...(method === "POST" ? { body: { counterPhones: [front], staff: [mona, omar], devices: ["device-a"] } } : {}) });
      expect(refused.status, method).toBe(403);
      expect(await json(refused)).toEqual({ error: "owner_only" });
    }
    // keeping a counter phone but no manager would leave nobody to take it out of cashier mode
    expect(await json(await call(settings + "/keep-staff", { body: { counterPhones: [front], staff: [mona], devices: ["device-a"] } }))).toEqual({ error: "manager_pin_required" });
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM counter_locks WHERE revoked_at IS NULL").first("n")).toBe(3);

    // keep 1 / 1 / 1 and one connected phone: the rest goes in one call
    expect(await json(await call(settings + "/keep-staff", { body: { counterPhones: [front], staff: [mona, omar], devices: ["device-a"] } }))).toEqual({ removed: 5 });
    expect((await json(await call(settings + "/keep-staff"))).over).toBe(false);
    for (const cookie of [second, third]) expect(await json(await call(counter + "/state", { cookie }))).toEqual({ error: "counter_required" });
    expect((await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie: first })).status).toBe(200);
    // back on tier 3 the removed staff and phones stay removed: their PINs no longer sign in, only the kept connected phone rings
    await DB.prepare("UPDATE businesses SET plan_tier='T3'").run();
    for (const [cashierId, pin] of [[hany, "4444"], [sara, "5555"]]) {
      expect(await json(await call(counter + "/sign-in", { body: { cashierId, pin }, cookie: first }))).toEqual({ error: "cashier_not_found" });
    }
    expect(await tried()).toBe(1);
    expect((await DB.prepare("SELECT id FROM pager_push_subscriptions").all<{ id: string }>()).results.map((row) => row.id)).toEqual(["device-a"]);
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM counter_cashiers WHERE business_id='loyal-business' AND active=1").first("n")).toBe(2);
  });

  it("keeps program defaults, refuses duplicate cashier names and PINs, and needs a manager before cashier mode", async () => {
    const empty = await json(await call(settings + "/settings"));
    expect(empty.program).toMatchObject({ enabled: false, stampsNeeded: 8, cooldownMinutes: 30 });
    expect((await call(settings + "/cashiers", { body: { name: "Mona", role: "cashier", pin: "١٢٣٤" } })).status).toBe(201);
    expect(await json(await call(settings + "/cashiers", { body: { name: "mona", role: "cashier", pin: "5555" } }))).toEqual({ error: "cashier_name_taken" });
    expect(await json(await call(settings + "/cashiers", { body: { name: "Sara", role: "cashier", pin: "1234" } }))).toEqual({ error: "cashier_pin_taken" });
    expect((await call(settings + "/cashiers", { body: { name: "Sara", role: "cashier", pin: "12" } })).status).toBe(400);
    const refused = await call(settings + "/counter-phones", { body: { label: null } });
    expect(refused.status).toBe(409);
    expect(refused.headers.get("set-cookie")).toBeNull();
    const listed = await json(await call(settings + "/settings"));
    expect(JSON.stringify(listed)).not.toMatch(/pin_hash|pin_salt|1234/);
  });

  it("saves the line under the guest's number: the program's own, the owner's text in both languages (80 characters each), or none", async () => {
    const program = { enabled: true, stampsNeeded: 8, rewardEn: "A free coffee", rewardAr: "قهوة مجانية", cooldownMinutes: 30, cashierDailyCap: 200 };
    const put = (body: Record<string, unknown>) => call(settings + "/settings", { method: "PUT", body: { ...program, ...body } });
    // Before the owner chooses, and for a request that leaves the line out, the program's own text is used.
    expect((await json(await call(settings + "/settings"))).program).toMatchObject({ lineMode: "default", lineEn: "", lineAr: "" });
    expect((await put({})).status).toBe(200);
    expect((await json(await call(settings + "/settings"))).program).toMatchObject({ lineMode: "default" });
    // Own text, English and Arabic, trimmed, exactly 80 characters allowed.
    const en80 = "e".repeat(80);
    const ar80 = "ع".repeat(80);
    expect((await put({ lineMode: "custom", lineEn: ` ${en80} `, lineAr: ar80 })).status).toBe(200);
    expect((await json(await call(settings + "/settings"))).program).toMatchObject({ lineMode: "custom", lineEn: en80, lineAr: ar80 });
    // 81 characters, a missing language on custom, an unknown mode, or a control character: refused, and nothing changes.
    for (const bad of [{ lineMode: "custom", lineEn: "e".repeat(81), lineAr: "x" }, { lineMode: "custom", lineEn: "Hello", lineAr: "ع".repeat(81) },
      { lineMode: "custom", lineEn: "Hello", lineAr: "" }, { lineMode: "custom", lineEn: "", lineAr: "مرحبا" }, { lineMode: "loud" }, { lineMode: "custom", lineEn: "Hi\nthere", lineAr: "x" }]) {
      expect((await put(bad)).status).toBe(400);
    }
    expect((await json(await call(settings + "/settings"))).program).toMatchObject({ lineMode: "custom", lineEn: en80, lineAr: ar80 });
    // No line at all.
    expect((await put({ lineMode: "off" })).status).toBe(200);
    expect(await DB.prepare("SELECT phone_line_mode AS m FROM loyalty_programs").first("m")).toBe("off");
  });

  it("keeps a cashier-mode phone to discovery and its own cashier routes", async () => {
    const { cookie } = await lockedPhone();
    expect(await json(await call("/owner/counter", { cookie }))).toEqual({ locked: true, businessId: "loyal-business", pageId: "loyal-branch", label: "Front counter" });
    // discovery shows the locked phone its own business and page only, not the owner's other businesses or pages (job 7)
    await env.DB.batch([
      env.DB.prepare("INSERT INTO businesses (id,name,plan_tier,plan_pro,created_at,updated_at) VALUES ('other-business','Other','T3',1,'now','now')"),
      env.DB.prepare("INSERT INTO business_pages (id,business_id,title,slug,page_kind,created_at,updated_at) VALUES ('other-main','other-business','Other main','other-main','main','now','now')"),
      env.DB.prepare("INSERT INTO owner_business_grant_state (business_id,revision,updated_at) VALUES ('other-business',1,'now')"),
      env.DB.prepare("INSERT INTO owner_memberships (id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('other-owner-member','loyal-owner-id','other-business','owner',1,'now','now')"),
      env.DB.prepare("INSERT INTO owner_service_settings (business_id,enabled,grant_revision,updated_at) VALUES ('other-business',1,1,'now')"),
    ]);
    const pagesOf = (body: unknown) => (body as { businesses: Array<{ businessId: string; pages: Array<{ pageId: string }> }> }).businesses
      .flatMap((business) => business.pages.map((p) => `${business.businessId}/${p.pageId}`)).sort();
    // A cashier phone cannot sign the owner's other phones out, though that route sits outside the owner routes.
    expect((await call("/owner/sign-out-others", { method: "POST", cookie })).status).toBe(423);
    const lockedView = await call("/owner/discovery", { cookie });
    expect(lockedView.status).toBe(200);
    expect(pagesOf(await json(lockedView))).toEqual(["loyal-business/loyal-branch"]);
    const ownerView = pagesOf(await json(await call("/owner/discovery")));
    expect(ownerView).toEqual(expect.arrayContaining(["loyal-business/loyal-branch", "loyal-business/loyal-main"]));
    expect(ownerView.some((entry) => entry.startsWith("other-business/"))).toBe(true);
    expect((await call(counter + "/state", { cookie })).status).toBe(200);
    for (const path of [settings + "/settings", page + "/pager/subscriptions", page + "/order-modes", "/owner/businesses/loyal-business/plan-usage",
      "/owner/businesses/loyal-business/pages/loyal-main/counter/state"]) {
      const blocked = await call(path, { cookie });
      expect(blocked.status, path).toBe(423);
      expect(await json(blocked)).toEqual({ error: "counter_locked" });
    }
    expect((await call(settings + "/counter-phones", { body: { label: null }, cookie })).status).toBe(423);
    // Another owner signed in on this phone cannot use its lock.
    expect((await call(counter + "/state", { cookie, headers: headersFor("loyal-other") })).status).toBe(403);
    expect(await json(await call("/owner/counter", { cookie, headers: headersFor("loyal-other") }))).toEqual({ locked: true, otherAccount: true });
    // Without the cookie the same owner is a normal owner.
    expect((await call(settings + "/settings")).status).toBe(200);
    expect(await json(await call("/owner/counter"))).toEqual({ locked: false });
  });

  it("gives a waiter their own tables, and the phone they sign in on gets order alerts for those tables only", async () => {
    const { cookie } = await lockedPhone();
    const ali = (await json(await call(settings + "/cashiers", { body: { name: "Ali", role: "cashier", pin: "3333", tables: "5, 1-3" } }))).id as string;
    expect((await call(settings + "/cashiers", { body: { name: "Bad", role: "cashier", pin: "4444", tables: "three" } })).status).toBe(422);
    expect((await json(await call(settings + "/settings"))).cashiers.find((c: { id: string }) => c.id === ali)).toMatchObject({ tables: "1-3,5" });
    const device = { endpoint: "https://push.example.test/ali-phone", keys: { p256dh: "BKey_1", auth: "auth_1" } };
    expect((await call(counter + "/pager-device", { body: device, cookie })).status).toBe(401);
    expect((await call(counter + "/sign-in", { body: { cashierId: ali, pin: "3333" }, cookie })).status).toBe(200);
    expect((await json(await call(counter + "/state", { cookie }))).signedIn).toMatchObject({ name: "Ali", tables: "1-3,5" });
    expect(await json(await call(counter + "/pager-device", { body: device, cookie }))).toMatchObject({ tables: "1-3,5" });
    const row = () => DB.prepare("SELECT tables, counter_lock_id AS lockId FROM pager_push_subscriptions WHERE endpoint=?").bind(device.endpoint).first<{ tables: string | null; lockId: string | null }>();
    expect(await row()).toMatchObject({ tables: "1-3,5" });
    expect((await row())?.lockId).toBeTruthy();
    // the owner moves Ali to other tables: the phone he is signed in on follows
    expect((await call(settings + "/cashiers/" + ali, { method: "PATCH", body: { tables: "6-8" } })).status).toBe(200);
    expect(await row()).toMatchObject({ tables: "6-8" });
  });

  it("stops ringing a staff phone once it is turned off (job 7, Dec 15: a removed phone kept its order alerts)", async () => {
    const { cookie, mona } = await lockedPhone();
    expect((await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie })).status).toBe(200);
    const device = { endpoint: "https://push.example.test/front-phone", keys: { p256dh: "BKey_2", auth: "auth_2" } };
    expect((await call(counter + "/pager-device", { body: device, cookie })).status).toBe(200);
    const linked = await DB.prepare("SELECT page_id AS pageId, counter_lock_id AS lockId FROM pager_push_subscriptions WHERE endpoint=?").bind(device.endpoint).first<{ pageId: string; lockId: string }>();
    expect(linked?.lockId).toBeTruthy();
    // the owner's own phone on the same page, linked to no staff phone, keeps ringing throughout
    await DB.prepare(`INSERT INTO pager_push_subscriptions (id,page_id,endpoint,p256dh,auth,created_at,updated_at) VALUES ('owner-sub',?,'https://push.example.test/owner','BKey_3','auth_3','now','now')`).bind(linked!.pageId).run();
    // sendPager tries each phone (these test keys cannot be encrypted to, so a tried phone counts as failed, with no network)
    const credentials = { publicKey: "x", privateKey: "x", subject: "mailto:test@example.test" };
    const tried = async () => { pagerPublicKeyCacheBust(); const r = await sendPager(DB, linked!.pageId, { kind: "test" }, credentials, async () => new Response(null, { status: 201 })); return r.delivered + r.failed; };
    expect(await tried()).toBe(2);
    // a subscription left on a lock that was revoked before this fix is skipped, not rung
    await DB.prepare("UPDATE counter_locks SET revoked_at='2026-12-15T09:00:00Z' WHERE id=?").bind(linked!.lockId).run();
    expect(await tried()).toBe(1);
    await DB.prepare("UPDATE counter_locks SET revoked_at=NULL WHERE id=?").bind(linked!.lockId).run();
    // the owner turns the phone off: its subscription goes with it, the owner's own stays
    const phones = (await json(await call(settings + "/settings"))).phones as Array<{ id: string }>;
    expect((await call(settings + "/counter-phones/" + phones[0]!.id, { method: "DELETE" })).status).toBe(204);
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM pager_push_subscriptions WHERE endpoint=?").bind(device.endpoint).first("n")).toBe(0);
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM pager_push_subscriptions WHERE id='owner-sub'").first("n")).toBe(1);
    expect(await tried()).toBe(1);
  });

  it("drops the phone's order alerts when cashier mode is left with a manager PIN", async () => {
    const { cookie, omar } = await lockedPhone();
    expect((await call(counter + "/sign-in", { body: { cashierId: omar, pin: "9876" }, cookie })).status).toBe(200);
    const device = { endpoint: "https://push.example.test/leaving-phone", keys: { p256dh: "BKey_4", auth: "auth_4" } };
    expect((await call(counter + "/pager-device", { body: device, cookie })).status).toBe(200);
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM pager_push_subscriptions WHERE endpoint=?").bind(device.endpoint).first("n")).toBe(1);
    expect((await call(counter + "/unlock", { body: { cashierId: omar, pin: "9876" }, cookie })).status).toBe(200);
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM pager_push_subscriptions WHERE endpoint=?").bind(device.endpoint).first("n")).toBe(0);
  });

  it("stamps by phone with a gap between stamps, replays a double tap, and undoes only the latest stamp", async () => {
    const { cookie, mona } = await lockedPhone();
    expect(await json(await call(counter + "/lookup", { body: { phone }, cookie }))).toEqual({ error: "cashier_sign_in_required" });
    expect((await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie })).status).toBe(200);
    expect(await json(await call(counter + "/lookup", { body: { phone }, cookie }))).toEqual({ card: null, last3: "678" });
    expect((await call(counter + "/lookup", { body: { phone: "hello" }, cookie })).status).toBe(422);

    const first = await call(counter + "/stamp", { body: { phone, firstName: "Ali", idempotencyKey: "stamp-0001" }, cookie });
    expect(first.status).toBe(201);
    const stamped = await json(first);
    expect(stamped.card).toMatchObject({ last3: "678", firstName: "Ali", stamps: 1, stampsNeeded: 3, rewardsReady: 0, lastStampEventId: stamped.eventId });
    expect(stamped.card.nextStampAt).toEqual(expect.any(String));
    const again = await call(counter + "/stamp", { body: { phone: "01012345678", idempotencyKey: "stamp-0001" }, cookie });
    expect(again.status).toBe(200);
    expect((await json(again)).eventId).toBe(stamped.eventId);
    const soon = await call(counter + "/stamp", { body: { phone, idempotencyKey: "stamp-0002" }, cookie });
    expect(soon.status).toBe(409);
    expect(await json(soon)).toMatchObject({ error: "too_soon", card: { stamps: 1 } });
    const stored = await DB.prepare("SELECT phone_key, phone_last3, first_name FROM loyalty_cards").first<Record<string, string>>();
    expect(stored).toMatchObject({ phone_last3: "678", first_name: "Ali" });
    expect(stored!.phone_key).not.toContain("1012345678");

    const undone = await json(await call(counter + "/undo", { body: { phone, eventId: stamped.eventId }, cookie }));
    expect(undone.card).toMatchObject({ stamps: 0, nextStampAt: null, lastStampEventId: null });
    expect(await json(await call(counter + "/undo", { body: { phone, eventId: stamped.eventId }, cookie }))).toEqual({ error: "undo_unavailable" });

    // Undo frees the gap, so the corrected stamp goes straight in; an older stamp cannot be undone once a newer one exists.
    // A one-tap stamp from an order sends the order's first name; it only fills a card that has no name.
    const second = await json(await call(counter + "/stamp", { body: { phone, firstName: "Omar", idempotencyKey: "stamp-0003" }, cookie }));
    expect(second.card).toMatchObject({ stamps: 1, firstName: "Ali" });
    await DB.prepare("UPDATE loyalty_cards SET last_stamp_at=?").bind(old).run();
    const third = await json(await call(counter + "/stamp", { body: { phone, idempotencyKey: "stamp-0004" }, cookie }));
    expect(third.card.stamps).toBe(2);
    expect(await json(await call(counter + "/undo", { body: { phone, eventId: second.eventId }, cookie }))).toEqual({ error: "undo_unavailable" });
    // Past the undo window the latest stamp stays.
    await DB.prepare("UPDATE loyalty_events SET created_at=? WHERE id=?").bind(new Date(Date.now() - 11 * 60_000).toISOString(), third.eventId).run();
    expect(await json(await call(counter + "/undo", { body: { phone, eventId: third.eventId }, cookie }))).toEqual({ error: "undo_unavailable" });
    // A move down to tier 2 leaves the phone in cashier mode, but its card actions wait for tier 3 again.
    await DB.prepare("UPDATE businesses SET plan_tier='T2'").run();
    expect(await json(await call(counter + "/lookup", { body: { phone }, cookie }))).toEqual({ error: "feature_not_entitled", feature: "loyalty", requiredTier: 3 });
    await DB.prepare("UPDATE businesses SET plan_tier='T3'").run();
    expect((await call(counter + "/lookup", { body: { phone }, cookie })).status).toBe(200);
  });

  it("a change of the stamps needed gives no free stamps: each card moves to the new number at its next real stamp (job 7 item 12)", async () => {
    const { cookie, omar } = await lockedPhone({ stampsNeeded: 8, cooldownMinutes: 0 });
    await call(counter + "/sign-in", { body: { cashierId: omar, pin: "9876" }, cookie });
    const base = { enabled: true, rewardEn: "A free drink", rewardAr: "مشروب مجاني", cooldownMinutes: 0, cashierDailyCap: 200 };
    const put = async (stampsNeeded: number) => expect((await call(settings + "/settings", { method: "PUT", body: { ...base, stampsNeeded } })).status).toBe(200);
    const other = "+20 109 876 5432";
    const stamp = async (who: string, key: string) => (await json(await call(counter + "/stamp", { body: { phone: who, idempotencyKey: key }, cookie }))).card;
    const look = async (who: string) => (await json(await call(counter + "/lookup", { body: { phone: who }, cookie }))).card;
    for (let n = 1; n <= 8; n += 1) await stamp(phone, `round-a-${n}`);
    for (let n = 1; n <= 7; n += 1) await stamp(other, `round-b-${n}`);
    const rows = async () => (await DB.prepare("SELECT stamps,stamps_target,updated_at FROM loyalty_cards ORDER BY phone_last3").all()).results;
    const before = await rows();
    // 8 -> 6 -> 8 (the job 7 case): no card row is written and nobody gains a stamp.
    await put(6);
    expect(await rows()).toEqual(before);
    expect(await look(phone)).toMatchObject({ stamps: 8, stampsNeeded: 8, rewardsReady: 1 });
    expect(await look(other)).toMatchObject({ stamps: 7, stampsNeeded: 8, rewardsReady: 0 });
    await put(8);
    expect(await rows()).toEqual(before);
    expect(await look(phone)).toMatchObject({ stamps: 8, stampsNeeded: 8, rewardsReady: 1 });
    // Lowered to 6: 7 of 8 gets the free item with its next stamp (7 + 1 = 8: one free item and 2 toward the next).
    await put(6);
    const moved = await json(await call(counter + "/stamp", { body: { phone: other, idempotencyKey: "round-b-8" }, cookie }));
    expect(moved.card).toMatchObject({ stamps: 8, stampsNeeded: 6, rewardsReady: 1 });
    // Undoing that stamp puts the card back on 7 of 8, so an undone stamp gives no free item.
    expect((await json(await call(counter + "/undo", { body: { phone: other, eventId: moved.eventId }, cookie }))).card).toMatchObject({ stamps: 7, stampsNeeded: 8, rewardsReady: 0 });
    expect(await stamp(other, "round-b-9")).toMatchObject({ stamps: 8, stampsNeeded: 6, rewardsReady: 1 });
    // Raised to 8: the free item earned under 6 stays, and its 2 toward the next carry over at the next stamp: 8 + 2 + 1.
    await put(8);
    expect(await look(other)).toMatchObject({ stamps: 8, stampsNeeded: 6, rewardsReady: 1 });
    expect(await stamp(other, "round-b-10")).toMatchObject({ stamps: 11, stampsNeeded: 8, rewardsReady: 1 });
    // A card still on an older number spends that number for its free item.
    await put(5);
    const redeemed = await json(await call(counter + "/redeem", { body: { phone, expectedRewardsRedeemed: 0, idempotencyKey: "round-redeem-1" }, cookie }));
    expect(redeemed.card).toMatchObject({ stamps: 0, stampsNeeded: 8, rewardsReady: 0, rewardsRedeemed: 1 });
  });

  it("lets the owner set the undo window, and keeps it when an older app saves without it", async () => {
    const { cookie, mona } = await lockedPhone({ undoMinutes: 30, cooldownMinutes: 43200, cashierDailyCap: 9999 });
    expect((await json(await call(settings + "/settings"))).program).toMatchObject({ undoMinutes: 30, cooldownMinutes: 43200, cashierDailyCap: 9999 });
    await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie });
    const stamped = await json(await call(counter + "/stamp", { body: { phone, idempotencyKey: "stamp-undo-01" }, cookie }));
    // 20 minutes on: inside the owner's 30, past the old fixed 10.
    await DB.prepare("UPDATE loyalty_events SET created_at=? WHERE id=?").bind(new Date(Date.now() - 20 * 60_000).toISOString(), stamped.eventId).run();
    expect((await json(await call(counter + "/undo", { body: { phone, eventId: stamped.eventId }, cookie }))).card).toMatchObject({ stamps: 0 });
    const base = { enabled: true, stampsNeeded: 3, rewardEn: "A free drink", rewardAr: "مشروب مجاني", cooldownMinutes: 30, cashierDailyCap: 200 };
    expect((await call(settings + "/settings", { method: "PUT", body: base })).status).toBe(200);
    expect((await json(await call(settings + "/settings"))).program.undoMinutes).toBe(30);
    for (const wrong of [{ undoMinutes: 0 }, { undoMinutes: 121 }, { cooldownMinutes: 43201 }, { cashierDailyCap: 10000 }]) {
      expect((await call(settings + "/settings", { method: "PUT", body: { ...base, ...wrong } })).status).toBe(400);
    }
  });

  it("gives a free item once, even on a double tap, and keeps the name editable", async () => {
    const { cookie, omar } = await lockedPhone();
    await call(counter + "/sign-in", { body: { cashierId: omar, pin: "9876" }, cookie });
    expect(await json(await call(counter + "/redeem", { body: { phone, expectedRewardsRedeemed: 0, idempotencyKey: "redeem-0001" }, cookie })))
      .toEqual({ error: "card_not_found" });
    let card: Record<string, unknown> = {};
    for (const n of [1, 2, 3]) {
      await DB.prepare("UPDATE loyalty_cards SET last_stamp_at=?").bind(old).run();
      card = (await json(await call(counter + "/stamp", { body: { phone, idempotencyKey: `stamp-000${n}` }, cookie }))).card;
    }
    expect(card).toMatchObject({ stamps: 3, rewardsReady: 1, rewardsRedeemed: 0 });
    const tap = { phone, expectedRewardsRedeemed: 0, idempotencyKey: "redeem-0001" };
    const [one, two] = await Promise.all([call(counter + "/redeem", { body: tap, cookie }), call(counter + "/redeem", { body: { ...tap, idempotencyKey: "redeem-0002" }, cookie })]);
    const statuses = [one.status, two.status].sort();
    expect(statuses).toEqual([200, 409]);
    const after = await json(await call(counter + "/lookup", { body: { phone }, cookie }));
    expect(after.card).toMatchObject({ stamps: 0, rewardsReady: 0, rewardsRedeemed: 1 });
    expect(await json(await call(counter + "/redeem", { body: { ...tap, idempotencyKey: "redeem-0003" }, cookie }))).toMatchObject({ error: "already_redeemed" });
    expect(await json(await call(counter + "/redeem", { body: { ...tap, expectedRewardsRedeemed: 1, idempotencyKey: "redeem-0004" }, cookie }))).toMatchObject({ error: "not_enough_stamps" });

    expect(await json(await call(counter + "/name", { body: { phone, firstName: "Aly" }, cookie }))).toEqual({ firstName: "Aly" });
    expect((await json(await call(counter + "/lookup", { body: { phone }, cookie }))).card.firstName).toBe("Aly");
    expect(await json(await call(counter + "/name", { body: { phone, firstName: null }, cookie }))).toEqual({ firstName: null });
    expect(await json(await call(counter + "/name", { body: { phone: "01099999999", firstName: "X" }, cookie }))).toEqual({ error: "card_not_found" });

    const summary = await json(await call(settings + "/summary?days=7"));
    expect(summary.cards).toBe(1);
    expect(summary.days).toHaveLength(1);
    expect(summary.days[0]).toMatchObject({ stamps: 3, rewards: 1, undone: 0 });
    expect(summary.cashiers).toEqual([{ name: "Omar", stamps: 3, rewards: 1, undone: 0 }]);

    expect(await json(await call(settings + "/remove-guest", { body: { phone: "01012345678" } }))).toEqual({ removed: true });
    expect(await DB.prepare("SELECT (SELECT COUNT(*) FROM loyalty_cards) + (SELECT COUNT(*) FROM loyalty_events) AS n").first("n")).toBe(0);
    expect(await json(await call(settings + "/remove-guest", { body: { phone } }))).toEqual({ error: "card_not_found" });
  });

  it("lets an owner find a card and correct its stamps with a private audit row", async () => {
    const { cookie, mona } = await lockedPhone();
    await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie });
    for (let n = 1; n <= 7; n += 1) {
      await DB.prepare("UPDATE loyalty_cards SET last_stamp_at=?").bind(old).run();
      await call(counter + "/stamp", { body: { phone, firstName: "Ali", idempotencyKey: `fixstamp-${String(n).padStart(4, "0")}` }, cookie });
    }
    const found = await call(settings + "/guest-card", { body: { phone } });
    expect(found.status).toBe(200);
    expect(await json(found)).toMatchObject({ stamps: 7, rewardsReady: 2, stampsNeeded: 3, firstName: "Ali", last3: "678" });
    expect(await json(await call(settings + "/fix-count", { body: { phone, stamps: 5 } }))).toEqual({ before: 7, after: 5 });
    expect((await json(await call(counter + "/lookup", { body: { phone }, cookie }))).card).toMatchObject({ stamps: 5, rewardsReady: 1 });
    const audit = await DB.prepare("SELECT actor_id,metadata_json FROM audit_events WHERE operation='loyalty_stamp_count_corrected'").first<{ actor_id: string; metadata_json: string }>();
    expect(audit?.actor_id).toBe("loyal-owner-id");
    expect(JSON.parse(audit!.metadata_json)).toEqual({ phone_last3: "678", before: 7, after: 5, by: "owner" });
    expect(audit!.metadata_json).not.toContain("1012345678");
    expect((await call(settings + "/fix-count", { body: { phone, stamps: 31 } })).status).toBe(400);
    expect((await call(settings + "/guest-card", { body: { phone: "01099999999" } })).status).toBe(404);
    expect((await call(settings + "/fix-count", { headers: headersFor("stranger"), body: { phone, stamps: 4 } })).status).toBe(403);
    expect((await call("/owner/businesses/loyal-business/pages/loyal-missing/loyalty/fix-count", { body: { phone, stamps: 4 } })).status).toBe(403);
  });

  it("adds or removes only on the card the screen showed", async () => {
    const { cookie, mona } = await lockedPhone({ cooldownMinutes: 0 });
    await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie });
    await call(counter + "/stamp", { body: { phone, firstName: "Ali", idempotencyKey: "from-stamp-0001" }, cookie });
    const stale = await call(settings + "/fix-count", { body: { phone, stamps: 3, from: 0 } });
    expect(stale.status).toBe(409);
    expect(await json(stale)).toEqual({ error: "card_changed" });
    expect((await json(await call(settings + "/guest-card", { body: { phone } }))).stamps).toBe(1);
    expect(await json(await call(settings + "/fix-count", { body: { phone, stamps: 2, from: 1 } }))).toEqual({ before: 1, after: 2 });
  });

  describe("moving a card to a new number", () => {
    const newPhone = "01112223344";
    type Json = Awaited<ReturnType<typeof json>>;
    const seenOf = (card: Json) => ({ cardId: card.cardId as string, stamps: card.stamps as number, rewardsRedeemed: card.rewardsRedeemed as number,
      lastStampAt: card.lastStampAt as string | null });
    const find = async (number: string) => json(await call(settings + "/guest-card", { body: { phone: number } }));
    const move = (body: unknown, more: { cookie?: string; headers?: Record<string, string> } = {}) => call(settings + "/move-card", { body, ...more });
    async function stamped(numbers: Array<[string, number]>) {
      const { cookie, mona } = await lockedPhone({ cooldownMinutes: 0 });
      await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie });
      let n = 0;
      for (const [number, count] of numbers) {
        for (let i = 0; i < count; i += 1) {
          n += 1;
          expect((await call(counter + "/stamp", { body: { phone: number, firstName: "Ali", idempotencyKey: `move-stamp-${String(n).padStart(4, "0")}` }, cookie })).status).toBe(201);
        }
      }
      return { cookie };
    }

    it("moves the card with its history, answers a second press as done, and moves it back for Undo", async () => {
      await stamped([[phone, 2]]);
      const card = await find(phone);
      const moved = await move({ from: phone, to: newPhone, seen: seenOf(card) });
      expect(moved.status).toBe(200);
      const answer = await json(moved);
      expect(answer).toMatchObject({ done: true, merged: false, card: { cardId: card.cardId, stamps: 2, last3: "344", firstName: "Ali" } });
      expect((await call(settings + "/guest-card", { body: { phone } })).status).toBe(404);
      expect(await find(newPhone)).toMatchObject({ cardId: card.cardId, stamps: 2 });
      expect(await json(await move({ from: phone, to: newPhone, seen: seenOf(card) }))).toMatchObject({ done: true, already: true });
      const audit = await DB.prepare("SELECT actor_id,metadata_json FROM audit_events WHERE operation='loyalty_card_moved'").all<{ actor_id: string; metadata_json: string }>();
      expect(audit.results).toHaveLength(1);
      expect(audit.results[0]!.actor_id).toBe("loyal-owner-id");
      expect(JSON.parse(audit.results[0]!.metadata_json)).toEqual({ from_last3: "678", to_last3: "344", stamps: 2, merged: false });
      expect(await json(await move({ from: newPhone, to: phone, seen: seenOf(answer.card) }))).toMatchObject({ done: true, card: { last3: "678", stamps: 2 } });
    });

    it("refuses a card used since the screen showed it, the same number, and anyone but the owner", async () => {
      const { cookie } = await stamped([[phone, 1]]);
      const card = await find(phone);
      const request = { from: phone, to: newPhone, seen: seenOf(card) };
      expect((await move(request, { cookie })).status).toBe(423);
      expect((await move(request, { headers: headersFor("stranger") })).status).toBe(403);
      expect(await json(await move({ ...request, to: phone }))).toEqual({ error: "same_number" });
      expect((await move({ ...request, to: "hello" })).status).toBe(422);
      expect((await call(counter + "/stamp", { body: { phone, idempotencyKey: "move-later-0001" }, cookie })).status).toBe(201);
      const used = await move(request);
      expect(used.status).toBe(409);
      expect(await json(used)).toEqual({ error: "card_used" });
      expect((await find(phone)).stamps).toBe(2);
    });

    it("asks before adding two cards together, then keeps one with every stamp and its history", async () => {
      await stamped([[phone, 2], [newPhone, 2]]);
      const card = await find(phone);
      const request = { from: phone, to: newPhone, seen: seenOf(card) };
      const asked = await json(await move(request));
      expect(asked).toMatchObject({ done: false, total: 4, other: { stamps: 2, last3: "344" } });
      expect((await find(phone)).stamps).toBe(2);
      const into = { cardId: asked.other.cardId, stamps: asked.other.stamps, rewardsRedeemed: asked.other.rewardsRedeemed };
      expect(await json(await move({ ...request, into }))).toMatchObject({ done: true, merged: true, card: { cardId: into.cardId, stamps: 4, rewardsReady: 1 } });
      expect((await call(settings + "/guest-card", { body: { phone } })).status).toBe(404);
      expect(await DB.prepare("SELECT COUNT(*) AS n FROM loyalty_cards").first("n")).toBe(1);
      expect(await DB.prepare("SELECT COUNT(*) AS n FROM loyalty_events WHERE card_id=?").bind(into.cardId).first("n")).toBe(4);
      const again = await move({ ...request, into });
      expect(again.status).toBe(409);
      expect(await json(again)).toEqual({ error: "card_moved" });
      expect((await find(newPhone)).stamps).toBe(4);
    });
  });

  it("stops a cashier at the daily cap and refuses everything while the program is off", async () => {
    const { cookie, mona } = await lockedPhone({ cashierDailyCap: 1 });
    await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie });
    expect((await call(counter + "/stamp", { body: { phone, idempotencyKey: "stamp-0001" }, cookie })).status).toBe(201);
    expect(await json(await call(counter + "/stamp", { body: { phone: "01198765432", idempotencyKey: "stamp-0002" }, cookie }))).toEqual({ error: "cashier_daily_cap", cap: 1 });
    await call(settings + "/settings", { method: "PUT", body: { enabled: false, stampsNeeded: 3, rewardEn: "A free drink", rewardAr: "مشروب مجاني", cooldownMinutes: 30, cashierDailyCap: 1 } });
    expect(await json(await call(counter + "/lookup", { body: { phone }, cookie }))).toEqual({ error: "loyalty_off" });
  });

  it("locks a cashier after 5 wrong PINs, and leaves cashier mode only with a manager PIN", async () => {
    const { cookie, mona, omar } = await lockedPhone();
    for (let n = 0; n < 5; n += 1) expect(await json(await call(counter + "/sign-in", { body: { cashierId: mona, pin: "0000" }, cookie }))).toEqual({ error: "wrong_pin" });
    const locked = await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie });
    expect(locked.status).toBe(429);
    expect(await json(locked)).toMatchObject({ error: "pin_locked", lockedUntil: expect.any(String) });
    // The manager is not locked by the cashier's tries; a cashier's own right PIN cannot leave cashier mode.
    await DB.prepare("UPDATE counter_cashiers SET failed_attempts=0, locked_until=NULL WHERE id=?").bind(mona).run();
    expect(await json(await call(counter + "/unlock", { body: { cashierId: mona, pin: "1234" }, cookie }))).toEqual({ error: "manager_pin_required" });
    expect((await call(counter + "/unlock", { body: { cashierId: omar, pin: "1111" }, cookie })).status).toBe(403);
    const left = await call(counter + "/unlock", { body: { cashierId: omar, pin: "9876" }, cookie });
    expect(left.status).toBe(200);
    expect(left.headers.get("set-cookie")).toMatch(/nextap_counter=;/);
    expect((await call(settings + "/settings", { cookie })).status).toBe(200);
  });

  it("sends the café's time zone with the settings only while someone is locked", async () => {
    const { cookie, mona } = await lockedPhone();
    expect(await json(await call(settings + "/settings"))).not.toHaveProperty("timezone");
    for (let n = 0; n < 5; n += 1) await call(counter + "/sign-in", { body: { cashierId: mona, pin: "0000" }, cookie });
    expect(await json(await call(settings + "/settings"))).toMatchObject({ timezone: "Africa/Cairo" });
  });

  it("counts every wrong PIN sent at the same moment, so a burst never gets past the limit", async () => {
    // Security review 2026-12-13: 40 wrong PINs sent together all passed the "not locked yet" check before any was counted.
    const { cookie, mona } = await lockedPhone();
    const replies = await Promise.all(Array.from({ length: 40 }, () => call(counter + "/sign-in", { body: { cashierId: mona, pin: "0000" }, cookie })));
    const errors = await Promise.all(replies.map(async (reply) => (await json(reply)).error as string));
    expect(errors.filter((error) => error === "wrong_pin").length).toBeLessThanOrEqual(5);
    expect(errors.filter((error) => error !== "wrong_pin" && error !== "pin_locked")).toEqual([]);
    const locked = await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie });
    expect(locked.status).toBe(429);
    expect(await json(locked)).toMatchObject({ error: "pin_locked", lockedUntil: expect.any(String) });
  });

  it("lets a collaborator read the loyalty settings and stamp, but only the owner changes the program, PINs, phones and counts", async () => {
    await DB.batch([
      DB.prepare(`INSERT INTO owner_identities (id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES ('loyal-collab-id','https://owner.cloudflareaccess.com','loyal-collab','loyal-collab@example.test','loyal-collab@example.test','now','now')`),
      DB.prepare("INSERT INTO owner_memberships (id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('loyal-collab-member','loyal-collab-id','loyal-business','staff',1,'now','now')"),
      DB.prepare("INSERT INTO owner_page_grants (membership_id,business_id,page_id,capability,active,revision,updated_at) VALUES ('loyal-collab-member','loyal-business','loyal-branch','page:read',1,1,'now')"),
      DB.prepare("INSERT INTO owner_page_grants (membership_id,business_id,page_id,capability,active,revision,updated_at) VALUES ('loyal-collab-member','loyal-business','loyal-branch','page:edit',1,1,'now')"),
    ]);
    const { mona } = await lockedPhone();
    const collaborator = { ...headersFor("loyal-collab"), "x-owner-page-grant-revision": "1" };
    expect((await call(settings + "/settings", { headers: collaborator })).status).toBe(200);
    const program = { enabled: true, stampsNeeded: 3, rewardEn: "A free drink", rewardAr: "مشروب مجاني", cooldownMinutes: 30, cashierDailyCap: 200 };
    const phones = (await json(await call(settings + "/settings"))).phones as Array<{ id: string }>;
    for (const [method, path, body] of [["PUT", "/settings", program], ["POST", "/cashiers", { name: "Sara", role: "manager", pin: "2468" }],
      ["PATCH", "/cashiers/" + mona, { pin: "4321" }], ["DELETE", "/counter-phones/" + phones[0]!.id, undefined],
      ["POST", "/remove-guest", { phone }], ["POST", "/fix-count", { phone, stamps: 50 }],
      ["POST", "/move-card", { from: phone, to: "01112223344", seen: { cardId: "x", stamps: 0, rewardsRedeemed: 0, lastStampAt: null } }]] as const) {
      const refused = await call(settings + path, { method, body, headers: collaborator });
      expect(refused.status, path).toBe(403);
      expect(await json(refused)).toEqual({ error: "owner_only" });
    }
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM counter_cashiers").first("n")).toBe(2);
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM counter_locks WHERE revoked_at IS NULL").first("n")).toBe(1);
  });

  it("lets a collaborator the owner gave loyalty stamps change the program and fix a count, with who did it audited", async () => {
    const grant = (page: string, capability: string, active = 1) => DB.prepare(`INSERT INTO owner_page_grants (membership_id,business_id,page_id,capability,active,revision,updated_at)
      VALUES ('loyal-collab-member','loyal-business',?,?,?,1,'now')`).bind(page, capability, active);
    await DB.batch([
      DB.prepare(`INSERT INTO owner_identities (id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES ('loyal-collab-id','https://owner.cloudflareaccess.com','loyal-collab','loyal-collab@example.test','loyal-collab@example.test','now','now')`),
      DB.prepare("INSERT INTO owner_memberships (id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('loyal-collab-member','loyal-collab-id','loyal-business','staff',1,'now','now')"),
      grant("loyal-branch", "page:read"), grant("loyal-branch", "page:edit"),
      // loyalty given on the other page only: it does not count here
      grant("loyal-main", "loyalty:manage"),
    ]);
    const { cookie, mona } = await lockedPhone();
    const collaborator = { ...headersFor("loyal-collab"), "x-owner-page-grant-revision": "1" };
    const program = { enabled: true, stampsNeeded: 5, rewardEn: "A free cake", rewardAr: "كيكة مجانية", cooldownMinutes: 30, cashierDailyCap: 200 };
    expect(await json(await call(settings + "/settings", { method: "PUT", body: program, headers: collaborator }))).toEqual({ error: "owner_only" });

    await DB.batch([grant("loyal-branch", "loyalty:manage", 0)]);
    expect((await call(settings + "/settings", { method: "PUT", body: program, headers: collaborator })).status, "a turned-off grant").toBe(403);

    await DB.prepare("UPDATE owner_page_grants SET active=1 WHERE capability='loyalty:manage' AND page_id='loyal-branch'").run();
    const saved = await call(settings + "/settings", { method: "PUT", body: program, headers: collaborator });
    expect(saved.status).toBe(200);
    expect((await json(saved)).program).toMatchObject({ stampsNeeded: 5, rewardEn: "A free cake" });
    const audit = await DB.prepare("SELECT actor_id AS actor, metadata_json AS meta FROM audit_events WHERE operation='loyalty_program_changed' ORDER BY rowid").all<{ actor: string; meta: string }>();
    expect(audit.results).toHaveLength(2);
    expect(JSON.parse(audit.results[0]!.meta)).toMatchObject({ by: "owner" });
    expect(audit.results[1]!.actor).toBe("loyal-collab-id");
    expect(JSON.parse(audit.results[1]!.meta)).toEqual({ by: "collaborator", before: { stampsNeeded: 3, rewardEn: "A free drink", rewardAr: "مشروب مجاني" },
      after: { stampsNeeded: 5, rewardEn: "A free cake", rewardAr: "كيكة مجانية" } });
    // saving the same program again writes no second audit row
    expect((await call(settings + "/settings", { method: "PUT", body: program, headers: collaborator })).status).toBe(200);
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE operation='loyalty_program_changed'").first("n")).toBe(2);

    // a guest's card with one stamp, from the cashier phone; the collaborator corrects it to 3
    await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie });
    expect((await call(counter + "/stamp", { body: { phone, firstName: "Ali", idempotencyKey: "collab-fix-0001" }, cookie })).status).toBe(201);
    expect(await json(await call(settings + "/fix-count", { body: { phone, stamps: 3 }, headers: collaborator }))).toEqual({ before: 1, after: 3 });
    const fix = await DB.prepare("SELECT actor_id,metadata_json FROM audit_events WHERE operation='loyalty_stamp_count_corrected'").first<{ actor_id: string; metadata_json: string }>();
    expect(fix?.actor_id).toBe("loyal-collab-id");
    expect(JSON.parse(fix!.metadata_json)).toEqual({ phone_last3: "678", before: 1, after: 3, by: "collaborator" });

    // the rest stays the owner's
    for (const [method, path, body] of [["POST", "/cashiers", { name: "Sara", role: "manager", pin: "2468" }], ["PATCH", "/cashiers/" + mona, { pin: "4321" }],
      ["POST", "/remove-guest", { phone }]] as const) {
      const refused = await call(settings + path, { method, body, headers: collaborator });
      expect(refused.status, path).toBe(403);
      expect(await json(refused)).toEqual({ error: "owner_only" });
    }
  });

  it("locks the phone after 10 wrong PINs across cashiers, and the owner can end cashier mode from another phone", async () => {
    const { cookie, mona, omar } = await lockedPhone();
    for (let n = 0; n < 4; n += 1) await call(counter + "/sign-in", { body: { cashierId: mona, pin: "0000" }, cookie });
    for (let n = 0; n < 4; n += 1) await call(counter + "/sign-in", { body: { cashierId: omar, pin: "0000" }, cookie });
    const sara = (await json(await call(settings + "/cashiers", { body: { name: "Sara", role: "cashier", pin: "2468" } }))).id as string;
    for (let n = 0; n < 2; n += 1) await call(counter + "/sign-in", { body: { cashierId: sara, pin: "0000" }, cookie });
    expect(await json(await call(counter + "/sign-in", { body: { cashierId: sara, pin: "2468" }, cookie }))).toMatchObject({ error: "pin_locked" });

    const phones = (await json(await call(settings + "/settings"))).phones as Array<{ id: string }>;
    expect(phones).toHaveLength(1);
    expect((await call(settings + "/counter-phones/" + phones[0]!.id, { method: "DELETE" })).status).toBe(204);
    const freed = await call(settings + "/settings", { cookie });
    expect(freed.status).toBe(200);
    expect(freed.headers.get("set-cookie")).toMatch(/nextap_counter=;/);
  });

  it("signs a cashier out of the phone when the owner turns the cashier off", async () => {
    const { cookie, mona } = await lockedPhone();
    await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie });
    expect((await json(await call(counter + "/state", { cookie }))).signedIn).toEqual({ id: mona, name: "Mona", tables: null });
    expect((await call(settings + "/cashiers/" + mona, { method: "PATCH", body: { active: false } })).status).toBe(200);
    const state = await json(await call(counter + "/state", { cookie }));
    expect(state.signedIn).toBeNull();
    expect(state.cashiers.map((cashier: { name: string }) => cashier.name)).toEqual(["Omar"]);
  });

  it("keeps daily totals, the card's round dates and free-item claims, and they outlast the 14-day log", async () => {
    const { cookie, omar } = await lockedPhone();
    await call(counter + "/sign-in", { body: { cashierId: omar, pin: "9876" }, cookie });
    const stamp = async (key: string) => {
      await DB.prepare("UPDATE loyalty_cards SET last_stamp_at=?").bind(old).run();
      const answer = await call(counter + "/stamp", { body: { phone, idempotencyKey: key }, cookie });
      expect(answer.status).toBe(201);
      return json(answer);
    };
    const cardRow = () => DB.prepare("SELECT stamps, round_marks, last_stamp_by FROM loyalty_cards").first<{ stamps: number; round_marks: string | null; last_stamp_by: string | null }>();
    const totals = () => DB.prepare("SELECT cashier_name, stamps, rewards, undone FROM loyalty_daily").all();
    await stamp("stamp-0001"); await stamp("stamp-0002");
    const third = await stamp("stamp-0003");
    expect(await cardRow()).toMatchObject({ stamps: 3, last_stamp_by: "Omar" });
    expect((await cardRow())!.round_marks).toHaveLength(15);
    expect((await totals()).results).toEqual([{ cashier_name: "Omar", stamps: 3, rewards: 0, undone: 0 }]);
    // A repeated key adds nothing to the totals.
    await DB.prepare("UPDATE loyalty_cards SET last_stamp_at=?").bind(old).run();
    expect((await call(counter + "/stamp", { body: { phone, idempotencyKey: "stamp-0003" }, cookie })).status).toBe(200);
    expect((await totals()).results).toEqual([{ cashier_name: "Omar", stamps: 3, rewards: 0, undone: 0 }]);
    // Undo comes off the stamp's day and drops its date.
    expect((await call(counter + "/undo", { body: { phone, eventId: third.card.lastStampEventId }, cookie })).status).toBe(200);
    expect((await totals()).results).toEqual([{ cashier_name: "Omar", stamps: 2, rewards: 0, undone: 1 }]);
    expect((await cardRow())!.round_marks).toHaveLength(10);
    await stamp("stamp-0004"); await stamp("stamp-0005");
    // Four stamps, three needed: the free item uses the oldest three, so only the newest date stays.
    expect((await call(counter + "/redeem", { body: { phone, expectedRewardsRedeemed: 0, idempotencyKey: "redeem-0001" }, cookie })).status).toBe(200);
    expect((await cardRow())).toMatchObject({ stamps: 1 });
    expect((await cardRow())!.round_marks).toHaveLength(5);
    expect((await totals()).results).toEqual([{ cashier_name: "Omar", stamps: 4, rewards: 1, undone: 1 }]);
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM loyalty_reward_claims").first("n")).toBe(1);
    // The log goes after 14 days; the owner's view and the guest lookup still have the history.
    await DB.prepare("UPDATE loyalty_events SET created_at=?").bind(new Date(Date.now() - 15 * 86_400_000).toISOString()).run();
    expect(await pruneLoyaltyEvents(DB, new Date())).toBe(6);
    const summary = await json(await call(settings + "/summary?days=14"));
    expect(summary.days).toEqual([expect.objectContaining({ stamps: 4, rewards: 1, undone: 1 })]);
    expect(summary.cashiers).toEqual([{ name: "Omar", stamps: 4, rewards: 1, undone: 1 }]);
    expect(summary.flags).toEqual([]);
    const lookup = await json(await call(settings + "/guest-card", { body: { phone } }));
    expect(lookup).toMatchObject({ stamps: 1, lastStampBy: "Omar" });
    expect(lookup.stampDates).toHaveLength(1);
    expect(lookup.rewardDates).toHaveLength(1);
    // The owner lowering the count keeps the newest dates only.
    expect((await call(settings + "/fix-count", { body: { phone, stamps: 0 } })).status).toBe(200);
    expect((await cardRow())!.round_marks).toBeNull();
  });

  it("flags a cashier giving one card more than 5 stamps in a week, and removing the guest removes the flag and claims", async () => {
    const { cookie, mona, omar } = await lockedPhone({ cooldownMinutes: 0 });
    await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie });
    for (let index = 1; index <= 6; index += 1) expect((await call(counter + "/stamp", { body: { phone, idempotencyKey: `flag-000${index}` }, cookie })).status).toBe(201);
    const flags = (await json(await call(settings + "/summary?days=14"))).flags;
    expect(flags).toEqual([expect.objectContaining({ name: "Mona", stamps: 6, last3: "678" })]);
    // only a manager gives a free item by the number alone
    await call(counter + "/sign-in", { body: { cashierId: omar, pin: "9876" }, cookie });
    await call(counter + "/redeem", { body: { phone, expectedRewardsRedeemed: 0, idempotencyKey: "redeem-0001" }, cookie });
    expect((await call(settings + "/remove-guest", { body: { phone } })).status).toBe(200);
    for (const table of ["loyalty_flags", "loyalty_reward_claims", "loyalty_events", "loyalty_cards"]) {
      expect(await DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first("n")).toBe(0);
    }
    // The totals hold no card and stay.
    expect(await DB.prepare("SELECT SUM(stamps) AS n FROM loyalty_daily").first("n")).toBe(6);
  });

  it("refuses a stamp whose counter key is more than a day old", async () => {
    const { cookie, mona } = await lockedPhone();
    await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie });
    const keyAt = (ms: number) => `t${Math.floor(ms / 1000).toString(36)}_abcdef12`;
    const stale = await call(counter + "/stamp", { body: { phone, idempotencyKey: keyAt(Date.now() - 2 * 86_400_000) }, cookie });
    expect(stale.status).toBe(409);
    expect((await json(stale)).error).toBe("stamp_too_old");
    expect((await call(counter + "/stamp", { body: { phone, idempotencyKey: keyAt(Date.now()) }, cookie })).status).toBe(201);
  });

  it("deletes stamp history older than 14 days and keeps the card's counts", async () => {
    const { cookie, mona } = await lockedPhone();
    await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie });
    await call(counter + "/stamp", { body: { phone, idempotencyKey: "stamp-0001" }, cookie });
    await DB.prepare("UPDATE loyalty_events SET created_at=?").bind(old).run();
    expect(await pruneLoyaltyEvents(DB, new Date())).toBe(1);
    expect(await DB.prepare("SELECT stamps FROM loyalty_cards").first("stamps")).toBe(1);
  });

  it("lets a cashier phone mark its own page's guest orders Done or Ignore, and nothing else", async () => {
    const { cookie } = await lockedPhone();
    // Guest order rows as the page's order book holds them (domain/order-book.ts, here on D1): one on this phone's branch, one on the main page.
    await migrateOrderBook(d1OrderSql(DB));
    const own = "11111111-1111-4111-8111-111111111111", other = "22222222-2222-4222-8222-222222222222";
    await DB.batch([own, other].map((id, i) => DB.prepare("INSERT INTO order_book (id,page_id,table_key,device_key,state,created_at) VALUES (?,?,'4',?,'waiting',?)")
      .bind(id, i === 0 ? "loyal-branch" : "loyal-main", "a".repeat(32), Date.now())));
    const state = (id: string) => DB.prepare("SELECT state FROM order_book WHERE id=?").bind(id).first("state");
    const mark = (id: string, action: unknown, init: { cookie?: string; headers?: Record<string, string> } = { cookie }) =>
      call(`${counter}/orders/${id}`, { body: { action }, ...init });

    // No cashier PIN is needed: any staff on the counter phone can clear an order.
    expect((await mark(own, "ignore")).status).toBe(204);
    expect(await state(own)).toBe("ignored");
    expect((await mark(own, "done")).status).toBe(204);
    expect(await state(own)).toBe("done");
    // Another page's order, an unknown order, a bad id and a bad action change nothing.
    expect((await mark(other, "done")).status).toBe(404);
    expect(await state(other)).toBe("waiting");
    expect((await mark("33333333-3333-4333-8333-333333333333", "done")).status).toBe(404);
    expect((await mark("not-an-order", "done")).status).toBe(404);
    expect((await mark(own, "delete")).status).toBe(400);
    // Without the cashier-mode cookie, or with another account on the phone, the route refuses.
    expect((await mark(own, "ignore", {})).status).toBe(403);
    expect((await mark(own, "ignore", { cookie, headers: headersFor("loyal-other") })).status).toBe(403);
    expect(await state(own)).toBe("done");
  });

  it("lets a cashier phone read the owner's late-order minutes (5 until saved), and nobody else without the lock", async () => {
    const { cookie } = await lockedPhone();
    expect(await json(await call(counter + "/late-orders", { cookie }))).toEqual({ minutes: 5 });
    expect((await call(page + "/late-orders", { method: "PUT", body: { minutes: 12 } })).status).toBe(200);
    expect(await json(await call(counter + "/late-orders", { cookie }))).toEqual({ minutes: 12 });
    // A cashier phone cannot use the owner's routes for it; without the lock, or as another account, the cashier route refuses.
    expect((await call(page + "/late-orders", { cookie })).status).toBe(423);
    expect((await call(page + "/late-orders", { method: "PUT", body: { minutes: 1 }, cookie })).status).toBe(423);
    expect((await call(counter + "/late-orders")).status).toBe(403);
    expect((await call(counter + "/late-orders", { cookie, headers: headersFor("loyal-other") })).status).toBe(403);
  });
});
