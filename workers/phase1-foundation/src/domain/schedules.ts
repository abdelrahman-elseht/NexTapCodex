import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { COUNTED_IMAGE_SQL, assertImageLimit, getEntitlements, requireBusinessFeature } from "./entitlements";
import { offerImageIds, offerProductIds, validateOfferProducts } from "./schedule-offers";
import { livePageSchedules } from "./publication-schedules";
import { readIdempotentResult, requestDigest } from "./operations";
import { normalizeInstant, validateScheduleInput } from "./schedule-validation";

export type ScheduleKind = "weekly_hours" | "availability_override" | "announcement" | "offer";
export type ScheduleState = "draft" | "scheduled" | "active" | "cancelled" | "completed";
export interface ScheduleRecord {
  id: string; pageId: string; kind: ScheduleKind; revision: number; generation: number; state: ScheduleState;
  timezone: string; allDay: boolean; localStart: string | null; localEnd: string | null;
  selectedUtcOffset: string | null; startsAtUtc: string | null; endsAtUtc: string | null;
  draft: unknown; published: unknown | null; createdAt: string; updatedAt: string; cancelledAt: string | null;
}
export interface SaveScheduleInput {
  businessId: string; pageId: string; actorId: string; id: string; kind: ScheduleKind; expectedRevision: number;
  expectedGeneration: number; timezone: string; allDay: boolean; localStart?: string | null; localEnd?: string | null;
  selectedUtcOffset?: string | null; startsAtUtc?: string | null; endsAtUtc?: string | null;
  draft: unknown; updatedAt: string; idempotencyKey: string;
}
export interface PublishScheduleInput {
  businessId: string; pageId: string; actorId: string; id: string; expectedRevision: number;
  expectedGeneration: number; operationId: string; publishedAt: string; idempotencyKey: string;
}
export interface ScheduleWork {
  id: string; scheduleId: string; pageId: string; generation: number; transition: string;
  dueAtUtc: string; operationId: string; state: "pending" | "claimed" | "completed" | "failed" | "cancelled";
  attempts: number; lastErrorCode: string | null;
}
interface ScheduleRow {
  id: string; page_id: string; schedule_kind: ScheduleKind; revision: number; generation: number; state: ScheduleState;
  timezone: string; all_day: number; local_start: string | null; local_end: string | null;
  selected_utc_offset: string | null; starts_at_utc: string | null; ends_at_utc: string | null;
  draft_json: string; published_json: string | null; created_at: string; updated_at: string; cancelled_at: string | null;
}
interface WorkRow {
  id: string; schedule_id: string; page_id: string; generation: number; transition: string;
  due_at_utc: string; operation_id: string; state: ScheduleWork["state"]; attempts: number; last_error_code: string | null;
  claimed_at: string | null;
}

/** `onPage`: guests see it, as last published, on the live page (a running one may still wait for a Publish). */
export async function listSchedules(db: D1Database, scope: { businessId: string; pageId: string }): Promise<Array<ScheduleRecord & { onPage: boolean }>> {
  await requirePage(db, scope.businessId, scope.pageId);
  const rows = await db.prepare("SELECT * FROM page_schedules WHERE page_id = ? ORDER BY created_at, id")
    .bind(scope.pageId).all<ScheduleRow>();
  const onPage = await livePageSchedules(db, scope.pageId);
  return (rows.results ?? []).map((row) => ({ ...mapSchedule(row), onPage: onPage(row) }));
}

