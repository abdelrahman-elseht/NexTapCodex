// Covers the owner invite screen getting stuck: after an invite the owner's access revision moves on, so the
// response must carry the new fence, a stale fence must say "stale_revision" (so the app refreshes and retries),
// and missing email setup must fail as "delivery unavailable" without writing an invitation.
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../../../workers/phase1-foundation/src/index";
import type { Env } from "../../../../workers/phase1-foundation/src/env";

const migrations = resolve("infra/cloudflare/d1/migrations");
const owner = { "content-type": "application/json", "x-local-test-owner": "owner-subject",
  "x-local-test-owner-email": "Owner@example.test", "x-owner-service-revision": "2" };

describe("owner collaborator invitations keep working after the first invite", () => {
  let miniflare: Miniflare;
  let env: Env;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "owner-invite-fences" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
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
      INVITATION_TOKEN_ENCRYPTION_KEY: "local-token-key", OWNER_INVITATION_URL_TEMPLATE: "https://owner.example/invite/{{token}}",
      RESEND_API_KEY: "re_test", RESEND_FROM: "NexTap <noreply@example.test>" };
    await DB.batch([
      DB.prepare("INSERT INTO businesses(id,name,created_at,updated_at) VALUES('b','Business','now','now')"),
      DB.prepare("INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at) VALUES('oi','https://owner.cloudflareaccess.com','owner-subject','Owner@example.test','Owner@example.test','now','now')"),
      DB.prepare("INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES('om','oi','b','owner',3,'now','now')"),
      DB.prepare("INSERT INTO owner_business_grant_state(business_id,revision,updated_at) VALUES('b',1,'now')"),
      DB.prepare("INSERT INTO owner_service_settings(business_id,enabled,grant_revision,updated_at) VALUES('b',1,2,'now')"),
    ]);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ id: "email-1" }), { status: 200, headers: { "content-type": "application/json" } })));
  });

  afterEach(async () => { vi.unstubAllGlobals(); await miniflare?.dispose(); });

  const invite = (grantRevision: string, expected: string, key: string, email: string) => app.request("/owner/businesses/b/collaborator-invitations", {
    method: "POST", headers: { ...owner, "x-owner-grant-revision": grantRevision, "x-expected-grant-revision": expected, "idempotency-key": key },
    body: JSON.stringify({ email }) }, env);

  it("hands back the new access revision so the next invite and the list reload both work", async () => {
    const first = await invite("3", "1", "invite-1", "one@example.test");
    expect(first.status).toBe(201);
    expect(await first.json()).toMatchObject({ deliveryStatus: "sent" });
    const current = await env.DB.prepare("SELECT grant_revision FROM owner_memberships WHERE id='om'").first<{ grant_revision: number }>();
    expect(Number(first.headers.get("x-owner-grant-revision"))).toBe(current?.grant_revision);
    const businessRevision = await env.DB.prepare("SELECT revision FROM owner_business_grant_state WHERE business_id='b'").first<{ revision: number }>();
    expect(Number(first.headers.get("x-owner-business-grant-revision"))).toBe(businessRevision?.revision);

    const list = await app.request("/owner/businesses/b/collaborators", { headers: { ...owner, "x-owner-grant-revision": first.headers.get("x-owner-grant-revision")! } }, env);
    expect(list.status).toBe(200);
    expect((await list.json() as { invitations: unknown[] }).invitations).toHaveLength(1);

    const second = await invite(first.headers.get("x-owner-grant-revision")!, first.headers.get("x-owner-business-grant-revision")!, "invite-2", "two@example.test");
    expect(second.status).toBe(201);
  });

  it("sends the business revision people changes are checked against, even after it drifts from the owner's own", async () => {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO business_pages(id,business_id,title,slug,language,created_at,updated_at) VALUES('p','b','Page','page','en','now','now')"),
      env.DB.prepare("INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at) VALUES('si','https://owner.cloudflareaccess.com','staff-subject','Staff@example.test','Staff@example.test','now','now')"),
      env.DB.prepare("INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES('sm','si','b','staff',1,'now','now')"),
      env.DB.prepare("INSERT INTO owner_page_assignment_state(page_id,revision,updated_at) VALUES('p',4,'now')"),
      env.DB.prepare("INSERT INTO owner_page_module_assignments(page_id,module_id,assigned,revision,updated_at) VALUES('p','profile',1,5,'now')"),
    ]);
    const list = await app.request("/owner/businesses/b/collaborators", { headers: { ...owner, "x-owner-grant-revision": "3" } }, env);
    const grant = await app.request("/owner/businesses/b/collaborators/sm/grants", { method: "PUT",
      headers: { ...owner, "x-owner-grant-revision": "3", "x-expected-grant-revision": list.headers.get("x-owner-business-grant-revision")!, "idempotency-key": "grant-1" },
      body: JSON.stringify({ pageId: "p", expectedMembershipRevision: 1, capabilities: ["page:read"] }) }, env);
    expect(grant.status).toBe(200);
    // The owner's own revision did not move but the business one did; the app must send the business one next.
    expect(grant.headers.get("x-owner-grant-revision")).toBe("3");
    expect(grant.headers.get("x-owner-business-grant-revision")).toBe("2");
    const next = await invite("3", grant.headers.get("x-owner-business-grant-revision")!, "invite-after-grant", "two@example.test");
    expect(next.status).toBe(201);
  });

  it("gives a collaborator loyalty stamps only together with page editing (owner, Dec 19)", async () => {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO business_pages(id,business_id,title,slug,language,created_at,updated_at) VALUES('p','b','Page','page','en','now','now')"),
      env.DB.prepare("INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at) VALUES('si','https://owner.cloudflareaccess.com','staff-subject','Staff@example.test','Staff@example.test','now','now')"),
      env.DB.prepare("INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES('sm','si','b','staff',1,'now','now')"),
      env.DB.prepare("INSERT INTO owner_page_assignment_state(page_id,revision,updated_at) VALUES('p',4,'now')"),
      env.DB.prepare("INSERT INTO owner_page_module_assignments(page_id,module_id,assigned,revision,updated_at) VALUES('p','profile',1,5,'now')"),
    ]);
    const grants = (key: string, capabilities: string[]) => app.request("/owner/businesses/b/collaborators/sm/grants", { method: "PUT",
      headers: { ...owner, "x-owner-grant-revision": "3", "x-expected-grant-revision": "1", "idempotency-key": key },
      body: JSON.stringify({ pageId: "p", expectedMembershipRevision: 1, capabilities }) }, env);
    const refused = await grants("grant-no-edit", ["page:read", "loyalty:manage"]);
    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({ error: "page_edit_required" });
    const given = await grants("grant-loyalty", ["page:read", "page:edit", "loyalty:manage"]);
    expect(given.status).toBe(200);
    expect(await given.json()).toMatchObject({ capabilities: ["loyalty:manage", "page:edit", "page:read"] });
    expect(await env.DB.prepare("SELECT active FROM owner_page_grants WHERE membership_id='sm' AND page_id='p' AND capability='loyalty:manage'").first("active")).toBe(1);
  });

  it("answers an old access revision with stale_revision, not forbidden, so the app refreshes and retries", async () => {
    expect((await invite("3", "1", "invite-1", "one@example.test")).status).toBe(201);
    const stale = await app.request("/owner/businesses/b/collaborators", { headers: { ...owner, "x-owner-grant-revision": "3" } }, env);
    expect(stale.status).toBe(403);
    expect(await stale.json()).toEqual({ error: "stale_revision" });
    const stranger = await app.request("/owner/businesses/b/collaborators", { headers: { ...owner, "x-local-test-owner": "someone-else", "x-owner-grant-revision": "3" } }, env);
    expect(stranger.status).toBe(403);
    expect(await stranger.json()).toEqual({ error: "forbidden" });
  });

  it("keeps the invite and says the email wasn't sent when the email key is missing, with fresh fences", async () => {
    delete env.RESEND_API_KEY;
    const response = await invite("3", "1", "invite-1", "one@example.test");
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: "delivery_unavailable" });
    expect(await env.DB.prepare("SELECT COUNT(*) AS count FROM owner_invitations WHERE business_id='b'").first()).toEqual({ count: 1 });
    const list = await app.request("/owner/businesses/b/collaborators", { headers: { ...owner, "x-owner-grant-revision": response.headers.get("x-owner-grant-revision")! } }, env);
    expect(list.status).toBe(200);
  });

  it("says email isn't set up, and saves nothing, when the invite link settings are missing", async () => {
    delete env.OWNER_INVITATION_URL_TEMPLATE;
    const response = await invite("3", "1", "invite-1", "one@example.test");
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "invitation_delivery_unavailable" });
    expect(await env.DB.prepare("SELECT COUNT(*) AS count FROM owner_invitations WHERE business_id='b'").first()).toEqual({ count: 0 });
  });
});
