import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../../../workers/phase1-foundation/src/index";
import type { Env } from "../../../../workers/phase1-foundation/src/env";

const migrations = resolve("infra/cloudflare/d1/migrations");
const demoFixture = resolve("tests/fixtures/phase2/owner-demo.sql");
const demoHeaders = { "x-local-test-owner": "attacker-selected-subject", "x-local-test-owner-email": "attacker@example.test" };
const revisionHeaders = { "x-owner-grant-revision": "1", "x-owner-service-revision": "1",
  "x-owner-assignment-revision": "1", "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" };

describe("isolated local owner demo authentication", () => {
  let miniflare: Miniflare;
  let env: Env;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "nextap-owner-demo" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"],
      kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    const DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    const seed = (await readFile(demoFixture, "utf8")).replace(/^\s*--.*$/gm, "");
    for (const statement of seed.split(";").map((part) => part.trim()).filter(Boolean)) await DB.prepare(statement).run();
    env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"],
      PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
      ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"] };
  });

  afterEach(async () => miniflare?.dispose());

  it("keeps the demo path off by default", async () => {
    const response = await app.request("/owner/discovery", {}, env);
    expect(response.status).toBe(401);
    expect(env.LOCAL_OWNER_DEMO).toBeUndefined();
    env.OWNER_ACCESS_ISSUER = "https://owner-demo.cloudflareaccess.com";
    const disabledDemo = await app.request("/owner/discovery", { headers: {
      "x-local-test-owner": "nextap-local-owner-demo", "x-local-test-owner-email": "owner-demo@example.test",
    } }, env);
    expect(disabledDemo.status).toBe(503);
  });

  it("rejects demo configuration outside local or with a non-isolated binding marker", async () => {
    Object.assign(env, demoConfig());
    env.APP_ENV = "production";
    expect((await app.request("/owner/discovery", {}, env)).status).toBe(503);
    env.APP_ENV = "local";
    env.LOCAL_OWNER_DEMO_PERSIST_DIRECTORY = ".wrangler/default";
    const response = await app.request("/owner/discovery", {}, env);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "local_owner_demo_unavailable" });
  });

  it("uses only the seeded fixed principal and exposes a demo marker", async () => {
    Object.assign(env, demoConfig());
    const response = await app.request("/owner/discovery", { headers: demoHeaders }, env);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ isLocalDemoOwner: true, email: "owner-demo@example.test", displayName: null, businesses: [{ businessId: "owner-demo-business",
      name: "Local owner demo", membershipKind: "owner", pages: [{ pageId: "owner-demo-page", pageKind: "main",
        title: "Demo Profile", slug: "local-owner-demo", url: "/local/live/b/local-owner-demo", operatesInStore: true }] }] });
    const identity = await env.DB.prepare("SELECT issuer,subject,verified_email FROM owner_identities WHERE id='owner-demo-fixed-identity'")
      .first();
    expect(identity).toEqual({ issuer: "https://owner-demo.cloudflareaccess.com", subject: "nextap-local-owner-demo",
      verified_email: "owner-demo@example.test" });
    await expect(env.DB.prepare("SELECT membership_kind FROM owner_memberships WHERE id='owner-demo-fixed-membership'").first())
      .resolves.toMatchObject({ membership_kind: "owner" });
  });

  it("rejects invitation redemption in demo mode before resolving claims and leaves a valid invite untouched", async () => {
    Object.assign(env, demoConfig());
    const digest = "d".repeat(64);
    await env.DB.prepare(`INSERT INTO owner_invitations(token_digest,business_id,invited_email,invited_email_key,membership_kind,created_by,created_at,expires_at)
      VALUES (?, 'owner-demo-business', 'invitee@example.test', 'invitee@example.test', 'owner', 'admin', 'now', '2099-01-01T00:00:00.000Z')`)
      .bind(digest).run();
    const response = await app.request("/owner/invitations/redeem", { method: "POST", headers: {
      "content-type": "application/json", ...demoHeaders,
    }, body: JSON.stringify({ token: "this-is-a-valid-pending-invitation-token" }) }, env);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "local_owner_demo_unavailable" });
    await expect(env.DB.prepare("SELECT redeemed_at, redeemed_by_identity_id FROM owner_invitations WHERE token_digest=?")
      .bind(digest).first()).resolves.toEqual({ redeemed_at: null, redeemed_by_identity_id: null });
    await expect(env.DB.prepare("SELECT COUNT(*) AS count FROM owner_identities WHERE subject='attacker-selected-subject'").first())
      .resolves.toMatchObject({ count: 0 });
  });

  it("denies selecting another email identity, business, page, or role", async () => {
    Object.assign(env, demoConfig());
    await env.DB.batch([
      env.DB.prepare("INSERT INTO businesses(id,name,created_at,updated_at) VALUES('attacker-business','Attacker','now','now')"),
      env.DB.prepare("INSERT INTO business_pages(id,business_id,title,slug,language,created_at,updated_at) VALUES('attacker-page','attacker-business','Attacker','attacker','en','now','now')"),
      env.DB.prepare("INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at) VALUES('attacker','https://owner-demo.cloudflareaccess.com','attacker-selected-subject','attacker@example.test','attacker@example.test','now','now')"),
      env.DB.prepare("INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,created_at,updated_at) VALUES('attacker-membership','attacker','attacker-business','staff','now','now')"),
      env.DB.prepare("INSERT INTO owner_service_settings(business_id,enabled,grant_revision,updated_at) VALUES('attacker-business',1,1,'now')"),
      env.DB.prepare("INSERT INTO owner_page_assignment_state(page_id,revision,updated_at) VALUES('attacker-page',1,'now')"),
    ]);
    const otherBusiness = await app.request("/owner/businesses/attacker-business/pages/attacker-page/draft",
      { headers: { ...demoHeaders, ...revisionHeaders } }, env);
    expect(otherBusiness.status).toBe(403);
    const otherPage = await app.request("/owner/businesses/owner-demo-business/pages/attacker-page/draft",
      { headers: { ...demoHeaders, ...revisionHeaders } }, env);
    expect(otherPage.status).toBe(403);
    const attemptedRoleSelection = await app.request("/owner/businesses/owner-demo-business/collaborator-invitations", {
      method: "POST", headers: { ...demoHeaders, ...revisionHeaders, "content-type": "application/json",
        "x-expected-grant-revision": "1", "idempotency-key": "demo-role-selection" },
      body: JSON.stringify({ email: "attacker@example.test", membershipKind: "owner" }),
    }, env);
    expect(attemptedRoleSelection.status).toBe(400);
    expect(await env.DB.prepare("SELECT COUNT(*) AS count FROM owner_invitations WHERE business_id='owner-demo-business'").first())
      .toMatchObject({ count: 0 });
    const fixedPage = await app.request("/owner/businesses/owner-demo-business/pages/owner-demo-page/draft",
      { headers: { ...demoHeaders, ...revisionHeaders } }, env);
    expect(fixedPage.status).toBe(200);
    const discovery = await (await app.request("/owner/discovery", { headers: demoHeaders }, env)).json() as { businesses: unknown[] };
    expect(discovery.businesses).toHaveLength(1);
  });
});

function demoConfig(): Pick<Env, "LOCAL_OWNER_DEMO" | "LOCAL_OWNER_DEMO_DATABASE_NAME" | "LOCAL_OWNER_DEMO_PERSIST_DIRECTORY"> {
  return { LOCAL_OWNER_DEMO: "1", LOCAL_OWNER_DEMO_DATABASE_NAME: "nextap-owner-demo",
    LOCAL_OWNER_DEMO_PERSIST_DIRECTORY: ".wrangler/owner-demo" };
}