export async function saveScheduleDraft(db: D1Database, input: SaveScheduleInput): Promise<ScheduleRecord> {
  validateScheduleInput(input);
  const operation = "schedule.save";
  const request = { ...input, updatedAt: undefined };
  const replay = await readIdempotentResult<ScheduleRecord>(db, input.actorId, operation, input.idempotencyKey, request);
  if (replay) return replay;
  await requirePage(db, input.businessId, input.pageId);
  // Offers start at Tier 2; hours and announcements are every plan's, and cancelling is never refused.
  if (input.kind === "offer") await requireBusinessFeature(db, input.businessId, "offers");
  if (input.kind === "offer") await validateOfferProducts(db, input.pageId, input.draft);
  const offerImages = input.kind === "offer" ? await checkOfferImages(db, input) : [];
  const previous = await db.prepare("SELECT * FROM page_schedules WHERE id = ? AND page_id = ?")
    .bind(input.id, input.pageId).first<ScheduleRow>();
  if (previous && (previous.revision !== input.expectedRevision || previous.generation !== input.expectedGeneration ||
      previous.schedule_kind !== input.kind)) {
    throw new DomainError("revision_conflict", 409);
  }
  if (!previous && (input.expectedRevision !== 0 || input.expectedGeneration !== 0)) throw new DomainError("revision_conflict", 409);
  const revision = previous ? previous.revision + 1 : 1;
  const generation = previous ? previous.generation : 1;
  const updated = mapInput(input, revision, generation, previous ?? undefined);
  const digest = await requestDigest(request);
  const save = previous
    ? db.prepare(`UPDATE page_schedules SET revision = ?, timezone = ?, all_day = ?, local_start = ?, local_end = ?,
        selected_utc_offset = ?, starts_at_utc = ?, ends_at_utc = ?, draft_json = ?, updated_at = ?
      WHERE id = ? AND page_id = ? AND revision = ? AND generation = ? AND state IN ('draft','scheduled','active')`)
        .bind(revision, input.timezone, Number(input.allDay), updated.localStart, updated.localEnd, updated.selectedUtcOffset,
          updated.startsAtUtc, updated.endsAtUtc, JSON.stringify(input.draft), input.updatedAt, input.id, input.pageId,
          input.expectedRevision, input.expectedGeneration)
    : db.prepare(`INSERT INTO page_schedules
        (id, page_id, schedule_kind, revision, generation, state, timezone, all_day, local_start, local_end,
         selected_utc_offset, starts_at_utc, ends_at_utc, draft_json, created_at, updated_at)
      SELECT ?, ?, ?, 1, 1, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE EXISTS (SELECT 1 FROM business_pages WHERE id = ? AND business_id = ? AND deleted_at IS NULL)`)
        .bind(input.id, input.pageId, input.kind, input.timezone, Number(input.allDay), updated.localStart, updated.localEnd,
          updated.selectedUtcOffset, updated.startsAtUtc, updated.endsAtUtc, JSON.stringify(input.draft), input.updatedAt,
          input.updatedAt, input.pageId, input.businessId);
  const writes = await db.batch([
    save,
    db.prepare(`INSERT INTO operation_receipts (actor_id, operation_id, idempotency_key, request_sha256, response_json, created_at)
      SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM page_schedules WHERE id = ? AND page_id = ? AND revision = ?
        AND draft_json = ? AND updated_at = ?)`)
      .bind(input.actorId, operation, input.idempotencyKey, digest, JSON.stringify(updated), input.updatedAt,
        input.id, input.pageId, revision, JSON.stringify(input.draft), input.updatedAt),
    db.prepare(`INSERT INTO audit_events (id, actor_id, operation, business_id, entity_type, entity_id, outcome, metadata_json, created_at)
      SELECT ?, ?, ?, ?, 'page_schedule', ?, 'succeeded', ?, ?
      WHERE EXISTS (SELECT 1 FROM page_schedules WHERE id = ? AND page_id = ? AND revision = ?
        AND draft_json = ? AND updated_at = ?)`)
      .bind(crypto.randomUUID(), input.actorId, operation, input.businessId, input.id,
        JSON.stringify({ kind: input.kind, revision }), input.updatedAt, input.id, input.pageId, revision,
        JSON.stringify(input.draft), input.updatedAt),
    ...(input.kind === "offer" ? offerReferenceStatements(db, input, revision, offerImages) : []),
  ]);
  if (writes.some((write) => !write.success) || writes[0]?.meta.changes !== 1) {
    const retry = await readIdempotentResult<ScheduleRecord>(db, input.actorId, operation, input.idempotencyKey, request);
    if (retry) return retry;
    throw new DomainError("revision_conflict", 409);
  }
  return updated;
}

const offerReferencePrefix = (scheduleId: string) => `offer:${scheduleId}:%`;

/**
 * An offer's photos must be this page's own private photos and fit the tier's page image limit together with the page's
 * other photos (gallery, location, menu and the rest); its own earlier photos are not counted twice.
 */
async function checkOfferImages(db: D1Database, input: SaveScheduleInput): Promise<string[]> {
  const ids = offerImageIds(input.draft);
  if (!ids.length) return ids;
  for (const id of ids) {
    const media = await db.prepare(`SELECT id FROM media_assets WHERE id = ? AND business_id = ? AND page_id = ?
      AND privacy = 'private' AND deleted_at IS NULL`).bind(id, input.businessId, input.pageId).first<{ id: string }>();
    if (!media) throw new DomainError("media_reference_invalid", 409);
  }
  const tier = await db.prepare("SELECT plan_tier FROM businesses WHERE id = ? AND status = 'active'")
    .bind(input.businessId).first<{ plan_tier: string | null }>();
  const limit = getEntitlements(tier?.plan_tier).maxPageImages;
  if (limit === null) return ids;
  const others = await db.prepare(`SELECT DISTINCT media_asset_id FROM page_media_references WHERE page_id = ? AND reference_key NOT LIKE ? AND ${COUNTED_IMAGE_SQL}`)
    .bind(input.pageId, offerReferencePrefix(input.id)).all<{ media_asset_id: string }>();
  const unique = new Set((others.results ?? []).map((row) => row.media_asset_id));
  for (const id of ids) unique.add(id);
  await assertImageLimit(db, input.pageId, unique.size, limit);
  return ids;
}

