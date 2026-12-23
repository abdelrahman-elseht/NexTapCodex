// Owns the business rules and durable mutation for page-scoped collaborator grants.
import type { D1Database } from "@cloudflare/workers-types";

export const ownerDelegableCapabilities = {
  "page:read": "profile",
  "page:edit": "profile",
  "page:publish": "profile",
  "media:upload": "profile",
  "catalog:products_edit": "catalog",
  "catalog:taxonomy_edit": "catalog",
  "catalog:offers_edit": "catalog",
  "tracking:manage": "analytics",
  "leads:read": "wifi_leads",
  "leads:export": "wifi_leads",
  "leads:delete": "wifi_leads",
  "schedule:manage": "schedule",
  // Loyalty program changes and guest count fixes for a collaborator (owner, Dec 19). Loyalty sits behind page editing
  // (routes/owner-pager.ts branchAccess), so it is under the profile module and needs page:edit too; the tier check stays
  // on the loyalty routes. Cashier PINs, cashier phones and removing a guest's card stay owner-only.
  "loyalty:manage": "profile",
} as const;

export type OwnerDelegableCapability = keyof typeof ownerDelegableCapabilities;

export interface UpdateOwnerGrantInput {
  actor: { identityId: string; issuer: string; subject: string };
  businessId: string;
  membershipId: string;
  pageId: string;
  capabilities: OwnerDelegableCapability[];
  expectedGrantRevision: number;
  expectedMembershipRevision: number;
  operationId: string;
  idempotencyKey: string;
  requestFingerprint: string;
  now?: Date;
}

export interface UpdateOwnerGrantResult {
  membershipId: string;
  pageId: string;
  capabilities: OwnerDelegableCapability[];
  membershipRevision: number;
  grantRevision: number;
  replayed?: boolean;
}

