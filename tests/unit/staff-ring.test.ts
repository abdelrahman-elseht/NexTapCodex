// Ringing the staff's open screens as an order comes (workers/phase1-foundation/src/domain/staff-ring.ts, order-book-unrung.ts,
// order-book-object.ts): which screens ring, what a connection too old to be sent content gets when it signs in again, what
// is kept and when it goes. The real routes are in tests/integration/phase1-staff-ring.test.ts, the app's side in
// counter-ring.test.ts and owner-order-history.test.ts.
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { migrateOrderBook, type OrderSql } from "../../workers/phase1-foundation/src/domain/order-book";
import { RING_KEPT_MS, ringsScreen, type RingRule, type ScreenPhone, type StaffRing } from "../../workers/phase1-foundation/src/domain/staff-ring";
import { REAUTHORIZE, STAFF_FRESH_MS, UnrungOrders } from "../../workers/phase1-foundation/src/order-book-unrung";

const NOON = Date.UTC(2026, 11, 14, 10);
const rule = (change: Partial<RingRule> = {}): RingRule => ({ table: 4, covered: true, first: [], leftOut: [], ...change });
const ringOf = (change: Partial<RingRule> = {}): StaffRing => ({ ...rule(change), message: { tableNumber: "4", items: [{ name: "Latte", quantity: 1 }] } });
const phone = (tables: string | null = null, ...ids: string[]): ScreenPhone => ({ ids, tables });

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(NOON); });
afterEach(() => { vi.useRealTimers(); });

describe("which open screens ring", () => {
  it("follows the push for a phone with alerts: rung or left out, whatever its screen says", () => {
    expect(ringsScreen(rule({ first: ["a"] }), phone("9", "a"))).toBe(true);
    expect(ringsScreen(rule({ leftOut: ["b"] }), phone(null, "b"))).toBe(false);
  });

  it("goes by a waiter's own tables on a phone without alerts, and rings for a table nobody has and for delivery", () => {
    expect(ringsScreen(rule(), phone("1-3"))).toBe(false);
    expect(ringsScreen(rule(), phone("4-6"))).toBe(true);
    expect(ringsScreen(rule(), phone(null))).toBe(true);
    expect(ringsScreen(rule({ covered: false }), phone("1-3"))).toBe(true);
    expect(ringsScreen(rule({ table: null, covered: false }), phone("1-3"))).toBe(true);
  });
});

describe("the staff's open connections as an order comes", () => {
  async function connections() {
    const file = new DatabaseSync(":memory:");
    const sql: OrderSql = {
      all: async <T>(query: string, ...args: unknown[]) => file.prepare(query).all(...(args as never[])) as T[],
      run: async (query: string, ...args: unknown[]) => Number(file.prepare(query).run(...(args as never[])).changes),
    };
    await migrateOrderBook(sql);
    type One = { sent: Array<Record<string, unknown>>; closed: number | null; socket: WebSocket };
    const sockets: One[] = [];
    const open = (at = Date.now(), screen?: ScreenPhone) => {
      const one: One = { sent: [], closed: null, socket: null as unknown as WebSocket };
      one.socket = { send: (text: string) => one.sent.push(JSON.parse(text) as Record<string, unknown>), close: (code: number) => { one.closed = code; },
        deserializeAttachment: () => ({ staff: "cashier", at, phone: screen }) } as unknown as WebSocket;
      sockets.push(one);
      return one;
    };
    const drop = () => { sockets.length = 0; };
    const unrung = new UnrungOrders({ getWebSockets: () => sockets.map((one) => one.socket) } as unknown as DurableObjectState, sql);
    const kept = () => file.prepare("SELECT id FROM order_ring").all().map((row) => (row as { id: string }).id);
    return { unrung, open, drop, kept };
  }
  const id = () => crypto.randomUUID();

  it("keeps nothing and reads nothing while no staff screen is open", async () => {
    const staff = await connections();
    await staff.unrung.ring(ringOf(), { orderId: id() });
    expect(staff.kept()).toEqual([]);
  });

  it("sends a fresh connection the order at once, and makes an older one sign in again without content", async () => {
    const staff = await connections();
    const fresh = staff.open(), old = staff.open(Date.now() - STAFF_FRESH_MS - 1), orderId = id();
    await staff.unrung.ring(ringOf(), { orderId, flagged: true });
    expect(fresh.sent).toEqual([expect.objectContaining({ type: "ring", id: orderId })]);
    expect(fresh.sent[0]!.order).toMatchObject({ v: 1, kind: "pager", o: orderId, f: 1, table: "4" });
    expect([old.sent, old.closed, fresh.closed]).toEqual([[], REAUTHORIZE, null]);
  });

  it("leaves a screen that does not ring for the table alone: no content, no sign-in again", async () => {
    const staff = await connections();
    const other = staff.open(Date.now() - STAFF_FRESH_MS - 1, phone("1-3", "w1")), mine = staff.open(Date.now(), phone("4", "w2"));
    await staff.unrung.ring(ringOf({ first: ["w2"], leftOut: ["w1"] }), { orderId: id() });
    expect([other.sent, other.closed, mine.sent.length]).toEqual([[], null, 1]);
  });

  it("keeps the order for the screen it told to sign in again, also one that comes while it is away", async () => {
    const staff = await connections();
    staff.open(Date.now() - STAFF_FRESH_MS - 1);
    const first = id(), second = id();
    await staff.unrung.ring(ringOf(), { orderId: first });
    staff.drop();
    await staff.unrung.ring(ringOf(), { orderId: second });
    expect(staff.kept().sort()).toEqual([first, second].sort());
  });

  it("tells the screens when the order is answered or cancelled, and keeps it no longer", async () => {
    const staff = await connections();
    const screen = staff.open(), answered = id(), cancelled = id();
    await staff.unrung.ring(ringOf(), { orderId: answered });
    await staff.unrung.ring(ringOf(), { orderId: cancelled });
    await staff.unrung.answered(answered);
    await staff.unrung.answered(cancelled, true);
    expect(screen.sent.slice(2)).toEqual([{ type: "answered", id: answered }, { type: "answered", id: cancelled, cancelled: true }]);
    expect(staff.kept()).toEqual([]);
  });

  it("tells every screen, also one too old for content, that the customer has an order, with the id and how long ago only", async () => {
    const staff = await connections();
    const fresh = staff.open(), old = staff.open(Date.now() - STAFF_FRESH_MS - 1), gone = staff.open(), orderId = id();
    gone.socket.send = () => { throw new Error("closed"); };
    staff.unrung.picked(orderId, NOON - 2000);
    for (const screen of [fresh, old]) expect([screen.sent, screen.closed]).toEqual([[{ type: "picked", id: orderId, age: 2000 }], null]);
    expect(staff.kept()).toEqual([]);
  });

  it("keeps an unanswered one 5 minutes at most", async () => {
    const staff = await connections();
    staff.open();
    await staff.unrung.ring(ringOf(), { orderId: id() });
    vi.setSystemTime(NOON + RING_KEPT_MS);
    await staff.unrung.expire(Date.now());
    expect(staff.kept()).toEqual([]);
  });
});
