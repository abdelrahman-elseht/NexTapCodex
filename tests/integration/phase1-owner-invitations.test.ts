import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { reissueOwnerRecoveryInvitation } from "../../workers/phase1-foundation/src/security/invitations";

const migrations = resolve("infra/cloudflare/d1/migrations");
const headers = { "content-type": "application/json", "x-local-test-staff": "admin", "idempotency-key": "invite-1", "x-expected-grant-revision": "1" };

describe("owner invitation administration routes", () => {
  let miniflare: Miniflare;
  let env: Env;
  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "owner-invitations" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"] }));
    const DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) if (!/^PRAGMA\s+foreign_keys\s*=/i.test(statement)) await DB.prepare(statement).run();
    }
    await DB.batch([
      DB.prepare("INSERT INTO businesses (id,name,created_at,updated_at) VALUES ('b','B','now','now')"),
      DB.prepare("INSERT INTO staff_identities(subject,role,active,created_at,updated_at) VALUES ('admin','administrator',1,'now','now')"),
      DB.prepare("INSERT INTO staff_business_grants(subject,business_id,granted_by,created_at) VALUES ('admin','b','admin','now')"),
      DB.prepare("INSERT INTO owner_business_grant_state(business_id,revision,updated_at) VALUES ('b',1,'now')"),
    ]);
    env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"], PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"], LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"], ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"],
      INVITATION_TOKEN_ENCRYPTION_KEY: "local-token-key", OWNER_INVITATION_URL_TEMPLATE: "https://owner.example/invite/{{token}}", RESEND_API_KEY: "re_test", RESEND_FROM: "NexTap <noreply@example.test>" };
  });
  afterEach(async () => { vi.restoreAllMocks(); await miniflare?.dispose(); });

  it("commits an encrypted outbox and sends after the mutation", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ id: "msg-1" }), { status: 200, headers: { "content-type": "application/json" } })));
    const response = await app.request("/admin/businesses/b/owner-invitations", { method: "POST", headers, body: JSON.stringify({ email: "owner@example.test" }) }, env);
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ deliveryStatus: "sent" });
    await expect(env.DB.prepare("SELECT encrypted_envelope,status FROM invitation_delivery_outbox").first()).resolves.toMatchObject({ status: "sent" });
    await expect(env.DB.prepare("SELECT response_json FROM operation_receipts").first<{ response_json: string }>()).resolves.not.toMatchObject({ response_json: expect.stringContaining("token") });
  });

  it("keeps the committed invitation when Resend fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("down", { status: 503 })));
    const response = await app.request("/admin/businesses/b/owner-invitations", { method: "POST", headers: { ...headers, "idempotency-key": "invite-2" }, body: JSON.stringify({ email: "owner@example.test" }) }, env);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual(expect.objectContaining({ error: "delivery_unavailable" }));
    await expect(env.DB.prepare("SELECT count(*) AS count FROM owner_invitations").first()).resolves.toMatchObject({ count: 1 });
    await expect(env.DB.prepare("SELECT status FROM invitation_delivery_outbox").first()).resolves.toMatchObject({ status: "failed" });
  });

  it("resends by revoking the pending token, creating one outbox event, and replaying safely", async () => {
    const log = vi.spyOn(console, "log");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "msg-resend" }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    const first = await app.request("/admin/businesses/b/owner-invitations", { method: "POST", headers, body: JSON.stringify({ email: "owner@example.test" }) }, env);
    const issued = await first.json() as { invitationId: string };
    const resendHeaders = { ...headers, "idempotency-key": "resend-1", "x-expected-grant-revision": "2" };
    const resendPath = `/admin/businesses/b/owner-invitations/${issued.invitationId}/resend`;
    const resent = await app.request(resendPath, { method: "POST", headers: resendHeaders }, env);
    expect(resent.status).toBe(201);
    const safe = await resent.json() as Record<string, unknown>;
    expect(safe).toMatchObject({ deliveryStatus: "sent", grantRevision: 3 });
    expect(safe).not.toHaveProperty("token");
    expect(JSON.stringify(safe)).not.toMatch(/https:\/\/owner\.example\/invite|token/i);
    const replay = await app.request(resendPath, { method: "POST", headers: resendHeaders }, env);
    expect(replay.status).toBe(200);
    expect(await replay.json()).toMatchObject({ invitationId: safe.invitationId, deliveryStatus: "sent" });
    await expect(env.DB.prepare("SELECT revoked_at FROM owner_invitations WHERE token_digest=?").bind(issued.invitationId).first()).resolves.toMatchObject({ revoked_at: expect.any(String) });
    await expect(env.DB.prepare("SELECT count(*) AS count FROM invitation_delivery_outbox").first()).resolves.toMatchObject({ count: 2 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(log.mock.calls.flat().join(" ")).not.toMatch(/owner\.example|encrypted_envelope|invitationId|token/i);
  });

  it("rejects changed idempotency fingerprints and denies a staff member outside the business grant", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ id: "msg" }), { status: 200 })));
    const first = await app.request("/admin/businesses/b/owner-invitations", { method: "POST", headers, body: JSON.stringify({ email: "owner@example.test" }) }, env);
    expect(first.status).toBe(201);
    const conflict = await app.request("/admin/businesses/b/owner-invitations", { method: "POST", headers: { ...headers, "x-expected-grant-revision": "2" }, body: JSON.stringify({ email: "different@example.test" }) }, env);
    expect(conflict.status).toBe(409);
    await env.DB.prepare("INSERT INTO businesses (id,name,created_at,updated_at) VALUES ('other','Other','now','now')").run();
    await env.DB.prepare("INSERT INTO owner_business_grant_state(business_id,revision,updated_at) VALUES ('other',1,'now')").run();
    await env.DB.prepare("INSERT INTO staff_identities(subject,role,active,created_at,updated_at) VALUES ('outsider','editor',1,'now','now')").run();
    const denied = await app.request("/admin/businesses/other/owner-invitations", { method: "POST", headers: { ...headers, "x-local-test-staff": "outsider", "idempotency-key": "outside" }, body: JSON.stringify({ email: "owner@example.test" }) }, env);
    expect(denied.status).toBe(403);
    expect(await denied.json()).toMatchObject({ error: "forbidden" });
  });

  it("returns delivery status without exposing the token or envelope", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ id: "msg-status" }), { status: 200 })));
    const created = await app.request("/admin/businesses/b/owner-invitations", { method: "POST", headers, body: JSON.stringify({ email: "owner@example.test" }) }, env);
    const { invitationId } = await created.json() as { invitationId: string };
    const status = await app.request(`/admin/businesses/b/owner-invitations/${invitationId}/delivery`, { headers }, env);
    expect(status.status).toBe(200);
    const payload = await status.text();
    expect(payload).toContain('"status":"sent"');
    expect(payload).not.toMatch(/token|owner\.example|encrypted_envelope/i);
  });

  it("reissues recovery only with verified-email attestation and the expected grant revisions", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ id: "msg-recovery" }), { status: 200 })));
    await env.DB.batch([
      env.DB.prepare("INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,active,created_at,updated_at) VALUES ('old-owner','https://issuer.example','old-subject','old@example.test','old@example.test',1,'now','now')"),
      env.DB.prepare("INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,active,grant_revision,created_at,updated_at) VALUES ('old-membership','old-owner','b','owner',1,1,'now','now')"),
    ]);
    const body = { identityId: "old-owner", email: "new-owner@example.test", replacementEmailVerified: true, expectedGrantRevisions: { b: 1 } };
    const response = await app.request("/admin/businesses/b/owner-recovery", { method: "POST", headers: { ...headers, "idempotency-key": "recovery-1" }, body: JSON.stringify(body) }, env);
    expect(response.status).toBe(201);
    const result = await response.json() as Record<string, unknown>;
    expect(result).toMatchObject({ grantRevision: 2, deliveryStatus: "sent" });
    expect(result).not.toHaveProperty("token");
    expect(JSON.stringify(result)).not.toMatch(/https:\/\/owner\.example\/invite|token/i);
    await expect(env.DB.prepare("SELECT active FROM owner_identities WHERE id='old-owner'").first()).resolves.toMatchObject({ active: 0 });
    await expect(env.DB.prepare("SELECT invited_email,revoked_at FROM owner_invitations").first()).resolves.toMatchObject({ invited_email: "new-owner@example.test", revoked_at: null });
    const invalidAttestation = await app.request("/admin/businesses/b/owner-recovery", { method: "POST", headers: { ...headers, "idempotency-key": "recovery-2", "x-expected-grant-revision": "2" }, body: JSON.stringify({ ...body, replacementEmailVerified: false, expectedGrantRevisions: { b: 2 } }) }, env);
    expect(invalidAttestation.status).toBe(404);
    await env.DB.prepare("DELETE FROM staff_business_grants WHERE subject='admin' AND business_id='b'").run();
    const replayDenied = await app.request("/admin/businesses/b/owner-recovery", { method: "POST", headers: { ...headers, "idempotency-key": "recovery-1" }, body: JSON.stringify(body) }, env);
    expect(replayDenied.status).toBe(403);
  });

  it("does not revoke invitations or bump revisions for inactive historical memberships", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ id: "msg-recovery-scoped" }), { status: 200 })));
    await env.DB.batch([
      env.DB.prepare("INSERT INTO businesses (id,name,created_at,updated_at) VALUES ('historical','Historical','now','now')"),
      env.DB.prepare("INSERT INTO owner_business_grant_state(business_id,revision,updated_at) VALUES ('historical',7,'now')"),
      env.DB.prepare("INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,active,created_at,updated_at) VALUES ('old-owner','https://issuer.example','old-subject','old@example.test','old@example.test',1,'now','now')"),
      env.DB.prepare("INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,active,grant_revision,created_at,updated_at) VALUES ('old-active','old-owner','b','owner',1,1,'now','now')"),
      env.DB.prepare("INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,active,grant_revision,created_at,updated_at) VALUES ('old-historical','old-owner','historical','owner',0,3,'now','now')"),
      env.DB.prepare(`INSERT INTO owner_invitations(token_digest,business_id,invited_email,invited_email_key,membership_kind,created_by,created_at,expires_at)
        VALUES (?, 'historical', 'pending@example.test', 'pending@example.test', 'owner', 'admin', 'now', '2099-01-01T00:00:00.000Z')`).bind("c".repeat(64)),
    ]);

    const response = await app.request("/admin/businesses/b/owner-recovery", {
      method: "POST",
      headers: { ...headers, "idempotency-key": "recovery-scoped" },
      body: JSON.stringify({ identityId: "old-owner", email: "new-owner@example.test", replacementEmailVerified: true, expectedGrantRevisions: { b: 1 } }),
    }, env);

    expect(response.status).toBe(201);
    await expect(env.DB.prepare("SELECT revoked_at FROM owner_invitations WHERE token_digest=?").bind("c".repeat(64)).first()).resolves.toMatchObject({ revoked_at: null });
    await expect(env.DB.prepare("SELECT revision FROM owner_business_grant_state WHERE business_id='historical'").first()).resolves.toMatchObject({ revision: 7 });
  });

  it("rolls back all recovery changes when a grant revision goes stale during delivery preparation", async () => {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO businesses (id,name,created_at,updated_at) VALUES ('b2','B2','now','now')"),
      env.DB.prepare("INSERT INTO owner_business_grant_state(business_id,revision,updated_at) VALUES ('b2',1,'now')"),
      env.DB.prepare("INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,active,created_at,updated_at) VALUES ('old-owner','https://issuer.example','old-subject','old@example.test','old@example.test',1,'now','now')"),
      env.DB.prepare("INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,active,grant_revision,created_at,updated_at) VALUES ('old-b','old-owner','b','owner',1,1,'now','now')"),
      env.DB.prepare("INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,active,grant_revision,created_at,updated_at) VALUES ('old-b2','old-owner','b2','owner',1,1,'now','now')"),
    ]);
    const before = await Promise.all([
      env.DB.prepare("SELECT count(*) AS count FROM owner_invitations").first<{ count: number }>(),
      env.DB.prepare("SELECT count(*) AS count FROM operation_receipts").first<{ count: number }>(),
      env.DB.prepare("SELECT count(*) AS count FROM audit_events").first<{ count: number }>(),
      env.DB.prepare("SELECT count(*) AS count FROM invitation_delivery_outbox").first<{ count: number }>(),
    ]);
    const result = reissueOwnerRecoveryInvitation(env.DB, {
      actorId: "admin", oldIdentityId: "old-owner", targetBusinessId: "b", replacementEmail: "new@example.test", replacementEmailVerified: true,
      expectedGrantRevisions: { b: 1, b2: 1 }, operationId: "stale-recovery", idempotencyKey: "stale-recovery", requestFingerprint: "a".repeat(64),
      prepareDelivery: async () => {
        await env.DB.prepare("UPDATE owner_business_grant_state SET revision=revision+1 WHERE business_id='b2'").run();
        return { eventId: "stale-event", statement: env.DB.prepare("SELECT 1") };
      },
    });
    await expect(result).rejects.toThrow();
    await expect(env.DB.prepare("SELECT active FROM owner_identities WHERE id='old-owner'").first()).resolves.toMatchObject({ active: 1 });
    await expect(env.DB.prepare("SELECT active FROM owner_memberships WHERE id='old-b'").first()).resolves.toMatchObject({ active: 1 });
    await expect(env.DB.prepare("SELECT revision FROM owner_business_grant_state WHERE business_id='b'").first()).resolves.toMatchObject({ revision: 1 });
    await expect(env.DB.prepare("SELECT count(*) AS count FROM owner_invitations").first()).resolves.toEqual(before[0]);
    await expect(env.DB.prepare("SELECT count(*) AS count FROM operation_receipts").first()).resolves.toEqual(before[1]);
    await expect(env.DB.prepare("SELECT count(*) AS count FROM audit_events").first()).resolves.toEqual(before[2]);
    await expect(env.DB.prepare("SELECT count(*) AS count FROM invitation_delivery_outbox").first()).resolves.toEqual(before[3]);
    await expect(env.DB.prepare("SELECT count(*) AS count FROM owner_invitations WHERE token_digest IS NULL OR length(token_digest) != 64").first()).resolves.toMatchObject({ count: 0 });
  });

  it("aborts recovery when a membership is added after the pre-read set", async () => {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO businesses (id,name,created_at,updated_at) VALUES ('b2','B2','now','now')"),
      env.DB.prepare("INSERT INTO businesses (id,name,created_at,updated_at) VALUES ('b3','B3','now','now')"),
      env.DB.prepare("INSERT INTO owner_business_grant_state(business_id,revision,updated_at) VALUES ('b2',1,'now')"),
      env.DB.prepare("INSERT INTO owner_business_grant_state(business_id,revision,updated_at) VALUES ('b3',1,'now')"),
      env.DB.prepare("INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,active,created_at,updated_at) VALUES ('old-owner','https://issuer.example','old-subject','old@example.test','old@example.test',1,'now','now')"),
      env.DB.prepare("INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,active,grant_revision,created_at,updated_at) VALUES ('old-b','old-owner','b','owner',1,1,'now','now')"),
      env.DB.prepare("INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,active,grant_revision,created_at,updated_at) VALUES ('old-b2','old-owner','b2','owner',1,1,'now','now')"),
    ]);
    const before = await Promise.all([
      env.DB.prepare("SELECT count(*) AS count FROM owner_invitations").first<{ count: number }>(),
      env.DB.prepare("SELECT count(*) AS count FROM operation_receipts").first<{ count: number }>(),
      env.DB.prepare("SELECT count(*) AS count FROM audit_events").first<{ count: number }>(),
      env.DB.prepare("SELECT count(*) AS count FROM invitation_delivery_outbox").first<{ count: number }>(),
    ]);
    const result = reissueOwnerRecoveryInvitation(env.DB, {
      actorId: "admin", oldIdentityId: "old-owner", targetBusinessId: "b", replacementEmail: "new@example.test", replacementEmailVerified: true,
      expectedGrantRevisions: { b: 1, b2: 1 }, operationId: "membership-race", idempotencyKey: "membership-race", requestFingerprint: "b".repeat(64),
      prepareDelivery: async () => {
        await env.DB.prepare("INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,active,grant_revision,created_at,updated_at) VALUES ('old-b3','old-owner','b3','owner',1,1,'now','now')").run();
        return { eventId: "membership-race-event", statement: env.DB.prepare("SELECT 1") };
      },
    });
    await expect(result).rejects.toThrow();
    await expect(env.DB.prepare("SELECT active FROM owner_identities WHERE id='old-owner'").first()).resolves.toMatchObject({ active: 1 });
    await expect(env.DB.prepare("SELECT active FROM owner_memberships WHERE id='old-b'").first()).resolves.toMatchObject({ active: 1 });
    await expect(env.DB.prepare("SELECT active FROM owner_memberships WHERE id='old-b3'").first()).resolves.toMatchObject({ active: 1 });
    await expect(env.DB.prepare("SELECT revision FROM owner_business_grant_state WHERE business_id='b'").first()).resolves.toMatchObject({ revision: 1 });
    await expect(env.DB.prepare("SELECT count(*) AS count FROM owner_invitations").first()).resolves.toEqual(before[0]);
    await expect(env.DB.prepare("SELECT count(*) AS count FROM operation_receipts").first()).resolves.toEqual(before[1]);
    await expect(env.DB.prepare("SELECT count(*) AS count FROM audit_events").first()).resolves.toEqual(before[2]);
    await expect(env.DB.prepare("SELECT count(*) AS count FROM invitation_delivery_outbox").first()).resolves.toEqual(before[3]);
    await expect(env.DB.prepare("SELECT count(*) AS count FROM owner_invitations WHERE token_digest IS NULL OR length(token_digest) != 64").first()).resolves.toMatchObject({ count: 0 });
  });
});
