// The order book's side of an order that rang no phone (workers/phase1-foundation/src/order-book-object.ts,
// order-book-unrung.ts, domain/order-held.ts): what is held and when it goes, the alarm, and what the staff's connections
// are told and may say. The routes and real connections are in tests/integration/phase1-order-book-runtime.test.ts.
import { DatabaseSync } from "node:sqlite";
import type { D1Database } from "@cloudflare/workers-types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { migrateOrderBook, type OrderSql } from "../../workers/phase1-foundation/src/domain/order-book";
import { HELD_FOR_MS } from "../../workers/phase1-foundation/src/domain/order-held";
import { REAUTHORIZE, STAFF_FRESH_MS, UnrungOrders } from "../../workers/phase1-foundation/src/order-book-unrung";
import { fakeOrderBook } from "../fixtures/order-book-object-fake";

const cairo = "Africa/Cairo";
const NOON = Date.UTC(2026, 11, 14, 10);
const days = { prepare: () => ({ bind: (...args: unknown[]) => ({ args }) }), batch: async (all: unknown[]) => all.map(() => ({ meta: {} })) } as unknown as D1Database;
type Stub = {
  guard(pageId: string, input: object): Promise<{ ok: boolean; reason?: string; unrung?: boolean }>;
  hold(pageId: string, orderId: string, content: string): Promise<boolean>;
  mark(pageId: string, orderId: string, action: "done" | "ignore"): Promise<unknown>;
  cancel(pageId: string, orderId: string): Promise<unknown>;
  release(pageId: string, orderId: string): Promise<void>;
  sentBy(pageId: string, orderId: string, by: object): Promise<boolean | "unrung">;
  alarm(): Promise<void>;
};

const device = "a".repeat(32);
const id = () => crypto.randomUUID();
function book() {
  const fake = fakeOrderBook(days);
  const stub = fake.namespace.get("page") as unknown as Stub;
  // each order from its own phone, so the limits on waiting orders are not in the way
  let phones = 0;
  const send = async (orderId = id()) => { phones += 1; expect(await stub.guard("page", { table: String(phones), device: String(phones).padStart(32, "a"), orderId, timeZone: cairo })).toMatchObject({ ok: true }); return orderId; };
  const held = () => fake.query<{ id: string; content: string | null }>("page", "SELECT id,content FROM order_held ORDER BY id");
  return { fake, stub, send, held };
}

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(NOON); });
afterEach(() => { vi.useRealTimers(); });

describe("holding an order that rang no phone", () => {
  it("holds nothing for an order that rang a phone", async () => {
    const { send, held, fake } = book();
    await send();
    expect(held()).toEqual([]);
    expect(fake.query("page", "SELECT COUNT(*) AS n FROM order_book")).toEqual([{ n: 1 }]);
  });

  it("keeps the first content of a waiting order, and only of a waiting one", async () => {
    const { stub, send, held } = book();
    const orderId = await send();
    expect(await stub.hold("page", orderId, "first")).toBe(true);
    expect(await stub.hold("page", orderId, "second")).toBe(true);
    expect(held()).toEqual([{ id: orderId, content: "first" }]);
    expect(await stub.hold("page", id(), "no such order")).toBe(false);
    const done = await send();
    await stub.mark("page", done, "done");
    expect(await stub.hold("page", done, "late")).toBe(false);
  });

  it("answers a retry of it as unrung, until it is answered", async () => {
    const { stub } = book();
    const orderId = id();
    expect(await stub.guard("page", { table: "4", device, orderId, timeZone: cairo })).toMatchObject({ ok: true });
    await stub.hold("page", orderId, "content");
    expect(await stub.sentBy("page", orderId, { device })).toBe("unrung");
    expect(await stub.guard("page", { table: "4", device, orderId, timeZone: cairo })).toMatchObject({ ok: false, reason: "known", unrung: true });
    await stub.mark("page", orderId, "done");
    expect(await stub.sentBy("page", orderId, { device })).toBe(true);
    expect(await stub.guard("page", { table: "4", device, orderId, timeZone: cairo })).not.toHaveProperty("unrung");
  });

  it("drops it when it is confirmed, ignored, cancelled or released", async () => {
    const { stub, send, held } = book();
    const orders = [await send(), await send(), await send()];
    for (const orderId of orders) await stub.hold("page", orderId, "content");
    await stub.mark("page", orders[0]!, "done");
    await stub.mark("page", orders[1]!, "ignore");
    await stub.cancel("page", orders[2]!);
    expect(held()).toEqual([]);
    const released = await send();
    await stub.hold("page", released, "content");
    await stub.release("page", released);
    expect(held()).toEqual([]);
  });

  it("drops it after 24 hours, on the alarm, whether the nightly run comes before or after", async () => {
    const { fake, stub, send, held } = book();
    const orderId = await send();
    await stub.hold("page", orderId, "content");
    // the nightly run (00:15 in Cairo) comes first and stays the alarm
    expect(new Date(fake.alarms.get("page")!).toISOString()).toBe("2026-12-14T22:15:00.000Z");
    vi.setSystemTime(Date.UTC(2026, 11, 14, 22, 15));
    await stub.alarm();
    expect(held()).toHaveLength(1);
    // then the order's 24 hours, before the next nightly run
    expect(fake.alarms.get("page")).toBe(NOON + HELD_FOR_MS);
    vi.setSystemTime(NOON + HELD_FOR_MS);
    await stub.alarm();
    expect(held()).toEqual([]);
    expect(new Date(fake.alarms.get("page")!).toISOString()).toBe("2026-12-15T22:15:00.000Z");
  });

  it("brings the alarm forward when none is near enough", async () => {
    const { fake, stub, send } = book();
    const orderId = await send();
    fake.alarms.delete("page");
    await stub.hold("page", orderId, "content");
    expect(fake.alarms.get("page")!).toBeLessThanOrEqual(NOON + HELD_FOR_MS);
  });
});

