import { describe, expect, it } from "vitest";
import { announcementOverlap, scheduleIsClosed, scheduleKindLabel, scheduleSaveProblem, scheduleStateLabel, scheduleWhenLabel } from "@/apps/owner/schedule-labels";

describe("owner schedule wording", () => {
  it("names types and states in plain words in both languages", () => {
    expect(scheduleKindLabel("weekly_hours", "en")).toBe("Weekly hours");
    expect(scheduleKindLabel("announcement", "ar")).toBe("إعلان");
    expect(scheduleStateLabel("active", "en")).toBe("Live");
    expect(scheduleStateLabel("cancelled", "ar")).toBe("ملغى");
    // Running but not on the live page (never published, or waiting for the page's Publish) is not called Live.
    expect(scheduleStateLabel("active", "en", false)).toBe("Waiting for Publish");
    expect(scheduleStateLabel("active", "ar", false)).toBe("في انتظار النشر");
    expect(scheduleStateLabel("active", "en", true)).toBe("Live");
    expect(scheduleStateLabel("scheduled", "en", false)).toBe("Scheduled");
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
    expect(range).toBe("24 Dec, 10:00 AM – 25 Dec, 10:00 PM");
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

  it("warns when an announcement runs at the same time as another scheduled or live one (job 7)", () => {
    const notice = (id: string, state: string, startsAtUtc: string | null, endsAtUtc: string | null, en = "Eid hours", ar = "مواعيد العيد") =>
      ({ id, kind: "announcement" as const, state, startsAtUtc, endsAtUtc, draft: { message: { en, ar } } });
    const items = [notice("eid", "scheduled", "2027-01-10T08:00:00Z", "2027-01-12T20:00:00Z"),
      notice("old", "cancelled", "2027-01-01T00:00:00Z", "2027-02-01T00:00:00Z", "Cancelled one")];
    expect(announcementOverlap(items, { startsAtUtc: "2027-01-11T00:00:00Z", endsAtUtc: "2027-01-13T00:00:00Z" }, "en"))
      .toBe("This overlaps “Eid hours”. Your page shows one announcement, so while both run, guests see the one that starts later.");
    expect(announcementOverlap(items, { startsAtUtc: "2027-01-11T00:00:00Z", endsAtUtc: "2027-01-13T00:00:00Z" }, "ar"))
      .toBe("يتداخل هذا مع إعلان «مواعيد العيد». تعرض صفحتك إعلانًا واحدًا فقط، وأثناء عملهما معًا يظهر الذي يبدأ لاحقًا.");
    // touching ends, the announcement itself and a cancelled one are not overlaps
    expect(announcementOverlap(items, { startsAtUtc: "2027-01-12T20:00:00Z", endsAtUtc: "2027-01-14T00:00:00Z" }, "en")).toBe("");
    expect(announcementOverlap(items, { id: "eid", startsAtUtc: "2027-01-11T00:00:00Z", endsAtUtc: "2027-01-13T00:00:00Z" }, "en")).toBe("");
    // no dates runs the whole time, on either side
    expect(announcementOverlap(items, { startsAtUtc: "", endsAtUtc: "" }, "en")).toContain("Eid hours");
    expect(announcementOverlap([notice("always", "active", null, null, "A very long announcement that keeps going on and on and on")],
      { startsAtUtc: "2030-01-01T00:00:00Z", endsAtUtc: "2030-01-02T00:00:00Z" }, "en")).toContain("“A very long announcement that keeps goi…”");
  });
});
