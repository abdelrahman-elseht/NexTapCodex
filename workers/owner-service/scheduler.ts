import type { D1Database } from "../phase1-foundation/src/index";

export const SCHEDULE_WORK_PER_TICK = 10;
export const SCHEDULE_WORK_LEASE_MS = 90_000;
export const SCHEDULE_WORK_MAX_ATTEMPTS = 12;
export const SCHEDULE_WORK_ALERT_ATTEMPT = 3;
const SCHEDULE_WORK_DEADLINE_MS: Record<ScheduleWorkPriority, number> = {
  takedown: 60_000,
  deactivation: 180_000,
  normal: 300_000,
};

export type ScheduleWorkTransition = "start" | "end" | "cancel" | "reconcile";
export type ScheduleWorkPriority = "takedown" | "deactivation" | "normal";

export interface ScheduleWork {
  id: string;
  scheduleId: string;
  generation: number;
  transition: ScheduleWorkTransition;
  dueAtUtc: string;
  operationId: string;
  candidateId: string | null;
  acceptedScheduleRevision: number;
  priority: ScheduleWorkPriority;
  attemptCount: number;
  businessId: string;
  pageId: string;
  ownerTimezone: string;
  scheduleType: "weekly_hours" | "availability_override" | "announcement" | "offer";
  scheduleState: "draft" | "scheduled" | "live" | "ended" | "cancelled";
  approvedJson: string;
}

export interface ScheduleWorkLease {
  owner: string;
  expiresAt: string;
  token: string;
}

export type ScheduleExecutionResult =
  | { status: "delivered" }
  | { status: "pending"; reason?: string }
  | { status: "failed"; reason?: string };

export interface ScheduleExecutor {
  prepareCandidate(input: {
    work: ScheduleWork;
    lease: ScheduleWorkLease;
    now: string;
    assertLease(): Promise<boolean>;
  }): Promise<string>;
  execute(input: {
    work: ScheduleWork;
    lease: ScheduleWorkLease;
    now: string;
    assertLease(): Promise<boolean>;
  }): Promise<ScheduleExecutionResult>;
}

export interface ScheduleRuntimeDependencies {
  db: D1Database;
  executor: ScheduleExecutor;
  checkInReporter?: ScheduleCheckInReporter;
  now?: () => Date;
  tickAt?: Date;
  createId?: () => string;
  maxWorkPerTick?: number;
  leaseDurationMs?: number;
}

export interface ScheduleCheckInReporter {
  start(): Promise<string | null>;
  finish(input: { checkInId: string; status: "ok" | "error"; durationSeconds: number }): Promise<void>;
}

export interface ScheduleTickResult {
  claimed: number;
  delivered: number;
  retried: number;
  stale: number;
  failed: number;
  deferred: number;
  overdue: number;
}

interface DueWorkRow {
  id: string;
  schedule_id: string;
  generation: number;
  transition: ScheduleWorkTransition;
  due_at_utc: string;
  operation_id: string;
  candidate_id: string | null;
  priority: ScheduleWorkPriority;
  attempt_count: number;
  accepted_schedule_revision: number;
  business_id: string;
  page_id: string;
  owner_timezone: string;
  schedule_type: ScheduleWork["scheduleType"];
  schedule_state: ScheduleWork["scheduleState"];
  approved_json: string;
}

