// Owns the page order book's own rules (workers/phase1-foundation/src/domain/order-book.ts and order-book-object.ts):
// the schema version kept in the object, the time-ordered key seeded from the stored maximum, the nightly totals per local
// day (written once, never added to), the nightly wake time around clock changes, and the object's alarm (totals, then
// cleanup, then sleep when no row is left). The rows sit in Node's SQLite as they do in the Durable Object's.
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { D1Database } from "@cloudflare/workers-types";
import { dayIn, migrateOrderBook, nextNightlyRun, OrderBook, type OrderSql } from "../../workers/phase1-foundation/src/domain/order-book";
import { guardRetentionMs } from "../../workers/phase1-foundation/src/domain/pager-order-guard";
import { fakeOrderBook } from "../fixtures/order-book-object-fake";

function memorySql(): OrderSql & { file: DatabaseSync } {
  const file = new DatabaseSync(":memory:");
  const bind = (args: unknown[]) => args.map((value) => value === undefined ? null : value) as never[];
  return {
    file,
    all: async <T>(query: string, ...args: unknown[]) => {
      const statement = file.prepare(query);
      if (statement.columns().length > 0) return statement.all(...bind(args)) as T[];
      statement.run(...bind(args));
      return [] as T[];
    },
    run: async (query: string, ...args: unknown[]) => Number(file.prepare(query).run(...bind(args)).changes),
  };
}

/** A D1 stand-in that keeps page_order_days rows by (page, day), as the upsert would. */
function daysTable() {
  const rows = new Map<string, unknown[]>();
  const db = {
    prepare: () => ({ bind: (...args: unknown[]) => ({ args }) }),
    batch: async (statements: Array<{ args: unknown[] }>) => {
      for (const { args } of statements) rows.set(`${args[0]}|${args[1]}`, args);
      return statements.map(() => ({ meta: {} }));
    },
  } as unknown as D1Database;
  return { db, rows };
}

const cairo = "Africa/Cairo";
// 2026-12-10 in Cairo (UTC+2): local 09:30 is 07:30Z.
const at = (localHour: number, minutes = 0) => Date.UTC(2026, 11, 10, localHour - 2, minutes);

afterEach(() => { vi.useRealTimers(); });

describe("order book schema and keys", () => {
  it("keeps the schema version and runs each migration once", async () => {
    const sql = memorySql();
    expect(await migrateOrderBook(sql)).toBe(0);
    expect(await migrateOrderBook(sql)).toBe(1);
    expect(sql.file.prepare("SELECT value FROM order_book_meta WHERE name='schema_version'").get()).toEqual({ value: "1" });
  });

  it("seeds the key counter from the largest stored key, so a restart never reuses one", async () => {
    const sql = memorySql();
    await migrateOrderBook(sql);
    const future = (Date.now() + 3_600_000) * 1000;
    sql.file.prepare("INSERT INTO order_book (k,id,page_id,table_key,device_key,state,created_at) VALUES (?,'old','p','1','d','done',?)").run(future, Date.now());
    const book = new OrderBook(sql, "p");
    expect(await book.guard({ table: "2", device: "a".repeat(32), orderId: "new-one" })).toMatchObject({ ok: true });
    expect(await book.guard({ table: "3", device: "b".repeat(32), orderId: "new-two" })).toMatchObject({ ok: true });
    const keys = sql.file.prepare("SELECT id,k FROM order_book ORDER BY k").all() as Array<{ id: string; k: number }>;
    expect(keys.map((row) => row.id)).toEqual(["old", "new-one", "new-two"]);
    expect(keys[1]!.k).toBe(future + 1);
  });
});

