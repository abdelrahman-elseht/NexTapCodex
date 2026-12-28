import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import { canonicalOwnerEmail, type VerifiedOwnerClaims } from "./identity";
import { digestInvitationToken, randomInvitationToken } from "./invitation-tokens";

const invitationLifetimeMs = 7 * 24 * 60 * 60 * 1000;

export interface OwnerInvitationInput {
  businessId: string;
  email: string;
  membershipKind: "owner" | "staff";
  createdBy: string | null;
  expectedGrantRevision: number;
  now?: Date;
}

export interface OwnerInvitationReceipt {
  token: string;
  expiresAt: string;
}

export interface OwnerMutationContext {
  actorId: string;
  operationId: string;
  idempotencyKey: string;
  requestFingerprint: string;
}

export type InvitationActor =
  | { kind: "staff"; actorId: string }
  | { kind: "owner"; identityId: string; issuer: string; subject: string };

export interface OwnerInvitationOperationInput extends OwnerMutationContext {
  businessId: string;
  email: string;
  membershipKind: "owner" | "staff";
  expectedGrantRevision: number;
  actor: InvitationActor;
  prepareDelivery?: InvitationDeliveryPreparer;
  now?: Date;
}

export interface InvitationDeliveryPreparationInput {
  invitationId: string;
  businessId: string;
  recipientEmail: string;
  token: string;
  expiresAt: string;
  operationId: string;
  now: Date;
}

export interface PreparedInvitationDeliveryRecord {
  eventId: string;
  statement: D1PreparedStatement;
}

export type InvitationDeliveryPreparer = (input: InvitationDeliveryPreparationInput) => Promise<PreparedInvitationDeliveryRecord>;

export interface OwnerInvitationOperationResult {
  invitationId: string;
  expiresAt: string;
  token?: string;
  grantRevision: number;
  replayed?: boolean;
  deliveryEventId: string;
  deliveryStatus: "pending";
}

export interface OwnerRecoveryInvitationInput extends OwnerMutationContext {
  oldIdentityId: string;
  targetBusinessId: string;
  replacementEmail: string;
  replacementEmailVerified: boolean;
  expectedGrantRevisions: Record<string, number>;
  prepareDelivery?: InvitationDeliveryPreparer;
  now?: Date;
}

export interface OwnerInvitationListRow {
  invitationId: string;
  businessId: string;
  invitedEmailKey: string;
  membershipKind: "owner" | "staff";
  expiresAt: string;
  createdAt: string;
  revokedAt: string | null;
  redeemedAt: string | null;
  /** The last email for it: only "sent" reached the mail service. Null when no email was ever queued. */
  deliveryStatus: string | null;
}

/** Persists only a one-time token digest and returns the secret for delivery by a trusted caller. */
export async function issueOwnerInvitation(db: D1Database, input: OwnerInvitationInput): Promise<OwnerInvitationReceipt> {
  const emailKey = canonicalOwnerEmail(input.email);
  if (!emailKey) throw new Error("invalid_email");
  if (!Number.isInteger(input.expectedGrantRevision) || input.expectedGrantRevision < 1) throw new Error("revision_conflict");
  const now = input.now ?? new Date();
  const issuedAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + invitationLifetimeMs).toISOString();
  const token = randomInvitationToken();
  const digest = await digestInvitationToken(token);
  await db.prepare(`INSERT INTO owner_business_grant_state (business_id, revision, updated_at)
    SELECT id, 1, ? FROM businesses WHERE id = ? ON CONFLICT(business_id) DO NOTHING`)
    .bind(issuedAt, input.businessId).run();
  await db.batch([
    db.prepare(`UPDATE owner_invitations SET revoked_at = ?
      WHERE business_id = ? AND lower(invited_email_key) = lower(?) AND membership_kind = ?
        AND revoked_at IS NULL AND redeemed_at IS NULL
        AND EXISTS (SELECT 1 FROM owner_business_grant_state WHERE business_id = ? AND revision = ?)`)
      .bind(issuedAt, input.businessId, emailKey, input.membershipKind, input.businessId, input.expectedGrantRevision),
    db.prepare(`INSERT INTO owner_invitations
      (token_digest, business_id, invited_email, invited_email_key, membership_kind, created_by, created_at, expires_at)
      SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (
        SELECT 1 FROM owner_business_grant_state WHERE business_id = ? AND revision = ?)`)
      .bind(digest, input.businessId, input.email, emailKey, input.membershipKind, input.createdBy, issuedAt, expiresAt,
        input.businessId, input.expectedGrantRevision),
    db.prepare(`UPDATE owner_business_grant_state SET revision = revision + 1, updated_at = ?
      WHERE business_id = ? AND revision = ? AND EXISTS (
        SELECT 1 FROM owner_invitations WHERE token_digest = ? AND business_id = ?)`)
      .bind(issuedAt, input.businessId, input.expectedGrantRevision, digest, input.businessId),
    db.prepare(`UPDATE owner_memberships SET grant_revision = grant_revision + 1, updated_at = ?
      WHERE business_id = ? AND active = 1 AND EXISTS (
        SELECT 1 FROM owner_invitations WHERE token_digest = ? AND business_id = ?)`)
      .bind(issuedAt, input.businessId, digest, input.businessId),
  ]);
  const inserted = await db.prepare("SELECT 1 AS inserted FROM owner_invitations WHERE token_digest = ?").bind(digest).first();
  if (!inserted) throw new Error("revision_conflict");
  return { token, expiresAt };
}