const CLAIM_DUE_WORK_SQL = `UPDATE page_schedule_work
  SET state='claimed', lease_owner=?, lease_expires_at=?, claim_token=?,
    attempt_count=attempt_count+1, last_attempt_at=?
  WHERE id=(SELECT w.id FROM page_schedule_work w
    JOIN page_schedule_jobs j ON j.id=w.schedule_id
    JOIN page_schedule_generations g ON g.schedule_id=w.schedule_id
      AND g.generation=w.generation
      AND g.business_id=j.business_id AND g.page_id=j.page_id
    JOIN page_schedule_page_generations pg ON pg.page_id=j.page_id AND pg.business_id=j.business_id
      AND pg.accepted_revision=w.accepted_schedule_revision
    JOIN business_pages p ON p.id=j.page_id AND p.business_id=j.business_id
      AND p.owner_timezone=pg.owner_timezone
    JOIN page_schedule_pages sp ON sp.page_id=pg.page_id AND sp.business_id=pg.business_id
      AND sp.accepted_revision=pg.accepted_revision
    WHERE w.due_at_utc <= ? AND w.attempt_count < ?
      AND w.generation=j.generation
      AND (j.state IN ('scheduled','live') OR (w.transition='cancel' AND j.state='cancelled'))
      AND (w.state IN ('pending','failed') OR (w.state='claimed'
        AND julianday(w.lease_expires_at) <= julianday(?)))
      AND NOT EXISTS (SELECT 1 FROM json_each(?) processed WHERE processed.value=w.id)
    ORDER BY CASE w.priority WHEN 'takedown' THEN 0 WHEN 'deactivation' THEN 1 ELSE 2 END,
      w.due_at_utc, w.id LIMIT 1)
  AND (state IN ('pending','failed') OR (state='claimed' AND julianday(lease_expires_at) <= julianday(?)))
  AND EXISTS (SELECT 1 FROM page_schedule_jobs j WHERE j.id=page_schedule_work.schedule_id
    AND j.generation=page_schedule_work.generation
    AND (j.state IN ('scheduled','live') OR (page_schedule_work.transition='cancel' AND j.state='cancelled')))
  RETURNING id, schedule_id, generation, transition, due_at_utc, operation_id,
    candidate_id, priority, attempt_count, accepted_schedule_revision`;

type ClaimedWorkOutcome = ScheduleExecutionResult | "stale" | "deferred";
type ClaimedScheduleWork = { work: ScheduleWork; lease: ScheduleWorkLease };

export async function runScheduleTick(dependencies: ScheduleRuntimeDependencies): Promise<ScheduleTickResult> {
  const now = currentTime(dependencies);
  const tickAt = dependencies.tickAt?.toISOString() ?? now;
  const owner = newId(dependencies);
  const result: ScheduleTickResult = { claimed: 0, delivered: 0, retried: 0, stale: 0, failed: 0, deferred: 0, overdue: 0 };
  await prepareScheduleQueue(dependencies.db, now, tickAt);
  await runClaimBatch(dependencies, { owner, tickAt, result });
  return result;
}

export async function handleScheduledTick(
  dependencies: ScheduleRuntimeDependencies,
  controller: { cron: string; scheduledTime: number; noRetry(): void },
): Promise<void> {
  const scheduledAt = new Date(controller.scheduledTime);
  const tickNow = Number.isNaN(scheduledAt.getTime())
    ? (dependencies.now ?? (() => new Date()))()
    : scheduledAt;
  const startedAt = Date.now();
  const checkInId = await dependencies.checkInReporter?.start().catch(() => null);
  try {
    const result = await runScheduleTick({ ...dependencies, tickAt: tickNow });
    await finishScheduledCheckIn(dependencies.checkInReporter, checkInId, result, startedAt);
    controller.noRetry();
  } catch (error) {
    if (checkInId) {
      await dependencies.checkInReporter?.finish({
        checkInId,
        status: "error",
        durationSeconds: elapsedSeconds(startedAt),
      }).catch(() => undefined);
    }
    throw error;
  }
}

async function finishScheduledCheckIn(reporter: ScheduleCheckInReporter | undefined, checkInId: string | null | undefined,
  result: ScheduleTickResult, startedAt: number): Promise<void> {
  if (!reporter || !checkInId) return;
  await reporter.finish({
    checkInId,
    status: result.retried > 0 || result.failed > 0 || result.overdue > 0 ? "error" : "ok",
    durationSeconds: elapsedSeconds(startedAt),
  }).catch(() => undefined);
}

