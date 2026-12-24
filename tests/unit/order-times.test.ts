import { describe, expect, it } from "vitest";
import { siteOrderRule, type OrderType } from "../../workers/phase1-foundation/src/domain/order-rule";
import { compileOrderPlan, parseOrderTimes, type OrderTimes } from "../../workers/phase1-foundation/src/domain/order-times";
import { applyScheduleEffectsToSnapshot } from "../../workers/phase1-foundation/src/domain/schedule-effects";
import { validateProfileContentFields } from "../../workers/phase1-foundation/src/domain/profile-validation";
import { northsideProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import type { BusinessProfileViewModel } from "../../workers/phase1-foundation/src/profile-ui/profile-view-model";

// Compiling the owner's ordering times, checked through the one rule at real times. 2026-12-14 is a Monday; Cairo is UTC+2.
type Week = NonNullable<BusinessProfileViewModel["openingWeek"]>["intervals"];
const cairo = (time: string, date = "2026-12-14") => Date.parse(`${date}T${time}:00+02:00`);
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const on = (weekday: number, from: string, to: string): Week[number] => ({ weekday, startMinute: minutes(from), endMinute: minutes(to), allDay: false });
const daily = (from: string, to: string): Week => [0, 1, 2, 3, 4, 5, 6].map((day) => on(day, from, to));
const exception = (from: string, ranges: Array<[string, string]>, to = from) =>
  ({ from, to, hours: ranges.map(([start, end]) => ({ startMinute: minutes(start), endMinute: minutes(end) })) });

function cafe(week: Week | null, extra: Partial<BusinessProfileViewModel> = {}): BusinessProfileViewModel {
  const base: BusinessProfileViewModel = { ...northsideProfile, openingHours: [] };
  delete base.openingWeek;
  delete base.openingExceptions;
  return { ...base, ...(week ? { openingWeek: { timezone: "Africa/Cairo", intervals: week } } : {}), ...extra };
}

function compiled(profile: BusinessProfileViewModel, now = cairo("08:00")) {
  const { plan, emptied } = compileOrderPlan(profile, { now: new Date(now), on: true });
  // Pickup is judged by its pickup time, so it is asked for the same moment.
  return { plan, emptied, at: (mode: OrderType, time: string, date = "2026-12-14") => siteOrderRule(plan, null, mode, cairo(time, date), `${date}T${time}`) };
}

const buffers = (open: number, close: number): OrderTimes => ({ delivery: { kind: "hours", open, close } });

describe("compiling the ordering times", () => {
  it("follows the opening hours by default and moves only the type with a buffer", () => {
    const { at, emptied } = compiled(cafe(daily("09:00", "23:00"), { orderTimes: buffers(30, -60) }));
    expect(at("dine_in", "22:30")).toMatchObject({ ok: true, last: cairo("23:05") });
    expect(at("delivery", "09:15")).toMatchObject({ ok: false, why: "hours", from: cairo("09:30") });
    expect(at("delivery", "21:00")).toMatchObject({ ok: true, last: cairo("22:05") });
    expect(at("delivery", "22:30")).toMatchObject({ ok: false, from: cairo("09:30", "2026-12-15") });
    expect(emptied).toEqual({});
  });

  it("applies the buffers to each shift", () => {
    const { at } = compiled(cafe([...daily("09:00", "12:00"), ...daily("16:00", "22:00")], { orderTimes: buffers(15, -15) }));
    expect(at("delivery", "09:05").ok).toBe(false);
    expect(at("delivery", "11:50")).toMatchObject({ ok: false, from: cairo("16:15") });
    expect(at("delivery", "16:20")).toMatchObject({ ok: true, last: cairo("21:50") });
  });

  it("carries a buffer over midnight, both ways", () => {
    const late = compiled(cafe(daily("18:00", "04:00"), { orderTimes: buffers(0, -20) }));
    expect(late.at("delivery", "03:39")).toMatchObject({ ok: true, last: cairo("03:45") });
    expect(late.at("delivery", "03:45").ok).toBe(false);
    const early = compiled(cafe([on(2, "00:00", "02:00")], { orderTimes: buffers(-30, 0) }));
    expect(early.at("delivery", "23:45", "2026-12-14")).toMatchObject({ ok: true, last: cairo("02:05", "2026-12-15") });
    expect(early.at("delivery", "23:15", "2026-12-14").ok).toBe(false);
  });

  it("does not close a café between a window and the one that carries it past midnight", () => {
    const { at } = compiled(cafe([on(1, "18:00", "00:00"), on(2, "00:00", "02:00")], { orderTimes: buffers(30, -30) }));
    expect(at("delivery", "18:15").ok).toBe(false);
    expect(at("delivery", "00:10", "2026-12-15")).toMatchObject({ ok: true, last: cairo("01:35", "2026-12-15") });
  });

  it.each([
    ["all day", [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: 0, endMinute: 1440, allDay: true }))],
    ["the same time twice", daily("09:00", "09:00")],
    ["two touching windows", [...daily("00:00", "12:00"), ...daily("12:00", "00:00")]],
    ["two windows that cover the day", [...daily("06:00", "18:00"), ...daily("18:00", "06:00")]],
  ])("ignores a buffer on a 24-hour day: %s", (_name, week) => {
    const { at, emptied } = compiled(cafe(week, { orderTimes: buffers(120, -120) }));
    for (const time of ["00:30", "05:30", "09:30", "12:30", "23:30"]) expect(at("delivery", time, "2026-12-15"), time).toMatchObject({ ok: true, last: null });
    expect(emptied).toEqual({});
  });

  it("closes a window a buffer empties and names the weekday", () => {
    const week = [...daily("09:00", "23:00").filter((day) => day.weekday !== 5), on(5, "12:00", "13:00")];
    const { at, emptied } = compiled(cafe(week, { orderTimes: buffers(60, -30), openingExceptions: [exception("2026-12-16", [["10:00", "11:00"]])] }));
    expect(emptied).toEqual({ delivery: [5] });
    expect(at("delivery", "12:30", "2026-12-18")).toMatchObject({ ok: false, from: cairo("10:00", "2026-12-19") });
    expect(at("pickup", "12:30", "2026-12-18").ok).toBe(true);
    expect(at("delivery", "10:30", "2026-12-16").ok).toBe(false);
  });

  const own: OrderTimes = { delivery: { kind: "own", week: daily("13:00", "20:00") }, pickup: { kind: "always" } };

  it("keeps a type's own times apart from the hours, the buffers and other special hours", () => {
    const profile = cafe(daily("09:00", "23:00"), { orderTimes: own, openingExceptions: [exception("2026-12-15", [["15:00", "16:00"]])] });
    const { at } = compiled(profile);
    expect(at("delivery", "12:00").ok).toBe(false);
    expect(at("delivery", "19:00", "2026-12-15").ok).toBe(true);
    expect(at("dine_in", "19:00", "2026-12-15").ok).toBe(false);
    expect(at("pickup", "03:00")).toMatchObject({ ok: true, last: null });
  });

  it("moves a type that follows the hours, with its buffer, on a date with other hours", () => {
    const { at } = compiled(cafe(daily("09:00", "23:00"), { orderTimes: buffers(30, 0), openingExceptions: [exception("2026-12-15", [["15:00", "18:00"]])] }));
    expect(at("delivery", "15:15", "2026-12-15")).toMatchObject({ ok: false, from: cairo("15:30", "2026-12-15") });
    expect(at("delivery", "17:00", "2026-12-15")).toMatchObject({ ok: true, last: cairo("18:05", "2026-12-15") });
  });

  it("closes every type on a closed date, always on included", () => {
    const { at } = compiled(cafe(daily("09:00", "23:00"), { orderTimes: own, openingExceptions: [exception("2026-12-15", [])] }));
    for (const mode of ["dine_in", "delivery", "pickup"] as const) expect(at(mode, "14:00", "2026-12-15"), mode).toMatchObject({ ok: false });
    expect(at("pickup", "03:00", "2026-12-16").ok).toBe(true);
  });

  it("keeps a day with other hours open inside a longer closed range, for own and always on too", () => {
    const dates = [exception("2026-12-14", [], "2026-12-20"), exception("2026-12-16", [["10:00", "12:00"]])];
    const { at } = compiled(cafe(daily("09:00", "23:00"), { orderTimes: own, openingExceptions: dates }));
    expect(at("delivery", "14:00", "2026-12-15").ok).toBe(false);
    expect(at("delivery", "14:00", "2026-12-16").ok).toBe(true);
    expect(at("pickup", "03:00", "2026-12-16").ok).toBe(true);
    expect(at("dine_in", "11:00", "2026-12-16").ok).toBe(true);
    expect(at("dine_in", "14:00", "2026-12-16").ok).toBe(false);
  });

  it("lets last night run out on a day closed today", () => {
    const { at } = compiled(cafe(daily("18:00", "02:00"), { openingExceptions: [exception("2026-12-14", [])] }), cairo("00:30"));
    expect(at("delivery", "01:00").ok).toBe(true);
    expect(at("delivery", "19:00").ok).toBe(false);
  });

  it("is always open for a type that follows hours when the café has none, except on a closed date", () => {
    const none = compiled(cafe(null));
    expect(none.plan.m).toEqual({});
    expect(none.at("delivery", "03:00").ok).toBe(true);
    const closed = compiled(cafe(null, { openingExceptions: [exception("2026-12-15", [])] }));
    expect(closed.at("delivery", "03:00").ok).toBe(true);
    expect(closed.at("delivery", "12:00", "2026-12-15").ok).toBe(false);
  });

  /** The profile as a publish holds it while an open or closed schedule is live. */
  const live = (state: "open" | "closed", endsAtUtc: string, profile: BusinessProfileViewModel) => applyScheduleEffectsToSnapshot({
    profile: { ...profile, language: "en" }, catalog: null,
    effects: [{ kind: "availability_override", generation: 1, timezone: "UTC", payload: { state }, endsAtUtc }],
  }).profile;
  const hoursAndOwn = cafe(daily("09:00", "23:00"), { orderTimes: { delivery: { kind: "own", week: daily("13:00", "20:00") } },
    openingExceptions: [exception("2026-12-15", [])] });

  it("closes every type under a live closed schedule until its end, though the page is republished late", () => {
    const { at, plan } = compiled(live("closed", "2026-12-14T14:00:00.000Z", hoursAndOwn));
    expect(plan.o).toEqual([0, cairo("16:00"), "2026-12-14T16:00"]);
    expect(at("dine_in", "14:00")).toMatchObject({ ok: false, why: "hours", from: cairo("16:00") });
    expect(at("delivery", "14:00")).toMatchObject({ ok: false, from: cairo("16:00") });
    expect(at("dine_in", "16:00").ok).toBe(true);
    expect(at("delivery", "16:00").ok).toBe(true);
  });

  it("opens the types that follow hours under a live open schedule, a closed date included, and leaves own times", () => {
    const { at } = compiled(live("open", "2026-12-15T12:00:00.000Z", hoursAndOwn));
    expect(at("dine_in", "08:00").ok).toBe(true);
    expect(at("pickup", "09:00", "2026-12-15").ok).toBe(true);
    expect(at("delivery", "08:00").ok).toBe(false);
    expect(at("delivery", "14:00", "2026-12-15").ok).toBe(false);
  });

  it("holds a stored schedule with no end until a publish without it", () => {
    const closed = compiled(live("closed", "", hoursAndOwn));
    expect(closed.plan.o).toBeUndefined();
    expect(closed.at("delivery", "14:00")).toMatchObject({ ok: false, from: null, state: { at: null } });
    const opened = compiled(live("open", "", hoursAndOwn));
    expect(opened.at("dine_in", "03:00").ok).toBe(true);
    expect(opened.at("delivery", "03:00").ok).toBe(false);
  });

  it("blocks nothing on a page the owner has not turned it on for", () => {
    const { plan, emptied } = compileOrderPlan(live("closed", "2026-12-14T14:00:00.000Z", hoursAndOwn), { now: new Date(cairo("08:00")), on: false });
    expect(plan).toEqual({ on: 1, tz: "Africa/Cairo", at: cairo("08:00"), m: {} });
    expect(emptied).toEqual({});
  });

  it("uses the page's time zone for own times when no hours gave one", () => {
    const { plan } = compileOrderPlan(cafe(null, { pageTimeZone: "Asia/Riyadh", orderTimes: own }), { now: new Date(cairo("08:00")), on: true });
    expect(plan.tz).toBe("Asia/Riyadh");
  });
});

