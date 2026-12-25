// The clock sums of "Today's news" (screens/live-editor/news/news-time.ts): when "until we close today" ends, last night's
// hours, the end of a picked day, which planned changes run now; and writing the page's own news without losing what is
// stored beside it (news-screen.tsx).
import { describe, expect, it } from "vitest";
import { closingToday, endOfDay, hasHours, lastNightUntil, rangesOn, running, type PlannedChange } from "@/apps/owner/screens/live-editor/news/news-time";
import { standingIn, withStanding } from "@/apps/owner/screens/live-editor/news/news-screen";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";

const ZONE = "Africa/Cairo";
// Cairo is at UTC+2 in December; 2026-12-24 is a Thursday (weekday 4).
const at = (utc: string) => new Date(utc);
const model = (days: Array<[number, number, number]>, extra: Partial<ProfileModel> = {}) => ({
  ...normalizeProfileModel({ language: "en", businessName: "Kiosk" }, "ltr"),
  openingWeek: { timezone: ZONE, intervals: days.map(([weekday, startMinute, endMinute]) => ({ weekday, startMinute, endMinute, allDay: false })) },
  ...extra,
});
const everyDay = (start: number, end: number) => model([0, 1, 2, 3, 4, 5, 6].map((weekday) => [weekday, start, end]));

describe("until we close today", () => {
  it("ends at today's closing time", () => {
    expect(closingToday(everyDay(480, 1080), ZONE, at("2026-12-24T10:00:00Z"))).toEqual({ at: "2026-12-24T16:00:00.000Z", closes: true, time: "18:00" });
  });

  it("ends the next morning for a place open past midnight, also when asked after midnight", () => {
    const late = everyDay(1020, 120);
    expect(closingToday(late, ZONE, at("2026-12-24T18:00:00Z"))).toMatchObject({ at: "2026-12-25T00:00:00.000Z", time: "02:00" });
    expect(lastNightUntil(late, ZONE, at("2026-12-23T23:00:00Z"))).toBe("02:00");
    expect(closingToday(late, ZONE, at("2026-12-23T23:00:00Z"))).toMatchObject({ at: "2026-12-24T00:00:00.000Z", time: "02:00" });
  });

  it("ends at midnight when closed today, already closed, closed by a planned change, or without hours", () => {
    const midnight = { at: "2026-12-24T22:00:00.000Z", closes: false, time: "00:00" };
    const now = at("2026-12-24T10:00:00Z");
    expect(closingToday(model([[1, 480, 1080]]), ZONE, now)).toEqual(midnight);
    expect(closingToday(everyDay(480, 600), ZONE, now)).toEqual(midnight);
    expect(closingToday(everyDay(480, 1080), ZONE, now, true)).toEqual(midnight);
    const bare: ProfileModel = { ...model([]), openingHours: [] };
    delete bare.openingWeek;
    expect(hasHours(bare)).toBe(false);
    expect(closingToday(bare, ZONE, now)).toEqual(midnight);
  });

  it("follows today's special date over the week, and the later of two shifts", () => {
    const special = model([[4, 480, 1080]], { openingExceptions: [{ from: "2026-12-24", to: "2026-12-24", hours: [{ startMinute: 720, endMinute: 900 }, { startMinute: 1020, endMinute: 1380 }] }] });
    expect(rangesOn(special, "2026-12-24")).toEqual([[720, 900], [1020, 1380]]);
    expect(closingToday(special, ZONE, at("2026-12-24T11:00:00Z")).time).toBe("23:00");
  });

  it("ends a picked day at the midnight after it", () => {
    expect(endOfDay("2026-12-27", ZONE)).toBe("2026-12-27T22:00:00.000Z");
  });
});

describe("planned changes running now", () => {
  const item = (id: string, extra: Partial<PlannedChange>): PlannedChange => ({ id, kind: "announcement", revision: 1, generation: 2, state: "active", published: { en: id }, ...extra });

  it("keeps what was published, has started and has not ended, the latest start last", () => {
    const now = at("2026-12-24T10:00:00Z");
    const items = [
      item("new", { startsAtUtc: "2026-12-24T09:00:00Z", endsAtUtc: "2026-12-24T16:00:00Z" }),
      item("old", { startsAtUtc: "2026-12-20T09:00:00Z", endsAtUtc: "2026-12-30T16:00:00Z" }),
      item("ended", { startsAtUtc: "2026-12-20T09:00:00Z", endsAtUtc: "2026-12-21T16:00:00Z" }),
      item("later", { state: "scheduled", startsAtUtc: "2026-12-26T09:00:00Z" }),
      item("draft", { state: "draft", published: null }),
      item("stopped", { cancelledAt: "2026-12-24T08:00:00Z" }),
      item("offer", { kind: "offer" }),
    ];
    expect(running(items, "announcement", now).map((each) => each.id)).toEqual(["old", "new"]);
  });
});

describe("the page's own news", () => {
  it("keeps the stored label and age, and writes the other language beside it", () => {
    const start = { ...model([]), update: { label: "Today", age: "2h", message: "Old" } };
    const next = withStanding(withStanding(start, "en", "New"), "ar", "جديد");
    expect(next.update).toMatchObject({ label: "Today", age: "2h", message: "New" });
    expect([standingIn(next, "en"), standingIn(next, "ar")]).toEqual(["New", "جديد"]);
    expect(withStanding(next, "en", "New")).toBe(next);
  });
});
