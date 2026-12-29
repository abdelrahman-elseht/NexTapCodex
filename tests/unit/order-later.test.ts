// Owns the rules of an order for a later time (workers/phase1-foundation/src/domain/order-later.ts): the owner's setting, which times can
// be booked, and when staff start: the food's own preparation time, and the way there for a delivery. Excludes the order book
// (tests/integration/phase1-order-later.test.ts).
import { describe, expect, it } from "vitest";
import { cafeInstant, laterOrder, laterRefused, ORDER_REMOTE_DEFAULT, orderRemoteOf, parseOrderRemote, type OrderRemote } from "../../workers/phase1-foundation/src/domain/order-later";
import { compileOrderPlan } from "../../workers/phase1-foundation/src/domain/order-times";
import type { BusinessProfileViewModel } from "../../workers/phase1-foundation/src/profile-ui/profile-view-model";

const zone = "Africa/Cairo";
/** January in Cairo is UTC+2. */
const cairo = (wall: string) => Date.parse(`${wall}:00+02:00`);
const week = (startMinute: number, endMinute: number) => [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute, endMinute, allDay: false }));
const plan = (hours: ReturnType<typeof week>) => JSON.stringify(compileOrderPlan({ openingHours: [], pageTimeZone: zone, openingWeek: { timezone: zone, intervals: hours } } as unknown as BusinessProfileViewModel,
  { now: new Date(cairo("2027-01-01T12:00")), on: true }).plan);
/** 6 PM to 1 AM. */
const evenings = plan(week(18 * 60, 60));
const ask = (wall: string, more: Partial<Parameters<typeof laterOrder>[0]> = {}) => laterOrder({ wall, mode: "delivery", remote: ORDER_REMOTE_DEFAULT, planJson: evenings, stopsJson: null, timeZone: zone,
  prepMinutes: 20, now: cairo("2027-01-12T19:00"), ...more });

describe("the owner's delivery and pickup setting", () => {
  it("is the cashier app, a week ahead and 15 minutes on the way until the owner changes it", () => {
    expect(parseOrderRemote(undefined)).toEqual({ via: "app", days: 7, trip: 15 });
    expect(orderRemoteOf('{"via":"whatsapp","days":0,"trip":40}')).toEqual({ via: "whatsapp", days: 0, trip: 40 });
    for (const bad of ["{", '{"via":"sms","days":7,"trip":15}']) expect(orderRemoteOf(bad)).toEqual(ORDER_REMOTE_DEFAULT);
  });
  it("refuses what it does not know", () => {
    for (const bad of [{ via: "app", days: 2, trip: 15 }, { via: "app", days: 7, trip: 4 }, { via: "app", days: 7, trip: 181 }, { via: "app", days: 7, trip: 15.5 }, { via: "app", days: 7, trip: 15, more: 1 }, "app"]) {
      expect(() => parseOrderRemote(bad)).toThrow("invalid_order_remote");
    }
  });
});

describe("a time on the café's clock", () => {
  it("is an instant, in winter, in summer and over the change", () => {
    expect(cafeInstant("2027-01-12T23:30", zone)).toBe(cairo("2027-01-12T23:30"));
    expect(cafeInstant("2027-07-12T23:30", zone)).toBe(Date.parse("2027-07-12T23:30:00+03:00"));
    // Friday 30 April 2027 starts at 1:00: 0:30 does not exist
    expect(cafeInstant("2027-04-30T00:30", zone)).toBe(Date.parse("2027-04-30T01:30:00+03:00"));
    for (const bad of ["2027-02-30T10:00", "2027-01-12T24:00", "tonight", "2027-01-12"]) expect(cafeInstant(bad, zone), bad).toBeNull();
  });
});

