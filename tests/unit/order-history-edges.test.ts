// Owns the edge cases of a café's order history (workers/phase1-foundation/src/domain/order-records.ts, order-book-nightly.ts,
// order-history.ts): runs that are missed, repeated or cut off, midnight and clock changes, late confirms and cancels, the
// same order twice, very busy days, reading while a day is being written, and the 45 day limit. The order rows sit in Node's
// SQLite as they do in the object, and D1's side has the real tables (tests/fixtures/order-history-d1.ts). No real customers.
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dayIn, hourIn, migrateOrderBook, OrderBook, type OrderSql } from "../../workers/phase1-foundation/src/domain/order-book";
import { writeDays } from "../../workers/phase1-foundation/src/domain/order-book-nightly";
import { readHistory, type HistoryAnswer } from "../../workers/phase1-foundation/src/domain/order-history";
import { pruneOrderRecords, readPacks } from "../../workers/phase1-foundation/src/domain/order-history-store";
import { ORDER_RECORD_DAYS, orderRecord, recordText, shiftDay, type HistoryRow, type SentOrder } from "../../workers/phase1-foundation/src/domain/order-records";
import { fakeOrderBook } from "../fixtures/order-book-object-fake";
import { historyD1 } from "../fixtures/order-history-d1";

function memorySql(): OrderSql & { file: DatabaseSync } {
  const file = new DatabaseSync(":memory:");
  const bind = (args: unknown[]) => args.map((value) => value === undefined ? null : value) as never[];
  return { file,
    all: async <T>(query: string, ...args: unknown[]) => {
      const statement = file.prepare(query);
      if (statement.columns().length > 0) return statement.all(...bind(args)) as T[];
      statement.run(...bind(args));
      return [] as T[];
    },
    run: async (query: string, ...args: unknown[]) => Number(file.prepare(query).run(...bind(args)).changes) };
}

const CAIRO = "Africa/Cairo";
/** A time on 2026-12-`day` in Cairo (UTC+2 in December). */
const at = (day: number, hour: number, minute = 0, second = 0) => Date.UTC(2026, 11, day, hour - 2, minute, second);
/** 15 minutes after the midnight that ends 2026-12-`day`, when the nightly run comes. */
const night = (day: number) => at(day + 1, 0, 15);

const sent = (name: string, total: number | null = 9_000, extra: Partial<SentOrder> = {}): SentOrder => ({
  tableNumber: "1", customerName: name, items: [{ name: "Latte", quantity: 2, minor: total ?? undefined }],
  ...(total === null ? {} : { prices: { subtotalMinor: total, serviceMinor: 0, taxMinor: 0, deliveryFeeMinor: 0, totalMinor: total, currency: "EGP" } }), ...extra });

async function cafe(pageId = "page-1", d1 = historyD1()) {
  const sql = memorySql();
  await migrateOrderBook(sql);
  const book = new OrderBook(sql, pageId);
  let phone = 0;
  const send = async (id: string, now: number, order: SentOrder = sent(`Guest ${id}`)) => {
    const result = await book.guard({ table: String(phone), device: `phone-${phone += 1}`, orderId: id, now, timeZone: CAIRO, record: orderRecord(order),
      limits: { tableWaitingMax: 9, phoneGapMinutes: 0 } });
    expect(result.ok, id).toBe(true);
  };
  const read = (now: number, before?: string, chunk?: number) => readHistory(d1.db, book, pageId, { timeZone: CAIRO, now, before, ...(chunk === undefined ? {} : { chunk }) });
  return { sql, book, d1, send, read };
}

const ids = (answer: HistoryAnswer) => answer.orders.map((order) => order.id);
const dayOf = (answer: HistoryAnswer, day: string) => answer.days!.find((entry) => entry.day === day);
const row = (id: string, createdAt: number, order: SentOrder, extra: Partial<HistoryRow> = {}): HistoryRow => ({
  id, state: "done", table_key: "1", created_at: createdAt, closed_at: createdAt + 60_000, guest_cancelled: 0, staff: null, stamped: null, record: recordText(id, orderRecord(order)), ...extra });
