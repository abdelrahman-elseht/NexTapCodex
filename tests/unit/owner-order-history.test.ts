// Order history kept on the staff phone: the service worker saves each pager order in IndexedDB (public/pager-sw.js),
// the owner app lists, marks and clears it (apps/owner/order-history/store.ts) and exports CSV (csv.ts). A small
// in-memory IndexedDB stands in for the browser's, so the worker and the app are checked against the same store.
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildOrderCsv, csvCell, localStamp } from "@/apps/owner/order-history/csv";
import type { KeptOrder } from "@/apps/owner/order-history/store";
import { readPagerOrder } from "@/apps/owner/screens/pager-order";

const swSource = readFileSync(new URL("../../apps/owner/public/pager-sw.js", import.meta.url), "utf8");
const origin = "https://owner.example";
const later = (fn: () => void) => setTimeout(fn, 0);

type Row = Record<string, unknown>;
type Range = { upper?: number; lower?: number; lowerOpen?: boolean };
const inRange = (value: number, range?: Range) => !range || ((range.upper === undefined || value <= range.upper)
  && (range.lower === undefined || (range.lowerOpen ? value > range.lower : value >= range.lower)));
const keyRange = { upperBound: (upper: number) => ({ upper }), lowerBound: (lower: number, lowerOpen = false) => ({ lower, lowerOpen }) };
type Req = { result?: unknown; error?: unknown; onsuccess?: (e: unknown) => void; onerror?: (e: unknown) => void; onupgradeneeded?: () => void };

/** Just enough IndexedDB for the order history: one database, object stores with a keyPath, single-field indexes. */
function fakeIndexedDb() {
  const stores = new Map<string, { keyPath: string; rows: Map<string, Row>; indexes: Map<string, string> }>();
  let version = 0;
  const opened: string[] = [];
  function transaction() {
    let pending = 0;
    let finished = false;
    const tx: { oncomplete?: () => void; onerror?: () => void; onabort?: () => void; error?: unknown; objectStore: (name: string) => unknown } = { objectStore };
    const settle = () => later(() => { if (!pending && !finished) { finished = true; tx.oncomplete?.(); } });
    function request(run: (req: Req) => void, fail?: () => boolean): Req {
      const req: Req = {};
      pending += 1;
      later(() => {
        pending -= 1;
        if (fail?.()) {
          let prevented = false;
          req.onerror?.({ target: req, preventDefault: () => { prevented = true; }, stopPropagation: () => undefined });
          if (!prevented) { finished = true; tx.onabort?.(); return; }
        } else { run(req); req.onsuccess?.({ target: req }); }
        settle();
      });
      return req;
    }
    function cursorOver(entries: Array<[string, Row]>, rows: Map<string, Row>): Req {
      const req: Req = {};
      let at = 0;
      const fire = () => {
        pending += 1;
        later(() => {
          pending -= 1;
          const entry = entries[at];
          req.result = entry ? { primaryKey: entry[0], value: entry[1], delete: () => { rows.delete(entry[0]); }, continue: () => { at += 1; fire(); } } : null;
          req.onsuccess?.({ target: req });
          settle();
        });
      };
      fire();
      return req;
    }
    function objectStore(name: string) {
      const store = stores.get(name)!;
      const sorted = (field: string) => [...store.rows.entries()].filter(([, row]) => row[field] !== undefined).sort((a, b) => Number(a[1][field]) - Number(b[1][field]));
      return {
        add: (row: Row) => request(() => { store.rows.set(String(row[store.keyPath]), structuredClone(row)); }, () => store.rows.has(String(row[store.keyPath]))),
        put: (row: Row) => request(() => { store.rows.set(String(row[store.keyPath]), structuredClone(row)); }),
        get: (key: string) => request((req) => { req.result = store.rows.get(key); }),
        delete: (key: string) => request(() => { store.rows.delete(key); }),
        count: () => request((req) => { req.result = store.rows.size; }),
        openCursor: () => cursorOver([...store.rows.entries()], store.rows),
        index: (indexName: string) => {
          const field = store.indexes.get(indexName)!;
          return {
            getAll: () => request((req) => { req.result = sorted(field).map(([, row]) => structuredClone(row)); }),
            openKeyCursor: (range?: Range) => cursorOver(sorted(field).filter(([, row]) => inRange(Number(row[field]), range)), store.rows),
            openCursor: (range?: Range) => cursorOver(sorted(field).filter(([, row]) => inRange(Number(row[field]), range)), store.rows),
          };
        },
      };
    }
    return tx;
  }
  const db = {
    createObjectStore: (name: string, { keyPath }: { keyPath: string }) => {
      const store = { keyPath, rows: new Map<string, Row>(), indexes: new Map<string, string>() };
      stores.set(name, store);
      return { createIndex: (index: string, field: string) => { store.indexes.set(index, field); } };
    },
    transaction: () => transaction(),
    close: () => undefined,
  };
  return {
    open: (name: string, wanted: number) => {
      opened.push(name);
      const req: Req = {};
      later(() => {
        req.result = db;
        if (version < wanted) { version = wanted; req.onupgradeneeded?.(); }
        req.onsuccess?.({ target: req });
      });
      return req;
    },
    rows: () => [...(stores.get("orders")?.rows.values() ?? [])],
    seed: (rows: Row[]) => { for (const row of rows) stores.get("orders")!.rows.set(String(row.k), row); },
    opened,
  };
}

