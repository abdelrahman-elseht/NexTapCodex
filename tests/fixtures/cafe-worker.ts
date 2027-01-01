// The whole Worker in the real Workers runtime (workerd, with its Durable Object and D1) over one small café on tier 3 with Pro, with
// staff signed in by session cookie as in production (LOCAL_TEST_AUTH off): one owner phone and one cashier phone. Used by
// phase1-staff-line-runtime.test.ts, phase1-staff-sign-in-calls.test.ts and by hand-run cost checks.
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { build } from "esbuild";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";

export const BUSINESS = "line-business", PAGE = "line-page", SLUG = "line";
export const PAGES = `/owner/businesses/${BUSINESS}/pages/${PAGE}`;
export const FENCES = { "x-owner-grant-revision": "1", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1", "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" };
export const HOST = "http://cafe.test";
const SESSION = "s".repeat(43), COUNTER = "c".repeat(43);
const hex = (value: string) => createHash("sha256").update(value).digest("hex");
const cookies = (...pairs: string[]) => ({ cookie: pairs.join("; "), origin: HOST, "content-type": "application/json" });
export const asOwner = cookies(`__Host-nextap_owner_session=${SESSION}`);
export const asCashier = cookies(`__Host-nextap_owner_session=${SESSION}`, `nextap_counter=${COUNTER}`);
export const SESSION_DIGEST = hex(SESSION);

export type Heard = Record<string, unknown>;
export type PushRequest = { url: string; headers: { get(name: string): string | null }; arrayBuffer(): Promise<ArrayBuffer> };
type Socket = { accept(): void; send(text: string): void; close(): void; addEventListener(type: string, handler: (event: { data: string; code: number }) => void): void };

export async function startCafe({ root = resolve("."), entry, vars = {}, outbound }: { root?: string; /** Another Worker entry (a meter around the app). */ entry?: string; vars?: Record<string, string>;
  /** Answers the push service's requests in place of `state.pushStatus`. */ outbound?: (request: PushRequest) => Promise<Response> } = {}) {
  const src = join(root, "workers/phase1-foundation/src"), migrations = join(root, "infra/cloudflare/d1/migrations");
  const bundle = await build({ stdin: { contents: entry ?? `import app from "${src}/index.ts";\nexport { OrderBookObject } from "${src}/order-book-object.ts";\nexport default app;`, resolveDir: root, loader: "ts" },
    bundle: true, write: false, format: "esm", platform: "neutral", mainFields: ["module", "main"], conditions: ["workerd", "worker", "browser"], external: ["cloudflare:*", "node:*"], target: "es2022", logLevel: "error" });
  const pushes: string[] = [];
  const state = { pushStatus: 201 };
  const miniflare = new Miniflare(convertV4MiniflareOptions({ script: bundle.outputFiles[0]!.text, modules: true, compatibilityDate: "2026-11-27", compatibilityFlags: ["nodejs_compat"],
    d1Databases: { DB: "cafe" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false,
    durableObjects: { ORDER_BOOK: { className: "OrderBookObject", useSQLite: true } },
    ratelimits: Object.fromEntries(["PAGER_IP_LIMITER", "PAGER_PAGE_LIMITER", "PAGER_DEDUPE_LIMITER", "PAGER_PHONE_LIMITER", "PAGER_ORDER_IP_LIMITER", "PAGER_ORDER_PAGE_LIMITER"]
      .map((name, index) => [name, { namespace_id: String(index + 1), simple: { limit: 1000, period: 60 } }])),
    bindings: { APP_ENV: "local", LOCAL_TEST_AUTH: "false", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false",
      VAPID_PUBLIC_KEY: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8", VAPID_PRIVATE_KEY: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", VAPID_SUBJECT: "mailto:pager@example.test", ...vars },
    outboundService: (request: PushRequest) => { pushes.push(request.url); return (outbound ? outbound(request) : new Response(null, { status: state.pushStatus })) as never; } }));
  const db = await miniflare.getD1Database("DB");
  for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
    const statements = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "").split(";").map((part) => part.trim()).filter((part) => part && !/^PRAGMA\s+foreign_keys/i.test(part));
    await db.batch(statements.map((statement) => db.prepare(statement)));
  }
  const issuer = "https://owner.cloudflareaccess.com", email = "line@example.test", later = "2099-01-01T00:00:00.000Z";
  await db.batch([
    `INSERT INTO businesses (id,name,plan_tier,plan_pro,created_at,updated_at) VALUES ('${BUSINESS}','Line','T3',1,'now','now')`,
    `INSERT INTO business_pages (id,business_id,title,slug,page_kind,created_at,updated_at) VALUES ('${PAGE}','${BUSINESS}','Main','${SLUG}','main','now','now')`,
    `INSERT INTO owner_business_grant_state (business_id,revision,updated_at) VALUES ('${BUSINESS}',1,'now')`,
    `INSERT INTO owner_identities (id,issuer,subject,verified_email,email_key,created_at,updated_at) VALUES ('line-id','${issuer}','line-owner','${email}','${email}','now','now')`,
    `INSERT INTO owner_memberships (id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('m','line-id','${BUSINESS}','owner',1,'now','now')`,
    `INSERT INTO owner_service_settings (business_id,enabled,grant_revision,updated_at) VALUES ('${BUSINESS}',1,1,'now')`,
    `INSERT INTO owner_page_assignment_state (page_id,revision,updated_at) VALUES ('${PAGE}',1,'now')`,
    `INSERT INTO owner_page_module_assignments (page_id,module_id,assigned,revision,updated_at) VALUES ('${PAGE}','profile',1,1,'now')`,
    `INSERT INTO loyalty_programs (business_id,enabled,stamps_needed,reward_en,reward_ar,cooldown_minutes,updated_at) VALUES ('${BUSINESS}',1,5,'A free coffee','قهوة مجانية',0,'now')`,
    `INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('${SLUG}','${PAGE}','canonical','now')`,
    `INSERT INTO pager_push_subscriptions(id,page_id,endpoint,p256dh,auth,created_at,updated_at) VALUES ('s','${PAGE}','https://staff.example.test/s','BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4','BTBZMqHH6r4Tts7J_aSIgg','now','now')`,
    `INSERT INTO owner_sessions (token_digest,issuer,subject,verified_email,email_key,created_at,expires_at) VALUES ('${SESSION_DIGEST}','${issuer}','line-owner','${email}','${email}','now','${later}')`,
    `INSERT INTO counter_cashiers (id,business_id,name,role,pin_salt,pin_hash,created_at,updated_at) VALUES ('mona','${BUSINESS}','Mona','cashier','${"0".repeat(32)}','${"0".repeat(64)}','now','now')`,
    `INSERT INTO counter_locks (token_hash,id,business_id,page_id,identity_id,label,cashier_id,created_at) VALUES ('${hex(COUNTER)}','lock','${BUSINESS}','${PAGE}','line-id','Till','mona','now')`,
  ].map((statement) => db.prepare(statement)));
  const snapshot = JSON.stringify({ catalog: { categories: [{ id: "c" }], products: [{ id: "latte", title: { en: "Latte" }, priceMinor: 5000, categoryIds: ["c"], details: { facts: [] } }] }, profile: {} });
  await db.prepare(`INSERT INTO page_publications (id,page_id,business_id,version,snapshot_json,manifest_json,html_key,html_sha256,html_bytes,verified_at,created_at) VALUES ('pub','${PAGE}','${BUSINESS}',1,?,'{}','l.html',?,0,'now','now')`)
    .bind(snapshot, "a".repeat(64)).run();
  await db.prepare(`UPDATE business_pages SET published_publication_id='pub' WHERE id='${PAGE}'`).run();

  const post = async (path: string, body: unknown, headers: Record<string, string>) => miniflare.dispatchFetch(HOST + path, { method: "POST", body: JSON.stringify(body), headers });
  /** A guest's order as the page sends it; `phone` puts it on their card, `group` names their friends' numbers. */
  async function order(table: string, extra: Record<string, unknown> = {}) {
    const id = crypto.randomUUID();
    const sent = await post(`/api/pager/${SLUG}`, { idempotencyKey: id, customerName: "Sara", tableNumber: table, items: [{ id: "latte", name: "Latte", quantity: 1 }], ...extra },
      { "content-type": "application/json", "cf-connecting-ip": `192.0.2.${table}` });
    if (sent.status !== 202) throw new Error(`order ${sent.status}: ${await sent.text()}`);
    return { id, cookie: sent.headers.get("set-cookie")!.split(";")[0]!, answer: await sent.json() as Heard };
  }
  /** Opens a live connection and keeps what it says. */
  async function connect(path: string, headers: Record<string, string>) {
    const answer = await miniflare.dispatchFetch(HOST + path, { headers: { Upgrade: "websocket", ...headers } });
    const socket = answer.webSocket as unknown as Socket | null, heard: Heard[] = [];
    let closed = 0;
    socket?.addEventListener("message", (event) => { if (event.data !== "pong") heard.push(JSON.parse(event.data) as Heard); });
    socket?.addEventListener("close", (event) => { closed = event.code; });
    socket?.accept();
    const find = async (match: (message: Heard) => boolean) => { for (let i = 0; i < 2000; i += 1) { const found = heard.find(match); if (found) return found; await new Promise((done) => setTimeout(done, 1)); } return null; };
    let n = 0;
    /** One staff tap over the connection (order-book-staff-calls.ts), as { status, body }. */
    const call = async (path: string, body: unknown, more: Record<string, string> = FENCES) => {
      const mine = n += 1;
      socket!.send(`call ${JSON.stringify({ n: mine, path, headers: more, body: JSON.stringify(body) })}`);
      const said = await find((message) => message.type === "answer" && message.n === mine) as { status: number; body: string; headers: Record<string, string> } | null;
      return said && { status: said.status, headers: said.headers, body: said.body ? JSON.parse(said.body) as unknown : null };
    };
    return { status: answer.status, socket: socket!, heard, find, call, closed: async () => { for (let i = 0; i < 100 && !closed; i += 1) await new Promise((done) => setTimeout(done, 10)); return closed; } };
  }
  return { miniflare, db, pushes, state, post, order, connect };
}
export type Cafe = Awaited<ReturnType<typeof startCafe>>;