const local = { dayOf: (time: number) => dayIn(time, CAIRO), hourOf: (time: number) => hourIn(time, CAIRO) };

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("the nightly run", () => {
  it("writes nothing when cut off halfway, keeps the order rows, and writes the whole day on the next try", async () => {
    const { book, d1, send, read } = await cafe();
    await send("a", at(10, 12)); await book.mark("a", "done", "Mona", at(10, 12, 1));
    d1.failNext();
    await expect(book.nightly(d1.db, night(10))).rejects.toThrow("d1_cut_off");
    expect(d1.days()).toEqual([]);
    expect(d1.file.prepare("SELECT COUNT(*) AS n FROM page_order_records").get()).toEqual({ n: 0 });
    // meanwhile the history still reads it, from its row
    expect(ids(await read(at(11, 9)))).toEqual(["a"]);
    // the day is not marked counted, so a later order does not take the old row
    await send("later", at(13, 9));
    await book.nightly(d1.db, night(13));
    const answer = await read(at(14, 9));
    expect(ids(answer)).toEqual(["later", "a"]);
    expect(dayOf(answer, "2026-12-10")).toMatchObject({ orders: 1, confirmed: 1, money: { EGP: 9_000 } });
  });

  it("changes nothing when it runs again", async () => {
    const { book, d1, send } = await cafe();
    await send("a", at(10, 12));
    expect(await book.nightly(d1.db, night(10))).toHaveLength(1);
    const before = d1.file.prepare("SELECT * FROM page_order_records").all();
    d1.queries.length = 0;
    expect(await book.nightly(d1.db, night(10) + 3_600_000)).toEqual([]);
    expect(d1.queries.filter((query) => !query.trimStart().startsWith("SELECT"))).toEqual([]);
    expect(d1.file.prepare("SELECT * FROM page_order_records").all()).toEqual(before);
  });

  it("loses nothing when several nights are missed while new orders keep coming", async () => {
    const { book, d1, send, read } = await cafe();
    await send("a", at(10, 12)); await send("b", at(11, 12)); await send("c", at(15, 12));
    await book.nightly(d1.db, night(15));
    expect(ids(await read(at(16, 9)))).toEqual(["c", "b", "a"]);
    expect(d1.days()).toEqual(["page-1|2026-12-10", "page-1|2026-12-11", "page-1|2026-12-15"]);
  });

  it("takes a confirm, a staff cancel and a guest cancel made after the day was written", async () => {
    const { book, d1, send, read } = await cafe();
    await send("late-confirm", at(10, 23, 50)); await send("late-cancel", at(10, 23, 51)); await send("guest-cancel", at(10, 23, 59));
    await book.mark("late-cancel", "done", "Mona", at(10, 23, 55));
    await book.nightly(d1.db, night(10));
    expect(dayOf(await read(at(11, 0, 16)), "2026-12-10")).toMatchObject({ confirmed: 1, cancelled: 0, money: { EGP: 9_000 } });
    await book.mark("late-confirm", "done", "Mona", at(11, 0, 20));
    await book.staffCancel("late-cancel", "Mona", 0, at(11, 0, 21));
    await book.cancel("guest-cancel", at(11, 0, 0));
    // before the next night the read already shows what the rows say, each order once
    const between = await read(at(11, 9));
    expect(ids(between).sort()).toEqual(["guest-cancel", "late-cancel", "late-confirm"]);
    expect(dayOf(between, "2026-12-10")).toMatchObject({ orders: 3, confirmed: 1, cancelled: 2, money: { EGP: 9_000 } });
    await book.nightly(d1.db, night(11));
    const stored = (await readPacks(d1.db, "page-1", "2026-12-10", "2026-12-10")).get("2026-12-10")!;
    expect(stored.map((order) => [order.id, order.state, order.by])).toEqual([["late-confirm", "confirmed", undefined], ["late-cancel", "cancelled", "staff"], ["guest-cancel", "cancelled", "guest"]]);
    // ready changes nothing that history keeps
    await book.ready("late-confirm", at(11, 1));
    expect(await book.nightly(d1.db, night(11) + 60_000)).toEqual([]);
  });
});