function loadWorker(indexedDB: unknown, bodies: string[] = [], answer: "ringing" | "off" = "off") {
  const handlers: Record<string, (event: Record<string, unknown>) => void> = {};
  const notifications: string[] = [], tags: string[] = [], told: unknown[] = [], asked: unknown[] = [], opened: string[] = [], datas: unknown[] = [];
  const open = { url: `${origin}/owner/`, visibilityState: "visible", postMessage: (message: { type?: string }, ports?: unknown[]) => {
    if (message.type !== "nextap-pager-order") { told.push(message); return; }
    asked.push(message);
    (ports?.[0] as MessagePort).postMessage(answer);
  } };
  const self = {
    addEventListener: (name: string, handler: (event: Record<string, unknown>) => void) => { handlers[name] = handler; },
    location: { origin },
    navigator: { language: "en-GB" },
    indexedDB,
    registration: { getNotifications: async () => [], showNotification: async (title: string, options?: { body?: string; tag?: string; data?: unknown }) => { notifications.push(title); tags.push(options?.tag ?? ""); bodies.push(options?.body ?? ""); datas.push(options?.data); } },
    clients: { matchAll: async () => (opened.length ? [] : [open]), openWindow: async (url: string) => { opened.push(url); } },
  };
  runInNewContext(swSource, { self, caches: {}, fetch, Request, Response, URL, TextEncoder, btoa, Date, JSON, String, Array, Number, Promise, Set, MessageChannel, setTimeout, clearTimeout,
    IDBKeyRange: keyRange });
  return {
    notifications, tags, told, asked,
    /** Taps the last notification with no app window open, and returns the address it opens. */
    tap: async () => {
      opened.push("");
      let work: Promise<unknown> = Promise.resolve();
      handlers.notificationclick!({ notification: { data: datas.at(-1), close: () => undefined }, waitUntil: (promise: Promise<unknown>) => { work = promise; } });
      await work;
      return new URL(opened.pop()!);
    },
    /** An order that rang no phone, handed over by the open app; resolves what the worker answers. */
    held: async (payload: unknown) => {
      let reply: unknown, work: Promise<unknown> = Promise.resolve();
      handlers.message!({ data: { type: "nextap-held-order", payload }, ports: [{ postMessage: (answer: unknown) => { reply = answer; } }], waitUntil: (promise: Promise<unknown>) => { work = promise; } });
      await work;
      return reply as { kept: boolean; cancelled?: boolean; order?: Row; b?: string; p?: string };
    },
    /** A new order the open app got over its connection, before its push; resolves what the worker answers. */
    live: async (payload: unknown) => {
      let reply: unknown, work: Promise<unknown> = Promise.resolve();
      handlers.message!({ data: { type: "nextap-live-order", payload }, ports: [{ postMessage: (answer: unknown) => { reply = answer; } }], waitUntil: (promise: Promise<unknown>) => { work = promise; } });
      await work;
      return reply as { kept: boolean; ring?: Row };
    },
    /** What each notification was shown with. */
    datas: datas as Array<{ answered?: boolean }>,
    push: async (payload: unknown) => {
      let work: Promise<unknown> = Promise.resolve();
      handlers.push!({ data: { json: () => payload }, waitUntil: (promise: Promise<unknown>) => { work = promise; } });
      await work;
    },
  };
}

