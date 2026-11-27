import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handleOwnerRoute } from "../../workers/phase1-foundation/src/owner-service/routes";
import type { D1Database, D1PreparedStatement, D1Result, Env } from "../../workers/phase1-foundation/src";

const databases: DatabaseSync[] = [];
const businessId = "schedule-route-business";
const pageId = "schedule-route-page";
const identity = { issuer: "https://access.example", subject: "schedule-owner", email: "owner@example.test" };
const expectedRevisions = { draft: 0, page: 0, grant: 0, assignment: 0 };

afterEach(() => {
  vi.useRealTimers();
  for (const database of databases.splice(0)) database.close();
});

describe("owner schedule D1 routes", () => {
  it("creates a private schedule draft, replays its operation, and rejects a changed payload with the same key", async () => {
    const database = seededDatabase();
    const env = environment(database);
    const request = createRequest(scheduleDraft(), "schedule-create-key");

    const created = await route("POST", `/owner/pages/${pageId}/schedules`, env, request);
    const createdBody = await responseBody(created);
    const replay = await route("POST", `/owner/pages/${pageId}/schedules`, env, createRequest(scheduleDraft(), "schedule-create-key"));
    const replayBody = await responseBody(replay);
    const changed = await route("POST", `/owner/pages/${pageId}/schedules`, env, createRequest(scheduleDraft("Changed announcement"), "schedule-create-key"));

    expect(created.status).toBe(201);
    expect(createdBody).toMatchObject({ ok: true, revision: 0, generation: 0, state: "draft", replayed: false });
    expect(replay.status).toBe(200);
    expect(replayBody).toMatchObject({ scheduleId: createdBody.scheduleId, operationId: createdBody.operationId, replayed: true });
    expect(changed.status).toBe(409);
    expect(await responseBody(changed)).toEqual({ error: "idempotency_conflict" });
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM page_schedule_jobs WHERE page_id=?").get(pageId)?.count)).toBe(1);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts WHERE operation='owner.create_schedule_draft'").get()?.count)).toBe(1);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action='owner.schedule_draft_saved'").get()?.count)).toBe(1);
    expect(database.prepare("SELECT published_publication_id FROM business_pages WHERE id=?").get(pageId)?.published_publication_id).toBeNull();
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM page_schedule_work").get()?.count)).toBe(0);
  });

  it("rejects stale owner revisions before writing a schedule or audit receipt", async () => {
    const database = seededDatabase();
    const revisions = { ...expectedRevisions, page: 4 };
    const response = await route("POST", `/owner/pages/${pageId}/schedules`, environment(database),
      createRequest(scheduleDraft(), "stale-schedule-key", revisions));

    expect(response.status).toBe(409);
    expect(await responseBody(response)).toEqual({ error: "revision_conflict" });
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM page_schedule_jobs").get()?.count)).toBe(0);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts").get()?.count)).toBe(0);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action LIKE 'owner.schedule_%'").get()?.count)).toBe(0);
  });

  it("distinguishes daylight-saving gaps from repeated local times", async () => {
    const database = seededDatabase();
    database.prepare("UPDATE business_pages SET owner_timezone='Europe/London' WHERE id=?").run(pageId);
    const gap = await route("POST", `/owner/pages/${pageId}/schedules`, environment(database),
      createRequest({ ...scheduleDraft(), startsLocal: "2026-03-29T01:30" }, "schedule-dst-gap"));
    const fold = await route("POST", `/owner/pages/${pageId}/schedules`, environment(database),
      createRequest({ ...scheduleDraft(), startsLocal: "2026-10-25T01:30" }, "schedule-dst-fold"));

    expect(gap.status).toBe(400);
    expect(await responseBody(gap)).toEqual({ error: "dst_gap" });
    expect(fold.status).toBe(400);
    expect(await responseBody(fold)).toEqual({ error: "dst_ambiguous" });
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM page_schedule_jobs").get()?.count)).toBe(0);
  });

  it("advances the schedule draft revision once and rejects a stale draft mutation without auditing it", async () => {
    const database = seededDatabase();
    const env = environment(database);
    const created = await route("POST", `/owner/pages/${pageId}/schedules`, env, createRequest(scheduleDraft(), "schedule-revision-create"));
    const scheduleId = (await responseBody(created)).scheduleId as string;
    const updated = await route("PUT", `/owner/pages/${pageId}/schedules/${scheduleId}/draft`, env,
      createRequest(scheduleDraft("Revised announcement"), "schedule-revision-update", expectedRevisions, 0, 1));
    const updateBody = await responseBody(updated);
    const stale = await route("PUT", `/owner/pages/${pageId}/schedules/${scheduleId}/draft`, env,
      createRequest(scheduleDraft("Stale announcement"), "schedule-revision-stale", expectedRevisions, 0, 1));

    expect(updated.status).toBe(201);
    expect(updateBody).toMatchObject({ scheduleId, revision: 1, generation: 1, state: "draft", replayed: false });
    expect(stale.status).toBe(409);
    expect(await responseBody(stale)).toEqual({ error: "revision_conflict" });
    expect(Number(database.prepare("SELECT revision FROM page_schedule_drafts WHERE schedule_id=?").get(scheduleId)?.revision)).toBe(1);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts").get()?.count)).toBe(2);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action='owner.schedule_draft_saved'").get()?.count)).toBe(2);
  });

  it("rolls back the job, draft, receipt, and audit together when the D1 mutation batch fails", async () => {
    const database = seededDatabase();
    const env = environment(database, { failAfterStatement: 2 });
    const response = await route("POST", `/owner/pages/${pageId}/schedules`, env, createRequest(scheduleDraft(), "schedule-atomic-key"));

    expect(response.status).toBe(503);
    expect(await responseBody(response)).toEqual({ error: "storage_unavailable" });
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM page_schedule_jobs").get()?.count)).toBe(0);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM page_schedule_drafts").get()?.count)).toBe(0);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts").get()?.count)).toBe(0);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action LIKE 'owner.schedule_%'").get()?.count)).toBe(0);
  });

  it("lists the saved draft without publishing it", async () => {
    const database = seededDatabase();
    const env = environment(database);
    const created = await route("POST", `/owner/pages/${pageId}/schedules`, env, createRequest(scheduleDraft(), "schedule-list-key"));
    const scheduleId = (await responseBody(created)).scheduleId as string;
    const list = await route("GET", `/owner/pages/${pageId}/schedules?businessId=${businessId}`, env);
    const listBody = await responseBody(list);

    expect(list.status).toBe(200);
    expect(listBody).toMatchObject({ ok: true, timezone: "UTC", schedules: [{ id: scheduleId, state: "draft", revision: 0 }] });
    expect(database.prepare("SELECT published_publication_id FROM business_pages WHERE id=?").get(pageId)?.published_publication_id).toBeNull();
  });

  it("accepts a first schedule generation with an immutable page baseline, due work, receipt, and audit", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-20T12:00:00.000Z"));
    const database = seededDatabase();
    const env = environment(database);
    const created = await route("POST", `/owner/pages/${pageId}/schedules`, env, createRequest(scheduleDraft(), "publish-draft-key"));
    const scheduleId = (await responseBody(created)).scheduleId as string;
    const accepted = await route("POST", `/owner/pages/${pageId}/schedules/${scheduleId}/publish`, env,
      createTransitionRequest("publish-key", 0, 1));
    const acceptedBody = await responseBody(accepted);
    expect(accepted.status).toBe(201);
    expect(acceptedBody).toMatchObject({ ok: true, scheduleId, generation: 2, state: "scheduled", candidateId: expect.any(String) });
    const snapshot = database.prepare("SELECT approved_json,accepted_revision,baseline_candidate_id FROM page_schedule_page_generations WHERE page_id=? AND accepted_revision=1")
      .get(pageId) as Record<string, unknown>;
    const approved = JSON.parse(String(snapshot.approved_json));

    expect(snapshot).toMatchObject({ accepted_revision: 1, baseline_candidate_id: acceptedBody.candidateId });
    expect(approved).toMatchObject({ version: 1, businessId, pageId, ownerTimezone: "UTC", acceptedScheduleRevision: 1 });
    expect(approved.schedules).toMatchObject([{ scheduleId, generation: 2, type: "announcement", payload: { title: "Scheduled announcement" } }]);
    expect(database.prepare("SELECT generation,state,payload_json FROM page_schedule_jobs WHERE id=?").get(scheduleId))
      .toMatchObject({ generation: 2, state: "scheduled", payload_json: JSON.stringify({ title: "Scheduled announcement" }) });
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM page_schedule_work WHERE schedule_id=? AND generation=2 AND accepted_schedule_revision=1").get(scheduleId)?.count)).toBe(2);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_publication_intents").get()?.count)).toBe(1);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts WHERE operation='owner.publish_schedule'").get()?.count)).toBe(1);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action='owner.schedule_accepted'").get()?.count)).toBe(1);
    expect(database.prepare("SELECT published_publication_id FROM business_pages WHERE id=?").get(pageId)?.published_publication_id).toBeNull();
  });

  it("replays an accepted publish and exposes its next boundary before candidate generation", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-20T12:00:00.000Z"));
    const database = seededDatabase();
    const env = environment(database);
    const path = `/owner/pages/${pageId}/schedules`;
    const created = await route("POST", path, env, createRequest(scheduleDraft(), "scheduled-publish-create"));
    const { scheduleId } = await responseBody(created);
    const request = createTransitionRequest("scheduled-publish-once", 0, 1);
    const accepted = await route("POST", `${path}/${scheduleId}/publish`, env, request);
    const { operationId } = await responseBody(accepted);
    const replay = await route("POST", `${path}/${scheduleId}/publish`, env, request);

    expect(accepted.status).toBe(201);
    expect(replay.status).toBe(200);
    expect(await responseBody(replay)).toMatchObject({ operationId, generation: 2, replayed: true });
    const list = await route("GET", `${path}?businessId=${businessId}`, env);
    expect(await responseBody(list)).toMatchObject({
      schedules: [{ id: scheduleId, nextTransitionUtc: "2026-11-21T10:00:00.000Z" }],
    });
  });

  it("queues immediate work for a live interval and for its cancellation", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const now = "2026-11-21T10:15:00.000Z";
    vi.setSystemTime(new Date(now));
    const database = seededDatabase();
    const env = environment(database);
    const path = `/owner/pages/${pageId}/schedules`;
    const created = await route("POST", path, env, createRequest(scheduleDraft(), "active-interval-create"));
    const { scheduleId } = await responseBody(created);
    const publish = await route("POST", `${path}/${scheduleId}/publish`, env,
      createTransitionRequest("active-interval-publish", 0, 1));
    const dueWork = database.prepare("SELECT transition,due_at_utc FROM page_schedule_work WHERE schedule_id=? AND generation=? ORDER BY due_at_utc");

    expect(publish.status).toBe(201);
    expect(dueWork.all(String(scheduleId), 2)).toEqual([
      { transition: "start", due_at_utc: now },
      { transition: "end", due_at_utc: "2026-11-21T11:00:00.000Z" },
    ]);
    const cancel = await route("POST", `${path}/${scheduleId}/cancel`, env,
      createTransitionRequest("active-interval-cancel", 0, 2));
    expect(cancel.status).toBe(201);
    expect(dueWork.all(String(scheduleId), 3)).toEqual([{ transition: "cancel", due_at_utc: now }]);
  });
});