function elapsedSeconds(startedAt: number): number {
  return Math.max(0, (Date.now() - startedAt) / 1000);
}

async function prepareScheduleQueue(db: D1Database, now: string, tickAt: string): Promise<void> {
  await expireExhaustedClaims(db, now);
  await staleObsoleteGenerations(db, now);
  await staleUnboundWork(db, now);
  await skipElapsedTransitions(db, now, tickAt);
}

async function runClaimBatch(dependencies: ScheduleRuntimeDependencies, input: {
  owner: string;
  tickAt: string;
  result: ScheduleTickResult;
}): Promise<void> {
  const processedIds = new Set<string>();
  const limit = dependencies.maxWorkPerTick ?? SCHEDULE_WORK_PER_TICK;
  for (let index = 0; index < limit; index += 1) {
    const claim = await claimTickWork(dependencies, input, processedIds);
    if (!claim) return;
    processedIds.add(claim.work.id);
    input.result.claimed += 1;
    await recordClaimedWork(dependencies, claim, input);
  }
}

async function claimTickWork(dependencies: ScheduleRuntimeDependencies, input: {
  owner: string;
  tickAt: string;
}, processedIds: ReadonlySet<string>): Promise<ClaimedScheduleWork | null> {
  const now = currentTime(dependencies);
  const leaseDuration = dependencies.leaseDurationMs ?? SCHEDULE_WORK_LEASE_MS;
  const lease = {
    owner: input.owner,
    token: newId(dependencies),
    now,
    expiresAt: new Date(Date.parse(now) + leaseDuration).toISOString(),
  };
  const work = await claimNextDueWork(dependencies.db, {
    owner: lease.owner,
    token: lease.token,
    now: lease.now,
    tickAt: input.tickAt,
    expiresAt: lease.expiresAt,
    excludedIds: processedIds,
  });
  return work ? { work, lease: { owner: lease.owner, token: lease.token, expiresAt: lease.expiresAt } } : null;
}

async function recordClaimedWork(dependencies: ScheduleRuntimeDependencies, claim: ClaimedScheduleWork, input: {
  owner: string;
  tickAt: string;
  result: ScheduleTickResult;
}): Promise<void> {
  const now = currentTime(dependencies);
  const outcome = await executeClaimedWork(dependencies, claim.work, claim.lease, now);
  if (reportOverdueWork(claim.work, currentTime(dependencies))) input.result.overdue += 1;
  if (outcome === "stale") input.result.stale += 1;
  else if (outcome === "deferred") input.result.deferred += 1;
  else await persistExecutionOutcome(dependencies, claim.work, claim.lease, outcome, input.result);
}

function reportOverdueWork(work: ScheduleWork, now: string): boolean {
  const elapsedMs = Date.parse(now) - Date.parse(work.dueAtUtc);
  const deadlineMs = SCHEDULE_WORK_DEADLINE_MS[work.priority];
  if (!Number.isFinite(elapsedMs) || elapsedMs <= deadlineMs) return false;
  console.warn("schedule_work_overdue", {
    operationId: work.operationId,
    priority: work.priority,
    transition: work.transition,
    dueAtUtc: work.dueAtUtc,
    elapsedMs,
    deadlineMs,
  });
  return true;
}

async function executeClaimedWork(dependencies: ScheduleRuntimeDependencies, work: ScheduleWork,
  lease: ScheduleWorkLease, now: string): Promise<ClaimedWorkOutcome> {
  const assertLease = () => assertWorkLease(dependencies.db, work.id, lease, currentTime(dependencies));
  if (!await assertLease()) return "deferred";
  let candidateId = work.candidateId;
  if (!candidateId) {
    try {
      candidateId = await dependencies.executor.prepareCandidate({ work, lease, now, assertLease });
    } catch (error) {
      return { status: "failed", reason: safeErrorCode(error) };
    }
  }
  if (!await bindTransitionCandidate(dependencies.db, work, lease, candidateId, currentTime(dependencies))) return "deferred";
  const execution = await invokeScheduleExecutor(dependencies, { ...work, candidateId }, lease, now, assertLease);
  return await assertLease() ? execution : "deferred";
}

