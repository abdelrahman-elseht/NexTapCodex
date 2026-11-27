import { authorizeStaffOperation, type StaffIdentity } from "./auth";
import type { D1Database, D1PreparedStatement, Env } from "./index";
import { isTemplate, presetSections, safeContentUrl } from "../../../src/lib/business/content";
import { sectionDefaults, sectionTitles } from "../../../src/lib/business/section-defaults";
import { serializePublicationSnapshot } from "./publication-snapshot";
import { BodyLimitError, MissingBodyError, readBoundedBody } from "../../../src/lib/security/bounded-body";
import { MAX_DIMENSION, MAX_PIXELS, MAX_TRANSPORT_BYTES } from "../../../src/lib/media/limits";
import { inspectStillRaster } from "../../../src/lib/media/inspect";
import { activatePublication } from "./publication/activation";
import { createWorkerImageTransformer } from "./publication/media/worker-transformer";
import { buildAllBusinessPagesExport, buildActivePagesExport } from "./publication/static-pages/source";
import { buildPagesProjectSnapshot, composePagesProjectSnapshot, type PagesPromotionProvider } from "./publication/static-pages/promotion";
import { acquirePagesTargetLease, assertPagesTargetLease, claimPagesTargetPhase, releasePagesTargetPhaseClaim, releaseTerminalPagesTargetLease, renewPagesTargetLease, renewPagesTargetPhaseClaim } from "./publication/pages-target-lease";
import { hasCompletedReplacementDeletion, prepareRollback, renderRollbackWithAvailableMedia } from "./publication/recovery/rollback";
import { hashSerializedManifest, sha256Hex } from "./publication/manifest";
import { sendOwnerInvitation } from "./owner-service/invitation-delivery";
import { isProfilePaletteId, isProfileTemplateId } from "../../../src/lib/business/profile-registry";

const ALLOWED_CAPABILITIES = new Set(["read", "edit", "media", "publish", "inventory", "export", "delete"]);
const ALLOWED_SECTIONS = new Set(["hero", "about", "hours", "contact", "quick_actions", "social", "payments", "links", "services", "gallery", "reviews", "branch", "faq", "testimonials"]);
const ASSIGNABLE_MODULES = ["profile", "gallery", "branches", "catalog"] as const;
const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9])?$/;
const MAX_ADMIN_BODY_BYTES = 1_000_000;
const RECEIPT_GATE = "EXISTS (SELECT 1 FROM operation_receipts WHERE actor_subject = ? AND operation = ? AND idempotency_key = ? AND request_fingerprint = ? AND created_at = ?)";
type StaffRow = { active: number; capability: string; business_id: string | null };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}

function safeId(value: string): boolean { return /^[A-Za-z0-9_-]{1,120}$/.test(value); }

type JsonBodyResult = { ok: true; body: unknown } | { ok: false; response: Response };

async function readJsonBody(request: Request): Promise<JsonBodyResult> {
  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null && Number(declaredLength) > MAX_ADMIN_BODY_BYTES) {
    return { ok: false, response: json({ error: "payload_too_large" }, 413) };
  }
  const reader = request.body?.getReader();
  if (!reader) return { ok: false, response: json({ error: "invalid_json" }, 400) };
  const chunks: Uint8Array[] = [];
  let byteLength = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    byteLength += chunk.value.byteLength;
    if (byteLength > MAX_ADMIN_BODY_BYTES) {
      await reader.cancel();
      return { ok: false, response: json({ error: "payload_too_large" }, 413) };
    }
    chunks.push(chunk.value);
  }
  const bytes = new Uint8Array(byteLength);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try {
    return { ok: true, body: JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) };
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) return { ok: false, response: json({ error: "invalid_json" }, 400) };
    throw error;
  }
}

type MutationReceipt = { request_fingerprint: string; result_json: string; entity_id?: string };
async function readMutationReceipt(env: Env, identity: StaffIdentity, operation: string, key: string): Promise<MutationReceipt | null> {
  return env.NEXTAP_DB.prepare("SELECT request_fingerprint, result_json, entity_id FROM operation_receipts WHERE actor_subject = ? AND operation = ? AND idempotency_key = ?")
    .bind(identity.subject, operation, key).first<MutationReceipt>();
}

export async function loadStaffIdentity(db: D1Database, subject: string, appEnv?: "development" | "staging"): Promise<StaffIdentity | null> {
  try {
    const columns = await db.prepare("PRAGMA table_info(staff_identities)").all<{ name: string }>();
    const names = new Set((columns.results ?? []).map((column) => column.name));
    if (names.has("subject") && names.has("active")) {
      const rows = await db.prepare("SELECT i.active, c.capability, c.business_id FROM staff_identities i LEFT JOIN staff_capabilities c ON c.subject = i.subject WHERE i.subject = ? ORDER BY c.business_id, c.capability")
        .bind(subject).all<StaffRow>();
      return staffIdentityFromRows(subject, rows.results ?? []);
    }
    if (names.has("id") && names.has("access_sub") && names.has("status")) {
      const rows = await db.prepare("SELECT CASE WHEN i.status = 'active' THEN 1 ELSE 0 END AS active, CASE WHEN c.capability = 'staging:read' AND ? = 'staging' THEN 'read' WHEN ? = 'staging' AND substr(c.capability, 1, 16) = 'staging:publish:' AND substr(c.capability, 17) <> '' AND substr(c.capability, 17) NOT GLOB '*[^A-Za-z0-9_-]*' THEN 'publish' ELSE NULL END AS capability, CASE WHEN ? = 'staging' AND substr(c.capability, 1, 16) = 'staging:publish:' AND substr(c.capability, 17) <> '' AND substr(c.capability, 17) NOT GLOB '*[^A-Za-z0-9_-]*' THEN substr(c.capability, 17) ELSE NULL END AS business_id FROM staff_identities i LEFT JOIN staff_capabilities c ON c.staff_id = i.id WHERE i.access_sub = ? ORDER BY c.capability")
        .bind(appEnv ?? "", appEnv ?? "", appEnv ?? "", subject).all<StaffRow>();
      return staffIdentityFromRows(subject, rows.results ?? []);
    }
    return null;
  } catch {
    return null;
  }
}

function staffIdentityFromRows(subject: string, rows: StaffRow[]): StaffIdentity | null {
  if (!rows.length) return null;
  const globalCapabilities = new Set<string>();
  const businessCapabilities: Record<string, string[]> = {};
  for (const row of rows) {
    if (row.capability && ALLOWED_CAPABILITIES.has(row.capability)) {
      if (row.business_id === null) globalCapabilities.add(row.capability);
      else (businessCapabilities[row.business_id] ??= []).push(row.capability);
    }
  }
  return { subject, active: rows[0].active === 1, globalCapabilities: [...globalCapabilities], businessCapabilities };
}

function authorize(identity: StaffIdentity, capability: string, businessId: string): Response | null {
  const decision = authorizeStaffOperation({ identity, capability, scope: { kind: "business", businessId } });
  return decision.allowed ? null : json({ error: "forbidden" }, 403);
}

export async function handleAdmin(request: Request, env: Env, identity: StaffIdentity, pagesPromotion?: import("./publication/static-pages/promotion").PagesPromotionProvider): Promise<Response> {
  const parts = new URL(request.url).pathname.split("/").filter(Boolean);
  if (parts[0] !== "admin" || parts[1] !== "businesses") return json({ error: "not_found" }, 404);
  if (parts.length === 2 && request.method === "GET") return listBusinesses(env, identity);
  if (parts.length === 2 && request.method === "POST") return createBusiness(request, env, identity);
  if (!parts[2] || !safeId(parts[2])) return json({ error: "not_found" }, 404);
  const businessId = parts[2];
  if (parts.length === 4 && parts[3] === "owner-invitations" && request.method === "GET") return listAdminOwnerInvitations(env, identity, businessId);
  if (parts.length === 4 && parts[3] === "owner-invitations" && request.method === "POST") return issueOwnerInvitation(request, env, identity, businessId);
  if (parts.length === 6 && parts[3] === "owner-invitations" && safeId(parts[4]) && parts[5] === "resend" && request.method === "POST") return resendAdminOwnerInvitation(request, env, identity, businessId, parts[4]);
  if (parts.length === 4 && parts[3] === "owner-recovery" && request.method === "POST") return reissueOwnerRecovery(request, env, identity, businessId);
  if (parts.length === 5 && parts[3] === "owner-memberships" && safeId(parts[4]) && request.method === "DELETE") return revokeOwnerMembership(request, env, identity, businessId, parts[4]);
  if (parts.length === 5 && parts[3] === "owner-invitations" && parts[4] === "resend" && request.method === "POST") return json({ error: "invitation_id_required" }, 400);
  if (parts.length === 3 && request.method === "GET") return readBusiness(env, identity, businessId);
  if (parts.length === 4 && parts[3] === "owner-service" && request.method === "PUT") return updateOwnerService(request, env, identity, businessId);
  if (parts.length === 6 && parts[3] === "pages" && safeId(parts[4]) && parts[5] === "takedown" && request.method === "POST") return takedownPage(request, env, identity, businessId, parts[4], pagesPromotion);
  if (parts.length === 6 && parts[3] === "pages" && safeId(parts[4]) && parts[5] === "modules" && request.method === "GET") return readPageModules(env, identity, businessId, parts[4]);
  if (parts.length === 6 && parts[3] === "pages" && safeId(parts[4]) && parts[5] === "modules" && request.method === "PUT") return updatePageModules(request, env, identity, businessId, parts[4]);
  if (parts.length === 4 && parts[3] === "pages-export" && request.method === "GET") return exportActivePages(request, env, identity, businessId);
  if (parts.length === 4 && parts[3] === "media" && request.method === "POST") return uploadPrivateMedia(request, env, identity, businessId);
  if (parts.length === 4 && parts[3] === "preview" && request.method === "GET") return previewDraft(request, env, identity, businessId);
  if (parts.length === 4 && parts[3] === "publication-candidates" && request.method === "POST") return preparePublicationCandidate(request, env, identity, businessId);
  if (parts.length === 7 && parts[3] === "pages" && safeId(parts[4]) && parts[5] === "publications" && safeId(parts[6]) && request.method === "POST") return rollbackPublication(request, env, identity, businessId, parts[4], parts[6], pagesPromotion);
  if (parts.length === 6 && parts[3] === "publication-candidates" && safeId(parts[4]) && parts[5] === "activate" && request.method === "POST") return activatePublicationCandidate(request, env, identity, businessId, parts[4]);
  if (parts.length === 4 && parts[3] === "draft" && request.method === "PUT") return updateDraft(request, env, identity, businessId);
  if (parts.length === 4 && parts[3] === "branches" && request.method === "POST") return createBranch(request, env, identity, businessId);
  return json({ error: "not_found" }, 404);
}