export interface InvitationRedemptionResult {
  redeemed: boolean;
  identityId?: string;
  membershipId?: string;
  businessId?: string;
  membershipKind?: "owner" | "staff";
}

/** Atomically claims an unexpired invitation only for its exact verified email and creates membership once. */
export async function redeemOwnerInvitation(
  db: D1Database,
  input: { token: string; claims: VerifiedOwnerClaims; now?: Date },
): Promise<InvitationRedemptionResult> {
  const emailKey = canonicalOwnerEmail(input.claims.email);
  if (!emailKey || emailKey !== input.claims.emailKey) return { redeemed: false };
  const now = (input.now ?? new Date()).toISOString();
  const digest = await digestInvitationToken(input.token);
  const invitation = await db.prepare(`SELECT 1 AS valid FROM owner_invitations
    WHERE token_digest = ? AND invited_email_key = ? AND revoked_at IS NULL AND redeemed_at IS NULL AND expires_at > ?`)
    .bind(digest, emailKey, now).first<{ valid: number }>();
  if (!invitation) return { redeemed: false };
  const identityId = `owner_${await digestInvitationToken(`${input.claims.issuer}\0${input.claims.subject}`)}`;
  const membershipId = crypto.randomUUID();
  const redemptionId = crypto.randomUUID();

  await db.batch([
    db.prepare(`INSERT INTO owner_identities (id, issuer, subject, verified_email, email_key, active, created_at, updated_at)
      SELECT ?, ?, ?, ?, ?, 1, ?, ? WHERE EXISTS (
        SELECT 1 FROM owner_invitations v JOIN owner_service_settings s ON s.business_id = v.business_id AND s.enabled = 1
        WHERE v.token_digest = ? AND v.invited_email_key = ? AND v.revoked_at IS NULL AND v.redeemed_at IS NULL AND v.expires_at > ?)
      ON CONFLICT(issuer, subject) DO NOTHING`)
      .bind(identityId, input.claims.issuer, input.claims.subject, input.claims.email, emailKey, now, now, digest, emailKey, now),
    // The identity may already exist under an older id (an owner redeeming a second invitation), so link the stored row.
    db.prepare(`UPDATE owner_invitations SET redeemed_at = ?, redemption_id = ?,
        redeemed_by_identity_id = (SELECT id FROM owner_identities WHERE issuer = ? AND subject = ?)
      WHERE token_digest = ? AND invited_email_key = ? AND revoked_at IS NULL AND redeemed_at IS NULL AND expires_at > ?
        AND EXISTS (SELECT 1 FROM owner_service_settings WHERE business_id = owner_invitations.business_id AND enabled = 1)
        AND EXISTS (SELECT 1 FROM owner_identities WHERE issuer = ? AND subject = ? AND active = 1 AND email_key = ?)`)
      .bind(now, redemptionId, input.claims.issuer, input.claims.subject, digest, emailKey, now, input.claims.issuer, input.claims.subject, emailKey),
    db.prepare(`INSERT INTO owner_memberships (id, identity_id, business_id, membership_kind, active, grant_revision, created_at, updated_at)
      SELECT ?, i.id, v.business_id, v.membership_kind, 1, COALESCE((SELECT revision + 1 FROM owner_business_grant_state WHERE business_id = v.business_id), 2), ?, ?
      FROM owner_invitations v JOIN owner_identities i ON i.id = v.redeemed_by_identity_id
      WHERE v.token_digest = ? AND v.redemption_id = ? AND v.redeemed_at = ?
      ON CONFLICT(identity_id, business_id) DO NOTHING`)
      .bind(membershipId, now, now, digest, redemptionId, now),
    db.prepare(`UPDATE owner_business_grant_state SET revision = revision + 1, updated_at = ?
      WHERE EXISTS (SELECT 1 FROM owner_invitations WHERE token_digest = ? AND redemption_id = ? AND redeemed_at = ?)`)
      .bind(now, digest, redemptionId, now),
    db.prepare(`UPDATE owner_memberships SET grant_revision = grant_revision + 1, updated_at = ?
      WHERE business_id = (SELECT business_id FROM owner_invitations WHERE token_digest = ? AND redemption_id = ? AND redeemed_at = ?)
        AND active = 1 AND id <> ?`)
      .bind(now, digest, redemptionId, now, membershipId),
  ]);
  const result = await db.prepare(`SELECT i.id AS identity_id, m.id AS membership_id, m.business_id, m.membership_kind
    FROM owner_invitations v JOIN owner_identities i ON i.id = v.redeemed_by_identity_id
    JOIN owner_memberships m ON m.identity_id = i.id AND m.business_id = v.business_id
    WHERE v.token_digest = ? AND v.redemption_id = ? AND v.redeemed_at = ?`)
    .bind(digest, redemptionId, now)
    .first<{ identity_id: string; membership_id: string; business_id: string; membership_kind: "owner" | "staff" }>();
  if (!result) return { redeemed: false };
  return { redeemed: true, identityId: result.identity_id, membershipId: result.membership_id,
    businessId: result.business_id, membershipKind: result.membership_kind };
}

