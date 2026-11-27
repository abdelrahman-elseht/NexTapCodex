import { readBoundedBody } from "../../../../src/lib/security/bounded-body";
import type { D1Database } from "../index";
import type { OwnerAccessIdentity } from "./authorization";

type InvitationScope = {
  id: string;
  businessId: string;
  role: "owner" | "staff";
  grantRevision: number;
  identityId: string | null;
};

type RedemptionResult = {
  ok: true;
  identityId: string;
  membershipId: string;
  grantRevision: number;
};

type RedemptionResponse = { status: number; body: RedemptionResult | { error: string } };

const OPERATION = "owner.redeem_invitation";
const INVALID_INVITATION = { status: 404, body: { error: "invitation_invalid" } };

export async function redeemOwnerInvitation(
  request: Request,
  db: D1Database,
  identity: OwnerAccessIdentity & { email: string },
): Promise<RedemptionResponse> {
  const origin = request.headers.get("origin");
  const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (origin && origin !== new URL(request.url).origin) return { status: 403, body: { error: "forbidden" } };
  if (contentType !== "application/json") return { status: 400, body: { error: "invalid_request" } };

  const key = request.headers.get("idempotency-key") ?? "";
  const input = await parseRedemptionInput(request);
  if (!input || !/^[A-Za-z0-9._:-]{1,160}$/.test(key)) return { status: 400, body: { error: "invalid_request" } };
  const { token, expectedGrantRevision } = input;
  const emailKey = canonicalEmail(identity.email);
  if (!emailKey || !/^[A-Za-z0-9_-]{43}$/.test(token)) return INVALID_INVITATION;

  const tokenDigest = await digest(token);
  const fingerprint = await digest(JSON.stringify([identity.issuer, emailKey, tokenDigest, expectedGrantRevision]));
  const principal = [identity.issuer, identity.subject];
  const prior = await readRedemptionReceipt(db, identity, emailKey, key);
  if (prior) return replayRedemption(prior, fingerprint);

  const scope = await db.prepare(`SELECT v.id, v.business_id AS businessId, v.role,
      s.grant_revision AS grantRevision, i.id AS identityId
    FROM owner_invitations v
    JOIN owner_service_settings s ON s.business_id=v.business_id AND s.enabled=1
    LEFT JOIN owner_identities i ON i.issuer=? AND i.subject=?
    LEFT JOIN owner_memberships m ON m.business_id=v.business_id AND m.identity_id=i.id
    WHERE v.token_sha256=? AND v.email_key=? AND v.redeemed_at IS NULL AND v.revoked_at IS NULL
      AND julianday(v.expires_at) > julianday('now')
      AND (i.id IS NULL OR (i.active=1 AND i.email_key=?)) AND m.id IS NULL`)
    .bind(...principal, tokenDigest, emailKey, emailKey)
    .first<InvitationScope>();
  if (!scope) return INVALID_INVITATION;
  if (scope.grantRevision !== expectedGrantRevision) return { status: 409, body: { error: "revision_conflict" } };

  const operationId = crypto.randomUUID();
  const identityId = scope.identityId ?? crypto.randomUUID();
  const membershipId = crypto.randomUUID();
  const now = new Date().toISOString();
  const result: RedemptionResult = { ok: true, identityId, membershipId, grantRevision: expectedGrantRevision + 1 };

  // The receipt is the transaction gate. A failed predicate or conflicting key
  // leaves no marker for the remaining statements in this batch.
  const receiptExists = "EXISTS (SELECT 1 FROM owner_operation_receipts WHERE operation_id=?)";
  const writes = await db.batch([
    db.prepare(`INSERT INTO owner_operation_receipts
        (actor_subject, operation, idempotency_key, request_fingerprint, operation_id, entity_id, result_json, created_at)
      SELECT ?,?,?,?,?,?,?,?
      FROM owner_invitations v
      JOIN owner_service_settings s ON s.business_id=v.business_id AND s.enabled=1 AND s.grant_revision=?
      LEFT JOIN owner_identities i ON i.issuer=? AND i.subject=?
      LEFT JOIN owner_memberships m ON m.business_id=v.business_id AND m.identity_id=i.id
      WHERE v.id=? AND v.business_id=? AND v.role=? AND v.token_sha256=? AND v.email_key=?
        AND v.redeemed_at IS NULL AND v.revoked_at IS NULL AND julianday(v.expires_at) > julianday('now')
        AND i.id IS ? AND (i.id IS NULL OR (i.active=1 AND i.email_key=?)) AND m.id IS NULL
      ON CONFLICT(actor_subject,operation,idempotency_key) DO NOTHING`)
      .bind(identity.subject, OPERATION, key, fingerprint, operationId, membershipId, JSON.stringify(result), now,
        expectedGrantRevision, ...principal, scope.id, scope.businessId, scope.role, tokenDigest, emailKey, scope.identityId, emailKey),
    db.prepare(`INSERT INTO owner_identities (id, issuer, subject, email, email_key, created_at, updated_at)
      SELECT ?,?,?,?,?,?,? WHERE ? IS NULL AND ${receiptExists}`)
      .bind(identityId, ...principal, identity.email, emailKey, now, now, scope.identityId, operationId),
    db.prepare(`INSERT INTO owner_memberships (id, business_id, identity_id, role, created_at, updated_at)
      SELECT ?,?,?,?,?,? WHERE ${receiptExists}`)
      .bind(membershipId, scope.businessId, identityId, scope.role, now, now, operationId),
    db.prepare(`UPDATE owner_invitations SET redeemed_identity_id=?, redeemed_at=?
      WHERE id=? AND ${receiptExists}`)
      .bind(identityId, now, scope.id, operationId),
    db.prepare(`UPDATE owner_service_settings SET grant_revision=grant_revision+1, updated_by_subject=?, updated_at=?
      WHERE business_id=? AND ${receiptExists}`)
      .bind(identity.subject, now, scope.businessId, operationId),
    db.prepare(`INSERT INTO audit_events (id, actor_subject, action, entity_type, entity_id, details_json, created_at)
      SELECT ?,?,'owner.invitation_redeemed','invitation',?,?,? WHERE ${receiptExists}`)
      .bind(operationId, identity.subject, scope.id, JSON.stringify({ businessId: scope.businessId, role: scope.role }), now, operationId),
  ]);
  if (writes.some((write) => !write.success)) return { status: 503, body: { error: "storage_unavailable" } };
  if (writes[0]?.meta.changes === 1) return { status: 200, body: result };

  const racedReceipt = await readRedemptionReceipt(db, identity, emailKey, key);
  return racedReceipt ? replayRedemption(racedReceipt, fingerprint) : INVALID_INVITATION;
}

