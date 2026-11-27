#!/usr/bin/env node
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const CONFIG = resolve(ROOT, "infra/cloudflare/phase4-5-owner-acceptance.wrangler.toml");
const ACCOUNT_ID = "a401ce0eabf88b4042e48ba94180234b";
const TARGETS = [
  { databaseId: "25ce0b82-84e4-49de-8b43-104e0d41d285", databaseName: "nextap-phase45-acceptance-20261120-1552-bc4f-db", accountId: ACCOUNT_ID,
    config: CONFIG, configPath: "infra/cloudflare/phase4-5-owner-acceptance.wrangler.toml" },
  { databaseId: "a1af1415-3373-4d1f-827f-df4844cb2f76", databaseName: "nextap-phase45-clean-20261127-db", accountId: ACCOUNT_ID,
    config: resolve(ROOT, "infra/cloudflare/phase4-5-owner-clean-20261127.wrangler.toml"), configPath: "infra/cloudflare/phase4-5-owner-clean-20261127.wrangler.toml" },
];
const OWNER_EMAIL = "elsehtabdelrahman@gmail.com";
const OPERATOR_SUBJECT = "phase45-acceptance-bootstrap-operator";
const BUSINESS_ID = "b4500000-0000-4000-8000-000000000001";
const PAGE_ID = "b4500000-0000-4000-8000-000000000002";
const INVITATION_ID = "b4500000-0000-4000-8000-000000000003";
const OPERATION_ID = "b4500000-0000-4000-8000-000000000004";
const SLUG = "phase45-acceptance-synthetic-owner";
const REISSUE_OPERATION = "owner.bootstrap_invitation_reissue";
const SAFE_BOOTSTRAP_ERRORS = new WeakSet();
const D1_REQUEST_ERROR_CATEGORIES = new Set(["fetch_failed", "response_invalid"]);
const APPLICATION_TABLES = [
  "audit_events", "backup_media_prune_outbox", "business_pages", "businesses", "card_assignment_history",
  "card_batches", "cards", "catalog_categories", "catalog_product_categories", "catalog_products",
  "media_assets", "operation_receipts", "owner_catalog_publications", "owner_identities", "owner_invitations",
  "owner_memberships", "owner_operation_receipts", "owner_page_drafts", "owner_page_grants",
  "owner_publication_intents", "owner_service_settings", "page_assignment_revisions", "page_catalogs",
  "page_module_assignments", "page_publications", "page_schedule_drafts", "page_schedule_generations",
  "page_schedule_jobs", "page_schedule_offer_products", "page_schedule_page_generations", "page_schedule_pages",
  "page_schedule_work", "page_sections", "pages_target_lease", "pages_target_phase_claims",
  "profile_analytics_daily",
  "publication_candidates", "publication_media", "replacement_media_deletions", "slug_registry",
  "staff_capabilities", "staff_identities",
];
const REISSUE_ALLOWED_TABLES = new Set([
  "audit_events", "business_pages", "businesses", "owner_invitations", "owner_operation_receipts",
  "owner_service_settings", "pages_target_lease", "slug_registry",
]);
const fail = (message) => {
  const error = new Error(message);
  SAFE_BOOTSTRAP_ERRORS.add(error);
  throw error;
};

function reissueError(category) {
  const error = new Error(`Reissue status unconfirmed (${category}). Run --preflight before any retry.`);
  SAFE_BOOTSTRAP_ERRORS.add(error);
  return error;
}

function d1RequestError(category) {
  const error = new Error("Phase 4.5 D1 request failed. No invitation material was returned.");
  error.category = category;
  SAFE_BOOTSTRAP_ERRORS.add(error);
  return error;
}

function safeHttpStatus(status) {
  return Number.isInteger(status) && status >= 100 && status <= 599 ? `http_non_ok_${status}` : "http_non_ok";
}

async function safeHttpErrorCategory(response) {
  const statusCategory = safeHttpStatus(response.status);
  if (statusCategory === "http_non_ok") return statusCategory;
  const payload = await response.json().catch(() => null);
  const codes = Array.isArray(payload?.errors) ? payload.errors.map((error) => error?.code) : [];
  const code = codes.find((candidate) => (typeof candidate === "number" && Number.isSafeInteger(candidate)
      ? /^\d{1,10}$/.test(String(candidate))
      : typeof candidate === "string" && /^\d{1,10}$/.test(candidate)));
  return code === undefined ? statusCategory : `${statusCategory}_cf_${code}`;
}

