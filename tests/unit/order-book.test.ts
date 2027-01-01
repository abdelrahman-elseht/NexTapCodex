// Owns the page order book's own rules (workers/phase1-foundation/src/domain/order-book.ts and order-book-object.ts):
// the schema version kept in the object, the time-ordered key seeded from the stored maximum, the nightly totals per local
// day (written once, never added to), the nightly wake time around clock changes, and the object's alarm (totals, then
// cleanup, then sleep when no row is left). The rows sit in Node's SQLite as they do in the Durable Object's.
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dayIn, migrateOrderBook, nextNightlyRun, OrderBook, type OrderSql } from "../../workers/phase1-foundation/src/domain/order-book";
import { guardRetentionMs } from "../../workers/phase1-foundation/src/domain/pager-order-guard";
import { fakeOrderBook } from "../fixtures/order-book-object-fake";
import { historyD1 } from "../fixtures/order-history-d1";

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

const cairo = "Africa/Cairo";
// 2026-12-10 in Cairo (UTC+2): local 09:30 is 07:30Z.
const at = (localHour: number, minutes = 0) => Date.UTC(2026, 11, 10, localHour - 2, minutes);

afterEach(() => { vi.useRealTimers(); });

describe("order book schema and keys", () => {
  it("keeps the schema version and runs each migration once", async () => {
    const sql = memorySql();
    expect(await migrateOrderBook(sql)).toBe(0);
    expect(await migrateOrderBook(sql)).toBe(13);
    expect(sql.file.prepare("SELECT value FROM order_book_meta WHERE name='schema_version'").get()).toEqual({ value: "13" });
  });

  it("survives two first migrations at once (D1 has no object to queue them)", async () => {
    const sql = memorySql();
    await expect(Promise.all([migrateOrderBook(sql), migrateOrderBook(sql)])).resolves.toHaveLength(2);
    expect(sql.file.prepare("SELECT value FROM order_book_meta WHERE name='schema_version'").get()).toEqual({ value: "13" });
  });

  it("reads only the last day's rows for a new order, and still counts one from just inside it", async () => {
    const sql = memorySql();
    await migrateOrderBook(sql);
    const asked: Array<[string, unknown[]]> = [];
    const book = new OrderBook({ all: (query, ...args) => { asked.push([query, args]); return sql.all(query, ...args); }, run: sql.run }, "p");
    const now = at(9, 30), day = 24 * 3_600_000, device = "a".repeat(32);
    await book.guard({ table: "1", device, orderId: "old", now: now - day - 1 });
    await book.mark("old", "ignore");
    asked.length = 0;
    expect(await book.guard({ table: "1", device, orderId: "new", now })).toMatchObject({ ok: true, flagged: false });
    const [query, args] = asked.find(([text]) => text.includes("guest_cancelled FROM order_book"))!;
    expect(sql.file.prepare(`EXPLAIN QUERY PLAN ${query}`).all(...(args as never[])).map((row) => String(row.detail))).toEqual(["SEARCH order_book USING INTEGER PRIMARY KEY (rowid>?)"]);
    // an order ignored one millisecond inside the last day still flags the phone
    await book.guard({ table: "2", device: "b".repeat(32), orderId: "edge", now: now + 60_000 });
    await book.mark("edge", "ignore");
    expect(await book.guard({ table: "2", device: "b".repeat(32), orderId: "after", now: now + 60_000 + day - 1 })).toMatchObject({ ok: true, flagged: true });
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
    const { db, days } = historyD1();
    const written = await book.nightly(db, Date.UTC(2026, 11, 10, 22, 15)); // Cairo 00:15 on the 11th
    expect(written).toHaveLength(1);
    const day = written[0]!;
    expect(day).toMatchObject({ day: "2026-12-10", orders: 5, confirmed: 3, cancelled: 1, ignored: 1, blocked: 0, dineIn: 3, delivery: 1, pickup: 1,
      stamped: 0, medianConfirmSeconds: 240 });
    expect(day.byHour[1]).toBe(1);
    expect(day.byHour[9]).toBe(2);
    expect(day.byHour[13]).toBe(1);
    expect(day.byHour[23]).toBe(1);
    expect(days()).toEqual(["page-1|2026-12-10"]);
  });

  it("counts a staff cancel as cancelled, not confirmed, and leaves it out of the median; the day still has the order", async () => {
    const { book } = await busyDay();
    // staff cancel the order confirmed after 6 minutes: the median is over the two left (2 and 4 minutes)
    expect(await book.staffCancel("d", "staff", 0, at(23, 58))).toMatchObject({ ok: true });
    const [day] = await book.nightly(historyD1().db, Date.UTC(2026, 11, 10, 22, 15));
    expect(day).toMatchObject({ orders: 5, confirmed: 2, cancelled: 2, ignored: 1, pickup: 1, medianConfirmSeconds: 240 });
    expect(day!.byHour[23]).toBe(1);
  });

  it("counts nothing twice: a second run the same night writes nothing, the next night only the new day", async () => {
    const { book } = await busyDay();
    const { db, days } = historyD1();
    await book.nightly(db, Date.UTC(2026, 11, 10, 22, 15));
    expect(await book.nightly(db, Date.UTC(2026, 11, 10, 23))).toEqual([]);
    const next = await book.nightly(db, Date.UTC(2026, 11, 11, 22, 15));
    expect(next.map((day) => [day.day, day.orders])).toEqual([["2026-12-11", 1]]);
    expect(days()).toHaveLength(2);
  });

  it("catches up every missed day when a night was skipped", async () => {
    const { book } = await busyDay();
    const { db } = historyD1();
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
    const { db, days } = historyD1();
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
    expect(days()).toEqual(["page-9|2026-12-10"]);
    expect(new Date(fake.alarms.get("page-9")!).toISOString()).toBe("2026-12-11T22:15:00.000Z");

    // Three nights on, the rows are past retention: they go, and the object stops waking.
    fake.alarms.delete("page-9");
    vi.setSystemTime(at(10) + guardRetentionMs + 86_400_000);
    await stub.alarm();
    expect(fake.query("page-9", "SELECT COUNT(*) AS n FROM order_book")).toEqual([{ n: 0 }]);
    expect(fake.alarms.has("page-9")).toBe(false);
  });

  it("refuses a call for another page", async () => {
    const fake = fakeOrderBook(historyD1().db);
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
    await orders.nightly(historyD1().db, NOON + 3 * 86_400_000);
    await confirmed(2, NOON + 3 * 86_400_000);
    await confirmed(3, NOON + 3 * 86_400_000);
    expect(sql.file.prepare("SELECT COUNT(scanned) AS n FROM order_book").get()).toEqual({ n: 0 });
  });

  it("closes an order staff never marked ready: a later Ready writes and pushes nothing, in either order", async () => {
    const { orders, confirmed, row } = await book();
    await confirmed(1); await confirmed(2);
    await orders.savePush(id(1), "d1", '{"sub":1}'); await orders.savePush(id(2), "d2", '{"sub":2}');
    await orders.received(id(1), "d1", NOON + 5000);
    expect(await orders.ready(id(1), NOON + 6000)).toEqual({ ok: true, push: null, table: expect.any(String), already: true, received: true, receivedAge: 1000 });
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
    await orders.received(id(2), "d2", NOON + 10_000); await orders.received(id(3), "d3", NOON + 40_000);
    await orders.staffCancel(id(4), "Mona", 0);
    expect(await orders.marks(NOON, NOON + 70_000)).toEqual({ ready: [id(1)], received: [id(2), id(3)], receivedAges: { [id(2)]: 60_000, [id(3)]: 30_000 }, cancelled: [] });
    expect(await orders.marks(NOON + 3600_000)).toEqual({ ready: [], received: [], cancelled: [] });
  });

  it("says so once, to the send that stored it, and then tells a staff phone how long ago it was", async () => {
    const { orders, send, confirmed } = await book();
    await confirmed(1); await send(2);
    let said = 0;
    const stored = () => { said += 1; };
    await orders.received(id(2), "d2", NOON + 4000, stored);
    await orders.received(id(1), "another phone", NOON + 4000, stored);
    expect(said).toBe(0);
    await orders.received(id(1), "d1", NOON + 5000, stored);
    await orders.received(id(1), "d1", NOON + 9000, stored);
    expect(said).toBe(1);
    expect(await orders.staffView(id(1), NOON + 65_000)).toMatchObject({ received: true, receivedAge: 60_000 });
  });

  it("leaves nothing on a row a later order takes over", async () => {
    const { sql, orders, confirmed, row } = await book();
    await confirmed(1);
    await orders.received(id(1), "d1", NOON + 5000);
    await orders.nightly(historyD1().db, NOON + 3 * 86_400_000);
    await confirmed(2, NOON + 3 * 86_400_000);
    expect(sql.file.prepare("SELECT COUNT(*) AS n FROM order_book").get()).toEqual({ n: 1 });
    expect(row(2).got).toBeNull();
    expect(await orders.ready(id(2), NOON + 3 * 86_400_000 + 9000)).toMatchObject({ ok: true, push: null });
  });
});

