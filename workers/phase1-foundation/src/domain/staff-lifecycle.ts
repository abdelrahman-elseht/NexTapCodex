// Owns reversible staff lifecycle mutations for businesses, pages, and replacement cards.
import { queueBusinessStaticPagesStatement, queueStaticPageStatement } from "./public-static-host";
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";

function reason(value: string) {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 500) throw new DomainError("invalid_reason", 400, "A reason of 1 to 500 characters is required");
  return trimmed;
}
function revision(value: number) {
  if (!Number.isInteger(value) || value < 1) throw new DomainError("invalid_revision", 400);
}
function id() { return crypto.randomUUID(); }

export async function updateBusinessDetails(db: D1Database, input: {
  businessId: string; actorId: string; name: string; expectedRevision: number; reason: string;
}) {
  revision(input.expectedRevision);
  const why = reason(input.reason);
  const name = input.name.trim();
  if (!name || name.length > 200) throw new DomainError("invalid_business_name", 400);
  const now = new Date().toISOString();
  const result = await db.batch([
    db.prepare(`UPDATE businesses SET name=?,revision=revision+1,updated_at=?
      WHERE id=? AND status='active' AND archived_at IS NULL AND revision=?`).bind(name, now, input.businessId, input.expectedRevision),
    db.prepare(`INSERT INTO audit_events(id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      SELECT ?,?,'business.details.update',?,'business',?,'succeeded',?,? WHERE changes()=1`)
      .bind(id(), input.actorId, input.businessId, input.businessId, JSON.stringify({ name, reason: why, revision: input.expectedRevision + 1 }), now),
  ]);
  if (result[0]?.meta.changes !== 1) await businessConflict(db, input.businessId, input.expectedRevision, "active");
  if (result[1]?.meta.changes !== 1) throw new DomainError("audit_write_failed", 503);
  return { name, revision: input.expectedRevision + 1 };
}

export async function setBusinessArchived(db: D1Database, input: {
  businessId: string; actorId: string; archive: boolean; expectedRevision: number; reason: string;
}) {
  revision(input.expectedRevision);
  const why = reason(input.reason);
  const from = input.archive ? "active" : "inactive";
  const to = input.archive ? "inactive" : "active";
  const now = new Date().toISOString();
  const archivePages = input.archive
    ? `UPDATE business_pages SET business_archive_availability_state=availability_state,availability_state='unavailable',revision=revision+1,updated_at=?
       WHERE business_id=? AND deleted_at IS NULL AND archived_at IS NULL AND business_archive_availability_state IS NULL AND changes()=1`
    : `UPDATE business_pages SET availability_state=business_archive_availability_state,business_archive_availability_state=NULL,revision=revision+1,updated_at=?
       WHERE business_id=? AND deleted_at IS NULL AND archived_at IS NULL AND business_archive_availability_state IS NOT NULL AND changes()=1`;
  const writes = await db.batch([
    db.prepare(`UPDATE businesses SET status=?,archived_at=?,revision=revision+1,updated_at=?
      WHERE id=? AND status=? AND revision=? AND ((?=1 AND archived_at IS NULL) OR (?=0 AND archived_at IS NOT NULL))`)
      .bind(to, input.archive ? now : null, now, input.businessId, from, input.expectedRevision, input.archive ? 1 : 0, input.archive ? 1 : 0),
    db.prepare(archivePages).bind(now, input.businessId),
    db.prepare(`INSERT INTO audit_events(id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      SELECT ?,?,?,?,?,?,'succeeded',?,? WHERE EXISTS (SELECT 1 FROM businesses WHERE id=? AND status=? AND revision=?)`)
      .bind(id(), input.actorId, `business.${input.archive ? "archive" : "restore"}`, input.businessId, "business", input.businessId,
        JSON.stringify({ reason: why, revision: input.expectedRevision + 1 }), now, input.businessId, to, input.expectedRevision + 1),
    queueBusinessStaticPagesStatement(db, input.businessId, now),
  ]);
  if (writes[0]?.meta.changes !== 1) await businessConflict(db, input.businessId, input.expectedRevision, from);
  if (writes[2]?.meta.changes !== 1) throw new DomainError("audit_write_failed", 503);
  return { businessId: input.businessId, status: input.archive ? "archived" : "active", revision: input.expectedRevision + 1 };
}