/** Replaces the offer's photo references in the save's own batch, only when the save itself landed. */
function offerReferenceStatements(db: D1Database, input: SaveScheduleInput, revision: number, ids: string[]) {
  const saved = `EXISTS (SELECT 1 FROM page_schedules WHERE id = ? AND page_id = ? AND revision = ? AND updated_at = ?)`;
  return [
    db.prepare(`DELETE FROM page_media_references WHERE page_id = ? AND reference_key LIKE ? AND ${saved}`)
      .bind(input.pageId, offerReferencePrefix(input.id), input.id, input.pageId, revision, input.updatedAt),
    ...ids.map((id) => db.prepare(`INSERT INTO page_media_references (page_id, media_asset_id, reference_key, created_at)
      SELECT ?, ?, ?, ? WHERE ${saved}`)
      .bind(input.pageId, id, `offer:${input.id}:${id}`, input.updatedAt, input.id, input.pageId, revision, input.updatedAt)),
  ];
}

export async function publishSchedule(db: D1Database, input: PublishScheduleInput): Promise<ScheduleRecord> {
  const operation = "schedule.publish";
  const request = { ...input, publishedAt: undefined };
  const replay = await readIdempotentResult<ScheduleRecord>(db, input.actorId, operation, input.idempotencyKey, request);
  if (replay) return replay;
  await requirePage(db, input.businessId, input.pageId);
  const row = await db.prepare("SELECT * FROM page_schedules WHERE id = ? AND page_id = ?")
    .bind(input.id, input.pageId).first<ScheduleRow>();
  if (!row) throw new DomainError("schedule_not_found", 404);
  if (row.revision !== input.expectedRevision || row.generation !== input.expectedGeneration || row.state === "cancelled") {
    throw new DomainError("revision_conflict", 409);
  }
  const nextGeneration = row.generation + 1;
  // A schedule whose end has passed would go live and stay on the page, since its end already went by (job 7).
  const endsAt = mapSchedule(row).endsAtUtc;
  if (row.schedule_kind !== "weekly_hours" && endsAt && Date.parse(endsAt) <= Date.parse(input.publishedAt)) {
    throw new DomainError("schedule_already_ended", 422);
  }
  // A schedule that has already started is live in this same batch; only a future start waits for the scheduler.
  const startsAt = mapSchedule(row).startsAtUtc;
  const startsNow = !startsAt || Date.parse(startsAt) <= Date.parse(input.publishedAt);
  const targetState: ScheduleState = row.schedule_kind === "weekly_hours" || startsNow ? "active" : "scheduled";
  const published = { ...mapSchedule(row), generation: nextGeneration, state: targetState,
    published: JSON.parse(row.draft_json) as unknown, updatedAt: input.publishedAt };
  if (row.schedule_kind === "offer") await requireBusinessFeature(db, input.businessId, "offers");
  if (row.schedule_kind === "offer") await validateOfferProducts(db, input.pageId, published.published);
  if (await hasScheduleOverlap(db, row, input.id, published.published)) throw new DomainError("schedule_overlap", 409);
  const overlapFence = scheduleOverlapFence(row, input.id);
  const due = transitionTimes(published);
  const digest = await requestDigest(request);
  const statements = [
    db.prepare(`UPDATE page_schedules SET state = ?, generation = ?, published_json = draft_json, updated_at = ?
      WHERE id = ? AND page_id = ? AND revision = ? AND generation = ? AND state IN ('draft','scheduled','active') ${overlapFence.sql}`)
      .bind(targetState, nextGeneration, input.publishedAt, input.id, input.pageId, input.expectedRevision, input.expectedGeneration,
        ...overlapFence.values),
    db.prepare(`UPDATE page_schedule_work SET state = 'cancelled' WHERE schedule_id = ? AND state IN ('pending','claimed')
      AND EXISTS (SELECT 1 FROM page_schedules WHERE id = ? AND generation = ? AND state = 'scheduled')`)
      .bind(input.id, input.id, nextGeneration),
    ...due.map((transition, index) => db.prepare(`INSERT INTO page_schedule_work
      (id, schedule_id, page_id, generation, transition, due_at_utc, operation_id, state, attempts, created_at)
      SELECT ?, ?, ?, ?, ?, ?, ?, 'pending', 0, ? WHERE EXISTS
        (SELECT 1 FROM page_schedules WHERE id = ? AND generation = ? AND state = ?)`)
      .bind(crypto.randomUUID(), input.id, input.pageId, nextGeneration, transition.name, transition.at,
        `${input.operationId}:${index}`, input.publishedAt, input.id, nextGeneration, targetState)),
    db.prepare(`INSERT INTO operation_receipts (actor_id, operation_id, idempotency_key, request_sha256, response_json, created_at)
      SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM page_schedules WHERE id = ? AND generation = ? AND state = ?)`)
      .bind(input.actorId, operation, input.idempotencyKey, digest, JSON.stringify(published), input.publishedAt, input.id, nextGeneration, targetState),
    db.prepare(`INSERT INTO audit_events (id, actor_id, operation, business_id, entity_type, entity_id, outcome, metadata_json, created_at)
      SELECT ?, ?, ?, ?, 'page_schedule', ?, 'succeeded', ?, ? WHERE EXISTS
        (SELECT 1 FROM page_schedules WHERE id = ? AND generation = ? AND state = ?)`)
      .bind(crypto.randomUUID(), input.actorId, operation, input.businessId, input.id,
        JSON.stringify({ generation: nextGeneration, workCount: due.length }), input.publishedAt, input.id, nextGeneration, targetState),
  ];
  const writes = await db.batch(statements);
  if (writes.some((write) => !write.success) || writes[0]?.meta.changes !== 1) {
    const retry = await readIdempotentResult<ScheduleRecord>(db, input.actorId, operation, input.idempotencyKey, request);
    if (retry) return retry;
    throw new DomainError("revision_conflict", 409);
  }
  return published;
}

