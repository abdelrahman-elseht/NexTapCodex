// Owns the guest's free-item code end to end: the public page /b/<slug>/free (routes/loyalty-free.ts) and the cashier
// routes that read the code (lookup-token, redeem-token in routes/owner-counter.ts). Stamping, the phone-number routes
// and cashier sign-in are covered in phase1-loyalty-counter.test.ts.
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { cardToken, loyaltyCardSecret, loyaltyPhoneSecret, phoneKey } from "../../workers/phase1-foundation/src/domain/loyalty-keys";
import { refreshStaticPage } from "../../workers/phase1-foundation/src/domain/public-static-host";

const migrations = resolve("infra/cloudflare/d1/migrations");
const owner = { "content-type": "application/json", "x-local-test-owner": "loyal-owner", "x-local-test-owner-email": "loyal-owner@example.test",
  "x-owner-grant-revision": "1", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1", "x-owner-module-revision": "1",
  "x-owner-page-grant-revision": "0" };
const page = "/owner/businesses/loyal-business/pages/loyal-branch";
const settings = page + "/loyalty";
const counter = page + "/counter";
const phone = "+20 101 234 5678";
const snapshot = { profile: { businessName: "Nile Cafe", language: "en", mediaBasePath: "/media", logo: { src: "/profile-assets/site/assets/logo.png", alt: "Nile Cafe logo" },
  cover: { src: "", alt: "" } }, presentation: { palette: { primary: "#123456", secondary: "#ABCDEF" } } };

