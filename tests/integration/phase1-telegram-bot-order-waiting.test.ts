import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { saveNotice } from "../../workers/phase1-foundation/src/bot/notices";
import { HELD_FOR_MS } from "../../workers/phase1-foundation/src/domain/order-held";
import { nextNightlyRun } from "../../workers/phase1-foundation/src/domain/order-book";
import { fakeOrderBook, type FakeOrderBook } from "../fixtures/order-book-object-fake";
import { at, CAIRO, order } from "../fixtures/order-sales-cafe";
import { latte, questionsCafe, type QuestionsCafe } from "../fixtures/telegram-questions-cafe";
// Covers the Telegram message about orders nobody confirmed for 5 minutes, through the page's real order book object, its alarm
// and the real Telegram client: when it comes, what it says, its 15 minutes, who gets none, and that the object's other alarms
// (the nightly run, a booked order's reminder, held content) keep their times. Every order and name is made up.

const MINUTE = 60_000, NOON = at(28, 12), TOKEN = "123456:secret-token";

describe("Telegram alert for orders nobody confirmed", () => {
  let cafe: QuestionsCafe, db: Env["DB"], book: FakeOrderBook, objectEnv: Record<string, unknown>;
  let during: (() => void) | null, reads: number, count: number, sent: Array<{ chat_id: string; text: string }>, logged: string[];
  let telegram: () => Response | Promise<Response>;

  beforeAll(async () => { cafe = await questionsCafe(); });
  afterAll(async () => { await cafe.miniflare.dispose(); });
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOON);
    during = null; reads = 0; count = 0; sent = []; logged = [];
    telegram = () => Response.json({ ok: true, result: {} });
    for (const level of ["error", "warn"] as const) vi.spyOn(console, level).mockImplementation((line: string) => { logged.push(String(line)); });
    db = new Proxy(cafe.env.DB, { get: (target, name) => {
      if (name === "prepare") { reads += 1; const now = during; during = null; now?.(); }
      const value = (target as unknown as Record<string | symbol, unknown>)[name];
      return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
    } });
    objectEnv = { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_API: { fetch: async (_url: string, init?: RequestInit) => { sent.push(JSON.parse(String(init?.body))); return telegram(); } } };
    book = fakeOrderBook(db as never, objectEnv);
  });
  afterEach(() => {
    vi.restoreAllMocks(); vi.useRealTimers();
    expect(JSON.stringify(logged)).not.toContain("secret-token");
  });

  const object = () => book.namespace.get("np");
  type Extra = { table?: string; mode?: "delivery" | "pickup"; later?: { due: number; start: number; remind: number }; priced?: false };
  const send = async ({ table, mode, later, priced }: Extra = {}) => {
    count += 1;
    const id = crypto.randomUUID(), number = table ?? String(count);
    const record = order([latte()], { ...(mode ? { mode } : { tableNumber: number }), customerName: "Sara Example", phone: "01012345678", details: "12 Example street" } as never);
    if (priced === false) delete record.sale.prices;
    expect(await object().guard("np", { table: mode ? `${mode === "delivery" ? "D" : "P"}:${count}` : number, device: String(count).padStart(32, "a"), orderId: id, timeZone: CAIRO, record, ...(later ? { later } : {}) } as never))
      .toMatchObject({ ok: true });
    return id;
  };
  const alarm = () => book.alarms.get("np")!;
  const nightly = () => nextNightlyRun(NOON, CAIRO);
  const goTo = (when: number) => { vi.setSystemTime(when); };
  /** Runs the object's alarms due up to `until`, each at its own time, as the runtime does. Returns those times. */
  const run = async (until: number) => {
    const ran: number[] = [];
    while (book.alarms.has("np") && alarm() <= until) {
      const when = Math.max(alarm(), Date.now());
      expect(ran.length).toBeLessThan(40);
      goTo(when); ran.push(when);
      book.alarms.delete("np");
      await object().alarm(); await book.settled();
    }
    goTo(until);
    return ran;
  };
  const rows = () => book.query<{ state: string }>("np", "SELECT state FROM order_book ORDER BY k").map((row) => row.state);

  it("tells once, 5 minutes after the order, with its table, time and total and nothing of who ordered", async () => {
    await send({ table: "5" });
    expect(alarm()).toBe(NOON + 5 * MINUTE);
    expect(await run(NOON + 5 * MINUTE - 1)).toEqual([]);
    await run(NOON + 5 * MINUTE);
    expect(sent).toEqual([{ chat_id: "555", text: "⏰ طلب واحد مستني التأكيد من 5 دقايق أو أكتر:\n• ترابيزة 5 · 12 م · 75 جنيه" }]);
    expect(alarm()).toBe(nightly());
    expect(await run(nightly() - 1)).toEqual([]);
    expect(sent).toHaveLength(1);
    expect(rows()).toEqual(["waiting"]);
  });

  it("sends nothing and reads no D1 when every order was answered in time", async () => {
    const [confirmed, ignored, cancelled] = [await send(), await send(), await send()];
    await object().cancel("np", cancelled);
    goTo(NOON + 5 * MINUTE - 1_000);
    await object().confirm("np", confirmed, "Mona", 0, "now");
    await object().mark("np", ignored, "ignore");
    expect(await run(NOON + 60 * MINUTE)).toEqual([NOON + 5 * MINUTE]);
    expect([sent.length, reads, alarm()]).toEqual([0, 0, nightly()]);
  });

  it("looks again for the order that came after an answered one", async () => {
    const first = await send();
    goTo(NOON + 2 * MINUTE);
    await send({ table: "7" });
    await object().mark("np", first, "done");
    expect(await run(NOON + 7 * MINUTE)).toEqual([NOON + 5 * MINUTE, NOON + 7 * MINUTE]);
    expect(sent.map(({ text }) => text)).toEqual(["⏰ طلب واحد مستني التأكيد من 5 دقايق أو أكتر:\n• ترابيزة 7 · 12:02 م · 75 جنيه"]);
  });

  it("puts all of them in one message: three named, the others counted", async () => {
    await send({ table: "5" }); await send({ mode: "delivery" }); await send({ mode: "pickup", priced: false }); await send(); await send();
    await run(NOON + 30 * MINUTE);
    expect(sent.map(({ text }) => text)).toEqual(["⏰ 5 طلبات مستنية التأكيد من 5 دقايق أو أكتر:\n• ترابيزة 5 · 12 م · 75 جنيه\n• دليفري · 12 م · 75 جنيه\n• استلام · 12 م\nوكمان 2."]);
  });

  it("waits 15 minutes before another message, which has only what still waits then", async () => {
    await send();
    await run(NOON + 6 * MINUTE);
    const answered = await send({ table: "8" });
    expect(alarm()).toBe(NOON + 20 * MINUTE);
    goTo(NOON + 8 * MINUTE);
    await send({ table: "9" });
    await run(NOON + 15 * MINUTE);
    await object().mark("np", answered, "done");
    // the object starts again in between: what was told is kept
    book.restart("np");
    goTo(NOON + 16 * MINUTE);
    await send({ table: "10" });
    expect(await run(NOON + 60 * MINUTE)).toEqual([NOON + 20 * MINUTE, NOON + 35 * MINUTE]);
    expect(sent.slice(1).map(({ text }) => text.split("\n").slice(1))).toEqual([["• ترابيزة 9 · 12:08 م · 75 جنيه"], ["• ترابيزة 10 · 12:16 م · 75 جنيه"]]);
  });

  it("tells of an order a waiter's scan brought in", async () => {
    await object().takeScanned("np", { table: "4", device: "b".repeat(32), orderId: crypto.randomUUID(), timeZone: CAIRO });
    await run(NOON + 5 * MINUTE);
    expect(sent.map(({ text }) => text.split("\n")[1])).toEqual(["• ترابيزة 4 · 12 م"]);
  });

  describe("sends nothing", () => {
    const none = async () => { await send(); await run(NOON + 5 * MINUTE); expect([sent.length, rows().length, alarm()]).toEqual([0, 1, nightly()]); };
    const without = async (sql: string, back: string) => {
      await cafe.env.DB.prepare(sql).run();
      try { await none(); } finally { await cafe.env.DB.prepare(back).run(); }
    };
    it("once it is turned off, and again once it is on", async () => {
      const save = (enabled: boolean) => saveNotice(cafe.env.DB, { businessId: "nb", kind: "order_waiting", settings: { enabled, minute: 0, weekdays: 127 }, timeZone: CAIRO, now: new Date() });
      await save(false);
      await none();
      expect(reads).toBe(2);
      await save(true);
      await send();
      await run(NOON + 30 * MINUTE);
      expect(sent).toHaveLength(1);
    });
    it("when nobody is linked, after one read", async () => {
      const link = (await cafe.env.DB.prepare("SELECT * FROM telegram_bot_links").first<Record<string, string>>())!, columns = Object.keys(link);
      await without("DELETE FROM telegram_bot_links", `INSERT INTO telegram_bot_links (${columns.join(",")}) VALUES (${columns.map((column) => `'${link[column]}'`).join(",")})`);
      expect(reads).toBe(1);
    });
    it("without the plan", () => without("UPDATE businesses SET plan_pro=0 WHERE id='nb'", "UPDATE businesses SET plan_pro=1 WHERE id='nb'"));
    it("without the permission to edit the page", () => without("UPDATE owner_page_module_assignments SET assigned=0 WHERE page_id='np'", "UPDATE owner_page_module_assignments SET assigned=1 WHERE page_id='np'"));
    it("to a person who no longer works there", () => without("UPDATE owner_memberships SET active=0 WHERE id='om'", "UPDATE owner_memberships SET active=1 WHERE id='om'"));
    it("and sets no alarm of its own without a bot token on the object's Worker", async () => {
      book = fakeOrderBook(db as never, {});
      await send();
      expect(alarm()).toBe(nightly());
      expect(book.query("np", "SELECT name FROM order_book_meta WHERE name IN ('full_run_at','waiting_told')")).toEqual([]);
    });
  });

  it.each([["refused", () => new Response("no", { status: 403 })], ["unknown", () => { throw new Error("lost"); }]] as const)("never sends again after an answer that was %s, and the order stays as it was", async (reason, answer) => {
    telegram = answer;
    const id = await send();
    await run(NOON + 60 * MINUTE);
    expect(sent).toHaveLength(1);
    expect(logged.filter((line) => line.includes("order_waiting_not_sent")).map((line) => (JSON.parse(line) as { reason: string }).reason)).toEqual([reason]);
    expect(alarm()).toBe(nightly());
    expect(await object().mark("np", id, "done")).toMatchObject({ ok: true });
  });

  it("never fails an order when the alarm cannot be set or its own read fails", async () => {
    await send();
    book.restart("np");
    const set = book.alarms.set.bind(book.alarms);
    book.alarms.set("np", nightly());
    book.alarms.set = () => { throw new Error("storage"); };
    await send();
    book.alarms.set = set;
    expect(rows()).toHaveLength(2);
    expect(logged.join()).toContain("order_waiting_alert_failed");
    // the next one sets it
    await send();
    expect(alarm()).toBe(NOON + 5 * MINUTE);
  });

  it("writes one small row a day for an order, and one per message", async () => {
    const plain = fakeOrderBook(db as never, {}), cost = async (fake: FakeOrderBook) => {
      book = fake;
      const written: number[] = [];
      for (const when of [0, 1, 20]) { await run(NOON + when * MINUTE); const before = fake.written.rowsWritten; await send(); written.push(fake.written.rowsWritten - before); }
      return written;
    };
    const today = await cost(plain), alerted = await cost(fakeOrderBook(db as never, objectEnv));
    expect(alerted.map((rows, index) => rows - today[index]!)).toEqual([1, 0, 0]);
  });

  describe("keeps the object's other times", () => {
    const days = async () => (await cafe.env.DB.prepare("SELECT day FROM page_order_days WHERE page_id='np' ORDER BY day").all<{ day: string }>()).results.map((row) => row.day);
    beforeEach(async () => { await cafe.env.DB.prepare("DELETE FROM page_order_days").run(); });

    it("the nightly run once, at its own time, with orders waiting on both sides of it", async () => {
      await send();
      await run(nightly() - 2 * MINUTE);
      await send({ table: "3" });
      expect(alarm()).toBe(nightly());
      expect(await days()).toEqual([]);
      expect(await run(nightly())).toEqual([nightly()]);
      expect((await days()).length).toBe(1);
      expect(await run(nightly() + 60 * MINUTE)).toEqual([nightly() + 3 * MINUTE]);
      expect(sent).toHaveLength(2);
      expect(alarm()).toBe(nightly() + 24 * 60 * MINUTE);
    });

    it("an order that comes while the nightly run writes to D1", async () => {
      const first = await send();
      await object().mark("np", first, "done");
      await run(nightly() - 1);
      goTo(nightly());
      book.alarms.delete("np");
      let coming: Promise<unknown> | null = null;
      during = () => { coming = send({ table: "6" }); };
      await object().alarm();
      expect(coming).not.toBeNull();
      await coming;
      expect(alarm()).toBe(nightly() + 5 * MINUTE);
      expect(await run(nightly() + 24 * 60 * MINUTE)).toEqual([nightly() + 5 * MINUTE, nightly() + 24 * 60 * MINUTE]);
      expect(sent).toHaveLength(1);
    });

    it("a booked order's reminders; the booked order itself is never told of", async () => {
      const start = NOON + 7 * MINUTE;
      await send({ mode: "pickup", later: { due: NOON + 20 * MINUTE, start, remind: start } });
      expect(alarm()).toBe(start);
      await send({ table: "2" });
      expect(alarm()).toBe(NOON + 5 * MINUTE);
      const told = () => book.query<{ told_at: number | null }>("np", "SELECT told_at FROM order_book WHERE due_at IS NOT NULL")[0]!.told_at;
      await run(NOON + 6 * MINUTE);
      expect([sent.length, told(), alarm()]).toEqual([1, null, start]);
      await run(start);
      expect(told()).toBe(start);
      expect(alarm()).toBe(start + 5 * MINUTE);
      await run(NOON + 3 * 60 * MINUTE);
      expect(sent).toHaveLength(1);
      expect(sent[0]!.text).not.toContain("استلام");
      expect(alarm()).toBe(nightly());
    });

    it("held content goes after its 24 hours, also on the night the clock goes back", async () => {
      const night = Date.parse("2026-10-28T21:20:00Z");   // 00:20 in Cairo; that day has 25 hours
      goTo(night);
      expect(nextNightlyRun(night, CAIRO) - night).toBeGreaterThan(HELD_FOR_MS);
      await object().hold("np", await send(), "content");
      expect(alarm()).toBe(night + 5 * MINUTE);
      const held = () => book.query("np", "SELECT 1 FROM order_held").length;
      await run(night + HELD_FOR_MS - 1);
      expect([held(), alarm()]).toEqual([1, night + HELD_FOR_MS]);
      await run(night + HELD_FOR_MS);
      expect(held()).toBe(0);
    });
  });

  it("starts on an object that already holds orders, and tells of none left from long before", async () => {
    book = fakeOrderBook(db as never, {});
    await send({ table: "1" });
    expect(alarm()).toBe(nightly());
    goTo(NOON + 3 * 60 * MINUTE);
    book.restart("np", objectEnv);
    await send({ table: "2" });
    await run(NOON + 4 * 60 * MINUTE);
    expect(sent.map(({ text }) => text.split("\n").slice(1))).toEqual([["• ترابيزة 2 · 3 م · 75 جنيه"]]);
    expect(rows()).toEqual(["waiting", "waiting"]);
    // back on a Worker without it: the nightly run still comes at its time
    await send({ table: "3" });
    book.restart("np", {});
    expect((await run(nightly())).at(-1)).toBe(nightly());
    expect(sent).toHaveLength(1);
  });
});