const id = (n: number) => `0d4b7c1e-2f3a-4b5c-8d6e-${String(n).padStart(12, "0")}`;
const tableOrder = { table: "4", name: "Mona", items: [{ q: 2, n: "Latte", o: ["Oat"] }], note: "No sugar", b: "biz1", p: "page1", o: id(1) };

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("pager orders kept on the phone by the service worker", () => {
  it("keeps each order with its page and server id, still shows the notification, and keeps no test ring", async () => {
    const idb = fakeIndexedDb();
    const sw = loadWorker(idb);
    await sw.push(tableOrder);
    await sw.push({ kind: "test", b: "biz1", p: "page1" });
    await sw.push({ table: "", name: "Ali", items: [{ q: 1, n: "Tea" }], b: "biz1", p: "page2", m: "delivery", ph: "01012345678", ad: "12 Nile St", s: 1, o: id(2) });
    expect(sw.notifications).toEqual(["Table 4 · Mona", "Test ring", "Delivery · Ali"]);
    const rows = idb.rows();
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ k: id(1), id: id(1), b: "biz1", p: "page1", table: "4", name: "Mona", note: "No sugar" });
    expect(rows[1]).toMatchObject({ k: id(2), p: "page2", mode: "delivery", phone: "01012345678", details: "12 Nile St", stamp: true });
  });

  it("tells the open app an order is kept only when nothing rings for it, so a list with the ring off shows it at once", async () => {
    for (const [answer, told] of [["off", [{ type: "nextap-order-kept" }]], ["ringing", []]] as const) {
      const idb = fakeIndexedDb(), sw = loadWorker(idb, [], answer);
      await sw.push(tableOrder);
      expect(idb.rows()).toHaveLength(1); // kept before the app hears of it
      expect(sw.told).toEqual(told);
    }
  });

  it("keeps an order that rang no phone like a pushed one, once, and shows no notification", async () => {
    const idb = fakeIndexedDb();
    const sw = loadWorker(idb);
    const reply = await sw.held(tableOrder);
    expect(reply).toMatchObject({ kept: true, cancelled: false, b: "biz1", p: "page1", order: { id: id(1), table: "4", name: "Mona" } });
    expect(await sw.held(tableOrder)).toMatchObject({ kept: true, cancelled: false });
    expect(idb.rows()).toHaveLength(1);
    expect(idb.rows()[0]).toMatchObject({ k: id(1), p: "page1", note: "No sugar", unrung: true });
    expect(sw.notifications).toEqual([]);
  });

  it("keeps an order that came over the connection like a pushed one, and hands back what to ring", async () => {
    const idb = fakeIndexedDb(), sw = loadWorker(idb);
    const reply = await sw.live(tableOrder);
    expect(reply).toMatchObject({ kept: true, ring: { type: "nextap-pager-order", title: "Table 4 · Mona", test: false } });
    expect(String(reply.ring!.tag)).toMatch(new RegExp(`^pager-4-\\d+-${id(1)}$`));
    expect(String(reply.ring!.url)).toContain("#order=");
    expect(sw.notifications).toEqual([]);
    // its push later is the same order: still one in the history, never one that rang no phone
    await sw.push(tableOrder);
    expect(sw.notifications).toEqual(["Table 4 · Mona"]);
    expect(idb.rows()).toHaveLength(1);
    expect(idb.rows()[0]).not.toHaveProperty("unrung");
  });

  it("rings nothing over the connection for table-orders-only, a cancelled order or a signed-out phone", async () => {
    const quiet = await loadWorker(fakeIndexedDb()).live({ ...tableOrder, m: "pickup", q: 1 });
    expect(quiet).toEqual({ kept: true });
    const sw = loadWorker(fakeIndexedDb());
    await sw.push({ kind: "cancel", o: id(1), b: "biz1", p: "page1", table: "4" });
    expect(await sw.live(tableOrder)).toEqual({ kept: true });
    const out = fakeIndexedDb(), signedOut = loadWorker(out);
    await signedOut.live({ ...tableOrder, o: id(2) });
    out.seed([{ k: "signed-out" }]);
    expect(await signedOut.live(tableOrder)).toEqual({ kept: false });
  });

  it("does not ring or list again an order answered before its push came, and shows that push without a sound", async () => {
    const idb = fakeIndexedDb(), sw = loadWorker(idb, [], "ringing");
    await sw.live(tableOrder);
    idb.seed([{ ...idb.rows()[0]!, state: "done" }]);
    await sw.push(tableOrder);
    expect(sw.asked).toEqual([]);
    expect(sw.datas.at(-1)).toMatchObject({ answered: true });
    expect(idb.rows()[0]).toMatchObject({ state: "done" });
    expect(await sw.live(tableOrder)).toEqual({ kept: true });
  });

  it("keeps the longer stay in New for an order that rang no phone, also when the connection brought it first", async () => {
    const idb = fakeIndexedDb(), sw = loadWorker(idb);
    await sw.live(tableOrder);
    await sw.held(tableOrder);
    expect(idb.rows()).toHaveLength(1);
    expect(idb.rows()[0]).toMatchObject({ k: id(1), unrung: true });
  });

  it("says a held order was cancelled before, and never says kept when the phone could not save it", async () => {
    const sw = loadWorker(fakeIndexedDb());
    await sw.push({ kind: "cancel", o: id(1), b: "biz1", p: "page1", table: "4" });
    expect(await sw.held(tableOrder)).toMatchObject({ kept: true, cancelled: true });
    expect(await loadWorker(undefined).held(tableOrder)).toEqual({ kept: false });
    expect(await loadWorker(fakeIndexedDb()).held({ table: "4" })).toEqual({ kept: false });
  });

  it("puts a delivery's address and a pickup's time in the notification, never on a table order", async () => {
    const bodies: string[] = [];
    const sw = loadWorker(fakeIndexedDb(), bodies);
    await sw.push({ table: "", name: "", items: [{ q: 1, n: "Tea" }], m: "delivery", ph: "01012345678", ad: "12 Nile St, Maadi", bu: "Building 1, floor 3", o: id(5) });
    await sw.push({ table: "", name: "Mona", items: [{ q: 1, n: "Tea" }], m: "pickup", ph: "01012345678", ad: "7:30 PM", bu: "ignored", o: id(6) });
    await sw.push({ ...tableOrder, ad: "not shown", o: id(7) });
    expect(bodies[0]!.split("\n")[0]).toBe("12 Nile St, Maadi · Building 1, floor 3");
    expect(bodies[1]!.split("\n")[0]).toBe("7:30 PM");
    expect(bodies[2]).not.toContain("not shown");
  });

  it("shows a priced order's total first (the lock screen cuts long bodies), then the item names and the lines the menu no longer offers, and keeps its prices", async () => {
    const idb = fakeIndexedDb();
    const bodies: string[] = [];
    const sw = loadWorker(idb, bodies);
    const priced = { ...tableOrder, o: id(8), items: [{ q: 2, n: "Mint tea", p: 6000 }, { q: 1, n: "Cake", x: "sold_out" }], of: ["Discount 10%"], om: [600],
      pr: { s: 6000, sv: 648, tx: 830, t: 6878, c: "EGP" } };
    await sw.push(priced);
    expect(bodies[0]!.split("\n")).toEqual(["Total: 68.78 EGP", "2 × Mint tea", "1 × Cake ⚠ Sold out", "Discount 10%", "Note: No sugar"]);
    expect(idb.rows()[0]).toMatchObject({ items: [{ n: "Mint tea", p: 6000 }, { n: "Cake", x: "sold_out" }], offers: ["Discount 10%"], offerMinors: [600],
      prices: { subtotal: 6000, service: 648, tax: 830, delivery: 0, total: 6878, currency: "EGP" } });
    // totals that are not whole amounts, or offer amounts that do not match the offers, are dropped; the order still comes
    await sw.push({ ...priced, o: id(9), om: [600, 5], pr: { s: 6000, t: "68.78", c: "EGP" } });
    expect(idb.rows()[1]).not.toHaveProperty("prices");
    expect(idb.rows()[1]).not.toHaveProperty("offerMinors");
    expect(bodies[1]).not.toContain("Total");
  });

  it("keeps the server's send time for an order that reached the phone late, never a time ahead of the phone's clock", async () => {
    const idb = fakeIndexedDb();
    const sw = loadWorker(idb);
    const sent = Date.now() - 90_000;
    await sw.push({ ...tableOrder, at: sent });
    await sw.push({ ...tableOrder, o: id(3), at: Date.now() + 3_600_000 });
    await sw.push({ ...tableOrder, o: id(4) });
    const [late, ahead, none] = idb.rows();
    expect(late).toMatchObject({ receivedAt: sent });
    expect(Number(ahead!.receivedAt)).toBeLessThanOrEqual(Date.now());
    expect(Number(none!.receivedAt)).toBeGreaterThan(sent);
  });

  it("keeps the first copy when the same order is pushed again (a retry to this phone)", async () => {
    const idb = fakeIndexedDb();
    const sw = loadWorker(idb);
    await sw.push(tableOrder);
    await sw.push({ ...tableOrder, name: "Changed" });
    expect(idb.rows()).toHaveLength(1);
    expect(idb.rows()[0]).toMatchObject({ name: "Mona" });
  });

  it("drops orders older than 60 days and the oldest beyond 5,000", async () => {
    const idb = fakeIndexedDb();
    const sw = loadWorker(idb);
    await sw.push(tableOrder);
    const now = Date.now();
    idb.seed([{ k: "old", p: "page1", receivedAt: now - 61 * 864e5 }, ...Array.from({ length: 5000 }, (_, n) => ({ k: `r${n}`, p: "page1", receivedAt: now - 864e5 + n }))]);
    await sw.push({ ...tableOrder, o: id(3) });
    const keys = idb.rows().map((row) => row.k);
    expect(keys).not.toContain("old");
    expect(keys).toHaveLength(5000);
    expect(keys).toContain(id(3));
    expect(keys).not.toContain("r0");
  });

  it("uses the same limits as the owner app's history screen states", async () => {
    const { KEEP_DAYS, KEEP_MAX } = await import("@/apps/owner/order-history/store");
    expect(swSource).toContain(`const ORDER_DAYS = ${KEEP_DAYS};`);
    expect(swSource).toContain(`const ORDER_MAX = ${KEEP_MAX};`);
  });

  it("still shows the notification when the phone has no IndexedDB or it fails to open", async () => {
    const none = loadWorker(undefined);
    await none.push(tableOrder);
    const broken = loadWorker({ open: () => { const req: Req = {}; later(() => req.onerror?.({})); return req; } });
    await broken.push(tableOrder);
    expect([...none.notifications, ...broken.notifications]).toEqual(["Table 4 · Mona", "Table 4 · Mona"]);
  });
});

