import { describe, expect, it } from "vitest";
import { createScheduleJob } from "../../workers/phase1-foundation/src/domain/schedules";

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