describe("days and clocks", () => {
  it("splits at the café's local midnight", async () => {
    const { send, read } = await cafe();
    await send("before", at(10, 23, 59, 59)); await send("after", at(11, 0, 0, 0));
    const answer = await read(at(11, 9));
    expect(answer.orders.map((order) => [order.id, order.day])).toEqual([["after", "2026-12-11"], ["before", "2026-12-10"]]);
    expect(answer.today).toBe("2026-12-11");
  });

  it("never counts an order twice after the café's time zone changes", async () => {
    const { book, d1, send } = await cafe();
    await send("evening", at(10, 22));   // 20:00 UTC: already the 11th in Tokyo
    await book.nightly(d1.db, night(10));
    const tokyo = { timeZone: "Asia/Tokyo", now: at(12, 9) };
    const zoned = await readHistory(d1.db, book, "page-1", tokyo);
    expect(ids(zoned)).toEqual(["evening"]);
    await book.guard({ table: "9", device: "new phone", orderId: "tokyo", now: at(11, 9), timeZone: "Asia/Tokyo", record: orderRecord(sent("T")) });
    await book.nightly(d1.db, at(12, 0));
    const after = await readHistory(d1.db, book, "page-1", tokyo);
    expect(ids(after).sort()).toEqual(["evening", "tokyo"]);
    expect(after.days!.reduce((sum, day) => sum + day.orders, 0)).toBe(2);
    expect(after.days!.reduce((sum, day) => sum + (day.money.EGP ?? 0), 0)).toBe(0);
  });

  it("keeps the right day and hour through the clock change", async () => {
    const d1 = historyD1();
    // Cairo moves back an hour at the end of 29 October 2026: 23:00 to 23:59 comes twice.
    const first = Date.UTC(2026, 9, 29, 20, 30), second = Date.UTC(2026, 9, 29, 21, 30), next = Date.UTC(2026, 9, 29, 22, 30);
    const written = await writeDays(d1.db, "page-1", [row("first", first, sent("A")), row("second", second, sent("B")), row("next", next, sent("C"))],
      { now: Date.UTC(2026, 9, 31, 12), ...local });
    expect(written.map((day) => [day.day, day.orders])).toEqual([["2026-10-29", 2], ["2026-10-30", 1]]);
    expect(written[0]!.byHour[23]).toBe(2);
    expect(written[0]!.sales.hours).toEqual({ EGP: { "23": 18_000 } });
  });
});

describe("the same order twice, and rows used again", () => {
  it("keeps one order with its first content", async () => {
    const { book, send, read } = await cafe();
    await send("a", at(10, 12), sent("First"));
    expect(await book.guard({ table: "1", device: "other", orderId: "a", now: at(10, 12, 1), record: orderRecord(sent("Second")) })).toMatchObject({ ok: false, reason: "known" });
    expect(await book.takeScanned({ table: "1", device: "staff", orderId: "a", now: at(10, 12, 2), record: orderRecord(sent("Third")) })).toBe("already");
    expect((await read(at(10, 13))).orders.map((order) => order.who?.name)).toEqual(["First"]);
  });

  it("forgets an order that was taken back because no phone could get it", async () => {
    const { book, send, read } = await cafe();
    await send("a", at(10, 12));
    await book.release("a");
    expect((await read(at(10, 13))).orders).toEqual([]);
  });

  it("leaves nothing of the old order on a row a later one takes over", async () => {
    const { sql, book, d1, send, read } = await cafe();
    await send("old", at(10, 12), sent("Old name", 9_000, { phone: "01000000000" }));
    await book.nightly(d1.db, night(10));
    await book.guard({ table: "2", device: "p", orderId: "new", now: at(14, 12) });   // no record at all
    expect(sql.file.prepare("SELECT id,record FROM order_book").all()).toEqual([{ id: "new", record: null }]);
    const answer = await read(at(14, 13));
    expect(ids(answer)).toEqual(["old"]);                     // the saved copy of the old one
    expect(dayOf(answer, "2026-12-14")).toMatchObject({ orders: 1 });   // the new one counts, with nothing to show
  });

  it("never reads a record left on a row by another order", async () => {
    const { sql, send, read } = await cafe();
    await send("a", at(10, 12), sent("A"));
    sql.file.prepare("UPDATE order_book SET id='b'").run();   // as an older Worker taking the row over would leave it
    expect((await read(at(10, 13))).orders).toEqual([]);
  });
});