function scheduleDraft(title = "Scheduled announcement") {
  return {
    type: "announcement",
    allDay: false,
    startsLocal: "2026-11-21T10:00",
    endsLocal: "2026-11-21T11:00",
    payload: { title },
  };
}

function createRequest(
  schedule: ReturnType<typeof scheduleDraft>,
  idempotencyKey: string,
  revisions = expectedRevisions,
  expectedScheduleRevision = 0,
  expectedGeneration = 0,
): RequestInit {
  return {
    headers: { "content-type": "application/json", "idempotency-key": idempotencyKey },
    body: JSON.stringify({ businessId, expectedRevisions: revisions, expectedScheduleRevision, expectedGeneration, schedule }),
  };
}

function createTransitionRequest(idempotencyKey: string, expectedScheduleRevision: number, expectedGeneration: number): RequestInit {
  return {
    headers: { "content-type": "application/json", "idempotency-key": idempotencyKey },
    body: JSON.stringify({ businessId, expectedRevisions, expectedScheduleRevision, expectedGeneration }),
  };
}

function seededDatabase(): DatabaseSync {
  const database = new DatabaseSync(":memory:", { enableForeignKeyConstraints: true });
  databases.push(database);
  const migrations = [
    "0001_phase1_core_schema.sql", "0002_permanent_slug_aliases.sql", "0003_approved_page_publication_contracts.sql",
    "0004_admin_staff_capabilities.sql", "0005_phase2_profile_feature_sections.sql", "0006_card_batch_codes.sql",
    "0007_publication_candidates.sql", "0008_phase4_5_owner_service.sql", "0009_replacement_media_deletions.sql",
    "0010_pages_target_lease_backup_prune_outbox.sql", "0011_pages_target_phase_claims.sql",
    "0012_compensation_phase_claims.sql", "0013_schedule_work_claims.sql",
    "0014_page_schedule_generations.sql", "0015_catalog_product_images.sql", "0016_catalog_payload_staging.sql",
    "0017_catalog_private_payload_staging.sql", "0018_media_page_scope.sql", "0019_profile_palette.sql",
  ];
  for (const migration of migrations) database.exec(readFileSync(`infra/cloudflare/d1/migrations/${migration}`, "utf8"));
  database.prepare("INSERT INTO businesses (id,name,category,status,created_at,updated_at) VALUES (?, 'Fixture','services','active','now','now')").run(businessId);
  database.prepare("INSERT INTO business_pages (id,business_id,page_type,template,owner_timezone,created_at,updated_at) VALUES (?,?,'main','professional','UTC','now','now')")
    .run(pageId, businessId);
  database.prepare("INSERT INTO owner_identities (id,issuer,subject,email,email_key,created_at,updated_at) VALUES ('schedule-owner-identity',?,?, 'owner@example.test','owner@example.test','now','now')")
    .run(identity.issuer, identity.subject);
  database.prepare("INSERT INTO owner_memberships (id,business_id,identity_id,role,created_at,updated_at) VALUES ('schedule-owner-membership',?,'schedule-owner-identity','owner','now','now')")
    .run(businessId);
  database.prepare("INSERT INTO owner_service_settings (business_id,enabled,updated_by_subject,updated_at) VALUES (?,1,'admin','now')").run(businessId);
  database.prepare("INSERT INTO owner_page_drafts (page_id,business_id,updated_by_subject,updated_at) VALUES (?,?,'schedule-owner','now')").run(pageId, businessId);
  database.prepare("INSERT INTO page_assignment_revisions (page_id,business_id,updated_by_subject,updated_at) VALUES (?,?,'admin','now')").run(pageId, businessId);
  database.prepare("INSERT INTO page_module_assignments (business_id,page_id,module_id,assigned,updated_by_subject,updated_at) VALUES (?,?,'announcements',1,'admin','now')")
    .run(businessId, pageId);
  return database;
}

