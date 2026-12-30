import { queueStaticPageStatement } from "./public-static-host";
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { parseBusinessTypePresetId } from "./profile-presentation";
import { getEntitlements } from "./entitlements";
import { assertSupportedIanaTimezone } from "./staff-brand";
import { validateProfileQuickActions } from "./profile-quick-actions";
import { validateVodafoneCashNumber } from "./profile-vodafone-cash";
import { validateProfileContacts } from "./profile-contacts";
import { validateProfileVisitorSettings } from "./profile-visitor-settings";
import { validateProfileContentFields, validateProfileRatings, validateProfileSocialHandles } from "./profile-validation";
import { ownerDelegableCapabilities } from "./owner-grants";

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// Every owner module starts assigned on a new page, so its owner can edit it; tier entitlements still gate each feature.
const ownerPageModules = [...new Set(Object.values(ownerDelegableCapabilities))];

/** A new business starts without Pro unless the caller asks for it. Its creator and every administrator active now may open it
 * (both owner, 2026-12-30): only an administrator can change the plan of one an editor started. */
export async function createBusiness(db: D1Database, input: {
  businessId: string; name: string; imagePlanTier: string; pro?: boolean; actorId: string;
}): Promise<void> {
  const name = input.name.trim();
  if (!input.businessId.trim() || name.length < 1 || name.length > 200) throw new DomainError("invalid_business", 400);
  getEntitlements(input.imagePlanTier);
  const now = new Date().toISOString();
  const result = await db.batch([
    db.prepare("INSERT INTO businesses (id, name, status, image_plan_tier, plan_tier, plan_pro, created_at, updated_at) VALUES (?, ?, 'active', ?, ?, ?, ?, ?)")
      .bind(input.businessId, name, input.imagePlanTier, input.imagePlanTier, input.pro ? 1 : 0, now, now),
    db.prepare(`INSERT INTO audit_events (id, actor_id, operation, business_id, entity_type, entity_id, outcome, metadata_json, created_at)
      VALUES (?, ?, 'business.create', ?, 'business', ?, 'succeeded', '{}', ?)`)
      .bind(crypto.randomUUID(), input.actorId, input.businessId, input.businessId, now),
    db.prepare(`INSERT INTO staff_business_grants (subject, business_id, granted_by, created_at)
      SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM businesses WHERE id = ?)`)
      .bind(input.actorId, input.businessId, input.actorId, now, input.businessId),
    db.prepare(`INSERT INTO owner_service_settings (business_id,enabled,grant_revision,updated_at)
      SELECT id,1,1,? FROM businesses WHERE id=?`).bind(now, input.businessId),
    db.prepare(`INSERT INTO business_feature_entitlements (business_id,feature_id,revision,enabled,updated_at)
      SELECT id,'wifi_leads',1,1,? FROM businesses WHERE id=?`).bind(now, input.businessId),
    // Owner invitations are fenced on this row; a new business must start at grant revision 1 or its first invitation conflicts.
    db.prepare(`INSERT INTO owner_business_grant_state (business_id,revision,updated_at)
      SELECT id,1,? FROM businesses WHERE id=?`).bind(now, input.businessId),
    // Last, with no count checked below: it adds no row when the creator is the only administrator.
    db.prepare(`INSERT INTO staff_business_grants (subject, business_id, granted_by, created_at)
      SELECT subject, ?, ?, ? FROM staff_identities WHERE role = 'administrator' AND active = 1 AND subject != ?`)
      .bind(input.businessId, input.actorId, now, input.actorId),
  ]);
  if (result.some((entry) => !entry.success) || result[0]?.meta.changes !== 1 ||
      result[1]?.meta.changes !== 1 || result[2]?.meta.changes !== 1 || result[3]?.meta.changes !== 1 || result[4]?.meta.changes !== 1 ||
      result[5]?.meta.changes !== 1) {
    throw new DomainError("business_create_failed", 409);
  }
}