describe("busy days and long orders", () => {
  it("splits a very busy day into parts and reads every order back once", async () => {
    const d1 = historyD1();
    const many = Array.from({ length: 6_000 }, (_, index) => row(`order-${String(index).padStart(5, "0")}`, at(10, 8) + index * 1000, sent(`Guest number ${index}`)));
    const [day] = await writeDays(d1.db, "page-1", many, { now: night(10), ...local });
    expect(day).toMatchObject({ orders: 6_000, confirmed: 6_000, sales: { total: { EGP: 54_000_000 } } });
    expect(day!.items).toEqual([["Latte", 12_000, 54_000_000, expect.any(Object), expect.any(Object)]]);
    const parts = d1.file.prepare("SELECT part,orders,length(data) AS bytes FROM page_order_records ORDER BY part").all() as Array<{ part: number; orders: number; bytes: number }>;
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.reduce((sum, part) => sum + part.orders, 0)).toBe(6_000);
    for (const part of parts) expect(part.bytes).toBeLessThan(1_000_000);
    const read = await readHistory(d1.db, { history: async () => [] }, "page-1", { timeZone: CAIRO, now: at(11, 9) });
    expect(new Set(ids(read)).size).toBe(6_000);
    // a smaller second writing of the day leaves no old part behind
    d1.file.prepare("DELETE FROM page_order_days").run();
    d1.file.prepare("DELETE FROM page_order_records WHERE part=0").run();
    await writeDays(d1.db, "page-1", many.slice(0, 10), { now: night(10), ...local });
    expect(d1.file.prepare("SELECT COUNT(*) AS n FROM page_order_records").get()).toEqual({ n: 1 });
  });

  it("keeps a very long order whole", async () => {
    const d1 = historyD1();
    const items = Array.from({ length: 200 }, (_, index) => ({ name: `Dish with a long name ${index} ${"x".repeat(100)}`, quantity: 20, options: ["Large", "No sugar"], minor: 100 }));
    await writeDays(d1.db, "page-1", [row("long", at(10, 12), sent("A", 20_000, { items, note: "n".repeat(500) }))], { now: night(10), ...local });
    const [order] = (await readPacks(d1.db, "page-1", "2026-12-10", "2026-12-10")).get("2026-12-10")!;
    expect(order!.sale!.items).toHaveLength(200);
    expect(order!.who!.note).toHaveLength(500);
  });

  it("gives older orders page by page with none twice and none missed", async () => {
    const d1 = historyD1();
    const rows = [1, 2, 3, 4, 5, 6, 7].flatMap((day) => [0, 1, 2].map((n) => row(`d${day}-${n}`, at(day, 10 + n), sent("G"))));
    await writeDays(d1.db, "page-1", rows, { now: night(7), ...local });
    const book = { history: async () => [] };
    const seen: string[] = [];
    let before: string | undefined;
    for (let step = 0; step < 10; step += 1) {
      const answer: HistoryAnswer = await readHistory(d1.db, book, "page-1", { timeZone: CAIRO, now: at(9, 9), before, chunk: 5 });
      expect(Boolean(answer.days), "totals come with the first read only").toBe(step === 0);
      seen.push(...ids(answer));
      if (!answer.more) break;
      before = answer.more;
    }
    expect(seen).toHaveLength(21);
    expect(new Set(seen).size).toBe(21);
    expect(seen).toEqual([...seen].sort((a, b) => Number(b.slice(1, 2)) - Number(a.slice(1, 2)) || b.localeCompare(a)));
  });
});

describe("reading while a day is written", () => {
  async function twoDays() {
    const made = await cafe();
    await made.send("yesterday", at(10, 22)); await made.send("today", at(11, 9));
    await made.book.mark("yesterday", "done", "Mona", at(10, 22, 1));
    return made;
  }
  const once = (answer: HistoryAnswer) => {
    expect(ids(answer)).toEqual(["today", "yesterday"]);
    expect(answer.days!.map((day) => [day.day, day.orders])).toEqual([["2026-12-11", 1], ["2026-12-10", 1]]);
    expect(dayOf(answer, "2026-12-10")!.money).toEqual({ EGP: 9_000 });
  };

  it("shows each order once before, during and after the write and the removal of rows", async () => {
    const { book, d1, read } = await twoDays();
    once(await read(at(11, 9, 30)));
    await book.nightly(d1.db, at(11, 9, 31));
    once(await read(at(11, 9, 32)));
    // the row goes after its day is in D1
    await book.prune(at(11, 0));
    once(await read(at(11, 9, 33)));
  });

  it("shows each order once when the run and the removal happen between the two halves of one read", async () => {
    const { book, d1 } = await twoDays();
    const during = { history: async () => {
      const rows = await book.history();
      await book.nightly(d1.db, at(11, 9, 31));
      await book.prune(at(11, 0));
      return rows;
    } };
    once(await readHistory(d1.db, during, "page-1", { timeZone: CAIRO, now: at(11, 9, 30) }));
  });
});

