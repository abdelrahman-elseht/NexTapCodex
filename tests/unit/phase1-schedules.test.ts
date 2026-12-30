import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPlatformProxy } from "wrangler";
import type { PlatformProxy } from "wrangler";
import type { D1Database } from "@cloudflare/workers-types";
import { cancelSchedule, createScheduleJob, listSchedules, saveScheduleDraft } from "../../workers/phase1-foundation/src/domain/schedules";

let platform: PlatformProxy<{ DB: D1Database }>;
let db: D1Database;

async function applyMigration(path: string): Promise<void> {
  const sql = await readFile(path, "utf8");
  for (const statement of sql.split(";").map((part) => part.trim()).filter(Boolean)) await db.prepare(statement).run();
}

const draftInput = (overrides: Record<string, unknown> = {}) => ({
  businessId: "b1", pageId: "pg1", actorId: "staff1", id: "schedule1", kind: "weekly_hours" as const,
  expectedRevision: 0, expectedGeneration: 0, timezone: "UTC", allDay: false, draft: [],
  updatedAt: "2026-01-01T00:00:00.000Z", idempotencyKey: "draft-key", ...overrides,
});

beforeAll(async () => {
  platform = await getPlatformProxy({ persist: false, remoteBindings: false });
  db = platform.env.DB;
  await applyMigration("infra/cloudflare/d1/migrations/0001_local_phase1_foundation.sql");
  await applyMigration("infra/cloudflare/d1/migrations/0002_local_phase1_domain_contracts.sql");
  await applyMigration("infra/cloudflare/d1/migrations/0003_local_business_revision.sql");
  await applyMigration("infra/cloudflare/d1/migrations/0005_business_plan_entitlements.sql");
  await applyMigration("infra/cloudflare/d1/migrations/0014_staff_lifecycle.sql");
  await db.prepare(`INSERT INTO businesses (id,name,status,plan_tier,created_at,updated_at)
    VALUES ('b1','Business','active','T2','2026-01-01','2026-01-01')`).run();
  await db.prepare(`INSERT INTO business_pages (id,business_id,page_kind,title,slug,language,template_id,created_at,updated_at)
    VALUES ('pg1','b1','main','Business','business','en','profile-default','2026-01-01','2026-01-01')`).run();
});

afterAll(async () => { await platform?.dispose(); });

const input = (overrides: Record<string, unknown> = {}) => ({
  businessId: "b1", pageId: "pg1", actorId: "staff1", expectedGeneration: 0, jobId: "job1",
  timezone: "Africa/Cairo", startsAt: "2026-04-24T00:00:00+03:00", endsAt: "2026-04-24T01:00:00+03:00",
  payload: { state: "unavailable" }, createdAt: "2026-01-01T00:00:00Z", idempotencyKey: "key1", ...overrides,
});

describe("schedule job domain", () => {
  it("rejects an unknown timezone before database access", async () => {
    await expect(createScheduleJob({} as never, input({ timezone: "Mars/Olympus" })))
      .rejects.toMatchObject({ code: "invalid_timezone", status: 400 });
  });

  it("requires explicit timezone offsets in schedule instants", async () => {
    await expect(createScheduleJob({} as never, input({ startsAt: "2026-04-24T00:00:00" })))
      .rejects.toMatchObject({ code: "invalid_schedule_interval", status: 400 });
  });

  it("rejects empty or reversed intervals", async () => {
    await expect(createScheduleJob({} as never, input({ endsAt: "2026-04-24T00:00:00+03:00" })))
      .rejects.toMatchObject({ code: "invalid_schedule_interval", status: 400 });
  });
});

describe("schedule lifecycle writes against local D1", () => {
  it("rejects invalid offer discounts and badges as invalid_offer", async () => {
    const offer = (draft: unknown) => saveScheduleDraft(db, draftInput({ kind: "offer", startsAtUtc: "2026-08-01T09:00:00Z",
      endsAtUtc: "2026-08-01T10:00:00Z", draft, id: "invalid-offer", idempotencyKey: crypto.randomUUID() }));
    await expect(offer({ productIds: ["p"], discount: { type: "percent", value: 91 } }))
      .rejects.toMatchObject({ code: "invalid_offer", status: 400 });
    await expect(offer({ productIds: ["p"], discount: { type: "fixed", value: 1 }, badge: "sale" }))
      .rejects.toMatchObject({ code: "invalid_offer", status: 400 });
  });

  it("does not record a receipt or success audit for a concurrent draft-save loser", async () => {
    const first = draftInput({ draft: [{ weekday: 1, startMinute: 100, endMinute: 200, allDay: false }], idempotencyKey: "race-first", updatedAt: "2026-02-01" });
    const second = draftInput({ draft: [{ weekday: 2, startMinute: 300, endMinute: 400, allDay: false }], idempotencyKey: "race-second", updatedAt: "2026-02-02" });
    const outcomes = await Promise.allSettled([saveScheduleDraft(db, first), saveScheduleDraft(db, second)]);
    expect(outcomes.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(outcomes.filter((result) => result.status === "rejected")).toHaveLength(1);
    const receipts = await db.prepare("SELECT idempotency_key FROM operation_receipts WHERE operation_id = 'schedule.save' AND idempotency_key IN ('race-first','race-second')").all<{ idempotency_key: string }>();
    expect(receipts.results).toHaveLength(1);
    const winnerKey = receipts.results?.[0]?.idempotency_key;
    expect(winnerKey).toBeTruthy();
    const loserKey = winnerKey === "race-first" ? "race-second" : "race-first";
    await expect(saveScheduleDraft(db, { ...first, idempotencyKey: loserKey })).rejects.toMatchObject({ code: "revision_conflict" });
    const audit = await db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE operation = 'schedule.save' AND entity_id = 'schedule1'").first<{ count: number }>();
    expect(audit?.count).toBe(1);
  });

  it("rejects archived pages and businesses from owner schedule access", async () => {
    await db.prepare("UPDATE business_pages SET archived_at = '2026-03-01' WHERE id = 'pg1'").run();
    await expect(listSchedules(db, { businessId: "b1", pageId: "pg1" })).rejects.toMatchObject({ code: "page_not_found", status: 404 });
    await db.prepare("UPDATE business_pages SET archived_at = NULL WHERE id = 'pg1'").run();
    await db.prepare("UPDATE businesses SET archived_at = '2026-03-02' WHERE id = 'b1'").run();
    await expect(listSchedules(db, { businessId: "b1", pageId: "pg1" })).rejects.toMatchObject({ code: "page_not_found", status: 404 });
    await db.prepare("UPDATE businesses SET archived_at = NULL WHERE id = 'b1'").run();
  });

  it("records an actor-attributed success audit when cancellation applies", async () => {
    await saveScheduleDraft(db, draftInput({ id: "cancel-me", idempotencyKey: "cancel-draft" }));
    await cancelSchedule(db, { businessId: "b1", pageId: "pg1", actorId: "staff1", id: "cancel-me",
      expectedRevision: 1, expectedGeneration: 1, cancelledAt: "2026-04-01T00:00:00Z", idempotencyKey: "cancel-key" });
    const event = await db.prepare("SELECT actor_id, operation, outcome FROM audit_events WHERE operation = 'schedule.cancel' AND entity_id = 'cancel-me'")
      .first<{ actor_id: string; operation: string; outcome: string }>();
    expect(event).toEqual({ actor_id: "staff1", operation: "schedule.cancel", outcome: "succeeded" });
  });
});