async function businessConflict(db: D1Database, businessId: string, expected: number, status: string): Promise<never> {
  const current = await db.prepare("SELECT status,revision,archived_at AS archivedAt FROM businesses WHERE id=?").bind(businessId)
    .first<{ status: string; revision: number; archivedAt: string | null }>();
  if (!current || current.status === "deleted") throw new DomainError("business_not_found", 404);
  const currentStatus = current.archivedAt ? "archived" : current.status;
  throw new DomainError(current.revision === expected && currentStatus !== status ? "business_state_conflict" : "revision_conflict", 409);
}

export async function setPageArchived(db: D1Database, input: {
  businessId: string; pageId: string; actorId: string; archive: boolean; expectedRevision: number; reason: string;
}) {
  revision(input.expectedRevision);
  const why = reason(input.reason);
  const row = await db.prepare(`SELECT p.page_kind AS pageKind,p.availability_state AS availabilityState,
      p.archived_availability_state AS archivedAvailabilityState,p.business_archive_availability_state AS businessArchiveAvailabilityState,
      p.archived_at AS archivedAt,p.revision,b.status AS businessStatus
    FROM business_pages p JOIN businesses b ON b.id=p.business_id
    WHERE p.id=? AND p.business_id=? AND p.deleted_at IS NULL`).bind(input.pageId, input.businessId)
    .first<{ pageKind: string; availabilityState: string; archivedAvailabilityState: string | null;
      businessArchiveAvailabilityState: string | null; archivedAt: string | null; revision: number; businessStatus: string }>();
  if (!row) throw new DomainError("page_not_found", 404);
  if (row.revision !== input.expectedRevision) throw new DomainError("revision_conflict", 409);
  if (input.archive && row.pageKind === "main") {
    const business = await db.prepare("SELECT status FROM businesses WHERE id=?").bind(input.businessId).first<{ status: string }>();
    if (business?.status !== "archived") throw new DomainError("main_page_archive_requires_business_archive", 409);
  }
  if (input.archive === Boolean(row.archivedAt)) throw new DomainError("page_state_conflict", 409);
  const now = new Date().toISOString();
  const state = input.archive ? "unavailable" : row.businessStatus === "archived" ? "unavailable" : row.archivedAvailabilityState;
  if (!input.archive && !state) throw new DomainError("page_archive_state_missing", 409);
  const statements = [
    db.prepare(`UPDATE business_pages SET archived_at=?,archived_availability_state=?,availability_state=?,revision=revision+1,updated_at=?
      WHERE id=? AND business_id=? AND revision=? AND archived_at IS ?`)
      .bind(input.archive ? now : null, input.archive ? row.businessArchiveAvailabilityState ?? row.availabilityState : null,
        state, now, input.pageId, input.businessId,
        input.expectedRevision, row.archivedAt),
    db.prepare(`INSERT INTO audit_events(id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      SELECT ?,?,?,?,'page',?,'succeeded',?,? WHERE EXISTS (SELECT 1 FROM business_pages WHERE id=? AND business_id=? AND revision=?)`)
      .bind(id(), input.actorId, `page.${input.archive ? "archive" : "restore"}`, input.businessId, input.pageId,
        JSON.stringify({ reason: why, revision: input.expectedRevision + 1 }), now, input.pageId, input.businessId, input.expectedRevision + 1),
    queueStaticPageStatement(db, input.pageId, now),
  ];
  const writes = await db.batch(statements);
  if (writes[0]?.meta.changes !== 1) throw new DomainError("revision_conflict", 409);
  if (writes[1]?.meta.changes !== 1) throw new DomainError("audit_write_failed", 503);
  return { pageId: input.pageId, archived: input.archive, revision: input.expectedRevision + 1 };
}

