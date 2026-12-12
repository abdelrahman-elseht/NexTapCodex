import { describe, expect, it } from "vitest";
import { groupOpeningHours } from "../../workers/phase1-foundation/src/profile-ui/site/opening-hours-groups";
import { applyScheduleEffectsToSnapshot } from "../../workers/phase1-foundation/src/domain/schedule-effects";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { renderSitePage } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";

const week = (hours: string[], names = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]) =>
  names.map((day, index) => ({ day, hours: hours[index]! }));

describe("opening hours grouping", () => {
  it("joins consecutive days with the same hours", () => {
    expect(groupOpeningHours(week(["08:00–22:00", "08:00–22:00", "08:00–22:00", "08:00–22:00", "14:00–23:00", "Closed", "10:00–18:00"]), "en"))
      .toEqual([
        { day: "Mon – Thu", hours: "08:00–22:00" },
        { day: "Friday", hours: "14:00–23:00" },
        { day: "Saturday", hours: "Closed" },
        { day: "Sunday", hours: "10:00–18:00" },
      ]);
  });

  it("keeps days with the same hours apart when they are not next to each other", () => {
    expect(groupOpeningHours(week(["09:00–17:00", "Closed", "09:00–17:00", "Closed", "09:00–17:00", "Closed", "Closed"]), "en"))
      .toEqual([
        { day: "Monday", hours: "09:00–17:00" },
        { day: "Tuesday", hours: "Closed" },
        { day: "Wednesday", hours: "09:00–17:00" },
        { day: "Thursday", hours: "Closed" },
        { day: "Friday", hours: "09:00–17:00" },
        { day: "Sat – Sun", hours: "Closed" },
      ]);
  });

  it("wraps a run across the end of the week", () => {
    expect(groupOpeningHours(week(["10:00–16:00", "09:00–17:00", "09:00–17:00", "09:00–17:00", "09:00–17:00", "10:00–16:00", "10:00–16:00"]), "en"))
      .toEqual([
        { day: "Tue – Fri", hours: "09:00–17:00" },
        { day: "Sat – Mon", hours: "10:00–16:00" },
      ]);
  });

  it("says every day when all seven days match, and ignores spacing and case", () => {
    expect(groupOpeningHours(week(Array(7).fill("09:00–17:00")), "en")).toEqual([{ day: "Every day", hours: "09:00–17:00" }]);
    expect(groupOpeningHours(week(["Closed", "closed ", "09:00–17:00", "09:00–17:00", "09:00–17:00", "09:00–17:00", "09:00–17:00"]), "en")[0])
      .toEqual({ day: "Mon – Tue", hours: "Closed" });
  });

  it("writes Arabic day names on an Arabic page", () => {
    const names = ["الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت", "الأحد"];
    expect(groupOpeningHours(week(["08:00–22:00", "08:00–22:00", "08:00–22:00", "08:00–22:00", "مغلق", "08:00–22:00", "08:00–22:00"], names), "ar"))
      // Friday off: Saturday to Thursday share hours across the end of the week.
      .toEqual([
        { day: "الجمعة", hours: "مغلق" },
        { day: "السبت – الخميس", hours: "08:00–22:00" },
      ]);
    expect(groupOpeningHours(week(Array(7).fill("09:00–17:00"), names), "ar")).toEqual([{ day: "كل يوم", hours: "09:00–17:00" }]);
  });

  it("follows the rows' own week start (a schedule starts on Sunday)", () => {
    const rows = week(["09:00–17:00", "09:00–17:00", "09:00–17:00", "09:00–17:00", "09:00–17:00", "Closed", "Closed"],
      ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]);
    expect(groupOpeningHours(rows, "en")).toEqual([{ day: "Sun – Thu", hours: "09:00–17:00" }, { day: "Fri – Sat", hours: "Closed" }]);
  });

  it("leaves owner-written labels, repeated days and missing days alone", () => {
    const custom = [{ day: "MON — FRI", hours: "7:00 AM — 6:00 PM" }, { day: "SATURDAY", hours: "8:00 AM — 5:00 PM" }];
    expect(groupOpeningHours(custom, "en")).toEqual(custom);
    const repeated = [{ day: "Monday", hours: "09:00–12:00" }, { day: "Monday", hours: "14:00–18:00" }];
    expect(groupOpeningHours(repeated, "en")).toEqual(repeated);
    // Monday and Wednesday are not next to each other when Tuesday is missing.
    expect(groupOpeningHours([{ day: "Monday", hours: "9–5" }, { day: "Wednesday", hours: "9–5" }, { day: "Thursday", hours: "9–5" }], "en"))
      .toEqual([{ day: "Monday", hours: "9–5" }, { day: "Wed – Thu", hours: "9–5" }]);
  });

  it("renders grouped rows on the customer page from a published weekly schedule", () => {
    const payload = [0, 1, 2, 3, 4].map((weekday) => ({ weekday, startMinute: 480, endMinute: 1320, allDay: false }))
      .concat([{ weekday: 5, startMinute: 840, endMinute: 1380, allDay: false }, { weekday: 5, startMinute: 600, endMinute: 720, allDay: false }]);
    const { profile } = applyScheduleEffectsToSnapshot({ profile: { ...northsideDemoProfile, openingHours: [] }, catalog: null,
      effects: [{ kind: "weekly_hours", generation: 1, timezone: "Africa/Cairo", endsAtUtc: "2026-01-01T00:00:00Z", payload }] });
    expect(profile.openingHours).toEqual([
      { day: "Sunday", hours: "08:00–22:00" }, { day: "Monday", hours: "08:00–22:00" }, { day: "Tuesday", hours: "08:00–22:00" },
      { day: "Wednesday", hours: "08:00–22:00" }, { day: "Thursday", hours: "08:00–22:00" }, { day: "Friday", hours: "10:00–12:00, 14:00–23:00" },
    ]);
    const html = renderSitePage(profile);
    expect(html).toContain('<span dir="auto" class="day">Sun – Thu</span><span dir="auto" class="time">08:00–22:00</span>');
    expect(html).toContain('<span dir="auto" class="day">Friday</span><span dir="auto" class="time">10:00–12:00, 14:00–23:00</span>');
  });
});