function environment(database: DatabaseSync, options: { failAfterStatement?: number } = {}): Env {
  return {
    APP_ENV: "development",
    NEXTAP_DB: sqliteD1(database, options),
  } as unknown as Env;
}

function route(method: string, path: string, env: Env, init: RequestInit = {}): Promise<Response> {
  return handleOwnerRoute(new Request(`https://owner.example.test${path}`, { ...init, method }), env as never, async () => identity)
    .then((response) => {
      if (!response) throw new Error(`Owner route did not handle ${path}`);
      return response;
    });
}

async function responseBody(response: Response): Promise<Record<string, unknown>> {
  return await response.json() as Record<string, unknown>;
}

function sqliteD1(database: DatabaseSync, options: { failAfterStatement?: number } = {}): D1Database {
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
  return {
    prepare,
      batch: async <T>(statements: D1PreparedStatement[]) => {
      database.exec("BEGIN");
      let currentIndex = -1;
      try {
        const results: D1Result<T>[] = [];
        for (const [index, statement] of statements.entries()) {
          currentIndex = index;
          results.push(await statement.run<T>());
          if (options.failAfterStatement === index + 1) throw new Error("synthetic_batch_failure");
        }
        database.exec("COMMIT");
        return results;
      } catch (error) {
        if (!options.failAfterStatement) console.error("schedule_route_batch_fixture_error", currentIndex, error);
        database.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

function meta() {
  return { changes: 0, duration: 0, last_row_id: 0, rows_read: 0, rows_written: 0 };
}
