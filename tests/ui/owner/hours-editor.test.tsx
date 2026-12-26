// Guards the opening hours editor's mapping: day rows save both the page's text rows and the week the page works
// "Open now" out from (with the café's time zone), hours may run past midnight, and special dates round-trip.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HoursEditor } from "@/apps/owner/screens/live-editor/editors/hours-editor";
import { newSpecialRow, rowsFrom, specialRowsFrom, specialRowsProblem, withRows, withSpecialRows, type DayRow } from "@/apps/owner/screens/live-editor/editors/hours-model";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import { editValidation } from "@/apps/owner/screens/live-editor/validation";
import type { EditorProps } from "@/apps/owner/screens/live-editor/editors/types";

const blank = () => normalizeProfileModel({ language: "en", businessName: "Kiosk" }, "ltr");
const open = (start: string, end: string): DayRow => ({ open: true, start, end });
const closed: DayRow = { open: false, start: "09:00", end: "17:00" };
const week = [open("09:00", "17:00"), open("09:00", "17:00"), open("09:00", "17:00"), open("09:00", "17:00"), open("18:00", "02:00"), open("10:00", "14:00"), closed];

describe("opening hours editor", () => {
  it("saves the text rows and the week in the café's time zone", () => {
    const model = withRows(blank(), week, "Africa/Cairo");
    expect(model.openingHours[4]).toEqual({ day: "Friday", hours: "18:00–02:00" });
    expect(model.openingHours[6]).toEqual({ day: "Sunday", hours: "Closed" });
    expect(model.openingWeek?.timezone).toBe("Africa/Cairo");
    expect(model.openingWeek?.intervals).toContainEqual({ weekday: 1, startMinute: 540, endMinute: 1020, allDay: false });
    expect(model.openingWeek?.intervals).toContainEqual({ weekday: 5, startMinute: 1080, endMinute: 120, allDay: false });
    expect(model.openingWeek?.intervals.some((interval) => interval.weekday === 0)).toBe(false);
    expect(rowsFrom(model)).toEqual(week);
  });

  it("allows hours that close after midnight", () => {
    expect(editValidation("opening-hours", withRows(blank(), week, "Africa/Cairo"), null, "en")).toBeNull();
  });

  it("round-trips special dates and checks their order", () => {
    const today = newSpecialRow("Africa/Cairo", new Date("2026-12-14T10:00:00Z"));
    expect(today).toMatchObject({ from: "2026-12-14", to: "2026-12-14", open: false });
    const model = withSpecialRows(blank(), [today, { from: "2026-12-31", to: "2026-12-31", open: true, start: "10:00", end: "14:00" }]);
    expect(model.openingExceptions).toEqual([
      { from: "2026-12-14", to: "2026-12-14", hours: [] },
      { from: "2026-12-31", to: "2026-12-31", hours: [{ startMinute: 600, endMinute: 840 }] },
    ]);
    expect(specialRowsFrom(model)[1]).toEqual({ from: "2026-12-31", to: "2026-12-31", open: true, start: "10:00", end: "14:00" });
    expect(specialRowsProblem([{ ...today, to: "2026-12-01" }], "en")).toBe("The end date must be on or after the start date.");
  });

  it("shows the special dates, and leaves the time zone to Page style and words", () => {
    const props = { ctx: { locale: "en" }, model: withRows(blank(), week, "Africa/Cairo"), onChange: () => undefined } as unknown as EditorProps;
    const html = renderToStaticMarkup(<HoursEditor {...props} />);
    expect(html).not.toContain("Time zone");
    expect(html).toContain("Which days?");
    expect(html).toContain("6 PM to 2 AM");
    expect(html).toContain("Holiday or special day");
  });
});
