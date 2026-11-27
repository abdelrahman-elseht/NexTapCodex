import type { D1Database, D1PreparedStatement, R2Bucket } from "../index";
import type { OwnerAccessIdentity, OwnerExpectedRevisions } from "./authorization";
import { authorizeOwnerPageOperation } from "./authorization";
import { moduleForSection } from "./page-draft";
import { serializePublicationSnapshot } from "../publication-snapshot";
import type { PublicationSnapshotInput } from "../publication-snapshot";
import type { AcceptedScheduleWork, AcceptedScheduleWorkLease } from "../publication/activation";
import { applyAcceptedScheduleProjection } from "./schedule-domain";
import { stageCatalogPayload } from "./catalog-publication";
import type { CatalogPayloadReference } from "./catalog-publication";
import type { ImageTransformer } from "../publication-contracts";
import { getProfilePalette } from "../../../../src/lib/business/profile-registry";

const SNAPSHOT_LIMIT_BYTES = 262144;
const OPERATION = "owner.create_publication_candidate";
const TERMINAL_OWNER_CANDIDATE_FILTER = `AND NOT EXISTS (
  SELECT 1 FROM owner_publication_intents oi
  JOIN owner_operation_receipts r ON r.operation_id=oi.operation_id
    AND r.actor_subject=oi.created_by_subject AND r.operation='owner.create_publication_candidate'
    AND r.entity_id=oi.candidate_id
  WHERE oi.candidate_id=c.id AND json_extract(r.result_json,'$.status')='failed'
)`;

export type OwnerPublicationCandidateInput = {
  db: D1Database;
  identity: OwnerAccessIdentity;
  businessId: string;
  pageId: string;
  expectedRevisions: OwnerExpectedRevisions;
  idempotencyKey: string;
  now?: () => string;
  operationId?: () => string;
  allowScheduleBaseline?: boolean;
  catalogStaging?: { privateBucket: R2Bucket; transformer?: ImageTransformer; mediaBaseUrl?: string };
  catalogPublicationMode?: "publish" | "preserve";
};

export type OwnerPublicationCandidateResult =
  | { ok: true; candidateId: string; operationId: string; businessRevision: number; pageRevision: number; replayed: boolean }
  | { ok: false; code: "not_found" | "identity_inactive" | "membership_inactive" | "forbidden" | "service_disabled" | "revision_conflict" | "idempotency_conflict" | "publication_in_progress" | "too_large" | "invalid_content" | "storage_unavailable" };

export type PreparedOwnerPublicationCandidateResult =
  | { ok: true; candidateId: string; operationId: string; businessRevision: number; pageRevision: number; catalogRevision: number | null; sourceSnapshot: PublicationSnapshotInput; snapshot: PublicationSnapshotInput; snapshotJson: string; statements: D1PreparedStatement[] }
  | Extract<OwnerPublicationCandidateResult, { ok: false }>;

export type AcceptedScheduleCandidateResult =
  | { ok: true; candidateId: string }
  | { ok: false; code: "invalid_approved_snapshot" | "schedule_work_lease_lost" | "storage_unavailable" };

type AcceptedScheduleWorkInput = AcceptedScheduleWork & {
  acceptedScheduleRevision: number;
  ownerTimezone: string;
  dueAtUtc: string;
  approvedJson: string;
};