export async function createPage(db: D1Database, input: {
  pageId: string; businessId: string; parentPageId?: string; title: string; slug: string;
  language: "en" | "ar"; templateId: string; actorId: string; timezone?: string; initialProfile?: unknown; businessTypePresetId?: string | null;
}): Promise<void> {
  const title = input.title.trim();
  const slug = normalizeSlug(input.slug);
  if (!input.pageId.trim() || title.length < 1 || title.length > 200 || input.templateId !== "profile-default") {
    throw new DomainError("invalid_page", 400);
  }
  const now = new Date().toISOString();
  const parent = input.parentPageId ?? null;
  const timezone = input.timezone ?? "Africa/Cairo";
  assertSupportedIanaTimezone(timezone);
  let presetId = parseBusinessTypePresetId(input.businessTypePresetId);
  if (parent) {
    const parentPage = await db.prepare("SELECT business_type_preset_id AS presetId FROM business_pages WHERE id=? AND business_id=? AND deleted_at IS NULL")
      .bind(parent, input.businessId).first<{ presetId: string | null }>();
    if (!parentPage) throw new DomainError("parent_page_not_found", 404);
    // A branch is the same kind of business as its main page, so it keeps the main page's order types (on-site for a restaurant).
    presetId ??= parseBusinessTypePresetId(parentPage.presetId);
  }
  if (input.initialProfile === undefined) throw new DomainError("initial_profile_required", 400);
  // One main page per business (unique index business_one_main_page): a second one is a conflict, not a server fault.
  // The staff form's "Retry main page" reaches this when the first attempt had in fact succeeded.
  if (!parent && await db.prepare("SELECT 1 AS found FROM business_pages WHERE business_id=? AND page_kind='main' AND deleted_at IS NULL")
    .bind(input.businessId).first()) throw new DomainError("main_page_exists", 409);
  // A taken address is the creator's input error, not a server fault: say so instead of failing the insert batch.
  await assertSlugRequestable(db, slug);
  validateProfileQuickActions(input.initialProfile);
  validateProfileRatings(input.initialProfile);
  validateProfileSocialHandles(input.initialProfile);
  validateProfileContentFields(input.initialProfile);
  validateVodafoneCashNumber(input.initialProfile);
  validateProfileContacts(input.initialProfile);
  validateProfileVisitorSettings(input.initialProfile);
  const initialProfile = JSON.stringify(input.initialProfile);
  const result = await db.batch([
    db.prepare(`INSERT INTO business_pages
      (id, business_id, parent_page_id, page_kind, title, slug, language, template_id, timezone, business_type_preset_id, created_at, updated_at)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS
      (SELECT 1 FROM businesses WHERE id = ? AND status = 'active')`)
      .bind(input.pageId, input.businessId, parent, parent ? "branch" : "main", title, slug, input.language,
        input.templateId, timezone, presetId ?? "general", now, now, input.businessId),
    db.prepare("INSERT INTO slug_registry (slug, page_id, kind, created_at) VALUES (?, ?, 'canonical', ?)")
      .bind(slug, input.pageId, now),
    db.prepare(`INSERT INTO page_sections (id, page_id, section_kind, position, enabled, content_json, revision, updated_at)
      SELECT ?, ?, 'profile-view', 0, 1, ?, 1, ? WHERE EXISTS
      (SELECT 1 FROM business_pages WHERE id = ? AND business_id = ?)`)
      .bind(crypto.randomUUID(), input.pageId, initialProfile, now, input.pageId, input.businessId),
    db.prepare(`INSERT INTO page_contacts (page_id, draft_json, revision, updated_at)
      SELECT ?, '{}', 1, ? WHERE EXISTS (SELECT 1 FROM business_pages WHERE id = ? AND business_id = ?)`)
      .bind(input.pageId, now, input.pageId, input.businessId),
    db.prepare(`INSERT INTO page_catalogs (page_id, revision, updated_at)
      SELECT ?, 1, ? WHERE EXISTS (SELECT 1 FROM business_pages WHERE id = ? AND business_id = ?)`)
      .bind(input.pageId, now, input.pageId, input.businessId),
    db.prepare(`INSERT INTO owner_page_assignment_state (page_id, revision, updated_at)
      SELECT ?, 1, ? WHERE EXISTS (SELECT 1 FROM business_pages WHERE id = ? AND business_id = ?)`)
      .bind(input.pageId, now, input.pageId, input.businessId),
    ...ownerPageModules.map((moduleId) => db.prepare(`INSERT INTO owner_page_module_assignments (page_id, module_id, assigned, revision, updated_at)
      SELECT ?, ?, 1, 1, ? WHERE EXISTS (SELECT 1 FROM business_pages WHERE id = ? AND business_id = ?)`)
      .bind(input.pageId, moduleId, now, input.pageId, input.businessId)),
    db.prepare(`INSERT INTO audit_events (id, actor_id, operation, business_id, entity_type, entity_id, outcome, metadata_json, created_at)
      SELECT ?, ?, 'page.create', ?, 'page', ?, 'succeeded', ?, ? WHERE EXISTS (SELECT 1 FROM business_pages WHERE id = ? AND business_id = ?)`)
      .bind(crypto.randomUUID(), input.actorId, input.businessId, input.pageId, JSON.stringify({ parentPageId: parent }), now,
        input.pageId, input.businessId),
  ]);
  if (result.some((entry) => !entry.success) || result[0]?.meta.changes !== 1 || result[1]?.meta.changes !== 1 ||
    result[2]?.meta.changes !== 1 || result[3]?.meta.changes !== 1 || result[4]?.meta.changes !== 1) {
    throw new DomainError("page_create_failed", 409);
  }
}

