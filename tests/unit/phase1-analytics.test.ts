import { describe, expect, it } from "vitest";
import { getDailyAnalytics, recordProfileAction } from "../../workers/phase1-foundation/src/domain/analytics";

describe("aggregate profile analytics", () => {
  it("rejects unknown action names without persisting visitor-level data", async () => {
    await expect(recordProfileAction({} as never, {
      businessId: "b1", action: "card" as never, occurredAt: "2026-01-01T00:00:00Z",
    })).rejects.toMatchObject({ code: "invalid_profile_action", status: 400 });
  });

  it("rejects invalid action timestamps", async () => {
    await expect(recordProfileAction({} as never, {
      businessId: "b1", action: "phone", occurredAt: "not-a-date",
    })).rejects.toMatchObject({ code: "invalid_action_time", status: 400 });
  });

  it("validates UTC-day report ranges", async () => {
    await expect(getDailyAnalytics({} as never, {
      businessId: "b1", fromUtcDay: "2026-02-30", throughUtcDay: "2026-03-01",
    })).rejects.toThrow();
  });
});