describe("what a staff card shows of an order it opens", () => {
  it("says waiting, who confirmed, ready, ignored, cancelled and by whom, and nothing for an order it does not have", async () => {
    const sql = memorySql();
    await migrateOrderBook(sql);
    const book = new OrderBook(sql, "page-1");
    const order = (id: string, device: string) => book.guard({ table: id, device: device.repeat(32), orderId: id, limits: { tableWaitingMax: 9, phoneGapMinutes: 0 } });
    for (const [index, id] of ["a", "b", "c", "d"].entries()) await order(id, String(index));
    expect(await book.staffView("a")).toEqual({ state: "waiting" });
    await book.mark("a", "done", "Omar");
    expect(await book.staffView("a")).toEqual({ state: "confirmed", by: "Omar" });
    await book.ready("a");
    expect(await book.staffView("a")).toEqual({ state: "confirmed", by: "Omar", ready: true });
    await book.mark("b", "ignore");
    expect(await book.staffView("b")).toEqual({ state: "ignored" });
    await book.cancel("c");
    expect(await book.staffView("c")).toEqual({ state: "cancelled", cancelledBy: "guest" });
    await book.mark("d", "done", "Omar");
    await book.staffCancel("d", "Mona", 0);
    expect(await book.staffView("d")).toEqual({ state: "cancelled", cancelledBy: "staff" });
    expect(await book.staffView("missing")).toBeNull();
    expect(await new OrderBook(sql, "page-2").staffView("a")).toBeNull();
  });
});