/** Allocates an opaque page ID at the persistence boundary and creates a branch under its authorized parent. */
export async function createBranchPage(db: D1Database, input: {
  businessId: string; parentPageId: string; title: string; slug: string; language: "en" | "ar";
  templateId: string; actorId: string; initialProfile: unknown; timezone?: string;
}): Promise<{ pageId: string }> {
  // IDs are globally unique in business_pages. Check candidates before creation so normal collisions are
  // avoided; the primary key remains the final concurrency guard if another writer races this check.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const pageId = `page-${crypto.randomUUID()}`;
    const existing = await db.prepare("SELECT 1 AS found FROM business_pages WHERE id=?").bind(pageId)
      .first<{ found: number }>();
    if (existing) continue;
    try {
      await createPage(db, { ...input, pageId, parentPageId: input.parentPageId });
      return { pageId };
    } catch (error) {
      // Close the check/insert race: retry only when this candidate became occupied concurrently.
      const raced = await db.prepare("SELECT 1 AS found FROM business_pages WHERE id=?").bind(pageId)
        .first<{ found: number }>();
      if (raced) continue;
      throw error;
    }
  }
  throw new DomainError("page_id_allocation_failed", 503);
}

export async function updateBranchTimezone(db: D1Database, input: {
  pageId: string; businessId: string; actorId: string; timezone: string; expectedRevision: number;
}): Promise<{ pageId: string; timezone: string; revision: number }> {
  assertSupportedIanaTimezone(input.timezone);
  const current = await db.prepare(`SELECT timezone,draft_revision AS revision FROM business_pages
    WHERE id=? AND business_id=? AND page_kind='branch' AND deleted_at IS NULL`)
    .bind(input.pageId, input.businessId)
    .first<{ timezone: string; revision: number }>();
  if (!current) throw new DomainError("branch_not_found", 404);
  if (current.revision !== input.expectedRevision) throw new DomainError("revision_conflict", 409);
  if (current.timezone === input.timezone) return { pageId: input.pageId, timezone: current.timezone, revision: current.revision };

  const now = new Date().toISOString();
  const writes = await db.batch([
    db.prepare(`UPDATE business_pages SET timezone=?,draft_revision=draft_revision+1,updated_at=?
      WHERE id=? AND business_id=? AND page_kind='branch' AND deleted_at IS NULL
        AND timezone=? AND draft_revision=?`)
      .bind(input.timezone, now, input.pageId, input.businessId, current.timezone, input.expectedRevision),
    db.prepare(`INSERT INTO audit_events(id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      SELECT ?,?,'branch.timezone.update',?,'page',?,'succeeded',?,?
      WHERE EXISTS (SELECT 1 FROM business_pages WHERE id=? AND business_id=? AND page_kind='branch'
        AND timezone=? AND draft_revision=?)`)
      .bind(crypto.randomUUID(), input.actorId, input.businessId, input.pageId,
        JSON.stringify({ timezone: input.timezone }), now, input.pageId, input.businessId,
        input.timezone, input.expectedRevision + 1),
  ]);
  if (writes.some((write) => !write.success) || writes.some((write) => write.meta.changes !== 1)) {
    throw new DomainError("branch_timezone_conflict", 409);
  }
  return { pageId: input.pageId, timezone: input.timezone, revision: input.expectedRevision + 1 };
}