describe("booking a later time", () => {
  const times = (due: string, start: string, remind = start) => ({ times: { due: cairo(due), start: cairo(start), remind: cairo(remind) } });
  it("starts a delivery by the food's own time and the way, and a pickup by the food's alone", () => {
    expect(ask("2027-01-12T23:00")).toEqual(times("2027-01-12T23:00", "2027-01-12T22:25"));
    expect(ask("2027-01-12T23:00", { mode: "pickup" })).toEqual(times("2027-01-12T23:00", "2027-01-12T22:40"));
    expect(ask("2027-01-12T23:00", { remote: { via: "app", days: 7, trip: 40 } })).toEqual(times("2027-01-12T23:00", "2027-01-12T22:00"));
    // no time on the items and none set by the café: 15 minutes
    expect(ask("2027-01-12T23:00", { prepMinutes: null })).toEqual(times("2027-01-12T23:00", "2027-01-12T22:30"));
  });
  it("keeps a start already past, so staff are told at once", () => {
    expect(ask("2027-01-12T19:20")).toEqual(times("2027-01-12T19:20", "2027-01-12T18:45"));
  });
  it("tells staff as the café opens when it is closed at the start", () => {
    expect(ask("2027-01-13T18:10")).toEqual(times("2027-01-13T18:10", "2027-01-13T17:35", "2027-01-13T18:00"));
    expect(ask("2027-01-13T18:00", { mode: "pickup" })).toEqual(times("2027-01-13T18:00", "2027-01-13T17:40"));
  });
  it("is an ordinary order when the time is here or past", () => {
    expect(ask("2027-01-12T19:00")).toEqual({ times: null });
    expect(ask("2027-01-12T18:30", { remote: { via: "app", days: 0, trip: 15 } })).toEqual({ times: null });
  });
  it("takes any minute the café is open, past midnight included, and no other", () => {
    for (const open of ["2027-01-12T23:59", "2027-01-13T00:30", "2027-01-13T01:00", "2027-01-18T18:07"]) expect(ask(open), open).toHaveProperty("times.due");
    for (const closed of ["2027-01-13T01:01", "2027-01-13T12:00", "2027-01-13T17:59"]) expect(ask(closed), closed).toEqual({ refused: "closed" });
    expect(ask("2027-01-13T12:00", { planJson: null })).toHaveProperty("times.due");
  });
  it("goes as many days ahead as the owner allows, the last evening's night included", () => {
    expect(ask("2027-01-19T00:30")).toHaveProperty("times.due");
    expect(ask("2027-01-19T18:30")).toEqual({ refused: "far" });
    const today: OrderRemote = { via: "app", days: 1, trip: 15 };
    expect(ask("2027-01-12T23:00", { remote: today })).toHaveProperty("times.due");
    expect(ask("2027-01-13T00:30", { remote: today })).toHaveProperty("times.due");
    expect(ask("2027-01-13T19:00", { remote: today })).toEqual({ refused: "far" });
    expect(ask("2027-01-12T23:00", { remote: { via: "app", days: 0, trip: 15 } })).toEqual({ refused: "off" });
  });
  it("refuses a type the owner stopped until after that time", () => {
    const now = cairo("2027-01-12T19:00"), stop = (until: number | null) => JSON.stringify({ delivery: { from: now - 60_000, until } });
    expect(ask("2027-01-12T23:00", { stopsJson: stop(null) })).toEqual({ refused: "stopped" });
    expect(ask("2027-01-12T23:00", { stopsJson: stop(cairo("2027-01-13T05:00")) })).toEqual({ refused: "stopped" });
    expect(ask("2027-01-12T23:00", { stopsJson: stop(cairo("2027-01-12T19:30")) })).toHaveProperty("times.due");
    expect(ask("2027-01-12T23:00", { stopsJson: stop(null), mode: "pickup" })).toHaveProperty("times.due");
  });
  it("says why in both languages, in the shape the page already reads", () => {
    expect(laterRefused("closed", "delivery", "en")).toMatchObject({ error: "order_limit", closed: 1, message: "Delivery is closed at that time. Choose another time." });
    expect(laterRefused("off", "pickup", "ar", true).message).toBe("الحجز لوقت لاحق غير متاح الآن. اختر في أقرب وقت.");
  });
});