export async function digestOwnerInvitationToken(token: string): Promise<string> {
  return digestInvitationToken(token);
}

/** Lists invitations without exposing token material or the original email casing. */
export async function listOwnerInvitations(db: D1Database, businessId: string): Promise<OwnerInvitationListRow[]> {
  // Aliased to the camelCase fields of OwnerInvitationListRow, which the staff and owner screens read.
  const rows = await db.prepare(`SELECT token_digest AS invitationId, business_id AS businessId, invited_email_key AS invitedEmailKey,
      membership_kind AS membershipKind, expires_at AS expiresAt, created_at AS createdAt, revoked_at AS revokedAt, redeemed_at AS redeemedAt,
      (SELECT status FROM invitation_delivery_outbox o WHERE o.invitation_id = token_digest ORDER BY o.created_at DESC LIMIT 1) AS deliveryStatus
    FROM owner_invitations WHERE business_id = ? ORDER BY created_at DESC LIMIT 100`).bind(businessId).all<OwnerInvitationListRow>();
  return rows.results ?? [];
}

/** Staff may issue owner invites; owners may issue staff invites in their own business. */
export async function issueOwnerInvitationOperation(
  db: D1Database, input: OwnerInvitationOperationInput,
): Promise<OwnerInvitationOperationResult> {
  assertContext(input);
  const emailKey = canonicalOwnerEmail(input.email);
  if (!emailKey) throw new Error("invalid_email");
  await assertInvitationActor(db, input.actor, input.businessId, input.membershipKind);
  const prior = await readReceipt(db, input);
  if (prior) return parseOwnerInvitationOperationResult(prior);
  // Businesses created before grant state was seeded at creation have no row yet; a fresh business starts at revision 1.
  await db.prepare(`INSERT INTO owner_business_grant_state (business_id, revision, updated_at)
    SELECT id, 1, ? FROM businesses WHERE id = ? ON CONFLICT(business_id) DO NOTHING`)
    .bind((input.now ?? new Date()).toISOString(), input.businessId).run();
  await assertGrantRevision(db, input.businessId, input.expectedGrantRevision);
  const now = input.now ?? new Date();
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + invitationLifetimeMs).toISOString();
  const token = randomInvitationToken();
  const digest = await digestInvitationToken(token);
  const invitationId = digest;
  const grantRevision = input.expectedGrantRevision + 1;
  const delivery = await prepareDelivery(input.prepareDelivery, { invitationId, businessId: input.businessId, recipientEmail: input.email, token, expiresAt, operationId: input.operationId, now });
  const response = { invitationId, expiresAt, grantRevision, deliveryEventId: delivery.eventId, deliveryStatus: "pending" as const };
  const metadata = JSON.stringify({ invitationId, membershipKind: input.membershipKind, outcome: "succeeded" });
  const result = await db.batch([
    // One address however its letters are written: the earlier invite goes, so a single one waits.
    db.prepare(`UPDATE owner_invitations SET revoked_at = ? WHERE business_id = ? AND lower(invited_email_key) = lower(?)
      AND membership_kind = ? AND revoked_at IS NULL AND redeemed_at IS NULL`).bind(createdAt, input.businessId, emailKey, input.membershipKind),
    db.prepare(`INSERT INTO owner_invitations(token_digest,business_id,invited_email,invited_email_key,membership_kind,created_by,created_at,expires_at)
      SELECT ?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM owner_business_grant_state WHERE business_id = ? AND revision = ?)`)
      .bind(digest, input.businessId, input.email, emailKey, input.membershipKind, invitationActorId(input.actor), createdAt, expiresAt, input.businessId, input.expectedGrantRevision),
    db.prepare(`UPDATE owner_business_grant_state SET revision = revision + 1, updated_at = ? WHERE business_id = ? AND revision = ?`)
      .bind(createdAt, input.businessId, input.expectedGrantRevision),
    // D1 batches continue after a conditional update affects zero rows; abort the batch to undo the prior revocation.
    db.prepare(`INSERT INTO owner_invitations(token_digest) SELECT NULL WHERE changes() = 0`),
    db.prepare(`UPDATE owner_memberships SET grant_revision = grant_revision + 1, updated_at = ? WHERE business_id = ? AND active = 1`)
      .bind(createdAt, input.businessId),
    delivery.statement,
    db.prepare(`INSERT INTO operation_receipts(actor_id,operation_id,idempotency_key,request_sha256,response_json,created_at)
      VALUES (?,?,?,?,?,?)`).bind(input.actorId, input.operationId, input.idempotencyKey, input.requestFingerprint, JSON.stringify(response), createdAt),
    db.prepare(`INSERT INTO audit_events(id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      VALUES (?,?,?,?,?,?,?,?,?)`).bind(crypto.randomUUID(), input.actorId, input.operationId, input.businessId, "owner_invitation", invitationId, "succeeded", metadata, createdAt),
  ]);
  if (!result[1]?.meta.changes || !result[2]?.meta.changes) throw new Error("revision_conflict");
  return { ...response, token };
}