/** Creates and binds one immutable transition candidate from the accepted schedule snapshot. */
export async function prepareAcceptedScheduleTransitionCandidate(input: {
  db: D1Database;
  work: AcceptedScheduleWorkInput;
  lease: AcceptedScheduleWorkLease;
  now: string;
}): Promise<AcceptedScheduleCandidateResult> {
  const { work, lease, db } = input;
  let approved: AcceptedScheduleSnapshot;
  try {
    approved = JSON.parse(work.approvedJson) as AcceptedScheduleSnapshot;
  } catch {
    return { ok: false, code: "invalid_approved_snapshot" };
  }
  if (!validAcceptedScheduleSnapshot(approved, work)) return { ok: false, code: "invalid_approved_snapshot" };
  const projected = applyAcceptedScheduleProjection(approved.snapshot, approved.schedules, work.dueAtUtc);
  if (!projected) return { ok: false, code: "invalid_approved_snapshot" };
  const snapshotJson = serializePublicationSnapshot(projected);
  const candidateId = `schedule_${work.id}`;
  const actor = await db.prepare(`SELECT pg.accepted_by_subject AS subject,
      pg.business_revision AS businessRevision,pg.page_revision AS pageRevision,
      pg.draft_revision AS draftRevision,pg.grant_revision AS grantRevision,
      pg.assignment_revision AS assignmentRevision,oi.catalog_revision AS catalogRevision
    FROM page_schedule_generations g JOIN page_schedule_work w
      ON w.schedule_id=g.schedule_id AND w.generation=g.generation
    JOIN page_schedule_page_generations pg ON pg.page_id=g.page_id AND pg.business_id=g.business_id
      AND pg.accepted_revision=w.accepted_schedule_revision
    JOIN page_schedule_pages sp ON sp.page_id=pg.page_id AND sp.business_id=pg.business_id
    JOIN owner_publication_intents oi ON oi.candidate_id=pg.baseline_candidate_id
      AND oi.created_by_subject=pg.accepted_by_subject
    WHERE g.schedule_id=? AND g.generation=? AND g.business_id=? AND g.page_id=?
      AND w.id=? AND w.operation_id=? AND w.accepted_schedule_revision=?
      AND pg.owner_timezone=? AND pg.approved_json=?
      AND pg.accepted_revision=sp.accepted_revision`)
    .bind(work.scheduleId,work.generation,work.businessId,work.pageId,
      work.id,work.operationId,work.acceptedScheduleRevision,work.ownerTimezone,work.approvedJson)
    .first<AcceptedCandidateActor>();
  if (!actor) return { ok: false, code: "schedule_work_lease_lost" };

  const candidate = db.prepare(`INSERT INTO publication_candidates
      (id,business_id,page_id,business_revision,page_revision,snapshot_json,status,created_by_subject,created_at)
    SELECT ?,?,?,?,?,?,'pending_artifacts',?,? WHERE EXISTS (
      SELECT 1 FROM page_schedule_work w JOIN page_schedule_generations g
        ON g.schedule_id=w.schedule_id AND g.generation=w.generation
      JOIN page_schedule_page_generations pg ON pg.page_id=g.page_id AND pg.business_id=g.business_id
        AND pg.accepted_revision=w.accepted_schedule_revision
      JOIN page_schedule_pages sp ON sp.page_id=g.page_id AND sp.business_id=g.business_id
      WHERE w.id=? AND w.schedule_id=? AND w.generation=? AND w.operation_id=?
        AND w.accepted_schedule_revision=? AND w.state='claimed' AND w.lease_owner=? AND w.claim_token=?
        AND julianday(w.lease_expires_at)>julianday(?) AND g.business_id=? AND g.page_id=?
        AND w.accepted_schedule_revision=? AND pg.accepted_by_subject=? AND pg.approved_json=?
        AND sp.accepted_revision=w.accepted_schedule_revision) AND NOT EXISTS (SELECT 1 FROM publication_candidates WHERE id=?)`)
    .bind(candidateId,work.businessId,work.pageId,actor.businessRevision,actor.pageRevision,snapshotJson,
      actor.subject,input.now,work.id,work.scheduleId,work.generation,work.operationId,
      work.acceptedScheduleRevision,lease.owner,lease.token,input.now,work.businessId,work.pageId,
      work.acceptedScheduleRevision,actor.subject,work.approvedJson,candidateId);
  const intent = db.prepare(`INSERT INTO owner_publication_intents
      (candidate_id,business_id,page_id,draft_revision,grant_revision,assignment_revision,catalog_revision,
       operation_id,created_by_subject,created_at)
    SELECT ?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM publication_candidates c
      JOIN page_schedule_work w ON w.candidate_id IS NULL
      JOIN page_schedule_generations g ON g.schedule_id=w.schedule_id AND g.generation=w.generation
      JOIN page_schedule_page_generations pg ON pg.page_id=g.page_id AND pg.business_id=g.business_id
        AND pg.accepted_revision=w.accepted_schedule_revision
      JOIN page_schedule_pages sp ON sp.page_id=g.page_id AND sp.business_id=g.business_id
      WHERE c.id=? AND c.business_id=? AND c.page_id=? AND g.schedule_id=? AND g.generation=?
        AND w.accepted_schedule_revision=? AND pg.accepted_by_subject=? AND pg.approved_json=?
        AND sp.accepted_revision=w.accepted_schedule_revision
        AND w.id=? AND w.operation_id=? AND w.state='claimed' AND w.lease_owner=? AND w.claim_token=?
        AND julianday(w.lease_expires_at)>julianday(?))`)
    .bind(candidateId,work.businessId,work.pageId,actor.draftRevision,actor.grantRevision,
      actor.assignmentRevision,actor.catalogRevision,work.operationId,actor.subject,input.now,
      candidateId,work.businessId,work.pageId,work.scheduleId,work.generation,
      work.acceptedScheduleRevision,actor.subject,work.approvedJson,work.id,work.operationId,lease.owner,lease.token,input.now);
  const bindWork = db.prepare(`UPDATE page_schedule_work SET candidate_id=?
    WHERE id=? AND schedule_id=? AND generation=? AND operation_id=? AND accepted_schedule_revision=?
      AND candidate_id IS NULL AND state='claimed' AND lease_owner=? AND claim_token=?
      AND julianday(lease_expires_at)>julianday(?)
      AND EXISTS (SELECT 1 FROM page_schedule_generations g JOIN page_schedule_pages sp
        ON sp.page_id=g.page_id AND sp.business_id=g.business_id
        JOIN page_schedule_page_generations pg ON pg.page_id=g.page_id AND pg.business_id=g.business_id
          AND pg.accepted_revision=page_schedule_work.accepted_schedule_revision
        WHERE g.schedule_id=page_schedule_work.schedule_id AND g.generation=page_schedule_work.generation
          AND pg.accepted_revision=page_schedule_work.accepted_schedule_revision
          AND g.business_id=? AND g.page_id=? AND pg.accepted_by_subject=? AND pg.approved_json=?
          AND sp.accepted_revision=page_schedule_work.accepted_schedule_revision)`)
    .bind(candidateId,work.id,work.scheduleId,work.generation,work.operationId,
      work.acceptedScheduleRevision,lease.owner,lease.token,input.now,work.businessId,work.pageId,actor.subject,work.approvedJson);
  try {
    const results = await db.batch([candidate,intent,bindWork]);
    if (results.some((result) => !result.success)) return { ok: false, code: "storage_unavailable" };
    if (results.every((result) => result.meta.changes === 1)) return { ok: true, candidateId };
    const bound = await db.prepare(`SELECT candidate_id FROM page_schedule_work
      WHERE id=? AND state='claimed' AND lease_owner=? AND claim_token=? AND candidate_id=?
        AND julianday(lease_expires_at)>julianday(?)`)
      .bind(work.id,lease.owner,lease.token,candidateId,input.now)
      .first<{candidate_id:string}>();
    return bound ? { ok: true, candidateId } : { ok: false, code: "schedule_work_lease_lost" };
  } catch {
    return { ok: false, code: "storage_unavailable" };
  }
}