export async function bindTransitionCandidate(db: D1Database, work: ScheduleWork, lease: ScheduleWorkLease,
  candidateId: string, now: string): Promise<boolean> {
  const update = await db.prepare(`UPDATE page_schedule_work SET candidate_id=?
    WHERE id=? AND schedule_id=? AND generation=? AND accepted_schedule_revision=?
      AND operation_id=? AND state='claimed' AND lease_owner=? AND claim_token=?
      AND julianday(lease_expires_at)>julianday(?)
      AND EXISTS (SELECT 1 FROM page_schedule_generations g
        JOIN page_schedule_page_generations pg ON pg.page_id=g.page_id AND pg.business_id=g.business_id
        JOIN page_schedule_pages p ON p.page_id=pg.page_id AND p.business_id=pg.business_id
          AND p.accepted_revision=pg.accepted_revision
        WHERE g.schedule_id=page_schedule_work.schedule_id AND g.generation=page_schedule_work.generation
          AND pg.accepted_revision=page_schedule_work.accepted_schedule_revision)`)
    .bind(candidateId, work.id, work.scheduleId, work.generation, work.acceptedScheduleRevision,
      work.operationId, lease.owner, lease.token, now).run();
  if (update.success && update.meta.changes === 1) return true;
  const current = await db.prepare(`SELECT candidate_id FROM page_schedule_work
    WHERE id=? AND state='claimed' AND lease_owner=? AND claim_token=? AND julianday(lease_expires_at)>julianday(?)`)
    .bind(work.id, lease.owner, lease.token, now).first<{ candidate_id: string | null }>();
  return current?.candidate_id === candidateId;
}

async function invokeScheduleExecutor(dependencies: ScheduleRuntimeDependencies, work: ScheduleWork,
  lease: ScheduleWorkLease, now: string, assertLease: () => Promise<boolean>): Promise<ScheduleExecutionResult> {
  try {
    return await dependencies.executor.execute({ work, lease, now, assertLease });
  } catch (error) {
    return { status: "failed", reason: safeErrorCode(error) };
  }
}

async function persistExecutionOutcome(dependencies: ScheduleRuntimeDependencies, work: ScheduleWork,
  lease: ScheduleWorkLease, execution: ScheduleExecutionResult, tickResult: ScheduleTickResult): Promise<void> {
  const now = currentTime(dependencies);
  if (execution.status === "delivered") {
    if (await completeWork(dependencies.db, work, lease, now)) tickResult.delivered += 1;
    else tickResult.deferred += 1;
    return;
  }
  const reason = execution.reason ?? (execution.status === "pending" ? "publication_pending" : "publication_failed");
  const persisted = await releaseForRetry(dependencies.db, work, lease, now, reason);
  if (!persisted) tickResult.deferred += 1;
  else recordRetryOutcome(work, execution, tickResult, reason);
}

function recordRetryOutcome(work: ScheduleWork, execution: ScheduleExecutionResult,
  tickResult: ScheduleTickResult, reason: string): void {
  if (work.attemptCount >= SCHEDULE_WORK_MAX_ATTEMPTS) tickResult.failed += 1;
  else tickResult.retried += 1;
  if (execution.status === "failed" && work.attemptCount >= SCHEDULE_WORK_ALERT_ATTEMPT) {
    console.warn("schedule_work_repeated_failure", { operationId: work.operationId, attempts: work.attemptCount, code: reason });
  }
}

export interface ScheduleBackpressure {
  accepted: boolean;
  dueBacklog: number;
  estimatedWaitMinutes: number;
}

