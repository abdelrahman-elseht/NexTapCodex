// Covers who came back (domain/returning-customers.ts): an earlier day, a second order on the same day, cancelled orders, no number, a range,
// the 45 kept days and days that could not be read. Every number is made up.
import { describe, expect, it } from "vitest";
import type { SavedOrder } from "../../workers/phase1-foundation/src/domain/order-records";
import { returningCustomers } from "../../workers/phase1-foundation/src/domain/returning-customers";

const TODAY = "2026-11-14", MONA = "01000000001", SARA = "01000000002", ALI = "01000000003";
let id = 0;
const order = (phone?: string, pounds = 100, state: SavedOrder["state"] = "confirmed"): SavedOrder => ({ id: `o${id += 1}`, at: 0, state, kind: "dine_in",
  sale: { table: "1", items: [{ n: "Latte", q: 1 }], prices: { subtotal: pounds * 100, service: 0, tax: 0, delivery: 0, total: pounds * 100, currency: "EGP" } }, ...(phone ? { who: { phone, name: "Guest" } } : {}) });
const count = (days: Record<string, SavedOrder[]>, asked: string, more: { broken?: string[]; ordered?: string[] } = {}) =>
  returningCustomers({ days: new Map(Object.entries(days)), broken: new Set(more.broken ?? []) }, { today: TODAY, days: [asked], ordered: more.ordered ?? [] });

describe("who came back", () => {
  it("counts an earlier day, and by then the second order or more, with what they paid that day", () => {
    const days = { "2026-11-01": [order(MONA), order(SARA)], "2026-11-05": [order(MONA)], "2026-11-13": [order(MONA, 50), order(SARA, 70), order(ALI, 90), order()], "2026-11-14": [order(SARA, 20)] };
    // Sara's order of the day after is not counted for the 13th
    expect(count(days, "2026-11-13")["2026-11-13"]).toEqual({ left: 3, back: 2, second: 1, more: 1, money: { EGP: 12_000 }, looked: 44 });
    expect(count(days, TODAY)[TODAY]).toEqual({ left: 1, back: 1, second: 0, more: 1, money: { EGP: 2_000 }, looked: 45 });
  });

  it("takes two orders on one day as one visit, and counts both once they came before", () => {
    expect(count({ "2026-11-13": [order(MONA), order(MONA)] }, "2026-11-13")["2026-11-13"]).toMatchObject({ left: 1, back: 0, second: 0, more: 0, money: {} });
    expect(count({ "2026-11-12": [order(MONA)], "2026-11-13": [order(MONA), order(MONA)] }, "2026-11-13")["2026-11-13"]).toMatchObject({ left: 1, back: 1, second: 0, more: 1, money: { EGP: 20_000 } });
  });

  it("leaves out orders that were not confirmed, and those with no number", () => {
    const days = { "2026-11-12": [order(MONA, 100, "cancelled"), order(SARA, 100, "ignored"), order(ALI, 100, "waiting"), order()], "2026-11-13": [order(MONA), order(SARA), order(ALI), order(), order("01000000009", 100, "cancelled")] };
    expect(count(days, "2026-11-13")["2026-11-13"]).toMatchObject({ left: 3, back: 0 });
    expect(count({ "2026-11-13": [order()] }, "2026-11-13")["2026-11-13"]).toMatchObject({ left: 0, back: 0, looked: 44 });
  });

  it("finds in a range who came back before it or inside it", () => {
    const days = { "2026-11-02": [order(MONA)], "2026-11-09": [order(MONA, 10), order(SARA, 20), order(ALI, 40), order(ALI, 40)], "2026-11-12": [order(SARA, 30)] }, found = count(days, TODAY);
    expect(found["7"]).toEqual({ left: 3, back: 2, second: 2, more: 0, money: { EGP: 6_000 }, looked: 45 });
    // Mona's first order is inside the 30 days
    expect(found["30"]).toMatchObject({ left: 3, back: 2, money: { EGP: 16_000 } });
    // a day with no order at all has no count
    expect(found[TODAY]).toBeUndefined();
  });

  it("looks back only over the days that are kept, and says how many", () => {
    // the oldest kept day is 1 October; 1 November is the oldest day that can be opened
    const days = { "2026-09-30": [order(MONA)], "2026-10-01": [order(SARA)], "2026-11-01": [order(MONA), order(SARA)] };
    expect(count(days, "2026-11-01")["2026-11-01"]).toMatchObject({ left: 2, back: 1, looked: 32 });
  });

  it("says no number of days when one of them could not be read, and nothing of the day itself", () => {
    const days = { "2026-11-05": [order(MONA)], "2026-11-12": [order(MONA)], "2026-11-13": [order(MONA)] };
    const broken = count(days, "2026-11-12", { broken: ["2026-11-05"] })["2026-11-12"]!;
    expect(broken).toMatchObject({ left: 1, back: 0 });
    expect(broken).not.toHaveProperty("looked");
    // its totals have orders, its full orders are gone
    expect(count(days, "2026-11-12", { ordered: ["2026-11-10"] })["2026-11-12"]).not.toHaveProperty("looked");
    // a later day does not matter
    expect(count(days, "2026-11-12", { broken: ["2026-11-13"] })["2026-11-12"]).toHaveProperty("looked", 43);
    expect(count(days, "2026-11-13", { broken: ["2026-11-13"] })["2026-11-13"]).toBeUndefined();
  });
});