export async function cancelSchedule(db: D1Database, input: {
  businessId: string; pageId: string; actorId: string; id: string; expectedRevision: number;
  expectedGeneration: number; cancelledAt: string; idempotencyKey: string;
}): Promise<ScheduleRecord> {
  const request = { ...input, cancelledAt: undefined };
  const replay = await readIdempotentResult<ScheduleRecord>(db, input.actorId, "schedule.cancel", input.idempotencyKey, request);
  if (replay) return replay;
  await requirePage(db, input.businessId, input.pageId);
  const row = await db.prepare("SELECT * FROM page_schedules WHERE id = ? AND page_id = ?")
    .bind(input.id, input.pageId).first<ScheduleRow>();
  if (!row) throw new DomainError("schedule_not_found", 404);
  if (row.revision !== input.expectedRevision || row.generation !== input.expectedGeneration || row.state === "completed") {
    throw new DomainError("revision_conflict", 409);
  }
  const cancelled = { ...mapSchedule(row), revision: row.revision + 1, generation: row.generation + 1,
    state: "cancelled" as const, cancelledAt: input.cancelledAt, updatedAt: input.cancelledAt };
  const digest = await requestDigest(request);
  const writes = await db.batch([
    db.prepare(`UPDATE page_schedules SET state = 'cancelled', revision = revision + 1, generation = generation + 1,
      cancelled_at = ?, updated_at = ? WHERE id = ? AND page_id = ? AND revision = ? AND generation = ? AND state != 'completed'`)
      .bind(input.cancelledAt, input.cancelledAt, input.id, input.pageId, input.expectedRevision, input.expectedGeneration),
    db.prepare(`UPDATE page_schedule_work SET state = 'cancelled' WHERE schedule_id = ? AND generation = ? AND state IN ('pending','claimed')
      AND EXISTS (SELECT 1 FROM page_schedules WHERE id = ? AND generation = ? AND state = 'cancelled')`)
      .bind(input.id, input.expectedGeneration, input.id, cancelled.generation),
    db.prepare(`INSERT INTO operation_receipts (actor_id, operation_id, idempotency_key, request_sha256, response_json, created_at)
      SELECT ?, 'schedule.cancel', ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM page_schedules WHERE id = ? AND generation = ? AND state = 'cancelled')`)
      .bind(input.actorId, input.idempotencyKey, digest, JSON.stringify(cancelled), input.cancelledAt, input.id, cancelled.generation),
    db.prepare(`INSERT INTO audit_events (id, actor_id, operation, business_id, entity_type, entity_id, outcome, metadata_json, created_at)
      SELECT ?, ?, 'schedule.cancel', ?, 'page_schedule', ?, 'succeeded', ?, ? WHERE EXISTS
        (SELECT 1 FROM page_schedules WHERE id = ? AND generation = ? AND state = 'cancelled' AND cancelled_at = ?)`)
      .bind(crypto.randomUUID(), input.actorId, input.businessId, input.id,
        JSON.stringify({ generation: cancelled.generation, revision: cancelled.revision }), input.cancelledAt,
        input.id, cancelled.generation, input.cancelledAt),
    db.prepare(`DELETE FROM page_media_references WHERE page_id = ? AND reference_key LIKE ?
      AND EXISTS (SELECT 1 FROM page_schedules WHERE id = ? AND generation = ? AND state = 'cancelled')`)
      .bind(input.pageId, offerReferencePrefix(input.id), input.id, cancelled.generation),
  ]);
  if (writes.some((write) => !write.success) || writes[0]?.meta.changes !== 1) throw new DomainError("revision_conflict", 409);
  return cancelled;
}