export async function assessScheduleBackpressure(db: D1Database, now: string, options?: {
  maxWorkPerTick?: number;
  deadlineMinutes?: number;
}): Promise<ScheduleBackpressure> {
  const maxWork = options?.maxWorkPerTick ?? SCHEDULE_WORK_PER_TICK;
  const deadline = options?.deadlineMinutes ?? 5;
  const row = await db.prepare(`SELECT COUNT(*) AS count FROM page_schedule_work
    WHERE due_at_utc <= ? AND (state IN ('pending', 'failed')
      OR (state = 'claimed' AND julianday(lease_expires_at) <= julianday(?)))`)
    .bind(now, now).first<{ count: number }>();
  const dueBacklog = row?.count ?? 0;
  const estimatedWaitMinutes = Math.ceil(dueBacklog / maxWork);
  return { accepted: estimatedWaitMinutes < deadline, dueBacklog, estimatedWaitMinutes };
}

async function claimNextDueWork(db: D1Database, input: {
  owner: string;
  token: string;
  now: string;
  tickAt: string;
  expiresAt: string;
  excludedIds: ReadonlySet<string>;
}): Promise<ScheduleWork | null> {
  const claimed = await claimDueWorkRow(db, input);
  if (!claimed) return null;
  return loadClaimedScheduleWork(db, claimed);
}

async function claimDueWorkRow(db: D1Database, input: {
  owner: string;
  token: string;
  now: string;
  tickAt: string;
  expiresAt: string;
  excludedIds: ReadonlySet<string>;
}): Promise<Pick<DueWorkRow, "id" | "schedule_id" | "generation" | "transition" | "due_at_utc" | "operation_id" | "candidate_id" | "priority" | "attempt_count" | "accepted_schedule_revision"> | null> {
  return db.prepare(CLAIM_DUE_WORK_SQL)
    .bind(input.owner, input.expiresAt, input.token, input.now, input.tickAt,
      SCHEDULE_WORK_MAX_ATTEMPTS, input.now, JSON.stringify([...input.excludedIds]), input.now)
    .first();
}

async function loadClaimedScheduleWork(db: D1Database, claimed: Pick<DueWorkRow,
  "id" | "schedule_id" | "generation" | "transition" | "due_at_utc" | "operation_id" | "candidate_id" | "priority" | "attempt_count" | "accepted_schedule_revision">): Promise<ScheduleWork | null> {
  const row = await db.prepare(`SELECT j.business_id, j.page_id, pg.owner_timezone,
      j.schedule_type, j.state AS schedule_state, pg.approved_json
    FROM page_schedule_jobs j JOIN page_schedule_generations g
      ON g.schedule_id=j.id AND g.generation=j.generation
        AND g.business_id=j.business_id AND g.page_id=j.page_id
    JOIN page_schedule_page_generations pg
      ON pg.page_id=j.page_id AND pg.business_id=j.business_id AND pg.accepted_revision=?
    JOIN business_pages p ON p.id=j.page_id AND p.business_id=j.business_id
      AND p.owner_timezone=pg.owner_timezone
    JOIN page_schedule_pages sp ON sp.page_id=pg.page_id AND sp.business_id=pg.business_id
      AND sp.accepted_revision=pg.accepted_revision
    WHERE j.id=? AND j.generation=?`)
    .bind(claimed.accepted_schedule_revision, claimed.schedule_id, claimed.generation)
    .first<Pick<DueWorkRow, "business_id" | "page_id" | "owner_timezone" | "schedule_type" | "schedule_state" | "approved_json">>();
  if (!row) return null;
  return mapWork({ ...claimed, ...row });
}

