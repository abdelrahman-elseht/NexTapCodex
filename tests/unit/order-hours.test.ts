// Owns the "Busiest hours" numbers (workers/phase1-foundation/src/domain/order-hours.ts) and their owner-app wording
// (apps/owner/screens/order-hours.tsx latestLine, hourName): hours added over days, ties to the earlier hour, broken rows
// read as empty, the café's own days (not UTC), the newest counted day called "Yesterday", and the tier 3 plan check.
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import type { D1Database } from "@cloudflare/workers-types";
import { busiestHours, pageOrderHours, readByHour } from "../../workers/phase1-foundation/src/domain/order-hours";
import { hourName, latestLine } from "../../apps/owner/screens/order-hours";

const hours = (entries: Record<number, number>) => Array.from({ length: 24 }, (_, hour) => entries[hour] ?? 0);

/** A D1 stand-in over Node's SQLite: prepare, bind, first, all. */
function sqliteD1(file: DatabaseSync): D1Database {
  return { prepare: (query: string) => ({ bind: (...args: unknown[]) => ({
    first: async () => (file.prepare(query).get(...(args as never[])) ?? null),
    all: async () => ({ results: file.prepare(query).all(...(args as never[])) }),
  }) }) } as unknown as D1Database;
}

function database(planTier: string) {
  const file = new DatabaseSync(":memory:");
  file.exec(`CREATE TABLE businesses (id TEXT PRIMARY KEY, plan_tier TEXT);
    CREATE TABLE business_pages (id TEXT PRIMARY KEY, business_id TEXT, timezone TEXT);
    CREATE TABLE page_order_days (page_id TEXT, day TEXT, orders INTEGER, by_hour TEXT, PRIMARY KEY (page_id, day));`);
  file.prepare("INSERT INTO businesses VALUES ('biz', ?)").run(planTier);
  file.prepare("INSERT INTO business_pages VALUES ('branch', 'biz', 'Africa/Cairo')").run();
  const day = (pageId: string, date: string, entries: Record<number, number>) => file.prepare("INSERT INTO page_order_days VALUES (?,?,?,?)")
    .run(pageId, date, Object.values(entries).reduce((a, b) => a + b, 0), JSON.stringify(hours(entries)));
  return { db: sqliteD1(file), day };
}

describe("busiest order hours", () => {
  it("adds the hours over days and names the three busiest, a tie going to the earlier hour", () => {
    const summary = busiestHours([{ day: "2026-12-17", orders: 6, byHour: hours({ 9: 1, 13: 3, 21: 2 }) },
      { day: "2026-12-18", orders: 5, byHour: hours({ 13: 1, 20: 2, 21: 2 }) }, { day: "2026-12-16", orders: 0, byHour: hours({}) }]);
    expect(summary.busiest).toEqual([{ hour: 13, orders: 4 }, { hour: 21, orders: 4 }, { hour: 20, orders: 2 }]);
    expect(summary.orders).toBe(11);
    expect(summary.daysWithOrders).toBe(2);
    expect(summary.byHour[21]).toBe(4);
  });

  it("reads a broken or wrong-length row as no orders", () => {
    expect(readByHour("not json")).toEqual(hours({}));
    expect(readByHour("[1,2,3]")).toEqual(hours({}));
    expect(readByHour(JSON.stringify(hours({ 5: -1 })))).toEqual(hours({}));
    expect(readByHour(JSON.stringify(hours({ 5: 2 })))[5]).toBe(2);
  });

  it("reads the last N days on the café's calendar, keeps other pages out, and gives the newest day on its own", async () => {
    const { db, day } = database("T3");
    day("branch", "2026-12-11", { 10: 9 }); // 8 days back from the 19th: outside a 7-day range
    day("branch", "2026-12-15", { 13: 2, 21: 1 });
    day("branch", "2026-12-18", { 21: 4, 9: 1 });
    day("other", "2026-12-18", { 3: 50 });
    // 23:30 UTC on Dec 18 is already Dec 19 in Cairo, so yesterday is the 18th and the range starts on the 13th
    const report = await pageOrderHours(db, { businessId: "biz", pageId: "branch", lastDays: 7, now: new Date("2026-12-18T23:30:00Z") });
    expect(report).toMatchObject({ status: "available", fromDay: "2026-12-13", throughDay: "2026-12-19", yesterday: "2026-12-18" });
    if (report?.status !== "available") throw new Error("expected numbers");
    expect(report.summary.busiest).toEqual([{ hour: 21, orders: 5 }, { hour: 13, orders: 2 }, { hour: 9, orders: 1 }]);
    expect(report.summary.orders).toBe(8);
    expect(report.latestDay).toMatchObject({ day: "2026-12-18", busiest: [{ hour: 21, orders: 4 }, { hour: 9, orders: 1 }] });
  });

  it("says which tier has it below tier 3, refuses a range out of bounds, and finds no page of another business", async () => {
    expect(await pageOrderHours(database("T2").db, { businessId: "biz", pageId: "branch", lastDays: 7 }))
      .toMatchObject({ status: "not_in_plan", requiredTier: 3 });
    await expect(pageOrderHours(database("T4").db, { businessId: "biz", pageId: "branch", lastDays: 91 })).rejects.toMatchObject({ code: "invalid_analytics_range" });
    expect(await pageOrderHours(database("T4").db, { businessId: "other-biz", pageId: "branch", lastDays: 7 })).toBeNull();
  });

  it("words the newest day for the owner: Yesterday when it is, else the date", () => {
    const latestDay = { day: "2026-12-18", busiest: [{ hour: 21, orders: 12 }], byHour: hours({ 21: 12 }), orders: 12, daysWithOrders: 1 };
    expect(latestLine({ yesterday: "2026-12-18", latestDay }, "en")).toBe("Yesterday, your busiest hour was 9 PM (12 orders).");
    expect(latestLine({ yesterday: "2026-12-18", latestDay }, "ar")).toContain("أمس");
    expect(latestLine({ yesterday: "2026-12-19", latestDay }, "en")).toBe("Friday, December 18, your busiest hour was 9 PM (12 orders).");
    expect(latestLine({ yesterday: "2026-12-18", latestDay: null }, "en")).toBeNull();
    expect(hourName(0, "en")).toBe("12 AM");
    expect(hourName(13, "en")).toBe("1 PM");
  });
});