type AcceptedScheduleSnapshot = {
  version: 1;
  businessId: string;
  pageId: string;
  ownerTimezone: string;
  acceptedScheduleRevision: number;
  snapshot: PublicationSnapshotInput;
  schedules: Record<string, unknown>[];
};

type AcceptedCandidateActor = {
  subject: string; businessRevision: number; pageRevision: number;
  draftRevision: number; grantRevision: number; assignmentRevision: number; catalogRevision: number | null;
};

function validAcceptedScheduleSnapshot(value: AcceptedScheduleSnapshot, work: AcceptedScheduleWorkInput): boolean {
  return value?.version === 1 && value.businessId === work.businessId && value.pageId === work.pageId
    && value.ownerTimezone === work.ownerTimezone && value.acceptedScheduleRevision === work.acceptedScheduleRevision
    && typeof value.snapshot === "object" && Array.isArray(value.schedules);
}

type BusinessRow = {
  id: string;
  name: string;
  category: string;
  status: string;
  providerProfilesJson: string;
  businessRevision: number;
};

type PageRow = {
  id: string;
  businessId: string;
  parentPageId: string | null;
  pageType: string;
  branchName: string | null;
  contactConfigJson: string;
  template: string;
  paletteId: string;
  isActive: number;
  hasMenu: number;
  pageRevision: number;
  slug: string | null;
  ownerDraftRevision: number;
};

type CatalogSnapshotRow = {
  revision: number | null;
  payloadKey: string | null;
  privatePayloadKey: string | null;
  payloadImagesJson: string | null;
  payloadSha256: string | null;
  payloadByteLength: number | null;
  payloadRevision: number | null;
  activeCatalogRevision: number | null;
  activePayloadKey: string | null;
  activePayloadSha256: string | null;
  activePayloadByteLength: number | null;
};

function selectCatalogPayloadReference(row: CatalogSnapshotRow | null, preferStaged = true): { reference: CatalogPayloadReference; revision: number } | null {
  if (!row) return null;
  if (preferStaged && row.revision !== null && row.payloadRevision === row.revision && row.payloadKey && row.payloadSha256
    && Number.isSafeInteger(row.payloadByteLength) && row.payloadByteLength! >= 0) {
    return {
      reference: { key: row.payloadKey, sha256: row.payloadSha256, byteLength: row.payloadByteLength!, catalogRevision: row.revision },
      revision: row.revision,
    };
  }
  if (row.activeCatalogRevision !== null && row.activePayloadKey && row.activePayloadSha256
    && Number.isSafeInteger(row.activePayloadByteLength) && row.activePayloadByteLength! >= 0) {
    return {
      reference: { key: row.activePayloadKey, sha256: row.activePayloadSha256, byteLength: row.activePayloadByteLength!, catalogRevision: row.activeCatalogRevision },
      revision: row.activeCatalogRevision,
    };
  }
  return null;
}

function validCatalogImagesJson(value: string): boolean {
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) && parsed.every((image) => isRecord(image)
      && typeof image.privateKey === "string" && image.privateKey.startsWith("staging/publications/")
      && typeof image.publicKey === "string" && image.publicKey.startsWith("public/media/")
      && typeof image.sha256 === "string" && /^[a-f0-9]{64}$/.test(image.sha256)
      && Number.isSafeInteger(image.byteLength) && Number(image.byteLength) > 0
      && image.contentType === "image/webp");
  } catch {
    return false;
  }
}

type SectionRow = {
  id: string;
  position: number;
  enabled: number;
  kind: string;
  contentJson: string;
};

type AssignmentRow = { moduleId: string; assigned: number };
type ReceiptRow = { requestFingerprint: string; resultJson: string };
type CandidateWriteFence = Pick<OwnerPublicationCandidateInput, "db" | "identity" | "businessId" | "pageId" | "expectedRevisions" | "idempotencyKey"> & {
  businessRevision: number;
  pageRevision: number;
  catalogPublicationMode?: "publish" | "preserve";
};

/** Creates one immutable candidate and its owner intent, receipt, and audit atomically. */
export async function createOwnerPublicationCandidate(
  input: OwnerPublicationCandidateInput,
): Promise<OwnerPublicationCandidateResult> {
  const fingerprint = await requestFingerprint(input);
  const prior = await readReceipt(input.db, input.identity.subject, input.idempotencyKey);
  if (prior) return replayCandidate(prior, fingerprint);

  const prepared = await prepareOwnerPublicationCandidate(input);
  if (!prepared.ok) return prepared;
  const { candidateId, operationId, businessRevision, pageRevision, statements } = prepared;
  const now = (input.now ?? (() => new Date().toISOString()))();
  const resultJson = JSON.stringify({
    ok: true,
    candidateId,
    operationId,
    status: "candidate_ready",
    businessRevision,
    pageRevision,
  });
  try {
    const batch = await input.db.batch([...statements, ...buildCandidateReceiptAuditStatements(input, {
      candidateId, operationId, now, fingerprint, businessRevision, pageRevision, resultJson,
    })]);
    if (batch.some((statement) => !statement.success)) return { ok: false, code: "storage_unavailable" };
    if (batch.every((statement) => statement.meta.changes === 1)) {
      return {
        ok: true,
        candidateId,
        operationId,
        businessRevision,
        pageRevision,
        replayed: false,
      };
    }
    const committed = await readReceipt(input.db, input.identity.subject, input.idempotencyKey);
    if (committed) return replayCandidate(committed, fingerprint);
    return await classifyCandidateConflict(input);
  } catch {
    const committed = await readReceipt(input.db, input.identity.subject, input.idempotencyKey).catch(() => null);
    if (committed) return replayCandidate(committed, fingerprint);
    return { ok: false, code: "storage_unavailable" };
  }
}

