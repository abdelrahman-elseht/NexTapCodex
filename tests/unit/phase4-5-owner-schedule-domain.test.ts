import { describe, expect, it } from "vitest";
import {
  canonicalizeIanaTimezone,
  findOfferOverlaps,
  localCalendarDayBounds,
  resolveLocalDateTime,
  validateIanaTimezone,
  validateRecurringHours,
  validateSingleActiveOverride,
} from "../../workers/phase1-foundation/src/owner-service/schedule-domain";

describe("owner schedule domain", () => {
  it("rejects a nonexistent local time and requires an offset for a repeated time", () => {
    expect(resolveLocalDateTime({ local: "2024-03-10T02:30", timezone: "America/New_York" })).toBeNull();
    expect(resolveLocalDateTime({ local: "2024-11-03T01:30", timezone: "America/New_York" })).toBeNull();
    expect(resolveLocalDateTime({ local: "2024-11-03T01:30", timezone: "America/New_York", offsetMinutes: -240 }))
      .toMatchObject({ instant: "2024-11-03T05:30:00.000Z", offsetMinutes: -240 });
    expect(resolveLocalDateTime({ local: "2024-11-03T01:30", timezone: "America/New_York", offsetMinutes: -300 }))
      .toMatchObject({ instant: "2024-11-03T06:30:00.000Z", offsetMinutes: -300 });
  });

  it("accepts only valid IANA identifiers and exact minute-resolution local timestamps", () => {
    expect(validateIanaTimezone("Africa/Cairo")).toBe(true);
    expect(canonicalizeIanaTimezone("US/Eastern")).toBe("America/New_York");
    expect(validateIanaTimezone("Not/A_Timezone")).toBe(false);
    expect(resolveLocalDateTime({ local: "2024-02-30T12:00", timezone: "UTC" })).toBeNull();
    expect(resolveLocalDateTime({ local: "2024-02-29T12:00:30", timezone: "UTC" })).toBeNull();
  });

  it.each([
    ["2024-03-10", "America/New_York", 23],
    ["2024-11-03", "America/New_York", 25],
  ])("resolves %s as a local calendar day of %i elapsed hours", (date, timezone, hours) => {
    const bounds = localCalendarDayBounds({ date, timezone });
    expect(bounds).not.toBeNull();
    if (!bounds) throw new Error("calendar day bounds were not resolved");
    expect(Date.parse(bounds.end.instant) - Date.parse(bounds.start.instant)).toBe(hours * 60 * 60 * 1000);
  });

  it("starts an all-day interval at the first representable minute after a midnight gap", () => {
    const bounds = localCalendarDayBounds({ date: "2018-11-04", timezone: "America/Sao_Paulo" });
    expect(bounds?.start.local).toBe("2018-11-04T01:00");
  });

  it("uses half-open recurring intervals, permits adjacency, and anchors overnight hours to their start day", () => {
    expect(validateRecurringHours([
      { weekday: 1, start: "09:00", end: "12:00", allDay: false },
      { weekday: 1, start: "12:00", end: "17:00", allDay: false },
    ])).toBe(true);
    expect(validateRecurringHours([
      { weekday: 1, start: "09:00", end: "12:01", allDay: false },
      { weekday: 1, start: "12:00", end: "17:00", allDay: false },
    ])).toBe(false);
    expect(validateRecurringHours([
      { weekday: 0, start: "22:00", end: "02:00", allDay: false },
      { weekday: 1, start: "01:00", end: "03:00", allDay: false },
    ])).toBe(false);
    expect(validateRecurringHours([
      { weekday: 0, start: "22:00", end: "02:00", allDay: false },
      { weekday: 1, start: "02:00", end: "03:00", allDay: false },
    ])).toBe(true);
  });

  it("accepts an explicit all-day interval and rejects ambiguous empty recurring hours", () => {
    expect(validateRecurringHours([{ weekday: 2, start: "00:00", end: "00:00", allDay: true }])).toBe(true);
    expect(validateRecurringHours([{ weekday: 2, start: "00:00", end: "00:00", allDay: false }])).toBe(false);
  });

  it("allows at most one active page override", () => {
    expect(validateSingleActiveOverride([{ active: false }, { active: true }])).toBe(true);
    expect(validateSingleActiveOverride([{ active: true }, { active: true }])).toBe(false);
  });

  it("rejects overlapping offers only when their eligible products intersect", () => {
    expect(findOfferOverlaps([
      { id: "first", startsAt: "2024-01-01T10:00:00Z", endsAt: "2024-01-01T12:00:00Z", eligibleProductIds: ["a", "b"] },
      { id: "second", startsAt: "2024-01-01T11:00:00Z", endsAt: "2024-01-01T13:00:00Z", eligibleProductIds: ["b", "c"] },
      { id: "third", startsAt: "2024-01-01T11:00:00Z", endsAt: "2024-01-01T13:00:00Z", eligibleProductIds: ["z"] },
      { id: "adjacent", startsAt: "2024-01-01T13:00:00Z", endsAt: "2024-01-01T14:00:00Z", eligibleProductIds: ["b"] },
    ])).toEqual([["first", "second"]]);
  });
});