async function assertWorkLease(db: D1Database, id: string, lease: ScheduleWorkLease, now: string): Promise<boolean> {
  const row = await db.prepare(`SELECT 1 AS valid FROM page_schedule_work
    WHERE id=? AND state='claimed' AND lease_owner=? AND claim_token=?
      AND julianday(lease_expires_at)>julianday(?)
      AND EXISTS (SELECT 1 FROM page_schedule_jobs j WHERE j.id=page_schedule_work.schedule_id
        AND j.generation=page_schedule_work.generation
        AND (j.state IN ('scheduled','live') OR (page_schedule_work.transition='cancel' AND j.state='cancelled'))
        AND EXISTS (SELECT 1 FROM page_schedule_pages p WHERE p.page_id=j.page_id
          AND p.business_id=j.business_id AND p.accepted_revision=page_schedule_work.accepted_schedule_revision))`)
    .bind(id, lease.owner, lease.token, now).first<{ valid: number }>();
  return row?.valid === 1;
}

async function completeWork(db: D1Database, work: ScheduleWork, lease: ScheduleWorkLease, now: string): Promise<boolean> {
  const result = await db.prepare(`UPDATE page_schedule_work SET state='complete', completed_at=?,
      lease_owner=NULL, lease_expires_at=NULL, claim_token=NULL
    WHERE id=? AND state='claimed' AND lease_owner=? AND claim_token=? AND generation=?
      AND EXISTS (SELECT 1 FROM page_schedule_jobs j WHERE j.id=page_schedule_work.schedule_id
        AND j.generation=page_schedule_work.generation
        AND (j.state IN ('scheduled','live') OR (page_schedule_work.transition='cancel' AND j.state='cancelled'))
        AND EXISTS (SELECT 1 FROM page_schedule_pages p WHERE p.page_id=j.page_id
          AND p.business_id=j.business_id AND p.accepted_revision=page_schedule_work.accepted_schedule_revision))`)
    .bind(now, work.id, lease.owner, lease.token, work.generation).run();
  return result.success && result.meta.changes === 1;
}

async function releaseForRetry(db: D1Database, work: ScheduleWork, lease: ScheduleWorkLease, now: string, reason: string): Promise<boolean> {
  const terminal = work.attemptCount >= SCHEDULE_WORK_MAX_ATTEMPTS;
  const result = await db.prepare(`UPDATE page_schedule_work SET state=?,
      completed_at=CASE WHEN ? THEN ? ELSE NULL END,
      lease_owner=NULL, lease_expires_at=NULL, claim_token=NULL
    WHERE id=? AND state='claimed' AND lease_owner=? AND claim_token=? AND generation=?
      AND julianday(lease_expires_at)>julianday(?)`)
    .bind(terminal ? "failed" : "pending", terminal ? 1 : 0, now, work.id, lease.owner, lease.token, work.generation, now).run();
  if (result.success && result.meta.changes === 1 && terminal) {
    console.error("schedule_work_terminal_failure", { operationId: work.operationId, code: reason });
  }
  return result.success && result.meta.changes === 1;
}

async function recordWorkFailure(db: D1Database, work: ScheduleWork, lease: ScheduleWorkLease, now: string, reason: string): Promise<boolean> {
  return releaseForRetry(db, work, lease, now, reason);
}

async function markWorkStale(db: D1Database, work: ScheduleWork, lease: ScheduleWorkLease): Promise<boolean> {
  const result = await db.prepare(`UPDATE page_schedule_work SET state='stale', lease_owner=NULL,
      lease_expires_at=NULL, claim_token=NULL
    WHERE id=? AND state='claimed' AND lease_owner=? AND claim_token=? AND generation=?`)
    .bind(work.id, lease.owner, lease.token, work.generation).run();
  return result.success && result.meta.changes === 1;
}

async function expireExhaustedClaims(db: D1Database, now: string): Promise<void> {
  await db.prepare(`UPDATE page_schedule_work SET state='failed', lease_owner=NULL,
      lease_expires_at=NULL, claim_token=NULL, completed_at=?
    WHERE state='claimed' AND attempt_count >= ? AND julianday(lease_expires_at) <= julianday(?)`)
    .bind(now, SCHEDULE_WORK_MAX_ATTEMPTS, now).run();
}