describe("signing out clears the orders kept on this phone", () => {
  const signedOutPhone = async (keepBefore: number | null) => {
    const idb = fakeIndexedDb(), sw = loadWorker(idb);
    await sw.push(tableOrder);
    await sw.push({ ...tableOrder, table: "7", p: "page2", o: id(2), at: Date.now() - 50 * 86_400_000 });
    vi.stubGlobal("indexedDB", idb);
    vi.stubGlobal("IDBKeyRange", keyRange);
    const store = await import("@/apps/owner/order-history/store");
    expect((await store.listAllKeptOrders()).map((row) => [row.pageId, row.table])).toEqual([["page1", "4"], ["page2", "7"]]);
    await store.forgetOrders(keepBefore);
    return { idb, sw, store };
  };

  it("removes every order, and keeps none that arrives until a sign-in; the alert still shows", async () => {
    const { idb, sw, store } = await signedOutPhone(null);
    expect(idb.rows()).toEqual([{ k: "signed-out", stub: true }]);
    await sw.push({ ...tableOrder, table: "9", o: id(3) });
    expect(sw.notifications.at(-1)).toBe("Table 9 · Mona");
    expect(await sw.held({ ...tableOrder, o: id(5) })).toEqual({ kept: false });
    expect(await store.listAllKeptOrders()).toEqual([]);
    expect(idb.rows()).toHaveLength(1);
    await store.keepOrdersAgain();
    await sw.push({ ...tableOrder, o: id(4) });
    expect((await store.listAllKeptOrders()).map((row) => row.id)).toEqual([id(4)]);
  });

  it("keeps only what is older than the given time when the session merely ran out", async () => {
    const { store } = await signedOutPhone(Date.now() - 44 * 86_400_000);
    expect((await store.listAllKeptOrders()).map((row) => row.id)).toEqual([id(2)]);
  });
});