export async function resendOwnerInvitation(
  db: D1Database, input: OwnerMutationContext & { invitationId: string; expectedBusinessId: string; actor: InvitationActor; expectedGrantRevision: number; prepareDelivery?: InvitationDeliveryPreparer; now?: Date },
): Promise<OwnerInvitationOperationResult> {
  assertContext(input);
  const invitation = await db.prepare(`SELECT business_id, invited_email, invited_email_key, membership_kind, expires_at, revoked_at, redeemed_at
    FROM owner_invitations WHERE token_digest = ? AND business_id = ?`).bind(input.invitationId, input.expectedBusinessId).first<{ business_id: string; invited_email: string; invited_email_key: string; membership_kind: "owner" | "staff"; expires_at: string; revoked_at: string | null; redeemed_at: string | null }>();
  if (!invitation) throw new Error("invitation_invalid");
  await assertInvitationActor(db, input.actor, invitation.business_id, invitation.membership_kind);
  const prior = await readReceipt(db, input);
  if (prior) return parseOwnerInvitationOperationResult(prior);
  if (invitation.revoked_at || invitation.redeemed_at || invitation.expires_at <= (input.now ?? new Date()).toISOString()) throw new Error("invitation_invalid");
  return issueOwnerInvitationOperation(db, { ...input, businessId: invitation.business_id, email: invitation.invited_email, membershipKind: invitation.membership_kind });
}

