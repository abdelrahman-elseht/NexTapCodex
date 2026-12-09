import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import type { D1Database } from "@cloudflare/workers-types";
import { authorizeOwnerPage } from "../../workers/phase1-foundation/src/security/authorization";
import { digestOwnerInvitationToken, issueOwnerInvitation, redeemOwnerInvitation, revokeOwnerMembership } from "../../workers/phase1-foundation/src/security/invitations";
import type { OwnerActor } from "../../workers/phase1-foundation/src/env";

const migrationsDirectory = resolve("infra/cloudflare/d1/migrations");
const actor: OwnerActor = {
  identityId: "owner-identity", issuer: "https://owner.cloudflareaccess.com", subject: "owner-subject", email: "Owner@Example.com",
};
const claims = {
  issuer: actor.issuer, subject: actor.subject, email: actor.email, emailKey: "Owner@example.com",
};
const expected = {
  actor, businessId: "iam-business", pageId: "iam-page", capability: "page:edit",
  expectedGrantRevision: 3, expectedServiceRevision: 2, expectedAssignmentRevision: 4,
  expectedModuleRevision: 5,
};

describe("owner IAM against migration-backed D1", () => {
  let miniflare: Miniflare;
  let db: D1Database;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({
      script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "phase1-owner-iam" },
    }));
    db = await miniflare.getD1Database("DB") as unknown as D1Database;
    const names = (await readdir(migrationsDirectory)).filter((name) => name.endsWith(".sql")).sort();
    for (const name of names) {
      const source = (await readFile(join(migrationsDirectory, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await db.prepare(statement).run();
      }
    }
    await db.prepare(`INSERT INTO businesses (id,name,created_at,updated_at) VALUES ('iam-business','IAM fixture','now','now')`).run();
    await db.prepare(`INSERT INTO business_pages (id,business_id,title,slug,created_at,updated_at)
      VALUES ('iam-page','iam-business','IAM page','iam-page','now','now')`).run();
    await db.prepare(`INSERT INTO owner_identities (id,issuer,subject,verified_email,email_key,created_at,updated_at)
      VALUES ('owner-identity',?,?,?,?,'now','now')`).bind(actor.issuer, actor.subject, actor.email, claims.emailKey).run();
    await db.prepare(`INSERT INTO owner_memberships (id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at)
      VALUES ('owner-membership','owner-identity','iam-business','owner',3,'now','now')`).run();
    await db.prepare(`INSERT INTO owner_service_settings (business_id,enabled,grant_revision,updated_at)
      VALUES ('iam-business',1,2,'now')`).run();
    await db.prepare(`INSERT INTO owner_page_assignment_state (page_id,revision,updated_at) VALUES ('iam-page',4,'now')`).run();
    await db.prepare(`INSERT INTO owner_page_module_assignments (page_id,module_id,assigned,revision,updated_at)
      VALUES ('iam-page','profile',1,5,'now')`).run();
  });

  afterEach(async () => miniflare?.dispose());

  it("rejects duplicate issuer-subject identities even when D1 IDs differ", async () => {
    await expect(db.prepare(`INSERT INTO owner_identities (id,issuer,subject,verified_email,email_key,created_at,updated_at)
      VALUES ('duplicate-id',?,?,?,?, 'now','now')`).bind(actor.issuer, actor.subject, actor.email, claims.emailKey).run()).rejects.toThrow();
  });

  it("fails closed for inactive identity or membership, missing/disabled service, cross-business, and stale revisions", async () => {
    await expect(authorizeOwnerPage(db, expected)).resolves.toMatchObject({ allowed: true, grantRevision: 3, serviceRevision: 2 });
    await expect(authorizeOwnerPage(db, { ...expected, expectedGrantRevision: 2 })).resolves.toMatchObject({ allowed: false });
    await expect(authorizeOwnerPage(db, { ...expected, expectedServiceRevision: 1 })).resolves.toMatchObject({ allowed: false });
    await expect(authorizeOwnerPage(db, { ...expected, expectedAssignmentRevision: 3 })).resolves.toMatchObject({ allowed: false });
    await expect(authorizeOwnerPage(db, { ...expected, expectedModuleRevision: 4 })).resolves.toMatchObject({ allowed: false });
    await expect(authorizeOwnerPage(db, { ...expected, businessId: "other-business" })).resolves.toMatchObject({ allowed: false });

    await db.prepare("UPDATE owner_identities SET active = 0 WHERE id = 'owner-identity'").run();
    await expect(authorizeOwnerPage(db, expected)).resolves.toMatchObject({ allowed: false });
    await db.prepare("UPDATE owner_identities SET active = 1 WHERE id = 'owner-identity'").run();
    await db.prepare("UPDATE owner_memberships SET active = 0 WHERE id = 'owner-membership'").run();
    await expect(authorizeOwnerPage(db, expected)).resolves.toMatchObject({ allowed: false });
    await db.prepare("UPDATE owner_memberships SET active = 1 WHERE id = 'owner-membership'").run();
    await db.prepare("UPDATE owner_service_settings SET enabled = 0 WHERE business_id = 'iam-business'").run();
    await expect(authorizeOwnerPage(db, expected)).resolves.toMatchObject({ allowed: false });
    await db.prepare("UPDATE owner_service_settings SET enabled = 1 WHERE business_id = 'iam-business'").run();
    await db.prepare("UPDATE owner_page_module_assignments SET assigned = 0 WHERE page_id = 'iam-page'").run();
    await expect(authorizeOwnerPage(db, expected)).resolves.toMatchObject({ allowed: false });
  });

  it("requires an explicit active page capability grant for staff memberships", async () => {
    await db.prepare("UPDATE owner_memberships SET membership_kind = 'staff' WHERE id = 'owner-membership'").run();
    await expect(authorizeOwnerPage(db, expected)).resolves.toMatchObject({ allowed: false });
    await db.prepare(`INSERT INTO owner_page_grants (membership_id,business_id,page_id,capability,revision,updated_at)
      VALUES ('owner-membership','iam-business','iam-page','page:edit',2,'now')`).run();
    await expect(authorizeOwnerPage(db, expected)).resolves.toMatchObject({ allowed: false });
    await db.prepare(`INSERT INTO owner_page_grants (membership_id,business_id,page_id,capability,revision,updated_at)
      VALUES ('owner-membership','iam-business','iam-page','page:read',1,'now')`).run();
    await expect(authorizeOwnerPage(db, { ...expected, expectedPageGrantRevision: 2 })).resolves.toMatchObject({ allowed: true, pageGrantRevision: 2 });
    await expect(authorizeOwnerPage(db, { ...expected, expectedPageGrantRevision: 1 })).resolves.toMatchObject({ allowed: false });
    await db.prepare("UPDATE owner_page_grants SET active = 0 WHERE membership_id = 'owner-membership'").run();
    await expect(authorizeOwnerPage(db, expected)).resolves.toMatchObject({ allowed: false });
  });

  it("denies unassigned modules and rejects grants that cross business boundaries", async () => {
    await expect(authorizeOwnerPage(db, { ...expected, capability: "catalog:products_edit" })).resolves.toMatchObject({ allowed: false });
    await db.prepare("INSERT INTO businesses (id,name,created_at,updated_at) VALUES ('other-business','Other','now','now')").run();
    await db.prepare("INSERT INTO business_pages (id,business_id,title,slug,created_at,updated_at) VALUES ('other-page','other-business','Other','other-page','now','now')").run();
    await expect(db.prepare(`INSERT INTO owner_page_grants (membership_id,business_id,page_id,capability,updated_at)
      VALUES ('owner-membership','iam-business','other-page','page:edit','now')`).run()).rejects.toThrow();
  });

  it("stores only a token digest and redeems an invitation once for the exact verified email", async () => {
    const now = new Date("2026-12-04T00:00:00.000Z");
    const invitation = await issueOwnerInvitation(db, {
      businessId: "iam-business", email: "Invite+Tag@EXAMPLE.COM", membershipKind: "owner", createdBy: "admin", expectedGrantRevision: 1, now,
    });
    const digest = await digestOwnerInvitationToken(invitation.token);
    expect(digest).not.toBe(invitation.token);
    expect(invitation.expiresAt).toBe("2026-12-11T00:00:00.000Z");
    await expect(db.prepare("SELECT token_digest FROM owner_invitations WHERE token_digest = ?").bind(invitation.token).first()).resolves.toBeNull();
    await expect(db.prepare("SELECT token_digest,invited_email_key FROM owner_invitations WHERE token_digest = ?").bind(digest).first())
      .resolves.toMatchObject({ token_digest: digest, invited_email_key: "Invite+Tag@example.com" });

    await expect(redeemOwnerInvitation(db, { token: invitation.token, claims: { ...claims, email: "invite+Tag@example.com", emailKey: "invite+Tag@example.com" }, now }))
      .resolves.toMatchObject({ redeemed: false });
    const inviteClaims = { issuer: actor.issuer, subject: "invitee-subject", email: "Invite+Tag@EXAMPLE.COM", emailKey: "Invite+Tag@example.com" };
    const redeemed = await redeemOwnerInvitation(db, { token: invitation.token, claims: inviteClaims, now });
    expect(redeemed).toMatchObject({ redeemed: true, businessId: "iam-business", membershipKind: "owner" });
    await expect(redeemOwnerInvitation(db, { token: invitation.token, claims: inviteClaims, now })).resolves.toEqual({ redeemed: false });
    await expect(db.prepare("SELECT count(*) AS count FROM owner_memberships WHERE identity_id = ?").bind(redeemed.identityId).first())
      .resolves.toMatchObject({ count: 1 });
  });

  it("rejects expired, revoked, used, and uninvited email attempts", async () => {
    const now = new Date("2026-12-04T00:00:00.000Z");
    const expired = await issueOwnerInvitation(db, { businessId: "iam-business", email: "Expired@example.com", membershipKind: "staff", createdBy: null, expectedGrantRevision: 1, now: new Date(now.getTime() - 8 * 86400000) });
    const valid = await issueOwnerInvitation(db, { businessId: "iam-business", email: "Valid@example.com", membershipKind: "staff", createdBy: null, expectedGrantRevision: 2, now });
    const revoked = await issueOwnerInvitation(db, { businessId: "iam-business", email: "Revoked@example.com", membershipKind: "staff", createdBy: null, expectedGrantRevision: 3, now });
    await db.prepare("UPDATE owner_invitations SET revoked_at = ? WHERE token_digest = ?").bind(now.toISOString(), await digestOwnerInvitationToken(revoked.token)).run();
    const makeClaims = (email: string) => ({ issuer: actor.issuer, subject: `sub-${email}`, email, emailKey: email });
    await expect(redeemOwnerInvitation(db, { token: expired.token, claims: makeClaims("Expired@example.com"), now })).resolves.toEqual({ redeemed: false });
    await expect(redeemOwnerInvitation(db, { token: revoked.token, claims: makeClaims("Revoked@example.com"), now })).resolves.toEqual({ redeemed: false });
    await expect(redeemOwnerInvitation(db, { token: valid.token, claims: makeClaims("Other@example.com"), now })).resolves.toEqual({ redeemed: false });
    await expect(db.prepare("SELECT count(*) AS count FROM owner_identities WHERE subject LIKE 'sub-%'").first()).resolves.toMatchObject({ count: 0 });
  });

  it("replaces pending invitations and fences issuance against the business grant revision", async () => {
    const now = new Date("2026-12-04T00:00:00.000Z");
    const first = await issueOwnerInvitation(db, {
      businessId: "iam-business", email: "Staff@example.com", membershipKind: "staff", createdBy: "owner-identity", expectedGrantRevision: 1, now,
    });
    const second = await issueOwnerInvitation(db, {
      businessId: "iam-business", email: "Staff@example.com", membershipKind: "staff", createdBy: "owner-identity", expectedGrantRevision: 2, now,
    });
    const firstDigest = await digestOwnerInvitationToken(first.token);
    const secondDigest = await digestOwnerInvitationToken(second.token);
    await expect(db.prepare("SELECT revoked_at FROM owner_invitations WHERE token_digest = ?").bind(firstDigest).first())
      .resolves.toMatchObject({ revoked_at: now.toISOString() });
    await expect(db.prepare("SELECT revoked_at FROM owner_invitations WHERE token_digest = ?").bind(secondDigest).first())
      .resolves.toMatchObject({ revoked_at: null });
    await expect(db.prepare("SELECT revision FROM owner_business_grant_state WHERE business_id = 'iam-business'").first())
      .resolves.toMatchObject({ revision: 3 });
    await expect(db.prepare("SELECT grant_revision FROM owner_memberships WHERE id = 'owner-membership'").first())
      .resolves.toMatchObject({ grant_revision: 5 });
    await expect(issueOwnerInvitation(db, {
      businessId: "iam-business", email: "stale@example.com", membershipKind: "staff", createdBy: "owner-identity", expectedGrantRevision: 2, now,
    })).rejects.toThrow("revision_conflict");
  });

  it("rejects rebinding an existing issuer-subject to a different verified email", async () => {
    const now = new Date("2026-12-04T00:00:00.000Z");
    const invite = await issueOwnerInvitation(db, {
      businessId: "iam-business", email: "Changed@example.com", membershipKind: "staff", createdBy: "owner-identity", expectedGrantRevision: 1, now,
    });
    const outcome = await redeemOwnerInvitation(db, {
      token: invite.token,
      claims: { issuer: actor.issuer, subject: actor.subject, email: "Changed@example.com", emailKey: "Changed@example.com" },
      now,
    });
    expect(outcome).toEqual({ redeemed: false });
    await expect(db.prepare("SELECT email_key FROM owner_identities WHERE issuer = ? AND subject = ?")
      .bind(actor.issuer, actor.subject).first()).resolves.toMatchObject({ email_key: claims.emailKey });
    await expect(db.prepare("SELECT redeemed_at FROM owner_invitations WHERE token_digest = ?")
      .bind(await digestOwnerInvitationToken(invite.token)).first()).resolves.toMatchObject({ redeemed_at: null });
  });

  it("allows exactly one winner when the same invitation is redeemed concurrently", async () => {
    const now = new Date("2026-12-04T00:00:00.000Z");
    const invite = await issueOwnerInvitation(db, {
      businessId: "iam-business", email: "Concurrent@example.com", membershipKind: "staff", createdBy: "owner-identity", expectedGrantRevision: 1, now,
    });
    const concurrentClaims = { issuer: actor.issuer, subject: "concurrent-subject", email: "Concurrent@example.com", emailKey: "Concurrent@example.com" };
    const outcomes = await Promise.all([
      redeemOwnerInvitation(db, { token: invite.token, claims: concurrentClaims, now }),
      redeemOwnerInvitation(db, { token: invite.token, claims: concurrentClaims, now }),
    ]);
    expect(outcomes.filter((outcome) => outcome.redeemed)).toHaveLength(1);
    expect(outcomes.filter((outcome) => !outcome.redeemed)).toHaveLength(1);
    const winner = outcomes.find((outcome) => outcome.redeemed);
    expect(winner).toMatchObject({ businessId: "iam-business", membershipKind: "staff" });
    expect(winner?.identityId).toBeTruthy();
    expect(winner?.membershipId).toBeTruthy();
    await expect(db.prepare("SELECT count(*) AS count FROM owner_identities WHERE issuer = ? AND subject = ?")
      .bind(actor.issuer, concurrentClaims.subject).first()).resolves.toMatchObject({ count: 1 });
    await expect(db.prepare("SELECT count(*) AS count FROM owner_memberships WHERE identity_id = ?")
      .bind(winner?.identityId).first()).resolves.toMatchObject({ count: 1 });
    await expect(db.prepare("SELECT grant_revision FROM owner_memberships WHERE id = 'owner-membership'").first())
      .resolves.toMatchObject({ grant_revision: 5 });
    await expect(db.prepare("SELECT revision FROM owner_business_grant_state WHERE business_id = 'iam-business'").first())
      .resolves.toMatchObject({ revision: 3 });
    const digest = await digestOwnerInvitationToken(invite.token);
    await expect(db.prepare(`SELECT redeemed_at, redeemed_by_identity_id, redemption_id
      FROM owner_invitations WHERE token_digest = ?`).bind(digest).first())
      .resolves.toMatchObject({
        redeemed_at: now.toISOString(), redeemed_by_identity_id: winner?.identityId,
      });
    await expect(db.prepare("SELECT count(*) AS count FROM owner_invitations WHERE token_digest = ? AND redeemed_at IS NOT NULL")
      .bind(digest).first()).resolves.toMatchObject({ count: 1 });
  });

  it("replays a membership revoke before checking inactive membership and rejects a changed fingerprint", async () => {
    const now = new Date("2026-12-04T00:00:00.000Z");
    await db.prepare(`INSERT INTO owner_business_grant_state (business_id, revision, updated_at)
      VALUES ('iam-business', 1, ?)`).bind(now.toISOString()).run();
    const input = {
      actorId: actor.identityId, membershipId: "owner-membership", expectedBusinessId: "iam-business", expectedGrantRevision: 1,
      operationId: "membership-revoke", idempotencyKey: "membership-revoke-key",
      requestFingerprint: "a".repeat(64), now,
    };
    await expect(revokeOwnerMembership(db, {
      ...input, expectedGrantRevision: 2, operationId: "membership-revoke-stale", idempotencyKey: "membership-revoke-stale-key",
    })).rejects.toThrow("revision_conflict");
    await expect(db.prepare("SELECT active FROM owner_memberships WHERE id = 'owner-membership'").first())
      .resolves.toMatchObject({ active: 1 });
    await expect(db.prepare("SELECT count(*) AS count FROM operation_receipts WHERE actor_id = ?")
      .bind(input.actorId).first()).resolves.toMatchObject({ count: 0 });
    const first = await revokeOwnerMembership(db, input);
    expect(first).toEqual({ membershipId: "owner-membership", grantRevision: 2 });
    await expect(db.prepare(`SELECT request_sha256, response_json FROM operation_receipts
      WHERE actor_id = ? AND operation_id = ? AND idempotency_key = ?`)
      .bind(input.actorId, input.operationId, input.idempotencyKey).first())
      .resolves.toMatchObject({ request_sha256: input.requestFingerprint, response_json: JSON.stringify(first) });
    await expect(revokeOwnerMembership(db, input)).resolves.toEqual({ ...first, replayed: true });
    await expect(revokeOwnerMembership(db, { ...input, requestFingerprint: "b".repeat(64) }))
      .rejects.toThrow("idempotency_conflict");
    await expect(db.prepare("SELECT revision FROM owner_business_grant_state WHERE business_id = 'iam-business'").first())
      .resolves.toMatchObject({ revision: 2 });
    await expect(db.prepare("SELECT count(*) AS count FROM operation_receipts WHERE actor_id = ? AND operation_id = ?")
      .bind(input.actorId, input.operationId).first()).resolves.toMatchObject({ count: 1 });
  });
});
