import { describe, expect, it } from "vitest";
import { scheduleIsClosed, scheduleKindLabel, scheduleSaveProblem, scheduleStateLabel, scheduleWhenLabel } from "@/apps/owner/schedule-labels";

describe("owner schedule wording", () => {
  it("names types and states in plain words in both languages", () => {
    expect(scheduleKindLabel("weekly_hours", "en")).toBe("Weekly hours");
    expect(scheduleKindLabel("announcement", "ar")).toBe("إعلان");
    expect(scheduleStateLabel("active", "en")).toBe("Live");
    expect(scheduleStateLabel("cancelled", "ar")).toBe("ملغى");
  });

  it("treats cancelled and ended schedules as closed, so they offer no Edit", () => {
    expect(scheduleIsClosed("cancelled")).toBe(true);
    expect(scheduleIsClosed("completed")).toBe(true);
    expect(scheduleIsClosed("draft")).toBe(false);
    expect(scheduleIsClosed("active")).toBe(false);
  });

  it("describes when a schedule applies instead of a revision number", () => {
    expect(scheduleWhenLabel({ kind: "weekly_hours", timezone: "UTC", startsAtUtc: null, endsAtUtc: null }, "en")).toBe("Every week");
    expect(scheduleWhenLabel({ kind: "announcement", timezone: "UTC", startsAtUtc: null, endsAtUtc: null }, "en")).toBe("No end date");
    const range = scheduleWhenLabel({ kind: "availability_override", timezone: "Africa/Cairo",
      startsAtUtc: "2026-12-24T08:00:00.000Z", endsAtUtc: "2026-12-25T20:00:00.000Z" }, "en");
    expect(range).toBe("24 Dec, 10:00 – 25 Dec, 22:00");
    expect(range).not.toMatch(/\br\d|T08/);
  });

  it("stops an override or offer with no dates, and an announcement with no text", () => {
    expect(scheduleSaveProblem({ kind: "availability_override", startsAtUtc: "", endsAtUtc: "", draft: { state: "closed" } }, "en"))
      .toBe("Enter a start and an end first.");
    expect(scheduleSaveProblem({ kind: "offer", startsAtUtc: "2026-12-24T08:00:00Z", endsAtUtc: "", draft: {} }, "ar")).not.toBe("");
    expect(scheduleSaveProblem({ kind: "announcement", startsAtUtc: "", endsAtUtc: "", draft: { message: { en: " ", ar: "" } } }, "en"))
      .toBe("Write the announcement text first.");
    expect(scheduleSaveProblem({ kind: "announcement", startsAtUtc: "2026-12-24T08:00:00Z", endsAtUtc: "", draft: { message: { en: "Hi", ar: "" } } }, "en"))
      .toBe("Enter both a start and an end, or leave both empty.");
    expect(scheduleSaveProblem({ kind: "announcement", startsAtUtc: "", endsAtUtc: "", draft: { message: { en: "", ar: "مرحبا" } } }, "en")).toBe("");
    expect(scheduleSaveProblem({ kind: "weekly_hours", startsAtUtc: "", endsAtUtc: "", draft: [] }, "en")).toBe("");
  });
});