export function validateTarget({ databaseId, databaseName, accountId, configText }) {
  const bindings = [...configText.matchAll(/^\[\[d1_databases\]\]([\s\S]*?)(?=^\[|(?![\s\S]))/gm)];
  if (bindings.length !== 1) fail("Phase 4.5 bootstrap config must contain exactly one D1 binding.");
  const bindingName = bindings[0][1].match(/^database_name\s*=\s*"([^"]+)"\s*$/m)?.[1];
  const bindingId = bindings[0][1].match(/^database_id\s*=\s*"([^"]+)"\s*$/m)?.[1];
  const bindingAccount = configText.match(/^account_id\s*=\s*"([^"]+)"\s*$/m)?.[1];
  const expected = TARGETS.find((target) => target.databaseId === bindingId && target.databaseName === bindingName && target.accountId === bindingAccount);
  if (!expected) fail("Phase 4.5 bootstrap config does not match the pinned isolated acceptance target.");
  if (databaseId !== expected.databaseId || databaseName !== expected.databaseName || accountId !== expected.accountId) {
    fail("Phase 4.5 bootstrap target identity is not the pinned isolated acceptance database.");
  }
  return { databaseId: expected.databaseId, databaseName: expected.databaseName, accountId: expected.accountId };
}

function isPinnedTarget(target) {
  const pinned = TARGETS.some((expected) => expected.databaseId === target.databaseId
    && expected.databaseName === target.databaseName && expected.accountId === target.accountId);
  if (!pinned) fail("Phase 4.5 bootstrap target identity is not the pinned isolated acceptance database.");
  return true;
}

function query(sql, params = []) {
  return { sql, params };
}