function buildCandidateReceiptAuditStatements(input: OwnerPublicationCandidateInput, prepared: {
  candidateId: string; operationId: string; now: string; fingerprint: string;
  businessRevision: number; pageRevision: number; resultJson: string;
}): D1PreparedStatement[] {
  const gate = ownerAuthorityGate();
  const intentValues = [prepared.candidateId,input.businessId,input.pageId,prepared.businessRevision,
    prepared.pageRevision,input.identity.subject];
  return [
    input.db.prepare(`INSERT INTO owner_operation_receipts
      (actor_subject,operation,idempotency_key,request_fingerprint,operation_id,entity_id,result_json,created_at)
      SELECT ?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM publication_candidates c
        WHERE c.id=? AND c.business_id=? AND c.page_id=? AND c.business_revision=? AND c.page_revision=? AND c.created_by_subject=?)
        AND ${gate} AND EXISTS (SELECT 1 FROM owner_publication_intents WHERE candidate_id=? AND operation_id=?)
        AND NOT EXISTS (SELECT 1 FROM owner_operation_receipts WHERE actor_subject=? AND operation=? AND idempotency_key=?)`)
      .bind(input.identity.subject,OPERATION,input.idempotencyKey,prepared.fingerprint,prepared.operationId,
        prepared.candidateId,prepared.resultJson,prepared.now,...intentValues,...gateValues({
          ...input,businessRevision:prepared.businessRevision,pageRevision:prepared.pageRevision,
        }),prepared.candidateId,prepared.operationId,input.identity.subject,OPERATION,input.idempotencyKey),
    input.db.prepare(`INSERT INTO audit_events (id,actor_subject,action,entity_type,entity_id,details_json,created_at)
      SELECT ?,?,'owner.publication_candidate_created','publication_candidate',?,?,? WHERE EXISTS (
        SELECT 1 FROM owner_operation_receipts WHERE actor_subject=? AND operation=? AND idempotency_key=? AND operation_id=?)`)
      .bind(prepared.operationId,input.identity.subject,prepared.candidateId,JSON.stringify({
        businessId: input.businessId, pageId: input.pageId,
        businessRevision: prepared.businessRevision, pageRevision: prepared.pageRevision,
        draftRevision: input.expectedRevisions.draft, grantRevision: input.expectedRevisions.grant,
        assignmentRevision: input.expectedRevisions.assignment,
      }),prepared.now,input.identity.subject,OPERATION,input.idempotencyKey,prepared.operationId),
  ];
}

/** Prepares the immutable candidate and owner intent without committing either statement. */
export async function prepareOwnerPublicationCandidate(
  input: OwnerPublicationCandidateInput & {
    transformSnapshot?: (snapshot: PublicationSnapshotInput) => PublicationSnapshotInput | null;
  },
): Promise<PreparedOwnerPublicationCandidateResult> {
  const authorization = await authorizeOwnerPageOperation({
    db: input.db,
    identity: input.identity,
    businessId: input.businessId,
    pageId: input.pageId,
    requiredCapabilities: ["page:publish"],
    operation: "mutation",
    expectedRevisions: input.expectedRevisions,
  });
  if (!authorization.ok) {
    if (authorization.code === "page_not_found") return { ok: false, code: "not_found" };
    if (authorization.code === "identity_inactive" || authorization.code === "membership_inactive") return { ok: false, code: authorization.code };
    if (authorization.code === "forbidden") return { ok: false, code: "forbidden" };
    if (authorization.code === "service_disabled") return { ok: false, code: "service_disabled" };
    if (authorization.code === "revision_conflict") return { ok: false, code: "revision_conflict" };
    return { ok: false, code: "storage_unavailable" };
  }
  const current = await loadCandidateSnapshot(input);
  if (!current.ok) return current;
  let prepared: Extract<Awaited<ReturnType<typeof loadCandidateSnapshot>>, { ok: true }> = current;
  const catalogPublicationMode = input.catalogPublicationMode ?? "publish";
  if (catalogPublicationMode === "publish" && current.catalogAssigned && current.catalogRevision !== null && !current.stagedCatalogCurrent) {
    if (!input.catalogStaging) return { ok: false, code: "invalid_content" };
    const staged = await stageCatalogPayload({
      db: input.db,
      privateBucket: input.catalogStaging.privateBucket,
      transformer: input.catalogStaging.transformer,
      mediaBaseUrl: input.catalogStaging.mediaBaseUrl,
      businessId: input.businessId,
      pageId: input.pageId,
    });
    if (!staged.ok) return { ok: false, code: staged.code === "not_found" ? "not_found" : "storage_unavailable" };
    const refreshed = await loadCandidateSnapshot(input);
    if (!refreshed.ok) return { ok: false, code: refreshed.code };
    prepared = refreshed;
  }
  if (catalogPublicationMode === "publish" && prepared.catalogAssigned && prepared.catalogRevision !== null && !prepared.stagedCatalogCurrent) {
    return { ok: false, code: "invalid_content" };
  }
  const snapshot = input.transformSnapshot ? input.transformSnapshot(prepared.snapshot) : prepared.snapshot;
  if (!snapshot) return { ok: false, code: "invalid_content" };
  const snapshotJson = serializePublicationSnapshot(snapshot);
  if (new TextEncoder().encode(snapshotJson).byteLength > SNAPSHOT_LIMIT_BYTES) return { ok: false, code: "too_large" };

  const candidateId = crypto.randomUUID();
  const operationId = input.operationId ? input.operationId() : crypto.randomUUID();
  const now = (input.now ?? (() => new Date().toISOString()))();
  const fingerprint = await requestFingerprint(input);
  const resultJson = JSON.stringify({
    ok: true, candidateId, operationId, status: "candidate_ready",
    businessRevision: prepared.business.businessRevision, pageRevision: prepared.page.pageRevision,
  });
  const statements = buildCandidateStatements({
    ...input,
    candidateId,
    operationId,
    now,
    fingerprint,
    snapshotJson,
    businessRevision: prepared.business.businessRevision,
    pageRevision: prepared.page.pageRevision,
    catalogRevision: prepared.catalogRevision,
    resultJson,
  }, Boolean(input.allowScheduleBaseline)).slice(0, 2);
  return {
    ok: true, candidateId, operationId,
    businessRevision: prepared.business.businessRevision,
    pageRevision: prepared.page.pageRevision,
    catalogRevision: prepared.catalogRevision,
    sourceSnapshot: prepared.snapshot,
    snapshot,
    snapshotJson,
    statements,
  };
}