describe("order history in the owner app", () => {
  it("lists only this page's orders newest first, marks them, and clears only this page", async () => {
    const idb = fakeIndexedDb();
    const sw = loadWorker(idb);
    await sw.push(tableOrder);
    await sw.push({ ...tableOrder, table: "7", o: id(4) });
    await sw.push({ ...tableOrder, p: "page2", o: id(5) });
    vi.stubGlobal("indexedDB", idb);
    vi.stubGlobal("IDBKeyRange", keyRange);
    const store = await import("@/apps/owner/order-history/store");
    let rows = await store.listKeptOrders("page1");
    expect(rows.map((row) => row.table)).toEqual(["7", "4"]);
    await store.markKeptOrder(id(1), "stamped");
    await store.markKeptOrder(id(1), "done");
    await store.markKeptOrder(id(4), "ignored");
    await store.markKeptOrder("missing", "done");
    rows = await store.listKeptOrders("page1");
    expect(rows.map((row) => row.state)).toEqual(["ignored", "stamped"]);
    const [newer, older] = rows;
    expect(await store.countKeptSince("page1", 0)).toBe(2);
    expect(await store.countKeptSince("page1", older!.receivedAt)).toBe(newer!.receivedAt > older!.receivedAt ? 1 : 0);
    expect(await store.countKeptSince("page2", 0)).toBe(1);
    expect(await store.clearKeptOrders("page1")).toBe(2);
    expect(await store.listKeptOrders("page1")).toEqual([]);
    expect((await store.listKeptOrders("page2")).map((row) => row.id)).toEqual([id(5)]);
  });
});