export async function requestD1(target, token, batch) {
  let response;
  try {
    response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${target.accountId}/d1/database/${target.databaseId}/query`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ batch }),
    });
  } catch {
    throw d1RequestError("fetch_failed");
  }
  if (!response.ok) throw d1RequestError(await safeHttpErrorCategory(response));
  const payload = await response.json().catch(() => null);
  if (payload?.success !== true || !Array.isArray(payload.result)) throw d1RequestError("response_invalid");
  return payload.result;
}

function migrationNames() {
  return readdirSync(resolve(ROOT, "infra/cloudflare/d1/migrations"))
    .filter((name) => /^\d{4}_.+\.sql$/.test(name))
    .sort()
    .map((name) => name.slice(0, -4));
}

function canonicalMigrationName(name) {
  if (typeof name !== "string" || !/^\d{4}_.+(?:\.sql)?$/.test(name)) return null;
  return name.endsWith(".sql") ? name.slice(0, -4) : name;
}

function resultRows(results, index) {
  const statement = results[index];
  if (!statement?.success || !Array.isArray(statement.results)) fail("Phase 4.5 D1 readiness check failed.");
  return statement.results;
}

function verifyMigrationLedger(results) {
  const expected = migrationNames();
  const applied = resultRows(results, 0).map((row) => canonicalMigrationName(row?.name));
  if (applied.length !== expected.length || applied.some((migration, index) => migration !== expected[index])) {
    fail("Phase 4.5 acceptance D1 migration ledger does not exactly match checked-in migrations.");
  }
  const missingOwnerTables = ["owner_invitations", "owner_service_settings", "owner_operation_receipts", "pages_target_lease"]
    .filter((table) => !resultRows(results, 1).some((row) => row.name === table));
  if (missingOwnerTables.length) fail("Phase 4.5 acceptance D1 owner schema is incomplete.");
}

function emptyTargetGuard(tables) {
  const empty = tables.filter((table) => table !== "pages_target_lease")
    .map((table) => `NOT EXISTS (SELECT 1 FROM "${table}" LIMIT 1)`).join(" AND ");
  const idleLease = `(SELECT COUNT(*) FROM pages_target_lease)=1 AND EXISTS (
    SELECT 1 FROM pages_target_lease WHERE target_id=1 AND generation=0 AND state='idle'
      AND operation_id IS NULL AND lease_owner IS NULL AND lease_expires_at IS NULL
      AND acquired_at IS NULL AND last_terminal_status IS NULL
      AND updated_at='1970-01-01T00:00:00.000Z')`;
  // An invalid action deliberately trips the schema CHECK inside the atomic issuance batch.
  return query(`INSERT INTO audit_events (id,actor_subject,action,entity_type,entity_id,details_json,created_at)
    SELECT ?,?,'','invitation',NULL,'{}',? WHERE NOT (${empty} AND ${idleLease})`,
    [OPERATION_ID, OPERATOR_SUBJECT, "2000-01-01T00:00:00.000Z"]);
}

function businessStatements(now) {
  return [
    query(`INSERT INTO businesses (id,name,category,status,created_at,updated_at)
      VALUES (?,?,?,?,?,?)`, [BUSINESS_ID, "NexTap Phase 4.5 Acceptance Sample", "retail", "active", now, now]),
    query(`INSERT INTO business_pages (id,business_id,page_type,template,created_at,updated_at)
      VALUES (?,?, 'main','retail',?,?)`, [PAGE_ID, BUSINESS_ID, now, now]),
    query("INSERT INTO slug_registry (slug,page_id,kind,created_at) VALUES (?,?,'canonical',?)", [SLUG, PAGE_ID, now]),
  ];
}

function ownerInvitationStatements(record, now) {
  const { tokenDigest, expiresAt, fingerprint, resultJson } = record;
  return [
    query(`INSERT INTO owner_service_settings (business_id,enabled,grant_revision,updated_by_subject,updated_at)
      VALUES (?,1,0,?,?)`, [BUSINESS_ID, OPERATOR_SUBJECT, now]),
    query(`INSERT INTO owner_invitations
      (id,business_id,email,email_key,role,token_sha256,invited_by_subject,expires_at,created_at)
      VALUES (?,?,?,?,'owner',?,?,?,?)`, [INVITATION_ID, BUSINESS_ID, OWNER_EMAIL, OWNER_EMAIL, tokenDigest, OPERATOR_SUBJECT, expiresAt, now]),
    query(`INSERT INTO owner_operation_receipts
      (actor_subject,operation,idempotency_key,request_fingerprint,operation_id,entity_id,result_json,created_at)
      VALUES (?, 'owner.bootstrap_invitation', ?, ?, ?, ?, ?, ?)`,
      [OPERATOR_SUBJECT, "phase45-owner-bootstrap-2026-11-20", fingerprint, OPERATION_ID, INVITATION_ID, resultJson, now]),
    query(`INSERT INTO audit_events (id,actor_subject,action,entity_type,entity_id,details_json,created_at)
      VALUES (?,?,'owner.bootstrap_invitation_issued','invitation',?,?,?)`,
      [OPERATION_ID, OPERATOR_SUBJECT, INVITATION_ID,
        JSON.stringify({ businessId: BUSINESS_ID, role: "owner", grantRevision: 0 }), now]),
  ];
}

function buildIssuanceBatch({ record, now, tables }) {
  return [emptyTargetGuard(tables), ...businessStatements(now), ...ownerInvitationStatements(record, now)];
}

function createBootstrapRecord(token, now) {
  const bytes = Buffer.from(token, "base64url");
  if (bytes.byteLength !== 32 || bytes.toString("base64url") !== token) fail("Bootstrap token must be 32 bytes encoded as base64url.");
  const tokenDigest = createHash("sha256").update(token).digest("hex");
  const fingerprint = createHash("sha256").update(JSON.stringify([BUSINESS_ID, OWNER_EMAIL, tokenDigest])).digest("hex");
  const expiresAt = new Date(Date.parse(now) + 7 * 24 * 60 * 60 * 1000).toISOString();
  const resultJson = JSON.stringify({ ok: true, invitationId: INVITATION_ID, businessId: BUSINESS_ID, grantRevision: 0 });
  return { tokenDigest, fingerprint, expiresAt, resultJson };
}

async function readApplicationTables(executeBatch) {
  const preflight = await executeBatch([
    query("SELECT name FROM d1_migrations ORDER BY id"),
    query("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT IN ('_cf_KV', 'd1_migrations') ORDER BY name"),
  ]);
  verifyMigrationLedger(preflight);
  const tables = resultRows(preflight, 1).map((row) => row.name);
  if (tables.some((table) => typeof table !== "string" || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(table))) {
    fail("Phase 4.5 D1 schema contains an unexpected table identifier.");
  }
  if (JSON.stringify([...tables].sort()) !== JSON.stringify([...APPLICATION_TABLES].sort())) {
    fail("Phase 4.5 acceptance D1 application-table inventory does not match the checked-in schema.");
  }
  return tables;
}

async function assertEmptyTarget(executeBatch, tables) {
  const applicationTables = tables.filter((table) => table !== "pages_target_lease");
  const emptiness = await executeBatch([
    query(`SELECT ${applicationTables.map((table) => ` (SELECT count(*) FROM "${table}") AS "${table}"`).join(",")}`),
    query(`SELECT target_id,generation,state,operation_id,lease_owner,lease_expires_at,acquired_at,updated_at,last_terminal_status
      FROM pages_target_lease`),
  ]);
  const counts = resultRows(emptiness, 0)[0] ?? {};
  const leases = resultRows(emptiness, 1);
  const idleLease = leases.length === 1 && leases[0].target_id === 1 && leases[0].generation === 0
    && leases[0].state === "idle" && leases[0].operation_id === null && leases[0].lease_owner === null
    && leases[0].lease_expires_at === null && leases[0].acquired_at === null
    && leases[0].updated_at === "1970-01-01T00:00:00.000Z" && leases[0].last_terminal_status === null;
  if (Object.values(counts).some((count) => Number(count) !== 0) || !idleLease) {
    fail("Phase 4.5 acceptance D1 contains data beyond its migration-seeded idle lease; bootstrap stopped before writing.");
  }
}

export async function issueBootstrapInvitation({ target, token, now, executeBatch }) {
  if (!isPinnedTarget(target)) fail("Phase 4.5 bootstrap target identity is not a pinned isolated database.");
  const record = createBootstrapRecord(token, now);
  const tables = await readApplicationTables(executeBatch);
  await assertEmptyTarget(executeBatch, tables);

  const writes = await executeBatch(buildIssuanceBatch({ record, now, tables }));
  if (writes.length !== 8 || writes.some((statement, index) => !statement?.success
    || (index > 0 && Number(statement.meta?.changes) !== 1))) {
    fail("Phase 4.5 bootstrap transaction failed. No invitation material was returned.");
  }
  return `0.${token}`;
}

function exactRowsCondition(table, columns, rows) {
  const rowConditions = rows.map((row) => ({
    sql: `EXISTS (SELECT 1 FROM "${table}" WHERE ${columns.map((column) => `"${column}" IS ?`).join(" AND ")})`,
    params: columns.map((column) => row[column]),
  }));
  return {
    sql: `(SELECT COUNT(*) FROM "${table}")=? AND ${rowConditions.map((condition) => condition.sql).join(" AND ")}`,
    params: [rows.length, ...rowConditions.flatMap((condition) => condition.params)],
  };
}

function fixtureRows(issuedAt) {
  return {
    businesses: [{
      id: BUSINESS_ID, name: "NexTap Phase 4.5 Acceptance Sample", category: "retail", status: "active",
      provider_profiles_json: "{}", draft_revision: 0, created_at: issuedAt, updated_at: issuedAt,
    }],
    business_pages: [{
      id: PAGE_ID, business_id: BUSINESS_ID, parent_page_id: null, page_type: "main", branch_name: null,
      contact_config_json: "{}", template: "retail", is_active: 0, draft_revision: 0,
      published_publication_id: null, created_at: issuedAt, updated_at: issuedAt, has_menu: 0,
      owner_timezone: null, palette_id: "olive-ink",
    }],
    slug_registry: [{ slug: SLUG, page_id: PAGE_ID, kind: "canonical", created_at: issuedAt }],
    owner_service_settings: [{
      business_id: BUSINESS_ID, enabled: 1, grant_revision: 0,
      updated_by_subject: OPERATOR_SUBJECT, updated_at: issuedAt,
    }],
  };
}

function reissueGuard({ tables, invites, auditEvents, receipts, leaseRows, fixture }) {
  const emptyTables = tables.filter((table) => !REISSUE_ALLOWED_TABLES.has(table));
  const emptyState = emptyTables.map((table) => `(SELECT COUNT(*) FROM "${table}")=0`).join(" AND ");
  const inventoryState = `(SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'
    AND name NOT IN ('_cf_KV','d1_migrations'))=?`;
  const inviteState = exactRowsCondition("owner_invitations", [
    "id", "business_id", "email", "email_key", "role", "invited_by_subject", "expires_at",
    "redeemed_identity_id", "redeemed_at", "revoked_at", "created_at",
  ], invites);
  const auditState = exactRowsCondition("audit_events", [
    "id", "actor_subject", "action", "entity_type", "entity_id", "details_json", "created_at",
  ], auditEvents);
  const receiptState = exactRowsCondition("owner_operation_receipts", [
    "actor_subject", "operation", "idempotency_key", "operation_id", "entity_id",
    "result_json", "created_at",
  ], receipts);
  const leaseState = exactRowsCondition("pages_target_lease", [
    "target_id", "generation", "operation_id", "lease_owner", "lease_expires_at", "state", "acquired_at",
    "updated_at", "last_terminal_status",
  ], leaseRows);
  const fixtureStates = Object.entries(fixture).map(([table, rows]) =>
    exactRowsCondition(table, Object.keys(rows[0]), rows));
  const exactFixture = [inventoryState, emptyState, inviteState.sql, auditState.sql, receiptState.sql,
    leaseState.sql, ...fixtureStates.map((state) => state.sql)].join(" AND ");
  const exactFixtureParams = [tables.length, ...inviteState.params, ...auditState.params, ...receiptState.params,
    ...leaseState.params, ...fixtureStates.flatMap((state) => state.params)];
  return query(`INSERT INTO audit_events (id,actor_subject,action,entity_type,entity_id,details_json,created_at)
    SELECT ?,?,'','invitation',NULL,'{}',? WHERE NOT (
      ${exactFixture}
      AND (SELECT COUNT(*) FROM owner_identities)=0 AND (SELECT COUNT(*) FROM owner_memberships)=0
      AND (SELECT COUNT(*) FROM owner_invitations WHERE business_id=? AND email_key=? AND role='owner'
        AND redeemed_at IS NULL AND revoked_at IS NULL)=1
      AND EXISTS (SELECT 1 FROM owner_invitations i WHERE i.business_id=? AND i.email=? AND i.email_key=?
        AND i.role='owner' AND i.redeemed_at IS NULL AND i.redeemed_identity_id IS NULL AND i.revoked_at IS NULL
        AND (i.id=? OR EXISTS (SELECT 1 FROM audit_events a WHERE a.action='owner.bootstrap_invitation_reissued'
          AND a.entity_id=i.id)))
      AND NOT EXISTS (SELECT 1 FROM owner_invitations WHERE business_id<>? OR email_key<>? OR role<>'owner')
      AND NOT EXISTS (SELECT 1 FROM owner_invitations WHERE business_id=? AND email_key=? AND role='owner'
        AND revoked_at IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM audit_events a WHERE a.action='owner.bootstrap_invitation_reissued'
          AND json_extract(a.details_json,'$.revokedInvitationId')=owner_invitations.id))
    )`, [OPERATION_ID, OPERATOR_SUBJECT, "2000-01-01T00:00:00.000Z", ...exactFixtureParams,
    BUSINESS_ID, OWNER_EMAIL,
    BUSINESS_ID, OWNER_EMAIL, OWNER_EMAIL, INVITATION_ID, BUSINESS_ID, OWNER_EMAIL,
    BUSINESS_ID, OWNER_EMAIL]);
}

function parseJsonObject(value) {
  try {
    const parsed = JSON.parse(String(value));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function isOriginalIssue(event, receipt) {
  return event?.id === OPERATION_ID && event.actor_subject === OPERATOR_SUBJECT
    && event.action === "owner.bootstrap_invitation_issued" && event.entity_type === "invitation"
    && event.entity_id === INVITATION_ID
    && JSON.stringify(parseJsonObject(event.details_json))
      === JSON.stringify({ businessId: BUSINESS_ID, role: "owner", grantRevision: 0 })
    && receipt?.actor_subject === OPERATOR_SUBJECT
    && receipt.operation === "owner.bootstrap_invitation"
    && receipt.idempotency_key === "phase45-owner-bootstrap-2026-11-20"
    && receipt.operation_id === OPERATION_ID && receipt.entity_id === INVITATION_ID
    && JSON.stringify(parseJsonObject(receipt.result_json)) === JSON.stringify({
      ok: true, invitationId: INVITATION_ID, businessId: BUSINESS_ID, grantRevision: 0,
    });
}

function reissueLink(event, receipt, inviteById) {
  const details = parseJsonObject(event.details_json);
  const previousId = details?.revokedInvitationId;
  const previousInvite = inviteById.get(previousId);
  const newInvite = inviteById.get(event.entity_id);
  if (event.actor_subject !== OPERATOR_SUBJECT || event.entity_type !== "invitation"
    || !newInvite || !previousInvite || newInvite.id === previousInvite.id
    || previousInvite.revoked_at === null || previousInvite.revoked_at === undefined
    || JSON.stringify(details) !== JSON.stringify({ businessId: BUSINESS_ID, revokedInvitationId: previousId, grantRevision: 0 })
    || !receipt || receipt.actor_subject !== OPERATOR_SUBJECT || receipt.operation !== REISSUE_OPERATION
    || receipt.idempotency_key !== event.id || receipt.entity_id !== newInvite.id
    || JSON.stringify(parseJsonObject(receipt.result_json)) !== JSON.stringify({
      ok: true, invitationId: newInvite.id, businessId: BUSINESS_ID, grantRevision: 0,
    })) return null;
  return { previousId, newId: newInvite.id };
}

function hasExpectedReissueHistory(invites, auditEvents, receipts) {
  const inviteById = new Map(invites.map((invite) => [invite.id, invite]));
  const issueEvent = auditEvents.find((event) => event.id === OPERATION_ID);
  const issueReceipt = receipts.find((receipt) => receipt.operation === "owner.bootstrap_invitation");
  if (auditEvents.length !== invites.length || receipts.length !== invites.length
    || inviteById.size !== invites.length || !inviteById.has(INVITATION_ID)
    || !isOriginalIssue(issueEvent, issueReceipt)) return false;

  const reissueEvents = auditEvents.filter((event) => event.action === "owner.bootstrap_invitation_reissued");
  const reissueReceipts = receipts.filter((receipt) => receipt.operation === REISSUE_OPERATION);
  if (reissueEvents.length !== invites.length - 1 || reissueReceipts.length !== invites.length - 1) return false;
  const nextInviteByPreviousId = new Map();
  for (const event of reissueEvents) {
    const receipt = reissueReceipts.find((candidate) => candidate.operation_id === event.id);
    const link = reissueLink(event, receipt, inviteById);
    if (!link || nextInviteByPreviousId.has(link.previousId) || nextInviteByPreviousId.has(link.newId)) return false;
    nextInviteByPreviousId.set(link.previousId, link.newId);
  }
  const activeInvite = invites.find((invite) => invite.revoked_at === null);
  let currentId = INVITATION_ID;
  const visited = new Set([currentId]);
  while (nextInviteByPreviousId.has(currentId)) {
    currentId = nextInviteByPreviousId.get(currentId);
    if (visited.has(currentId)) return false;
    visited.add(currentId);
  }
  return currentId === activeInvite?.id && visited.size === invites.length
    && invites.every((invite) => invite.business_id === BUSINESS_ID && invite.email === OWNER_EMAIL
      && invite.email_key === OWNER_EMAIL && invite.role === "owner" && invite.invited_by_subject === OPERATOR_SUBJECT
      && invite.redeemed_identity_id === null && invite.redeemed_at === null
      && invite.expires_at === new Date(Date.parse(invite.created_at) + 7 * 24 * 60 * 60 * 1000).toISOString())
    && receipts.every((receipt) => receipt.operation === "owner.bootstrap_invitation" || receipt.operation === REISSUE_OPERATION);
}

function reissueResultCategory(writes, batchLength) {
  if (!Array.isArray(writes) || writes.length !== batchLength) return "response_invalid";
  if (writes.some((statement) => !statement?.success)) return "statement_failed";
  if (Number(writes[0].meta?.changes) !== 0) return "guard_mismatch";
  if (writes.slice(1).some((statement) => Number(statement.meta?.changes) !== 1)) return "write_count_mismatch";
  return null;
}

function hasReissuedInvitations(rows, { record, now, invitationId, oldInvitationId }) {
  const previous = rows.find((row) => row.id === oldInvitationId);
  const replacement = rows.find((row) => row.id === invitationId);
  return rows.length === 2 && previous?.revoked_at === now
    && replacement?.business_id === BUSINESS_ID && replacement.email === OWNER_EMAIL
    && replacement.email_key === OWNER_EMAIL && replacement.role === "owner"
    && replacement.token_sha256 === record.tokenDigest && replacement.invited_by_subject === OPERATOR_SUBJECT
    && replacement.expires_at === record.expiresAt && replacement.created_at === now && replacement.revoked_at === null;
}

function isReissueReceipt(receipt, { operationId, invitationId, fingerprint, now }) {
  return receipt?.actor_subject === OPERATOR_SUBJECT && receipt.operation === REISSUE_OPERATION
    && receipt.idempotency_key === operationId && receipt.request_fingerprint === fingerprint
    && receipt.operation_id === operationId && receipt.entity_id === invitationId
    && JSON.stringify(parseJsonObject(receipt.result_json)) === JSON.stringify({
      ok: true, invitationId, businessId: BUSINESS_ID, grantRevision: 0,
    }) && receipt.created_at === now
}

function isReissueAuditEvent(event, { operationId, invitationId, oldInvitationId, now }) {
  return event?.id === operationId && event.actor_subject === OPERATOR_SUBJECT
    && event.action === "owner.bootstrap_invitation_reissued" && event.entity_type === "invitation"
    && event.entity_id === invitationId
    && JSON.stringify(parseJsonObject(event.details_json)) === JSON.stringify({
      businessId: BUSINESS_ID, revokedInvitationId: oldInvitationId, grantRevision: 0,
    }) && event.created_at === now;
}

async function reissuePostcondition({ executeBatch, record, now, invitationId, operationId, oldInvitationId, fingerprint }) {
  const results = await executeBatch([
    query(`SELECT id,business_id,email,email_key,role,token_sha256,invited_by_subject,expires_at,created_at,revoked_at
      FROM owner_invitations WHERE id IN (?,?) ORDER BY id`, [oldInvitationId, invitationId]),
    query(`SELECT actor_subject,operation,idempotency_key,request_fingerprint,operation_id,entity_id,result_json,created_at
      FROM owner_operation_receipts WHERE operation_id=?`, [operationId]),
    query(`SELECT id,actor_subject,action,entity_type,entity_id,details_json,created_at
      FROM audit_events WHERE id=?`, [operationId]),
  ]);
  const invitations = resultRows(results, 0);
  const receipts = resultRows(results, 1);
  const events = resultRows(results, 2);
  const identifiers = { operationId, invitationId, oldInvitationId, fingerprint, now };
  return receipts.length === 1 && events.length === 1
    && hasReissuedInvitations(invitations, { record, ...identifiers })
    && isReissueReceipt(receipts[0], identifiers) && isReissueAuditEvent(events[0], identifiers);
}

export async function reissueBootstrapInvitation({ target, token, now, invitationId, operationId, executeBatch }) {
  if (!isPinnedTarget(target)) fail("Phase 4.5 bootstrap target identity is not a pinned isolated database.");
  const record = createBootstrapRecord(token, now);
  if (![invitationId, operationId].every((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))) {
    fail("Reissue requires fresh random UUID identities.");
  }
  const tables = await readApplicationTables(executeBatch);
  const otherTables = tables.filter((table) => !REISSUE_ALLOWED_TABLES.has(table));
  const inspection = await executeBatch([
    query("SELECT * FROM businesses"),
    query("SELECT * FROM business_pages"),
    query("SELECT * FROM slug_registry"),
    query("SELECT * FROM owner_service_settings"),
    query(`SELECT id,business_id,email,email_key,role,invited_by_subject,expires_at,redeemed_identity_id,
      redeemed_at,revoked_at,created_at FROM owner_invitations ORDER BY created_at,id`),
    query("SELECT * FROM audit_events ORDER BY id"),
    query(`SELECT actor_subject,operation,idempotency_key,operation_id,entity_id,result_json,created_at
      FROM owner_operation_receipts ORDER BY operation,operation_id`),
    query(`SELECT ${otherTables.map((table) => `(SELECT COUNT(*) FROM "${table}") AS "${table}"`).join(",")}`),
    query("SELECT * FROM pages_target_lease"),
  ]);
  const invites = resultRows(inspection, 4);
  const auditEvents = resultRows(inspection, 5);
  const receipts = resultRows(inspection, 6);
  const counts = Object.values(resultRows(inspection, 7)[0] ?? {}).map(Number);
  const leaseRows = resultRows(inspection, 8);
  const issuedAt = invites[0]?.created_at;
  const fixture = fixtureRows(issuedAt);
  const observedFixture = {
    businesses: resultRows(inspection, 0), business_pages: resultRows(inspection, 1),
    slug_registry: resultRows(inspection, 2), owner_service_settings: resultRows(inspection, 3),
  };
  const expectedRows = Object.keys(fixture).map((table) =>
    JSON.stringify(observedFixture[table]) === JSON.stringify(fixture[table]));
  if (invites.length < 1 || !hasExpectedReissueHistory(invites, auditEvents, receipts)
    || counts.some((count) => count !== 0) || expectedRows.some((valid) => !valid)
    || JSON.stringify(leaseRows) !== JSON.stringify([{
      target_id: 1, generation: 0, operation_id: null, lease_owner: null, lease_expires_at: null,
      state: "idle", acquired_at: null, updated_at: "1970-01-01T00:00:00.000Z", last_terminal_status: null,
    }])) {
    fail("Reissue preflight refused: exact synthetic fixture is absent or has unexpected owner/publication state.");
  }
  const oldInvite = invites.find((row) => row.revoked_at === null);
  const fingerprint = createHash("sha256").update(JSON.stringify([BUSINESS_ID, OWNER_EMAIL, record.tokenDigest, invitationId])).digest("hex");
  const resultJson = JSON.stringify({ ok: true, invitationId, businessId: BUSINESS_ID, grantRevision: 0 });
  const batch = [
    reissueGuard({ tables, invites, auditEvents, receipts, leaseRows, fixture }),
    query("UPDATE owner_invitations SET revoked_at=? WHERE id=? AND redeemed_at IS NULL AND revoked_at IS NULL", [now, oldInvite.id]),
    query(`INSERT INTO owner_invitations (id,business_id,email,email_key,role,token_sha256,invited_by_subject,expires_at,created_at)
      VALUES (?,?,?,?,'owner',?,?,?,?)`, [invitationId, BUSINESS_ID, OWNER_EMAIL, OWNER_EMAIL, record.tokenDigest, OPERATOR_SUBJECT, record.expiresAt, now]),
    query(`INSERT INTO owner_operation_receipts (actor_subject,operation,idempotency_key,request_fingerprint,operation_id,entity_id,result_json,created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [OPERATOR_SUBJECT, REISSUE_OPERATION, operationId, fingerprint, operationId, invitationId, resultJson, now]),
    query(`INSERT INTO audit_events (id,actor_subject,action,entity_type,entity_id,details_json,created_at)
      VALUES (?,?,'owner.bootstrap_invitation_reissued','invitation',?,?,?)`, [operationId, OPERATOR_SUBJECT, invitationId,
      JSON.stringify({ businessId: BUSINESS_ID, revokedInvitationId: oldInvite.id, grantRevision: 0 }), now]),
  ];
  let category;
  try {
    const writes = await executeBatch(batch);
    category = reissueResultCategory(writes, batch.length);
  } catch (error) {
    if (D1_REQUEST_ERROR_CATEGORIES.has(error?.category)) category = error.category;
    else if (typeof error?.category === "string" && /^http_non_ok(?:_[1-5]\d\d(?:_cf_\d{1,10})?)?$/.test(error.category)) category = error.category;
    else category = "batch_failed";
  }
  try {
    if (await reissuePostcondition({ executeBatch, record, now, invitationId, operationId,
      oldInvitationId: oldInvite.id, fingerprint })) return `0.${token}`;
  } catch {
    // A failed verification cannot establish that the one-time code is safe to return.
  }
  throw reissueError(category ?? "postcondition_mismatch");
}