describe("the staff's connections", () => {
  function connections() {
    const file = new DatabaseSync(":memory:");
    const sql: OrderSql = {
      all: async <T>(query: string, ...args: unknown[]) => file.prepare(query).all(...(args as never[])) as T[],
      run: async (query: string, ...args: unknown[]) => Number(file.prepare(query).run(...(args as never[])).changes),
    };
    const sockets: Array<{ sent: Array<Record<string, unknown>>; closed: number | null; socket: WebSocket }> = [];
    const open = (staff: "cashier" | "owner", at = Date.now()) => {
      const one = { sent: [] as Array<Record<string, unknown>>, closed: null as number | null, socket: null as unknown as WebSocket };
      one.socket = { send: (text: string) => one.sent.push(JSON.parse(text) as Record<string, unknown>), close: (code: number) => { one.closed = code; },
        deserializeAttachment: () => ({ staff, at }) } as unknown as WebSocket;
      sockets.push(one);
      return one;
    };
    const unrung = new UnrungOrders({ getWebSockets: () => sockets.filter((one) => one.closed === null).map((one) => one.socket) } as unknown as DurableObjectState, sql);
    const add = async (content: object = { table: "4" }) => {
      const orderId = id();
      await sql.run("INSERT INTO order_book (k,id,page_id,table_key,device_key,state,created_at) VALUES (?,?,'page','4',?,'waiting',?)", Math.floor(Math.random() * 1e9), orderId, device, Date.now());
      expect(await unrung.add(orderId, JSON.stringify(content))).toBe(true);
      return orderId;
    };
    const content = (orderId: string) => (file.prepare("SELECT content FROM order_held WHERE id=?").get(orderId) as { content: string | null }).content;
    return { sql, unrung, open, add, content };
  }

  it("sends a new held order to a fresh connection, and makes an older one sign in again", async () => {
    const staff = connections();
    await migrateOrderBook(staff.sql);
    const fresh = staff.open("cashier"), old = staff.open("owner", Date.now() - STAFF_FRESH_MS - 1);
    const orderId = await staff.add({ table: "4" });
    expect(fresh.sent).toEqual([{ type: "order", id: orderId, age: 0, order: { table: "4" } }]);
    expect([old.sent, old.closed]).toEqual([[], REAUTHORIZE]);
  });

  it("drops the content when a cashier phone says saved or the owner opened it, and keeps the id", async () => {
    const staff = connections();
    await migrateOrderBook(staff.sql);
    const cashier = staff.open("cashier"), owner = staff.open("owner");
    const saved = await staff.add(), opened = await staff.add();
    await staff.unrung.said(cashier.socket, `saved ${saved}`);
    await staff.unrung.said(owner.socket, `opened ${opened}`);
    expect([staff.content(saved), staff.content(opened), await staff.unrung.has(saved)]).toEqual([null, null, true]);
  });

  it("closes a connection that says anything else, or the other side's word, and keeps the content", async () => {
    const staff = connections();
    await migrateOrderBook(staff.sql);
    const orderId = await staff.add();
    for (const [role, said] of [["owner", `saved ${orderId}`], ["cashier", `opened ${orderId}`], ["cashier", "saved all"], ["owner", new ArrayBuffer(1)]] as const) {
      const one = staff.open(role);
      await staff.unrung.said(one.socket, said);
      expect(one.closed).toBe(1008);
    }
    expect(staff.content(orderId)).not.toBeNull();
  });

  it("tells every connection when an order is answered, cancelled or past 24 hours", async () => {
    const staff = connections();
    await migrateOrderBook(staff.sql);
    const cashier = staff.open("cashier");
    const answered = await staff.add(), cancelled = await staff.add(), expired = await staff.add();
    cashier.sent.length = 0;
    await staff.unrung.answered(answered);
    await staff.unrung.answered(cancelled, true);
    await staff.unrung.answered(id());
    await staff.unrung.expire(Date.now() + HELD_FOR_MS);
    expect(cashier.sent).toEqual([{ type: "answered", id: answered }, { type: "answered", id: cancelled, cancelled: true }, { type: "answered", id: expired }]);
  });
});