describe("two phones answering one order", () => {
  async function book() {
    const sql = memorySql();
    await migrateOrderBook(sql);
    const orders = new OrderBook(sql, "page-1");
    for (const [index, id] of ["a", "b"].entries()) await orders.guard({ table: id, device: String(index).repeat(32), orderId: id, limits: { tableWaitingMax: 9, phoneGapMinutes: 0 } });
    return { orders, row: (id: string) => sql.file.prepare("SELECT state,closed_by AS by FROM order_book WHERE id=?").get(id) };
  }

  it("never lets an Ignore take back a Confirm, and says who confirmed", async () => {
    const { orders, row } = await book();
    expect(await orders.mark("a", "done", "Sara")).toEqual({ ok: true });
    expect(await orders.mark("a", "ignore", "Omar")).toEqual({ ok: true, already: { by: "Sara", guestCancelled: false } });
    expect(row("a")).toEqual({ state: "done", by: "Sara" });
    expect(await orders.state("a")).toBe("confirmed");
    // a confirmed order is still called off on purpose, and a late Ignore then says that
    expect(await orders.staffCancel("a", "Omar", 0)).toMatchObject({ ok: true });
    expect(await orders.mark("a", "ignore", "Mona")).toEqual({ ok: true, already: { by: "Sara", guestCancelled: false, staffCancelled: true } });
    expect(await orders.state("a")).toBe("cancelled");
  });

  it("keeps the other answers: the first Confirm wins, Ignore repeats, Confirm takes back an Ignore, a guest's cancel stands", async () => {
    const { orders, row } = await book();
    expect(await orders.mark("a", "ignore")).toEqual({ ok: true });
    expect(await orders.mark("a", "ignore")).toEqual({ ok: true });
    expect(await orders.state("a")).toBe("ignored");
    expect(await orders.mark("a", "done", "Sara")).toEqual({ ok: true });
    expect(await orders.mark("a", "done", "Omar")).toEqual({ ok: true, already: { by: "Sara", guestCancelled: false } });
    expect(row("a")).toEqual({ state: "done", by: "Sara" });
    await orders.cancel("b");
    expect(await orders.mark("b", "ignore")).toEqual({ ok: true, already: { by: "", guestCancelled: true } });
    expect(await orders.state("b")).toBe("cancelled");
    expect(await orders.mark("missing", "ignore")).toEqual({ ok: false });
  });
});
