import { scheduleSummaryLines } from "@/apps/staff/features/screens/operations/schedule-summary";
import { describe, expect, it } from "vitest";
import { datedFormValues, datedTimes, draftMissing, nextDay } from "@/apps/staff/features/screens/operations/schedule-form";

const cairo = "Africa/Cairo";

describe("staff schedule times in the page's time zone", () => {
  it("turns a local start and end into UTC instants with no offset to type", () => {
    // Cairo is UTC+2 in December
    expect(datedTimes({ allDay: false, start: "2026-12-08T12:00", end: "2026-12-08T18:30", timezone: cairo }, "en"))
      .toEqual({ startsAtUtc: "2026-12-08T10:00:00.000Z", endsAtUtc: "2026-12-08T16:30:00.000Z" });
  });

  it("runs whole days from the first day's midnight to the midnight after the last day", () => {
    expect(datedTimes({ allDay: true, start: "2026-12-08", end: "2026-12-09", timezone: cairo }, "en")).toEqual({
      startsAtUtc: "2026-12-07T22:00:00.000Z", endsAtUtc: "2026-12-09T22:00:00.000Z",
      localStart: "00:00", localEnd: "00:00", selectedUtcOffset: "+02:00",
    });
  });

  it("explains a missing or reversed time in plain words", () => {
    expect(datedTimes({ allDay: false, start: "", end: "2026-12-08T18:00", timezone: cairo }, "en")).toEqual({ problem: "Choose when it starts and when it ends." });
    expect(datedTimes({ allDay: false, start: "2026-12-08T18:00", end: "2026-12-08T12:00", timezone: cairo }, "en")).toEqual({ problem: "The end has to be after the start." });
    expect(datedTimes({ allDay: true, start: "2026-12-09", end: "2026-12-08", timezone: cairo }, "ar")).toHaveProperty("problem");
    expect(datedTimes({ allDay: false, start: "2026-12-08T12:00", end: "2026-12-08T18:00", timezone: "Not/AZone" }, "en")).toHaveProperty("problem");
  });

  it("shows a saved schedule back in local time, with the last day inclusive for whole days", () => {
    expect(datedFormValues({ allDay: false, startsAtUtc: "2026-12-08T10:00:00.000Z", endsAtUtc: "2026-12-08T16:30:00.000Z", timezone: cairo }))
      .toEqual({ start: "2026-12-08T12:00", end: "2026-12-08T18:30" });
    expect(datedFormValues({ allDay: true, startsAtUtc: "2026-12-07T22:00:00.000Z", endsAtUtc: "2026-12-09T22:00:00.000Z", timezone: cairo }))
      .toEqual({ start: "2026-12-08", end: "2026-12-09" });
    expect(nextDay("2026-12-31")).toBe("2027-01-01");
  });
});

describe("staff schedule summary dates", () => {
  it("reads in the schedule's own time zone, not the browser's", () => {
    const [line] = scheduleSummaryLines({ kind: "announcement", state: "scheduled", draft: null, cancelledAt: null,
      startsAtUtc: "2027-01-05T22:30:00.000Z", endsAtUtc: null, timezone: "Africa/Cairo" }, "en");
    expect(line).toContain("Jan 6, 2027");
  });
});

describe("what keeps Save draft grey", () => {
  const announcement = (en: string, ar: string) => JSON.stringify({ message: { en, ar } });
  it("names each empty announcement language and the time zone", () => {
    expect(draftMissing("announcement", announcement("Open late", "  "), cairo, "en")).toEqual(["the announcement in Arabic"]);
    expect(draftMissing("announcement", "", "", "en")).toEqual(["the announcement in English", "the announcement in Arabic", "the time zone"]);
    expect(draftMissing("announcement", announcement("Open late", "مفتوح"), cairo, "en")).toEqual([]);
  });
});