export async function setPageAvailability(db: D1Database, input: {
  pageId: string; businessId: string; actorId: string; state: "available" | "unavailable" | "takedown";
  reason: string; operationId: string; idempotencyKey: string;
}): Promise<void> {
  if (!input.reason.trim() || input.reason.length > 500) throw new DomainError("invalid_availability_reason", 400);
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify({
    pageId: input.pageId, businessId: input.businessId, state: input.state, reason: input.reason,
  })));
  const digest = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const receipt = await db.prepare(`SELECT request_sha256 FROM operation_receipts
    WHERE actor_id = ? AND operation_id = ? AND idempotency_key = ?`)
    .bind(input.actorId, input.operationId, input.idempotencyKey).first<{ request_sha256: string }>();
  if (receipt) {
    if (receipt.request_sha256 !== digest) throw new DomainError("idempotency_conflict", 409);
    return;
  }
  const now = new Date().toISOString();
  const action = input.state === "takedown" ? "takedown" : "restore";
  const result = await db.batch([
    db.prepare("UPDATE business_pages SET availability_state = ?, updated_at = ? WHERE id = ? AND business_id = ? AND deleted_at IS NULL")
      .bind(input.state, now, input.pageId, input.businessId),
    db.prepare(`INSERT INTO takedown_events (id, page_id, business_id, actor_id, action, reason, created_at)
      SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM business_pages WHERE id = ? AND business_id = ? AND availability_state = ?)`)
      .bind(crypto.randomUUID(), input.pageId, input.businessId, input.actorId, action, input.reason, now,
        input.pageId, input.businessId, input.state),
    db.prepare(`INSERT INTO operation_receipts (actor_id, operation_id, idempotency_key, request_sha256, response_json, created_at)
      SELECT ?, ?, ?, ?, '{}', ? WHERE EXISTS (SELECT 1 FROM business_pages WHERE id = ? AND business_id = ? AND availability_state = ?)`)
      .bind(input.actorId, input.operationId, input.idempotencyKey, digest, now, input.pageId, input.businessId, input.state),
    db.prepare(`INSERT INTO audit_events (id, actor_id, operation, business_id, entity_type, entity_id, outcome, metadata_json, created_at)
      SELECT ?, ?, ?, ?, 'page', ?, 'succeeded', ?, ? WHERE EXISTS
      (SELECT 1 FROM business_pages WHERE id = ? AND business_id = ? AND availability_state = ?)`)
      .bind(crypto.randomUUID(), input.actorId, input.operationId, input.businessId, input.pageId,
        JSON.stringify({ state: input.state, reason: input.reason }), now, input.pageId, input.businessId, input.state),
    queueStaticPageStatement(db, input.pageId, now),
  ]);
  if (result.some((entry) => !entry.success) || result.every((entry) => entry.meta.changes === 0) ||
      result[0]?.meta.changes !== 1 || result[1]?.meta.changes !== 1 || result[2]?.meta.changes !== 1 || result[3]?.meta.changes !== 1) {
    throw new DomainError("availability_update_failed", 409);
  }
}

export function normalizeSlug(input: string): string {
  const normalized = input.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, "-");
  if (normalized.length > 120 || !slugPattern.test(normalized)) throw new DomainError("invalid_slug", 400);
  return normalized;
}

/** Rejects a URL-change proposal whose slug is already canonical or a permanent alias of any page. */
export async function assertSlugRequestable(db: D1Database, slug: string): Promise<void> {
  const reserved = await db.prepare("SELECT 1 AS found FROM slug_registry WHERE slug=?").bind(slug).first<{ found: number }>();
  if (reserved) throw new DomainError("slug_reserved", 409);
}

export interface RenamePageInput {
  pageId: string;
  businessId: string;
  slug: string;
  expectedRevision: number;
  actorId: string;
}