describe("what the Worker says of the orders this phone confirmed (received)", () => {
  const phone = async () => {
    const idb = fakeIndexedDb(), sw = loadWorker(idb);
    await sw.push(tableOrder);
    await sw.push({ ...tableOrder, table: "7", o: id(4) });
    vi.stubGlobal("indexedDB", idb);
    vi.stubGlobal("IDBKeyRange", keyRange);
    const store = await import("@/apps/owner/order-history/store");
    await store.markKeptOrder(id(1), "done");
    await store.markKeptOrder(id(4), "done");
    return { store, row: async (orderId: string) => (await store.listKeptOrders("page1")).find((one) => one.id === orderId)! };
  };

  it("keeps each mark once, only on orders this phone has, and a closed one stays closed", async () => {
    const { store, row } = await phone();
    vi.useFakeTimers({ toFake: ["Date"] });
    const first = Date.now();
    await store.markKeptFromWorker({ ready: [id(1), id(9)], received: [id(4)] });
    vi.setSystemTime(first + 60_000);
    await store.markKeptFromWorker({ ready: [id(1)], received: [id(4)] });
    vi.useRealTimers();
    expect([(await row(id(1))).readyAt, (await row(id(4))).gotAt, (await row(id(4))).readyAt]).toEqual([first, first, undefined]);
    expect((await store.listKeptOrders("page1")).map((one) => one.id).sort()).toEqual([id(1), id(4)]);
    expect(await store.keptOrderMarks(id(4))).toEqual({ state: "done", doneAt: expect.any(Number), gotAt: first });
    await store.markKeptClosed(id(1));
    expect((await row(id(1))).closedAt).toEqual(expect.any(Number));
  });

  it("keeps \"Not picked up\" over a later read that still says the guest has it", async () => {
    const { store, row } = await phone();
    await store.markKeptFromWorker({ received: [id(4)] });
    await store.markKeptNotGot(id(4));
    await store.markKeptFromWorker({ received: [id(4)] });
    await store.markKeptFromWorker({ received: [id(4)], receivedAges: { [id(4)]: 0 } });
    expect(await row(id(4))).toMatchObject({ gotAt: expect.any(Number), notGotAt: expect.any(Number) });
    expect((await row(id(1))).notGotAt).toBeUndefined();
  });

  /** Where the cashier's page has order `n`, and the minutes-left line under it, from what this phone has kept. */
  const shownAs = async (store: Awaited<ReturnType<typeof phone>>["store"], n: number, now = Date.now()) => {
    const { buildTabs, collect } = await import("@/apps/owner/screens/counter/orders/tabs");
    const { leavesText } = await import("@/apps/owner/screens/counter/orders/words");
    const history = await store.listKeptOrders("page1");
    const entry = buildTabs(collect({ ring: [], handled: [], history, records: [], held: [], linked: null }), now).ready.find((one) => one.id === id(n));
    return entry?.marks.gotAt ? leavesText(entry.marks.gotAt, now, false) : entry ? "waiting" : null;
  };

  // the phone's own clock, right or hours out: the server only says how long ago
  it.each([["right", 0], ["three hours ahead", 3 * 3_600_000], ["a day behind", -86_400_000]])("counts the 5 minutes from the tap on a clock that is %s", async (_clock, off) => {
    const { store, row } = await phone();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + off);
    await store.markKeptFromWorker({ received: [id(4)], receivedAges: { [id(4)]: 3 * 60_000 } });
    expect((await row(id(4))).gotAt).toBe(Date.now() - 3 * 60_000);
    expect(await shownAs(store, 4)).toBe("Leaves by itself in 2 min");
    expect(await shownAs(store, 4, Date.now() + 2 * 60_000)).toBeNull();
    vi.useRealTimers();
  });

  it("keeps a tap over 5 minutes old out of Ready, and counts from now when an older Worker gives no time, never over 5 minutes", async () => {
    const { store, row } = await phone();
    await store.markKeptFromWorker({ ready: [id(1), id(4)] });
    expect(await shownAs(store, 4)).toBe("waiting");
    await store.markKeptFromWorker({ received: [id(4)], receivedAges: { [id(4)]: 6 * 60_000 } });
    expect(await shownAs(store, 4)).toBeNull();
    // it stays in order history
    expect(await row(id(4))).toMatchObject({ gotAt: expect.any(Number), state: "done" });
    await store.markKeptFromWorker({ received: [id(1)], receivedAges: { [id(1)]: -60_000 } });
    expect(await shownAs(store, 1)).toBe("Leaves by itself in 5 min");
  });

  it("takes an older Worker's answer, ids only, as said just now", async () => {
    const { store, row } = await phone();
    const before = Date.now();
    await store.markKeptFromWorker({ received: [id(4)] });
    expect((await row(id(4))).gotAt).toBeGreaterThanOrEqual(before);
    expect(await shownAs(store, 4)).toBe("Leaves by itself in 5 min");
  });

  it("gives the age of the oldest order still waited on, and none once all are received or closed", async () => {
    const { store, row } = await phone();
    const oldest = Math.min((await row(id(1))).receivedAt, (await row(id(4))).receivedAt), now = Date.now() + 5000;
    expect(await store.oldestAwaitingAge("page1", now)).toBe(now - oldest);
    expect(await store.oldestAwaitingAge("page2", now)).toBe(0);
    expect(await store.oldestAwaitingAge("page1", now + store.LIST_MS)).toBe(0);
    await store.markKeptFromWorker({ received: [id(1)] });
    await store.markKeptClosed(id(4));
    expect(await store.oldestAwaitingAge("page1", now)).toBe(0);
  });
});