export async function replaceCard(db: D1Database, input: {
  businessId: string; cardId: string; replacementCardId: string; actorId: string; expectedRevision: number; reason: string;
}) {
  revision(input.expectedRevision);
  const why = reason(input.reason);
  if (input.cardId === input.replacementCardId) throw new DomainError("replacement_card_invalid", 409);
  const old = await db.prepare(`SELECT c.id AS cardId,c.state,c.assigned_page_id AS pageId,c.revision,b.business_id AS businessId
    FROM cards c JOIN card_batches b ON b.id=c.batch_id WHERE c.id=? AND b.business_id=?`).bind(input.cardId, input.businessId)
    .first<{ cardId: string; state: string; pageId: string | null; revision: number; businessId: string }>();
  if (!old) throw new DomainError("card_not_found", 404);
  if (old.revision !== input.expectedRevision) throw new DomainError("revision_conflict", 409);
  if (old.state !== "active" || !old.pageId) throw new DomainError("card_replacement_ineligible", 409);
  const replacement = await db.prepare(`SELECT c.id,c.state,c.assigned_page_id AS pageId,c.revision FROM cards c
    JOIN card_batches b ON b.id=c.batch_id JOIN businesses biz ON biz.id=b.business_id
    WHERE c.id=? AND b.business_id=? AND biz.status='active'`).bind(input.replacementCardId, input.businessId)
    .first<{ id: string; state: string; pageId: string | null; revision: number }>();
  if (!replacement || replacement.state !== "inactive" || replacement.pageId !== null) throw new DomainError("replacement_card_ineligible", 409);
  const now = new Date().toISOString();
  const op = id();
  const oldHistory = id();
  const newHistory = id();
  const audit = (entityId: string, operation: string) => db.prepare(`INSERT INTO audit_events
    (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
    SELECT ?,?,?,?,'card',?,'succeeded',?,? WHERE EXISTS (SELECT 1 FROM card_assignment_history WHERE id IN (?,?))`)
    .bind(id(), input.actorId, operation, input.businessId, entityId, JSON.stringify({ reason: why, replacementCardId: input.replacementCardId }), now, oldHistory, newHistory);
  // D1 batches keep running after a conditional UPDATE affects zero rows. The duplicate-key INSERT after each
  // card UPDATE aborts and rolls back the whole batch when that UPDATE missed (same pattern as catalog.ts).
  const abortIfMissed = (cardId: string) => db.prepare(`INSERT INTO cards SELECT * FROM cards WHERE id=? AND changes()=0`).bind(cardId);
  const batch = [
    db.prepare(`UPDATE cards SET state='disabled',revision=revision+1,updated_at=?,last_operation_id=? WHERE id=? AND state='active' AND revision=?`)
      .bind(now, op, old.cardId, input.expectedRevision),
    abortIfMissed(old.cardId),
    db.prepare(`UPDATE cards SET state='active',assigned_page_id=?,revision=revision+1,updated_at=?,last_operation_id=?
      WHERE id=? AND state='inactive' AND assigned_page_id IS NULL AND revision=? AND EXISTS
        (SELECT 1 FROM business_pages p JOIN businesses b ON b.id=p.business_id WHERE p.id=? AND p.business_id=? AND p.deleted_at IS NULL AND p.availability_state='available' AND b.status='active')`)
      .bind(old.pageId, now, op, replacement.id, replacement.revision, old.pageId, input.businessId),
    abortIfMissed(replacement.id),
    db.prepare(`INSERT INTO card_assignment_history(id,card_id,previous_page_id,next_page_id,operation,actor_id,created_at,reason)
      SELECT ?,?, ?,?,'disabled',?,?, 'replaced' WHERE EXISTS (SELECT 1 FROM cards WHERE id=? AND state='disabled' AND last_operation_id=?)`)
      .bind(oldHistory, old.cardId, old.pageId, old.pageId, input.actorId, now, old.cardId, op),
    db.prepare(`INSERT INTO card_assignment_history(id,card_id,previous_page_id,next_page_id,operation,actor_id,created_at,reason)
      SELECT ?,?,NULL,?,'assigned',?,?,? WHERE EXISTS (SELECT 1 FROM cards WHERE id=? AND state='active' AND assigned_page_id=? AND last_operation_id=?)`)
      .bind(newHistory, replacement.id, old.pageId, input.actorId, now, why, replacement.id, old.pageId, op),
    audit(old.cardId, "card.replace"),
  ];
  let writes: Awaited<ReturnType<typeof db.batch>>;
  try { writes = await db.batch(batch); }
  catch (error) {
    if (/UNIQUE constraint failed/i.test(String(error))) throw new DomainError("revision_conflict", 409);
    throw error;
  }
  if ([0, 2, 4, 5, 6].some((index) => writes[index]?.meta.changes !== 1)) throw new DomainError("revision_conflict", 409);
  return { cardId: old.cardId, replacementCardId: replacement.id, assignedPageId: old.pageId,
    revision: input.expectedRevision + 1, replacementRevision: replacement.revision + 1 };
}