export async function revokeOwnerInvitation(
  db: D1Database, input: OwnerMutationContext & { invitationId: string; expectedBusinessId: string; actor: InvitationActor; expectedGrantRevision: number; now?: Date },
): Promise<{ invitationId: string; grantRevision: number; replayed?: boolean }> {
  assertContext(input);
  const row = await db.prepare("SELECT business_id, membership_kind FROM owner_invitations WHERE token_digest = ? AND business_id = ?")
    .bind(input.invitationId, input.expectedBusinessId).first<{ business_id: string; membership_kind: "owner" | "staff" }>();
  if (!row) throw new Error("invitation_invalid");
  // The invitation's own kind: a business owner may cancel a collaborator's invitation, never an owner (recovery) one.
  await assertInvitationActor(db, input.actor, row.business_id, row.membership_kind);
  const prior = await readReceipt(db, input); if (prior) return parseOwnerInvitationRevocationResult(prior);
  await assertGrantRevision(db, row.business_id, input.expectedGrantRevision);
  const now = (input.now ?? new Date()).toISOString();
  const next = input.expectedGrantRevision + 1;
  const response = { invitationId: input.invitationId, grantRevision: next };
  const result = await db.batch([
    db.prepare("UPDATE owner_invitations SET revoked_at = ? WHERE token_digest = ? AND revoked_at IS NULL AND redeemed_at IS NULL").bind(now, input.invitationId),
    db.prepare("UPDATE owner_business_grant_state SET revision = revision + 1, updated_at = ? WHERE business_id = ? AND revision = ?").bind(now, row.business_id, input.expectedGrantRevision),
    db.prepare("INSERT INTO operation_receipts(actor_id,operation_id,idempotency_key,request_sha256,response_json,created_at) VALUES (?,?,?,?,?,?)").bind(input.actorId,input.operationId,input.idempotencyKey,input.requestFingerprint,JSON.stringify(response),now),
    db.prepare("INSERT INTO audit_events(id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at) VALUES (?,?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(),input.actorId,input.operationId,row.business_id,"owner_invitation",input.invitationId,"succeeded",JSON.stringify({ invitationId: input.invitationId }),now),
  ]);
  if (!result[0]?.meta.changes || !result[1]?.meta.changes) throw new Error("invitation_invalid");
  return response;
}

export async function revokeOwnerMembership(db: D1Database, input: OwnerMutationContext & { membershipId: string; expectedBusinessId: string; actorId: string; expectedGrantRevision: number; now?: Date }): Promise<{ membershipId: string; grantRevision: number; replayed?: boolean }> {
  assertContext(input);
  const membership = await db.prepare("SELECT business_id, identity_id, active FROM owner_memberships WHERE id = ? AND business_id = ?")
    .bind(input.membershipId, input.expectedBusinessId).first<{ business_id: string; identity_id: string; active: number }>();
  if (!membership) throw new Error("membership_invalid");
  const prior = await readReceipt(db, input);
  if (prior) return parseOwnerMembershipRevocationResult(prior);
  await assertBusinessMutationActor(db, input.actorId, membership.business_id);
  if (membership.active !== 1) throw new Error("membership_invalid");
  await assertGrantRevision(db, membership.business_id, input.expectedGrantRevision);
  const now = (input.now ?? new Date()).toISOString(); const response = { membershipId: input.membershipId, grantRevision: input.expectedGrantRevision + 1 };
  const result = await db.batch([
    db.prepare("UPDATE owner_memberships SET active = 0, grant_revision = grant_revision + 1, updated_at = ? WHERE id = ? AND business_id = ? AND active = 1").bind(now,input.membershipId,membership.business_id),
    db.prepare("DELETE FROM owner_page_grants WHERE membership_id = ?").bind(input.membershipId),
    db.prepare("UPDATE owner_invitations SET revoked_at = ? WHERE business_id = ? AND revoked_at IS NULL AND redeemed_at IS NULL").bind(now,membership.business_id),
    db.prepare("UPDATE owner_identities SET active = 0, updated_at = ? WHERE id = ? AND NOT EXISTS (SELECT 1 FROM owner_memberships WHERE identity_id = ? AND active = 1)").bind(now,membership.identity_id,membership.identity_id),
    db.prepare("UPDATE owner_business_grant_state SET revision = revision + 1, updated_at = ? WHERE business_id = ? AND revision = ?").bind(now,membership.business_id,input.expectedGrantRevision),
    db.prepare("INSERT INTO operation_receipts(actor_id,operation_id,idempotency_key,request_sha256,response_json,created_at) VALUES (?,?,?,?,?,?)").bind(input.actorId,input.operationId,input.idempotencyKey,input.requestFingerprint,JSON.stringify(response),now),
    db.prepare("INSERT INTO audit_events(id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at) VALUES (?,?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(),input.actorId,input.operationId,membership.business_id,"owner_membership",input.membershipId,"succeeded",JSON.stringify({ membershipId: input.membershipId }),now),
  ]);
  if (!result[0]?.meta.changes || !result[4]?.meta.changes) throw new Error("revision_conflict");
  return response;
}

export async function reissueOwnerRecoveryInvitation(
  db: D1Database,
  input: OwnerRecoveryInvitationInput,
): Promise<OwnerInvitationOperationResult> {
  assertContext(input);
  const staff = await db.prepare(`SELECT 1 AS allowed FROM staff_business_grants g JOIN staff_identities i ON i.subject = g.subject
    WHERE g.subject = ? AND g.business_id = ? AND i.active = 1 AND i.role = 'administrator'`)
    .bind(input.actorId, input.targetBusinessId).first();
  if (!staff) throw new Error("forbidden");
  const prior = await readReceipt(db, input); if (prior) return parseOwnerInvitationOperationResult(prior);
  if (!input.replacementEmailVerified) throw new Error("recovery_invalid");
  const emailKey = canonicalOwnerEmail(input.replacementEmail);
  if (!emailKey) throw new Error("recovery_invalid");
  const memberships = await db.prepare("SELECT business_id FROM owner_memberships WHERE identity_id = ? AND active = 1")
    .bind(input.oldIdentityId).all<{ business_id: string }>();
  const affected = [...new Set((memberships.results ?? []).map((row) => row.business_id))];
  if (!affected.includes(input.targetBusinessId)) throw new Error("recovery_invalid");
  const expectedBusinesses = Object.keys(input.expectedGrantRevisions);
  if (expectedBusinesses.length !== affected.length || affected.some((businessId) => !expectedBusinesses.includes(businessId))) throw new Error("revision_conflict");
  for (const businessId of affected) {
    const expectedRevision = input.expectedGrantRevisions[businessId];
    if (typeof expectedRevision !== "number" || !Number.isInteger(expectedRevision)) throw new Error("revision_conflict");
    await assertGrantRevision(db, businessId, expectedRevision);
  }
  const targetGrantRevision = input.expectedGrantRevisions[input.targetBusinessId];
  if (typeof targetGrantRevision !== "number" || !Number.isInteger(targetGrantRevision)) throw new Error("revision_conflict");
  const now = input.now ?? new Date(); const timestamp = now.toISOString(); const expiresAt = new Date(now.getTime() + invitationLifetimeMs).toISOString();
  const token = randomInvitationToken(); const digest = await digestInvitationToken(token);
  const delivery = await prepareDelivery(input.prepareDelivery, { invitationId: digest, businessId: input.targetBusinessId, recipientEmail: input.replacementEmail, token, expiresAt, operationId: input.operationId, now });
  const response = { invitationId: digest, expiresAt, grantRevision: targetGrantRevision + 1, deliveryEventId: delivery.eventId, deliveryStatus: "pending" as const };
  // This is the transaction's first statement. Recheck the pre-read set and every
  // grant revision inside the D1 batch before any recovery side effect can run.
  const expectedSet = expectedBusinesses.map(() => "?").join(",");
  const guardConditions = [
    `(SELECT COUNT(DISTINCT business_id) FROM owner_memberships WHERE identity_id = ? AND active = 1) != ?`,
    `EXISTS (SELECT 1 FROM owner_memberships WHERE identity_id = ? AND active = 1 AND business_id NOT IN (${expectedSet}))`,
    ...expectedBusinesses.flatMap(() => [
      `NOT EXISTS (SELECT 1 FROM owner_memberships WHERE identity_id = ? AND active = 1 AND business_id = ?)`,
      `NOT EXISTS (SELECT 1 FROM owner_business_grant_state WHERE business_id = ? AND revision = ?)`,
    ]),
  ];
  const guardBindings: unknown[] = [input.oldIdentityId, expectedBusinesses.length, input.oldIdentityId, ...expectedBusinesses];
  for (const businessId of expectedBusinesses) {
    guardBindings.push(input.oldIdentityId, businessId, businessId, input.expectedGrantRevisions[businessId]);
  }
  const statements = [
    db.prepare(`INSERT INTO owner_invitations(token_digest) SELECT 'x' WHERE ${guardConditions.join(" OR ")}`).bind(...guardBindings),
    db.prepare("UPDATE owner_identities SET active = 0, updated_at = ? WHERE id = ? AND active = 1").bind(timestamp,input.oldIdentityId),
    db.prepare(`INSERT INTO owner_invitations(token_digest) SELECT 'x' WHERE changes() = 0`),
    db.prepare("UPDATE owner_memberships SET active = 0, grant_revision = grant_revision + 1, updated_at = ? WHERE identity_id = ? AND active = 1").bind(timestamp,input.oldIdentityId),
    db.prepare(`INSERT INTO owner_invitations(token_digest) SELECT 'x' WHERE changes() = 0`),
    db.prepare("DELETE FROM owner_page_grants WHERE membership_id IN (SELECT id FROM owner_memberships WHERE identity_id = ?)").bind(input.oldIdentityId),
    db.prepare(`UPDATE owner_invitations SET revoked_at = ? WHERE business_id IN (${expectedSet}) AND revoked_at IS NULL AND redeemed_at IS NULL`)
      .bind(timestamp, ...expectedBusinesses),
  ];
  for (const businessId of affected) {
    const expectedRevision = input.expectedGrantRevisions[businessId];
    if (typeof expectedRevision !== "number" || !Number.isInteger(expectedRevision)) throw new Error("revision_conflict");
    statements.push(db.prepare("UPDATE owner_business_grant_state SET revision = revision + 1, updated_at = ? WHERE business_id = ? AND revision = ?")
      .bind(timestamp,businessId,expectedRevision));
    // Each revision CAS must abort the D1 batch immediately on a stale row, including earlier businesses.
    statements.push(db.prepare(`INSERT INTO owner_invitations(token_digest) SELECT 'x' WHERE changes() = 0`));
  }
  statements.push(
    db.prepare(`INSERT INTO owner_invitations(token_digest,business_id,invited_email,invited_email_key,membership_kind,created_by,created_at,expires_at)
      VALUES (?,?,?,?, 'owner', ?, ?, ?)`)
      .bind(digest,input.targetBusinessId,input.replacementEmail,emailKey,input.actorId,timestamp,expiresAt),
    delivery.statement,
    db.prepare("INSERT INTO operation_receipts(actor_id,operation_id,idempotency_key,request_sha256,response_json,created_at) VALUES (?,?,?,?,?,?)")
      .bind(input.actorId,input.operationId,input.idempotencyKey,input.requestFingerprint,JSON.stringify(response),timestamp),
    db.prepare("INSERT INTO audit_events(id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at) VALUES (?,?,?,?,?,?,?,?,?)")
      .bind(crypto.randomUUID(),input.actorId,input.operationId,input.targetBusinessId,"owner_recovery",input.oldIdentityId,"succeeded",JSON.stringify({ targetBusinessId: input.targetBusinessId, invitationId: digest }),timestamp),
  );
  const result = await db.batch(statements);
  // Statement 0 is a guard sentinel: zero inserted rows means its predicates
  // passed. The following sentinel inserts a conflicting NULL digest if either
  // compare-and-swap update did not affect its expected row.
  if (!result[1]?.meta.changes || !result[3]?.meta.changes) throw new Error("revision_conflict");
  for (let index = 0; index < affected.length; index += 1) {
    if (!result[7 + index * 2]?.meta.changes) throw new Error("revision_conflict");
  }
  return { ...response, token };
}

function assertContext(input: OwnerMutationContext): void {
  if (!input.actorId || !input.operationId || !input.idempotencyKey || !/^[a-f0-9]{64}$/.test(input.requestFingerprint)) throw new Error("invalid_operation");
}

async function prepareDelivery(preparer: InvitationDeliveryPreparer | undefined, input: InvitationDeliveryPreparationInput): Promise<PreparedInvitationDeliveryRecord> {
  if (!preparer) throw new Error("invitation_delivery_unavailable");
  return preparer(input);
}

async function assertGrantRevision(db: D1Database, businessId: string, expectedRevision: number): Promise<void> {
  if (!Number.isInteger(expectedRevision) || expectedRevision < 1) throw new Error("revision_conflict");
  const state = await db.prepare("SELECT revision FROM owner_business_grant_state WHERE business_id = ?")
    .bind(businessId).first<{ revision: number }>();
  if (!state || state.revision !== expectedRevision) throw new Error("revision_conflict");
}

async function assertBusinessMutationActor(db: D1Database, actorId: string, businessId: string): Promise<void> {
  const owner = await db.prepare(`SELECT 1 AS allowed FROM owner_identities i JOIN owner_memberships m ON m.identity_id = i.id
    WHERE i.id = ? AND i.active = 1 AND m.business_id = ? AND m.active = 1 AND m.membership_kind = 'owner'`)
    .bind(actorId, businessId).first();
  if (owner) return;
  const staff = await db.prepare(`SELECT 1 AS allowed FROM staff_business_grants g JOIN staff_identities i ON i.subject = g.subject
    WHERE g.subject = ? AND g.business_id = ? AND i.active = 1 AND i.role = 'administrator'`)
    .bind(actorId, businessId).first();
  if (!staff) throw new Error("forbidden");
}

async function readReceipt(db: D1Database, input: OwnerMutationContext): Promise<Record<string, unknown> | null> {
  const row = await db.prepare("SELECT request_sha256,response_json FROM operation_receipts WHERE actor_id = ? AND operation_id = ? AND idempotency_key = ?")
    .bind(input.actorId,input.operationId,input.idempotencyKey).first<{ request_sha256: string; response_json: string }>();
  if (!row) return null;
  if (row.request_sha256 !== input.requestFingerprint) throw new Error("idempotency_conflict");
  const response: unknown = JSON.parse(row.response_json);
  if (!isRecord(response)) throw new Error("invalid_operation_receipt");
  return { ...response, replayed: true };
}

function parseOwnerInvitationOperationResult(value: Record<string, unknown>): OwnerInvitationOperationResult {
  if (!isOwnerInvitationOperationResult(value)) throw new Error("invalid_operation_receipt");
  return value;
}

function parseOwnerInvitationRevocationResult(value: Record<string, unknown>): { invitationId: string; grantRevision: number; replayed?: boolean } {
  if (typeof value.invitationId !== "string" || typeof value.grantRevision !== "number" || !Number.isInteger(value.grantRevision)
    || (value.replayed !== undefined && typeof value.replayed !== "boolean")) throw new Error("invalid_operation_receipt");
  return {
    invitationId: value.invitationId,
    grantRevision: value.grantRevision,
    ...(value.replayed === undefined ? {} : { replayed: value.replayed }),
  };
}

function parseOwnerMembershipRevocationResult(value: Record<string, unknown>): { membershipId: string; grantRevision: number; replayed?: boolean } {
  if (typeof value.membershipId !== "string" || typeof value.grantRevision !== "number" || !Number.isInteger(value.grantRevision)
    || (value.replayed !== undefined && typeof value.replayed !== "boolean")) throw new Error("invalid_operation_receipt");
  return {
    membershipId: value.membershipId,
    grantRevision: value.grantRevision,
    ...(value.replayed === undefined ? {} : { replayed: value.replayed }),
  };
}

function isOwnerInvitationOperationResult(value: unknown): value is OwnerInvitationOperationResult {
  if (!isRecord(value)) return false;
  const result = value;
  return typeof result.invitationId === "string"
    && typeof result.expiresAt === "string"
    && typeof result.grantRevision === "number"
    && typeof result.deliveryEventId === "string"
    && result.deliveryStatus === "pending"
    && (result.token === undefined || typeof result.token === "string")
    && (result.replayed === undefined || typeof result.replayed === "boolean");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function invitationActorId(actor: InvitationActor): string {
  return actor.kind === "staff" ? actor.actorId : actor.identityId;
}

async function assertInvitationActor(db: D1Database, actor: InvitationActor, businessId: string, membershipKind: "owner" | "staff"): Promise<void> {
  if (actor.kind === "staff") {
    const row = await db.prepare(`SELECT 1 AS allowed FROM staff_business_grants g JOIN staff_identities i ON i.subject = g.subject
      WHERE g.subject = ? AND g.business_id = ? AND i.active = 1 AND i.role = 'administrator'`).bind(actor.actorId,businessId).first();
    if (!row || membershipKind !== "owner" && membershipKind !== "staff") throw new Error("forbidden");
    return;
  }
  if (membershipKind !== "staff") throw new Error("forbidden");
  const row = await db.prepare(`SELECT 1 AS allowed FROM owner_identities i JOIN owner_memberships m ON m.identity_id=i.id
    WHERE i.id=? AND i.issuer=? AND i.subject=? AND i.active=1 AND m.business_id=? AND m.active=1 AND m.membership_kind='owner'`).bind(actor.identityId,actor.issuer,actor.subject,businessId).first();
  if (!row) throw new Error("forbidden");
}