describe("free-item code", () => {
  let miniflare: Miniflare;
  let env: Env;
  let DB: Env["DB"];

  const call = (path: string, init: { body?: unknown; cookie?: string } = {}) =>
    app.request(path, { method: init.body === undefined ? "GET" : "POST",
      headers: { ...owner, ...(init.cookie ? { cookie: `nextap_counter=${init.cookie}` } : {}) },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }) }, env);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json = async (response: Response) => response.json() as Promise<Record<string, any>>;

  const programOn = () => app.request(settings + "/settings", { method: "PUT", headers: owner,
    body: JSON.stringify({ enabled: true, stampsNeeded: 3, rewardEn: "A free drink", rewardAr: "مشروب مجاني", cooldownMinutes: 30, cashierDailyCap: 200 }) }, env);

  /** Program on (3 stamps per free item), a signed-in cashier on a cashier-mode phone. Returns the cookie value. */
  async function signedInCashier(): Promise<string> {
    expect((await programOn()).status).toBe(200);
    const mona = (await json(await call(settings + "/cashiers", { body: { name: "Mona", role: "cashier", pin: "1234" } }))).id as string;
    await call(settings + "/cashiers", { body: { name: "Omar", role: "manager", pin: "9876" } });
    const locked = await call(settings + "/counter-phones", { body: { label: "Front counter" } });
    const cookie = /nextap_counter=([^;]+)/.exec(locked.headers.get("set-cookie") ?? "")?.[1];
    expect(cookie).toBeTruthy();
    expect((await call(counter + "/sign-in", { body: { cashierId: mona, pin: "1234" }, cookie: cookie! })).status).toBe(200);
    return cookie!;
  }

  /** Three stamps (one free item ready) and the guest's card token from the card-link route. */
  async function readyCard(cookie: string): Promise<string> {
    for (const n of [1, 2, 3]) {
      await DB.prepare("UPDATE loyalty_cards SET last_stamp_at='2000-01-01T00:00:00.000Z'").run();
      expect((await call(counter + "/stamp", { body: { phone, idempotencyKey: `stamp-000${n}` }, cookie })).status).toBeLessThan(300);
    }
    const link = await json(await call(counter + "/card-link", { body: { phone }, cookie }));
    expect(link.token).toMatch(/^[A-Za-z0-9_-]{64}$/);
    return link.token as string;
  }

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-loyalty-free-item" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false",
      OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience", DB, PUBLIC_PROFILE_ORIGIN: "https://cafes.example",
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"],
      PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
      ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"] };
    await DB.batch([
      DB.prepare("INSERT INTO businesses (id,name,plan_tier,plan_pro,created_at,updated_at) VALUES ('loyal-business','Loyal','T3',1,'now','now')"),
      DB.prepare("INSERT INTO business_pages (id,business_id,title,slug,page_kind,created_at,updated_at) VALUES ('loyal-main','loyal-business','Main','loyal-main','main','now','now')"),
      DB.prepare("INSERT INTO business_pages (id,business_id,parent_page_id,title,slug,page_kind,created_at,updated_at) VALUES ('loyal-branch','loyal-business','loyal-main','Zamalek','loyal-branch','branch','now','now')"),
      DB.prepare("INSERT INTO owner_business_grant_state (business_id,revision,updated_at) VALUES ('loyal-business',1,'now')"),
      DB.prepare(`INSERT INTO owner_identities (id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES ('loyal-owner-id','https://owner.cloudflareaccess.com','loyal-owner','loyal-owner@example.test','loyal-owner@example.test','now','now')`),
      DB.prepare("INSERT INTO owner_memberships (id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('loyal-owner-member','loyal-owner-id','loyal-business','owner',1,'now','now')"),
      DB.prepare("INSERT INTO owner_service_settings (business_id,enabled,grant_revision,updated_at) VALUES ('loyal-business',1,1,'now')"),
      ...["loyal-branch", "loyal-main"].flatMap((pageId) => [
        DB.prepare("INSERT INTO owner_page_assignment_state (page_id,revision,updated_at) VALUES (?,1,'now')").bind(pageId),
        DB.prepare("INSERT INTO owner_page_module_assignments (page_id,module_id,assigned,revision,updated_at) VALUES (?,'profile',1,1,'now')").bind(pageId),
      ]),
      DB.prepare(`INSERT INTO page_publications (id,page_id,business_id,version,snapshot_json,manifest_json,html_key,html_sha256,html_bytes,verified_at,created_at)
        VALUES ('loyal-pub','loyal-branch','loyal-business',1,?,'{}','loyal.html','${"a".repeat(64)}',0,'now','now')`).bind(JSON.stringify(snapshot)),
      DB.prepare("UPDATE business_pages SET published_publication_id='loyal-pub' WHERE id='loyal-branch'"),
      DB.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('loyal-branch','loyal-branch','canonical','now'),('loyal-main','loyal-main','canonical','now')"),
    ]);
  });

  afterEach(async () => miniflare?.dispose());

  it("looks a card up by its code and gives the free item once; a screenshot shown again is refused", async () => {
    const cookie = await signedInCashier();
    const token = await readyCard(cookie);
    const found = await json(await call(counter + "/lookup-token", { body: { token }, cookie }));
    expect(found).toEqual({ card: expect.objectContaining({ stamps: 3, rewardsReady: 1, rewardsRedeemed: 0 }), last3: "678" });
    const given = await call(counter + "/redeem-token", { body: { token, expectedRewardsRedeemed: 0, idempotencyKey: "redeem-0001" }, cookie });
    expect(given.status).toBe(200);
    expect((await json(given)).card).toMatchObject({ stamps: 0, rewardsReady: 0, rewardsRedeemed: 1 });
    // The same press retried (same key) answers the same card; no second free item.
    expect((await call(counter + "/redeem-token", { body: { token, expectedRewardsRedeemed: 0, idempotencyKey: "redeem-0001" }, cookie })).status).toBe(200);
    // The screenshot scanned again: the cashier's screen still holds the old count, or a fresh lookup shows none left.
    const again = await call(counter + "/redeem-token", { body: { token, expectedRewardsRedeemed: 0, idempotencyKey: "redeem-0002" }, cookie });
    expect(again.status).toBe(409);
    expect(await json(again)).toMatchObject({ error: "already_redeemed" });
    expect(await json(await call(counter + "/redeem-token", { body: { token, expectedRewardsRedeemed: 1, idempotencyKey: "redeem-0003" }, cookie })))
      .toMatchObject({ error: "already_redeemed" });
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM loyalty_events WHERE kind='redeem'").first("n")).toBe(1);
  });

  it("refuses a code signed for another business, a forged code, and a malformed one", async () => {
    const cookie = await signedInCashier();
    await readyCard(cookie);
    const secret = loyaltyCardSecret(env);
    const otherBusiness = await cardToken(secret, "other-business", await phoneKey(loyaltyPhoneSecret(env), "other-business", "01012345678"));
    for (const path of ["/lookup-token", "/redeem-token"]) {
      const body = path === "/lookup-token" ? { token: otherBusiness } : { token: otherBusiness, expectedRewardsRedeemed: 0, idempotencyKey: "redeem-x001" };
      const refused = await call(counter + path, { body, cookie });
      expect(refused.status).toBe(404);
      expect(await json(refused)).toMatchObject({ error: "card_code_invalid" });
    }
    const real = await cardToken(secret, "loyal-business", await phoneKey(loyaltyPhoneSecret(env), "loyal-business", "01012345678"));
    const forged = real.slice(0, 60) + (real.endsWith("AAAA") ? "BBBB" : "AAAA");
    expect((await call(counter + "/lookup-token", { body: { token: forged }, cookie })).status).toBe(404);
    expect((await call(counter + "/lookup-token", { body: { token: "short" }, cookie })).status).toBe(400);
    // A valid code for a guest with no card yet.
    const noCard = await cardToken(secret, "loyal-business", await phoneKey(loyaltyPhoneSecret(env), "loyal-business", "01099999999"));
    expect(await json(await call(counter + "/lookup-token", { body: { token: noCard }, cookie }))).toMatchObject({ error: "card_not_found" });
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM loyalty_events WHERE kind='redeem'").first("n")).toBe(0);
  });

  it("shows the card for the view-only code an order answers with, but never gives the free item with it", async () => {
    // Security review 2026-12-13: anyone can type any number at checkout, so the code the order answers with is signed
    // "view": the guest page shows the count with it, and the cashier's scan refuses it like an unknown code.
    const cookie = await signedInCashier();
    await readyCard(cookie);
    const key = await phoneKey(loyaltyPhoneSecret(env), "loyal-business", "01012345678");
    const viewOnly = await cardToken(loyaltyCardSecret(env), "loyal-business", key, "view");
    const card = await app.request("/api/loyalty/card/loyal-branch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: viewOnly }) }, env);
    expect(card.status).toBe(200);
    expect(await card.json()).toMatchObject({ state: "card", rewardsReady: 1 });
    // loyalty is tier 3: below it the guest's card reads as off
    await env.DB.prepare("UPDATE businesses SET plan_tier='T2' WHERE id='loyal-business'").run();
    const below = await app.request("/api/loyalty/card/loyal-branch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: viewOnly }) }, env);
    expect(await below.json()).toEqual({ state: "off" });
    await env.DB.prepare("UPDATE businesses SET plan_tier='T3' WHERE id='loyal-business'").run();
    for (const path of ["/lookup-token", "/redeem-token"]) {
      const body = path === "/lookup-token" ? { token: viewOnly } : { token: viewOnly, expectedRewardsRedeemed: 0, idempotencyKey: "redeem-v001" };
      const refused = await call(counter + path, { body, cookie });
      expect(refused.status).toBe(404);
      expect(await json(refused)).toMatchObject({ error: "card_code_invalid" });
    }
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM loyalty_events WHERE kind='redeem'").first("n")).toBe(0);
  });

  it("limits how often one address can read cards", async () => {
    let calls = 0;
    env.PAGER_IP_LIMITER = { limit: async ({ key }: { key: string }) => ({ success: !key.startsWith("card:") || ++calls <= 2 }) } as unknown as NonNullable<Env["PAGER_IP_LIMITER"]>;
    const token = await cardToken(loyaltyCardSecret(env), "loyal-business", await phoneKey(loyaltyPhoneSecret(env), "loyal-business", "01012345678"), "view");
    const read = () => app.request("/api/loyalty/card/loyal-branch", { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.9" }, body: JSON.stringify({ token }) }, env);
    expect((await read()).status).not.toBe(429);
    expect((await read()).status).not.toBe(429);
    expect((await read()).status).toBe(429);
  });

  it("needs a signed-in cashier on this business's cashier phone", async () => {
    const token = "A".repeat(64);
    expect((await call(counter + "/lookup-token", { body: { token } })).status).toBe(403);
    expect((await call(counter + "/redeem-token", { body: { token, expectedRewardsRedeemed: 0, idempotencyKey: "redeem-0001" } })).status).toBe(403);
  });

  it("serves the free-item page with preview tags and the business's colours, the reward's wording left to the card call, no token and no index", async () => {
    expect((await programOn()).status).toBe(200);
    for (const path of ["/b/loyal-branch/free", "/local/live/b/loyal-branch/free"]) {
      const response = await app.request(path, {}, env);
      expect(response.status).toBe(200);
      // A live page's free page holds business-level facts only, so it caches like /b/<slug>; the local view never caches.
      expect(response.headers.get("cache-control")).toBe(path.startsWith("/b/") ? "public, max-age=60, s-maxage=86400" : "private, no-store");
      expect(response.headers.get("x-robots-tag")).toMatch(/noindex/);
      expect(response.headers.get("content-security-policy")).toMatch(/default-src 'none'/);
      const html = await response.text();
      expect(html).toContain('<meta name="robots" content="noindex,nofollow">');
      expect(html).toContain("Nile Cafe");
      expect(html).toContain('data-template="You won {reward}!" data-fallback="a free item"');
      expect(html).not.toContain("A free drink");
      expect(html).toContain("This page only shows a code for the cashier. No login or payment.");
      expect(html).toContain("--primary:#123456;--secondary:#ABCDEF");
      // the celebration confetti takes the palette's own colours, with a light shade of its accent in place of the template's gold
      expect(html).toContain('data-confetti="#123456,#ABCDEF,#cde1f5"');
      // and the gift's QR code in the palette's main colour and its dark ink, both dark on white
      expect(html).toContain('data-qr="#123456,#0b2035,#123456"');
      expect(html).toContain('data-api="/api/loyalty/card/loyal-branch"');
      expect(html).not.toMatch(/<input|<form/);
      expect(html).not.toMatch(/[A-Za-z0-9_-]{64}/);
      if (path.startsWith("/b/")) {
        expect(html).toContain('<meta property="og:title" content="Nile Cafe · Your free item">');
        expect(html).toContain('<meta property="og:description" content="A code to show the cashier for your free item. No login or payment.">');
        expect(html).toContain('<meta property="og:site_name" content="Nile Cafe">');
        expect(html).toContain('<meta property="og:image" content="https://cafes.example/profile-assets/site/assets/logo.png">');
        expect(html).toContain('<meta property="og:url" content="https://cafes.example/b/loyal-branch/free">');
        expect(html).toContain('<meta name="twitter:title" content="Nile Cafe · Your free item">');
      }
    }
    // The Arabic page: Arabic wording; the reward's Arabic wording comes from the card call.
    await DB.prepare("UPDATE page_publications SET snapshot_json=json_set(snapshot_json,'$.profile.language','ar')").run();
    const arabic = await (await app.request("/b/loyal-branch/free", {}, env)).text();
    expect(arabic).toContain('dir="rtl"');
    expect(arabic).toContain('data-template="كسبت {reward}!"');
    // An unknown or unpublished page has no free-item page.
    expect((await app.request("/b/unknown-page/free", {}, env)).status).toBe(404);
    expect((await app.request("/b/loyal-main/free", {}, env)).status).toBe(404);
  });

  it("writes the free-item page to the static host with the page, with a policy that matches its inline style and script, and removes it with the page", async () => {
    const pageHtml = new TextEncoder().encode("<!doctype html><p>Nile Cafe</p>");
    const pageSha = [...new Uint8Array(await crypto.subtle.digest("SHA-256", pageHtml))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    await env.PUBLIC_OUTPUT.put("loyal.html", pageHtml);
    await DB.prepare("UPDATE page_publications SET html_sha256=?, html_bytes=? WHERE id='loyal-pub'").bind(pageSha, pageHtml.byteLength).run();
    expect(await refreshStaticPage(env, "loyal-branch")).toBe(true);
    const stored = await env.PUBLIC_OUTPUT.get("b/loyal-branch/free");
    expect(stored?.httpMetadata?.cacheControl).toBe("public, max-age=60, s-maxage=86400");
    const csp = stored?.customMetadata?.csp ?? "";
    const html = await stored!.text();
    expect(html).toContain('<meta property="og:url" content="https://cafes.example/b/loyal-branch/free">');
    // The policy names the hashes of the one inline style and the one inline script, and is in the page as a <meta>.
    const hash = async (text: string) => `'sha256-${btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))))}'`;
    const style = /<style>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? "";
    const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
    expect(csp).toContain(`style-src ${await hash(style)}`);
    expect(csp).toContain(`script-src 'self' ${await hash(script)}`);
    expect(html).toContain('<meta http-equiv="Content-Security-Policy"');
    expect(html).not.toMatch(/nonce=/);
    // The Worker route serves that same copy, with the policy as a header too.
    const served = await app.request("/b/loyal-branch/free", {}, env);
    expect(served.headers.get("content-security-policy")).toBe(csp);
    expect(await served.text()).toBe(html);
    // A second sync with nothing changed leaves the copy alone.
    const etag = stored!.etag;
    expect(await refreshStaticPage(env, "loyal-branch")).toBe(true);
    expect((await env.PUBLIC_OUTPUT.head("b/loyal-branch/free"))?.etag).toBe(etag);
    // Unpublished: both copies go.
    await DB.prepare("UPDATE business_pages SET published_publication_id=NULL WHERE id='loyal-branch'").run();
    expect(await refreshStaticPage(env, "loyal-branch")).toBe(true);
    expect(await env.PUBLIC_OUTPUT.head("b/loyal-branch/free")).toBeNull();
    expect(await env.PUBLIC_OUTPUT.head("b/loyal-branch")).toBeNull();
  });
});