describe("a guest's cancel reaches the staff phone", () => {
  const cancel = { v: 1, kind: "cancel", b: "biz1", p: "page1", o: id(1), table: "4" };
  const phone = async () => {
    const idb = fakeIndexedDb(), sw = loadWorker(idb);
    vi.stubGlobal("indexedDB", idb);
    vi.stubGlobal("IDBKeyRange", keyRange);
    const store = await import("@/apps/owner/order-history/store");
    return { idb, sw, store, rows: () => store.listKeptOrders("page1") };
  };

  it("marks the kept order as cancelled by the guest and tells the open app", async () => {
    const { sw, store, rows } = await phone();
    await sw.push(tableOrder);
    await sw.push(cancel);
    expect(await rows()).toMatchObject([{ id: id(1), name: "Mona", state: "cancelled", byGuest: true }]);
    expect(await store.keptOrderMarks(id(1))).toEqual({ state: "cancelled", byGuest: true });
    expect(sw.told).toEqual([{ type: "nextap-order-kept" }, { type: "nextap-order-marks", cancelled: [id(1)] }]);
    expect(sw.notifications.at(-1)).toBe("Table 4: guest cancelled");
  });

  it("never rings or offers an order whose cancel arrived first, and keeps it as cancelled", async () => {
    const { sw, store, rows } = await phone();
    await sw.push(cancel);
    expect([await rows(), await store.countKeptSince("page1", 0)]).toEqual([[], 0]);
    await sw.push(tableOrder);
    expect(sw.asked).toEqual([]);
    expect(sw.notifications).toEqual(["Table 4: guest cancelled", "Table 4: guest cancelled"]);
    expect(sw.tags).toEqual([`nextap-cancel-${id(1)}`, `nextap-cancel-${id(1)}`]);
    expect(await rows()).toMatchObject([{ id: id(1), name: "Mona", items: [{ n: "Latte" }], state: "cancelled", byGuest: true }]);
  });

  it("opens that order as cancelled from the cancel notice, even when this phone no longer has it", async () => {
    const at = "/owner/businesses/biz1/pages/page1/pager-devices";
    const { sw } = await phone();
    await sw.push(tableOrder);
    await sw.push(cancel);
    const url = await sw.tap();
    expect(url.pathname).toBe(at);
    expect(readPagerOrder(url.hash)).toMatchObject({ id: id(1), table: "4", name: "Mona", items: [{ n: "Latte" }], cancelled: true });
    // another phone, or cleared history: still that order, as cancelled
    const other = loadWorker(fakeIndexedDb());
    await other.push({ ...cancel, o: id(5), table: "9" });
    const bare = await other.tap();
    expect(bare.pathname).toBe(at);
    expect(readPagerOrder(bare.hash)).toEqual({ id: id(5), table: "9", name: "", items: [], note: "", truncated: 0, receivedAt: 0, cancelled: true });
  });

  it("never turns a confirmed order into a guest's cancel, and a staff cancel keeps its own words", async () => {
    const { sw, store, rows } = await phone();
    await sw.push(tableOrder);
    await sw.push({ ...tableOrder, table: "7", o: id(4) });
    await store.markKeptOrder(id(1), "done");
    await store.markKeptOrder(id(4), "done");
    await store.markKeptOrder(id(4), "cancelled");
    await sw.push(cancel);
    await store.markKeptFromWorker({ cancelled: [id(1), id(4)] });
    const marked = await rows();
    expect(marked.map((row) => [row.state, row.byGuest])).toEqual([["cancelled", undefined], ["done", undefined]]);
  });

  it("learns a cancel from the Worker when the push never came, and asks while an order is unanswered", async () => {
    const { sw, store, rows } = await phone();
    await sw.push(tableOrder);
    const [kept] = await rows(), now = Date.now() + 5000;
    expect(await store.oldestAwaitingAge("page1", now)).toBe(now - kept!.receivedAt);
    expect(await store.oldestAwaitingAge("page1", now + store.LIST_MS)).toBe(0);
    await store.markKeptFromWorker({ cancelled: [id(1), id(9)] });
    expect(await rows()).toMatchObject([{ state: "cancelled", byGuest: true }]);
    expect(await store.oldestAwaitingAge("page1", now)).toBe(0);
    expect(await store.keptByGuest([id(1), id(9)])).toEqual([id(1)]);
  });
});

describe("order history CSV", () => {
  const at = new Date(2026, 11, 12, 14, 5).getTime();
  const order = (extra: Partial<KeptOrder>): KeptOrder => ({ key: "k", pageId: "page1", table: "4", name: "Mona", items: [{ q: 2, n: "Latte", o: ["Oat"] }], note: "", truncated: 0, receivedAt: at, ...extra });

  it("says who cancelled a guest's cancel, and only that one", () => {
    const csv = buildOrderCsv([order({ state: "cancelled", byGuest: true }), order({ state: "cancelled" })], "en");
    expect(csv.split("\r\n").slice(1, 3).map((line) => line.includes("Cancelled by guest"))).toEqual([true, false]);
  });

  it("starts with a BOM, uses the phone's local time and one row per order", () => {
    const csv = buildOrderCsv([order({ id: id(1), state: "done", note: "No sugar" }),
      order({ table: "", mode: "pickup", phone: "201012345678", details: "8 pm", truncated: 3, flagged: true })], "en");
    expect(csv.startsWith("\uFEFF\"Received\",\"Type\"")).toBe(true);
    const lines = csv.slice(1).trim().split("\r\n");
    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe(`"2026-12-12 14:05","Table","4","Mona","","","","","2× Latte — Oat","2","No sugar","Done","","${id(1)}"`);
    // one item per line inside the Items cell (a line break inside the quotes), and the +3 on its own line
    expect(lines[2]).toBe(`"2026-12-12 14:05","Pickup","","Mona","201012345678","8 pm","","","2× Latte — Oat\n+3 more","2","","Open","Yes",""`);
  });

  it("puts each delivery address part in its own column, in the form's order, and each item on its own line", () => {
    const csv = buildOrderCsv([order({ table: "", mode: "delivery", phone: "201012345678", details: "١٢ شارع محب، المعادي", building: "عمارة ١، الدور ٣، شقة ٥", instructions: "Gate code 55",
      items: [{ q: 2, n: "A better morning", o: ["Drink: Latte", "Side: Butter croissant", "Size: Large"] }, { q: 1, n: "Water" }] })], "en");
    const head = csv.slice(1).split("\r\n")[0]!;
    expect(head).toContain('"WhatsApp","Delivery address or pickup time","Building / floor / apartment","Delivery instructions","Items"');
    expect(csv).toContain('"١٢ شارع محب، المعادي","عمارة ١، الدور ٣، شقة ٥","Gate code 55","2× A better morning — Drink: Latte, Side: Butter croissant, Size: Large\n1× Water","3"');
    expect(buildOrderCsv([order({ items: [{ q: 1, n: "شاي", o: ["الحجم: كبير", "السكر: بدون"] }] })], "ar")).toContain('"1× شاي — الحجم: كبير، السكر: بدون"');
  });

  it("writes Arabic headers and words for an Arabic owner", () => {
    const csv = buildOrderCsv([order({ items: [{ q: 1, n: "شاي" }], state: "stamped" })], "ar");
    expect(csv).toContain("\"وقت الوصول\",\"النوع\"");
    expect(csv).toContain("\"المبنى / الطابق / الشقة\"");
    expect(csv).toContain("\"طاولة\",\"4\",\"Mona\",\"\",\"\",\"\",\"\",\"1× شاي\",\"1\",\"\",\"مختوم\"");
  });

  it("never lets a guest's text run as a spreadsheet formula", () => {
    expect(csvCell("=HYPERLINK(\"x\")")).toBe("\"'=HYPERLINK(\"\"x\"\")\"");
    expect(csvCell(" +1")).toBe("\"' +1\"");
    expect(csvCell("Latte")).toBe("\"Latte\"");
  });
});