describe("the owner's ordering times choice", () => {
  it.each([
    ["an unknown type", { dine_in: { kind: "always" } }],
    ["a buffer past two hours", { delivery: { kind: "hours", open: 121, close: 0 } }],
    ["a part of a minute", { delivery: { kind: "hours", open: 0, close: 1.5 } }],
    ["a missing buffer", { delivery: { kind: "hours", open: 0 } }],
    ["a stored off", { delivery: { kind: "off" } }],
    ["a bad interval", { pickup: { kind: "own", week: [{ weekday: 7, startMinute: 0, endMinute: 60, allDay: false }] } }],
  ])("refuses %s when the draft is saved", (_name, orderTimes) => {
    expect(() => validateProfileContentFields({ orderTimes })).toThrow("invalid_order_times");
  });

  it("keeps a valid choice and follows the hours for a stored one that is not", () => {
    const valid = { onsite: { kind: "hours", open: -120, close: 120 }, delivery: { kind: "own", week: [] }, pickup: { kind: "always" } };
    expect(parseOrderTimes(valid)).toEqual(valid);
    const { at } = compiled(cafe(daily("09:00", "23:00"), { orderTimes: { delivery: { kind: "off" } } as unknown as OrderTimes }));
    expect(at("delivery", "08:00")).toMatchObject({ ok: false, from: cairo("09:00") });
  });
});
