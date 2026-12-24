// The announcement editor's "Does this change today's hours?" (screens/live-editor/editors/today-hours.ts): which day is
// today on the café's clock, one special date for it and never two, undoing to the saved dates, and what the guest page's
// own reader (opening-schedule.ts, open-status.js rules) then does with it.
import { describe, expect, it } from "vitest";
import { todayIn, withRows, type DayRow } from "@/apps/owner/screens/live-editor/editors/hours-model";
import { answerOf, lastNightUntil, pageShowsSpecialDates, rangeAroundToday, startingRow, todayRow, withDates, withoutToday, withToday } from "@/apps/owner/screens/live-editor/editors/today-hours";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import type { BusinessProfileViewModel } from "@/workers/phase1-foundation/src/profile-ui/profile-view-model";
import { openingScheduleData } from "@/workers/phase1-foundation/src/profile-ui/site/opening-schedule";

const today = "2026-12-24";   // a Thursday
const now = new Date("2026-12-24T10:00:00Z");
const open = (start: string, end: string): DayRow => ({ open: true, start, end });
const blank = () => normalizeProfileModel({ language: "en", businessName: "Kiosk" }, "ltr");
/** Open 09:00 to 17:00 every day, but Wednesday (yesterday) 18:00 to 02:00. */
const cafe = (): ProfileModel => withRows(blank(), [0, 1, 2, 3, 4, 5, 6].map((index) => (index === 2 ? open("18:00", "02:00") : open("09:00", "17:00"))), "Africa/Cairo");
const day = (from: string, to: string, ...hours: Array<[number, number]>) => ({ from, to, hours: hours.map(([startMinute, endMinute]) => ({ startMinute, endMinute })) });
const closedRow = { from: today, to: today, open: false, start: "09:00", end: "17:00" };
/** What the published page reads from the saved profile. */
const onPage = (model: ProfileModel) => openingScheduleData(model as unknown as BusinessProfileViewModel, now);

describe("today on the café's clock", () => {
  it("is the calendar date in its time zone, also while last night's hours still run", () => {
    const oneAm = new Date("2026-12-23T23:00:00Z");   // 01:00 on the 24th in Cairo, still the 23rd in UTC
    expect(todayIn("Africa/Cairo", oneAm)).toBe(today);
    expect(todayIn("America/New_York", oneAm)).toBe("2026-12-23");
    expect(lastNightUntil(cafe(), today, "Africa/Cairo", oneAm)).toBe("02:00");
    expect(lastNightUntil(cafe(), today, "Africa/Cairo", new Date("2026-12-24T00:00:00Z"))).toBeNull();   // 02:00, ended
    expect(lastNightUntil(cafe(), today, "Africa/Cairo", now)).toBeNull();
  });

  it("reads last night from yesterday's special date when it has one", () => {
    const oneAm = new Date("2026-12-23T23:00:00Z");
    const closedYesterday = { ...cafe(), openingExceptions: [day("2026-12-23", "2026-12-23")] };
    expect(lastNightUntil(closedYesterday, today, "Africa/Cairo", oneAm)).toBeNull();
    const lateYesterday = { ...cafe(), openingExceptions: [day("2026-12-23", "2026-12-23", [1200, 180])] };
    expect(lastNightUntil(lateYesterday, today, "Africa/Cairo", oneAm)).toBe("03:00");
  });
});

describe("today's special date", () => {
  it("is added once, then changed, never doubled, and closes the day on the page", () => {
    const closed = withToday(cafe(), closedRow)!;
    expect(closed.openingExceptions).toEqual([day(today, today)]);
    expect(onPage(closed)!.x).toEqual([[today, today, []]]);
    const hours = withToday(closed, { ...closedRow, open: true, start: "20:00", end: "02:00" })!;
    expect(hours.openingExceptions).toEqual([day(today, today, [1200, 120])]);
    expect(answerOf(todayRow(hours, today))).toBe("hours");
    expect(onPage(hours)!.x).toEqual([[today, today, [[1200, 120]]]]);
  });

  it("changes the date the owner made in the hours editor and leaves every other one as written", () => {
    const eid = day("2026-12-31", "2027-01-02", [600, 720], [780, 900]);
    const model = { ...cafe(), openingExceptions: [day(today, today, [600, 840]), eid] };
    expect(todayRow(model, today)).toMatchObject({ open: true, start: "10:00", end: "14:00" });
    expect(withToday(model, closedRow)!.openingExceptions).toEqual([day(today, today), eid]);
  });

  it("keeps a longer range and adds a day over it, which the page follows", () => {
    const ramadan = day("2026-12-10", "2027-01-08", [1080, 120]);
    const model = { ...cafe(), openingExceptions: [ramadan] };
    expect(todayRow(model, today)).toBeNull();
    expect(rangeAroundToday(model, today)).toMatchObject({ from: "2026-12-10", start: "18:00" });
    expect(startingRow(model, today, "Africa/Cairo", now)).toMatchObject({ from: today, to: today, open: true, start: "18:00", end: "02:00" });
    const closed = withToday(model, closedRow)!;
    expect(closed.openingExceptions).toEqual([ramadan, day(today, today)]);
    expect(onPage(closed)!.x[0]).toEqual([today, today, []]);
    expect(withoutToday(closed, today).openingExceptions).toEqual([ramadan]);
  });

  it("starts different hours from today's usual hours", () => {
    expect(startingRow(cafe(), today, "Africa/Cairo", now)).toMatchObject({ start: "09:00", end: "17:00" });
  });

  it("goes back to the saved dates exactly, and to no list when there was none", () => {
    const changed = withToday(cafe(), closedRow)!;
    const back = withDates(changed, cafe().openingExceptions);
    expect(back).toEqual(cafe());
    expect("openingExceptions" in back).toBe(false);
  });

  it("is not added past the 60 the page keeps", () => {
    const full = { ...cafe(), openingExceptions: Array.from({ length: 60 }, () => day("2027-03-01", "2027-03-01")) };
    expect(withToday(full, closedRow)).toBeNull();
  });

  it("knows a page with no readable hours cannot show it", () => {
    expect(pageShowsSpecialDates(cafe())).toBe(true);
    expect(pageShowsSpecialDates(blank())).toBe(false);
    expect(pageShowsSpecialDates({ ...blank(), openingHours: [{ day: "Friday", hours: "Call us" }] })).toBe(false);
    expect(onPage({ ...blank(), openingExceptions: [day(today, today)] })).toBeNull();
  });
});