async function skipElapsedTransitions(db: D1Database, now: string, tickAt: string): Promise<void> {
  await db.prepare(`UPDATE page_schedule_work AS old SET state='stale', lease_owner=NULL,
      lease_expires_at=NULL, claim_token=NULL
    WHERE (old.state IN ('pending','failed') OR (old.state='claimed'
        AND julianday(old.lease_expires_at) <= julianday(?))) AND old.due_at_utc <= ?
      AND EXISTS (SELECT 1 FROM page_schedule_jobs current
        WHERE current.id=old.schedule_id AND current.generation=old.generation
          AND current.state IN ('scheduled','live'))
      AND EXISTS (SELECT 1 FROM page_schedule_work newer
        WHERE newer.schedule_id=old.schedule_id AND newer.generation=old.generation
          AND newer.due_at_utc <= ? AND newer.due_at_utc > old.due_at_utc
          AND newer.state IN ('pending','failed','claimed'))`)
    .bind(now, tickAt, tickAt).run();
}

async function staleObsoleteGenerations(db: D1Database, now: string): Promise<void> {
  await db.prepare(`UPDATE page_schedule_work SET state='stale', lease_owner=NULL,
      lease_expires_at=NULL, claim_token=NULL
    WHERE (state IN ('pending','failed') OR (state='claimed' AND julianday(lease_expires_at)<=julianday(?)))
      AND EXISTS (SELECT 1 FROM page_schedule_jobs j
      WHERE j.id=page_schedule_work.schedule_id AND j.generation<>page_schedule_work.generation)`)
    .bind(now).run();
}

async function staleUnboundWork(db: D1Database, now: string): Promise<void> {
  await db.prepare(`UPDATE page_schedule_work SET state='stale', lease_owner=NULL,
      lease_expires_at=NULL, claim_token=NULL
    WHERE (state IN ('pending','failed') OR (state='claimed' AND julianday(lease_expires_at)<=julianday(?)))
      AND NOT EXISTS (
      SELECT 1 FROM page_schedule_generations g JOIN page_schedule_jobs j
          ON j.id=g.schedule_id AND j.generation=g.generation AND j.business_id=g.business_id AND j.page_id=g.page_id
      JOIN page_schedule_page_generations pg ON pg.page_id=g.page_id AND pg.business_id=g.business_id
        AND pg.accepted_revision=page_schedule_work.accepted_schedule_revision
      JOIN business_pages p ON p.id=g.page_id AND p.business_id=g.business_id
        AND p.owner_timezone=pg.owner_timezone
      JOIN page_schedule_pages sp ON sp.page_id=pg.page_id AND sp.business_id=pg.business_id
        AND sp.accepted_revision=pg.accepted_revision
      WHERE g.schedule_id=page_schedule_work.schedule_id AND g.generation=page_schedule_work.generation
        )`)
    .bind(now).run();
}

function mapWork(row: DueWorkRow): ScheduleWork {
  return {
    id: row.id,
    scheduleId: row.schedule_id,
    generation: row.generation,
    transition: row.transition,
    dueAtUtc: row.due_at_utc,
    operationId: row.operation_id,
    candidateId: row.candidate_id,
    priority: row.priority,
    attemptCount: row.attempt_count,
    acceptedScheduleRevision: row.accepted_schedule_revision,
    businessId: row.business_id,
    pageId: row.page_id,
    ownerTimezone: row.owner_timezone,
    scheduleType: row.schedule_type,
    scheduleState: row.schedule_state,
    approvedJson: row.approved_json,
  };
}

function safeErrorCode(error: unknown): string {
  if (error instanceof Error && /^[a-z0-9_]{1,60}$/i.test(error.message)) return error.message;
  return "scheduled_transition_failed";
}

function currentTime(dependencies: ScheduleRuntimeDependencies): string {
  return (dependencies.now ?? (() => new Date()))().toISOString();
}

function newId(dependencies: ScheduleRuntimeDependencies): string {
  return dependencies.createId ? dependencies.createId() : crypto.randomUUID();
}