describe(`the ${ORDER_RECORD_DAYS} day limit`, () => {
  it("shows an order on its 45th day, not on the 46th, keeps the totals, and then removes it", async () => {
    const { book, d1, send, read } = await cafe();
    await send("a", at(1, 12)); await book.mark("a", "done", "Mona", at(1, 12, 1));
    await book.nightly(d1.db, night(1));
    await book.prune(at(3, 0));
    const day = (offset: number) => Date.parse(`${shiftDay("2026-12-01", offset)}T10:00:00Z`);
    expect(ids(await read(day(ORDER_RECORD_DAYS - 1)))).toEqual(["a"]);
    const gone = await read(day(ORDER_RECORD_DAYS));
    expect(gone.orders).toEqual([]);
    expect(gone.days).toEqual([expect.objectContaining({ day: "2026-12-01", orders: 1, money: { EGP: 9_000 } })]);
    // the cleanup leaves a day of slack for time zones
    expect(await pruneOrderRecords(d1.db, new Date(day(ORDER_RECORD_DAYS)))).toBe(0);
    expect(await pruneOrderRecords(d1.db, new Date(day(ORDER_RECORD_DAYS + 1)))).toBe(1);
    expect(d1.days()).toEqual(["page-1|2026-12-01"]);
  });

  it("writes only totals for a day already past the limit", async () => {
    const d1 = historyD1();
    await writeDays(d1.db, "page-1", [row("a", at(1, 12), sent("A"))], { now: at(1, 12) + 60 * 86_400_000, ...local });
    expect(d1.days()).toEqual(["page-1|2026-12-01"]);
    expect(d1.file.prepare("SELECT COUNT(*) AS n FROM page_order_records").get()).toEqual({ n: 0 });
  });

  it("leaves a day counted before orders were saved as it was", async () => {
    const { book, d1, send, read } = await cafe();
    await send("a", at(10, 12));
    d1.file.prepare(`INSERT INTO page_order_days (page_id,day,orders,confirmed,cancelled,ignored,blocked,dine_in,delivery,pickup,stamped,by_hour,updated_at)
      VALUES ('page-1','2026-12-10',4,3,0,1,0,4,0,0,0,'[]','x')`).run();
    expect(await book.nightly(d1.db, night(10))).toEqual([]);
    const answer = await read(at(11, 9));
    // its money was never saved: its confirmed orders read as without a price, not as nothing sold
    expect(dayOf(answer, "2026-12-10")).toMatchObject({ orders: 4, confirmed: 3, money: {}, unpriced: 3 });
  });
});

describe("what is counted as sales", () => {
  it("leaves out cancelled, ignored and unanswered orders and missing items, and keeps fees, offers and names as sold", async () => {
    const { book, send, read } = await cafe();
    await send("priced", at(10, 9), sent("A", 12_500, { mode: "delivery", offers: ["Two for one"], offerMinors: [500],
      prices: { subtotalMinor: 10_000, serviceMinor: 1_000, taxMinor: 500, deliveryFeeMinor: 1_000, totalMinor: 12_500, currency: "EGP" },
      items: [{ name: "Latte", quantity: 2, minor: 9_000 }, { name: "Cake", quantity: 1, minor: 4_000, problem: "sold_out" }] }));
    await send("no-price", at(10, 10), sent("B", null, { items: [{ name: "Latte (old name)", quantity: 1 }] }));
    await send("cancelled", at(10, 11)); await send("ignored", at(10, 12)); await send("waiting", at(10, 13));
    for (const id of ["priced", "no-price"]) await book.mark(id, "done", "Mona", at(10, 14));
    await book.cancel("cancelled", at(10, 11, 1));
    await book.mark("ignored", "ignore");
    const d1 = historyD1();
    const rows = await book.history();
    expect(rows).toHaveLength(5);
    const [day] = await book.nightly(d1.db, night(10));
    expect(day).toMatchObject({ orders: 5, confirmed: 2, cancelled: 1, ignored: 1, sales: { total: { EGP: 12_500 }, unpriced: 1 } });
    expect(day!.items.map(([name, quantity, minor]) => [name, quantity, minor])).toEqual([["Latte", 2, 9_000], ["Latte (old name)", 1, 0]]);
    expect(dayOf(await read(at(10, 15)), "2026-12-10")).toBeDefined();
  });
});

