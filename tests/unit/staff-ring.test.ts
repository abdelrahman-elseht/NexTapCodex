// Ringing the staff's open screens as an order comes (workers/phase1-foundation/src/domain/staff-ring.ts, order-book-unrung.ts,
// order-book-object.ts): which screens ring, what a connection too old to be sent content gets when it signs in again, what
// is kept and when it goes. The real routes are in tests/integration/phase1-staff-ring.test.ts, the app's side in
// counter-ring.test.ts and owner-order-history.test.ts.
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { migrateOrderBook, OrderBook, type OrderSql } from "../../workers/phase1-foundation/src/domain/order-book";
import { orderRecord } from "../../workers/phase1-foundation/src/domain/order-records";
import { formatPagerPayload } from "../../workers/phase1-foundation/src/domain/pager-push";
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
    const unrung = new UnrungOrders({ getWebSockets: () => sockets.map((one) => one.socket) } as unknown as DurableObjectState, sql);
    return { unrung, open };
  }
  const id = () => crypto.randomUUID();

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

  it("tells the screens of every answer and cancel, also a screen too old for content", async () => {
    const staff = await connections();
    const screen = staff.open(Date.now() - STAFF_FRESH_MS - 1), answered = id(), cancelled = id();
    await staff.unrung.answered(answered);
    await staff.unrung.answered(cancelled, true);
    expect([screen.sent, screen.closed]).toEqual([[{ type: "answered", id: answered }, { type: "answered", id: cancelled, cancelled: true }], null]);
  });

  it("tells every screen, also one too old for content, that the customer has an order, with the id and how long ago only", async () => {
    const staff = await connections();
    const fresh = staff.open(), old = staff.open(Date.now() - STAFF_FRESH_MS - 1), gone = staff.open(), orderId = id();
    gone.socket.send = () => { throw new Error("closed"); };
    staff.unrung.picked(orderId, NOON - 2000);
    for (const screen of [fresh, old]) expect([screen.sent, screen.closed]).toEqual([[{ type: "picked", id: orderId, age: 2000 }], null]);
  });
});

/** A screen that connects, over the object's own order book. `hold`: a matching query's result is handed back only when the
 * test lets it, so a ring can come while the connect is under way. */