async function loadCandidateSnapshot(
  input: OwnerPublicationCandidateInput,
): Promise<{ ok: true; business: BusinessRow; page: PageRow; snapshot: PublicationSnapshotInput; snapshotJson: string; catalogRevision: number | null; catalogAssigned: boolean; stagedCatalogCurrent: boolean } | Extract<OwnerPublicationCandidateResult, { ok: false }>> {
  try {
    const [business, page, sections, assignments, draft, catalog] = await Promise.all([
      input.db.prepare(`SELECT id,name,category,status,provider_profiles_json AS providerProfilesJson,
          draft_revision AS businessRevision FROM businesses WHERE id=?`)
        .bind(input.businessId).first<BusinessRow>(),
      input.db.prepare(`SELECT p.id,p.business_id AS businessId,p.parent_page_id AS parentPageId,
          p.page_type AS pageType,p.branch_name AS branchName,p.contact_config_json AS contactConfigJson,
          p.template,p.palette_id AS paletteId,p.is_active AS isActive,p.has_menu AS hasMenu,p.draft_revision AS pageRevision,
          (SELECT slug FROM slug_registry WHERE page_id=p.id AND kind='canonical') AS slug,
          COALESCE(d.revision,0) AS ownerDraftRevision
        FROM business_pages p LEFT JOIN owner_page_drafts d ON d.business_id=p.business_id AND d.page_id=p.id
        WHERE p.id=? AND p.business_id=?`).bind(input.pageId, input.businessId).first<PageRow>(),
      input.db.prepare(`SELECT id,position,enabled,kind,content_json AS contentJson FROM page_sections
        WHERE page_id=? ORDER BY position`).bind(input.pageId).all<SectionRow>(),
      input.db.prepare(`SELECT module_id AS moduleId,assigned FROM page_module_assignments
        WHERE page_id=? AND business_id=?`).bind(input.pageId, input.businessId).all<AssignmentRow>(),
      input.db.prepare("SELECT content_json FROM owner_page_drafts WHERE business_id=? AND page_id=?")
        .bind(input.businessId, input.pageId).first<{ content_json: string }>(),
      input.db.prepare(`SELECT pc.revision,pc.payload_key AS payloadKey,pc.private_payload_key AS privatePayloadKey,
          pc.payload_images_json AS payloadImagesJson,pc.payload_sha256 AS payloadSha256,
          pc.payload_byte_length AS payloadByteLength,pc.payload_revision AS payloadRevision,
          oc.catalog_revision AS activeCatalogRevision,oc.payload_key AS activePayloadKey,
          oc.content_sha256 AS activePayloadSha256,oc.byte_length AS activePayloadByteLength
        FROM business_pages p LEFT JOIN page_catalogs pc ON pc.page_id=p.id AND pc.business_id=p.business_id
        LEFT JOIN owner_catalog_publications oc ON oc.publication_id=p.published_publication_id AND oc.page_id=p.id
        WHERE p.id=? AND p.business_id=?`).bind(input.pageId, input.businessId)
        .first<CatalogSnapshotRow>(),
    ]);
    if (!business || !page) return { ok: false, code: "not_found" };
    if (!sections.success || !assignments.success) return { ok: false, code: "storage_unavailable" };
    if (!isRevisionMatch(input.expectedRevisions, page, business)) return { ok: false, code: "revision_conflict" };
    const assignmentRows = assignments.results ?? [];
    const catalogAssigned = assignmentRows.some((assignment) => assignment.moduleId === "catalog" && assignment.assigned === 1);
    const catalogSelection = catalogAssigned ? selectCatalogPayloadReference(catalog, input.catalogPublicationMode !== "preserve") : null;
    const sourceSnapshot = composeSnapshot(business, page, sections.results ?? [], assignmentRows, draft?.content_json ?? "{}", catalogSelection?.reference ?? null);
    if (!sourceSnapshot) return { ok: false, code: "invalid_content" };
    const catalogRevision = !catalogAssigned ? null
      : input.catalogPublicationMode === "preserve" ? catalogSelection?.revision ?? null
        : catalog?.revision ?? null;
    const stagedCatalogCurrent = Boolean(catalogAssigned && catalog && catalog.revision !== null
      && catalog.payloadRevision === catalog.revision && catalog.privatePayloadKey && catalog.payloadKey
      && catalog.payloadSha256 && Number.isSafeInteger(catalog.payloadByteLength)
      && catalog.payloadImagesJson && validCatalogImagesJson(catalog.payloadImagesJson));
    return { ok: true, business, page, snapshot: sourceSnapshot, snapshotJson: serializePublicationSnapshot(sourceSnapshot),
      catalogRevision, catalogAssigned, stagedCatalogCurrent };
  } catch {
    return { ok: false, code: "storage_unavailable" };
  }
}