/** A claim this old belongs to a run that died (CPU limit, deploy); a live run finishes well inside it. */
export const STALE_CLAIM_MS = 15 * 60_000;
/** Work a run may take: due and waiting, or claimed by a run that died. Binds: the stale-claim time. */
const TAKEABLE = `(w.state IN ('pending','failed') OR (w.state = 'claimed' AND (w.claimed_at IS NULL OR w.claimed_at <= ?)))`;

export async function claimDueScheduleWork(db: D1Database, input: { nowUtc: string; limit: number }): Promise<ScheduleWork[]> {
  if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 100) throw new DomainError("invalid_work_limit", 400);
  if (!Number.isFinite(Date.parse(input.nowUtc))) throw new DomainError("invalid_schedule_time", 400);
  const now = new Date(input.nowUtc).toISOString();
  const staleBefore = staleClaimBefore(input.nowUtc);
  const candidates = await db.prepare(`SELECT w.* FROM page_schedule_work w JOIN page_schedules s
      ON s.id = w.schedule_id AND s.page_id = w.page_id AND s.generation = w.generation AND s.state IN ('scheduled','active')
    WHERE ${TAKEABLE} AND w.due_at_utc <= ? ORDER BY w.attempts, w.due_at_utc LIMIT ?`)
    .bind(staleBefore, now, input.limit).all<WorkRow>();
  const claimed: ScheduleWork[] = [];
  for (const work of candidates.results ?? []) {
    // Conditional on the state and claim time read above, so two runs can never both take the same row.
    const update = await db.prepare(`UPDATE page_schedule_work SET state = 'claimed', claimed_at = ?, attempts = attempts + 1, last_error_code = NULL
      WHERE id = ? AND state = ? AND claimed_at IS ? AND EXISTS
        (SELECT 1 FROM page_schedules WHERE id = ? AND generation = ? AND state IN ('scheduled','active'))`)
      .bind(now, work.id, work.state, work.claimed_at ?? null, work.schedule_id, work.generation).run();
    if (update.meta.changes === 1) claimed.push({ ...mapWork(work), state: "claimed", attempts: work.attempts + 1 });
  }
  return claimed;
}

/** The stale-claim time for a run at `nowUtc`: claims at or before it belong to a run that died. */
export function staleClaimBefore(nowUtc: string): string {
  return new Date(Date.parse(nowUtc) - STALE_CLAIM_MS).toISOString();
}

/** Puts claimed work that a cron run stopped before back to pending, without counting it as an attempt, so the next run
 *  takes it first. One D1 batch, whatever the number of items. */
export async function releaseScheduleWork(db: D1Database, items: Array<{ id: string; generation: number }>): Promise<void> {
  if (items.length === 0) return;
  await db.batch(items.map((item) => db.prepare(`UPDATE page_schedule_work SET state = 'pending', claimed_at = NULL, attempts = MAX(attempts - 1, 0)
    WHERE id = ? AND generation = ? AND state = 'claimed'`).bind(item.id, item.generation)));
}