/** Replaces one collaborator's complete capability set on one existing page. */
export async function updateGrant(db: D1Database, input: UpdateOwnerGrantInput): Promise<UpdateOwnerGrantResult> {
  assertInput(input);
  const prior = await readReceipt(db, input);
  if (prior) return parseResult(prior);

  const membership = await db.prepare(`SELECT m.id, m.grant_revision FROM owner_memberships m
    JOIN owner_identities i ON i.id = m.identity_id
    WHERE m.id = ? AND m.business_id = ? AND m.membership_kind = 'staff' AND m.active = 1
      AND i.active = 1`).bind(input.membershipId, input.businessId)
    .first<{ id: string; grant_revision: number }>();
  if (!membership) throw new Error("membership_invalid");
  if (membership.grant_revision !== input.expectedMembershipRevision) throw new Error("revision_conflict");

  const page = await db.prepare("SELECT 1 AS allowed FROM business_pages WHERE id = ? AND business_id = ?")
    .bind(input.pageId, input.businessId).first();
  if (!page) throw new Error("page_invalid");

  const capabilities = [...new Set(input.capabilities)].sort() as OwnerDelegableCapability[];
  if (capabilities.length !== input.capabilities.length) throw new Error("invalid_grant_set");
  if (capabilities.length > 0 && !capabilities.includes("page:read")) throw new Error("page_read_required");
  if (capabilities.includes("loyalty:manage") && !capabilities.includes("page:edit")) throw new Error("page_edit_required");
  for (const capability of capabilities) {
    const moduleId = ownerDelegableCapabilities[capability];
    const module = await db.prepare(`SELECT assigned FROM owner_page_module_assignments
      WHERE page_id = ? AND module_id = ?`).bind(input.pageId, moduleId).first<{ assigned: number }>();
    if (module?.assigned !== 1) throw new Error("module_unassigned");
  }

  const currentRows = await db.prepare(`SELECT capability FROM owner_page_grants
    WHERE business_id = ? AND membership_id = ? AND page_id = ? AND active = 1`)
    .bind(input.businessId, input.membershipId, input.pageId).all<{ capability: OwnerDelegableCapability }>();
  const current = new Set((currentRows.results ?? []).map((row) => row.capability));
  const next = new Set(capabilities);
  const removed = [...current].filter((capability) => !next.has(capability));
  const added = capabilities.filter((capability) => !current.has(capability));
  const now = (input.now ?? new Date()).toISOString();
  const result: UpdateOwnerGrantResult = {
    membershipId: input.membershipId, pageId: input.pageId, capabilities,
    membershipRevision: input.expectedMembershipRevision + 1,
    grantRevision: input.expectedGrantRevision + 1,
  };

  // D1 batches run transactionally. The first statement uses the operation
  // receipt's own fingerprint constraint as a rollback sentinel on stale scope.
  const statements = [
    db.prepare(`INSERT INTO operation_receipts(actor_id,operation_id,idempotency_key,request_sha256,response_json,created_at)
      SELECT 'guard','guard','guard','','{}',?
      WHERE NOT EXISTS (
        SELECT 1 FROM owner_memberships target JOIN owner_identities ti ON ti.id = target.identity_id
        JOIN owner_identities oi ON oi.id = ? JOIN owner_memberships owner ON owner.identity_id = oi.id
        JOIN owner_service_settings service ON service.business_id = owner.business_id
        JOIN owner_business_grant_state grant_state ON grant_state.business_id = owner.business_id
        WHERE target.id = ? AND target.business_id = ? AND target.active = 1 AND target.membership_kind = 'staff'
          AND target.grant_revision = ? AND ti.active = 1 AND oi.issuer = ? AND oi.subject = ? AND oi.active = 1
          AND owner.business_id = ? AND owner.active = 1 AND owner.membership_kind = 'owner' AND service.enabled = 1
          AND grant_state.revision = ?)
      OR NOT EXISTS (SELECT 1 FROM business_pages WHERE id = ? AND business_id = ?)`)
      .bind(now, input.actor.identityId, input.membershipId, input.businessId,
        input.expectedMembershipRevision, input.actor.issuer, input.actor.subject, input.businessId,
        input.expectedGrantRevision, input.pageId, input.businessId),
    db.prepare(`UPDATE owner_memberships SET grant_revision = grant_revision + 1, updated_at = ?
      WHERE id = ? AND business_id = ? AND membership_kind = 'staff' AND active = 1 AND grant_revision = ?
        AND EXISTS (SELECT 1 FROM owner_identities WHERE id = owner_memberships.identity_id AND active = 1)
        AND EXISTS (SELECT 1 FROM owner_identities oi JOIN owner_memberships om ON om.identity_id = oi.id
          JOIN owner_service_settings s ON s.business_id = om.business_id
          WHERE oi.id = ? AND oi.issuer = ? AND oi.subject = ? AND oi.active = 1
            AND om.business_id = ? AND om.active = 1 AND om.membership_kind = 'owner' AND s.enabled = 1)
        AND EXISTS (SELECT 1 FROM owner_business_grant_state WHERE business_id = ? AND revision = ?)`)
      .bind(now, input.membershipId, input.businessId, input.expectedMembershipRevision,
        input.actor.identityId, input.actor.issuer, input.actor.subject, input.businessId,
        input.businessId, input.expectedGrantRevision),
    db.prepare(`UPDATE owner_business_grant_state SET revision = revision + 1, updated_at = ?
      WHERE business_id = ? AND revision = ?`).bind(now, input.businessId, input.expectedGrantRevision),
    ...removed.map((capability) => db.prepare(`UPDATE owner_page_grants SET active = 0, revision = revision + 1, updated_at = ?
      WHERE business_id = ? AND membership_id = ? AND page_id = ? AND capability = ? AND active = 1`)
      .bind(now, input.businessId, input.membershipId, input.pageId, capability)),
    ...added.map((capability) => db.prepare(`INSERT INTO owner_page_grants
      (membership_id,business_id,page_id,capability,active,revision,updated_at) VALUES(?,?,?,?,1,1,?)
      ON CONFLICT(membership_id,page_id,capability) DO UPDATE SET active = 1, revision = owner_page_grants.revision + 1, updated_at = excluded.updated_at`)
      .bind(input.membershipId, input.businessId, input.pageId, capability, now)),
    db.prepare(`INSERT INTO operation_receipts(actor_id,operation_id,idempotency_key,request_sha256,response_json,created_at)
      VALUES (?,?,?,?,?,?)`).bind(input.actor.identityId, input.operationId, input.idempotencyKey,
        input.requestFingerprint, JSON.stringify(result), now),
    db.prepare(`INSERT INTO audit_events(id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      VALUES (?,?,?,?,?,?,?,?,?)`).bind(crypto.randomUUID(), input.actor.identityId, input.operationId,
        input.businessId, "owner_membership", input.membershipId, "succeeded",
        JSON.stringify({ membershipId: input.membershipId, pageId: input.pageId, capabilities }), now),
  ];
  try {
    await db.batch(statements);
  } catch (error) {
    const receipt = await db.prepare(`SELECT request_sha256 FROM operation_receipts
      WHERE actor_id = ? AND operation_id = ? AND idempotency_key = ?`)
      .bind(input.actor.identityId, input.operationId, input.idempotencyKey).first<{ request_sha256: string }>();
    if (receipt) {
      if (receipt.request_sha256 !== input.requestFingerprint) throw new Error("idempotency_conflict");
      return parseResult((await readReceipt(db, input))!);
    }
    const owner = await db.prepare(`SELECT 1 AS allowed FROM owner_identities i JOIN owner_memberships m ON m.identity_id=i.id
      JOIN owner_service_settings s ON s.business_id=m.business_id WHERE i.id=? AND i.issuer=? AND i.subject=?
      AND i.active=1 AND m.business_id=? AND m.active=1 AND m.membership_kind='owner' AND s.enabled=1`)
      .bind(input.actor.identityId, input.actor.issuer, input.actor.subject, input.businessId).first();
    if (!owner) throw new Error("forbidden");
    const currentMembership = await db.prepare("SELECT grant_revision FROM owner_memberships WHERE id=? AND business_id=? AND active=1 AND membership_kind='staff'")
      .bind(input.membershipId, input.businessId).first<{ grant_revision: number }>();
    if (!currentMembership) throw new Error("membership_invalid");
    if (currentMembership.grant_revision !== input.expectedMembershipRevision) throw new Error("revision_conflict");
    const state = await db.prepare("SELECT revision FROM owner_business_grant_state WHERE business_id=?")
      .bind(input.businessId).first<{ revision: number }>();
    if (!state || state.revision !== input.expectedGrantRevision) throw new Error("revision_conflict");
    const pageStillExists = await db.prepare("SELECT 1 FROM business_pages WHERE id=? AND business_id=?")
      .bind(input.pageId, input.businessId).first();
    if (!pageStillExists) throw new Error("page_invalid");
    const assigned = await db.prepare("SELECT assigned FROM owner_page_module_assignments WHERE page_id=? AND module_id=?")
      .bind(input.pageId, capabilities.length ? ownerDelegableCapabilities[capabilities[0]!] : "profile").first<{ assigned: number }>();
    if (capabilities.length && assigned?.assigned !== 1) throw new Error("module_unassigned");
    throw error;
  }
  return result;
}

