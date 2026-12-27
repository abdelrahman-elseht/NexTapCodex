// Owner sign-in by emailed code (Phase 3 task 4): who gets a code, the limits, the session cookie, invitation redemption
// with it, older Access identities signing in by code, and sign-out.
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { issueOwnerInvitation } from "../../workers/phase1-foundation/src/security/invitations";
import { checkSignInCode, ownerSessionClaims, requestSignInCode } from "../../workers/phase1-foundation/src/security/owner-sign-in";

const migrations = resolve("infra/cloudflare/d1/migrations");
const json = { "content-type": "application/json" };

describe("owner sign-in by emailed code", () => {
  let miniflare: Miniflare;
  let env: Env;
  let sent: Array<{ to: string[]; subject: string; text: string; html: string }>;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "owner-sign-in" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"] }));
    const DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) if (!/^PRAGMA\s+foreign_keys\s*=/i.test(statement)) await DB.prepare(statement).run();
    }
    await DB.batch([
      DB.prepare("INSERT INTO businesses (id,name,created_at,updated_at) VALUES ('b','Bean Café','now','now'),('other','Other','now','now')"),
      DB.prepare("INSERT INTO owner_business_grant_state(business_id,revision,updated_at) VALUES ('b',1,'now'),('other',1,'now')"),
      DB.prepare("INSERT INTO owner_service_settings(business_id,enabled,grant_revision,updated_at) VALUES ('b',1,1,'now'),('other',1,1,'now')"),
    ]);
    env = { APP_ENV: "staging", LOCAL_TEST_AUTH: "false", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"], PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"], ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"],
      RESEND_API_KEY: "re_test", RESEND_FROM: "NexTap <noreply@example.test>" };
    sent = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      if (url !== "https://api.resend.com/emails") return new Response("unexpected", { status: 500 });
      sent.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ id: "email-1" }), { status: 200 });
    }));
  });
  afterEach(async () => { vi.unstubAllGlobals(); vi.restoreAllMocks(); await miniflare?.dispose(); });

  const askCode = (email: string, locale = "en") => app.request("/owner/sign-in/code", { method: "POST", headers: { ...json, "CF-Connecting-IP": "203.0.113.9" }, body: JSON.stringify({ email, locale }) }, env);
  const verify = (email: string, code: string) => app.request("/owner/sign-in/verify", { method: "POST", headers: json, body: JSON.stringify({ email, code }) }, env);
  const lastCode = () => /\b(\d{6})\b/.exec(sent.at(-1)!.text)![1]!;
  const sessionCookie = (response: Response) => {
    const header = response.headers.get("set-cookie") ?? "";
    expect(header).toMatch(/^__Host-nextap_owner_session=[A-Za-z0-9_-]{43};/);
    expect(header).toMatch(/HttpOnly/i);
    expect(header).toMatch(/Secure/i);
    expect(header).toMatch(/SameSite=Strict/i);
    expect(header).not.toMatch(/Domain=/i);
    expect(header).toMatch(/Max-Age=34560000/); // the browser keeps it; the server ends it 30 days after last use
    return header.split(";")[0]!;
  };
  const invite = (email: string, businessId = "b") => issueOwnerInvitation(env.DB, { businessId, email, membershipKind: "owner", createdBy: "admin", expectedGrantRevision: 1 });

  it("sends no email to an uninvited address, answers it the same way and never signs it in", async () => {
    const response = await askCode("stranger@example.test");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ sent: true, resendAfterSeconds: 60 });
    expect(sent).toHaveLength(0);
    const again = await askCode("stranger@example.test");
    expect(again.status).toBe(429);
    expect(((await again.json()) as { error: string }).error).toBe("code_recently_sent");
    for (const code of ["000000", "123456"]) {
      const check = await verify("stranger@example.test", code);
      expect(check.status).toBe(401);
      expect(check.headers.get("set-cookie")).toBeNull();
    }
    expect((await app.request("/owner/discovery", {}, env)).status).toBe(401);
  });

  it("signs an invited owner in with the emailed code, redeems the invitation and opens their business", async () => {
    const { token } = await invite("owner@example.test");
    const response = await askCode("owner@Example.TEST");
    expect(response.status).toBe(200);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toEqual(["owner@example.test"]);
    expect(sent[0]!.subject).toMatch(/^Your NexTap sign-in code: \d{6}$/);
    const code = lastCode();
    const wrong = await verify("owner@example.test", code === "111111" ? "222222" : "111111");
    expect(wrong.status).toBe(401);
    expect(await wrong.json()).toEqual({ error: "code_wrong", triesLeft: 4 });
    const right = await verify("owner@example.test", code);
    expect(right.status).toBe(200);
    const cookie = sessionCookie(right);
    expect((await verify("owner@example.test", code)).status).toBe(401);

    const before = await app.request("/owner/discovery", { headers: { cookie } }, env);
    expect(before.status).toBe(403);
    const redeemed = await app.request("/owner/invitations/redeem", { method: "POST", headers: { ...json, cookie }, body: JSON.stringify({ token }) }, env);
    expect(redeemed.status).toBe(200);
    const discovery = await app.request("/owner/discovery", { headers: { cookie } }, env);
    expect(discovery.status).toBe(200);
    expect((await app.request("/owner/businesses/b/plan-usage", { headers: { cookie } }, env)).status).toBe(200);
    const identity = await env.DB.prepare("SELECT issuer,subject,email_key FROM owner_identities").first();
    expect(identity).toEqual({ issuer: "nextap:owner-email-code", subject: "owner@example.test", email_key: "owner@example.test" });

    const signOut = await app.request("/owner/sign-out", { method: "POST", headers: { cookie } }, env);
    expect(signOut.status).toBe(200);
    expect(signOut.headers.get("set-cookie")).toMatch(/__Host-nextap_owner_session=;.*Max-Age=0/);
    expect((await app.request("/owner/discovery", { headers: { cookie } }, env)).status).toBe(401);
  });

  it("writes the Arabic email when asked and keeps a redeemed owner's sign-in working without an invitation", async () => {
    const { token } = await invite("owner@example.test");
    await askCode("owner@example.test", "ar");
    expect(sent[0]!.subject).toMatch(/^رمز الدخول إلى NexTap: \d{6}$/);
    expect(sent[0]!.html).toContain('dir="rtl"');
    const cookie = sessionCookie(await verify("owner@example.test", lastCode()));
    await app.request("/owner/invitations/redeem", { method: "POST", headers: { ...json, cookie }, body: JSON.stringify({ token }) }, env);
    // The invitation is used up; the identity alone now lets the address get a code.
    await env.DB.prepare("DELETE FROM owner_sign_in_codes").run();
    expect((await askCode("owner@example.test")).status).toBe(200);
    expect(sent).toHaveLength(2);
  });

  it("signs out the address's other phones and keeps the one that asked (lost a phone)", async () => {
    await invite("owner@example.test");
    await invite("other@example.test", "other");
    const signIn = async (email: string) => {
      await env.DB.prepare("DELETE FROM owner_sign_in_codes").run();
      await askCode(email);
      return sessionCookie(await verify(email, lastCode()));
    };
    const lost = await signIn("owner@example.test"), mine = await signIn("owner@example.test"), somebody = await signIn("other@example.test");
    const signedIn = async (cookie: string) => Boolean(await ownerSessionClaims(env.DB, cookie.slice(cookie.indexOf("=") + 1)));
    const signOutOthers = (cookie?: string) => app.request("/owner/sign-out-others", { method: "POST", headers: cookie ? { cookie } : {} }, env);
    expect((await signOutOthers()).status).toBe(401);
    const answer = await signOutOthers(mine);
    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ signedOutOthers: true });
    expect(answer.headers.get("set-cookie")).toBeNull();
    expect(await Promise.all([lost, mine, somebody].map(signedIn))).toEqual([false, true, true]);
    // The lost phone is told it was signed out, so it clears everything; still so after the owner signs in once more.
    await signIn("owner@example.test");
    const told = await app.request("/owner/discovery", { headers: { cookie: lost } }, env);
    expect([told.status, await told.json()]).toEqual([401, { error: "unauthorized", signedOut: true }]);
    const unknown = await app.request("/owner/discovery", { headers: { cookie: `__Host-nextap_owner_session=${"a".repeat(43)}` } }, env);
    expect([unknown.status, await unknown.json()]).toEqual([401, { error: "unauthorized" }]);
    // A phone that was signed out cannot sign anyone out.
    expect((await signOutOthers(lost)).status).toBe(401);
    expect(await signedIn(mine)).toBe(true);
  });

  it("signs an older Access identity in as itself, so its memberships carry over", async () => {
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO owner_identities (id,issuer,subject,verified_email,email_key,active,created_at,updated_at)
        VALUES ('owner_access','https://team.cloudflareaccess.com','access-uuid','owner@example.test','owner@example.test',1,'now','now')`),
      env.DB.prepare(`INSERT INTO owner_memberships (id,identity_id,business_id,membership_kind,active,grant_revision,created_at,updated_at)
        VALUES ('m1','owner_access','b','owner',1,1,'now','now')`),
    ]);
    await askCode("owner@example.test");
    const cookie = sessionCookie(await verify("owner@example.test", lastCode()));
    const discovery = await app.request("/owner/discovery", { headers: { cookie } }, env);
    expect(discovery.status).toBe(200);
    expect((await app.request("/owner/businesses/b/plan-usage", { headers: { cookie } }, env)).status).toBe(200);
    expect((await app.request("/owner/businesses/other/plan-usage", { headers: { cookie } }, env)).status).toBe(403);
  });

  it("expires a code after 10 minutes and after 5 wrong tries, and limits sends to one a minute and five an hour", async () => {
    await invite("owner@example.test");
    const start = new Date("2026-12-14T10:00:00.000Z");
    const at = (minutes: number) => new Date(start.getTime() + minutes * 60_000);
    expect((await requestSignInCode(env, { emailKey: "owner@example.test", locale: "en", now: start })).status).toBe("sent");
    expect(await checkSignInCode(env.DB, { emailKey: "owner@example.test", code: lastCode(), now: at(10) })).toEqual({ status: "expired" });

    expect(await requestSignInCode(env, { emailKey: "owner@example.test", locale: "en", now: at(0.5) })).toEqual({ status: "too_soon", retryAfterSeconds: 30 });
    expect((await requestSignInCode(env, { emailKey: "owner@example.test", locale: "en", now: at(11) })).status).toBe("sent");
    const code = lastCode();
    const wrong = code === "000000" ? "999999" : "000000";
    for (let tries = 4; tries >= 1; tries -= 1) {
      expect(await checkSignInCode(env.DB, { emailKey: "owner@example.test", code: wrong, now: at(12) })).toEqual({ status: "wrong", triesLeft: tries });
    }
    expect(await checkSignInCode(env.DB, { emailKey: "owner@example.test", code: wrong, now: at(12) })).toEqual({ status: "expired" });
    expect(await checkSignInCode(env.DB, { emailKey: "owner@example.test", code, now: at(12) })).toEqual({ status: "expired" });

    for (const minute of [13, 15, 17]) expect((await requestSignInCode(env, { emailKey: "owner@example.test", locale: "en", now: at(minute) })).status).toBe("sent");
    expect(await requestSignInCode(env, { emailKey: "owner@example.test", locale: "en", now: at(19) })).toEqual({ status: "hour_limit", retryAfterSeconds: 3600 - 19 * 60 });
    expect((await requestSignInCode(env, { emailKey: "owner@example.test", locale: "en", now: at(60) })).status).toBe("sent");
    expect(sent).toHaveLength(6);
  });

  it("keeps a session 30 days from last use, writing only when under 15 days are left", async () => {
    await invite("owner@example.test");
    const start = new Date("2026-12-14T10:00:00.000Z");
    const day = (days: number) => new Date(start.getTime() + days * 86_400_000);
    await requestSignInCode(env, { emailKey: "owner@example.test", locale: "en", now: start });
    const signedIn = await checkSignInCode(env.DB, { emailKey: "owner@example.test", code: lastCode(), now: start });
    if (signedIn.status !== "signed_in") throw new Error("not signed in");
    const token = signedIn.sessionToken;
    const expiry = async () => (await env.DB.prepare("SELECT expires_at FROM owner_sessions").first<{ expires_at: string }>())!.expires_at;
    expect(await expiry()).toBe(day(30).toISOString());
    expect(await ownerSessionClaims(env.DB, token, day(10))).toMatchObject({ emailKey: "owner@example.test" });
    expect(await expiry()).toBe(day(30).toISOString()); // 20 days left: no write
    expect(await ownerSessionClaims(env.DB, token, day(20))).not.toBeNull();
    expect(await expiry()).toBe(day(50).toISOString()); // 10 days left: renewed to 30 from now
    expect(await ownerSessionClaims(env.DB, token, day(45))).not.toBeNull();
    expect(await expiry()).toBe(day(75).toISOString());
    expect(await ownerSessionClaims(env.DB, token, day(106))).toBeNull(); // unused for 31 days
    expect(await expiry()).toBe(day(75).toISOString());
  });

  it("holds a network address that asks too often, and answers 503 when mail is not set up", async () => {
    env.OWNER_SIGN_IN_IP_LIMITER = { limit: async () => ({ success: false }) } as unknown as RateLimit;
    expect((await askCode("owner@example.test")).status).toBe(429);
    expect((await verify("owner@example.test", "123456")).status).toBe(429);
    delete env.OWNER_SIGN_IN_IP_LIMITER;
    await invite("owner@example.test");
    delete env.RESEND_API_KEY;
    const response = await askCode("owner@example.test");
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "sign_in_email_unavailable" });
    expect((await askCode("not-an-email")).status).toBe(422);
  });

  it("lets a phone locked in cashier mode sign in again", async () => {
    const response = await app.request("/owner/sign-in/code", { method: "POST", headers: { ...json, cookie: "nextap_counter=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }, body: JSON.stringify({ email: "x@example.test" }) }, env);
    expect(response.status).toBe(200);
  });
});
