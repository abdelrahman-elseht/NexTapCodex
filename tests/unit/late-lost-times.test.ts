import { describe, expect, it } from "vitest";
import { orderTimes } from "../../workers/phase1-foundation/src/domain/late-lost-times";
import type { SavedOrder } from "../../workers/phase1-foundation/src/domain/order-records";
// Covers the lost orders listed for each kept day: the same ones the day counts, oldest first, without their guest.

const HOUR = 3_600_000, TODAY = "2026-12-31", who = { name: "Mona Guest", phone: "01012345678" };
const order = (hour: number, state: SavedOrder["state"], minor?: number): SavedOrder => ({ id: `${hour}-${state}`, at: hour * HOUR, state, kind: "dine_in", who,
  sale: { table: "4", items: [{ n: "Latte", q: 1 }], ...(minor ? { prices: { subtotal: minor, service: 0, tax: 0, delivery: 0, total: minor, currency: "EGP" } } : {}) } });
const times = (days: Array<[string, SavedOrder[]]>) => orderTimes({ days: new Map(days), broken: new Set() }, { today: TODAY, minutes: 5, hourOf: (at) => at / HOUR });

describe("lost orders of a day", () => {
  it("lists cancelled and never answered orders, oldest first, and names nobody", () => {
    const orders = [order(21, "waiting", 9_000), order(20, "cancelled"), order(19, "ignored", 5_000), order(18, "confirmed", 5_000)];
    const [before, today] = times([["2026-12-30", orders], [TODAY, orders]]);
    const cancelled = { at: 20 * HOUR, hour: 20, reason: "cancelled" };
    expect(before!.lostList).toEqual([cancelled, { at: 21 * HOUR, hour: 21, reason: "unanswered", total: 9_000, currency: "EGP" }]);
    expect(today!.lostList).toEqual([cancelled]);
    expect(JSON.stringify(before)).not.toMatch(/Mona|010123/);
  });

  it("lists 20 at most and still counts them all", () => {
    const [day] = times([["2026-12-30", Array.from({ length: 23 }, (_, hour) => order(22 - hour, "cancelled"))]]);
    expect([day!.lostList!.length, day!.lostList![0]!.hour, Object.keys(day!.lost).length]).toEqual([20, 0, 23]);
  });
});