export async function finishScheduleTransition(db: D1Database, input: {
  workId: string; generation: number; completedAt: string; success: boolean; errorCode?: string;
  /** Finishing without a publication, for a page the owner never published: nothing happens once it has one. */
  unpublishedPage?: boolean;
}): Promise<boolean> {
  const work = await db.prepare("SELECT * FROM page_schedule_work WHERE id = ? AND generation = ? AND state = 'claimed'")
    .bind(input.workId, input.generation).first<WorkRow>();
  if (!work) return false;
  const state = input.success ? "completed" : "failed";
  const pageState = input.success && work.transition === "start" ? "active"
    : input.success && work.transition === "end" ? "completed" : null;
  const stillUnpublished = input.unpublishedPage
    ? "AND EXISTS (SELECT 1 FROM business_pages p WHERE p.id = page_schedule_work.page_id AND p.published_publication_id IS NULL)" : "";
  // Everything after the work row happens only if that row was completed by this batch or an earlier one.
  const done = "EXISTS (SELECT 1 FROM page_schedule_work WHERE id = ? AND generation = ? AND state = 'completed')";
  const statements = [
    db.prepare(`UPDATE page_schedule_work SET state = ?, last_error_code = ?, completed_at = ?
      WHERE id = ? AND generation = ? AND state = 'claimed' AND EXISTS
        (SELECT 1 FROM page_schedules WHERE id = ? AND generation = ? AND state IN ('scheduled','active')) ${stillUnpublished}`)
      .bind(state, input.success ? null : (input.errorCode ?? "transition_failed").slice(0, 100),
        input.success ? input.completedAt : null, input.workId, input.generation, work.schedule_id, input.generation),
  ];
  if (pageState) statements.push(db.prepare(`UPDATE page_schedules SET state = ?, revision = revision + 1, updated_at = ?
    WHERE id = ? AND generation = ? AND state IN (${pageState === "active" ? "'scheduled'" : "'scheduled','active'"}) AND ${done}`)
    .bind(pageState, input.completedAt, work.schedule_id, input.generation, input.workId, input.generation));
  if (pageState === "completed") statements.push(
    // An ended schedule's start that never ran would otherwise stay due for ever.
    db.prepare(`UPDATE page_schedule_work SET state = 'cancelled' WHERE schedule_id = ? AND generation = ?
      AND state IN ('pending','claimed','failed') AND ${done}`).bind(work.schedule_id, input.generation, input.workId, input.generation),
    // An offer that has ended no longer shows its photos, so they stop counting toward the page image limit.
    db.prepare(`DELETE FROM page_media_references WHERE page_id = ? AND reference_key LIKE ? AND ${done}`)
      .bind(work.page_id, offerReferencePrefix(work.schedule_id), input.workId, input.generation));
  const results = await db.batch(statements);
  return results[0]?.meta.changes === 1;
}

export interface ScheduleJob {
  id: string; pageId: string; generation: number;
  state: "scheduled" | "running" | "completed" | "cancelled" | "failed";
  timezone: string; startsAt: string; endsAt: string; payload: unknown; createdAt: string;
}
interface LegacyScheduleRow {
  id: string; page_id: string; generation: number; state: ScheduleJob["state"];
  timezone: string; starts_at: string; ends_at: string; payload_json: string; created_at: string;
}

export async function listScheduleJobs(db: D1Database, scope: { businessId: string; pageId: string }): Promise<ScheduleJob[]> {
  await requirePage(db, scope.businessId, scope.pageId);
  const rows = await db.prepare("SELECT * FROM page_schedule_jobs WHERE page_id = ? ORDER BY generation")
    .bind(scope.pageId).all<LegacyScheduleRow>();
  return (rows.results ?? []).map((row) => ({ id: row.id, pageId: row.page_id, generation: row.generation,
    state: row.state, timezone: row.timezone, startsAt: row.starts_at, endsAt: row.ends_at,
    payload: JSON.parse(row.payload_json) as unknown, createdAt: row.created_at }));
}

