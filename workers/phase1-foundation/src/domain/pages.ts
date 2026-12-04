import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { getEntitlements } from "./entitlements";

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export async function createBusiness(db: D1Database, input: {
  businessId: string; name: string; imagePlanTier: string; actorId: string;
}): Promise<void> {
  const name = input.name.trim();
  if (!input.businessId.trim() || name.length < 1 || name.length > 200) throw new DomainError("invalid_business", 400);
  getEntitlements(input.imagePlanTier);
  const now = new Date().toISOString();
  const result = await db.batch([
    db.prepare("INSERT INTO businesses (id, name, status, image_plan_tier, plan_tier, created_at, updated_at) VALUES (?, ?, 'active', ?, ?, ?, ?)")
      .bind(input.businessId, name, input.imagePlanTier, input.imagePlanTier, now, now),
    db.prepare(`INSERT INTO audit_events (id, actor_id, operation, business_id, entity_type, entity_id, outcome, metadata_json, created_at)
      VALUES (?, ?, 'business.create', ?, 'business', ?, 'succeeded', '{}', ?)`)
      .bind(crypto.randomUUID(), input.actorId, input.businessId, input.businessId, now),
    db.prepare(`INSERT INTO staff_business_grants (subject, business_id, granted_by, created_at)
      SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM businesses WHERE id = ?)`)
      .bind(input.actorId, input.businessId, input.actorId, now, input.businessId),
  ]);
  if (result.some((entry) => !entry.success) || result[0]?.meta.changes !== 1 ||
      result[1]?.meta.changes !== 1 || result[2]?.meta.changes !== 1) {
    throw new DomainError("business_create_failed", 409);
  }
}

export async function createPage(db: D1Database, input: {
  pageId: string; businessId: string; parentPageId?: string; title: string; slug: string;
  language: "en" | "ar"; templateId: string; actorId: string; initialProfile?: unknown;
}): Promise<void> {
  const title = input.title.trim();
  const slug = normalizeSlug(input.slug);
  if (!input.pageId.trim() || title.length < 1 || title.length > 200 || input.templateId !== "profile-default") {
    throw new DomainError("invalid_page", 400);
  }
  const now = new Date().toISOString();
  const parent = input.parentPageId ?? null;
  if (input.initialProfile === undefined) throw new DomainError("initial_profile_required", 400);
  const initialProfile = JSON.stringify(input.initialProfile);
  const result = await db.batch([
    db.prepare(`INSERT INTO business_pages
      (id, business_id, parent_page_id, page_kind, title, slug, language, template_id, created_at, updated_at)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS
      (SELECT 1 FROM businesses WHERE id = ? AND status = 'active')`)
      .bind(input.pageId, input.businessId, parent, parent ? "branch" : "main", title, slug, input.language,
        input.templateId, now, now, input.businessId),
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

export interface RenamePageInput {
  pageId: string;
  businessId: string;
  slug: string;
  expectedRevision: number;
  actorId: string;
}

export async function renamePage(db: D1Database, input: RenamePageInput): Promise<void> {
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
  ]);
  if (writes.some((write) => !write.success) || writes[0]?.meta.changes !== 1 || writes[1]?.meta.changes !== 1 || writes[2]?.meta.changes !== 1) {
    throw new DomainError("rename_conflict", 409);
  }
}

export async function resolveSlug(db: D1Database, slug: string): Promise<{ pageId: string; businessId: string; kind: "canonical" | "alias" } | null> {
  const row = await db.prepare(`SELECT sr.page_id AS pageId, bp.business_id AS businessId, sr.kind
    FROM slug_registry sr JOIN business_pages bp ON bp.id = sr.page_id
    WHERE sr.slug = ? AND bp.deleted_at IS NULL`).bind(normalizeSlug(slug))
    .first<{ pageId: string; businessId: string; kind: "canonical" | "alias" }>();
  return row ?? null;
}