describe("a day whose pack cannot be read", () => {
  const spoil = (d1: ReturnType<typeof historyD1>, day: string) => d1.file.prepare("UPDATE page_order_records SET data=? WHERE day=?").run(new Uint8Array([1, 2, 3]), day);
  const pack = (d1: ReturnType<typeof historyD1>, day: string) => d1.file.prepare("SELECT data FROM page_order_records WHERE day=?").get(day);

  it("is left out and named, while the other days and its totals still show, and the log holds no order detail", async () => {
    const { book, d1, send, read } = await cafe();
    await send("a", at(10, 12), sent("Secret Name")); await book.mark("a", "done", "Mona", at(10, 12, 1));
    await send("b", at(11, 12)); await book.mark("b", "done", "Mona", at(11, 12, 1));
    await book.nightly(d1.db, night(11));
    await book.prune(at(14, 0));
    spoil(d1, "2026-12-10");
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const answer = await read(at(14, 9));
    expect(ids(answer)).toEqual(["b"]);
    expect(answer.failed).toEqual(["2026-12-10"]);
    expect(dayOf(answer, "2026-12-10")).toMatchObject({ orders: 1, money: { EGP: 9_000 } });
    expect(log.mock.calls).toEqual([[JSON.stringify({ code: "order_pack_unreadable", pageId: "page-1", day: "2026-12-10", part: 0, cause: "TypeError" })]]);
  });

  it("does not stop the nightly run, which writes the other days and never writes over the broken one", async () => {
    const { book, d1, send, read } = await cafe();
    await send("a", at(10, 12));
    await book.nightly(d1.db, night(10));
    spoil(d1, "2026-12-10");
    const before = pack(d1, "2026-12-10");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    // confirmed after its day was saved, and a new day since
    await book.mark("a", "done", "Mona", at(11, 8));
    await send("b", at(11, 12));
    expect((await book.nightly(d1.db, night(11))).map((day) => day.day)).toEqual(["2026-12-11"]);
    expect(pack(d1, "2026-12-10")).toEqual(before);
    const answer = await read(at(12, 9));
    expect(dayOf(answer, "2026-12-10")).toMatchObject({ orders: 1 });
    expect(ids(answer)).toContain("b");
  });
});

describe("several branches", () => {
  it("reads only its own page's orders from the shared tables", async () => {
    const d1 = historyD1();
    const one = await cafe("branch-1", d1), two = await cafe("branch-2", d1);
    await one.send("a", at(10, 12)); await two.send("b", at(10, 12));
    await one.book.nightly(d1.db, night(10)); await two.book.nightly(d1.db, night(10));
    expect(ids(await one.read(at(11, 9)))).toEqual(["a"]);
    expect(ids(await two.read(at(11, 9)))).toEqual(["b"]);
    expect((await one.read(at(11, 9))).days).toHaveLength(1);
  });
});

describe("the object's alarm when D1 fails", () => {
  it("tries again in an hour, removes nothing, and logs no customer detail", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at(10, 10));
    const d1 = historyD1(), fake = fakeOrderBook(d1.db);
    const stub = fake.namespace.get("page-1") as unknown as { guard(page: string, input: object): Promise<unknown>; alarm(): Promise<void> };
    await stub.guard("page-1", { table: "1", device: "a".repeat(32), orderId: "a", timeZone: CAIRO, record: orderRecord(sent("Secret Name")) });
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.setSystemTime(night(10) + 3 * 86_400_000);
    d1.failNext();
    await stub.alarm();
    expect(fake.alarms.get("page-1")).toBe(Date.now() + 3_600_000);
    expect(fake.query("page-1", "SELECT COUNT(*) AS n FROM order_book")).toEqual([{ n: 1 }]);
    expect(log.mock.calls).toEqual([[JSON.stringify({ code: "order_nightly_failed", error: "Error" })]]);
    vi.setSystemTime(Date.now() + 3_600_000);
    await stub.alarm();
    expect(d1.days()).toEqual(["page-1|2026-12-10"]);
    expect(fake.query("page-1", "SELECT COUNT(*) AS n FROM order_book")).toEqual([{ n: 0 }]);
  });
});
