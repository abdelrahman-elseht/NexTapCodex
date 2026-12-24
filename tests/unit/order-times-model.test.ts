// The pure part of "Order types and times" (apps/owner/screens/live-editor/editors/order-times-model.ts): the form's
// choices, the line that shows them on a real day, the days a buffer empties and when the notice before Publish is due.
import { describe, expect, it } from "vitest";
import { choiceFrom, dayLine, minutes, preview, publishStartsTimes, timesToSave, typeTimes, weekFromHours, type TypeTimes } from "@/apps/owner/screens/live-editor/editors/order-times-model";
import type { OwnerOrderModes } from "@/workers/phase1-foundation/src/domain/order-modes";
import type { OrderTimes } from "@/workers/phase1-foundation/src/domain/order-times";

// Thursday 24 December 2026, 14:00 in Cairo.
const NOW = new Date("2026-12-24T12:00:00Z");
const THURSDAY = 4;
const week = (start: number, end: number, days = [0, 1, 2, 3, 4, 5, 6]) => days.map((weekday) => ({ weekday, startMinute: start, endMinute: end, allDay: false }));
const hours = (intervals: ReturnType<typeof week>, openingExceptions: NonNullable<OwnerOrderModes["hours"]["openingExceptions"]> = []): OwnerOrderModes["hours"] =>
  ({ openingHours: [], openingWeek: { timezone: "Africa/Cairo", intervals }, openingExceptions });
const data = (over: Partial<OwnerOrderModes> = {}): OwnerOrderModes => ({
  draftRevision: 1, presetOrderModes: ["onsite", "pickup", "delivery"], orderModes: ["onsite", "pickup", "delivery"], tableOrders: true,
  orderTimes: {}, hours: hours(week(540, 1380)), timezone: "Africa/Cairo", followsTimes: false, ordering: true, liveOrders: true, booking: false, ...over,
});
const line = (source: OwnerOrderModes, times: OrderTimes, locale: "en" | "ar" = "en") => dayLine(locale, locale === "en" ? "Delivery" : "التوصيل", preview(source, times, NOW).plan, "delivery", NOW);

describe("a type's form", () => {
  it("keeps the direction in words and the number positive", () => {
    const form = typeTimes({ kind: "hours", open: 30, close: -45 });
    expect(form).toMatchObject({ start: "30", startSide: "after", stop: "45", stopSide: "before" });
    expect(choiceFrom(form)).toEqual({ kind: "hours", open: 30, close: -45 });
    expect(choiceFrom({ ...form, startSide: "before", stopSide: "after" })).toEqual({ kind: "hours", open: -30, close: 45 });
    expect(typeTimes(undefined)).toMatchObject({ kind: "hours", start: "0", startSide: "after", stop: "0", stopSide: "before" });
  });

  it("takes 0 to 120 minutes, Arabic digits too, and nothing else", () => {
    expect(["", "0", "120", "٣٠", "۱۵"].map(minutes)).toEqual([0, 0, 120, 30, 15]);
    expect(["121", "-5", "1.5", "abc", "1000"].map(minutes)).toEqual([null, null, null, null, null]);
  });

  it("stores only what differs from following the hours, keeps a type not shown, and nothing while a number is wrong", () => {
    const forms: Record<string, TypeTimes> = { onsite: typeTimes({ kind: "always" }), delivery: typeTimes(undefined) };
    const stored: OrderTimes = { delivery: { kind: "always" }, pickup: { kind: "always" } };
    expect(timesToSave(stored, forms)).toEqual({ onsite: { kind: "always" }, pickup: { kind: "always" } });
    expect(timesToSave(stored, { delivery: { ...typeTimes(undefined), stop: "500" } })).toBeNull();
  });

  it("starts its own times from the opening hours, a closed day off", () => {
    expect(weekFromHours(hours(week(600, 120, [5, 6])))).toEqual(week(600, 120, [5, 6]));
  });
});

describe("the line that shows the result on a real day", () => {
  it("puts the buffers on today's hours, in both languages", () => {
    const times: OrderTimes = { delivery: { kind: "hours", open: 30, close: -30 } };
    expect(line(data(), times)).toBe("Delivery today: 9:30 AM to 10:30 PM");
    expect(line(data(), times, "ar")).toBe("التوصيل النهارده: 9:30 ص إلى 10:30 م");
    expect(line(data({ hours: hours(week(720, 120)) }), times)).toBe("Delivery today: 12:30 PM to 1:30 AM");
  });

  it("names the next day when today has none, and a closed special date as the reason", () => {
    expect(line(data({ hours: hours(week(540, 1380, [6])) }), {})).toBe("Delivery: closed today. Saturday: 9:00 AM to 11:00 PM");
    const closed = data({ hours: hours(week(540, 1380), [{ from: "2026-12-24", to: "2026-12-24", hours: [] }]) });
    expect(line(closed, {})).toBe("Closed today (special date). Friday: 9:00 AM to 11:00 PM");
    // closed dates close "always on" too
    expect(line(closed, { delivery: { kind: "always" } })).toBe("Closed today (special date). Friday: all day");
    expect(line(data({ hours: hours([]) }), { delivery: { kind: "own", week: [] } })).toBe("Delivery: no time open in the next week");
  });

  it("says all day for a type that is always on", () => {
    expect(line(data(), { delivery: { kind: "always" } })).toBe("Delivery today: all day");
  });

  it("names the days a buffer leaves empty and knows a cafe with no hours", () => {
    const short = data({ hours: hours([...week(540, 1380, [0]), ...week(540, 600, [5])]) });
    expect(preview(short, { delivery: { kind: "hours", open: 60, close: -30 } }, NOW).emptied).toEqual({ delivery: [5] });
    expect(preview(short, {}, NOW).hasHours).toBe(true);
    expect(preview(data({ hours: { openingHours: [] } }), {}, NOW).hasHours).toBe(false);
    expect(THURSDAY).toBe(NOW.getUTCDay());
  });
});

describe("the notice before the first Publish", () => {
  it("is due when the live page does not follow times yet and publishing would block something", () => {
    expect(publishStartsTimes(data(), NOW)).toBe(true);
    expect(publishStartsTimes(data({ followsTimes: true }), NOW)).toBe(false);
    expect(publishStartsTimes(data({ ordering: false }), NOW)).toBe(false);
    expect(publishStartsTimes(data({ orderTimes: { onsite: { kind: "always" }, pickup: { kind: "always" }, delivery: { kind: "always" } } }), NOW)).toBe(false);
  });

  it("is not due with no hours and nothing else set, but is for a type's own times", () => {
    const none = data({ hours: { openingHours: [] } });
    expect(publishStartsTimes(none, NOW)).toBe(false);
    expect(publishStartsTimes({ ...none, orderTimes: { delivery: { kind: "own", week: week(600, 900) } } }, NOW)).toBe(true);
    // the same for a type that is off
    expect(publishStartsTimes({ ...none, orderModes: ["pickup"], orderTimes: { delivery: { kind: "own", week: week(600, 900) } } }, NOW)).toBe(false);
  });

  it("does not count table orders that only show a code", () => {
    expect(publishStartsTimes(data({ orderModes: ["onsite"], liveOrders: false }), NOW)).toBe(false);
  });
});
