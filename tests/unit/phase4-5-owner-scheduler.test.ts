import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { assessScheduleBackpressure, handleScheduledTick, runScheduleTick } from "../../workers/owner-service/scheduler";
import type { D1Database, D1PreparedStatement, D1Result } from "../../workers/phase1-foundation/src";

const databases: DatabaseSync[] = [];
const businessId = "schedule-business";
const pageId = "schedule-page";
const now = "2026-11-20T12:00:00.000Z";

afterEach(() => {
  vi.restoreAllMocks();
  for (const database of databases.splice(0)) database.close();
});

describe("owner schedule runtime", () => {
  it("claims work due at the UTC tick once and keeps future work pending", async () => {
    const database = seededDatabase();
    insertSchedule(database, { id: "due", generation: 1, state: "scheduled" });
    insertWork(database, { id: "due-work", scheduleId: "due", generation: 1, dueAt: now, operationId: "schedule-op-due" });
    insertSchedule(database, { id: "future", generation: 1, state: "scheduled" });
    insertWork(database, { id: "future-work", scheduleId: "future", generation: 1, dueAt: "2026-11-20T12:01:00.000Z", operationId: "schedule-op-future" });
    const executions: string[] = [];

    const result = await runScheduleTick({
      db: sqliteD1(database),
      now: () => new Date(now),
      createId: idSequence("worker", "claim"),
      executor: executor({ async execute({ work }) { executions.push(work.operationId); return { status: "delivered" }; } }),
    });

    expect(result).toMatchObject({ claimed: 1, delivered: 1, retried: 0, deferred: 0 });
    expect(executions).toEqual(["schedule-op-due"]);
    expect(workState(database, "due-work")).toBe("complete");
    expect(workState(database, "future-work")).toBe("pending");
  });

  it("coalesces elapsed transitions to the latest due boundary and never runs obsolete generations", async () => {
    const database = seededDatabase();
    insertSchedule(database, { id: "elapsed", generation: 1, state: "live" });
    insertWork(database, { id: "old-start", scheduleId: "elapsed", generation: 1, dueAt: "2026-11-20T11:58:00.000Z", operationId: "old-operation", transition: "start" });
    insertWork(database, { id: "current-end", scheduleId: "elapsed", generation: 1, dueAt: "2026-11-20T11:59:00.000Z", operationId: "current-operation", transition: "end" });
    insertSchedule(database, { id: "edited", generation: 2, state: "scheduled" });
    insertWork(database, { id: "stale-generation", scheduleId: "edited", generation: 1, dueAt: "2026-11-20T11:59:00.000Z", operationId: "stale-operation" });
    const executions: string[] = [];

    await runScheduleTick({
      db: sqliteD1(database),
      now: () => new Date(now),
      createId: idSequence("worker", "claim"),
      executor: executor({ async execute({ work }) { executions.push(work.operationId); return { status: "delivered" }; } }),
    });

    expect(workState(database, "old-start")).toBe("stale");
    expect(workState(database, "current-end")).toBe("complete");
    expect(workState(database, "stale-generation")).toBe("stale");
    expect(executions).toEqual(["current-operation"]);
  });

  it("retries failed publication with the same operation identity and retains the active publication", async () => {
    const database = seededDatabase();
    seedActivePublication(database);
    insertSchedule(database, { id: "announcement", generation: 1, state: "scheduled" });
    insertWork(database, { id: "announcement-work", scheduleId: "announcement", generation: 1, dueAt: now, operationId: "stable-operation" });
    const seenOperations: string[] = [];

    const failed = await runScheduleTick({
      db: sqliteD1(database),
      now: () => new Date(now),
      createId: idSequence("worker-1", "claim-1"),
      executor: executor({ async execute({ work }) { seenOperations.push(work.operationId); return { status: "failed", reason: "verification_failed" }; } }),
    });
    const activeAfterFailure = database.prepare("SELECT published_publication_id FROM business_pages WHERE id=?").get(pageId)?.published_publication_id;
    const retry = await runScheduleTick({
      db: sqliteD1(database),
      now: () => new Date("2026-11-20T12:01:00.000Z"),
      createId: idSequence("worker-2", "claim-2"),
      executor: executor({ async execute({ work }) { seenOperations.push(work.operationId); return { status: "delivered" }; } }),
    });

    expect(failed).toMatchObject({ claimed: 1, retried: 1 });
    expect(retry).toMatchObject({ claimed: 1, delivered: 1 });
    expect(seenOperations).toEqual(["stable-operation", "stable-operation"]);
    expect(activeAfterFailure).toBe("previous-publication");
    expect(workState(database, "announcement-work")).toBe("complete");
  });

  it("rejects activation when the schedule generation changes during publication preparation", async () => {
    const database = seededDatabase();
    seedActivePublication(database);
    insertSchedule(database, { id: "racing", generation: 1, state: "scheduled" });
    insertWork(database, { id: "racing-work", scheduleId: "racing", generation: 1, dueAt: now, operationId: "racing-operation" });
    database.prepare(`INSERT INTO publication_candidates
      (id,business_id,page_id,business_revision,page_revision,snapshot_json,status,created_by_subject,created_at)
      VALUES ('candidate-racing-v2', ?, ?, 0, 0, '{}', 'pending_artifacts', 'accepted-actor', 'now')`).run(businessId, pageId);
    let activations = 0;

    const result = await runScheduleTick({
      db: sqliteD1(database),
      now: () => new Date(now),
      createId: idSequence("worker", "claim"),
      executor: executor({
        async execute({ assertLease }) {
          database.prepare("UPDATE page_schedule_jobs SET generation=2 WHERE id='racing'").run();
          database.prepare(`INSERT INTO page_schedule_generations
            (schedule_id,generation,business_id,page_id,owner_timezone,candidate_id,accepted_schedule_revision,approved_json,accepted_at,accepted_by_subject)
            VALUES ('racing',2,? ,?,'UTC','candidate-racing-v2',1,'{}','now','accepted-actor')`).run(businessId, pageId);
          if (await assertLease()) activations += 1;
          return { status: "delivered" };
        },
      }),
    });

    expect(result).toMatchObject({ claimed: 1, delivered: 0, deferred: 1 });
    expect(activations).toBe(0);
    expect(workState(database, "racing-work")).toBe("claimed");
    expect(database.prepare("SELECT published_publication_id FROM business_pages WHERE id=?").get(pageId)?.published_publication_id)
      .toBe("previous-publication");
  });

  it("reclaims an expired D1 lease and refuses a result after its claim token is fenced", async () => {
    const database = seededDatabase();
    insertSchedule(database, { id: "leased", generation: 1, state: "scheduled" });
    insertWork(database, {
      id: "leased-work", scheduleId: "leased", generation: 1, dueAt: now, operationId: "leased-operation",
      state: "claimed", leaseOwner: "dead-worker", leaseToken: "old-token", leaseExpires: "2026-11-20T11:59:00.000Z", attempts: 1,
    });
    let observedToken = "";
    const result = await runScheduleTick({
      db: sqliteD1(database),
      now: () => new Date(now),
      createId: idSequence("new-worker", "new-token"),
      executor: executor({
        async execute({ lease }) {
          observedToken = lease.token;
          database.prepare("UPDATE page_schedule_work SET claim_token='replacement-token' WHERE id='leased-work'").run();
          return { status: "delivered" };
        },
      }),
    });

    expect(result).toMatchObject({ claimed: 1, delivered: 0, deferred: 1 });
    expect(observedToken).toBe("new-token");
    expect(workState(database, "leased-work")).toBe("claimed");
    expect(database.prepare("SELECT claim_token FROM page_schedule_work WHERE id='leased-work'").get()?.claim_token).toBe("replacement-token");
  });

  it("uses the cron timestamp for eligibility and the advancing clock for claim expiry", async () => {
    const database = seededDatabase();
    insertSchedule(database, { id: "advancing-clock", generation: 1, state: "scheduled" });
    insertWork(database, { id: "advancing-work", scheduleId: "advancing-clock", generation: 1, dueAt: now, operationId: "advancing-operation" });
    let clock = new Date(now);
    const result = await runScheduleTick({
      db: sqliteD1(database),
      tickAt: new Date(now),
      now: () => clock,
      createId: idSequence("clock-worker", "clock-token"),
      leaseDurationMs: 1000,
      executor: executor({
        async execute() {
          clock = new Date("2026-11-20T12:00:02.000Z");
          return { status: "delivered" };
        },
      }),
    });

    expect(result).toMatchObject({ claimed: 1, delivered: 0, deferred: 1 });
    expect(workState(database, "advancing-work")).toBe("claimed");
  });

  it("continues accepted work after actor revocation and service disable", async () => {
    const database = seededDatabase();
    database.prepare("INSERT INTO owner_identities (id,issuer,subject,email,email_key,created_at,updated_at) VALUES ('owner','issuer','actor','actor@example.test','actor@example.test','now','now')").run();
    database.prepare("INSERT INTO owner_memberships (id,business_id,identity_id,role,active,created_at,updated_at) VALUES ('membership',?,'owner','owner',0,'now','now')").run(businessId);
    database.prepare("UPDATE owner_service_settings SET enabled=0 WHERE business_id=?").run(businessId);
    insertSchedule(database, { id: "accepted", generation: 1, state: "scheduled" });
    insertWork(database, { id: "accepted-work", scheduleId: "accepted", generation: 1, dueAt: now, operationId: "accepted-operation" });
    let calls = 0;

    const result = await runScheduleTick({
      db: sqliteD1(database),
      now: () => new Date(now),
      createId: idSequence("worker", "claim"),
      executor: executor({ async execute() { calls += 1; return { status: "delivered" }; } }),
    });

    expect(result.delivered).toBe(1);
    expect(calls).toBe(1);
    expect(workState(database, "accepted-work")).toBe("complete");
  });

  it("backpressures acceptance when due work cannot meet the ordinary freshness deadline", async () => {
    const database = seededDatabase();
    insertSchedule(database, { id: "backlog", generation: 1, state: "scheduled" });
    for (let index = 0; index < 41; index += 1) {
      const dueAt = new Date(Date.parse(now) - (index + 1) * 60_000).toISOString();
      insertWork(database, { id: `backlog-${index}`, scheduleId: "backlog", generation: 1, dueAt, operationId: `backlog-operation-${index}` });
    }

    await expect(assessScheduleBackpressure(sqliteD1(database), now)).resolves.toEqual({ accepted: false, dueBacklog: 41, estimatedWaitMinutes: 5 });
    await expect(assessScheduleBackpressure(sqliteD1(database), now, { deadlineMinutes: 6 }))
      .resolves.toEqual({ accepted: true, dueBacklog: 41, estimatedWaitMinutes: 5 });
  });

  it("logs accepted work that exceeds its transition freshness deadline", async () => {
    const database = seededDatabase();
    const overdue = [
      { id: "ordinary-overdue", priority: "normal", dueAt: "2026-11-20T11:54:00.000Z" },
      { id: "deactivation-overdue", priority: "deactivation", dueAt: "2026-11-20T11:56:00.000Z" },
      { id: "takedown-overdue", priority: "takedown", dueAt: "2026-11-20T11:58:00.000Z" },
      { id: "ordinary-deadline", priority: "normal", dueAt: "2026-11-20T11:55:00.000Z" },
    ] as const;
    overdue.forEach((work) => {
      insertSchedule(database, { id: work.id, generation: 1, state: "scheduled" });
      insertWork(database, { id: `${work.id}-work`, scheduleId: work.id, generation: 1, dueAt: work.dueAt, operationId: `${work.id}-operation` });
      database.prepare("UPDATE page_schedule_work SET priority=? WHERE id=?").run(work.priority, `${work.id}-work`);
    });
    const alert = vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await runScheduleTick({
      db: sqliteD1(database),
      now: () => new Date("2026-11-20T12:00:00.000Z"),
      createId: idSequence("worker", "claim"),
      executor: executor({ async execute() { return { status: "delivered" }; } }),
    });

    expect(result).toMatchObject({ claimed: 4, delivered: 4 });
    expect(alert.mock.calls.map(([event, detail]) => [event, detail])).toEqual([
      ["schedule_work_overdue", expect.objectContaining({ operationId: "takedown-overdue-operation", priority: "takedown", deadlineMs: 60_000 })],
      ["schedule_work_overdue", expect.objectContaining({ operationId: "deactivation-overdue-operation", priority: "deactivation", deadlineMs: 180_000 })],
      ["schedule_work_overdue", expect.objectContaining({ operationId: "ordinary-overdue-operation", priority: "normal", deadlineMs: 300_000 })],
    ]);
  });

  it("measures overdue status after a slow publication attempt", async () => {
    const database = seededDatabase();
    insertSchedule(database, { id: "slow-publication", generation: 1, state: "scheduled" });
    insertWork(database, { id: "slow-publication-work", scheduleId: "slow-publication", generation: 1, dueAt: now, operationId: "slow-publication-operation" });
    let clock = new Date(now);
    const alert = vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await runScheduleTick({
      db: sqliteD1(database),
      tickAt: new Date(now),
      now: () => clock,
      createId: idSequence("worker", "claim"),
      leaseDurationMs: 600_000,
      executor: executor({ async execute() {
        clock = new Date("2026-11-20T12:06:00.000Z");
        return { status: "delivered" };
      } }),
    });

    expect(result).toMatchObject({ claimed: 1, delivered: 1 });
    expect(alert).toHaveBeenCalledWith("schedule_work_overdue", expect.objectContaining({
      operationId: "slow-publication-operation",
      elapsedMs: 360_000,
      deadlineMs: 300_000,
    }));
    expect(result.overdue).toBe(1);
  });

  it("reports a retryable work failure to the Cron check-in and does not suppress retry state", async () => {
    const database = seededDatabase();
    insertSchedule(database, { id: "sentry-retry", generation: 1, state: "scheduled" });
    insertWork(database, { id: "sentry-retry-work", scheduleId: "sentry-retry", generation: 1, dueAt: now, operationId: "sentry-retry-operation" });
    const report = { start: vi.fn(async () => "check-in"), finish: vi.fn(async () => {}) };
    let noRetryCalled = false;

    await handleScheduledTick({
      db: sqliteD1(database),
      now: () => new Date(now),
      tickAt: new Date(now),
      createId: idSequence("worker", "claim"),
      checkInReporter: report,
      executor: executor({ async execute() { return { status: "failed", reason: "transient" }; } }),
    }, { cron: "* * * * *", scheduledTime: Date.parse(now), noRetry() { noRetryCalled = true; } });

    expect(report.start).toHaveBeenCalledOnce();
    expect(report.finish).toHaveBeenCalledWith(expect.objectContaining({ checkInId: "check-in", status: "error" }));
    expect(noRetryCalled).toBe(true);
    expect(workState(database, "sentry-retry-work")).toBe("pending");
  });

  it("reports scheduler exceptions to the Cron check-in and lets the runtime retry", async () => {
    const database = seededDatabase();
    const report = { start: vi.fn(async () => "check-in"), finish: vi.fn(async () => {}) };
    const noRetry = vi.fn();
    const db = sqliteD1(database);
    vi.spyOn(db, "prepare").mockImplementationOnce(() => { throw new Error("database unavailable"); });

    await expect(handleScheduledTick({
      db,
      checkInReporter: report,
      executor: executor({ async execute() { return { status: "delivered" }; } }),
      now: () => new Date(now),
    }, { cron: "* * * * *", scheduledTime: Date.parse(now), noRetry })).rejects.toThrow();

    expect(report.finish).toHaveBeenCalledWith(expect.objectContaining({ checkInId: "check-in", status: "error" }));
    expect(noRetry).not.toHaveBeenCalled();
  });

  it("marks a failed work attempt after the freshness deadline as a failed Cron run", async () => {
    const database = seededDatabase();
    insertSchedule(database, { id: "sentry-overdue", generation: 1, state: "scheduled" });
    insertWork(database, { id: "sentry-overdue-work", scheduleId: "sentry-overdue", generation: 1, dueAt: "2026-11-20T11:54:00.000Z", operationId: "sentry-overdue-operation" });
    const report = { start: vi.fn(async () => "check-in"), finish: vi.fn(async () => {}) };

    await handleScheduledTick({
      db: sqliteD1(database),
      now: () => new Date(now),
      tickAt: new Date(now),
      createId: idSequence("worker", "claim"),
      checkInReporter: report,
      executor: executor({ async execute() { return { status: "delivered" }; } }),
    }, { cron: "* * * * *", scheduledTime: Date.parse(now), noRetry() {} });

    expect(report.finish).toHaveBeenCalledWith(expect.objectContaining({ checkInId: "check-in", status: "error" }));
  });
});