function assertInput(input: UpdateOwnerGrantInput): void {
  if (!input.actor.identityId || !input.actor.issuer || !input.actor.subject || !input.businessId ||
    !input.membershipId || !input.pageId || !input.operationId || !input.idempotencyKey ||
    !/^[a-f0-9]{64}$/.test(input.requestFingerprint)) throw new Error("invalid_operation");
  if (!Number.isInteger(input.expectedGrantRevision) || input.expectedGrantRevision < 1 ||
    !Number.isInteger(input.expectedMembershipRevision) || input.expectedMembershipRevision < 1) throw new Error("revision_conflict");
  if (!Array.isArray(input.capabilities) || input.capabilities.some((capability) => !(capability in ownerDelegableCapabilities))) {
    throw new Error("invalid_grant_set");
  }
}

async function readReceipt(db: D1Database, input: UpdateOwnerGrantInput): Promise<Record<string, unknown> | null> {
  const row = await db.prepare(`SELECT request_sha256,response_json FROM operation_receipts
    WHERE actor_id = ? AND operation_id = ? AND idempotency_key = ?`)
    .bind(input.actor.identityId, input.operationId, input.idempotencyKey)
    .first<{ request_sha256: string; response_json: string }>();
  if (!row) return null;
  if (row.request_sha256 !== input.requestFingerprint) throw new Error("idempotency_conflict");
  const value: unknown = JSON.parse(row.response_json);
  if (!isRecord(value)) throw new Error("invalid_operation_receipt");
  return { ...value, replayed: true };
}

function parseResult(value: Record<string, unknown>): UpdateOwnerGrantResult {
  if (typeof value.membershipId !== "string" || typeof value.pageId !== "string" ||
    !Array.isArray(value.capabilities) || value.capabilities.some((capability) => typeof capability !== "string" || !(capability in ownerDelegableCapabilities)) ||
    typeof value.membershipRevision !== "number" || typeof value.grantRevision !== "number") throw new Error("invalid_operation_receipt");
  return value as unknown as UpdateOwnerGrantResult;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