describe("a screen that connects", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  async function cafe() {
    const file = new DatabaseSync(":memory:");
    let hold: RegExp | null = null;
    const waiting: Array<() => void> = [];
    const sql: OrderSql = {
      all: <T>(query: string, ...args: unknown[]) => {
        const rows = file.prepare(query).all(...(args as never[])) as T[];
        return hold?.test(query) ? new Promise<T[]>((done) => { waiting.push(() => done(rows)); }) : Promise.resolve(rows);
      },
      run: async (query: string, ...args: unknown[]) => Number(file.prepare(query).run(...(args as never[])).changes),
    };
    await migrateOrderBook(sql);
    const sockets: WebSocket[] = [], sent: Array<Record<string, unknown>> = [];
    let closed: number | null = null;
    vi.stubGlobal("WebSocketPair", class {
      0 = {};
      1: unknown;
      constructor() {
        let attached: unknown;
        this[1] = { send: (text: string) => sent.push(JSON.parse(text) as Record<string, unknown>), close: (code: number) => { closed = code; },
          serializeAttachment: (value: unknown) => { attached = value; }, deserializeAttachment: () => attached };
      }
    });
    vi.stubGlobal("Response", class { constructor(readonly body: unknown, readonly init: unknown) {} });
    const unrung = new UnrungOrders({ getWebSockets: () => [...sockets], acceptWebSocket: (one: WebSocket) => sockets.push(one) } as unknown as DurableObjectState, sql);
    const book = new OrderBook(sql, "page");
    let phones = 0;
    const order = async () => {
      const orderId = crypto.randomUUID(), ring = ringOf();
      phones += 1;
      expect(await book.guard({ table: String(phones), device: String(phones).padStart(32, "a"), orderId, ring,
        record: orderRecord({ tableNumber: "4", items: [{ name: "Latte", quantity: 1 }] }) })).toMatchObject({ ok: true });
      return { orderId, ring };
    };
    const rungIds = () => sent.filter((said) => said.type === "ring").map((said) => said.id);
    const named = () => (sent.find((said) => said.type === "hello")?.waiting as Array<{ id: string; age: number }> | undefined);
    const tick = async () => { for (let i = 0; i < 50; i += 1) await Promise.resolve(); };
    return { unrung, book, order, sent, rungIds, named, closed: () => closed, socket: () => sockets.at(-1)!,
      holdReads: (pattern: RegExp) => { hold = pattern; }, release: async () => { hold = null; for (const go of waiting.splice(0)) go(); await tick(); }, tick };
  }

  it("gets an order that rings while it is connecting", async () => {
    const till = await cafe();
    till.holdReads(/FROM order_held WHERE at>/);
    const connected = till.unrung.connect("cashier", true);
    await till.tick();
    const order = await till.order();
    await till.unrung.ring(order.ring, order);
    await till.release();
    await connected;
    expect(till.rungIds()).toContain(order.orderId);
  });

  it("an older app is rung every order of the last 5 minutes and named none; a newer one is rung 10 at most and named the rest, oldest first", async () => {
    const till = await cafe();
    const ids: string[] = [];
    for (let n = 0; n < 12; n += 1) { vi.setSystemTime(NOON + n); ids.push((await till.order()).orderId); }
    await till.unrung.connect("cashier", true);
    expect([till.rungIds(), till.named()]).toEqual([ids, undefined]);
    till.sent.length = 0;
    await till.unrung.connect("cashier", true, null, null, undefined, true);
    expect([till.rungIds(), till.named()!.map((one) => one.id)]).toEqual([ids.slice(2), ids.slice(0, 2)]);
    vi.setSystemTime(NOON + RING_KEPT_MS + 100);
    till.sent.length = 0;
    await till.unrung.connect("cashier", true);
    expect(till.rungIds()).toEqual([]);
  });

  it("names 150 waiting orders and sends their content 10 at a time, and no content once the connection is a minute old", async () => {
    const till = await cafe();
    const ids: string[] = [];
    for (let n = 0; n < 150; n += 1) { vi.setSystemTime(NOON + n); ids.push((await till.order()).orderId); }
    vi.setSystemTime(NOON + RING_KEPT_MS + 200);
    await till.unrung.connect("cashier", true, null, null, undefined, true);
    expect([till.rungIds(), till.named()!.map((one) => one.id)]).toEqual([[], ids]);
    till.sent.length = 0;
    await till.unrung.said(till.socket(), `want ${ids.slice(0, 10).join(" ")}`);
    expect(till.sent).toHaveLength(1);
    const part = till.sent[0] as { type: string; orders: Array<{ id: string; age: number; order: Record<string, unknown> }> };
    expect([part.type, part.orders.map((one) => one.id)]).toEqual(["missed", ids.slice(0, 10)]);
    expect(part.orders[0]).toMatchObject({ age: RING_KEPT_MS + 200, order: { o: ids[0], at: NOON, table: "4", items: [{ n: "Latte", q: 1 }] } });
    // answered and cancelled ones are not sent, and are named when asked about; one still waiting is not
    await till.book.mark(ids[0]!, "done");
    await till.book.cancel(ids[1]!);
    till.sent.length = 0;
    await till.unrung.said(till.socket(), `want ${ids[0]} ${ids[1]} ${ids[2]}`);
    await till.unrung.said(till.socket(), `check ${ids.slice(0, 100).join(" ")}`);
    expect((till.sent[0]!.orders as Array<{ id: string }>).map((one) => one.id)).toEqual([ids[2]]);
    expect(till.sent[1]).toEqual({ type: "settled", answered: [ids[0]], cancelled: [ids[1]] });
    expect(till.closed()).toBeNull();
    vi.setSystemTime(Date.now() + STAFF_FRESH_MS + 1);
    till.sent.length = 0;
    await till.unrung.said(till.socket(), `want ${ids[2]}`);
    expect([till.sent, till.closed()]).toEqual([[], REAUTHORIZE]);
  });

  it("sends a connecting screen everything the push carried", async () => {
    const till = await cafe();
    const orderId = crypto.randomUUID();
    const content = { tableNumber: "4", customerName: "Sara", phone: "+201000000000", note: "no sugar", stamp: true, stampByPhone: true, groupStamps: 2,
      card: { stamps: 2, needed: 5, ready: 1, taken: 3, gift: { en: "A free latte", ar: "لاتيه مجاني" } }, gift: "used" as const, offers: ["Two for one"], offerMinors: [-500], readyInMinutes: 15,
      prices: { subtotalMinor: 5000, serviceMinor: 100, taxMinor: 200, deliveryFeeMinor: 0, totalMinor: 4800, currency: "EGP" },
      items: [{ name: "Latte", quantity: 2, options: ["Oat"], minor: 5000, offer: true }, { name: "Tea", quantity: 1, problem: "unchecked" as const }] };
    const message = { businessId: "business", pageId: "page", orderId, counterQuiet: true, ...content };
    const delivery = { mode: "delivery" as const, customerName: "Sara", phone: "+201000000000", details: "12 Nile St", building: "3", instructions: "ring twice", items: [{ name: "Latte", quantity: 1 }] };
    for (const [id, sent, record] of [[orderId, message, content], [crypto.randomUUID(), { pageId: "page", ...delivery }, delivery]] as const) {
      expect(await till.book.guard({ table: id, device: id.replaceAll("-", "").slice(0, 32), orderId: id, ring: { ...ringOf(), message: sent }, record: orderRecord(record) })).toMatchObject({ ok: true });
    }
    await till.unrung.connect("cashier", true, null, null, undefined, true);
    const rung = new Map(till.sent.filter((said) => said.type === "ring").map((said) => [said.id, said.order]));
    const other = [...rung.keys()].find((id) => id !== orderId) as string;
    for (const one of [message, { pageId: "page", orderId: other, ...delivery }]) {
      expect(rung.get(one.orderId)).toEqual({ ...JSON.parse(new TextDecoder().decode(formatPagerPayload(one))) as object, at: NOON });
    }
  });

  it("names no order of another waiter's tables", async () => {
    const till = await cafe();
    await till.order();
    vi.setSystemTime(NOON + RING_KEPT_MS);
    await till.unrung.connect("cashier", true, null, null, { ids: [], tables: "1-3" }, true);
    expect(till.named()).toEqual([]);
  });
});