function composeSnapshot(
  business: BusinessRow,
  page: PageRow,
  sections: readonly SectionRow[],
  assignments: readonly AssignmentRow[],
  draftJson: string,
  catalogPayload: CatalogPayloadReference | null,
): PublicationSnapshotInput | null {
  const overlay = parseJson(draftJson);
  const providerProfiles = parseRecord(business.providerProfilesJson);
  const pageContact = parseJson(page.contactConfigJson);
  if (!isRecord(overlay) || !providerProfiles || pageContact === undefined || !getProfilePalette(page.paletteId)) return null;
  const assignmentMap = new Map(assignments.map((row) => [row.moduleId, row.assigned === 1]));
  const baseSections = sections.map((section) => {
    const content = parseRecord(section.contentJson);
    return content ? { ...section, content } : null;
  });
  if (baseSections.some((section) => section === null)) return null;
  const currentSections = baseSections as Array<SectionRow & { content: Record<string, unknown> }>;
  const overlaySections = Array.isArray(overlay.sections) ? overlay.sections : [];
  const overlayById = new Map<string, Record<string, unknown>>();
  for (const entry of overlaySections) {
    if (!isRecord(entry) || typeof entry.sectionId !== "string" || !isRecord(entry.content)) return null;
    overlayById.set(entry.sectionId, entry.content);
  }
  const included = currentSections.filter((section) => assignmentMap.get(moduleForSection(section.kind)) === true);
  const requestedOrder = Array.isArray(overlay.order) && overlay.order.every((id) => typeof id === "string")
    ? overlay.order as string[] : included.map((section) => section.id);
  if (new Set(requestedOrder).size !== requestedOrder.length
    || requestedOrder.length !== included.length
    || included.some((section) => !requestedOrder.includes(section.id))) return null;
  const sectionById = new Map(included.map((section) => [section.id, section]));
  const snapshotSections = requestedOrder.map((id, position) => {
    const section = sectionById.get(id);
    if (!section) return null;
    return {
      kind: section.kind,
      enabled: section.enabled === 1,
      position,
      content: { ...section.content, ...(overlayById.get(id) ?? {}) },
    };
  });
  if (snapshotSections.some((section) => section === null)) return null;
  return {
    business: { id: business.id, name: business.name, category: business.category, status: business.status },
    page: {
      id: page.id,
      businessId: page.businessId,
      parentPageId: page.parentPageId,
      pageType: page.pageType,
      branchName: page.branchName,
      template: page.template,
      paletteId: page.paletteId,
      isActive: page.isActive === 1,
      ...(pageContact === undefined ? {} : { contactConfig: pageContact }),
      ...(page.slug ? { slug: page.slug } : {}),
      has_menu: page.hasMenu === 1,
    },
    providerProfiles,
    ...(catalogPayload ? { catalogPayload } : {}),
    sections: snapshotSections as Record<string, unknown>[],
  };
}

