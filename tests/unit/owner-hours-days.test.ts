// Setting one time for several days at once must leave the other days, and what older published pages read, as they were.
import { describe, expect, it } from "vitest";
import { applyDays, hoursSummary, saveDaysLabel, weekDays, weekGroups, withTimezone, writtenAnotherWay } from "@/apps/owner/screens/live-editor/editors/hours-days";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";

const blank = (over: Partial<ProfileModel> = {}) => ({ language: "en", openingHours: [], ...over }) as unknown as ProfileModel;
const interval = (weekday: number, start: number, end: number) => ({ weekday, startMinute: start, endMinute: end, allDay: false });
// Monday has two opening times; Saturday runs past midnight; Sunday is closed.
const page = blank({
  openingHours: [
    { day: "Monday", hours: "09:00–12:00, 15:00–22:00" }, { day: "Tuesday", hours: "09:00–17:00" }, { day: "Wednesday", hours: "09:00–17:00" },
    { day: "Thursday", hours: "09:00–17:00" }, { day: "Friday", hours: "09:00–17:00" }, { day: "Saturday", hours: "18:00–02:00" }, { day: "Sunday", hours: "Closed" },
  ],
  openingWeek: { timezone: "Africa/Cairo", intervals: [
    interval(1, 540, 720), interval(1, 900, 1320), interval(2, 540, 1020), interval(3, 540, 1020), interval(4, 540, 1020), interval(5, 540, 1020),
    interval(6, 1080, 120),
  ] },
  openingExceptions: [{ from: "2027-01-07", to: "2027-01-07", hours: [] }],
});
const week = (model: ProfileModel) => model.openingWeek!.intervals.map((each) => `${each.weekday}:${each.startMinute}-${each.endMinute}`);

describe("several days at once", () => {
  it("writes the picked days and keeps every other day, two opening times included", () => {
    const next = applyDays(page, page, [1, 2], { open: true, start: "07:00", end: "18:00" });
    expect(week(next)).toEqual(["1:540-720", "1:900-1320", "2:420-1080", "3:420-1080", "4:540-1020", "5:540-1020", "6:1080-120"]);
    expect(next.openingHours[0]).toEqual({ day: "Monday", hours: "09:00–12:00, 15:00–22:00" });
    expect(next.openingHours[1]).toEqual({ day: "Tuesday", hours: "07:00–18:00" });
    expect(next.openingHours[5]).toEqual({ day: "Saturday", hours: "18:00–02:00" });
    expect(next.openingExceptions).toEqual(page.openingExceptions);
  });

  it("closes the picked days", () => {
    const next = applyDays(page, page, [0, 5], { open: false, start: "09:00", end: "17:00" });
    expect(week(next)).toEqual(["2:540-1020", "3:540-1020", "4:540-1020", "5:540-1020"]);
    expect(next.openingHours[0]).toEqual({ day: "Monday", hours: "Closed" });
    expect(next.openingHours[5]).toEqual({ day: "Saturday", hours: "Closed" });
  });

  it("gives the hours back when the days are unpicked, keeping a special date added meanwhile", () => {
    const changed = applyDays(page, page, [0, 1], { open: true, start: "07:00", end: "18:00" });
    const back = applyDays({ ...changed, openingExceptions: [] }, page, [], null);
    expect(back.openingWeek).toEqual(page.openingWeek);
    expect(back.openingHours).toEqual(page.openingHours);
    expect(back.openingExceptions).toEqual([]);
  });

  it("leaves unpicked days closed on a page with no hours, and invents none for a time zone", () => {
    const empty = blank();
    expect(week(applyDays(empty, empty, [2], { open: true, start: "10:00", end: "14:00" }))).toEqual(["3:600-840"]);
    expect(withTimezone(empty, "Asia/Dubai").openingWeek).toEqual({ timezone: "Asia/Dubai", intervals: [] });
    expect(withTimezone(empty, "Asia/Dubai").openingHours).toEqual([]);
    expect(hoursSummary(empty, "en")).toBe("Not set yet");
  });

  it("names every open day, not only the first run of them", () => {
    const empty = blank();
    const week = applyDays(empty, empty, [0, 1, 2, 3], { open: true, start: "07:00", end: "18:00" });
    const weekend = applyDays(week, week, [5, 6], { open: true, start: "07:00", end: "18:00" });
    expect(hoursSummary(weekend, "en")).toBe("Mon to Thu, Sat and Sun, 7 AM to 6 PM");
    const later = applyDays(weekend, weekend, [4], { open: true, start: "14:00", end: "23:00" });
    expect(hoursSummary(later, "en")).toBe("Mon to Thu, Sat and Sun, 7 AM to 6 PM · Friday, 2 PM to 11 PM");
    const three = applyDays(later, later, [6], { open: true, start: "09:00", end: "12:00" });
    expect(hoursSummary(three, "en")).toBe("Every day, different times");
  });

  it("says when hours are written a way the days cannot read", () => {
    expect(writtenAnotherWay(blank({ openingHours: [{ day: "Every day", hours: "9 to late" }] }))).toBe(true);
    expect(writtenAnotherWay(page)).toBe(false);
  });

  it("names the week in AM and PM, in both languages", () => {
    const next = applyDays(page, page, [0, 1, 2, 3, 4], { open: true, start: "07:00", end: "18:00" });
    expect(hoursSummary(next, "en")).toBe("Mon to Fri, 7 AM to 6 PM · Saturday, 6 PM to 2 AM");
    expect(hoursSummary(next, "ar")).toBe("الاثنين إلى الجمعة، 7 ص إلى 6 م · السبت، 6 م إلى 2 ص");
    expect(weekGroups(weekDays(next), [0]).map((group) => [group.from, group.to, group.picked])).toEqual([[0, 0, true], [1, 4, false], [5, 5, false], [6, 6, false]]);
    expect([saveDaysLabel(1, "en"), saveDaysLabel(5, "en"), saveDaysLabel(5, "ar"), saveDaysLabel(2, "ar")])
      .toEqual(["Save for 1 day", "Save for 5 days", "حفظ لخمسة أيام", "حفظ ليومين"]);
  });
});