export async function renamePage(db: D1Database, input: RenamePageInput): Promise<void> {
  const slugCapability = await db.prepare(`SELECT 1 AS allowed FROM staff_slug_capabilities c
    JOIN staff_identities i ON i.subject=c.subject AND i.active=1 WHERE c.subject=?`)
    .bind(input.actorId).first<{ allowed: number }>();
  if (slugCapability?.allowed !== 1) throw new DomainError("slug_capability_required", 403);
  const nextSlug = normalizeSlug(input.slug);
  const page = await db.prepare("SELECT slug, draft_revision FROM business_pages WHERE id = ? AND business_id = ? AND deleted_at IS NULL")
    .bind(input.pageId, input.businessId).first<{ slug: string; draft_revision: number }>();
  if (!page) throw new DomainError("page_not_found", 404);
  if (page.draft_revision !== input.expectedRevision) throw new DomainError("revision_conflict", 409);
  if (page.slug === nextSlug) return;

  const collision = await db.prepare("SELECT page_id FROM slug_registry WHERE slug = ?")
    .bind(nextSlug).first<{ page_id: string }>();
  if (collision) throw new DomainError("slug_reserved", 409);

  const now = new Date().toISOString();
  const writes = await db.batch([
    db.prepare(`UPDATE slug_registry SET kind = 'alias' WHERE slug = ? AND page_id = ? AND kind = 'canonical'
      AND EXISTS (SELECT 1 FROM business_pages WHERE id = ? AND business_id = ? AND draft_revision = ? AND slug = ?)`)
      .bind(page.slug, input.pageId, input.pageId, input.businessId, input.expectedRevision, page.slug),
    db.prepare(`INSERT INTO slug_registry (slug, page_id, kind, created_at)
      SELECT ?, ?, 'canonical', ? WHERE EXISTS (
        SELECT 1 FROM business_pages WHERE id = ? AND business_id = ? AND draft_revision = ? AND slug = ?
      )`)
      .bind(nextSlug, input.pageId, now, input.pageId, input.businessId, input.expectedRevision, page.slug),
    db.prepare("UPDATE business_pages SET slug = ?, draft_revision = draft_revision + 1, updated_at = ? WHERE id = ? AND business_id = ? AND draft_revision = ?")
      .bind(nextSlug, now, input.pageId, input.businessId, input.expectedRevision),
    db.prepare(`INSERT INTO audit_events (id, actor_id, operation, business_id, entity_type, entity_id, outcome, metadata_json, created_at)
      SELECT ?, ?, 'page.slug.rename', ?, 'page', ?, 'succeeded', ?, ? WHERE EXISTS (
        SELECT 1 FROM business_pages WHERE id = ? AND business_id = ? AND slug = ? AND draft_revision = ?
      )`)
      .bind(crypto.randomUUID(), input.actorId, input.businessId, input.pageId, JSON.stringify({ oldSlug: page.slug, newSlug: nextSlug }), now,
        input.pageId, input.businessId, nextSlug, input.expectedRevision + 1),
    queueStaticPageStatement(db, input.pageId, now),
  ]);
  if (writes.some((write) => !write.success) || writes[0]?.meta.changes !== 1 || writes[1]?.meta.changes !== 1 || writes[2]?.meta.changes !== 1) {
    throw new DomainError("rename_conflict", 409);
  }
}