export async function verifyBootstrapReadiness({ target, executeBatch }) {
  if (!isPinnedTarget(target)) fail("Phase 4.5 bootstrap target identity is not a pinned isolated database.");
  const tables = await readApplicationTables(executeBatch);
  await assertEmptyTarget(executeBatch, tables);
  return { databaseId: target.databaseId, databaseName: target.databaseName, migrations: migrationNames().length, ready: true };
}

function printUsage() {
  process.stderr.write("Usage: node scripts/cloudflare/phase45-owner-bootstrap.mjs [--config <pinned-config>] --preflight | --issue | --reissue\n");
}

async function main(args) {
  let configPath = TARGETS[0].configPath;
  let action;
  if (args[0] === "--config" && args.length === 3) {
    configPath = args[1];
    action = args[2];
  } else if (args.length === 1) {
    action = args[0];
  }
  const selected = TARGETS.find((target) => target.configPath === configPath);
  if (!selected || !["--preflight", "--issue", "--reissue"].includes(action)) {
    printUsage();
    process.exitCode = 2;
    return;
  }
  const configText = readFileSync(selected.config, "utf8");
  const target = validateTarget({ databaseId: selected.databaseId, databaseName: selected.databaseName, accountId: ACCOUNT_ID, configText });
  const token = process.env.PHASE45_ACCEPTANCE_D1_TOKEN;
  if (!token) fail("PHASE45_ACCEPTANCE_D1_TOKEN is required.");
  const runner = (batch) => requestD1(target, token, batch);
  if (action === "--preflight") {
    const readiness = await verifyBootstrapReadiness({ target, executeBatch: runner });
    process.stdout.write(`Phase 4.5 acceptance D1 ready: ${readiness.databaseName} (${readiness.databaseId}), ${readiness.migrations} migrations, empty except migration-seeded idle lease.\n`);
    return;
  }
  if (action === "--reissue") {
    const randomToken = randomBytes(32).toString("base64url");
    const invitationId = randomUUID();
    const operationId = randomUUID();
    try {
      process.stdout.write(`${await reissueBootstrapInvitation({ target, token: randomToken, now: new Date().toISOString(), invitationId, operationId, executeBatch: runner })}\n`);
    } catch (error) {
      process.stderr.write(`${error instanceof Error && SAFE_BOOTSTRAP_ERRORS.has(error)
        ? error.message
        : "Reissue status unconfirmed (batch_failed). Run --preflight before any retry."}\n`);
      process.exitCode = 1;
    }
    return;
  }
  const randomToken = randomBytes(32).toString("base64url");
  const now = new Date().toISOString();
  const tokenMaterial = await issueBootstrapInvitation({
    target,
    token: randomToken,
    now,
    executeBatch: runner,
  });
  process.stdout.write(`${tokenMaterial}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : "Phase 4.5 bootstrap failed."}\n`);
    process.exitCode = 1;
  });
}