function seededDatabase(): DatabaseSync {
  const database = new DatabaseSync(":memory:", { enableForeignKeyConstraints: true });
  databases.push(database);
  const migrations = [
    "0001_phase1_core_schema.sql", "0002_permanent_slug_aliases.sql", "0003_approved_page_publication_contracts.sql",
    "0004_admin_staff_capabilities.sql", "0005_phase2_profile_feature_sections.sql", "0006_card_batch_codes.sql",
    "0007_publication_candidates.sql", "0008_phase4_5_owner_service.sql", "0009_replacement_media_deletions.sql",
    "0010_pages_target_lease_backup_prune_outbox.sql", "0011_pages_target_phase_claims.sql",
    "0012_compensation_phase_claims.sql", "0013_schedule_work_claims.sql", "0014_page_schedule_generations.sql",
  ];
  for (const migration of migrations) database.exec(readFileSync(`infra/cloudflare/d1/migrations/${migration}`, "utf8"));
  database.prepare("INSERT INTO businesses (id,name,category,status,created_at,updated_at) VALUES (?, 'Fixture','services','active','now','now')").run(businessId);
  database.prepare("INSERT INTO business_pages (id,business_id,page_type,template,created_at,updated_at) VALUES (?,?,'main','professional','now','now')").run(pageId, businessId);
  database.prepare("UPDATE business_pages SET owner_timezone='UTC' WHERE id=?").run(pageId);
  database.prepare("INSERT INTO page_schedule_pages(page_id,business_id,accepted_revision,updated_at) VALUES (?,?,1,'now')").run(pageId, businessId);
  database.prepare(`INSERT INTO publication_candidates
    (id,business_id,page_id,business_revision,page_revision,snapshot_json,status,created_by_subject,created_at)
    VALUES ('schedule-candidate', ?, ?, 0, 0, '{}', 'pending_artifacts', 'accepted-actor', 'now')`).run(businessId, pageId);
  database.prepare(`INSERT INTO page_schedule_page_generations
    (page_id,business_id,accepted_revision,owner_timezone,baseline_candidate_id,business_revision,page_revision,
      draft_revision,grant_revision,assignment_revision,approved_json,accepted_by_subject,accepted_at)
    VALUES (?, ?, 1, 'UTC', 'schedule-candidate', 0, 0, 0, 0, 0, '{}', 'accepted-actor', 'now')`)
    .run(pageId, businessId);
  database.prepare("INSERT INTO owner_service_settings (business_id,enabled,updated_by_subject,updated_at) VALUES (?,1,'admin','now')").run(businessId);
  return database;
}