export async function decideSlugChangeRequest(db: D1Database, input: {
  requestId: string;
  businessId: string;
  actorId: string;
  decision: "approved" | "rejected";
  reason: string;
  expectedRevision: number;
}): Promise<void> {
  const capability = await db.prepare(`SELECT 1 AS allowed FROM staff_slug_capabilities c
    JOIN staff_identities i ON i.subject=c.subject AND i.active=1 WHERE c.subject=?`)
    .bind(input.actorId).first<{ allowed: number }>();
  if (capability?.allowed !== 1) throw new DomainError("slug_capability_required", 403);
  if (!input.reason.trim() || input.reason.length > 500) throw new DomainError("invalid_slug_decision_reason", 400);

  const request = await db.prepare(`SELECT r.page_id AS pageId,r.proposed_slug AS proposedSlug,
      p.slug AS currentSlug,p.draft_revision AS draftRevision
    FROM slug_change_requests r JOIN business_pages p ON p.id=r.page_id AND p.business_id=r.business_id
    WHERE r.id=? AND r.business_id=? AND r.status='pending' AND p.deleted_at IS NULL`)
    .bind(input.requestId, input.businessId)
    .first<{ pageId: string; proposedSlug: string; currentSlug: string; draftRevision: number }>();
  if (!request) {
    // Someone else may have answered it since the list was read: say that, not that it vanished.
    const decided = await db.prepare("SELECT 1 AS found FROM slug_change_requests WHERE id=? AND business_id=? AND status<>'pending'")
      .bind(input.requestId, input.businessId).first<{ found: number }>();
    throw decided ? new DomainError("slug_request_conflict", 409) : new DomainError("slug_request_not_found", 404);
  }
  if (request.draftRevision !== input.expectedRevision) throw new DomainError("revision_conflict", 409);

  const proposedSlug = input.decision === "approved" ? normalizeSlug(request.proposedSlug) : null;
  if (proposedSlug && proposedSlug !== request.currentSlug) {
    const collision = await db.prepare("SELECT page_id FROM slug_registry WHERE slug=?")
      .bind(proposedSlug).first<{ page_id: string }>();
    if (collision) throw new DomainError("slug_reserved", 409);
  }

  const now = new Date().toISOString();
  const renameStatements = proposedSlug && proposedSlug !== request.currentSlug ? [
    db.prepare(`UPDATE slug_registry SET kind='alias' WHERE slug=? AND page_id=? AND kind='canonical'
      AND EXISTS (SELECT 1 FROM slug_change_requests WHERE id=? AND status='pending')
      AND EXISTS (SELECT 1 FROM business_pages WHERE id=? AND business_id=? AND slug=? AND draft_revision=?)`)
      .bind(request.currentSlug, request.pageId, input.requestId, request.pageId, input.businessId, request.currentSlug, input.expectedRevision),
    db.prepare(`INSERT INTO slug_registry(slug,page_id,kind,created_at)
      SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM slug_change_requests WHERE id=? AND status='pending')
        AND EXISTS (SELECT 1 FROM business_pages WHERE id=? AND business_id=? AND slug=? AND draft_revision=?)
        AND changes()=1`)
      .bind(proposedSlug, request.pageId, "canonical", now, input.requestId, request.pageId, input.businessId,
        request.currentSlug, input.expectedRevision),
    db.prepare(`UPDATE business_pages SET slug=?,draft_revision=draft_revision+1,updated_at=?
      WHERE id=? AND business_id=? AND slug=? AND draft_revision=?
        AND EXISTS (SELECT 1 FROM slug_change_requests WHERE id=? AND status='pending') AND changes()=1`)
      .bind(proposedSlug, now, request.pageId, input.businessId, request.currentSlug, input.expectedRevision, input.requestId),
  ] : [];
  const expectedSlug = proposedSlug ?? request.currentSlug;
  const expectedPageRevision = input.expectedRevision + (proposedSlug && proposedSlug !== request.currentSlug ? 1 : 0);
  const decision = db.prepare(`UPDATE slug_change_requests SET status=?,decision_actor_id=?,decision_reason=?,decided_at=?
    WHERE id=? AND business_id=? AND status='pending' AND EXISTS (
      SELECT 1 FROM business_pages WHERE id=? AND business_id=? AND slug=? AND draft_revision=?)
      AND (?=0 OR changes()=1)`)
    .bind(input.decision, input.actorId, input.reason, now, input.requestId, input.businessId,
      request.pageId, input.businessId, expectedSlug, expectedPageRevision, renameStatements.length);
  const audit = db.prepare(`INSERT INTO audit_events(id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
    SELECT ?,?,?,?,'slug_change_request',?,'succeeded',?,? WHERE EXISTS (
      SELECT 1 FROM slug_change_requests WHERE id=? AND status=? AND decision_actor_id=?) AND changes()=1`)
    .bind(crypto.randomUUID(), input.actorId, `page.slug.${input.decision}`, input.businessId, input.requestId,
      JSON.stringify({ pageId: request.pageId, ...(proposedSlug ? { proposedSlug } : {}), reason: input.reason }), now,
      input.requestId, input.decision, input.actorId);
  let writes;
  try {
    writes = await db.batch([...renameStatements, decision, audit,
      ...(renameStatements.length > 0 ? [queueStaticPageStatement(db, request.pageId, now)] : [])]);
  } catch (error) {
    if (proposedSlug && proposedSlug !== request.currentSlug) {
      const reserved = await db.prepare("SELECT 1 AS found FROM slug_registry WHERE slug=?")
        .bind(proposedSlug).first<{ found: number }>();
      if (reserved) throw new DomainError("slug_reserved", 409);
    }
    throw error;
  }
  if (writes.some((write) => !write.success) || writes.some((write) => write.meta.changes !== 1)) {
    throw new DomainError("slug_request_conflict", 409);
  }
}

export async function resolveSlug(db: D1Database, slug: string): Promise<{ pageId: string; businessId: string; kind: "canonical" | "alias" } | null> {
  const row = await db.prepare(`SELECT sr.page_id AS pageId, bp.business_id AS businessId, sr.kind
    FROM slug_registry sr JOIN business_pages bp ON bp.id = sr.page_id
    WHERE sr.slug = ? AND bp.deleted_at IS NULL`).bind(normalizeSlug(slug))
    .first<{ pageId: string; businessId: string; kind: "canonical" | "alias" }>();
  return row ?? null;
}