export interface CreateScheduleJobInput {
  businessId: string; pageId: string; actorId: string; expectedGeneration: number; jobId: string;
  timezone: string; startsAt: string; endsAt: string; payload: unknown; createdAt: string; idempotencyKey: string;
}
export async function createScheduleJob(db: D1Database, input: CreateScheduleJobInput): Promise<ScheduleJob> {
  validateLegacySchedule(input);
  const operation = "schedule.create";
  const request = { pageId: input.pageId, businessId: input.businessId, expectedGeneration: input.expectedGeneration,
    jobId: input.jobId, timezone: input.timezone, startsAt: input.startsAt, endsAt: input.endsAt, payload: input.payload };
  const replay = await readIdempotentResult<ScheduleJob>(db, input.actorId, operation, input.idempotencyKey, request);
  if (replay) return replay;
  await requirePage(db, input.businessId, input.pageId);
  const latest = await db.prepare("SELECT COALESCE(MAX(generation), 0) AS generation FROM page_schedule_jobs WHERE page_id = ?")
    .bind(input.pageId).first<{ generation: number }>();
  if ((latest?.generation ?? 0) !== input.expectedGeneration) throw new DomainError("revision_conflict", 409);
  const job: ScheduleJob = { id: input.jobId, pageId: input.pageId, generation: input.expectedGeneration + 1,
    state: "scheduled", timezone: input.timezone, startsAt: normalizeInstant(input.startsAt)!,
    endsAt: normalizeInstant(input.endsAt)!, payload: input.payload, createdAt: input.createdAt };
  const digest = await requestDigest(request);
  const writes = await db.batch([
    db.prepare(`INSERT INTO page_schedule_jobs (id, page_id, generation, state, timezone, starts_at, ends_at, payload_json, created_at)
      SELECT ?, ?, ?, 'scheduled', ?, ?, ?, ?, ? WHERE EXISTS
        (SELECT 1 FROM business_pages WHERE id = ? AND business_id = ? AND deleted_at IS NULL)
        AND (SELECT COALESCE(MAX(generation), 0) FROM page_schedule_jobs WHERE page_id = ?) = ?`)
      .bind(job.id, input.pageId, job.generation, job.timezone, job.startsAt, job.endsAt, JSON.stringify(job.payload), job.createdAt,
        input.pageId, input.businessId, input.pageId, input.expectedGeneration),
    db.prepare(`INSERT INTO operation_receipts (actor_id, operation_id, idempotency_key, request_sha256, response_json, created_at)
      SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM page_schedule_jobs WHERE id = ? AND page_id = ? AND generation = ?)`)
      .bind(input.actorId, operation, input.idempotencyKey, digest, JSON.stringify(job), input.createdAt,
        job.id, job.pageId, job.generation),
    db.prepare(`INSERT INTO audit_events (id, actor_id, operation, business_id, entity_type, entity_id, outcome, metadata_json, created_at)
      SELECT ?, ?, 'schedule.create', ?, 'schedule_job', ?, 'succeeded', ?, ? WHERE EXISTS
        (SELECT 1 FROM page_schedule_jobs WHERE id = ? AND page_id = ? AND generation = ?)`)
      .bind(crypto.randomUUID(), input.actorId, input.businessId, job.id, JSON.stringify({ generation: job.generation }), input.createdAt,
        job.id, job.pageId, job.generation),
  ]);
  if (writes.some((write) => !write.success) || writes[0]?.meta.changes !== 1 || writes[1]?.meta.changes !== 1) {
    const retried = await readIdempotentResult<ScheduleJob>(db, input.actorId, operation, input.idempotencyKey, request);
    if (retried) return { ...job, ...retried };
    throw new DomainError("revision_conflict", 409);
  }
  return job;
}

function validateLegacySchedule(input: CreateScheduleJobInput): void {
  try { new Intl.DateTimeFormat("en", { timeZone: input.timezone }); }
  catch { throw new DomainError("invalid_timezone", 400); }
  const start = normalizeInstant(input.startsAt);
  const end = normalizeInstant(input.endsAt);
  if (!start || !end || Date.parse(end) <= Date.parse(start) ||
      !/[zZ]|[+-]\d{2}:\d{2}$/.test(input.startsAt) || !/[zZ]|[+-]\d{2}:\d{2}$/.test(input.endsAt)) {
    throw new DomainError("invalid_schedule_interval", 400);
  }
}

function mapInput(input: SaveScheduleInput, revision: number, generation: number, previous?: ScheduleRow): ScheduleRecord {
  return { id: input.id, pageId: input.pageId, kind: input.kind, revision, generation,
    state: previous?.state ?? "draft", timezone: input.timezone, allDay: input.allDay,
    localStart: input.localStart ?? null, localEnd: input.localEnd ?? null,
    selectedUtcOffset: input.selectedUtcOffset ?? null, startsAtUtc: normalizeInstant(input.startsAtUtc),
    endsAtUtc: normalizeInstant(input.endsAtUtc), draft: input.draft,
    published: previous?.published_json === null || !previous ? null : JSON.parse(previous.published_json) as unknown,
    createdAt: previous?.created_at ?? input.updatedAt, updatedAt: input.updatedAt, cancelledAt: previous?.cancelled_at ?? null };
}

function mapSchedule(row: ScheduleRow): ScheduleRecord {
  return { id: row.id, pageId: row.page_id, kind: row.schedule_kind, revision: row.revision, generation: row.generation,
    state: row.state, timezone: row.timezone, allDay: row.all_day === 1, localStart: row.local_start, localEnd: row.local_end,
    selectedUtcOffset: row.selected_utc_offset, startsAtUtc: row.starts_at_utc, endsAtUtc: row.ends_at_utc,
    draft: JSON.parse(row.draft_json) as unknown, published: row.published_json ? JSON.parse(row.published_json) as unknown : null,
    createdAt: row.created_at, updatedAt: row.updated_at, cancelledAt: row.cancelled_at };
}

