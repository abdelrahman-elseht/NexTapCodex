// How many D1 calls a cashier's taps and staff connection cost (one db.batch is one call), counted in the real Workers runtime,
// and that a phone in cashier mode, whose lock and session are read in one call, is answered as when they were read apart.
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { localOwnerDemo } from "../../workers/phase1-foundation/src/security/identity";
import { asCashier, asOwner, BUSINESS, HOST, PAGE, PAGES, SESSION_DIGEST, SLUG, startCafe, type Cafe } from "../fixtures/cafe-worker";

/** The Worker and its order book with every D1 call noted: the statements of one call together, as their SQL. */
const metered = (src: string) => `
import app from "${src}/index.ts";
import { OrderBookObject as Book } from "${src}/order-book-object.ts";
const calls = [], real = new WeakMap();
function statement(inner, sql) {
  const proxy = new Proxy(inner, { get(target, key) {
    if (key === "bind") return (...args) => statement(target.bind(...args), sql);
    if (["first", "all", "run", "raw"].includes(key)) return (...args) => { calls.push([sql]); return target[key](...args); };
    return target[key];
  } });
  real.set(proxy, [inner, sql]);
  return proxy;
}
const meter = (db) => ({ prepare: (sql) => statement(db.prepare(sql), sql.replace(/\\s+/g, " ").trim()),
  batch: (list) => { const known = list.map((one) => real.get(one)); calls.push(known.map((one) => one[1])); return db.batch(known.map((one) => one[0])); } });
export class OrderBookObject extends Book { constructor(state, env) { super(state, { ...env, DB: meter(env.DB) }); } }
export default { fetch(request, env, context) {
  if (new URL(request.url).pathname === "/__calls") return Response.json(calls.splice(0));
  return app.fetch(request, { ...env, DB: meter(env.DB) }, context);
} };`;

let cafe: Cafe;
beforeAll(async () => { cafe = await startCafe({ entry: metered(join(resolve("."), "workers/phase1-foundation/src").replaceAll("\\", "/")) }); }, 60_000);
afterAll(async () => { await cafe?.miniflare.dispose(); });

/** The D1 calls since the last look, after what an answer leaves running has ended. */
async function calls(): Promise<string[][]> {
  await new Promise((done) => setTimeout(done, 250));
  return (await cafe.miniflare.dispatchFetch(`${HOST}/__calls`)).json() as Promise<string[][]>;
}
const tap = { ...asCashier, "x-nextap-cashier": "1" };
const orders = `${PAGES}/counter/orders`;
/** Each call by the tables its statements name first. */
const tables = (list: string[][]) => list.map((call) => call.map((sql) => /(?:FROM|INTO|UPDATE) (\w+)/.exec(sql)?.[1]).join(" "));
const SIGN_IN = "counter_locks owner_sessions";

describe("D1 calls of a cashier phone", () => {
  /** One request and the D1 calls it took. */
  async function counted(path: string, body: unknown) {
    await calls();
    const answer = await cafe.post(path, body, tap), text = await answer.text();
    return { status: answer.status, body: text ? JSON.parse(text) as Record<string, unknown> : null, calls: tables(await calls()) };
  }

  it("signs in with one call, and confirms with a stamp in three: sign-in, what the rules need, the stamp", async () => {
    const { id } = await cafe.order("1", { phone: "01012345678" });
    expect((await counted(`${orders}/${id}`, { action: "check" })).calls).toEqual([SIGN_IN]);
    const stamped = await counted(`${orders}/${id}`, { action: "done", stamp: {} });
    expect(stamped.body).toMatchObject({ stamp: { ok: true, link: { url: `/local/live/b/${SLUG}` } } });
    expect(stamped.calls).toHaveLength(3);
    expect(stamped.calls.slice(0, 2)).toEqual([SIGN_IN, "loyalty_programs business_pages loyalty_cards"]);
    expect(stamped.calls[2]!.startsWith("loyalty_cards loyalty_cards loyalty_events")).toBe(true);
    expect(await counted(`${orders}/${id}`, { action: "ready" })).toMatchObject({ body: { ready: true }, calls: [SIGN_IN] });
  });

  it("confirms without a stamp, and readies, with the sign-in alone", async () => {
    const { id } = await cafe.order("2");
    expect(await counted(`${orders}/${id}`, { action: "done" })).toMatchObject({ status: 204, calls: [SIGN_IN] });
    expect(await counted(`${orders}/${id}`, { action: "ready" })).toMatchObject({ status: 200, calls: [SIGN_IN] });
  });

  it("stamps by the Stamp button in three calls too", async () => {
    const { id } = await cafe.order("3", { phone: "01112345678" });
    const stamped = await counted(`${orders}/${id}/stamp`, { idempotencyKey: "button-0001" });
    expect(stamped).toMatchObject({ status: 201, body: { link: { url: `/local/live/b/${SLUG}` } } });
    expect(stamped.calls).toHaveLength(3);
  });

  it("opens the live connection with one sign-in call, and a tap over it costs what its request does", async () => {
    const { id } = await cafe.order("4", { phone: "01212345678" });
    await calls();
    const line = await cafe.connect(`${PAGES}/counter/live`, asCashier);
    await line.find((one) => one.type === "hello");
    const opened = tables(await calls());
    expect(opened[0]).toBe(SIGN_IN);
    expect(opened.filter((call) => /counter_locks|owner_sessions/.test(call))).toEqual([SIGN_IN]);
    const cashier = { "x-nextap-cashier": "1" };
    expect((await line.call(`${orders}/${id}`, { action: "done", stamp: {} }, cashier))?.body).toMatchObject({ stamp: { ok: true } });
    const confirmed = tables(await calls());
    expect(confirmed).toHaveLength(3);
    expect(confirmed[0]).toBe(SIGN_IN);
    await line.call(`${orders}/${id}`, { action: "ready" }, cashier);
    expect(tables(await calls())).toEqual([SIGN_IN]);
    line.socket.close();
  });
});