function buildCandidateStatements(input: Omit<OwnerPublicationCandidateInput, "now" | "operationId"> & {
  candidateId: string;
  operationId: string;
  now: string;
  fingerprint: string;
  snapshotJson: string;
  businessRevision: number;
  pageRevision: number;
  catalogRevision: number | null;
  resultJson: string;
}, allowScheduleBaseline = false): D1PreparedStatement[] {
  const gate = ownerAuthorityGate();
  const catalogPayload = parseRecord(input.snapshotJson)?.catalogPayload;
  const preserveCatalog = input.catalogPublicationMode === "preserve";
  const catalogFence = input.catalogRevision === null ? "" : preserveCatalog
    ? `AND EXISTS (SELECT 1 FROM owner_catalog_publications oc JOIN business_pages p
        ON p.id=oc.page_id AND p.business_id=? AND p.id=? AND p.published_publication_id=oc.publication_id
        WHERE oc.catalog_revision=? AND oc.payload_key=? AND oc.content_sha256=? AND oc.byte_length=?)`
    : `AND EXISTS (SELECT 1 FROM page_catalogs pc WHERE pc.page_id=? AND pc.business_id=?
        AND pc.revision=? AND pc.payload_revision=? AND pc.private_payload_key IS NOT NULL
        AND pc.payload_key=? AND pc.payload_sha256=? AND pc.payload_byte_length=?)`;
  const catalogFenceValues = input.catalogRevision === null ? [] : [
    ...(preserveCatalog ? [input.businessId,input.pageId] : [input.pageId,input.businessId]),
    input.catalogRevision,
    ...(preserveCatalog ? [] : [input.catalogRevision]),
    catalogPayload && typeof catalogPayload === "object" ? (catalogPayload as Record<string, unknown>).key : null,
    catalogPayload && typeof catalogPayload === "object" ? (catalogPayload as Record<string, unknown>).sha256 : null,
    catalogPayload && typeof catalogPayload === "object" ? (catalogPayload as Record<string, unknown>).byteLength : null];
  const writeFence: CandidateWriteFence = { ...input, businessRevision: input.businessRevision, pageRevision: input.pageRevision };
  const currentCandidate = `EXISTS (SELECT 1 FROM publication_candidates c
    WHERE c.id=? AND c.business_id=? AND c.page_id=? AND c.business_revision=? AND c.page_revision=?
      AND c.created_by_subject=?)`;
  const intentValues = [input.candidateId, input.businessId, input.pageId, input.businessRevision,
    input.pageRevision, input.identity.subject];
  return [
    input.db.prepare(`INSERT INTO publication_candidates
      (id,business_id,page_id,business_revision,page_revision,snapshot_json,status,created_by_subject,created_at)
      SELECT ?,?,?,?, ?,?,'pending_artifacts',?,? WHERE ${gate}
        AND NOT EXISTS (SELECT 1 FROM owner_operation_receipts WHERE actor_subject=? AND operation=? AND idempotency_key=?)
        AND NOT EXISTS (SELECT 1 FROM publication_candidates c
          LEFT JOIN page_publications pp ON pp.id='pub_'||c.id
          ${allowScheduleBaseline ? "LEFT JOIN page_schedule_page_generations pg ON pg.baseline_candidate_id=c.id" : ""}
          WHERE c.page_id=? AND c.business_revision=? AND c.page_revision=? AND pp.id IS NULL
            ${TERMINAL_OWNER_CANDIDATE_FILTER}
            ${allowScheduleBaseline ? "AND pg.baseline_candidate_id IS NULL" : ""}) ${catalogFence}`)
      .bind(input.candidateId,input.businessId,input.pageId,input.businessRevision,input.pageRevision,input.snapshotJson,
        input.identity.subject,input.now,...gateValues(writeFence),input.identity.subject,OPERATION,input.idempotencyKey,
        input.pageId,input.businessRevision,input.pageRevision,...catalogFenceValues),
    input.db.prepare(`INSERT INTO owner_publication_intents
      (candidate_id,business_id,page_id,draft_revision,grant_revision,assignment_revision,catalog_revision,
       operation_id,created_by_subject,created_at)
      SELECT ?,?,?,?, ?,?,?, ?,?,? WHERE ${currentCandidate} AND ${gate} ${catalogFence}`)
      .bind(input.candidateId,input.businessId,input.pageId,input.expectedRevisions.draft,input.expectedRevisions.grant,
        input.expectedRevisions.assignment,input.catalogRevision,input.operationId,input.identity.subject,input.now,...intentValues,...gateValues(writeFence),...catalogFenceValues),
    input.db.prepare(`INSERT INTO owner_operation_receipts
      (actor_subject,operation,idempotency_key,request_fingerprint,operation_id,entity_id,result_json,created_at)
      SELECT ?,?,?,?,?,?,?,? WHERE ${currentCandidate} AND ${gate}
        AND EXISTS (SELECT 1 FROM owner_publication_intents WHERE candidate_id=? AND operation_id=?)
        AND NOT EXISTS (SELECT 1 FROM owner_operation_receipts WHERE actor_subject=? AND operation=? AND idempotency_key=?)`)
      .bind(input.identity.subject,OPERATION,input.idempotencyKey,input.fingerprint,input.operationId,input.candidateId,input.resultJson,input.now,
        ...intentValues,...gateValues(writeFence),input.candidateId,input.operationId,input.identity.subject,OPERATION,input.idempotencyKey),
    input.db.prepare(`INSERT INTO audit_events (id,actor_subject,action,entity_type,entity_id,details_json,created_at)
      SELECT ?,?,'owner.publication_candidate_created','publication_candidate',?,?,? WHERE EXISTS (
        SELECT 1 FROM owner_operation_receipts WHERE actor_subject=? AND operation=? AND idempotency_key=? AND operation_id=?)`)
      .bind(input.operationId,input.identity.subject,input.candidateId,JSON.stringify({
        businessId: input.businessId,
        pageId: input.pageId,
        businessRevision: input.businessRevision,
        pageRevision: input.pageRevision,
        draftRevision: input.expectedRevisions.draft,
        grantRevision: input.expectedRevisions.grant,
        assignmentRevision: input.expectedRevisions.assignment,
      }),input.now,input.identity.subject,OPERATION,input.idempotencyKey,input.operationId),
  ];
}

function ownerAuthorityGate(): string {
  return `EXISTS (
    SELECT 1 FROM businesses b JOIN business_pages p ON p.business_id=b.id
    JOIN owner_identities i ON i.issuer=? AND i.subject=? AND i.active=1
    JOIN owner_memberships m ON m.identity_id=i.id AND m.business_id=b.id AND m.active=1
    JOIN owner_service_settings ss ON ss.business_id=b.id AND ss.enabled=1 AND ss.grant_revision=?
    WHERE b.id=? AND b.draft_revision=? AND p.id=? AND p.draft_revision=?
      AND COALESCE((SELECT revision FROM owner_page_drafts WHERE business_id=b.id AND page_id=p.id),0)=?
      AND COALESCE((SELECT revision FROM page_assignment_revisions WHERE business_id=b.id AND page_id=p.id),0)=?
      AND (m.role='owner' OR EXISTS (SELECT 1 FROM owner_page_grants g WHERE g.membership_id=m.id
        AND g.business_id=b.id AND g.page_id=p.id AND g.capability='page:publish'))
  )`;
}

