import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { OwnerScheduleDraftFields, ownerScheduleDraft, readOwnerScheduleFields } from "@/apps/owner/schedule-editor";
import { ownerScheduleSaveEnvelope } from "@/apps/owner/schedule-envelope";

describe("owner schedule draft editor", () => {
  it("renders accessible weekday time controls in English and Arabic", () => {
    const en = renderToStaticMarkup(<OwnerScheduleDraftFields kind="weekly_hours" value={[]} onChange={vi.fn()} locale="en" />);
    expect(en.match(/type="checkbox"/g)).toHaveLength(7);
    expect(en.match(/type="time"/g)).toHaveLength(14);
    expect(en).toContain('aria-label="Opens Sunday"');
    expect(en).toContain('aria-label="Closes Monday"');
    const ar = renderToStaticMarkup(<OwnerScheduleDraftFields kind="weekly_hours" value={[]} onChange={vi.fn()} locale="ar" />);
    expect(ar).toContain('aria-label="يفتح الأحد"');
    expect(ar).toContain("ساعات العمل الأسبوعية");
  });

  it("hydrates weekly entries and serializes the established interval shape", () => {
    const fields = readOwnerScheduleFields("weekly_hours", [{ weekday: 1, startMinute: 570, endMinute: 1050, allDay: false }]);
    expect(fields.days[1]).toEqual({ open: true, start: "09:30", end: "17:30" });
    expect(fields.days[0]?.open).toBe(false);
    expect(ownerScheduleDraft("weekly_hours", fields)).toEqual([{ weekday: 1, startMinute: 570, endMinute: 1050, allDay: false }]);
  });

  it("round-trips weekly local wall-clock minutes across a DST boundary", () => {
    // The editor contract stores weekday-local minutes; conversion to UTC belongs
    // to the schedule envelope, where timezone/offset are explicit.
    const beforeTransition = { weekday: 6, startMinute: 555, endMinute: 645, allDay: false };
    const afterTransition = { weekday: 0, startMinute: 555, endMinute: 645, allDay: false };
    const fields = readOwnerScheduleFields("weekly_hours", [beforeTransition, afterTransition]);

    expect(fields.days[6]).toEqual({ open: true, start: "09:15", end: "10:45" });
    expect(fields.days[0]).toEqual({ open: true, start: "09:15", end: "10:45" });
    const serializedWeekly = ownerScheduleDraft("weekly_hours", fields) as Array<{
      weekday: number;
      startMinute: number;
      endMinute: number;
      allDay: boolean;
    }>;
    const draftByWeekday = Object.fromEntries(serializedWeekly.map((entry) => [entry.weekday, entry]));
    expect(draftByWeekday).toEqual({
      0: afterTransition,
      6: beforeTransition,
    });
  });

  it("keeps date-override state independent of its explicit timezone and offset envelope", () => {
    const fields = readOwnerScheduleFields("availability_override", { state: "open" });

    // DST-adjacent instants are carried by the schedule record, not transformed
    // by this typed payload editor.
    expect(ownerScheduleDraft("availability_override", fields)).toEqual({ state: "open" });
    expect(fields.override).toBe("open");
  });

  it("preserves owner schedule envelope metadata and typed drafts through edit, save, and reload", () => {
    const weekly = {
      id: "weekly", kind: "weekly_hours" as const, pageId: "page", state: "draft", revision: 3, generation: 2,
      timezone: "Europe/Berlin", allDay: false, localStart: "01:45", localEnd: "03:15",
      selectedUtcOffset: "+01:00", startsAtUtc: "2026-03-29T01:45:00+01:00", endsAtUtc: "2026-03-29T03:15:00+02:00",
      draft: [{ weekday: 0, startMinute: 105, endMinute: 195, allDay: false }],
    };
    const weeklyFields = readOwnerScheduleFields(weekly.kind, weekly.draft);
    const savedWeekly = ownerScheduleSaveEnvelope({
      kind: weekly.kind, expectedRevision: weekly.revision, expectedGeneration: weekly.generation,
      timezone: weekly.timezone, allDay: weekly.allDay, selectedUtcOffset: weekly.selectedUtcOffset,
      startsAtUtc: weekly.startsAtUtc, endsAtUtc: weekly.endsAtUtc,
      draft: ownerScheduleDraft(weekly.kind, weeklyFields), idempotencyKey: "weekly-save", existing: weekly,
    });
    expect(savedWeekly).toMatchObject({
      timezone: "Europe/Berlin", selectedUtcOffset: "+01:00", localStart: "01:45", localEnd: "03:15",
      startsAtUtc: "2026-03-29T01:45:00+01:00", endsAtUtc: "2026-03-29T03:15:00+02:00",
      draft: weekly.draft,
    });
    const reloadedWeekly = { ...weekly, ...savedWeekly };
    expect(ownerScheduleDraft(reloadedWeekly.kind, readOwnerScheduleFields(reloadedWeekly.kind, reloadedWeekly.draft))).toEqual(weekly.draft);
    expect(reloadedWeekly).toMatchObject({ timezone: weekly.timezone, selectedUtcOffset: weekly.selectedUtcOffset, localStart: weekly.localStart, localEnd: weekly.localEnd, startsAtUtc: weekly.startsAtUtc, endsAtUtc: weekly.endsAtUtc });

    const override = { ...weekly, id: "override", kind: "availability_override" as const, draft: { state: "open" }, startsAtUtc: "2026-10-25T02:15:00+02:00", endsAtUtc: "2026-10-25T02:45:00+01:00", localStart: "02:15", localEnd: "02:45", selectedUtcOffset: "+02:00" };
    const overrideFields = readOwnerScheduleFields(override.kind, override.draft);
    const savedOverride = ownerScheduleSaveEnvelope({
      kind: override.kind, expectedRevision: override.revision, expectedGeneration: override.generation,
      timezone: override.timezone, allDay: override.allDay, selectedUtcOffset: override.selectedUtcOffset,
      startsAtUtc: override.startsAtUtc, endsAtUtc: override.endsAtUtc,
      draft: ownerScheduleDraft(override.kind, overrideFields), idempotencyKey: "override-save", existing: override,
    });
    const reloadedOverride = { ...override, ...savedOverride };
    expect(reloadedOverride).toMatchObject({ timezone: "Europe/Berlin", selectedUtcOffset: "+02:00", localStart: "02:15", localEnd: "02:45", startsAtUtc: override.startsAtUtc, endsAtUtc: override.endsAtUtc, draft: { state: "open" } });
    expect(ownerScheduleDraft(reloadedOverride.kind, readOwnerScheduleFields(reloadedOverride.kind, reloadedOverride.draft))).toEqual({ state: "open" });
  });

  it("drops a whole-day schedule's kept wall times once All day is turned off", () => {
    const sent = ownerScheduleSaveEnvelope({ kind: "availability_override", expectedRevision: 1, expectedGeneration: 0, timezone: "Africa/Cairo",
      allDay: false, selectedUtcOffset: "+02:00", startsAtUtc: "2027-01-05T08:00:00.000Z", endsAtUtc: "2027-01-05T12:00:00.000Z",
      draft: { state: "closed" }, idempotencyKey: "k", existing: { allDay: true, localStart: "00:00", localEnd: "00:00" } });
    expect(sent).toMatchObject({ localStart: null, localEnd: null });
  });

  it("hydrates override and bilingual announcement values", () => {
    expect(readOwnerScheduleFields("availability_override", { state: "open" }).override).toBe("open");
    const announcement = readOwnerScheduleFields("announcement", { message: { en: "Holiday hours", ar: "ساعات العطلة" } });
    expect(announcement).toMatchObject({ english: "Holiday hours", arabic: "ساعات العطلة" });
    expect(ownerScheduleDraft("announcement", announcement)).toEqual({ message: { en: "Holiday hours", ar: "ساعات العطلة" } });
  });

  it("switches the hydrated field model cleanly between schedule kinds", () => {
    const weekly = readOwnerScheduleFields("weekly_hours", [{ weekday: 2, startMinute: 600, endMinute: 900, allDay: false }]);
    expect(weekly.days[2]).toMatchObject({ open: true, start: "10:00", end: "15:00" });
    const announcement = readOwnerScheduleFields("announcement", { message: { en: "Notice", ar: "تنبيه" } });
    expect(announcement.days.every((day) => !day.open)).toBe(true);
    expect(announcement).toMatchObject({ english: "Notice", arabic: "تنبيه", override: "closed" });
    expect(ownerScheduleDraft("availability_override", announcement)).toEqual({ state: "closed" });
  });

  it("requires localized labels and both language fields for announcements", () => {
    const html = renderToStaticMarkup(<OwnerScheduleDraftFields kind="announcement" value={{ message: { en: "Sale", ar: "عرض" } }} onChange={vi.fn()} locale="ar" />);
    expect(html).toContain('for="owner-announcement-en"');
    expect(html).toContain('for="owner-announcement-ar"');
    expect(html.match(/required=""/g)).toHaveLength(2);
  });
});
