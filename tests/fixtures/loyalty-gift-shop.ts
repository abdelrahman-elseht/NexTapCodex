// Owns the business the loyalty gift tests use: one café with two branches and their published menus, the loyalty program, a signed-in
// cashier phone, and the calls a guest's phone and staff make. Real D1 (Miniflare) with every migration; the order books are the same class over D1. One shop
// serves a whole file: `reset` empties its cards, orders and program between tests, as opening one takes seconds.
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { vi } from "vitest";
import app from "../../workers/phase1-foundation/src/index";
import { forgetOrderPages } from "../../workers/phase1-foundation/src/domain/order-page-memory";
import { loyaltyCardSecret, loyaltyPhoneSecret, normalizePhone, phoneKey } from "../../workers/phase1-foundation/src/domain/loyalty-keys";
import { cardCode } from "../../workers/phase1-foundation/src/domain/loyalty-win";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { pagerPublicKeyCacheBust } from "../../workers/phase1-foundation/src/domain/pager-push";

const migrations = resolve("infra/cloudflare/d1/migrations");
const owner = { "content-type": "application/json", "x-local-test-owner": "gift-owner", "x-local-test-owner-email": "gift-owner@example.test",
  "x-owner-grant-revision": "1", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1", "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" };
export const PHONE = "01012345678";
const menu = (at: string) => ({ profile: { language: "en", orderCharges: { onsite: { taxPercent: 10 }, delivery: { feeMinor: 2000 } } }, catalog: { categories: [{ id: `cold-${at}`, title: { en: "Cold drinks", ar: "مشروبات باردة" } }, { id: `kitchen-${at}`, title: { en: "Kitchen", ar: "المطبخ" } }], products: [
  { id: `latte-${at}`, productCode: "P0", title: { en: "Latte", ar: "لاتيه" }, priceMinor: 5000, categoryIds: [`kitchen-${at}`] },
  { id: `cake-${at}`, productCode: "P1", title: { en: "Cake", ar: "كيك" }, priceMinor: 8000, categoryIds: [`kitchen-${at}`] },
  { id: `iced-${at}`, productCode: `T-${at}`, title: { en: "Iced tea", ar: "شاي مثلج" }, priceMinor: 4000, categoryIds: [`cold-${at}`] },
] } });
/** Deals as the owner app sends them, for the first branch's menu. */
export const FREE_LATTE = { kind: "deal", deal: { kind: "buy_get", productIds: ["latte-a"], buy: 0, get: 1 } };

// Response bodies are checked field by field by the tests.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = Record<string, any>;
export const json = async (response: Response) => response.json() as Promise<Json>;

export class GiftShop {
  private constructor(readonly miniflare: Miniflare, readonly env: Env, public cookie = "") {}
  get DB() { return this.env.DB; }

  static async open(name: string): Promise<GiftShop> {
    const miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: name }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    const DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    const statements: string[] = [];
    for (const file of (await readdir(migrations)).filter((entry) => entry.endsWith(".sql")).sort()) {
      const source = (await readFile(join(migrations, file), "utf8")).replace(/^\s*--.*$/gm, "");
      statements.push(...source.split(";").map((part) => part.trim()).filter((part) => part && !/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(part)));
    }
    for (const statement of statements) await DB.prepare(statement).run();
    const free = { limit: async () => ({ success: true }) };
    const env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false",
      OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience", DB, PUBLIC_PROFILE_ORIGIN: "https://cafes.example",
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT"), PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA"), LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE"),
      ASSETS: { fetch: async () => new Response("not found", { status: 404 }) },
      VAPID_PUBLIC_KEY: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
      VAPID_PRIVATE_KEY: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", VAPID_SUBJECT: "mailto:pager@example.test",
      PAGER_IP_LIMITER: free, PAGER_PAGE_LIMITER: free, PAGER_DEDUPE_LIMITER: free, PAGER_PHONE_LIMITER: free, PAGER_ORDER_IP_LIMITER: free, PAGER_ORDER_PAGE_LIMITER: free } as unknown as Env;
    await DB.batch([
      DB.prepare("INSERT INTO businesses (id,name,plan_tier,plan_pro,created_at,updated_at) VALUES ('gift-business','Gift','T3',1,'now','now')"),
      DB.prepare("INSERT INTO business_pages (id,business_id,title,slug,page_kind,created_at,updated_at) VALUES ('main','gift-business','Main','main','main','now','now')"),
      DB.prepare("INSERT INTO owner_business_grant_state (business_id,revision,updated_at) VALUES ('gift-business',1,'now')"),
      DB.prepare(`INSERT INTO owner_identities (id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES ('gift-owner-id','https://owner.cloudflareaccess.com','gift-owner','gift-owner@example.test','gift-owner@example.test','now','now')`),
      DB.prepare("INSERT INTO owner_memberships (id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('member','gift-owner-id','gift-business','owner',1,'now','now')"),
      DB.prepare("INSERT INTO owner_service_settings (business_id,enabled,grant_revision,updated_at) VALUES ('gift-business',1,1,'now')"),
      ...["a", "b"].flatMap((at) => [
        DB.prepare("INSERT INTO business_pages (id,business_id,parent_page_id,title,slug,page_kind,created_at,updated_at) VALUES (?1,'gift-business','main',?1,?1,'branch','now','now')").bind(`branch-${at}`),
        DB.prepare("INSERT INTO owner_page_assignment_state (page_id,revision,updated_at) VALUES (?,1,'now')").bind(`branch-${at}`),
        DB.prepare("INSERT INTO owner_page_module_assignments (page_id,module_id,assigned,revision,updated_at) VALUES (?,'profile',1,1,'now')").bind(`branch-${at}`),
        DB.prepare(`INSERT INTO page_publications (id,page_id,business_id,version,snapshot_json,manifest_json,html_key,html_sha256,html_bytes,verified_at,created_at)
          VALUES (?1,?2,'gift-business',1,?3,'{}',?1,?4,0,'now','now')`).bind(`pub-${at}`, `branch-${at}`, JSON.stringify(menu(at)), "a".repeat(64)),
        DB.prepare("UPDATE business_pages SET published_publication_id=? WHERE id=?").bind(`pub-${at}`, `branch-${at}`),
        DB.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES (?1,?1,'canonical','now')").bind(`branch-${at}`),
        DB.prepare(`INSERT INTO pager_push_subscriptions(id,page_id,endpoint,p256dh,auth,created_at,updated_at) VALUES (?1,?2,?3,
          'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4','BTBZMqHH6r4Tts7J_aSIgg','now','now')`).bind(`s-${at}`, `branch-${at}`, `https://push.example.test/${at}`),
        DB.prepare("INSERT INTO page_catalogs (page_id,revision,updated_at) VALUES (?,1,'now')").bind(`branch-${at}`),
        ...menu(at).catalog.categories.map((category, index) => DB.prepare("INSERT INTO catalog_categories (id,page_id,title_json,position) VALUES (?,?,?,?)").bind(category.id, `branch-${at}`, JSON.stringify(category.title), index)),
        ...menu(at).catalog.products.map((product, index) => DB.prepare("INSERT INTO catalog_products (id,page_id,product_code,title_json,options_json,price_minor,position) VALUES (?,?,?,?,'[]',?,?)")
          .bind(product.id, `branch-${at}`, product.productCode, JSON.stringify(product.title), product.priceMinor, index)),
      ]),
    ]);
    pagerPublicKeyCacheBust();
    forgetOrderPages();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 201 })));
    return new GiftShop(miniflare, env);
  }
  async reset() {
    forgetOrderPages();   // tests write the live snapshot in place, which no publish does
    // the order book makes its own table at the first order
    const books = (await this.DB.prepare("SELECT name FROM sqlite_master WHERE name='order_book'").all<{ name: string }>()).results.map((row) => row.name);
    await this.DB.batch(["loyalty_reward_claims", "loyalty_events", "loyalty_daily", "loyalty_cards", "loyalty_programs", "loyalty_gifts", ...books].map((table) => this.DB.prepare(`DELETE FROM ${table}`)));
    await this.DB.prepare("UPDATE businesses SET plan_tier='T3'").run();
  }
  async close() { vi.unstubAllGlobals(); await this.miniflare.dispose(); }

  staff(path: string, body?: unknown, method = body === undefined ? "GET" : "POST", cookie = false) {
    return app.request(`/owner/businesses/gift-business/pages/${path}`, { method, headers: { ...owner, ...(cookie ? { cookie: `nextap_counter=${this.cookie}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, this.env);
  }
  counter(path: string, body: unknown) { return this.staff(`branch-a/counter${path}`, body, "POST", true); }
  program(change: Json = {}) {
    return this.staff("branch-a/loyalty/settings", { enabled: true, stampsNeeded: 3, rewardEn: "A free latte", rewardAr: "لاتيه مجاني", cooldownMinutes: 0, cashierDailyCap: 500, ...change }, "PUT");
  }
  /** A cashier signed in on a phone of the first branch. */
  async signIn() {
    const mona = (await json(await this.staff("branch-a/loyalty/cashiers", { name: "Mona", role: "cashier", pin: "1234" }))).id as string;
    await this.staff("branch-a/loyalty/cashiers", { name: "Omar", role: "manager", pin: "9876" });
    const locked = await this.staff("branch-a/loyalty/counter-phones", { label: "Counter" });
    this.cookie = /nextap_counter=([^;]+)/.exec(locked.headers.get("set-cookie") ?? "")![1]!;
    const signed = await this.counter("/sign-in", { cashierId: mona, pin: "1234" });
    if (signed.status !== 200) throw new Error(`sign-in ${signed.status}`);
  }
  async stamps(count: number, phone = PHONE) {
    for (let n = 0; n < count; n += 1) {
      const stamped = await this.counter("/stamp", { phone, idempotencyKey: `stamp-${crypto.randomUUID()}` });
      if (stamped.status !== 201) throw new Error(`stamp ${stamped.status} ${await stamped.text()}`);
    }
  }
  /** What staff's WhatsApp link carries: a token that shows the count. */
  async link(phone = PHONE): Promise<string> { return (await json(await this.counter("/card-link", { phone }))).token as string; }
  /** The one-time code the customer's own phone holds for the gift ready now (what their PIN answers), which staff never get. */
  async code(phone = PHONE): Promise<string> {
    const secret = loyaltyPhoneSecret(this.env), key = await phoneKey(secret, "gift-business", normalizePhone(phone)!);
    const card = (await this.DB.prepare("SELECT id,rewards_redeemed AS used FROM loyalty_cards WHERE business_id='gift-business' AND phone_key=?").bind(key).first<{ id: string; used: number }>())!;
    return cardCode(loyaltyCardSecret(this.env), "gift-business", card.id, card.used);
  }

  async guest(path: string, body: unknown, device: string = crypto.randomUUID()): Promise<Response> {
    return app.request(`/api/${path}`, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.10", cookie: `nx_pager=${device}` }, body: JSON.stringify(body) }, this.env);
  }
  card(body: Json, at = "a") { return this.guest(`loyalty/card/branch-${at}`, body).then(json); }
  /** A table order from a guest's phone; `items` are names of the branch's menu. */
  send(change: Json = {}, options: { at?: string; items?: Array<[string, number]>; device?: string } = {}) {
    const at = options.at ?? "a";
    return this.guest(`pager/branch-${at}`, { idempotencyKey: crypto.randomUUID(), tableNumber: "4", customerName: "Sara Adel",
      items: (options.items ?? [["latte", 1], ["cake", 1]]).map(([id, quantity]) => ({ id: `${id}-${at}`, name: id, quantity })), ...change }, options.device);
  }
  /** Staff's Confirm with the stamp, from the owner app. */
  confirm(orderId: string, at = "a", stamp: Json | null = {}) { return this.staff(`branch-${at}/pager/orders/${orderId}`, { action: "done", ...(stamp ? { stamp } : {}) }); }
  row(phone3 = "678") { return this.DB.prepare("SELECT * FROM loyalty_cards WHERE phone_last3=?").bind(phone3).first<Json>(); }
  uses() { return this.DB.prepare("SELECT COUNT(*) AS n FROM loyalty_events WHERE kind='redeem' AND undone_at IS NULL").first<number>("n"); }
}