describe("sign-in of a phone in cashier mode, its lock and session read together", () => {
  const STATE = `${PAGES}/counter/state`, later = "2099-01-01T00:00:00.000Z";
  let reads: number;
  /** The café's database, counting the calls; `broken` fails every batch, as an overloaded D1 does. */
  const env = (extra: Partial<Env> = {}, broken = false): Env => ({ APP_ENV: "local", LOCAL_TEST_AUTH: "false", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false",
    DB: new Proxy(cafe.db as unknown as Env["DB"], { get(target, property) {
      if (property === "batch") return (statements: never[]) => { reads += 1; return broken ? Promise.reject(new Error("D1 DB is overloaded")) : target.batch(statements); };
      const value = (target as unknown as Record<string | symbol, unknown>)[property];
      return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
    } }), ...extra } as Env);
  const ask = async (path: string, headers: Record<string, string>, use = env()) => {
    const answer = await app.request(path, { headers }, use), text = await answer.text();
    return { status: answer.status, body: text.startsWith("{") ? JSON.parse(text) as Record<string, unknown> : text, cookie: answer.headers.get("set-cookie") };
  };
  const dropped = expect.stringMatching(/^nextap_counter=;.*Max-Age=0/);
  const sql = (statement: string, ...values: unknown[]) => cafe.db.prepare(statement).bind(...values).run();
  const session = async () => (await cafe.db.prepare("SELECT expires_at AS at FROM owner_sessions WHERE token_digest=?").bind(SESSION_DIGEST).first<{ at: string }>())!.at;
  const [sessionCookie, counterCookie] = asCashier.cookie.split("; ") as [string, string];

  beforeEach(() => { reads = 0; });
  afterEach(async () => {
    await cafe.db.batch([cafe.db.prepare("UPDATE owner_sessions SET revoked_at=NULL,expires_at=?").bind(later), cafe.db.prepare("UPDATE owner_identities SET active=1"),
      cafe.db.prepare("UPDATE counter_locks SET revoked_at=NULL")]);
  });

  it("answers a live session in one call, and says a signed-out one apart from an expired one", async () => {
    expect(await ask(STATE, asCashier)).toMatchObject({ status: 200, body: { signedIn: { id: "mona" } }, cookie: null });
    expect(reads).toBe(1);
    await sql("UPDATE owner_sessions SET revoked_at='now'");
    expect(await ask(STATE, asCashier)).toMatchObject({ status: 401, body: { error: "unauthorized", signedOut: true }, cookie: null });
    await sql("UPDATE owner_sessions SET revoked_at=NULL,expires_at='2000-01-01T00:00:00.000Z'");
    expect(await ask(STATE, asCashier)).toMatchObject({ status: 401, body: { error: "unauthorized" }, cookie: null });
    expect((await ask(STATE, asCashier)).body).not.toHaveProperty("signedOut");
  });

  it("renews a session that is due", async () => {
    const soon = new Date(Date.now() + 5 * 86_400_000).toISOString();
    await sql("UPDATE owner_sessions SET expires_at=?", soon);
    expect((await ask(STATE, asCashier)).status).toBe(200);
    expect(Date.parse(await session())).toBeGreaterThan(Date.now() + 29 * 86_400_000);
  });

  it("refuses an inactive identity, and a phone with no session or a malformed one", async () => {
    await sql("UPDATE owner_identities SET active=0");
    expect(await ask(STATE, asCashier)).toMatchObject({ status: 403, body: { error: "forbidden" } });
    for (const cookie of [counterCookie, `__Host-nextap_owner_session=nonsense; ${counterCookie}`]) {
      reads = 0;
      expect(await ask(STATE, { cookie })).toMatchObject({ status: 401, body: { error: "unauthorized" }, cookie: null });
      expect(reads).toBe(1);
    }
  });

  it("drops a cookie that is malformed or matches no lock: the phone is a normal owner phone again", async () => {
    for (const cookie of ["nextap_counter=bad!", `nextap_counter=${"z".repeat(43)}`]) {
      expect(await ask("/owner/counter", { cookie: `${sessionCookie}; ${cookie}` })).toMatchObject({ status: 200, body: { locked: false }, cookie: dropped });
      expect(await ask("/owner/counter", { cookie })).toMatchObject({ status: 401, cookie: dropped });
    }
    await sql("UPDATE counter_locks SET revoked_at='now'");
    expect(await ask("/owner/counter", asCashier)).toMatchObject({ status: 200, body: { locked: false }, cookie: dropped });
  });

  it("keeps a locked phone from other routes", async () => {
    expect(await ask(`${PAGES}/pager/devices`, asCashier)).toMatchObject({ status: 423, body: { error: "counter_locked" }, cookie: null });
    expect(await ask("/owner/counter", asCashier)).toMatchObject({ status: 200, body: { locked: true, pageId: PAGE, businessId: BUSINESS } });
  });

  it("answers a server error when the one call fails: never a sign-out, never a dropped cookie", async () => {
    await sql("UPDATE owner_sessions SET revoked_at='now'");
    for (const headers of [asCashier, { cookie: `${sessionCookie}; nextap_counter=${"z".repeat(43)}` }, { cookie: counterCookie }]) {
      const answer = await ask(STATE, headers, env({}, true));
      expect(answer.status).toBe(500);
      expect(answer.cookie).toBeNull();
      expect(JSON.stringify(answer.body)).not.toMatch(/signedOut|unauthorized/);
    }
  });

  it("leaves a request with no counter cookie as it was", async () => {
    expect(await ask("/owner/counter", asOwner)).toMatchObject({ status: 200, body: { locked: false }, cookie: null });
    expect(reads).toBe(0);
  });

  it("signs in by an Access assertion where there is no session", async () => {
    const issuer = "https://owner.cloudflareaccess.com", { publicKey, privateKey } = await generateKeyPair("RS256");
    const keys = { keys: [{ ...await exportJWK(publicKey), kid: "one", alg: "RS256" }] }, real = globalThis.fetch;
    const assertion = await new SignJWT({ email: "line@example.test" }).setProtectedHeader({ alg: "RS256", kid: "one" }).setIssuer(issuer)
      .setAudience("owner-audience").setSubject("line-owner").setIssuedAt().setExpirationTime("5m").sign(privateKey);
    globalThis.fetch = (async () => Response.json(keys)) as typeof fetch;
    try {
      const answer = await ask(STATE, { cookie: counterCookie, "Cf-Access-Jwt-Assertion": assertion }, env({ OWNER_ACCESS_ISSUER: issuer, OWNER_ACCESS_AUD: "owner-audience" }));
      expect(answer).toMatchObject({ status: 200, body: { signedIn: { id: "mona" } } });
    } finally { globalThis.fetch = real; }
  });

  it("signs in by the local test headers without reading a session", async () => {
    await sql("UPDATE owner_sessions SET revoked_at='now'");
    const headers = { cookie: asCashier.cookie, "x-local-test-owner": "line-owner", "x-local-test-owner-email": "line@example.test" };
    const answer = await ask(STATE, headers, env({ LOCAL_TEST_AUTH: "true", OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com" }));
    expect(answer.status).toBe(200);
    expect(reads).toBe(1);
  });

  it("signs in the local demo owner on its own cashier phone", async () => {
    const demo = localOwnerDemo, token = "d".repeat(43);
    await cafe.db.batch([
      `INSERT INTO businesses (id,name,plan_tier,created_at,updated_at) VALUES ('${demo.businessId}','Demo','T3','now','now')`,
      `INSERT INTO business_pages (id,business_id,title,slug,page_kind,created_at,updated_at) VALUES ('${demo.pageId}','${demo.businessId}','Demo','demo','main','now','now')`,
      `INSERT INTO owner_identities (id,issuer,subject,verified_email,email_key,created_at,updated_at) VALUES ('${demo.identityId}','${demo.issuer}','${demo.subject}','${demo.email}','${demo.email}','now','now')`,
      `INSERT INTO owner_business_grant_state (business_id,revision,updated_at) VALUES ('${demo.businessId}',1,'now')`,
      `INSERT INTO owner_memberships (id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('owner-demo-fixed-membership','${demo.identityId}','${demo.businessId}','owner',1,'now','now')`,
      `INSERT INTO owner_service_settings (business_id,enabled,grant_revision,updated_at) VALUES ('${demo.businessId}',1,1,'now')`,
      `INSERT INTO counter_locks (token_hash,id,business_id,page_id,identity_id,created_at) VALUES ('${createHash("sha256").update(token).digest("hex")}','demo-lock','${demo.businessId}','${demo.pageId}','${demo.identityId}','now')`,
    ].map((statement) => cafe.db.prepare(statement)));
    const use = env({ LOCAL_OWNER_DEMO: "1", LOCAL_OWNER_DEMO_DATABASE_NAME: demo.databaseName, LOCAL_OWNER_DEMO_PERSIST_DIRECTORY: demo.persistDirectory });
    expect(await ask("/owner/counter", { cookie: `nextap_counter=${token}` }, use)).toMatchObject({ status: 200, body: { locked: true, pageId: demo.pageId }, cookie: null });
  });
});