describe("keeping the order history safe on the phone", () => {
  const storage = new Map<string, string>();
  const localStorageStub = { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); } };

  it("asks the browser to keep its storage once and reports what it said", async () => {
    const { keepOnPhone } = await import("@/apps/owner/order-history/safety");
    const persist = vi.fn(async () => true);
    expect(await keepOnPhone({ persisted: async () => false, persist })).toBe("kept");
    expect(persist).toHaveBeenCalledTimes(1);
    const again = vi.fn(async () => true);
    expect(await keepOnPhone({ persisted: async () => true, persist: again })).toBe("kept");
    expect(again).not.toHaveBeenCalled();
    expect(await keepOnPhone({ persisted: async () => false, persist: async () => false })).toBe("not_kept");
    expect(await keepOnPhone({ persist: async () => { throw new Error("x"); } })).toBe("unsupported");
    expect(await keepOnPhone(undefined)).toBe("unsupported");
  });

  it("tells iPhone, Android and computer apart, installed or in a tab, and names the browser", async () => {
    const { whereOpen } = await import("@/apps/owner/order-history/safety");
    const nav = (userAgent: string, extra: Record<string, unknown> = {}) => ({ userAgent, platform: "", maxTouchPoints: 0, ...extra }) as unknown as Navigator;
    const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";
    expect(whereOpen(nav(iphone), false)).toEqual({ device: "iphone", installed: false, browser: "Safari" });
    expect(whereOpen(nav(iphone), true)).toEqual({ device: "iphone", installed: true, browser: "Safari" });
    expect(whereOpen(nav(iphone, { standalone: true }), false).installed).toBe(true);
    expect(whereOpen(nav("Mozilla/5.0 (iPhone) CriOS/131.0 Mobile Safari/604.1"), false).browser).toBe("Chrome");
    expect(whereOpen(nav("Mozilla/5.0 (Macintosh) Version/18.0 Safari/605.1.15", { platform: "MacIntel", maxTouchPoints: 5 }), false).device).toBe("iphone");
    expect(whereOpen(nav("Mozilla/5.0 (Linux; Android 14; SM-S918B) SamsungBrowser/26.0 Chrome/122.0 Mobile Safari/537.36"), true))
      .toEqual({ device: "android", installed: true, browser: "Samsung Internet" });
    expect(whereOpen(nav("Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile Safari/537.36"), false).browser).toBe("Chrome");
    expect(whereOpen(nav("Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36 Edg/131.0"), false)).toEqual({ device: "computer", installed: false, browser: "Edge" });
    expect(whereOpen(nav("Mozilla/5.0 (Macintosh) Version/18.0 Safari/605.1.15", { platform: "MacIntel" }), false).browser).toBe("Safari");
    expect(whereOpen(nav("Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0"), false).browser).toBe("Firefox");
  });

  it("reminds once a day while orders wait that were never downloaded", async () => {
    vi.stubGlobal("localStorage", localStorageStub);
    const safety = await import("@/apps/owner/order-history/safety");
    const noon = new Date(2026, 11, 12, 12).getTime();
    const yesterday = new Date(2026, 11, 11, 20).getTime();
    expect(safety.reminderDue(3, null, false, noon)).toBe(true);
    expect(safety.reminderDue(0, null, false, noon)).toBe(false);
    expect(safety.reminderDue(3, yesterday, false, noon)).toBe(true);
    expect(safety.reminderDue(3, noon - 3600_000, false, noon)).toBe(false);
    expect(safety.reminderDue(3, null, true, noon)).toBe(false);
    expect(safety.lastExportAt("page1")).toBeNull();
    safety.markExported("page1", yesterday);
    expect(safety.lastExportAt("page1")).toBe(yesterday);
    expect(safety.lastExportAt("page2")).toBeNull();
    expect(safety.remindedToday("page1", noon)).toBe(false);
    safety.dismissReminder("page1", noon);
    expect(safety.remindedToday("page1", noon + 3600_000)).toBe(true);
    expect(safety.remindedToday("page1", noon + 864e5)).toBe(false);
  });
});

describe("order times in the download", () => {
  it("are on the café's clock when its zone is known, whatever zone the phone is on", () => {
    const at = Date.parse("2026-12-12T22:30:00Z");
    expect(localStamp(at, "Africa/Cairo")).toBe("2026-12-13 00:30");
    expect(localStamp(at, "UTC")).toBe("2026-12-12 22:30");
  });
});
