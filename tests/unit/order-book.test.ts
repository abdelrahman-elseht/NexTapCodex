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
    expect(await migrateOrderBook(sql)).toBe(6);
    expect(sql.file.prepare("SELECT value FROM order_book_meta WHERE name='schema_version'").get()).toEqual({ value: "6" });
  });

  it("survives two first migrations at once (D1 has no object to queue them)", async () => {
    const sql = memorySql();
    await expect(Promise.all([migrateOrderBook(sql), migrateOrderBook(sql)])).resolves.toHaveLength(2);
    expect(sql.file.prepare("SELECT value FROM order_book_meta WHERE name='schema_version'").get()).toEqual({ value: "6" });
  });

  it("keeps a priced order's total for the loyalty minimum and gives it back with the claim; an unpriced or older order gives null", async () => {
    const sql = memorySql();
    await migrateOrderBook(sql);
    const book = new OrderBook(sql, "p");
    const claim = { key: "k".repeat(64), last3: "678", firstName: "Ali" };
    await book.guard({ table: "1", device: "a".repeat(32), orderId: "priced", claim, stampTotalMinor: 15_000 });
    await book.guard({ table: "2", device: "b".repeat(32), orderId: "unpriced", claim });
    await book.takeScanned({ table: "3", device: "c".repeat(32), orderId: "scanned", claim, stampTotalMinor: 9_000 });
    const at = new Date().toISOString();
    expect(await book.takeClaim("priced", 0, at)).toEqual({ claim, totalMinor: 15_000 });
    expect(await book.takeClaim("unpriced", 0, at)).toEqual({ claim, totalMinor: null });
    expect(await book.takeClaim("scanned", 0, at)).toEqual({ claim, totalMinor: 9_000 });
  });

  it("adds the total column to a store made before it, and its old orders read as unpriced", async () => {
    const sql = memorySql();
    // a version 1 store, as objects made before Dec 19 have it
    await sql.run("CREATE TABLE order_book_meta (name TEXT PRIMARY KEY, value TEXT NOT NULL)");
    await sql.run(`CREATE TABLE order_book (k INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, page_id TEXT NOT NULL, table_key TEXT NOT NULL,
      device_key TEXT NOT NULL, state TEXT NOT NULL, created_at INTEGER NOT NULL, repeat_key TEXT, ip_key TEXT, closed_by TEXT, closed_at INTEGER,
      guest_cancelled INTEGER NOT NULL DEFAULT 0, group_members TEXT, claim_key TEXT, claim_last3 TEXT, claim_first_name TEXT, claim_stamped_at TEXT)`);
    await sql.run("INSERT INTO order_book_meta (name,value) VALUES ('schema_version','1')");
    sql.file.prepare("INSERT INTO order_book (k,id,page_id,table_key,device_key,state,created_at,claim_key,claim_last3) VALUES (1,'old','p','1','d','waiting',?,'key','678')").run(Date.now());
    expect(await migrateOrderBook(sql)).toBe(1);
    expect(await new OrderBook(sql, "p").takeClaim("old", 0, new Date().toISOString())).toEqual({ claim: { key: "key", last3: "678", firstName: null }, totalMinor: null });
  });

  it("adds the contents column to a book with orders in it, and the release before still writes and answers them", async () => {
    const sql = memorySql();
    // a book as the release before left it (version 5) with a waiting order
    await sql.run("CREATE TABLE order_book_meta (name TEXT PRIMARY KEY, value TEXT NOT NULL)");
    await sql.run(`CREATE TABLE order_book (k INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, page_id TEXT NOT NULL, table_key TEXT NOT NULL,
      device_key TEXT NOT NULL, state TEXT NOT NULL, created_at INTEGER NOT NULL, repeat_key TEXT, ip_key TEXT, closed_by TEXT, closed_at INTEGER,
      guest_cancelled INTEGER NOT NULL DEFAULT 0, group_members TEXT, claim_key TEXT, claim_last3 TEXT, claim_first_name TEXT, claim_stamped_at TEXT,
      stamp_total_minor INTEGER, stamp_note TEXT, ready_in_minutes INTEGER, ready_at INTEGER, guest_push TEXT, staff_cancelled_at INTEGER, staff_cancelled_by TEXT,
      guest_got_at INTEGER, scanned INTEGER)`);
    await sql.run("INSERT INTO order_book_meta (name,value) VALUES ('schema_version','5')");
    const before = Date.now() - 60_000;
    await sql.run("INSERT INTO order_book (k,id,page_id,table_key,device_key,state,created_at) VALUES (?,'old','p','1','d','waiting',?)", before * 1000, before);
    expect(await migrateOrderBook(sql)).toBe(5);
    const book = new OrderBook(sql, "p");
    expect((await book.marks(Date.now(), { have: [], mine: null, covered: null })).waiting).toEqual([{ id: "old", at: before, table: "1", order: null }]);
    // the statements of the release before name their columns, so they still run on the migrated book
    await sql.run("INSERT INTO order_book (k,id,page_id,table_key,device_key,state,created_at) VALUES (?,'older-worker','p','2','d','waiting',?)", Date.now() * 1000 + 1, Date.now());
    expect(await book.mark("older-worker", "done")).toEqual({ ok: true });
    expect(await migrateOrderBook(sql)).toBe(6);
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

describe("received: the guest's I got it", () => {
  const NOON = at(12), id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  async function book() {
    const sql = memorySql();
    await migrateOrderBook(sql);
    const orders = new OrderBook(sql, "p");
    const send = async (n: number, now = NOON) => { expect((await orders.guard({ table: String(n), device: `d${n}`, orderId: id(n), now })).ok).toBe(true); };
    const confirmed = async (n: number, now = NOON) => { await send(n, now); await orders.mark(id(n), "done", "Mona", now + 1000); };
    const row = (n: number) => sql.file.prepare("SELECT ready_at AS ready,guest_got_at AS got,guest_cancelled AS off,staff_cancelled_at AS staff FROM order_book WHERE id=?").get(id(n)) as Record<string, number | null>;
    return { sql, orders, send, confirmed, row };
  }

  it("is written once, by the first send, and never writes ready_at", async () => {
    const { orders, confirmed, row } = await book();
    await confirmed(1);
    expect(await orders.received(id(1), "d1", NOON + 5000)).toEqual({ got: id(1) });
    expect(await orders.received(id(1), "d1", NOON + 9000)).toEqual({ got: id(1) });
    expect(row(1)).toMatchObject({ ready: null, got: NOON + 5000 });
  });

  it("takes only a confirmed, uncancelled order from the phone that sent it", async () => {
    const { orders, send, confirmed, row } = await book();
    await confirmed(1); await send(2); await confirmed(3); await send(4);
    await orders.staffCancel(id(3), "Mona", 0, NOON + 2000);
    await orders.cancel(id(4), NOON + 2000);
    // refusals that may pass say `later`, so the phone keeps the tap: another phone, no cookie, not confirmed yet
    expect(await orders.received(id(1), "another phone")).toEqual({ got: id(1), later: true });
    expect(await orders.received(id(1), "")).toEqual({ got: id(1), later: true });
    expect(await orders.received(id(2), "d2")).toEqual({ got: id(2), later: true });
    // cancel won: the sending phone is told, another phone is told nothing
    expect(await orders.received(id(3), "d3")).toEqual({ got: id(3), state: "cancelled", by: "staff" });
    expect(await orders.received(id(3), "another phone")).toEqual({ got: id(3), later: true });
    expect(await orders.received(id(4), "d4")).toEqual({ got: id(4), state: "cancelled" });
    for (const n of [1, 2, 3, 4]) expect(row(n).got, String(n)).toBeNull();
  });

  it("records a scanned order once for whoever holds its id, and nothing for an id it does not know", async () => {
    const { sql, orders, confirmed, row } = await book();
    expect(await orders.takeScanned({ table: "5", device: "staff phone", orderId: id(5), now: NOON })).toBe("taken");
    await confirmed(1);
    await orders.mark(id(5), "done", "Mona", NOON + 1000);
    // the guest never sent it, so its phone has no order cookie
    expect(await orders.received(id(5), "", NOON + 5000)).toEqual({ got: id(5) });
    expect(await orders.received(id(5), "any phone", NOON + 9000)).toEqual({ got: id(5) });
    expect(row(5).got).toBe(NOON + 5000);
    expect(await orders.received(id(9), "d1", NOON + 9000)).toEqual({ got: id(9) });
    expect(await orders.received(id(1), "", NOON + 9000)).toEqual({ got: id(1), later: true });
    expect(sql.file.prepare("SELECT COUNT(*) AS n, COUNT(guest_got_at) AS got FROM order_book").get()).toEqual({ n: 2, got: 1 });
    // a later order on that row is not a scanned one
    await orders.nightly(daysTable().db, NOON + 3 * 86_400_000);
    await confirmed(2, NOON + 3 * 86_400_000);
    await confirmed(3, NOON + 3 * 86_400_000);
    expect(sql.file.prepare("SELECT COUNT(scanned) AS n FROM order_book").get()).toEqual({ n: 0 });
  });

  it("closes an order staff never marked ready: a later Ready writes and pushes nothing, in either order", async () => {
    const { orders, confirmed, row } = await book();
    await confirmed(1); await confirmed(2);
    await orders.savePush(id(1), "d1", '{"sub":1}'); await orders.savePush(id(2), "d2", '{"sub":2}');
    await orders.received(id(1), "d1", NOON + 5000);
    expect(await orders.ready(id(1), NOON + 6000)).toEqual({ ok: true, push: null, table: expect.any(String), already: true, received: true });
    expect(row(1)).toMatchObject({ ready: null, got: NOON + 5000 });
    // Ready first: the push goes, and received is still recorded beside it
    expect(await orders.ready(id(2), NOON + 5000)).toMatchObject({ ok: true, push: '{"sub":2}' });
    await orders.received(id(2), "d2", NOON + 6000);
    expect(row(2)).toMatchObject({ ready: NOON + 5000, got: NOON + 6000 });
  });

  it("tells a staff list which orders are ready and which received, leaving cancelled ones out", async () => {
    const { orders, confirmed } = await book();
    for (const n of [1, 2, 3, 4]) await confirmed(n, NOON + n);
    await orders.ready(id(1)); await orders.ready(id(2)); await orders.ready(id(4));
    await orders.received(id(2), "d2"); await orders.received(id(3), "d3");
    await orders.staffCancel(id(4), "Mona", 0);
    expect(await orders.marks(NOON)).toEqual({ ready: [id(1)], received: [id(2), id(3)], cancelled: [] });
    expect(await orders.marks(NOON + 3600_000)).toEqual({ ready: [], received: [], cancelled: [] });
  });

  it("leaves nothing on a row a later order takes over", async () => {
    const { sql, orders, confirmed, row } = await book();
    await confirmed(1);
    await orders.received(id(1), "d1", NOON + 5000);
    await orders.nightly(daysTable().db, NOON + 3 * 86_400_000);
    await confirmed(2, NOON + 3 * 86_400_000);
    expect(sql.file.prepare("SELECT COUNT(*) AS n FROM order_book").get()).toEqual({ n: 1 });
    expect(row(2).got).toBeNull();
    expect(await orders.ready(id(2), NOON + 3 * 86_400_000 + 9000)).toMatchObject({ ok: true, push: null });
  });
});

describe("orders still waiting, as a staff phone reads them", () => {
  const everything = { mine: null, covered: null };
  const secret = "a Worker secret of 32 characters";
  const push = (name: string) => new TextEncoder().encode(JSON.stringify({ name }));
  const id = (n: number) => `order-${String(n).padStart(3, "0")}`;
  const contents = (sql: { file: DatabaseSync }) => sql.file.prepare("SELECT id,contents FROM order_book ORDER BY k").all() as Array<{ id: string; contents: string | null }>;
  const hour = 3_600_000, start = Date.UTC(2026, 11, 24, 10);

  it("lists at most 50, oldest first, without the ids the phone has", async () => {
    const sql = memorySql();
    await migrateOrderBook(sql);
    const book = new OrderBook(sql, "p", secret);
    for (let n = 0; n < 55; n += 1) await book.guard({ table: String(n), device: `d${n}`, orderId: id(n), now: start + n, push: push(id(n)) });
    const waiting = async (have: string[]) => (await book.marks(start, { ...everything, have }, start + 60_000)).waiting!;
    expect((await waiting([])).map((order) => order.id)).toEqual(Array.from({ length: 50 }, (_, n) => id(n)));
    expect((await waiting([id(0), id(1)])).map((order) => order.id)).toEqual(Array.from({ length: 50 }, (_, n) => id(n + 2)));
    expect((await waiting([]))[0]).toEqual({ id: id(0), at: start, table: "0", order: { name: id(0) } });
  });

  it("leaves nothing of the old order on a row a new one takes over", async () => {
    const sql = memorySql();
    await migrateOrderBook(sql);
    const book = new OrderBook(sql, "p", secret), then = Date.now() - 3 * 86_400_000;
    await book.guard({ table: "1", device: "a", orderId: "old", now: then, push: push("old") });
    await book.nightly(daysTable().db, then + 2 * 86_400_000);
    await book.guard({ table: "2", device: "b", orderId: "new", now: Date.now() });
    expect(contents(sql)).toEqual([{ id: "new", contents: null }]);
  });

  it("writes nothing for an order nobody answers, and never returns it after an hour", async () => {
    const sql = memorySql();
    await migrateOrderBook(sql);
    const book = new OrderBook(sql, "p", secret);
    await book.takeScanned({ table: "1", device: "a", orderId: "late", now: start, push: push("late") });
    const sealed = contents(sql);
    await book.guard({ table: "2", device: "b", orderId: "next", now: start + 61 * 60_000, push: push("next") });
    expect((await book.marks(start, { ...everything, have: [] }, start + 61 * 60_000)).waiting!.map((order) => order.id)).toEqual(["next"]);
    expect(contents(sql)[0]).toEqual(sealed[0]);
  });

  it("seals with one key for two first orders of an hour on D1, where no object queues them", async () => {
    const sql = memorySql();
    await migrateOrderBook(sql);
    const books = [new OrderBook(sql, "p", secret), new OrderBook(sql, "p", secret)];
    await books[0]!.guard({ table: "1", device: "a", orderId: "a", now: start - 1, push: push("a") });
    await Promise.all(books.map((book, n) => book.guard({ table: String(n + 2), device: `d${n}`, orderId: `b${n}`, now: start + n, push: push(`b${n}`) })));
    const read = await new OrderBook(sql, "p", secret).marks(start, { ...everything, have: [] }, start + 2);
    expect(read.waiting!.map((order) => order.order?.name)).toEqual(["a", "b0", "b1"]);
    expect(new Set(contents(sql).map((row) => row.contents!.slice(2).split(".")[0]))).toEqual(new Set([String(start / hour - 1), String(start / hour)]));
  });
});