function mapWork(row: WorkRow): ScheduleWork {
  return { id: row.id, scheduleId: row.schedule_id, pageId: row.page_id, generation: row.generation,
    transition: row.transition, dueAtUtc: row.due_at_utc, operationId: row.operation_id,
    state: row.state, attempts: row.attempts, lastErrorCode: row.last_error_code };
}

function transitionTimes(schedule: ScheduleRecord): Array<{ name: string; at: string }> {
  const transitions: Array<{ name: string; at: string }> = [];
  if (schedule.startsAtUtc && Date.parse(schedule.startsAtUtc) > Date.parse(schedule.updatedAt)) {
    transitions.push({ name: "start", at: schedule.startsAtUtc });
  }
  if (schedule.endsAtUtc && Date.parse(schedule.endsAtUtc) > Date.parse(schedule.updatedAt)) {
    transitions.push({ name: "end", at: schedule.endsAtUtc });
  }
  return transitions;
}

function scheduleOverlapFence(row: ScheduleRow, scheduleId: string): { sql: string; values: unknown[] } {
  if (row.schedule_kind === "availability_override" && row.starts_at_utc && row.ends_at_utc) {
    return { sql: `AND NOT EXISTS (SELECT 1 FROM page_schedules other WHERE other.page_id = ? AND other.id != ?
      AND other.schedule_kind = 'availability_override' AND other.state IN ('scheduled','active')
      AND other.starts_at_utc < ? AND other.ends_at_utc > ?)`,
    values: [row.page_id, scheduleId, row.ends_at_utc, row.starts_at_utc] };
  }
  if (row.schedule_kind === "offer" && row.starts_at_utc && row.ends_at_utc) {
    return { sql: `AND NOT EXISTS (SELECT 1 FROM page_schedules other
      JOIN json_each(other.published_json, '$.productIds') eligible
      WHERE other.page_id = ? AND other.id != ? AND other.schedule_kind = 'offer'
      AND other.state IN ('scheduled','active') AND other.starts_at_utc < ? AND other.ends_at_utc > ?
      AND eligible.value IN (SELECT value FROM json_each(page_schedules.draft_json, '$.productIds')))` ,
    values: [row.page_id, scheduleId, row.ends_at_utc, row.starts_at_utc] };
  }
  return { sql: "", values: [] };
}

async function hasScheduleOverlap(db: D1Database, row: ScheduleRow, scheduleId: string, draft: unknown): Promise<boolean> {
  if (!row.starts_at_utc || !row.ends_at_utc) return false;
  if (row.schedule_kind === "availability_override") {
    const match = await db.prepare(`SELECT 1 AS found FROM page_schedules WHERE page_id = ? AND id != ?
      AND schedule_kind = 'availability_override' AND state IN ('scheduled','active')
      AND starts_at_utc < ? AND ends_at_utc > ? LIMIT 1`)
      .bind(row.page_id, scheduleId, row.ends_at_utc, row.starts_at_utc).first<{ found: number }>();
    return Boolean(match);
  }
  if (row.schedule_kind !== "offer") return false;
  const ids = offerProductIds(draft);
  const placeholders = ids.map(() => "?").join(", ");
  const match = await db.prepare(`SELECT 1 AS found FROM page_schedules other
    JOIN json_each(other.published_json, '$.productIds') eligible
    WHERE other.page_id = ? AND other.id != ? AND other.schedule_kind = 'offer'
      AND other.state IN ('scheduled','active') AND other.starts_at_utc < ? AND other.ends_at_utc > ?
      AND eligible.value IN (${placeholders}) LIMIT 1`)
    .bind(row.page_id, scheduleId, row.ends_at_utc, row.starts_at_utc, ...ids).first<{ found: number }>();
  return Boolean(match);
}

async function requirePage(db: D1Database, businessId: string, pageId: string): Promise<void> {
  const page = await db.prepare(`SELECT p.id FROM business_pages p JOIN businesses b ON b.id = p.business_id
    WHERE p.id = ? AND p.business_id = ? AND p.deleted_at IS NULL AND p.archived_at IS NULL
      AND b.status = 'active' AND b.archived_at IS NULL`)
    .bind(pageId, businessId).first<{ id: string }>();
  if (!page) throw new DomainError("page_not_found", 404);
}