describe("nightly order totals", () => {
  async function busyDay() {
    const sql = memorySql();
    await migrateOrderBook(sql);
    const book = new OrderBook(sql, "page-1");
    const order = (id: string, table: string, device: string, now: number) =>
      book.guard({ table, device: device.repeat(32), orderId: id, now, timeZone: cairo, limits: { tableWaitingMax: 9, phoneGapMinutes: 0 } });
    await order("a", "4", "a", at(9, 30));
    await order("b", "5", "b", at(9, 45));
    await order("c", "D:ABC", "c", at(13));
    await order("d", "P:DEF", "d", at(23, 50));
    await order("e", "6", "e", at(1)); // local 01:00, still the 10th
    await book.mark("a", "done", "staff", at(9, 32)); // confirmed after 2 minutes
    await book.mark("c", "done", "staff", at(13, 4)); // after 4 minutes
    await book.mark("d", "done", "staff", at(23, 56)); // after 6 minutes
    await book.cancel("b", at(9, 47));
    await book.mark("e", "ignore");
    // the 11th, local 08:00: counted the next night, not this one
    await order("f", "7", "f", Date.UTC(2026, 11, 11, 6));
    return { sql, book };
  }

  it("writes each whole local day once, in the page's time zone, with counts only", async () => {
    const { book } = await busyDay();
    const { db, rows } = daysTable();
    const written = await book.nightly(db, Date.UTC(2026, 11, 10, 22, 15)); // Cairo 00:15 on the 11th
    expect(written).toHaveLength(1);
    const day = written[0]!;
    expect(day).toMatchObject({ day: "2026-12-10", orders: 5, confirmed: 3, cancelled: 1, ignored: 1, blocked: 0, dineIn: 3, delivery: 1, pickup: 1,
      stamped: 0, medianConfirmSeconds: 240 });
    expect(day.byHour[1]).toBe(1);
    expect(day.byHour[9]).toBe(2);
    expect(day.byHour[13]).toBe(1);
    expect(day.byHour[23]).toBe(1);
    expect([...rows.keys()]).toEqual(["page-1|2026-12-10"]);
  });

  it("counts nothing twice: a second run the same night writes nothing, the next night only the new day", async () => {
    const { book } = await busyDay();
    const { db, rows } = daysTable();
    await book.nightly(db, Date.UTC(2026, 11, 10, 22, 15));
    expect(await book.nightly(db, Date.UTC(2026, 11, 10, 23))).toEqual([]);
    const next = await book.nightly(db, Date.UTC(2026, 11, 11, 22, 15));
    expect(next.map((day) => [day.day, day.orders])).toEqual([["2026-12-11", 1]]);
    expect(rows.size).toBe(2);
  });

  it("catches up every missed day when a night was skipped", async () => {
    const { book } = await busyDay();
    const { db } = daysTable();
    const written = await book.nightly(db, Date.UTC(2026, 11, 12, 22, 15));
    expect(written.map((day) => day.day)).toEqual(["2026-12-10", "2026-12-11"]);
  });
});

describe("nightly wake time", () => {
  it("is 15 minutes after the coming local midnight", () => {
    expect(new Date(nextNightlyRun(Date.UTC(2026, 11, 14, 10), cairo)).toISOString()).toBe("2026-12-14T22:15:00.000Z");
    // Just before midnight it is the coming one, not the next day's.
    expect(new Date(nextNightlyRun(Date.UTC(2026, 11, 14, 21, 59), cairo)).toISOString()).toBe("2026-12-14T22:15:00.000Z");
  });

  it("follows the clock change in a zone with summer time", () => {
    // New York moves to summer time at 02:00 on 8 March 2026; local midnight that night is still 05:00Z.
    expect(new Date(nextNightlyRun(Date.UTC(2026, 2, 7, 12), "America/New_York")).toISOString()).toBe("2026-03-08T05:15:00.000Z");
    expect(new Date(nextNightlyRun(Date.UTC(2026, 2, 8, 12), "America/New_York")).toISOString()).toBe("2026-03-09T04:15:00.000Z");
    expect(dayIn(Date.UTC(2026, 2, 9, 4, 15), "America/New_York")).toBe("2026-03-09");
  });
});

describe("the page's order-book object", () => {
  it("sets its nightly alarm on the first order, writes the totals, removes old rows and sleeps when none is left", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at(10));
    const { db, rows } = daysTable();
    const fake = fakeOrderBook(db);
    const stub = fake.namespace.get(fake.namespace.idFromName("page-9")) as unknown as {
      guard(pageId: string, input: object): Promise<{ ok: boolean }>; alarm(): Promise<void> };
    expect(await stub.guard("page-9", { table: "4", device: "a".repeat(32), orderId: "x1", timeZone: cairo })).toMatchObject({ ok: true });
    expect(new Date(fake.alarms.get("page-9")!).toISOString()).toBe("2026-12-10T22:15:00.000Z");
    // A second order does not set the alarm again.
    fake.alarms.set("page-9", 1);
    await stub.guard("page-9", { table: "5", device: "b".repeat(32), orderId: "x2", timeZone: cairo });
    expect(fake.alarms.get("page-9")).toBe(1);

    // The night run: totals for the 10th; the rows stay (younger than two days), so it wakes again the next night.
    vi.setSystemTime(Date.UTC(2026, 11, 10, 22, 15));
    await stub.alarm();
    expect([...rows.keys()]).toEqual(["page-9|2026-12-10"]);
    expect(new Date(fake.alarms.get("page-9")!).toISOString()).toBe("2026-12-11T22:15:00.000Z");

    // Three nights on, the rows are past retention: they go, and the object stops waking.
    fake.alarms.delete("page-9");
    vi.setSystemTime(at(10) + guardRetentionMs + 86_400_000);
    await stub.alarm();
    expect(fake.query("page-9", "SELECT COUNT(*) AS n FROM order_book")).toEqual([{ n: 0 }]);
    expect(fake.alarms.has("page-9")).toBe(false);
  });

  it("refuses a call for another page", async () => {
    const fake = fakeOrderBook(daysTable().db);
    const stub = fake.namespace.get("page-a") as unknown as { state(pageId: string, id: string): Promise<unknown> };
    await stub.state("page-a", "nothing");
    await expect(stub.state("page-b", "nothing")).rejects.toThrow("order_book_wrong_page");
  });
});
