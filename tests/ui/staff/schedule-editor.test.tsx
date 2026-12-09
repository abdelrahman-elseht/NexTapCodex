import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { readScheduleDraftFields, ScheduleDraftFields } from "@/apps/staff/features/screens";

describe("staff schedule draft editor", () => {
  it("renders seven labeled weekday controls with closed-by-default state", () => {
    const html = renderToStaticMarkup(<ScheduleDraftFields kind="weekly_hours" value="[]" onChange={vi.fn()} locale="en" />);
    expect(html.match(/type="checkbox"/g)).toHaveLength(7);
    expect(html.match(/type="time"/g)).toHaveLength(14);
    expect(html).toContain("Monday");
    expect(html).toContain('aria-label="Opens Sunday"');
    expect(html).toContain('aria-label="Closes Monday"');
  });

  it("offers explicit open and closed override states", () => {
    const html = renderToStaticMarkup(<ScheduleDraftFields kind="availability_override" value="" onChange={vi.fn()} locale="en" />);
    expect(html).toContain("Availability for this date range");
    expect(html).toContain('<option value="closed" selected="">Closed</option>');
    expect(html).toContain('<option value="open">Open</option>');
  });

  it("requires separate English and Arabic announcement text", () => {
    const html = renderToStaticMarkup(<ScheduleDraftFields kind="announcement" value="" onChange={vi.fn()} locale="en" />);
    expect(html).toContain('for="schedule-announcement-en"');
    expect(html).toContain('for="schedule-announcement-ar"');
    expect(html.match(/required=""/g)).toHaveLength(2);
  });

  it("hydrates edit values and resets the field model when the selected kind changes", () => {
    const announcement = readScheduleDraftFields("announcement", JSON.stringify({ message: { en: "Holiday hours", ar: "ساعات العطلة" } }));
    expect(announcement).toEqual({ english: "Holiday hours", arabic: "ساعات العطلة" });

    const override = readScheduleDraftFields("availability_override", JSON.stringify({ state: "open" }));
    expect(override).toEqual({ override: "open" });

    const weekly = readScheduleDraftFields("weekly_hours", JSON.stringify([{ weekday: 1, startMinute: 570, endMinute: 1050, allDay: false }]));
    expect("days" in weekly && weekly.days?.[1]).toEqual({ weekday: 1, open: true, start: "09:30", end: "17:30" });
    expect("days" in weekly && weekly.days?.[0]).toEqual({ weekday: 0, open: false, start: "09:00", end: "17:00" });
  });
});