async function readRedemptionReceipt(
  db: D1Database,
  identity: OwnerAccessIdentity,
  emailKey: string,
  key: string,
): Promise<{ fingerprint: string; result: string; active: number | null } | null> {
  const principal = [identity.issuer, identity.subject];
  return db.prepare(`SELECT r.request_fingerprint AS fingerprint, r.result_json AS result,
      i.active=1 AND i.email_key=? AND m.active=1 AND s.enabled=1 AS active
    FROM owner_operation_receipts r
    LEFT JOIN owner_memberships m ON m.id=r.entity_id
    LEFT JOIN owner_identities i ON i.id=m.identity_id AND i.issuer=? AND i.subject=?
    LEFT JOIN owner_service_settings s ON s.business_id=m.business_id
    WHERE r.actor_subject=? AND r.operation=? AND r.idempotency_key=?`)
    .bind(emailKey, ...principal, identity.subject, OPERATION, key)
    .first<{ fingerprint: string; result: string; active: number | null }>();
}

function replayRedemption(
  receipt: { fingerprint: string; result: string; active: number | null },
  fingerprint: string,
): RedemptionResponse {
  if (receipt.fingerprint !== fingerprint) return { status: 409, body: { error: "idempotency_conflict" } };
  if (receipt.active !== 1) return INVALID_INVITATION;
  return { status: 200, body: JSON.parse(receipt.result) as RedemptionResult };
}

async function parseRedemptionInput(request: Request): Promise<{ token: string; expectedGrantRevision: number } | null> {
  try {
    const bytes = await readBoundedBody(request, 1024);
    const input = JSON.parse(new TextDecoder().decode(bytes)) as { token?: unknown; expectedGrantRevision?: unknown } | null;
    if (typeof input?.token === "string" && typeof input.expectedGrantRevision === "number"
      && Number.isSafeInteger(input.expectedGrantRevision) && input.expectedGrantRevision >= 0) {
      return { token: input.token, expectedGrantRevision: input.expectedGrantRevision };
    }
  } catch {
    return null;
  }
  return null;
}

function canonicalEmail(email: string): string | null {
  if (email.length > 320 || !/^[^\s@]{1,64}@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  const [local, domain] = email.split("@");
  return domain.length <= 255 ? `${local}@${domain.toLowerCase()}` : null;
}

async function digest(value: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
