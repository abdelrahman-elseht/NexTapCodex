// Covers converting the page's local date and time (what owners pick) to and from the UTC instants the schedule API stores.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { localInputToUtc, utcOffsetAt, utcToLocalInput } from "@/apps/owner/schedule-time";

describe("schedule times in the page's time zone", () => {
  it("round-trips Cairo winter and summer times", () => {
    expect(localInputToUtc("2026-12-08T12:00", "Africa/Cairo")).toBe("2026-12-08T10:00:00.000Z");
    expect(utcToLocalInput("2026-12-08T10:00:00Z", "Africa/Cairo")).toBe("2026-12-08T12:00");
    expect(localInputToUtc("2026-07-01T12:00", "Africa/Cairo")).toBe("2026-07-01T09:00:00.000Z");
    expect(utcOffsetAt("2026-07-01T09:00:00.000Z", "Africa/Cairo")).toBe("+03:00");
    expect(utcOffsetAt("2026-12-08T10:00:00.000Z", "UTC")).toBe("+00:00");
  });

  it("handles a day when clocks change and returns nothing for empty or bad input", () => {
    expect(localInputToUtc("2026-03-08T12:00", "America/New_York")).toBe("2026-03-08T16:00:00.000Z");
    expect(localInputToUtc("", "Africa/Cairo")).toBe("");
    expect(localInputToUtc("2026-12-08T12:00", "Not/AZone")).toBe("");
    expect(utcToLocalInput(null, "Africa/Cairo")).toBe("");
  });

  it("shows owners date pickers, not ISO UTC text boxes", () => {
    const source = readFileSync("apps/owner/screens/schedules.tsx", "utf8");
    expect(source).not.toContain("ISO UTC");
    expect(source).not.toContain("Selected UTC offset");
    expect(source).toContain('type="datetime-local"');
  });
});