function gateValues(input: CandidateWriteFence): unknown[] {
  return [input.identity.issuer,input.identity.subject,input.expectedRevisions.grant,input.businessId,
    input.businessRevision,input.pageId,input.pageRevision,input.expectedRevisions.draft,input.expectedRevisions.assignment];
}

function isRevisionMatch(expected: OwnerExpectedRevisions, page: PageRow, business: BusinessRow): boolean {
  return expected.draft === page.ownerDraftRevision && expected.page === page.pageRevision
    && Number.isSafeInteger(business.businessRevision) && page.businessId === business.id;
}

async function classifyCandidateConflict(input: OwnerPublicationCandidateInput): Promise<OwnerPublicationCandidateResult> {
  try {
    const active = await input.db.prepare(`SELECT c.id FROM publication_candidates c
      LEFT JOIN page_publications pp ON pp.id='pub_'||c.id
      WHERE c.page_id=? AND pp.id IS NULL ${TERMINAL_OWNER_CANDIDATE_FILTER} LIMIT 1`).bind(input.pageId).first<{ id: string }>();
    if (active) return { ok: false, code: "publication_in_progress" };
    const authorized = await input.db.prepare(`SELECT ss.enabled,ss.grant_revision AS grantRevision,
        p.draft_revision AS pageRevision,COALESCE(d.revision,0) AS draftRevision,
        COALESCE(ar.revision,0) AS assignmentRevision,
        EXISTS(SELECT 1 FROM owner_page_grants g WHERE g.membership_id=m.id AND g.page_id=p.id AND g.capability='page:publish') AS canPublish,
        m.role
      FROM owner_identities i JOIN owner_memberships m ON m.identity_id=i.id
      JOIN business_pages p ON p.business_id=m.business_id
      LEFT JOIN owner_service_settings ss ON ss.business_id=m.business_id
      LEFT JOIN owner_page_drafts d ON d.business_id=p.business_id AND d.page_id=p.id
      LEFT JOIN page_assignment_revisions ar ON ar.page_id=p.id AND ar.business_id=p.business_id
      WHERE i.issuer=? AND i.subject=? AND i.active=1 AND m.active=1 AND p.id=? AND p.business_id=?`)
      .bind(input.identity.issuer,input.identity.subject,input.pageId,input.businessId)
      .first<{ enabled: number | null; grantRevision: number | null; pageRevision: number; draftRevision: number; assignmentRevision: number; canPublish: number; role: string }>();
    if (!authorized) return { ok: false, code: "not_found" };
    if (authorized.enabled !== 1) return { ok: false, code: "service_disabled" };
    if (authorized.role !== "owner" && authorized.canPublish !== 1) return { ok: false, code: "forbidden" };
    if (authorized.grantRevision !== input.expectedRevisions.grant || authorized.pageRevision !== input.expectedRevisions.page
      || authorized.draftRevision !== input.expectedRevisions.draft || authorized.assignmentRevision !== input.expectedRevisions.assignment) {
      return { ok: false, code: "revision_conflict" };
    }
    return { ok: false, code: "revision_conflict" };
  } catch {
    return { ok: false, code: "storage_unavailable" };
  }
}

async function requestFingerprint(input: OwnerPublicationCandidateInput): Promise<string> {
  const canonical = JSON.stringify({ businessId: input.businessId, pageId: input.pageId, expectedRevisions: input.expectedRevisions });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function readReceipt(db: D1Database, actorSubject: string, idempotencyKey: string): Promise<ReceiptRow | null> {
  return db.prepare(`SELECT request_fingerprint AS requestFingerprint,result_json AS resultJson
    FROM owner_operation_receipts WHERE actor_subject=? AND operation=? AND idempotency_key=?`)
    .bind(actorSubject,OPERATION,idempotencyKey).first<ReceiptRow>();
}

function replayCandidate(receipt: ReceiptRow, fingerprint: string): OwnerPublicationCandidateResult {
  if (receipt.requestFingerprint !== fingerprint) return { ok: false, code: "idempotency_conflict" };
  try {
    const result = JSON.parse(receipt.resultJson) as { candidateId?: unknown; operationId?: unknown; businessRevision?: unknown; pageRevision?: unknown };
    if (typeof result.candidateId !== "string" || typeof result.operationId !== "string" || !Number.isSafeInteger(result.businessRevision)
      || !Number.isSafeInteger(result.pageRevision)) return { ok: false, code: "storage_unavailable" };
    return {
      ok: true,
      candidateId: result.candidateId,
      operationId: result.operationId,
      businessRevision: result.businessRevision as number,
      pageRevision: result.pageRevision as number,
      replayed: true,
    };
  } catch {
    return { ok: false, code: "storage_unavailable" };
  }
}

function parseJson(source: string): unknown | undefined {
  try { return JSON.parse(source) as unknown; }
  catch { return undefined; }
}

function parseRecord(source: string): Record<string, unknown> | null {
  const parsed = parseJson(source);
  return isRecord(parsed) ? parsed : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