function insertSchedule(database: DatabaseSync, input: { id: string; generation: number; state: string }): void {
  const candidateId = `candidate-${input.id}`;
  database.prepare(`INSERT INTO publication_candidates
    (id,business_id,page_id,business_revision,page_revision,snapshot_json,status,created_by_subject,created_at)
    VALUES (?, ?, ?, 0, 0, '{}', 'pending_artifacts', 'accepted-actor', 'now')`)
    .run(candidateId, businessId, pageId);
  database.prepare(`INSERT INTO page_schedule_jobs
    (id,business_id,page_id,schedule_type,state,generation,timezone,payload_json,created_by_subject,updated_at)
    VALUES (?, ?, ?, 'announcement', ?, ?, 'UTC', '{}', 'accepted-actor', 'now')`)
    .run(input.id, businessId, pageId, input.state, input.generation);
  database.prepare(`INSERT INTO page_schedule_generations
    (schedule_id,generation,business_id,page_id,owner_timezone,candidate_id,accepted_schedule_revision,approved_json,accepted_at,accepted_by_subject)
    VALUES (?, ?, ?, ?, 'UTC', ?, 1, '{}', 'now', 'accepted-actor')`)
    .run(input.id, input.generation, businessId, pageId, candidateId);
}

function insertWork(database: DatabaseSync, input: {
  id: string; scheduleId: string; generation: number; dueAt: string; operationId: string;
  transition?: "start" | "end" | "cancel" | "reconcile"; state?: string; leaseOwner?: string; leaseToken?: string; leaseExpires?: string; attempts?: number;
}): void {
  const isClaimed = input.state === "claimed";
  database.prepare(`INSERT INTO page_schedule_work
    (id,schedule_id,generation,transition,due_at_utc,state,operation_id,attempt_count,created_at,
      candidate_id,accepted_schedule_revision,priority,lease_owner,lease_expires_at,claim_token)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'now', ?, 1, 'normal', ?, ?, ?)`)
    .run(input.id, input.scheduleId, input.generation, input.transition ?? "start", input.dueAt, input.state ?? "pending",
      input.operationId, input.attempts ?? 0, `candidate-${input.scheduleId}`, isClaimed ? input.leaseOwner ?? null : null,
      isClaimed ? input.leaseExpires ?? null : null, isClaimed ? input.leaseToken ?? null : null);
}