async function issueOwnerInvitation(request: Request, env: Env, identity: StaffIdentity, businessId: string): Promise<Response> {
  const denied = authorize(identity, "edit", businessId);
  if (denied) return denied;
  const key = validatedIdempotencyKey(request);
  const expectedRevision = Number(request.headers.get("x-expected-grant-revision"));
  if (!key || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0) return json({ error: "invalid_request" }, 400);
  const parsed = await readJsonBody(request);
  if (!parsed.ok || !parsed.body || typeof parsed.body !== "object") return parsed.ok ? json({ error: "invalid_request" }, 400) : parsed.response;
  const email = (parsed.body as { email?: unknown }).email;
  if (typeof email !== "string" || !canonicalInvitationEmail(email)) return json({ error: "invalid_email" }, 400);
  const emailKey = canonicalInvitationEmail(email)!;
  const fingerprint = await sha256(JSON.stringify({ businessId, emailKey, expectedRevision }));
  const prior = await env.NEXTAP_DB.prepare(`SELECT request_fingerprint AS request_fingerprint,result_json AS result_json
    FROM owner_operation_receipts WHERE actor_subject=? AND operation='admin.issue_owner_invitation' AND idempotency_key=?`)
    .bind(identity.subject, key).first<MutationReceipt>();
  if (prior) return replayMutationReceipt(prior, fingerprint);
  const revision = await env.NEXTAP_DB.prepare("SELECT grant_revision FROM owner_service_settings WHERE business_id=? AND enabled=1")
    .bind(businessId).first<{ grant_revision: number }>();
  if (!revision || revision.grant_revision !== expectedRevision) return json({ error: "revision_conflict" }, 409);
  const invitationId = crypto.randomUUID();
  const operationId = crypto.randomUUID();
  const requestId = crypto.randomUUID();
  const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
  const token = btoa(Array.from(tokenBytes, (byte) => String.fromCharCode(byte)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const expiresAt = new Date(Date.now() + 7 * 86400000).toISOString();
  const now = new Date().toISOString();
  const resultBody = { ok: true, invitationId, expiresAt, grantRevision: expectedRevision + 1 };
  const receipt = await env.NEXTAP_DB.batch([
    env.NEXTAP_DB.prepare(`INSERT INTO owner_operation_receipts(actor_subject,operation,idempotency_key,request_fingerprint,operation_id,entity_id,result_json,created_at)
      SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM owner_service_settings WHERE business_id=? AND enabled=1 AND grant_revision=?)
      ON CONFLICT(actor_subject,operation,idempotency_key) DO NOTHING`).bind(identity.subject, "admin.issue_owner_invitation", key, fingerprint, operationId, invitationId, JSON.stringify(resultBody), now, businessId, expectedRevision),
    env.NEXTAP_DB.prepare(`UPDATE owner_service_settings SET grant_revision=grant_revision+1,updated_by_subject=?,updated_at=? WHERE business_id=? AND enabled=1 AND grant_revision=?
      AND EXISTS(SELECT 1 FROM owner_operation_receipts WHERE actor_subject=? AND operation=? AND idempotency_key=? AND operation_id=?)`)
      .bind(identity.subject, now, businessId, expectedRevision, identity.subject, "admin.issue_owner_invitation", key, operationId),
    env.NEXTAP_DB.prepare(`UPDATE owner_invitations SET revoked_at=? WHERE business_id=? AND email_key=? AND role='owner' AND redeemed_at IS NULL AND revoked_at IS NULL
      AND EXISTS(SELECT 1 FROM owner_operation_receipts WHERE actor_subject=? AND operation=? AND idempotency_key=? AND operation_id=?)`)
      .bind(now, businessId, emailKey, identity.subject, "admin.issue_owner_invitation", key, operationId),
    env.NEXTAP_DB.prepare(`INSERT INTO owner_invitations(id,business_id,email,email_key,role,token_sha256,invited_by_subject,expires_at,created_at)
      SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM owner_operation_receipts WHERE actor_subject=? AND operation=? AND idempotency_key=? AND operation_id=?)`)
      .bind(invitationId, businessId, email, emailKey, "owner", await sha256(token), identity.subject, expiresAt, now, identity.subject, "admin.issue_owner_invitation", key, operationId),
    env.NEXTAP_DB.prepare(`INSERT INTO audit_events(id,actor_subject,action,entity_type,entity_id,details_json,created_at)
      SELECT ?,?,'admin.owner_invitation_issued','invitation',?,?,? WHERE EXISTS(SELECT 1 FROM owner_operation_receipts WHERE actor_subject=? AND operation=? AND idempotency_key=? AND operation_id=?)`)
      .bind(operationId, identity.subject, invitationId, JSON.stringify({ businessId, role: "owner" }), now, identity.subject, "admin.issue_owner_invitation", key, operationId),
  ]);
  if (receipt[0]?.meta.changes !== 1 || receipt[1]?.meta.changes !== 1 || receipt[3]?.meta.changes !== 1) return json({ error: "revision_conflict", requestId }, 409);
  let delivered = false;
  try { delivered = await sendOwnerInvitation(env, { email, token, invitationId }); } catch { delivered = false; }
  const response = delivered ? json(resultBody) : json({ error: "delivery_unavailable", requestId }, 503);
  response.headers.set("x-request-id", requestId);
  return response;
}

async function listAdminOwnerInvitations(env: Env, identity: StaffIdentity, businessId: string): Promise<Response> {
  const denied = authorize(identity, "read", businessId);
  if (denied) return denied;
  const result = await env.NEXTAP_DB.prepare(`SELECT id,email,expires_at AS expiresAt,created_at AS createdAt,
      redeemed_at IS NOT NULL AS redeemed,revoked_at IS NOT NULL AS revoked
    FROM owner_invitations WHERE business_id=? AND role='owner' ORDER BY created_at DESC LIMIT 100`)
    .bind(businessId).all<Record<string, unknown>>();
  return result.success ? json({ invitations: result.results ?? [] }) : json({ error: "storage_unavailable" }, 503);
}

async function resendAdminOwnerInvitation(request: Request, env: Env, identity: StaffIdentity, businessId: string, invitationId: string): Promise<Response> {
  const denied = authorize(identity, "edit", businessId);
  if (denied) return denied;
  const key = validatedIdempotencyKey(request);
  const expectedRevision = Number(request.headers.get("x-expected-grant-revision"));
  if (!key || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0) return json({ error: "invalid_request" }, 400);
  const invitation = await env.NEXTAP_DB.prepare(`SELECT email,email_key AS emailKey FROM owner_invitations WHERE id=? AND business_id=? AND role='owner'
    AND redeemed_at IS NULL AND revoked_at IS NULL AND expires_at>?`).bind(invitationId, businessId, new Date().toISOString())
    .first<{ email: string; emailKey: string }>();
  if (!invitation) return json({ error: "invitation_invalid" }, 404);
  const fingerprint = await sha256(JSON.stringify({ businessId, invitationId, expectedRevision }));
  const prior = await env.NEXTAP_DB.prepare(`SELECT request_fingerprint AS request_fingerprint,result_json AS result_json FROM owner_operation_receipts
    WHERE actor_subject=? AND operation='admin.resend_owner_invitation' AND idempotency_key=?`).bind(identity.subject, key).first<MutationReceipt>();
  if (prior) return replayMutationReceipt(prior, fingerprint);
  const invitationIdNext = crypto.randomUUID();
  const operationId = crypto.randomUUID();
  const requestId = crypto.randomUUID();
  const randomBytes = crypto.getRandomValues(new Uint8Array(32));
  const token = btoa(Array.from(randomBytes, (byte) => String.fromCharCode(byte)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 7 * 86400000).toISOString();
  const responseBody = { ok: true, invitationId: invitationIdNext, expiresAt, grantRevision: expectedRevision + 1 };
  const gate = "EXISTS(SELECT 1 FROM owner_operation_receipts WHERE actor_subject=? AND operation='admin.resend_owner_invitation' AND idempotency_key=? AND operation_id=?)";
  const writes = await env.NEXTAP_DB.batch([
    env.NEXTAP_DB.prepare(`INSERT INTO owner_operation_receipts(actor_subject,operation,idempotency_key,request_fingerprint,operation_id,entity_id,result_json,created_at)
      SELECT ?,'admin.resend_owner_invitation',?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM owner_service_settings WHERE business_id=? AND enabled=1 AND grant_revision=?)
      ON CONFLICT(actor_subject,operation,idempotency_key) DO NOTHING`).bind(identity.subject, key, fingerprint, operationId, invitationIdNext, JSON.stringify(responseBody), now, businessId, expectedRevision),
    env.NEXTAP_DB.prepare(`UPDATE owner_service_settings SET grant_revision=grant_revision+1,updated_by_subject=?,updated_at=? WHERE business_id=? AND enabled=1 AND grant_revision=? AND ${gate}`)
      .bind(identity.subject, now, businessId, expectedRevision, identity.subject, key, operationId),
    env.NEXTAP_DB.prepare(`UPDATE owner_invitations SET revoked_at=? WHERE id=? AND business_id=? AND redeemed_at IS NULL AND revoked_at IS NULL AND expires_at>? AND ${gate}`)
      .bind(now, invitationId, businessId, now, identity.subject, key, operationId),
    env.NEXTAP_DB.prepare(`INSERT INTO owner_invitations(id,business_id,email,email_key,role,token_sha256,invited_by_subject,expires_at,created_at)
      SELECT ?,?,?,?,'owner',?,?,?,? WHERE ${gate}`)
      .bind(invitationIdNext, businessId, invitation.email, invitation.emailKey, await sha256(token), identity.subject, expiresAt, now, identity.subject, key, operationId),
    env.NEXTAP_DB.prepare(`INSERT INTO audit_events(id,actor_subject,action,entity_type,entity_id,details_json,created_at)
      SELECT ?,?,'admin.owner_invitation_resent','invitation',?,?,? WHERE ${gate}`)
      .bind(operationId, identity.subject, invitationIdNext, JSON.stringify({ businessId, role: "owner" }), now, identity.subject, key, operationId),
  ]);
  if (writes[0]?.meta.changes !== 1 || writes[1]?.meta.changes !== 1 || writes[2]?.meta.changes !== 1 || writes[3]?.meta.changes !== 1) {
    return json({ error: "revision_conflict", requestId }, 409);
  }
  let delivered = false;
  try { delivered = await sendOwnerInvitation(env, { email: invitation.email, token, invitationId: invitationIdNext }); } catch { delivered = false; }
  const response = delivered ? json(responseBody) : json({ error: "delivery_unavailable", requestId }, 503);
  response.headers.set("x-request-id", requestId);
  return response;
}

function canonicalInvitationEmail(email: string): string | null {
  const parts = email.split("@");
  if (email.length > 320 || parts.length !== 2 || parts[0].length < 1 || parts[0].length > 64
    || parts[1].length > 255 || /\s/.test(email) || !parts[1].includes(".")) return null;
  return `${parts[0]}@${parts[1].toLowerCase()}`;
}

async function reissueOwnerRecovery(request: Request, env: Env, identity: StaffIdentity, businessId: string): Promise<Response> {
  // This records the operator's mailbox-verification attestation; Access-session invalidation remains an external prerequisite for compromise cases.
  const denied = authorize(identity, "edit", businessId);
  if (denied) return denied;
  const key = validatedIdempotencyKey(request);
  const parsed = await readJsonBody(request);
  if (!key || !parsed.ok || !parsed.body || typeof parsed.body !== "object") return parsed.ok ? json({ error: "invalid_request" }, 400) : parsed.response;
  const body = parsed.body as { identityId?: unknown; email?: unknown; replacementEmailVerified?: unknown; expectedGrantRevisions?: unknown };
  const emailKey = typeof body.email === "string" ? canonicalInvitationEmail(body.email) : null;
  if (typeof body.identityId !== "string" || !safeId(body.identityId) || !emailKey || body.replacementEmailVerified !== true
    || !body.expectedGrantRevisions || typeof body.expectedGrantRevisions !== "object" || Array.isArray(body.expectedGrantRevisions)) {
    return json({ error: "invalid_request" }, 400);
  }
  const revisionMap = body.expectedGrantRevisions as Record<string, unknown>;
  if (Object.values(revisionMap).some((revision) => !Number.isSafeInteger(revision) || Number(revision) < 0)) return json({ error: "invalid_request" }, 400);
  const fingerprint = await sha256(JSON.stringify({ businessId, identityId: body.identityId, emailKey, replacementEmailVerified: true, expectedRevisions: revisionMap }));
  const prior = await env.NEXTAP_DB.prepare(`SELECT request_fingerprint AS request_fingerprint,result_json AS result_json FROM owner_operation_receipts
    WHERE actor_subject=? AND operation='admin.reissue_owner_recovery' AND idempotency_key=?`).bind(identity.subject, key).first<MutationReceipt>();
  if (prior) return replayMutationReceipt(prior, fingerprint);
  const identityRow = await env.NEXTAP_DB.prepare("SELECT id,issuer,subject,email,email_key FROM owner_identities WHERE id=? AND active=1")
    .bind(body.identityId).first<{ id: string; issuer: string; subject: string; email: string; email_key: string }>();
  if (!identityRow) return json({ error: "recovery_invalid" }, 404);
  const memberships = await env.NEXTAP_DB.prepare(`SELECT m.business_id AS businessId FROM owner_memberships m
    WHERE m.identity_id=? AND m.active=1 ORDER BY m.business_id`).bind(body.identityId).all<{ businessId: string }>();
  const businessIds = (memberships.results ?? []).map((membership) => membership.businessId);
  if (!businessIds.includes(businessId) || businessIds.length === 0
    || businessIds.length !== Object.keys(revisionMap).length || businessIds.some((id) => !Object.hasOwn(revisionMap, id))) return json({ error: "recovery_invalid" }, 404);
  const placeholders = businessIds.map(() => "?").join(",");
  const settings = await env.NEXTAP_DB.prepare(`SELECT business_id AS businessId,grant_revision AS grantRevision FROM owner_service_settings WHERE business_id IN (${placeholders})`)
    .bind(...businessIds).all<{ businessId: string; grantRevision: number }>();
  if ((settings.results ?? []).length !== businessIds.length) return json({ error: "recovery_invalid" }, 404);
  const expectedRevisions = Object.fromEntries(businessIds.map((id) => [id, Number(revisionMap[id])]));
  if ((settings.results ?? []).some((row) => expectedRevisions[row.businessId] !== row.grantRevision)) return json({ error: "revision_conflict" }, 409);
  const invitationId = crypto.randomUUID();
  const operationId = crypto.randomUUID();
  const requestId = crypto.randomUUID();
  const randomBytes = crypto.getRandomValues(new Uint8Array(32));
  const token = btoa(Array.from(randomBytes, (byte) => String.fromCharCode(byte)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const tokenDigest = await sha256(token);
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 7 * 86400000).toISOString();
  const revisionsMatch = businessIds.map(() => "EXISTS(SELECT 1 FROM owner_service_settings WHERE business_id=? AND grant_revision=?)").join(" AND ");
  const revisionValues = businessIds.flatMap((id) => [id, expectedRevisions[id]]);
  const receiptGate = "EXISTS(SELECT 1 FROM owner_operation_receipts WHERE actor_subject=? AND operation='admin.reissue_owner_recovery' AND idempotency_key=? AND operation_id=?)";
  const safeResult = { ok: true, invitationId, expiresAt, grantRevisions: Object.fromEntries(businessIds.map((id) => [id, expectedRevisions[id] + 1])) };
  const writeResults = await env.NEXTAP_DB.batch([
    env.NEXTAP_DB.prepare(`INSERT INTO owner_operation_receipts(actor_subject,operation,idempotency_key,request_fingerprint,operation_id,entity_id,result_json,created_at)
      SELECT ?,'admin.reissue_owner_recovery',?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM owner_identities WHERE id=? AND active=1)
      AND EXISTS(SELECT 1 FROM owner_memberships WHERE identity_id=? AND business_id=? AND active=1 AND role='owner') AND ${revisionsMatch}
      ON CONFLICT(actor_subject,operation,idempotency_key) DO NOTHING`)
      .bind(identity.subject, key, fingerprint, operationId, invitationId, JSON.stringify(safeResult), now, identityRow.id, identityRow.id, businessId, ...revisionValues),
    env.NEXTAP_DB.prepare(`UPDATE owner_identities SET active=0,updated_at=? WHERE id=? AND active=1 AND ${receiptGate}`)
      .bind(now, identityRow.id, identity.subject, key, operationId),
    env.NEXTAP_DB.prepare(`UPDATE owner_memberships SET active=0,updated_at=? WHERE identity_id=? AND active=1 AND ${receiptGate}`)
      .bind(now, identityRow.id, identity.subject, key, operationId),
    env.NEXTAP_DB.prepare(`DELETE FROM owner_page_grants WHERE membership_id IN (SELECT id FROM owner_memberships WHERE identity_id=?) AND ${receiptGate}`)
      .bind(identityRow.id, identity.subject, key, operationId),
    env.NEXTAP_DB.prepare(`UPDATE owner_invitations SET revoked_at=? WHERE business_id IN (${placeholders}) AND redeemed_at IS NULL AND revoked_at IS NULL AND ${receiptGate}`)
      .bind(now, ...businessIds, identity.subject, key, operationId),
    env.NEXTAP_DB.prepare(`UPDATE owner_service_settings SET grant_revision=grant_revision+1,updated_by_subject=?,updated_at=? WHERE business_id IN (${placeholders}) AND ${receiptGate}`)
      .bind(identity.subject, now, ...businessIds, identity.subject, key, operationId),
    env.NEXTAP_DB.prepare(`INSERT INTO owner_invitations(id,business_id,email,email_key,role,token_sha256,invited_by_subject,expires_at,created_at)
      SELECT ?,?,?,?,?,?,?,?,? WHERE ${receiptGate}`)
      .bind(invitationId, businessId, body.email, emailKey, "owner", tokenDigest, identity.subject, expiresAt, now, identity.subject, key, operationId),
    env.NEXTAP_DB.prepare(`INSERT INTO audit_events(id,actor_subject,action,entity_type,entity_id,details_json,created_at)
      SELECT ?,?,'admin.owner_recovery_reissued','owner_identity',?,?,? WHERE ${receiptGate}`)
      .bind(operationId, identity.subject, identityRow.id, JSON.stringify({ businessId, affectedBusinessIds: businessIds, replacementEmailVerified: true }), now, identity.subject, key, operationId),
  ]);
  if (writeResults[0]?.meta.changes !== 1 || writeResults[1]?.meta.changes !== 1 || writeResults[2]?.meta.changes !== businessIds.length
    || writeResults[6]?.meta.changes !== 1) return json({ error: "revision_conflict", requestId }, 409);
  let delivered = false;
  try { delivered = await sendOwnerInvitation(env, { email: body.email as string, token, invitationId }); } catch { delivered = false; }
  const response = delivered ? json(safeResult) : json({ error: "delivery_unavailable", requestId }, 503);
  response.headers.set("x-request-id", requestId);
  return response;
}

async function revokeOwnerMembership(request: Request, env: Env, identity: StaffIdentity, businessId: string, membershipId: string): Promise<Response> {
  const denied = authorize(identity, "edit", businessId);
  if (denied) return denied;
  const key = validatedIdempotencyKey(request);
  const expectedRevision = Number(request.headers.get("x-expected-grant-revision"));
  if (!key || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0) return json({ error: "invalid_request" }, 400);
  const member = await env.NEXTAP_DB.prepare(`SELECT m.identity_id AS identityId,i.email_key AS emailKey FROM owner_memberships m
    JOIN owner_identities i ON i.id=m.identity_id WHERE m.id=? AND m.business_id=? AND m.active=1`)
    .bind(membershipId, businessId).first<{ identityId: string; emailKey: string }>();
  if (!member) return json({ error: "membership_invalid" }, 404);
  const fingerprint = await sha256(JSON.stringify({ businessId, membershipId, expectedRevision }));
  const prior = await env.NEXTAP_DB.prepare(`SELECT request_fingerprint AS request_fingerprint,result_json AS result_json FROM owner_operation_receipts
    WHERE actor_subject=? AND operation='admin.revoke_owner_membership' AND idempotency_key=?`).bind(identity.subject, key).first<MutationReceipt>();
  if (prior) return replayMutationReceipt(prior, fingerprint);
  const resultBody = { ok: true, membershipId, grantRevision: expectedRevision + 1 };
  const operationId = crypto.randomUUID();
  const now = new Date().toISOString();
  const gate = "EXISTS(SELECT 1 FROM owner_operation_receipts WHERE actor_subject=? AND operation='admin.revoke_owner_membership' AND idempotency_key=? AND operation_id=?)";
  const writes = await env.NEXTAP_DB.batch([
    env.NEXTAP_DB.prepare(`INSERT INTO owner_operation_receipts(actor_subject,operation,idempotency_key,request_fingerprint,operation_id,entity_id,result_json,created_at)
      SELECT ?,'admin.revoke_owner_membership',?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM owner_memberships WHERE id=? AND business_id=? AND active=1)
      AND EXISTS(SELECT 1 FROM owner_service_settings WHERE business_id=? AND enabled=1 AND grant_revision=?)
      ON CONFLICT(actor_subject,operation,idempotency_key) DO NOTHING`)
      .bind(identity.subject, key, fingerprint, operationId, membershipId, JSON.stringify(resultBody), now, membershipId, businessId, businessId, expectedRevision),
    env.NEXTAP_DB.prepare(`UPDATE owner_service_settings SET grant_revision=grant_revision+1,updated_by_subject=?,updated_at=?
      WHERE business_id=? AND enabled=1 AND grant_revision=? AND ${gate}`)
      .bind(identity.subject, now, businessId, expectedRevision, identity.subject, key, operationId),
    env.NEXTAP_DB.prepare(`UPDATE owner_memberships SET active=0,updated_at=? WHERE id=? AND business_id=? AND active=1 AND ${gate}`)
      .bind(now, membershipId, businessId, identity.subject, key, operationId),
    env.NEXTAP_DB.prepare(`DELETE FROM owner_page_grants WHERE membership_id=? AND business_id=? AND ${gate}`)
      .bind(membershipId, businessId, identity.subject, key, operationId),
    env.NEXTAP_DB.prepare(`UPDATE owner_invitations SET revoked_at=? WHERE business_id=? AND email_key=? AND redeemed_at IS NULL AND revoked_at IS NULL AND ${gate}`)
      .bind(now, businessId, member.emailKey, identity.subject, key, operationId),
    env.NEXTAP_DB.prepare(`UPDATE owner_identities SET active=0,updated_at=? WHERE id=? AND NOT EXISTS(SELECT 1 FROM owner_memberships WHERE identity_id=? AND active=1) AND ${gate}`)
      .bind(now, member.identityId, member.identityId, identity.subject, key, operationId),
    env.NEXTAP_DB.prepare(`INSERT INTO audit_events(id,actor_subject,action,entity_type,entity_id,details_json,created_at)
      SELECT ?,?,'admin.owner_membership_revoked','owner_membership',?,?,? WHERE ${gate}`)
      .bind(operationId, identity.subject, membershipId, JSON.stringify({ businessId }), now, identity.subject, key, operationId),
  ]);
  if (writes[0]?.meta.changes !== 1 || writes[1]?.meta.changes !== 1 || writes[2]?.meta.changes !== 1 || writes[6]?.meta.changes !== 1) {
    return json({ error: "revision_conflict" }, 409);
  }
  return json(resultBody);
}

async function updateOwnerService(request: Request, env: Env, identity: StaffIdentity, businessId: string): Promise<Response> {
  const denied = authorize(identity, "edit", businessId);
  if (denied) return denied;
  const key = validatedIdempotencyKey(request);
  if (!key) return json({ error: "invalid_idempotency_key" }, 400);
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return parsed.response;
  if (!isRecord(parsed.body) || !onlyKeys(parsed.body, ["enabled", "expectedRevision"])
    || typeof parsed.body.enabled !== "boolean" || !Number.isSafeInteger(parsed.body.expectedRevision)
    || (parsed.body.expectedRevision as number) < 0) return json({ error: "invalid_owner_service_request" }, 400);
  const operation = `admin:owner-service:${businessId}`;
  const fingerprint = await sha256(JSON.stringify({ businessId, enabled: parsed.body.enabled, expectedRevision: parsed.body.expectedRevision }));
  const prior = await readMutationReceipt(env, identity, operation, key);
  if (prior) return replayMutationReceipt(prior, fingerprint);
  const now = new Date().toISOString();
  const receiptAt = `${now}:${crypto.randomUUID()}`;
  const enabled = Number(parsed.body.enabled);
  const expectedRevision = parsed.body.expectedRevision as number;
  const gate = [identity.subject, operation, key, fingerprint, receiptAt];
  const statements = [
    env.NEXTAP_DB.prepare(`INSERT INTO operation_receipts(actor_subject,operation,idempotency_key,request_fingerprint,entity_id,result_json,created_at)
      SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM businesses WHERE id=?)
      AND COALESCE((SELECT grant_revision FROM owner_service_settings WHERE business_id=?),0)=?
      ON CONFLICT(actor_subject,operation,idempotency_key) DO NOTHING`)
      .bind(identity.subject, operation, key, fingerprint, businessId, JSON.stringify({ ok: true, businessId, enabled: Boolean(enabled), revision: expectedRevision + 1 }), receiptAt, businessId, businessId, expectedRevision),
    env.NEXTAP_DB.prepare(`INSERT INTO owner_service_settings(business_id,enabled,grant_revision,updated_by_subject,updated_at)
      SELECT ?,?,1,?,? WHERE ${RECEIPT_GATE}
      ON CONFLICT(business_id) DO UPDATE SET enabled=excluded.enabled,grant_revision=owner_service_settings.grant_revision+1,
        updated_by_subject=excluded.updated_by_subject,updated_at=excluded.updated_at
      WHERE owner_service_settings.grant_revision=?`)
      .bind(businessId, enabled, identity.subject, now, ...gate, expectedRevision),
    env.NEXTAP_DB.prepare(`INSERT INTO audit_events(id,actor_subject,action,entity_type,entity_id,details_json,created_at)
      SELECT ?,?,'owner_service.updated','business',?,?,? WHERE ${RECEIPT_GATE}`)
      .bind(crypto.randomUUID(), identity.subject, businessId, JSON.stringify({ enabled: Boolean(enabled), revision: expectedRevision + 1 }), now, ...gate),
  ];
  try {
    const results = await env.NEXTAP_DB.batch(statements);
    if (results.some((result) => !result.success)) return json({ error: "write_failed" }, 500);
  } catch { return json({ error: "write_failed" }, 500); }
  const receipt = await readMutationReceipt(env, identity, operation, key);
  if (receipt) return receipt.request_fingerprint === fingerprint ? json(JSON.parse(receipt.result_json)) : json({ error: "idempotency_conflict" }, 409);
  const current = await env.NEXTAP_DB.prepare("SELECT grant_revision FROM owner_service_settings WHERE business_id=?").bind(businessId).first<{ grant_revision: number }>();
  return current ? json({ error: "revision_conflict" }, 409) : json({ error: "not_found" }, 404);
}

async function takedownPage(request: Request, env: Env, identity: StaffIdentity, businessId: string, pageId: string, provider?: import("./publication/static-pages/promotion").PagesPromotionProvider): Promise<Response> {
  const denied = authorize(identity, "publish", businessId);
  if (denied) return denied;
  const key = validatedIdempotencyKey(request);
  if (!key) return json({ error: "invalid_idempotency_key" }, 400);
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return parsed.response;
  if (!isRecord(parsed.body) || !onlyKeys(parsed.body, ["expectedPublicationId", "expectedVersion"])
    || !(parsed.body.expectedPublicationId === null || typeof parsed.body.expectedPublicationId === "string" && safeId(parsed.body.expectedPublicationId))
    || !Number.isSafeInteger(parsed.body.expectedVersion) || (parsed.body.expectedVersion as number) < 0) return json({ error: "invalid_takedown_request" }, 400);
  if (!provider) return json({ error: "takedown_unavailable" }, 503);
  const current = await env.NEXTAP_DB.prepare(`SELECT p.published_publication_id,p.is_active,
    (SELECT version FROM page_publications WHERE id=p.published_publication_id AND page_id=p.id) active_version
    FROM business_pages p WHERE p.id=? AND p.business_id=?`).bind(pageId,businessId).first<{ published_publication_id: string | null; is_active: number; active_version: number | null }>();
  if (!current) return json({ error: "page_not_found" }, 404);
  if (current.published_publication_id !== parsed.body.expectedPublicationId || (current.active_version ?? 0) !== parsed.body.expectedVersion) return json({ error: "publication_conflict" }, 409);
  const result = await promoteTakedown({ env, identity, businessId, pageId, expectedPublicationId: current.published_publication_id, expectedVersion: current.active_version ?? 0, key, provider });
  return json(result.body, result.status);
}

async function promoteTakedown(input: { env: Env; identity: StaffIdentity; businessId: string; pageId: string; expectedPublicationId: string | null; expectedVersion: number; key: string; provider: import("./publication/static-pages/promotion").PagesPromotionProvider }): Promise<{ body: unknown; status: number }> {
  const { env, identity, businessId, pageId, expectedPublicationId, expectedVersion, key, provider } = input;
  const operation = `admin:publication:takedown:${pageId}`;
  const fingerprint = await sha256(JSON.stringify({ businessId, pageId, expectedPublicationId, expectedVersion }));
  const prior = await readMutationReceipt(env, identity, operation, key);
  if (prior) return prior.request_fingerprint === fingerprint ? { body: JSON.parse(prior.result_json), status: 200 } : { body: { error: "idempotency_conflict" }, status: 409 };
  let active;
  try { active = await buildAllBusinessPagesExport({ db: env.NEXTAP_DB, publicMedia: env.NEXTAP_PUBLIC_MEDIA, mediaBaseUrl: env.NEXTAP_PUBLIC_MEDIA_BASE_URL, webAnalyticsToken: env.CLOUDFLARE_WEB_ANALYTICS_TOKEN }); }
  catch { return { body: { error: "takedown_unavailable" }, status: 503 }; }
  const remaining = active.publications.filter((publication) => publication.pageId !== pageId);
  const project = await buildPagesProjectSnapshot(remaining, active.recoveryHtml);
  const operationId = `takedown_${fingerprint.slice(0, 24)}`;
  const now = new Date().toISOString();
  const lease = await acquirePagesTargetLease(env.NEXTAP_DB, { operationId, leaseOwner: identity.subject, now, leaseExpiresAt: new Date(Date.parse(now) + 60_000).toISOString() });
  if (lease.status !== "acquired") return { body: { error: "takedown_unavailable", phase: "lease" }, status: 503 };
  const leaseInput = { operationId, leaseOwner: identity.subject, fencingGeneration: lease.fencingGeneration };
  const assertLease = () => assertPagesTargetLease(env.NEXTAP_DB, { ...leaseInput, now: new Date().toISOString() });
  const renewLease = async () => {
    const time = new Date().toISOString();
    return renewPagesTargetLease(env.NEXTAP_DB, { ...leaseInput, now: time, leaseExpiresAt: new Date(Date.parse(time) + 60_000).toISOString() });
  };
  let terminalStatus: "failed" | "delivered" = "failed";
  try {
    const prepared = await provider.prepare({ ...leaseInput, pageId, candidateId: operationId, publicationId: `takedown_${fingerprint.slice(0,32)}`, expectedCurrentPublicationId: expectedPublicationId, artifacts: project.artifacts, expectedRoutes: project.expectedRoutes, renewLease });
    if (prepared.status !== "prepared" || !prepared.previewDeploymentId || prepared.verifiedRouteCount !== project.expectedRoutes.length || !await assertLease()) return { body: { error: "takedown_unavailable", phase: "preview" }, status: 503 };
    const promoted = await provider.promoteProduction({ ...leaseInput, pageId, candidateId: operationId, publicationId: `takedown_${fingerprint.slice(0,32)}`, expectedCurrentPublicationId: expectedPublicationId, artifacts: project.artifacts, expectedRoutes: project.expectedRoutes, previewDeploymentId: prepared.previewDeploymentId, verifiedRouteCount: prepared.verifiedRouteCount, renewLease });
    if (promoted.status !== "delivered" || !await assertLease()) return { body: { error: "takedown_unavailable", phase: "production" }, status: 503 };
    const committed = await commitTakedownDelivery({ env, identity, businessId, pageId, expectedPublicationId, expectedVersion, key, operation, fingerprint });
    if (committed.status !== 200) return committed;
    terminalStatus = "delivered";
    return committed;
  } catch { return { body: { error: "takedown_unavailable" }, status: 503 }; }
  finally { await releaseTerminalPagesTargetLease(env.NEXTAP_DB, { ...leaseInput, terminalStatus, now: new Date().toISOString() }); }
}

async function commitTakedownDelivery(input: { env: Env; identity: StaffIdentity; businessId: string; pageId: string; expectedPublicationId: string | null; expectedVersion: number; key: string; operation: string; fingerprint: string }): Promise<{ body: unknown; status: number }> {
  const { env, identity, businessId, pageId, expectedPublicationId, expectedVersion, key, operation, fingerprint } = input;
  const at = new Date().toISOString();
  const receiptAt = `${at}:${crypto.randomUUID()}`;
  const gate = [identity.subject, operation, key, fingerprint, receiptAt];
  const response = { ok: true, businessId, pageId, active: false, status: "delivered" };
  const writes = await env.NEXTAP_DB.batch([
    env.NEXTAP_DB.prepare(`INSERT INTO operation_receipts(actor_subject,operation,idempotency_key,request_fingerprint,entity_id,result_json,created_at)
      SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM business_pages p WHERE p.id=? AND p.business_id=?
        AND p.published_publication_id IS ? AND COALESCE((SELECT version FROM page_publications WHERE id=p.published_publication_id),0)=?)
      ON CONFLICT(actor_subject,operation,idempotency_key) DO NOTHING`).bind(identity.subject,operation,key,fingerprint,pageId,JSON.stringify(response),receiptAt,pageId,businessId,expectedPublicationId,expectedVersion),
    env.NEXTAP_DB.prepare(`UPDATE business_pages SET is_active=0,updated_at=? WHERE id=? AND business_id=? AND published_publication_id IS ?
      AND COALESCE((SELECT version FROM page_publications WHERE id=published_publication_id),0)=? AND ${RECEIPT_GATE}`).bind(at,pageId,businessId,expectedPublicationId,expectedVersion,...gate),
    env.NEXTAP_DB.prepare(`INSERT INTO audit_events(id,actor_subject,action,entity_type,entity_id,details_json,created_at)
      SELECT ?,?,'publication.taken_down','business_page',?,?,? WHERE ${RECEIPT_GATE}
        AND EXISTS(SELECT 1 FROM business_pages WHERE id=? AND business_id=? AND is_active=0 AND published_publication_id IS ?)`)
      .bind(crypto.randomUUID(),identity.subject,pageId,JSON.stringify({businessId,expectedPublicationId,expectedVersion}),at,...gate,pageId,businessId,expectedPublicationId),
  ]);
  if (writes.some((write) => !write.success)) return { body: { error: "write_failed" }, status: 500 };
  if (writes.some((write) => write.meta.changes !== 1)) return { body: { error: "publication_conflict" }, status: 409 };
  return { body: response, status: 200 };
}

async function rollbackPublication(request: Request, env: Env, identity: StaffIdentity, businessId: string, pageId: string, targetId: string, pagesPromotion?: import("./publication/static-pages/promotion").PagesPromotionProvider): Promise<Response> {
  const denied = authorize(identity, "publish", businessId);
  if (denied) return denied;
  const idempotencyKey = validatedIdempotencyKey(request);
  if (!idempotencyKey) return json({ error: "invalid_idempotency_key" }, 400);
  const parsed = await readJsonBody(request);
  if (!parsed.ok || !parsed.body || typeof parsed.body !== "object") return parsed.ok ? json({ error: "invalid_rollback_request" }, 400) : parsed.response;
  const input = parsed.body as { expectedPublicationId?: unknown; expectedVersion?: unknown };
  if (!(input.expectedPublicationId === null || typeof input.expectedPublicationId === "string" && safeId(input.expectedPublicationId)) || !Number.isSafeInteger(input.expectedVersion) || (input.expectedVersion as number) < 0) return json({ error: "invalid_rollback_request" }, 400);
  const operation = "publication.rollback";
  const requestFingerprint = await sha256Hex(new TextEncoder().encode(JSON.stringify({ businessId, pageId, targetId, expectedPublicationId: input.expectedPublicationId, expectedVersion: input.expectedVersion })));
  const prior = await readMutationReceipt(env, identity, operation, idempotencyKey);
  if (prior) {
    if (prior.request_fingerprint !== requestFingerprint) return json({ error: "idempotency_conflict" }, 409);
    const stored = JSON.parse(prior.result_json) as Record<string, unknown>;
    if (stored.status === "production_pending" && pagesPromotion) return resumeRollbackProduction(env, identity, operation, idempotencyKey, requestFingerprint, prior, stored, pagesPromotion);
    if (stored.status === "compensation_pending" && pagesPromotion) return resumeRollbackProduction(env, identity, operation, idempotencyKey, requestFingerprint, prior, stored, pagesPromotion);
    if (stored.status === "compensated") return json({ error: "publication_failed", status: "compensated", publicationId: stored.previousPublicationId }, 503);
    return json(stored, stored.status === "delivered" ? 200 : 202);
  }
  const scope = await env.NEXTAP_DB.prepare("SELECT p.published_publication_id, p.is_active, (SELECT version FROM page_publications WHERE id=p.published_publication_id AND page_id=p.id) active_version FROM business_pages p WHERE p.id=? AND p.business_id=?").bind(pageId, businessId).first<{ published_publication_id: string | null; is_active: number; active_version: number | null }>();
  if (!scope) return json({ error: "page_not_found" }, 404);
  if (scope.published_publication_id !== input.expectedPublicationId || scope.active_version !== input.expectedVersion) return json({ error: "publication_conflict" }, 409);
  const target = await env.NEXTAP_DB.prepare("SELECT pp.id,pp.page_id,pp.version,pp.snapshot_json,pp.manifest_json,pp.manifest_sha256 FROM page_publications pp JOIN business_pages p ON p.id=pp.page_id WHERE pp.id=? AND pp.page_id=? AND p.business_id=? AND pp.id<>COALESCE(p.published_publication_id,'')").bind(targetId, pageId, businessId).first<{ id: string; page_id: string; version: number; snapshot_json: string; manifest_json: string; manifest_sha256: string }>();
  if (!target) return json({ error: "publication_not_found" }, 404);
  const attemptId = `rollback_${requestFingerprint.slice(0, 24)}`;
  const newId = `rollback_${requestFingerprint.slice(0, 32)}`;
  const version = (await env.NEXTAP_DB.prepare("SELECT COALESCE(MAX(version),0)+1 version FROM page_publications WHERE page_id=?").bind(pageId).first<{ version: number }>())?.version;
  if (!version) return json({ error: "rollback_unavailable" }, 503);
  const retained = { id: target.id, businessId, pageId, version: target.version, snapshotJson: target.snapshot_json, manifestJson: target.manifest_json, manifestSha256: target.manifest_sha256 };
  const result = await prepareRollback({
    getPublication: async () => retained,
    getObject: async (key) => { const object = await env.NEXTAP_PUBLIC_MEDIA.get(key); return object ? { bytes: await readBoundedObject(object.body, object.size), contentType: object.httpMetadata?.contentType ?? "" } : null; },
    wasDeletedUnderReplacementPolicy: (media) => hasCompletedReplacementDeletion(env.NEXTAP_DB, retained, media),
    republish: (input) => renderRollbackWithAvailableMedia(input, env.NEXTAP_PUBLIC_MEDIA_BASE_URL, env.CLOUDFLARE_WEB_ANALYTICS_TOKEN),
  }, targetId);
  if (!result.ok) return json({ error: result.code }, result.code === "publication_not_retained" ? 404 : result.code === "publication_corrupt" ? 422 : 503);
  const reboundManifest = { ...result.manifest, candidateId: `rollback_${attemptId}`, publicationId: newId, publicationVersion: version };
  const htmlKey = `public/publications/${reboundManifest.candidateId}/${attemptId}/index.html`;
  reboundManifest.html = { ...reboundManifest.html, key: htmlKey };
  const hashed = await hashSerializedManifest(reboundManifest);
  if (await sha256Hex(result.html) !== reboundManifest.html.sha256) return json({ error: "publication_corrupt" }, 422);
  try {
    await env.NEXTAP_PUBLIC_MEDIA.put(htmlKey, result.html, { httpMetadata: { contentType: reboundManifest.html.contentType, cacheControl: "public, max-age=60" } });
    const copied = await env.NEXTAP_PUBLIC_MEDIA.get(htmlKey);
    const copiedBytes = copied ? await readBoundedObject(copied.body, copied.size) : null;
    if (!copied || copied.httpMetadata?.contentType !== reboundManifest.html.contentType || !copiedBytes
      || !equalBytes(copiedBytes, result.html) || await sha256Hex(copiedBytes) !== reboundManifest.html.sha256) {
      await env.NEXTAP_PUBLIC_MEDIA.delete(htmlKey);
      return json({ error: "rollback_unavailable" }, 503);
    }
  } catch {
    await env.NEXTAP_PUBLIC_MEDIA.delete(htmlKey).catch(() => undefined);
    return json({ error: "rollback_unavailable" }, 503);
  }
  let pagesProject: Awaited<ReturnType<typeof composePagesProjectSnapshot>> | undefined;
  let previewDeploymentId: string | undefined;
  let promotionId: string | undefined;
  let previewVerifiedRouteCount = 0;
  let pagesLease: { operationId: string; leaseOwner: string; fencingGeneration: number } | undefined;
  let renewProviderLease: (() => Promise<boolean>) | undefined;
  let previewAttempted = false;
  if (pagesPromotion) {
    try {
      if (!pagesPromotion.isProductionConfigured()) return json({ error: "rollback_unavailable", phase: "configuration" }, 503);
      const active = await buildAllBusinessPagesExport({
        db: env.NEXTAP_DB,
        publicMedia: env.NEXTAP_PUBLIC_MEDIA,
        mediaBaseUrl: env.NEXTAP_PUBLIC_MEDIA_BASE_URL,
        webAnalyticsToken: env.CLOUDFLARE_WEB_ANALYTICS_TOKEN,
      });
      const current = active.publications.find((publication) => publication.pageId === pageId) ?? await loadRollbackPageRoutes(env, pageId);
      if (!current) return json({ error: "rollback_unavailable", phase: "current_page" }, 503);
      pagesProject = await composePagesProjectSnapshot({
        publications: active.publications,
        candidatePageId: pageId,
        candidate: { ...current, html: new TextDecoder("utf-8", { fatal: true }).decode(result.html) },
        recoveryHtml: active.recoveryHtml,
      });
      const leaseStartedAt = new Date().toISOString();
      const lease = await acquirePagesTargetLease(env.NEXTAP_DB, {
        operationId: attemptId,
        leaseOwner: identity.subject,
        now: leaseStartedAt,
        leaseExpiresAt: new Date(Date.parse(leaseStartedAt) + 5 * 60_000).toISOString(),
      });
      if (lease.status !== "acquired") return json({ error: "rollback_unavailable", phase: "lease", leaseStatus: lease.status }, lease.status === "busy" ? 202 : 503);
      pagesLease = { operationId: attemptId, leaseOwner: identity.subject, fencingGeneration: lease.fencingGeneration };
      const leaseAssert = () => assertPagesTargetLease(env.NEXTAP_DB, { ...pagesLease!, now: new Date().toISOString() });
      renewProviderLease = async () => {
        const now = new Date().toISOString();
        return renewPagesTargetLease(env.NEXTAP_DB, { ...pagesLease!, now, leaseExpiresAt: new Date(Date.parse(now) + 5 * 60_000).toISOString() });
      };
      const phaseToken = crypto.randomUUID();
      const phaseStartedAt = new Date().toISOString();
      const phaseClaim = await claimPagesTargetPhase(env.NEXTAP_DB, {
        ...pagesLease,
        phase: "preview",
        attemptToken: phaseToken,
        now: phaseStartedAt,
        attemptExpiresAt: new Date(Date.parse(phaseStartedAt) + 5 * 60_000).toISOString(),
      });
      if (phaseClaim.status !== "claimed") return json({ error: "rollback_unavailable", phase: "preview" }, 202);
      const renewPhaseLease = async () => {
        if (!await renewProviderLease!()) return false;
        const now = new Date().toISOString();
        return renewPagesTargetPhaseClaim(env.NEXTAP_DB, {
          ...pagesLease!, phase: "preview", attemptToken: phaseToken, now,
          attemptExpiresAt: new Date(Date.parse(now) + 5 * 60_000).toISOString(),
        });
      };
      let preview: Awaited<ReturnType<PagesPromotionProvider["prepare"]>>;
      try {
        previewAttempted = true;
        preview = await pagesPromotion.prepare({
          ...pagesLease,
          pageId,
          candidateId: reboundManifest.candidateId,
          publicationId: newId,
          expectedCurrentPublicationId: typeof input.expectedPublicationId === "string" ? input.expectedPublicationId : null,
          artifacts: pagesProject.artifacts,
          expectedRoutes: pagesProject.expectedRoutes,
          renewLease: renewPhaseLease,
        });
      } finally {
        await releasePagesTargetPhaseClaim(env.NEXTAP_DB, { ...pagesLease, phase: "preview", attemptToken: phaseToken });
      }
      promotionId = preview.promotionId;
      previewDeploymentId = preview.previewDeploymentId;
      previewVerifiedRouteCount = preview.verifiedRouteCount ?? 0;
      if (preview.status === "failed") {
        await env.NEXTAP_PUBLIC_MEDIA.delete(htmlKey).catch(() => undefined);
        await releaseTerminalPagesTargetLease(env.NEXTAP_DB, { ...pagesLease, terminalStatus: "failed", now: new Date().toISOString() });
        return json({ error: "rollback_unavailable", phase: "preview", status: preview.status }, 503);
      }
      if (!await leaseAssert()) return json({ error: "rollback_unavailable", phase: "lease" }, 503);
      if (preview.status !== "prepared" || !previewDeploymentId || previewVerifiedRouteCount !== pagesProject.expectedRoutes.length) {
        await env.NEXTAP_PUBLIC_MEDIA.delete(htmlKey).catch(() => undefined);
        return json({ error: "rollback_unavailable", phase: "preview", status: preview.status }, 202);
      }
    } catch (error) {
      if (pagesLease && !previewAttempted) {
        await releaseTerminalPagesTargetLease(env.NEXTAP_DB, { ...pagesLease, terminalStatus: "failed", now: new Date().toISOString() });
      }
      await env.NEXTAP_PUBLIC_MEDIA.delete(htmlKey).catch(() => undefined);
      return json({ error: "rollback_unavailable", phase: "preview", detail: error instanceof Error ? error.message : String(error) }, 503);
    }
  }
  const now = new Date().toISOString();
  const snapshot = target.snapshot_json;
  const response = { ok: true, publicationId: newId, version, pageId, businessId, candidateId: reboundManifest.candidateId,
    previousPublicationId: input.expectedPublicationId, previousActive: scope.is_active, missingMediaIds: result.missingMediaIds, staffInstructions: result.staffInstructions,
    ...(promotionId ? { operationId: attemptId, promotionId, previewDeploymentId, previewVerifiedRouteCount,
      fencingGeneration: pagesLease?.fencingGeneration, status: "production_pending" } : {}) };
  const receiptGate = "EXISTS (SELECT 1 FROM operation_receipts WHERE actor_subject=? AND operation=? AND idempotency_key=? AND request_fingerprint=? AND created_at=?)";
  const statements: D1PreparedStatement[] = [
    env.NEXTAP_DB.prepare("INSERT INTO operation_receipts (actor_subject,operation,idempotency_key,request_fingerprint,entity_id,result_json,created_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(actor_subject,operation,idempotency_key) DO NOTHING").bind(identity.subject,operation,idempotencyKey,requestFingerprint,newId,JSON.stringify(response),now),
    env.NEXTAP_DB.prepare(`INSERT INTO page_publications (id,page_id,version,snapshot_json,artifact_key,manifest_json,manifest_sha256,published_by_subject,verified_at,created_at) SELECT ?,?,?,?,?,?,?,?,?,? WHERE ${receiptGate} AND EXISTS (SELECT 1 FROM business_pages WHERE id=? AND business_id=? AND published_publication_id IS ? AND (SELECT version FROM page_publications WHERE id=published_publication_id)=?)`).bind(newId,pageId,version,snapshot,htmlKey,hashed.manifestJson,hashed.manifestSha256,identity.subject,now,now,identity.subject,operation,idempotencyKey,requestFingerprint,now,pageId,businessId,input.expectedPublicationId,input.expectedVersion),
    ...reboundManifest.media.map((media) => env.NEXTAP_DB.prepare("INSERT INTO publication_media (publication_id,object_key,sha256) SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM page_publications WHERE id=?)").bind(newId,media.key,media.sha256,newId)),
    env.NEXTAP_DB.prepare(`UPDATE business_pages SET published_publication_id=?, is_active=1, updated_at=? WHERE id=? AND business_id=? AND published_publication_id IS ? AND (SELECT version FROM page_publications WHERE id=published_publication_id)=? AND EXISTS (SELECT 1 FROM page_publications WHERE id=?)`).bind(newId,now,pageId,businessId,input.expectedPublicationId,input.expectedVersion,newId),
    env.NEXTAP_DB.prepare(`INSERT INTO audit_events (id,actor_subject,action,entity_type,entity_id,details_json,created_at) SELECT ?,?,'publication.rolled_back','page_publication',?,?,? WHERE ${receiptGate} AND EXISTS (SELECT 1 FROM business_pages WHERE id=? AND published_publication_id=?)`).bind(crypto.randomUUID(),identity.subject,newId,JSON.stringify({businessId,pageId,targetPublicationId:targetId,version}),now,identity.subject,operation,idempotencyKey,requestFingerprint,now,pageId,newId),
  ];
  try {
    const committed = await env.NEXTAP_DB.batch(statements);
    if (committed.some((item) => !item.success || item.meta.changes !== 1)) {
      const state = await readRollbackCommitState(env, identity, operation, idempotencyKey, pageId, businessId, newId);
      if (!state.conclusive) return json({ error: "storage_unavailable" }, 503);
      if (state.receipt?.request_fingerprint === requestFingerprint && state.pointerId === newId) return json(JSON.parse(state.receipt.result_json));
      if (state.referenced) return json({ error: "storage_unavailable" }, 503);
      await env.NEXTAP_DB.batch([
        env.NEXTAP_DB.prepare("DELETE FROM publication_media WHERE publication_id=? AND NOT EXISTS (SELECT 1 FROM business_pages WHERE published_publication_id=?)").bind(newId,newId),
        env.NEXTAP_DB.prepare("DELETE FROM page_publications WHERE id=? AND page_id=? AND NOT EXISTS (SELECT 1 FROM business_pages WHERE published_publication_id=?)").bind(newId,pageId,newId),
        env.NEXTAP_DB.prepare("DELETE FROM operation_receipts WHERE actor_subject=? AND operation=? AND idempotency_key=? AND request_fingerprint=? AND entity_id=? AND NOT EXISTS (SELECT 1 FROM business_pages WHERE published_publication_id=?)").bind(identity.subject,operation,idempotencyKey,requestFingerprint,newId,newId),
      ]);
      await env.NEXTAP_PUBLIC_MEDIA.delete(htmlKey).catch(() => undefined);
      return json({ error: "publication_conflict" }, 409);
    }
    if (!pagesPromotion || !pagesProject || !pagesLease || !previewDeploymentId || !promotionId || !renewProviderLease) return json(response);
    const productionStartedAt = new Date().toISOString();
    const productionToken = crypto.randomUUID();
    const productionClaim = await claimPagesTargetPhase(env.NEXTAP_DB, {
      ...pagesLease,
      phase: "production",
      attemptToken: productionToken,
      now: productionStartedAt,
      attemptExpiresAt: new Date(Date.parse(productionStartedAt) + 5 * 60_000).toISOString(),
    });
    if (productionClaim.status !== "claimed") return json(response, 202);
    const renewProductionLease = async () => {
      if (!await renewProviderLease()) return false;
      const now = new Date().toISOString();
      return renewPagesTargetPhaseClaim(env.NEXTAP_DB, {
        ...pagesLease, phase: "production", attemptToken: productionToken, now,
        attemptExpiresAt: new Date(Date.parse(now) + 5 * 60_000).toISOString(),
      });
    };
    let production: Awaited<ReturnType<PagesPromotionProvider["promoteProduction"]>>;
    try {
      production = await pagesPromotion.promoteProduction({
        ...pagesLease,
        pageId,
        candidateId: reboundManifest.candidateId,
        publicationId: newId,
        expectedCurrentPublicationId: typeof input.expectedPublicationId === "string" ? input.expectedPublicationId : null,
        artifacts: pagesProject.artifacts,
        expectedRoutes: pagesProject.expectedRoutes,
        previewDeploymentId,
        verifiedRouteCount: previewVerifiedRouteCount,
        renewLease: renewProductionLease,
      });
    } finally {
      await releasePagesTargetPhaseClaim(env.NEXTAP_DB, { ...pagesLease, phase: "production", attemptToken: productionToken });
    }
    const finalized = { ...response, status: production.status === "delivered" ? "delivered" : "production_pending",
      ...(production.deploymentId ? { productionDeploymentId: production.deploymentId } : {}),
      productionVerifiedRouteCount: production.verifiedRouteCount ?? 0 };
    await env.NEXTAP_DB.prepare("UPDATE operation_receipts SET result_json=? WHERE actor_subject=? AND operation=? AND idempotency_key=? AND request_fingerprint=?")
      .bind(JSON.stringify(finalized), identity.subject, operation, idempotencyKey, requestFingerprint).run();
    if (production.status === "failed") {
      const storedReceipt = await readMutationReceipt(env, identity, operation, idempotencyKey);
      if (!storedReceipt) return json({ error: "storage_unavailable" }, 503);
      return resumeRollbackProduction(env, identity, operation, idempotencyKey, requestFingerprint, storedReceipt, finalized, pagesPromotion);
    }
    if (production.status === "delivered") {
      await releaseTerminalPagesTargetLease(env.NEXTAP_DB, { ...pagesLease, terminalStatus: "delivered", now: new Date().toISOString() });
      return json(finalized);
    }
    return json(finalized, 202);
  } catch {
    const state = await readRollbackCommitState(env, identity, operation, idempotencyKey, pageId, businessId, newId);
    if (!state.conclusive) return json({ error: "storage_unavailable" }, 503);
    if (state.receipt?.request_fingerprint === requestFingerprint && state.pointerId === newId) return json(JSON.parse(state.receipt.result_json));
    if (state.referenced) return json({ error: "storage_unavailable" }, 503);
    await env.NEXTAP_DB.batch([
      env.NEXTAP_DB.prepare("DELETE FROM publication_media WHERE publication_id=? AND NOT EXISTS (SELECT 1 FROM business_pages WHERE published_publication_id=?)").bind(newId,newId),
      env.NEXTAP_DB.prepare("DELETE FROM page_publications WHERE id=? AND page_id=? AND NOT EXISTS (SELECT 1 FROM business_pages WHERE published_publication_id=?)").bind(newId,pageId,newId),
      env.NEXTAP_DB.prepare("DELETE FROM operation_receipts WHERE actor_subject=? AND operation=? AND idempotency_key=? AND request_fingerprint=? AND entity_id=? AND NOT EXISTS (SELECT 1 FROM business_pages WHERE published_publication_id=?)").bind(identity.subject,operation,idempotencyKey,newId,newId),
    ]).catch(() => undefined);
    await env.NEXTAP_PUBLIC_MEDIA.delete(htmlKey).catch(() => undefined);
    return json({ error: "rollback_unavailable" }, 503);
  }
}

async function loadRollbackPageRoutes(env: Env, pageId: string): Promise<{
  pageId: string; active: true; canonicalSlug: string; aliasSlugs: string[]; html: string;
} | null> {
  const routes = await env.NEXTAP_DB.prepare("SELECT slug,kind FROM slug_registry WHERE page_id=? AND kind IN ('canonical','alias') ORDER BY kind,slug")
    .bind(pageId).all<{ slug: string; kind: string }>();
  const canonicalSlug = routes.results?.find((route) => route.kind === "canonical")?.slug;
  if (!canonicalSlug) return null;
  return { pageId, active: true, canonicalSlug, aliasSlugs: routes.results?.filter((route) => route.kind === "alias").map((route) => route.slug) ?? [], html: "" };
}

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  return left.byteLength === right.byteLength && left.every((value, index) => value === right[index]);
}

async function readRollbackCommitState(env: Env, identity: StaffIdentity, operation: string, idempotencyKey: string, pageId: string, businessId: string, publicationId: string): Promise<{ conclusive: boolean; receipt: MutationReceipt | null; pointerId: string | null; referenced: boolean }> {
  try {
    const receipt = await readMutationReceipt(env, identity, operation, idempotencyKey);
    const pointer = await env.NEXTAP_DB.prepare("SELECT published_publication_id FROM business_pages WHERE id=? AND business_id=?").bind(pageId,businessId).first<{published_publication_id:string|null}>();
    const publication = await env.NEXTAP_DB.prepare("SELECT id FROM page_publications WHERE id=? AND page_id=?").bind(publicationId,pageId).first<{ id: string }>();
    return { conclusive: Boolean(pointer), receipt, pointerId: pointer?.published_publication_id ?? null, referenced: receipt?.entity_id === publicationId || pointer?.published_publication_id === publicationId || publication?.id === publicationId };
  } catch {
    return { conclusive: false, receipt: null, pointerId: null, referenced: true };
  }
}

async function resumeRollbackProduction(
  env: Env,
  identity: StaffIdentity,
  operation: string,
  idempotencyKey: string,
  requestFingerprint: string,
  receipt: MutationReceipt,
  stored: Record<string, unknown>,
  provider: PagesPromotionProvider,
): Promise<Response> {
  if (typeof stored.operationId !== "string" || typeof stored.pageId !== "string" || typeof stored.publicationId !== "string"
    || typeof stored.candidateId !== "string" || typeof stored.promotionId !== "string"
    || typeof stored.previewDeploymentId !== "string" || typeof stored.previewVerifiedRouteCount !== "number") {
    return json({ error: "invalid_receipt" }, 500);
  }
  const now = new Date().toISOString();
  const lease = await acquirePagesTargetLease(env.NEXTAP_DB, {
    operationId: stored.operationId,
    leaseOwner: identity.subject,
    now,
    leaseExpiresAt: new Date(Date.parse(now) + 5 * 60_000).toISOString(),
  });
  if (lease.status !== "acquired") return json(stored, 202);
  const active = await buildAllBusinessPagesExport({ db: env.NEXTAP_DB, publicMedia: env.NEXTAP_PUBLIC_MEDIA, mediaBaseUrl: env.NEXTAP_PUBLIC_MEDIA_BASE_URL, webAnalyticsToken: env.CLOUDFLARE_WEB_ANALYTICS_TOKEN });
  const project = await buildPagesProjectSnapshot(active.publications, active.recoveryHtml);
  if (stored.status === "compensation_pending") {
    return advanceRollbackCompensation(env, identity, operation, idempotencyKey, requestFingerprint, stored, provider, lease.fencingGeneration);
  }
  const phaseStartedAt = new Date().toISOString();
  const phaseToken = crypto.randomUUID();
  const claim = await claimPagesTargetPhase(env.NEXTAP_DB, {
    operationId: stored.operationId,
    leaseOwner: identity.subject,
    fencingGeneration: lease.fencingGeneration,
    phase: "production",
    attemptToken: phaseToken,
    now: phaseStartedAt,
    attemptExpiresAt: new Date(Date.parse(phaseStartedAt) + 5 * 60_000).toISOString(),
  });
  if (claim.status !== "claimed") return json(stored, 202);
  const renewLease = async () => {
    const renewedAt = new Date().toISOString();
    const renewed = await renewPagesTargetLease(env.NEXTAP_DB, {
      operationId: stored.operationId as string,
      leaseOwner: identity.subject,
      fencingGeneration: lease.fencingGeneration,
      now: renewedAt,
      leaseExpiresAt: new Date(Date.parse(renewedAt) + 5 * 60_000).toISOString(),
    });
    return renewed && await renewPagesTargetPhaseClaim(env.NEXTAP_DB, {
      operationId: stored.operationId as string,
      leaseOwner: identity.subject,
      fencingGeneration: lease.fencingGeneration,
      phase: "production",
      attemptToken: phaseToken,
      now: renewedAt,
      attemptExpiresAt: new Date(Date.parse(renewedAt) + 5 * 60_000).toISOString(),
    });
  };
  let production: Awaited<ReturnType<PagesPromotionProvider["getStatus"]>>;
  try {
    production = await provider.getStatus({
      phase: "production",
      operationId: stored.operationId,
      leaseOwner: identity.subject,
      fencingGeneration: lease.fencingGeneration,
      promotionId: stored.promotionId,
      ...(typeof stored.productionDeploymentId === "string" ? { deploymentId: stored.productionDeploymentId } : {}),
      expectedRoutes: project.expectedRoutes,
      ...(typeof stored.productionVerifiedRouteCount === "number" ? { verifiedRouteCount: stored.productionVerifiedRouteCount } : {}),
      renewLease,
    });
    if (production.status === "failed" && production.errorCode === "promotion_state_unavailable") {
      production = await provider.promoteProduction({
        operationId: stored.operationId,
        leaseOwner: identity.subject,
        fencingGeneration: lease.fencingGeneration,
        pageId: stored.pageId,
        candidateId: stored.candidateId,
        publicationId: stored.publicationId,
        expectedCurrentPublicationId: typeof stored.previousPublicationId === "string" ? stored.previousPublicationId : null,
        artifacts: project.artifacts,
        expectedRoutes: project.expectedRoutes,
        previewDeploymentId: stored.previewDeploymentId,
        verifiedRouteCount: stored.previewVerifiedRouteCount,
        renewLease,
      });
    }
  } finally {
    await releasePagesTargetPhaseClaim(env.NEXTAP_DB, {
      operationId: stored.operationId,
      leaseOwner: identity.subject,
      fencingGeneration: lease.fencingGeneration,
      phase: "production",
      attemptToken: phaseToken,
    });
  }
  const resumed = { ...stored, status: production.status === "delivered" ? "delivered" : "production_pending",
    ...(production.deploymentId ? { productionDeploymentId: production.deploymentId } : {}),
    productionVerifiedRouteCount: production.verifiedRouteCount ?? 0 };
  await env.NEXTAP_DB.prepare("UPDATE operation_receipts SET result_json=? WHERE actor_subject=? AND operation=? AND idempotency_key=? AND request_fingerprint=?")
    .bind(JSON.stringify(resumed), identity.subject, operation, idempotencyKey, requestFingerprint).run();
  if (production.status === "failed") {
    return advanceRollbackCompensation(env, identity, operation, idempotencyKey, requestFingerprint,
      { ...resumed, status: "production_pending" }, provider, lease.fencingGeneration);
  }
  if (production.status === "delivered") {
    await releaseTerminalPagesTargetLease(env.NEXTAP_DB, {
      operationId: stored.operationId,
      leaseOwner: identity.subject,
      fencingGeneration: lease.fencingGeneration,
      terminalStatus: "delivered",
      now: new Date().toISOString(),
    });
    return json(resumed);
  }
  return json(resumed, 202);
}

async function advanceRollbackCompensation(
  env: Env,
  identity: StaffIdentity,
  operation: string,
  idempotencyKey: string,
  requestFingerprint: string,
  stored: Record<string, unknown>,
  provider: PagesPromotionProvider,
  fencingGeneration: number,
): Promise<Response> {
  if (typeof stored.operationId !== "string" || typeof stored.pageId !== "string" || typeof stored.businessId !== "string"
    || typeof stored.publicationId !== "string" || typeof stored.candidateId !== "string") return json({ error: "invalid_receipt" }, 500);
  let state = stored;
  const previousPublicationId = typeof stored.previousPublicationId === "string" ? stored.previousPublicationId : null;
  if (stored.status !== "compensation_pending") {
    const now = new Date().toISOString();
    const pending = { ...stored, status: "compensation_pending", compensationCode: "pages_production_failed" };
    try {
      const committed = await env.NEXTAP_DB.batch([
        env.NEXTAP_DB.prepare(`UPDATE business_pages SET published_publication_id=?, is_active=?, updated_at=?
          WHERE id=? AND business_id=? AND published_publication_id=?`)
          .bind(previousPublicationId, stored.previousActive === 1 ? 1 : 0, now, stored.pageId, stored.businessId, stored.publicationId),
        env.NEXTAP_DB.prepare(`UPDATE operation_receipts SET result_json=? WHERE actor_subject=? AND operation=?
          AND idempotency_key=? AND request_fingerprint=? AND EXISTS
          (SELECT 1 FROM business_pages WHERE id=? AND business_id=? AND published_publication_id IS ?)`)
          .bind(JSON.stringify(pending), identity.subject, operation, idempotencyKey, requestFingerprint,
            stored.pageId, stored.businessId, previousPublicationId),
        env.NEXTAP_DB.prepare(`INSERT INTO audit_events (id,actor_subject,action,entity_type,entity_id,details_json,created_at)
          SELECT ?,?,'publication.rollback_compensating','page_publication',?,?,? WHERE EXISTS
          (SELECT 1 FROM business_pages WHERE id=? AND business_id=? AND published_publication_id IS ?)`)
          .bind(crypto.randomUUID(), identity.subject, previousPublicationId ?? stored.publicationId,
            JSON.stringify({ failedPublicationId: stored.publicationId, pageId: stored.pageId }), now,
            stored.pageId, stored.businessId, previousPublicationId),
      ]);
      if (committed.some((entry) => !entry.success || entry.meta.changes !== 1)) return json(pending, 202);
    } catch {
      return json(pending, 202);
    }
    state = pending;
  }

  const active = await buildAllBusinessPagesExport({ db: env.NEXTAP_DB, publicMedia: env.NEXTAP_PUBLIC_MEDIA, mediaBaseUrl: env.NEXTAP_PUBLIC_MEDIA_BASE_URL, webAnalyticsToken: env.CLOUDFLARE_WEB_ANALYTICS_TOKEN });
  const project = await buildPagesProjectSnapshot(active.publications, active.recoveryHtml);
  const candidateId = `restore-${state.candidateId as string}`;
  const publicationId = previousPublicationId ?? `inactive-${state.pageId as string}`;
  const phaseNow = new Date().toISOString();
  const phaseToken = crypto.randomUUID();
  const claim = await claimPagesTargetPhase(env.NEXTAP_DB, {
    operationId: state.operationId as string, leaseOwner: identity.subject, fencingGeneration,
    phase: "compensation", attemptToken: phaseToken, now: phaseNow,
    attemptExpiresAt: new Date(Date.parse(phaseNow) + 5 * 60_000).toISOString(),
  });
  if (claim.status !== "claimed") return json(state, 202);
  const renewLease = async () => {
    const now = new Date().toISOString();
    const renewed = await renewPagesTargetLease(env.NEXTAP_DB, {
      operationId: state.operationId as string, leaseOwner: identity.subject, fencingGeneration, now,
      leaseExpiresAt: new Date(Date.parse(now) + 5 * 60_000).toISOString(),
    });
    return renewed && await renewPagesTargetPhaseClaim(env.NEXTAP_DB, {
      operationId: state.operationId as string, leaseOwner: identity.subject, fencingGeneration,
      phase: "compensation", attemptToken: phaseToken, now,
      attemptExpiresAt: new Date(Date.parse(now) + 5 * 60_000).toISOString(),
    });
  };
  let preview: Awaited<ReturnType<PagesPromotionProvider["prepare"]>>;
  try {
    preview = typeof state.compensationPreviewDeploymentId === "string"
      ? await provider.getStatus({ phase: "preview", operationId: state.operationId as string, leaseOwner: identity.subject,
        fencingGeneration, promotionId: state.compensationPromotionId as string, deploymentId: state.compensationPreviewDeploymentId,
        expectedRoutes: project.expectedRoutes, verifiedRouteCount: state.compensationPreviewVerifiedRouteCount as number | undefined, renewLease })
      : await provider.prepare({ operationId: state.operationId as string, leaseOwner: identity.subject, fencingGeneration,
        pageId: state.pageId as string, candidateId, publicationId, expectedCurrentPublicationId: state.publicationId as string,
        artifacts: project.artifacts, expectedRoutes: project.expectedRoutes, renewLease });
  } finally {
    await releasePagesTargetPhaseClaim(env.NEXTAP_DB, { operationId: state.operationId as string, leaseOwner: identity.subject,
      fencingGeneration, phase: "compensation", attemptToken: phaseToken });
  }
  if (preview.status !== "prepared" || !preview.previewDeploymentId || preview.verifiedRouteCount !== project.expectedRoutes.length) {
    const pending = { ...state, status: "compensation_pending", compensationPromotionId: preview.promotionId,
      ...(preview.previewDeploymentId ? { compensationPreviewDeploymentId: preview.previewDeploymentId } : {}),
      compensationPreviewVerifiedRouteCount: preview.verifiedRouteCount ?? 0,
      ...(preview.errorCode ? { compensationError: preview.errorCode } : {}) };
    await saveRollbackReceipt(env, identity, operation, idempotencyKey, requestFingerprint, pending);
    return json(pending, 202);
  }
  state = { ...state, compensationPromotionId: preview.promotionId, compensationPreviewDeploymentId: preview.previewDeploymentId,
    compensationPreviewVerifiedRouteCount: preview.verifiedRouteCount };
  await saveRollbackReceipt(env, identity, operation, idempotencyKey, requestFingerprint, state);
  const productionNow = new Date().toISOString();
  const productionToken = crypto.randomUUID();
  const productionClaim = await claimPagesTargetPhase(env.NEXTAP_DB, {
    operationId: state.operationId as string, leaseOwner: identity.subject, fencingGeneration,
    phase: "compensation", attemptToken: productionToken, now: productionNow,
    attemptExpiresAt: new Date(Date.parse(productionNow) + 5 * 60_000).toISOString(),
  });
  if (productionClaim.status !== "claimed") return json(state, 202);
  let production: Awaited<ReturnType<PagesPromotionProvider["promoteProduction"]>>;
  try {
    production = typeof state.compensationProductionDeploymentId === "string"
      ? await provider.getStatus({ phase: "production", operationId: state.operationId as string, leaseOwner: identity.subject,
        fencingGeneration, promotionId: preview.promotionId, deploymentId: state.compensationProductionDeploymentId,
        expectedRoutes: project.expectedRoutes, verifiedRouteCount: state.compensationProductionVerifiedRouteCount as number | undefined, renewLease })
      : await provider.promoteProduction({ operationId: state.operationId as string, leaseOwner: identity.subject, fencingGeneration,
        pageId: state.pageId as string, candidateId, publicationId, expectedCurrentPublicationId: state.publicationId as string,
        artifacts: project.artifacts, expectedRoutes: project.expectedRoutes,
        previewDeploymentId: preview.previewDeploymentId, verifiedRouteCount: preview.verifiedRouteCount, renewLease });
  } finally {
    await releasePagesTargetPhaseClaim(env.NEXTAP_DB, { operationId: state.operationId as string, leaseOwner: identity.subject,
      fencingGeneration, phase: "compensation", attemptToken: productionToken });
  }
  const completed = { ...state, status: production.status === "delivered" ? "compensated" : "compensation_pending",
    ...(production.deploymentId ? { compensationProductionDeploymentId: production.deploymentId } : {}),
    compensationProductionVerifiedRouteCount: production.verifiedRouteCount ?? 0,
    ...(production.errorCode ? { compensationError: production.errorCode } : {}) };
  await saveRollbackReceipt(env, identity, operation, idempotencyKey, requestFingerprint, completed);
  if (production.status === "delivered") {
    await releaseTerminalPagesTargetLease(env.NEXTAP_DB, { operationId: state.operationId as string, leaseOwner: identity.subject,
      fencingGeneration, terminalStatus: "failed", now: new Date().toISOString() });
    return json({ error: "publication_failed", status: "compensated", publicationId }, 503);
  }
  return json(completed, 202);
}

async function saveRollbackReceipt(env: Env, identity: StaffIdentity, operation: string, idempotencyKey: string,
  requestFingerprint: string, state: Record<string, unknown>): Promise<void> {
  await env.NEXTAP_DB.prepare("UPDATE operation_receipts SET result_json=? WHERE actor_subject=? AND operation=? AND idempotency_key=? AND request_fingerprint=?")
    .bind(JSON.stringify(state), identity.subject, operation, idempotencyKey, requestFingerprint).run();
}

async function readBoundedObject(body: ReadableStream, declaredSize: number): Promise<Uint8Array> {
  if (declaredSize > MAX_TRANSPORT_BYTES) throw new Error("publication_object_too_large");
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let byteLength = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    byteLength += chunk.value.byteLength;
    if (byteLength > MAX_TRANSPORT_BYTES) {
      await reader.cancel();
      throw new Error("publication_object_too_large");
    }
    chunks.push(chunk.value);
  }
  const bytes = new Uint8Array(byteLength);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

async function exportActivePages(request: Request, env: Env, identity: StaffIdentity, businessId: string): Promise<Response> {
  const denied = authorize(identity, "publish", businessId);
  if (denied) return denied;
  const url = new URL(request.url);
  if (url.search || request.headers.has("range")) return json({ error: "invalid_export_request" }, 400);
  try {
    const exportBundle = await buildActivePagesExport({
      db: env.NEXTAP_DB,
      publicMedia: env.NEXTAP_PUBLIC_MEDIA,
      businessId,
      mediaBaseUrl: env.NEXTAP_PUBLIC_MEDIA_BASE_URL,
      webAnalyticsToken: env.CLOUDFLARE_WEB_ANALYTICS_TOKEN,
    });
    return json(exportBundle);
  } catch {
    return json({ error: "publication_export_unavailable" }, 503);
  }
}

async function activatePublicationCandidate(request: Request, env: Env, identity: StaffIdentity, businessId: string, candidateId: string): Promise<Response> {
  const denied = authorize(identity, "publish", businessId); if (denied) return denied;
  const key = validatedIdempotencyKey(request);
  if (!key) return json({ error: "invalid_idempotency_key" }, 400);
  const row = await env.NEXTAP_DB.prepare("SELECT id FROM publication_candidates WHERE id = ? AND business_id = ?").bind(candidateId, businessId).first<{ id: string }>();
  if (!row) return json({ error: "candidate_not_found" }, 404);
  const result = await activatePublication({ db: env.NEXTAP_DB, publicMedia: env.NEXTAP_PUBLIC_MEDIA, privateMedia: env.NEXTAP_PRIVATE_MEDIA, actorSubject: identity.subject, idempotencyKey: key, transformer: env.NEXTAP_IMAGES ? createWorkerImageTransformer(env.NEXTAP_IMAGES) : undefined, mediaBaseUrl: env.NEXTAP_PUBLIC_MEDIA_BASE_URL, webAnalyticsToken: env.CLOUDFLARE_WEB_ANALYTICS_TOKEN }, candidateId);
  if (result.ok) return json(result, 200);
  const status = result.error.code === "candidate_not_found" ? 404
    : result.error.code === "publication_conflict" ? 409
      : result.error.code === "candidate_invalid" || result.error.code === "media_missing" || result.error.code === "media_owner_mismatch" || result.error.code === "media_hash_mismatch" ? 422 : 503;
  return json({ error: result.error.code, detail: result.error }, status);
}

async function uploadPrivateMedia(request: Request, env: Env, identity: StaffIdentity, businessId: string): Promise<Response> {
  const denied = authorize(identity, "media", businessId); if (denied) return denied;
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return json({ error: "invalid_origin" }, 403);
  let rateLimit: { success: boolean };
  try {
    rateLimit = await env.NEXTAP_UPLOAD_LIMITER.limit({ key: `${env.APP_ENV}:${identity.subject}:${businessId}` });
  } catch {
    return json({ error: "upload_rate_limit_unavailable" }, 503);
  }
  if (!rateLimit.success) {
    return new Response(JSON.stringify({ error: "rate_limited" }), {
      status: 429,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "retry-after": "60" },
    });
  }
  const business = await env.NEXTAP_DB.prepare("SELECT id FROM businesses WHERE id = ?").bind(businessId).first<{ id: string }>();
  if (!business) return json({ error: "not_found" }, 404);

  let bytes: Uint8Array;
  try { bytes = await readBoundedBody(request, MAX_TRANSPORT_BYTES); }
  catch (error) {
    if (error instanceof BodyLimitError) return json({ error: "payload_too_large" }, 413);
    if (error instanceof MissingBodyError) return json({ error: "missing_image" }, 400);
    throw error;
  }
  const contentType = stillImageContentType(bytes);
  const declaredType = (request.headers.get("content-type") ?? "").split(";", 1)[0].trim().toLowerCase();
  const dimensions = contentType ? inspectStillRaster(bytes) : null;
  if (!contentType || declaredType !== contentType || !dimensions) return json({ error: "invalid_still_image" }, 422);
  if (!dimensions.width || !dimensions.height || dimensions.width > MAX_DIMENSION || dimensions.height > MAX_DIMENSION
    || dimensions.width * dimensions.height > MAX_PIXELS) return json({ error: "image_dimensions_exceeded" }, 422);

  const assetId = crypto.randomUUID();
  const objectKey = `pending/${businessId}/${assetId}`;
  const sha256 = await sha256Bytes(bytes);
  try {
    await env.NEXTAP_PRIVATE_MEDIA.put(objectKey, bytes, { httpMetadata: { contentType, cacheControl: "private, no-store" } });
  } catch {
    return json({ error: "media_storage_unavailable" }, 503);
  }

  const now = new Date().toISOString();
  try {
    const result = await env.NEXTAP_DB.batch([
      env.NEXTAP_DB.prepare("INSERT INTO media_assets (id, business_id, object_key, content_type, size_bytes, sha256, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .bind(assetId, businessId, objectKey, contentType, bytes.byteLength, sha256, now),
      env.NEXTAP_DB.prepare("INSERT INTO audit_events (id, actor_subject, action, entity_type, entity_id, details_json, created_at) VALUES (?, ?, 'media.uploaded', 'media_asset', ?, ?, ?)")
        .bind(crypto.randomUUID(), identity.subject, assetId, JSON.stringify({ businessId, contentType, sizeBytes: bytes.byteLength, sha256 }), now),
    ]);
    if (result.some((statement) => !statement.success || statement.meta.changes !== 1)) throw new Error("media_metadata_write_failed");
  } catch {
    let cleaned = false;
    for (let attempt = 0; attempt < 2 && !cleaned; attempt += 1) {
      try { await env.NEXTAP_PRIVATE_MEDIA.delete(objectKey); cleaned = true; }
      catch { /* Retry once before reporting an orphaned private object. */ }
    }
    if (!cleaned) {
      console.error("Private media cleanup failed after metadata write failure", assetId);
      return json({ error: "media_cleanup_failed" }, 503);
    }
    return json({ error: "media_metadata_write_failed" }, 503);
  }
  return json({ mediaAsset: { id: assetId, contentType, sizeBytes: bytes.byteLength, sha256 } }, 201);
}

function stillImageContentType(bytes: Uint8Array): string | null {
  const ascii = (offset: number, length: number) => String.fromCharCode(...bytes.slice(offset, offset + length));
  if (ascii(0, 8) === "\x89PNG\r\n\x1a\n") return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  if (ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") return "image/webp";
  if (ascii(4, 4) !== "ftyp" || bytes.length < 16) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const size32 = view.getUint32(0);
  const header = size32 === 1 ? 16 : 8;
  const boxSize = size32 === 1 && bytes.length >= 16 ? Number(view.getBigUint64(8)) : size32 === 0 ? bytes.length : size32;
  if (!Number.isSafeInteger(boxSize) || boxSize < header + 8 || boxSize > bytes.length) return null;
  const brands = [ascii(header, 4)];
  for (let offset = header + 8; offset + 4 <= boxSize; offset += 4) brands.push(ascii(offset, 4));
  return brands.includes("avif") && !brands.includes("avis") ? "image/avif" : null;
}

async function sha256Bytes(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function listBusinesses(env: Env, identity: StaffIdentity): Promise<Response> {
  const globallyReadable = identity.globalCapabilities.includes("read");
  const visibleIds = Object.entries(identity.businessCapabilities)
    .filter(([, capabilities]) => capabilities.includes("read"))
    .map(([businessId]) => businessId);
  if (!identity.active || (!globallyReadable && visibleIds.length === 0)) return json({ error: "forbidden" }, 403);
  const query = `SELECT b.id, b.name, b.category, b.status, b.draft_revision, b.created_at, b.updated_at,
      (SELECT s.slug FROM business_pages p JOIN slug_registry s ON s.page_id = p.id AND s.kind = 'canonical'
        WHERE p.business_id = b.id AND p.page_type = 'main') AS slug
    FROM businesses b ${globallyReadable ? "" : "WHERE b.id IN (SELECT value FROM json_each(?))"}
    ORDER BY b.updated_at DESC, b.id`;
  const result = globallyReadable
    ? await env.NEXTAP_DB.prepare(query).all<Record<string, unknown>>()
    : await env.NEXTAP_DB.prepare(query).bind(JSON.stringify(visibleIds)).all<Record<string, unknown>>();
  return json({ businesses: result.results ?? [] });
}

type BusinessCreateInput = { name: string; category: string; slug: string; template: string };
type BranchCreateInput = { parentPageId: string; branchName: string; slug: string };
type CreateMutationCommand = {
  env: Env;
  identity: StaffIdentity;
  operation: string;
  idempotencyKey: string;
  fingerprint: string;
  slug: string;
  receiptAt: string;
  statements: D1PreparedStatement[];
};

async function createBusiness(request: Request, env: Env, identity: StaffIdentity): Promise<Response> {
  const idempotencyKey = validatedIdempotencyKey(request);
  if (!idempotencyKey) return json({ error: "invalid_idempotency_key" }, 400);
  const parsedBody = await readJsonBody(request);
  if (!parsedBody.ok) return parsedBody.response;
  const input = parseBusinessCreateInput(parsedBody.body);
  if (!input) return json({ error: "invalid_business" }, 400);
  return createBusinessRecord({ env, identity, input, idempotencyKey });
}

async function createBusinessRecord(command: { env: Env; identity: StaffIdentity; input: BusinessCreateInput; idempotencyKey: string }): Promise<Response> {
  const operation = "admin:business:create";
  const fingerprint = await sha256(JSON.stringify(command.input));
  const prior = await readMutationReceipt(command.env, command.identity, operation, command.idempotencyKey);
  if (prior) return replayBusinessCreate(prior, fingerprint, command.identity);
  const businessId = crypto.randomUUID();
  const denied = authorize(command.identity, "edit", businessId); if (denied) return denied;
  const slugOwner = await command.env.NEXTAP_DB.prepare("SELECT page_id FROM slug_registry WHERE slug = ?").bind(command.input.slug).first<{ page_id: string }>();
  if (slugOwner) return json({ error: "slug_taken" }, 409);
  const now = new Date().toISOString();
  const receiptAt = `${now}:${crypto.randomUUID()}`;
  const pageId = crypto.randomUUID();
  const statements = buildBusinessCreateStatements({ ...command, operation, fingerprint, businessId, pageId, now, receiptAt });
  return commitCreateMutation({ ...command, operation, fingerprint, slug: command.input.slug, receiptAt, statements });
}

function replayBusinessCreate(receipt: MutationReceipt, fingerprint: string, identity: StaffIdentity): Response {
  const createdBusiness = JSON.parse(receipt.result_json) as { businessId?: unknown };
  if (typeof createdBusiness.businessId !== "string") return json({ error: "invalid_receipt" }, 500);
  const denied = authorize(identity, "edit", createdBusiness.businessId); if (denied) return denied;
  return replayMutationReceipt(receipt, fingerprint);
}

function parseBusinessCreateInput(candidate: unknown): BusinessCreateInput | null {
  if (!isRecord(candidate) || !onlyKeys(candidate, ["name", "category", "slug", "template"])
    || typeof candidate.name !== "string" || !candidate.name.trim() || candidate.name.trim().length > 120
    || (candidate.category !== undefined && typeof candidate.category !== "string")
    || typeof candidate.slug !== "string" || !SLUG_PATTERN.test(candidate.slug)
    || typeof candidate.template !== "string" || !isTemplate(candidate.template)) return null;
  const category = typeof candidate.category === "string" ? candidate.category.trim() || "business" : "business";
  if (category.length > 80) return null;
  return { name: candidate.name.trim(), category, slug: candidate.slug, template: candidate.template };
}

function buildBusinessCreateStatements(command: {
  env: Env; identity: StaffIdentity; input: BusinessCreateInput; idempotencyKey: string;
  operation: string; fingerprint: string; businessId: string; pageId: string; now: string; receiptAt: string;
}): D1PreparedStatement[] {
  const { env, identity, input, idempotencyKey, operation, fingerprint, businessId, pageId, now, receiptAt } = command;
  const gateValues = [identity.subject, operation, idempotencyKey, fingerprint, receiptAt];
  const receipt = env.NEXTAP_DB.prepare(`INSERT INTO operation_receipts (actor_subject, operation, idempotency_key, request_fingerprint, entity_id, result_json, created_at)
    SELECT ?, ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM slug_registry WHERE slug = ?)
    ON CONFLICT(actor_subject, operation, idempotency_key) DO NOTHING`)
    .bind(identity.subject, operation, idempotencyKey, fingerprint, businessId, JSON.stringify({ ok: true, businessId, pageId, slug: input.slug }), receiptAt, input.slug);
  const sections = defaultSections(input.template);
  return [receipt,
    env.NEXTAP_DB.prepare(`INSERT INTO businesses (id, name, category, created_at, updated_at) SELECT ?, ?, ?, ?, ? WHERE ${RECEIPT_GATE}`)
      .bind(businessId, input.name, input.category, now, now, ...gateValues),
    env.NEXTAP_DB.prepare(`INSERT INTO business_pages (id, business_id, page_type, template, created_at, updated_at) SELECT ?, ?, 'main', ?, ?, ? WHERE ${RECEIPT_GATE}`)
      .bind(pageId, businessId, input.template, now, now, ...gateValues),
    env.NEXTAP_DB.prepare(`INSERT INTO slug_registry (slug, page_id, kind, created_at) SELECT ?, ?, 'canonical', ? WHERE ${RECEIPT_GATE} AND NOT EXISTS (SELECT 1 FROM slug_registry WHERE slug = ?) ON CONFLICT(slug) DO NOTHING`)
      .bind(input.slug, pageId, now, ...gateValues, input.slug),
    ...sections.map((section) => env.NEXTAP_DB.prepare(`INSERT INTO page_sections (id, page_id, section_key, title, position, enabled, kind, content_json, created_at, updated_at) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${RECEIPT_GATE}`)
      .bind(crypto.randomUUID(), pageId, section.key, section.title, section.position, Number(section.enabled), section.kind, JSON.stringify(section.content), now, now, ...gateValues)),
    env.NEXTAP_DB.prepare(`INSERT INTO audit_events (id, actor_subject, action, entity_type, entity_id, details_json, created_at) SELECT ?, ?, 'business.created', 'business', ?, ?, ? WHERE ${RECEIPT_GATE}`)
      .bind(crypto.randomUUID(), identity.subject, businessId, JSON.stringify({ pageId, slug: input.slug }), now, ...gateValues),
  ];
}

async function createBranch(request: Request, env: Env, identity: StaffIdentity, businessId: string): Promise<Response> {
  const denied = authorize(identity, "edit", businessId); if (denied) return denied;
  const idempotencyKey = validatedIdempotencyKey(request);
  if (!idempotencyKey) return json({ error: "invalid_idempotency_key" }, 400);
  const parsedBody = await readJsonBody(request);
  if (!parsedBody.ok) return parsedBody.response;
  const input = parseBranchCreateInput(parsedBody.body);
  if (!input) return json({ error: "invalid_branch" }, 400);
  return createBranchRecord({ env, identity, businessId, input, idempotencyKey });
}

async function createBranchRecord(command: {
  env: Env; identity: StaffIdentity; businessId: string; input: BranchCreateInput; idempotencyKey: string;
}): Promise<Response> {
  const operation = `admin:branch:create:${command.businessId}`;
  const fingerprint = await sha256(JSON.stringify(command.input));
  const prior = await readMutationReceipt(command.env, command.identity, operation, command.idempotencyKey);
  if (prior) return replayMutationReceipt(prior, fingerprint);
  const parent = await command.env.NEXTAP_DB.prepare("SELECT id, template FROM business_pages WHERE id = ? AND business_id = ?")
    .bind(command.input.parentPageId, command.businessId).first<{ id: string; template: string }>();
  if (!parent) return json({ error: "parent_page_not_found" }, 404);
  const slugOwner = await command.env.NEXTAP_DB.prepare("SELECT page_id FROM slug_registry WHERE slug = ?").bind(command.input.slug).first<{ page_id: string }>();
  if (slugOwner) return json({ error: "slug_taken" }, 409);
  const now = new Date().toISOString();
  const receiptAt = `${now}:${crypto.randomUUID()}`;
  const pageId = crypto.randomUUID();
  const statements = buildBranchCreateStatements({ ...command, operation, fingerprint, parentTemplate: parent.template, pageId, now, receiptAt });
  return commitCreateMutation({ ...command, operation, fingerprint, slug: command.input.slug, receiptAt, statements });
}

function parseBranchCreateInput(candidate: unknown): BranchCreateInput | null {
  if (!isRecord(candidate) || !onlyKeys(candidate, ["parentPageId", "branchName", "slug"])
    || typeof candidate.parentPageId !== "string" || !safeId(candidate.parentPageId)
    || typeof candidate.branchName !== "string" || !candidate.branchName.trim() || candidate.branchName.trim().length > 100
    || typeof candidate.slug !== "string" || !SLUG_PATTERN.test(candidate.slug)) return null;
  return { parentPageId: candidate.parentPageId, branchName: candidate.branchName.trim(), slug: candidate.slug };
}

function buildBranchCreateStatements(command: {
  env: Env; identity: StaffIdentity; businessId: string; input: BranchCreateInput; idempotencyKey: string;
  operation: string; fingerprint: string; parentTemplate: string; pageId: string; now: string; receiptAt: string;
}): D1PreparedStatement[] {
  const { env, identity, businessId, input, idempotencyKey, operation, fingerprint, parentTemplate, pageId, now, receiptAt } = command;
  const gateValues = [identity.subject, operation, idempotencyKey, fingerprint, receiptAt];
  const receipt = env.NEXTAP_DB.prepare(`INSERT INTO operation_receipts (actor_subject, operation, idempotency_key, request_fingerprint, entity_id, result_json, created_at)
    SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM businesses WHERE id = ?) AND NOT EXISTS (SELECT 1 FROM slug_registry WHERE slug = ?)
    ON CONFLICT(actor_subject, operation, idempotency_key) DO NOTHING`)
    .bind(identity.subject, operation, idempotencyKey, fingerprint, pageId, JSON.stringify({ ok: true, businessId, pageId, slug: input.slug }), receiptAt, businessId, input.slug);
  const sections = [
    { key: "hero", title: input.branchName, content: sectionDefaults.hero },
    { key: "contact", title: sectionTitles.contact, content: sectionDefaults.contact },
  ];
  return [receipt,
    env.NEXTAP_DB.prepare(`INSERT INTO business_pages (id, business_id, parent_page_id, page_type, branch_name, template, created_at, updated_at) SELECT ?, ?, ?, 'branch', ?, ?, ?, ? WHERE ${RECEIPT_GATE}`)
      .bind(pageId, businessId, input.parentPageId, input.branchName, parentTemplate, now, now, ...gateValues),
    env.NEXTAP_DB.prepare(`INSERT INTO slug_registry (slug, page_id, kind, created_at) SELECT ?, ?, 'canonical', ? WHERE ${RECEIPT_GATE} AND NOT EXISTS (SELECT 1 FROM slug_registry WHERE slug = ?) ON CONFLICT(slug) DO NOTHING`)
      .bind(input.slug, pageId, now, ...gateValues, input.slug),
    ...sections.map((section, position) => env.NEXTAP_DB.prepare(`INSERT INTO page_sections (id, page_id, section_key, title, position, enabled, kind, content_json, created_at, updated_at) SELECT ?, ?, ?, ?, ?, 1, ?, ?, ?, ? WHERE ${RECEIPT_GATE}`)
      .bind(crypto.randomUUID(), pageId, section.key, section.title, position, section.key, JSON.stringify(section.content), now, now, ...gateValues)),
    env.NEXTAP_DB.prepare(`INSERT INTO audit_events (id, actor_subject, action, entity_type, entity_id, details_json, created_at) SELECT ?, ?, 'branch.created', 'page', ?, ?, ? WHERE ${RECEIPT_GATE}`)
      .bind(crypto.randomUUID(), identity.subject, pageId, JSON.stringify({ businessId, parentPageId: input.parentPageId, slug: input.slug }), now, ...gateValues),
  ];
}

async function commitCreateMutation(command: CreateMutationCommand): Promise<Response> {
  const batch = await command.env.NEXTAP_DB.batch(command.statements);
  if (batch.some((statementResult) => !statementResult.success)) return json({ error: "write_failed" }, 500);
  const receipt = await readMutationReceipt(command.env, command.identity, command.operation, command.idempotencyKey);
  if (!receipt) return slugOrWriteConflict(command.env.NEXTAP_DB, command.slug);
  if (receipt.request_fingerprint !== command.fingerprint) return json({ error: "idempotency_conflict" }, 409);
  return json(JSON.parse(receipt.result_json), batch[0]?.meta.changes ? 201 : 200);
}

async function slugOrWriteConflict(db: D1Database, slug: string): Promise<Response> {
  const owner = await db.prepare("SELECT page_id FROM slug_registry WHERE slug = ?").bind(slug).first<{ page_id: string }>();
  return json({ error: owner ? "slug_taken" : "create_conflict" }, 409);
}

function replayMutationReceipt(receipt: MutationReceipt, fingerprint: string): Response {
  return receipt.request_fingerprint === fingerprint
    ? json(JSON.parse(receipt.result_json))
    : json({ error: "idempotency_conflict" }, 409);
}

function validatedIdempotencyKey(request: Request): string | null {
  const key = request.headers.get("idempotency-key") ?? "";
  return /^[A-Za-z0-9._:-]{8,120}$/.test(key) ? key : null;
}

function defaultSections(template: string) {
  const enabled = new Set(presetSections(template));
  const sectionOrder = [...enabled, ...Object.keys(sectionDefaults).filter((kind) => !enabled.has(kind))];
  return sectionOrder.map((kind, position) => ({
    key: kind,
    title: sectionTitles[kind] ?? kind,
    position,
    enabled: enabled.has(kind),
    kind,
    content: sectionDefaults[kind] ?? {},
  }));
}

async function readBusiness(env: Env, identity: StaffIdentity, businessId: string): Promise<Response> {
  const denied = authorize(identity, "read", businessId); if (denied) return denied;
  const business = await env.NEXTAP_DB.prepare("SELECT id, name, category, status, provider_profiles_json, draft_revision, created_at, updated_at FROM businesses WHERE id = ?").bind(businessId).first<Record<string, unknown>>();
  if (!business) return json({ error: "not_found" }, 404);
  const pages = await env.NEXTAP_DB.prepare("SELECT p.id, p.business_id, p.parent_page_id, p.page_type, p.branch_name, p.contact_config_json, p.template, p.palette_id, p.is_active, p.draft_revision, p.has_menu, p.created_at, p.updated_at, (SELECT slug FROM slug_registry WHERE page_id = p.id AND kind = 'canonical') AS slug FROM business_pages p WHERE p.business_id = ? ORDER BY p.page_type, p.id").bind(businessId).all<Record<string, unknown>>();
  const sections = await env.NEXTAP_DB.prepare("SELECT id, page_id, section_key, title, position, enabled, kind, content_json FROM page_sections WHERE page_id IN (SELECT id FROM business_pages WHERE business_id = ?) ORDER BY page_id, position")
    .bind(businessId).all<Record<string, unknown>>();
  const candidates = await env.NEXTAP_DB.prepare("SELECT id, page_id, business_revision, page_revision, status, created_at FROM publication_candidates WHERE business_id = ? ORDER BY created_at DESC, id DESC")
    .bind(businessId).all<Record<string, unknown>>();
  const sectionsByPage = new Map<string, Record<string, unknown>[] >();
  for (const section of sections.results ?? []) {
    const pageId = String(section.page_id);
    const pageSections = sectionsByPage.get(pageId) ?? [];
    pageSections.push(section);
    sectionsByPage.set(pageId, pageSections);
  }
  const latestCandidateByPage = new Map<string, Record<string, unknown>>();
  for (const candidate of candidates.results ?? []) {
    const pageId = String(candidate.page_id);
    if (!latestCandidateByPage.has(pageId)) latestCandidateByPage.set(pageId, candidate);
  }
  return json({ business, pages: (pages.results ?? []).map((page) => ({
    ...page,
    sections: sectionsByPage.get(String(page.id)) ?? [],
    latestCandidate: latestCandidateByPage.get(String(page.id)) ?? null,
  })), canPublish: authorize(identity, "publish", businessId) === null });
}

async function readPageModules(env: Env, identity: StaffIdentity, businessId: string, pageId: string): Promise<Response> {
  const denied = authorize(identity, "read", businessId);
  if (denied) return denied;
  const page = await env.NEXTAP_DB.prepare("SELECT draft_revision FROM business_pages WHERE id=? AND business_id=?")
    .bind(pageId, businessId).first<{ draft_revision: number }>();
  if (!page) return json({ error: "not_found" }, 404);
  const [assignments, assignmentRevision] = await Promise.all([
    env.NEXTAP_DB.prepare("SELECT module_id,assigned,revision FROM page_module_assignments WHERE page_id=? AND business_id=?")
      .bind(pageId, businessId).all<{ module_id: string; assigned: number; revision: number }>(),
    env.NEXTAP_DB.prepare("SELECT revision FROM page_assignment_revisions WHERE page_id=? AND business_id=?")
      .bind(pageId, businessId).first<{ revision: number }>(),
  ]);
  if (!assignments.success) return json({ error: "storage_unavailable" }, 503);
  const byModule = new Map((assignments.results ?? []).map((row) => [row.module_id, row]));
  return json({
    pageId,
    pageRevision: Number(page.draft_revision),
    assignmentRevision: assignmentRevision?.revision ?? 0,
    modules: ASSIGNABLE_MODULES.map((moduleId) => {
      const row = byModule.get(moduleId);
      return { moduleId, assigned: row?.assigned === 1, revision: row?.revision ?? 0 };
    }),
  });
}

type PageModuleAssignmentInput = {
  expectedBusinessRevision: number;
  expectedPageRevision: number;
  expectedAssignmentRevision: number;
  modules: { moduleId: typeof ASSIGNABLE_MODULES[number]; assigned: boolean }[];
};

async function updatePageModules(request: Request, env: Env, identity: StaffIdentity, businessId: string, pageId: string): Promise<Response> {
  const denied = authorize(identity, "edit", businessId);
  if (denied) return denied;
  const idempotencyKey = validatedIdempotencyKey(request);
  if (!idempotencyKey) return json({ error: "invalid_idempotency_key" }, 400);
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return parsed.response;
  if (!validPageModuleAssignmentInput(parsed.body)) return json({ error: "invalid_module_assignments" }, 400);
  const input = parsed.body;
  const fingerprint = await sha256(JSON.stringify({ businessId, pageId, ...input }));
  const operation = `admin:page-modules:${businessId}:${pageId}`;
  const prior = await readMutationReceipt(env, identity, operation, idempotencyKey);
  if (prior) return replayMutationReceipt(prior, fingerprint);
  const now = new Date().toISOString();
  const receiptClaim = crypto.randomUUID();
  const result = {
    ok: true,
    businessId,
    pageId,
    assignmentRevision: input.expectedAssignmentRevision + 1,
  };
  const receipt = env.NEXTAP_DB.prepare(`INSERT INTO operation_receipts
      (actor_subject,operation,idempotency_key,request_fingerprint,entity_id,result_json,created_at)
    SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM businesses WHERE id=? AND draft_revision=?)
      AND EXISTS(SELECT 1 FROM business_pages WHERE id=? AND business_id=? AND draft_revision=?)
      AND COALESCE((SELECT revision FROM page_assignment_revisions WHERE page_id=? AND business_id=?),0)=?
    ON CONFLICT(actor_subject,operation,idempotency_key) DO NOTHING`)
    .bind(identity.subject, operation, idempotencyKey, fingerprint, receiptClaim, JSON.stringify(result), now,
      businessId, input.expectedBusinessRevision, pageId, businessId, input.expectedPageRevision,
      pageId, businessId, input.expectedAssignmentRevision);
  const receiptGate = "EXISTS(SELECT 1 FROM operation_receipts WHERE actor_subject=? AND operation=? AND idempotency_key=? AND request_fingerprint=? AND entity_id=?)";
  const gateValues = [identity.subject, operation, idempotencyKey, fingerprint, receiptClaim];
  const writes = await env.NEXTAP_DB.batch([
    receipt,
    ...input.modules.map(({ moduleId, assigned }) => env.NEXTAP_DB.prepare(`INSERT INTO page_module_assignments
        (business_id,page_id,module_id,assigned,revision,limits_json,updated_by_subject,updated_at)
      SELECT ?,?,?,?,1,'{}',?,? WHERE ${receiptGate}
      ON CONFLICT(page_id,module_id) DO UPDATE SET assigned=excluded.assigned,
        revision=page_module_assignments.revision+1,updated_by_subject=excluded.updated_by_subject,updated_at=excluded.updated_at
      WHERE ${receiptGate}`)
      .bind(businessId, pageId, moduleId, Number(assigned), identity.subject, now, ...gateValues, ...gateValues)),
    env.NEXTAP_DB.prepare(`INSERT INTO page_assignment_revisions(page_id,business_id,revision,updated_by_subject,updated_at)
      SELECT ?,?,?,?,? WHERE ${receiptGate}
      ON CONFLICT(page_id) DO UPDATE SET revision=page_assignment_revisions.revision+1,
        updated_by_subject=excluded.updated_by_subject,updated_at=excluded.updated_at
      WHERE page_assignment_revisions.revision=? AND ${receiptGate}`)
      .bind(pageId, businessId, input.expectedAssignmentRevision + 1, identity.subject, now, ...gateValues,
        input.expectedAssignmentRevision, ...gateValues),
    env.NEXTAP_DB.prepare(`INSERT INTO audit_events(id,actor_subject,action,entity_type,entity_id,details_json,created_at)
      SELECT ?,?,'page.modules_updated','page',?,?,? WHERE ${receiptGate}`)
      .bind(crypto.randomUUID(), identity.subject, pageId,
        JSON.stringify({ businessId, modules: input.modules.map(({ moduleId, assigned }) => ({ moduleId, assigned })) }), now, ...gateValues),
  ]);
  if (writes.some((write) => !write.success)) return json({ error: "write_failed" }, 500);
  const committed = await readMutationReceipt(env, identity, operation, idempotencyKey);
  if (!committed) return json({ error: "revision_conflict" }, 409);
  return replayMutationReceipt(committed, fingerprint);
}

function validPageModuleAssignmentInput(value: unknown): value is PageModuleAssignmentInput {
  if (!isRecord(value) || !onlyKeys(value, ["expectedBusinessRevision", "expectedPageRevision", "expectedAssignmentRevision", "modules"])
      || ![value.expectedBusinessRevision, value.expectedPageRevision, value.expectedAssignmentRevision]
        .every((revision) => Number.isSafeInteger(revision) && Number(revision) >= 0)
      || !Array.isArray(value.modules) || value.modules.length !== ASSIGNABLE_MODULES.length) return false;
  const seen = new Set<string>();
  return value.modules.every((module) => isRecord(module)
    && onlyKeys(module, ["moduleId", "assigned"])
    && typeof module.moduleId === "string"
    && (ASSIGNABLE_MODULES as readonly string[]).includes(module.moduleId)
    && !seen.has(module.moduleId)
    && typeof module.assigned === "boolean"
    && (seen.add(module.moduleId), true))
    && seen.size === ASSIGNABLE_MODULES.length;
}

async function previewDraft(request: Request, env: Env, identity: StaffIdentity, businessId: string): Promise<Response> {
  const denied = authorize(identity, "read", businessId); if (denied) return denied;
  const url = new URL(request.url);
  const pageIds = url.searchParams.getAll("pageId");
  const pageId = pageIds[0];
  if (pageIds.length !== 1 || !pageId || !safeId(pageId) || [...url.searchParams.keys()].some((key) => key !== "pageId")) {
    return json({ error: "invalid_preview_request" }, 400);
  }
  const result = await buildDraftSnapshot(env, businessId, pageId);
  if (!result.ok) return json({ error: result.error === "not_found" ? "not_found" : "invalid_draft" }, result.error === "not_found" ? 404 : 409);
  return json({
    snapshot: JSON.parse(result.snapshot) as unknown,
    revisions: { business: result.businessRevision, page: result.pageRevision },
  });
}

type DraftSnapshotResult =
  | { ok: true; snapshot: string; businessRevision: number; pageRevision: number }
  | { ok: false; error: "not_found" | "invalid_draft" };

async function buildDraftSnapshot(env: Env, businessId: string, pageId: string): Promise<DraftSnapshotResult> {
  const [business, page, sections] = await Promise.all([
    env.NEXTAP_DB.prepare("SELECT id, name, category, status, provider_profiles_json, draft_revision FROM businesses WHERE id = ?")
      .bind(businessId).first<Record<string, unknown>>(),
    env.NEXTAP_DB.prepare("SELECT id, business_id, parent_page_id, page_type, branch_name, contact_config_json, template, palette_id, is_active, draft_revision, has_menu, (SELECT slug FROM slug_registry WHERE page_id = business_pages.id AND kind = 'canonical') AS slug FROM business_pages WHERE id = ? AND business_id = ?")
      .bind(pageId, businessId).first<Record<string, unknown>>(),
    env.NEXTAP_DB.prepare("SELECT id, page_id, section_key, title, position, enabled, kind, content_json FROM page_sections WHERE page_id = ? AND EXISTS (SELECT 1 FROM business_pages WHERE id = page_sections.page_id AND business_id = ?) ORDER BY position")
      .bind(pageId, businessId).all<Record<string, unknown>>(),
  ]);
  if (!business || !page) return { ok: false, error: "not_found" };
  let contactConfig: unknown;
  try { contactConfig = page.contact_config_json === null ? undefined : JSON.parse(String(page.contact_config_json)); }
  catch { return { ok: false, error: "invalid_draft" }; }
  const snapshotSections: Record<string, unknown>[] = [];
  const validationSections: SectionInput[] = [];
  try {
    for (const row of sections.results ?? []) {
      const content = JSON.parse(String(row.content_json)) as unknown;
      const section = {
        id: row.id, key: row.section_key, title: row.title, position: row.position,
        enabled: row.enabled === 1, kind: row.kind, content,
      };
      if (!validSectionDraft(section)) return { ok: false, error: "invalid_draft" };
      validationSections.push(section);
      snapshotSections.push({ kind: section.kind, enabled: section.enabled, position: section.position, content: section.content });
    }
  } catch {
    return { ok: false, error: "invalid_draft" };
  }
  const businessDraft = {
    ...(typeof business.name === "string" ? { name: business.name } : {}),
    ...(typeof business.category === "string" ? { category: business.category } : {}),
  };
  const pageDraft = {
    ...(typeof page.template === "string" ? { template: page.template } : {}),
    ...(typeof page.palette_id === "string" ? { paletteId: page.palette_id } : {}),
    ...(page.has_menu === 0 || page.has_menu === 1 ? { hasMenu: page.has_menu === 1 } : {}),
    ...(contactConfig === undefined ? {} : { contactConfig }),
    ...(typeof page.slug === "string" ? { slug: page.slug } : {}),
  };
  if (!validDraft({ pageId, expectedBusinessRevision: Number(business.draft_revision), expectedPageRevision: Number(page.draft_revision), business: businessDraft, page: pageDraft, sections: validationSections }, businessId)
    || !(await hasOwnedFeatureMedia(env.NEXTAP_DB, businessId, validationSections))) {
    return { ok: false, error: "invalid_draft" };
  }
  const pageSnapshot = {
    id: page.id, businessId: page.business_id, parentPageId: page.parent_page_id,
    pageType: page.page_type, branchName: page.branch_name, template: page.template,
    ...(typeof page.palette_id === "string" ? { paletteId: page.palette_id } : {}),
    isActive: page.is_active === 1, ...(contactConfig === undefined ? {} : { contactConfig }),
    slug: page.slug, has_menu: page.has_menu === 1,
  };
  let snapshot: string;
  try {
    snapshot = serializePublicationSnapshot({
      business: { id: business.id, name: business.name, category: business.category, status: business.status },
      page: pageSnapshot,
      ...(typeof business.provider_profiles_json === "string" ? { providerProfiles: JSON.parse(business.provider_profiles_json) as Record<string, unknown> } : {}),
      sections: snapshotSections,
    });
  } catch {
    return { ok: false, error: "invalid_draft" };
  }
  return {
    ok: true,
    snapshot,
    businessRevision: Number(business.draft_revision),
    pageRevision: Number(page.draft_revision),
  };
}

type PublicationCandidateInput = {
  pageId: string;
  expectedBusinessRevision: number;
  expectedPageRevision: number;
};

async function preparePublicationCandidate(request: Request, env: Env, identity: StaffIdentity, businessId: string): Promise<Response> {
  const denied = authorize(identity, "publish", businessId); if (denied) return denied;
  const idempotencyKey = validatedIdempotencyKey(request);
  if (!idempotencyKey) return json({ error: "invalid_idempotency_key" }, 400);
  const parsedBody = await readJsonBody(request);
  if (!parsedBody.ok) return parsedBody.response;
  if (!validPublicationCandidateInput(parsedBody.body)) return json({ error: "invalid_publication_candidate" }, 400);
  const input = parsedBody.body;
  const fingerprint = await sha256(JSON.stringify(input));
  const operation = `admin:publication-candidate:${businessId}:${input.pageId}`;
  const previous = await readMutationReceipt(env, identity, operation, idempotencyKey);
  if (previous) return replayMutationReceipt(previous, fingerprint);
  const draft = await buildDraftSnapshot(env, businessId, input.pageId);
  if (!draft.ok) return json({ error: draft.error }, draft.error === "not_found" ? 404 : 409);
  if (draft.businessRevision !== input.expectedBusinessRevision || draft.pageRevision !== input.expectedPageRevision) {
    return json({ error: "revision_conflict" }, 409);
  }
  if (new TextEncoder().encode(draft.snapshot).byteLength > 262144) return json({ error: "invalid_draft" }, 409);
  const candidateId = crypto.randomUUID();
  const now = new Date().toISOString();
  const candidateResult = {
    ok: true as const,
    candidateId,
    status: "pending_artifacts" as const,
    businessRevision: draft.businessRevision,
    pageRevision: draft.pageRevision,
  };
  const statements = buildPublicationCandidateStatements(env, identity, {
    businessId, input, idempotencyKey, operation, fingerprint, candidateId, snapshot: draft.snapshot, now, candidateResult,
  });
  const batch = await env.NEXTAP_DB.batch(statements);
  if (batch.some((statementResult) => !statementResult.success)) return json({ error: "write_failed" }, 500);
  const committed = await readMutationReceipt(env, identity, operation, idempotencyKey);
  if (!committed) return json({ error: "revision_conflict" }, 409);
  if (committed.request_fingerprint !== fingerprint) return json({ error: "idempotency_conflict" }, 409);
  return json(JSON.parse(committed.result_json), batch[0]?.meta.changes ? 201 : 200);
}

function buildPublicationCandidateStatements(env: Env, identity: StaffIdentity, command: {
  businessId: string; input: PublicationCandidateInput; idempotencyKey: string; operation: string;
  fingerprint: string; candidateId: string; snapshot: string; now: string;
  candidateResult: { ok: true; candidateId: string; status: "pending_artifacts"; businessRevision: number; pageRevision: number };
}): D1PreparedStatement[] {
  const { businessId, input, idempotencyKey, operation, fingerprint, candidateId, snapshot, now, candidateResult } = command;
  const gateValues = [identity.subject, operation, idempotencyKey, fingerprint, now];
  const receipt = env.NEXTAP_DB.prepare(`INSERT INTO operation_receipts
      (actor_subject, operation, idempotency_key, request_fingerprint, entity_id, result_json, created_at)
    SELECT ?, ?, ?, ?, ?, ?, ?
    WHERE EXISTS (SELECT 1 FROM businesses WHERE id = ? AND draft_revision = ?)
      AND EXISTS (SELECT 1 FROM business_pages WHERE id = ? AND business_id = ? AND draft_revision = ?)
    ON CONFLICT(actor_subject, operation, idempotency_key) DO NOTHING`)
    .bind(identity.subject, operation, idempotencyKey, fingerprint, candidateId, JSON.stringify(candidateResult), now,
      businessId, input.expectedBusinessRevision, input.pageId, businessId, input.expectedPageRevision);
  return [receipt,
    env.NEXTAP_DB.prepare(`INSERT INTO publication_candidates
        (id, business_id, page_id, business_revision, page_revision, snapshot_json, status, created_by_subject, created_at)
      SELECT ?, ?, ?, ?, ?, ?, 'pending_artifacts', ?, ? WHERE ${RECEIPT_GATE}
        AND EXISTS (SELECT 1 FROM businesses WHERE id = ? AND draft_revision = ?)
        AND EXISTS (SELECT 1 FROM business_pages WHERE id = ? AND business_id = ? AND draft_revision = ?)`)
      .bind(candidateId, businessId, input.pageId, input.expectedBusinessRevision, input.expectedPageRevision,
        snapshot, identity.subject, now, ...gateValues, businessId, input.expectedBusinessRevision,
        input.pageId, businessId, input.expectedPageRevision),
    env.NEXTAP_DB.prepare(`INSERT INTO audit_events (id, actor_subject, action, entity_type, entity_id, details_json, created_at)
      SELECT ?, ?, 'publication.candidate_prepared', 'publication_candidate', ?, ?, ? WHERE ${RECEIPT_GATE}`)
      .bind(crypto.randomUUID(), identity.subject, candidateId,
        JSON.stringify({ businessId, pageId: input.pageId, idempotencyKey, businessRevision: input.expectedBusinessRevision, pageRevision: input.expectedPageRevision, status: "pending_artifacts" }),
        now, ...gateValues),
  ];
}

async function updateDraft(request: Request, env: Env, identity: StaffIdentity, businessId: string): Promise<Response> {
  const denied = authorize(identity, "edit", businessId); if (denied) return denied;
  const idempotencyKey = validatedIdempotencyKey(request);
  if (!idempotencyKey) return json({ error: "invalid_idempotency_key" }, 400);
  const parsedBody = await readJsonBody(request);
  if (!parsedBody.ok) return parsedBody.response;
  if (!validDraft(parsedBody.body, businessId)) return json({ error: "invalid_draft" }, 400);
  const input = parsedBody.body;
  const fingerprint = await sha256(JSON.stringify(input));
  const operation = `admin:draft:${businessId}:${input.pageId}`;
  const prior = await readMutationReceipt(env, identity, operation, idempotencyKey);
  if (prior) return replayMutationReceipt(prior, fingerprint);
  if (!(await hasOwnedFeatureMedia(env.NEXTAP_DB, businessId, input.sections))) return json({ error: "invalid_draft" }, 400);
  const requestedSlug = input.page?.slug;
  let previousSlug: string | null = null;
  if (requestedSlug !== undefined) {
    const owner = await env.NEXTAP_DB.prepare("SELECT page_id FROM slug_registry WHERE slug = ?").bind(requestedSlug).first<{ page_id: string }>();
    if (owner && owner.page_id !== input.pageId) return json({ error: "slug_taken" }, 409);
    previousSlug = (await env.NEXTAP_DB.prepare("SELECT s.slug FROM slug_registry s JOIN business_pages p ON p.id = s.page_id WHERE s.page_id = ? AND p.business_id = ? AND s.kind = 'canonical'")
      .bind(input.pageId, businessId).first<{ slug: string }>())?.slug ?? null;
  }

  return commitDraft(env, identity, { businessId, idempotencyKey, operation, fingerprint, input, previousSlug });
}

type DraftResult = { ok: true; businessId: string; pageId: string; businessRevision: number; pageRevision: number };
type DraftCommit = { businessId: string; idempotencyKey: string; operation: string; fingerprint: string; input: DraftInput; previousSlug: string | null; now: string; result: DraftResult };

async function commitDraft(env: Env, identity: StaffIdentity, previous: Omit<DraftCommit, "now" | "result">): Promise<Response> {
  const input = previous.input;
  const now = new Date().toISOString();
  const result = { ok: true as const, businessId: previous.businessId, pageId: input.pageId, businessRevision: input.expectedBusinessRevision + 1, pageRevision: input.expectedPageRevision + 1 };
  const command = { ...previous, now, result };
  const batch = await env.NEXTAP_DB.batch(buildDraftStatements(env, identity, command));
  if (batch.some((statementResult) => !statementResult.success)) return json({ error: "write_failed" }, 500);
  const committed = await env.NEXTAP_DB.prepare("SELECT request_fingerprint FROM operation_receipts WHERE actor_subject = ? AND operation = ? AND idempotency_key = ?")
    .bind(identity.subject, command.operation, command.idempotencyKey).first<{ request_fingerprint: string }>();
  if (!committed && input.page?.slug !== undefined) {
    const owner = await env.NEXTAP_DB.prepare("SELECT page_id FROM slug_registry WHERE slug = ?").bind(input.page.slug).first<{ page_id: string }>();
    if (owner && owner.page_id !== input.pageId) return json({ error: "slug_taken" }, 409);
  }
  if (!committed) return json({ error: "revision_conflict" }, 409);
  if (committed.request_fingerprint !== command.fingerprint) return json({ error: "idempotency_conflict" }, 409);
  return json(result, 200);
}

function buildDraftStatements(env: Env, identity: StaffIdentity, command: DraftCommit): D1PreparedStatement[] {
  const { businessId, idempotencyKey, operation, fingerprint, input, previousSlug, now, result } = command;
  const requestedSlug = input.page?.slug;
  const gate = "EXISTS (SELECT 1 FROM operation_receipts WHERE actor_subject = ? AND operation = ? AND idempotency_key = ? AND request_fingerprint = ? AND created_at = ?)";
  const receipt = env.NEXTAP_DB.prepare(`INSERT INTO operation_receipts (actor_subject, operation, idempotency_key, request_fingerprint, entity_id, result_json, created_at)
    SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM businesses WHERE id = ? AND draft_revision = ?)
      AND EXISTS (SELECT 1 FROM business_pages WHERE id = ? AND business_id = ? AND draft_revision = ?)
      AND (? IS NULL OR NOT EXISTS (SELECT 1 FROM slug_registry WHERE slug = ? AND page_id <> ?))
    ON CONFLICT(actor_subject, operation, idempotency_key) DO NOTHING`)
    .bind(identity.subject, operation, idempotencyKey, fingerprint, input.pageId, JSON.stringify(result), now, businessId, input.expectedBusinessRevision, input.pageId, businessId, input.expectedPageRevision, requestedSlug ?? null, requestedSlug ?? null, input.pageId);
  const gateValues = [identity.subject, operation, idempotencyKey, fingerprint, now];
  const slugStatements = requestedSlug === undefined ? [] : [
    env.NEXTAP_DB.prepare(`UPDATE slug_registry SET kind = 'alias' WHERE page_id = ? AND kind = 'canonical' AND slug <> ? AND ${gate}`)
      .bind(input.pageId, requestedSlug, ...gateValues),
    env.NEXTAP_DB.prepare(`UPDATE slug_registry SET kind = 'canonical' WHERE slug = ? AND page_id = ? AND kind = 'alias' AND ${gate}`)
      .bind(requestedSlug, input.pageId, ...gateValues),
    env.NEXTAP_DB.prepare(`INSERT INTO slug_registry (slug, page_id, kind, created_at)
      SELECT ?, ?, 'canonical', ? WHERE ${gate} AND NOT EXISTS (SELECT 1 FROM slug_registry WHERE slug = ?)
      ON CONFLICT(slug) DO NOTHING`)
      .bind(requestedSlug, input.pageId, now, ...gateValues, requestedSlug),
  ];
  const statements = [receipt, ...slugStatements,
    env.NEXTAP_DB.prepare(`UPDATE businesses SET name = COALESCE(?, name), category = COALESCE(?, category), draft_revision = draft_revision + 1, updated_at = ? WHERE id = ? AND draft_revision = ? AND ${gate}`)
      .bind(input.business?.name ?? null, input.business?.category ?? null, now, businessId, input.expectedBusinessRevision, ...gateValues),
    env.NEXTAP_DB.prepare(`UPDATE business_pages SET template = COALESCE(?, template), palette_id = COALESCE(?, palette_id), contact_config_json = COALESCE(?, contact_config_json), has_menu = COALESCE(?, has_menu), draft_revision = draft_revision + 1, updated_at = ? WHERE id = ? AND business_id = ? AND draft_revision = ? AND ${gate}`)
      .bind(input.page?.template ?? null, input.page?.paletteId ?? null, input.page?.contactConfig ? JSON.stringify(input.page.contactConfig) : null, input.page?.hasMenu === undefined ? null : Number(input.page.hasMenu), now, input.pageId, businessId, input.expectedPageRevision, ...gateValues),
    env.NEXTAP_DB.prepare(`DELETE FROM page_sections WHERE page_id = ? AND ${gate}`).bind(input.pageId, ...gateValues),
    ...input.sections.map((section) => env.NEXTAP_DB.prepare(`INSERT INTO page_sections (id, page_id, section_key, title, position, enabled, kind, content_json, created_at, updated_at)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${gate}`).bind(section.id, input.pageId, section.key, section.title, section.position, Number(section.enabled), section.kind, JSON.stringify(section.content), now, now, ...gateValues)),
    env.NEXTAP_DB.prepare(`INSERT INTO audit_events (id, actor_subject, action, entity_type, entity_id, details_json, created_at)
      SELECT ?, ?, 'draft.updated', 'page', ?, ?, ? WHERE ${gate}`).bind(crypto.randomUUID(), identity.subject, input.pageId, JSON.stringify({ businessId, idempotencyKey, businessRevision: result.businessRevision, pageRevision: result.pageRevision }), now, ...gateValues),
    ...(requestedSlug !== undefined && requestedSlug !== previousSlug ? [env.NEXTAP_DB.prepare(`INSERT INTO audit_events (id, actor_subject, action, entity_type, entity_id, details_json, created_at)
      SELECT ?, ?, 'slug.renamed', 'page', ?, ?, ? WHERE ${gate}`)
        .bind(crypto.randomUUID(), identity.subject, input.pageId, JSON.stringify({ businessId, from: previousSlug, to: requestedSlug }), now, ...gateValues)] : []),
  ];
  return statements;
}

type SectionInput = { id: string; key: string; title: string; position: number; enabled: boolean; kind: string; content: Record<string, unknown> };
type DraftInput = { pageId: string; expectedBusinessRevision: number; expectedPageRevision: number; business?: { name?: string; category?: string }; page?: { template?: string; paletteId?: string; contactConfig?: Record<string, unknown>; hasMenu?: boolean; slug?: string }; sections: SectionInput[] };
function validPublicationCandidateInput(value: unknown): value is PublicationCandidateInput {
  return isRecord(value) && onlyKeys(value, ["pageId", "expectedBusinessRevision", "expectedPageRevision"])
    && typeof value.pageId === "string" && safeId(value.pageId)
    && Number.isSafeInteger(value.expectedBusinessRevision) && Number(value.expectedBusinessRevision) >= 0
    && Number.isSafeInteger(value.expectedPageRevision) && Number(value.expectedPageRevision) >= 0;
}

function validDraft(value: unknown, businessId: string): value is DraftInput {
  if (!isRecord(value) || !onlyKeys(value, ["pageId", "expectedBusinessRevision", "expectedPageRevision", "business", "page", "sections"])) return false;
  if (typeof value.pageId !== "string" || !safeId(value.pageId) || !Number.isSafeInteger(value.expectedBusinessRevision) || !Number.isSafeInteger(value.expectedPageRevision) || Number(value.expectedBusinessRevision) < 0 || Number(value.expectedPageRevision) < 0 || !Array.isArray(value.sections)) return false;
  if (value.business !== undefined && !validBusinessDraft(value.business)) return false;
  if (value.page !== undefined && !validPageDraft(value.page)) return false;
  const ids = new Set<string>(), keys = new Set<string>(), positions = new Set<number>();
  for (const rawSection of value.sections) {
    if (!validSectionDraft(rawSection)) return false;
    const section = rawSection;
    if (ids.has(section.id) || keys.has(section.key) || positions.has(section.position)) return false;
    ids.add(section.id); keys.add(section.key); positions.add(section.position);
  }
  return new TextEncoder().encode(JSON.stringify({ businessId, ...value })).byteLength <= 1_000_000;
}
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === "object" && value !== null && !Array.isArray(value); }
function validBusinessDraft(value: unknown): value is NonNullable<DraftInput["business"]> {
  return isRecord(value) && onlyKeys(value, ["name", "category"])
    && (value.name === undefined || typeof value.name === "string" && value.name.trim() !== "")
    && (value.category === undefined || typeof value.category === "string");
}
function validPageDraft(value: unknown): value is NonNullable<DraftInput["page"]> {
  return isRecord(value) && onlyKeys(value, ["template", "paletteId", "contactConfig", "hasMenu", "slug"])
    && (value.template === undefined || typeof value.template === "string" && isProfileTemplateId(value.template))
    && (value.paletteId === undefined || typeof value.paletteId === "string" && isProfilePaletteId(value.paletteId))
    && (value.hasMenu === undefined || typeof value.hasMenu === "boolean")
    && (value.contactConfig === undefined || isRecord(value.contactConfig))
    && (value.slug === undefined || typeof value.slug === "string" && SLUG_PATTERN.test(value.slug));
}
function validSectionDraft(value: unknown): value is SectionInput {
  return isRecord(value) && typeof value.id === "string" && safeId(value.id)
    && typeof value.key === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(value.key)
    && Number.isInteger(value.position) && Number(value.position) >= 0 && Number(value.position) <= 32767
    && typeof value.title === "string" && typeof value.enabled === "boolean"
    && typeof value.kind === "string" && ALLOWED_SECTIONS.has(value.kind)
    && isRecord(value.content) && validSectionContent(value.kind, value.content);
}
function validSectionContent(kind: string, content: Record<string, unknown>): boolean {
  if (new TextEncoder().encode(JSON.stringify(content)).byteLength > 65536) return false;
  if (kind === "hero" && ["coverUrl", "logoUrl"].some(key => {
    const value = content[key];
    return value !== undefined && value !== "" && !safeContentUrl(value);
  })) return false;
  if (kind === "hero" && ["coverMediaId", "logoMediaId"].some(key => content[key] !== undefined && (typeof content[key] !== "string" || !safeId(content[key])))) return false;
  if (kind === "faq") return content.items === undefined || validUniqueEntries(content.items, ["id", "question", "answer"], validFaqEntry);
  if (kind === "testimonials") return content.items === undefined || validUniqueEntries(content.items, ["id", "quote", "authorName", "context"], validTestimonialEntry);
  if (kind === "services" && content.cards !== undefined) return validUniqueEntries(content.cards, ["id", "title", "description", "imageMediaId", "cta"], validServiceCard);
  if (kind === "gallery" && content.items !== undefined && (!Array.isArray(content.items) || content.items.some(entry => !validGalleryEntry(entry)))) return false;
  return true;
}
function validUniqueEntries(value: unknown, allowed: readonly string[], isValidEntry: (entry: Record<string, unknown>) => boolean): boolean {
  if (!Array.isArray(value)) return false;
  const ids = new Set<string>();
  for (const entry of value) {
    if (!isRecord(entry) || typeof entry.id !== "string" || !safeId(entry.id) || ids.has(entry.id) || !onlyKeys(entry, allowed) || !isValidEntry(entry)) return false;
    ids.add(entry.id);
  }
  return true;
}
function validFaqEntry(entry: Record<string, unknown>): boolean {
  return typeof entry.question === "string" && typeof entry.answer === "string";
}
function validTestimonialEntry(entry: Record<string, unknown>): boolean {
  return typeof entry.quote === "string" && typeof entry.authorName === "string" && (entry.context === undefined || typeof entry.context === "string");
}
function validServiceCard(entry: Record<string, unknown>): boolean {
  return typeof entry.title === "string" && (entry.description === undefined || typeof entry.description === "string")
    && (entry.imageMediaId === undefined || typeof entry.imageMediaId === "string" && safeId(entry.imageMediaId))
    && (entry.cta === undefined || validServiceCta(entry.cta));
}
function validServiceCta(value: unknown): boolean {
  return isRecord(value) && onlyKeys(value, ["label", "href"]) && typeof value.label === "string"
    && (value.href === undefined || typeof value.href === "string" && (value.href === "" || safeActionHref(value.href)));
}
function validGalleryEntry(value: unknown): boolean {
  return isRecord(value) && (value.url === undefined || typeof value.url === "string" && (value.url === "" || safeMediaHref(value.url)));
}
function onlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  const keys = new Set(allowed);
  return Object.keys(value).every(key => keys.has(key));
}
function safeActionHref(value: string): boolean {
  if (value.startsWith("/") && !value.startsWith("//") && !value.includes("\\") && !value.split("/").includes("..")) return true;
  try {
    const url = new URL(value);
    return ["https:", "tel:", "mailto:"].includes(url.protocol) && (url.protocol !== "https:" || (!url.username && !url.password));
  } catch { return false; }
}
function safeMediaHref(value: string): boolean {
  if (value.startsWith("/") && !value.startsWith("//") && !value.includes("\\") && !value.split("/").includes("..")) return true;
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password;
  } catch { return false; }
}
async function hasOwnedFeatureMedia(db: D1Database, businessId: string, sections: readonly SectionInput[]): Promise<boolean> {
  const ids = [...new Set(sections.flatMap(section => {
    if (section.kind === "hero") return [section.content.coverMediaId, section.content.logoMediaId].filter((id): id is string => typeof id === "string");
    if (section.kind === "services" && Array.isArray(section.content.cards)) {
      return section.content.cards.flatMap(card => isRecord(card) && typeof card.imageMediaId === "string" ? [card.imageMediaId] : []);
    }
    return [];
  }))];
  if (ids.length === 0) return true;
  const result = await db.prepare("SELECT id FROM media_assets WHERE business_id = ? AND id IN (SELECT value FROM json_each(?))")
    .bind(businessId, JSON.stringify(ids)).all<{ id: string }>();
  return new Set((result.results ?? []).map(row => row.id)).size === ids.length;
}
async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