function executor(implementation: {
  execute(input: Parameters<import("../../workers/owner-service/scheduler").ScheduleExecutor["execute"]>[0]): ReturnType<import("../../workers/owner-service/scheduler").ScheduleExecutor["execute"]>;
}): import("../../workers/owner-service/scheduler").ScheduleExecutor {
  return {
    async prepareCandidate({ work }) { return work.candidateId ?? `candidate-${work.scheduleId}`; },
    execute: implementation.execute,
  };
}

function seedActivePublication(database: DatabaseSync): void {
  database.prepare(`INSERT INTO page_publications
    (id,page_id,version,snapshot_json,artifact_key,manifest_json,manifest_sha256,published_by_subject,verified_at,created_at)
    VALUES ('previous-publication', ?, 1, '{}', 'artifact/previous', '{}', ?, 'staff', 'now', 'now')`)
    .run(pageId, "a".repeat(64));
  database.prepare("UPDATE business_pages SET published_publication_id='previous-publication', is_active=1 WHERE id=?").run(pageId);
}

function workState(database: DatabaseSync, id: string): string | undefined {
  return database.prepare("SELECT state FROM page_schedule_work WHERE id=?").get(id)?.state as string | undefined;
}

function idSequence(...ids: string[]): () => string {
  let index = 0;
  return () => ids[index++] ?? `generated-${index}`;
}

function sqliteD1(database: DatabaseSync): D1Database {
  const prepare = (sql: string): D1PreparedStatement => {
    let values: unknown[] = [];
    const statement: D1PreparedStatement = {
      bind: (...input) => { values = input; return statement; },
      first: async <T>() => database.prepare(sql).get(...values as never[]) as T | undefined ?? null,
      all: async <T>() => ({ success: true, results: database.prepare(sql).all(...values as never[]) as T[], meta: meta() }),
      run: async <T>() => {
        const result = database.prepare(sql).run(...values as never[]);
        return { success: true, results: [], meta: { ...meta(), changes: Number(result.changes) } } as D1Result<T>;
      },
    };
    return statement;
  };
  return { prepare, batch: async () => { throw new Error("unused_batch"); } };
}

function meta() {
  return { changes: 0, duration: 0, last_row_id: 0, rows_read: 0, rows_written: 0 };
}
