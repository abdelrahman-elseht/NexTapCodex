// The staff apps' side of orders that rang no phone (apps/owner/unrung/): the list kept from the live connection, the
// connection itself, handing an order to the service worker, when staff are busy, and how long such an order stays in New.
// The window itself is checked in a browser; the Worker's side in order-held.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { busyNow, TAP_QUIET_MS } from "@/apps/owner/unrung/busy";
import { keepHeldOrder } from "@/apps/owner/unrung/keep";
import { askAccess, connectLive, REAUTHORIZE, waitFor } from "@/apps/owner/unrung/live";
import { createLine, overLine } from "@/apps/owner/unrung/line";
import { keepOpened, OPENED_KEPT, openedOrders } from "@/apps/owner/unrung/opened";
import { hello, NOTHING, ownerDueAt, OWNER_WAITS_MS, put, readStaffMessage, remove } from "@/apps/owner/unrung/state";
import { unrungWords } from "@/apps/owner/unrung/words";
import { buildTabs, collect } from "@/apps/owner/screens/counter/orders/tabs";
import type { KeptOrder } from "@/apps/owner/order-history/store";

const id = (n: number) => `0d4b7c1e-2f3a-4b5c-8d6e-${String(n).padStart(12, "0")}`;
const NOW = 1_000_000_000_000;

describe("the list of orders that rang no phone", () => {
  it("reads the Worker's messages and nothing else", () => {
    expect(readStaffMessage(JSON.stringify({ type: "hello", cashierPhone: false, open: [{ id: id(1), age: 5 }, { id: "x" }] })))
      .toEqual({ type: "hello", cashierPhone: false, open: [{ id: id(1), age: 5 }] });
    expect(readStaffMessage(JSON.stringify({ type: "order", id: id(1), age: 0, order: { table: "4" } }))).toEqual({ type: "order", id: id(1), age: 0, order: { table: "4" } });
    expect(readStaffMessage(JSON.stringify({ type: "answered", id: id(1), cancelled: true }))).toEqual({ type: "answered", id: id(1), cancelled: true });
    expect(readStaffMessage(JSON.stringify({ type: "ring", id: id(1), order: { table: "4" } }))).toEqual({ type: "ring", id: id(1), order: { table: "4" } });
    expect(readStaffMessage(JSON.stringify({ type: "picked", id: id(1), age: 2000, name: "Mona" }))).toEqual({ type: "picked", id: id(1), age: 2000 });
    expect(readStaffMessage(JSON.stringify({ type: "picked", id: id(1), age: -5 }))).toEqual({ type: "picked", id: id(1), age: 0 });
    // the line that carries staff taps must leave it for this reader
    expect(createLine("/owner/businesses/b/pages/p/", () => true).read(JSON.stringify({ type: "picked", id: id(1), age: 0 }))).toBe(false);
    for (const bad of [JSON.stringify({ type: "picked", id: "1", age: 0 }), JSON.stringify({ type: "ring", id: id(1) }), "pong", "{", JSON.stringify({ type: "answered", id: "1" }), JSON.stringify({ type: "new", id: id(1) }), 3]) expect(readStaffMessage(bad)).toBeNull();
  });

  it("keeps the waiting orders oldest first, and names those answered while the app was away", () => {
    let state = put(put(NOTHING, id(2), NOW - 10, {}), id(1), NOW - 20, {});
    expect(state.waiting.map((one) => one.id)).toEqual([id(1), id(2)]);
    state = put(state, id(2), NOW, { failed: true });
    expect(state.waiting[1]).toMatchObject({ since: NOW - 10, failed: true });
    const next = hello(state, { type: "hello", cashierPhone: true, open: [{ id: id(2), age: 0 }, { id: id(3), age: 60_000 }] }, NOW);
    expect(next.gone).toEqual([id(1)]);
    expect(next.state.waiting.map((one) => [one.id, one.since])).toEqual([[id(3), NOW - 60_000], [id(2), NOW - 10]]);
    expect(remove(next.state, id(3)).waiting).toHaveLength(1);
  });

  it("gives the cashier 3 minutes before the owner sees it, and none when no cashier phone is set up", () => {
    const one = { id: id(1), since: NOW, order: null };
    expect(ownerDueAt({ cashierPhone: true, waiting: [one] }, one)).toBe(NOW + OWNER_WAITS_MS);
    expect(ownerDueAt({ cashierPhone: false, waiting: [one] }, one)).toBe(NOW);
  });

  it("counts the waiting orders in both languages", () => {
    expect([1, 3].map(unrungWords(false).title)).toEqual(["1 order is waiting", "3 orders are waiting"]);
    expect([1, 2, 3, 11].map(unrungWords(true).title)).toEqual(["طلب واحد في الانتظار", "طلبان في الانتظار", "3 طلبات في الانتظار", "11 طلبًا في الانتظار"]);
  });
});

/** A screen and a WebSocket just enough for the live connection. */
function fakeScreen() {
  const listeners = new Map<string, () => void>();
  const sockets: Array<{ url: string; sent: string[]; closed: boolean; readyState: number; onopen?: (() => void) | null; onmessage?: ((event: { data: string }) => void) | null; onclose?: ((event: { code: number }) => void) | null }> = [];
  const document = { visibilityState: "visible", addEventListener: (name: string, run: () => void) => listeners.set(name, run), removeEventListener: (name: string) => listeners.delete(name) };
  class FakeSocket {
    sent: string[] = []; closed = false; readyState = 1;
    constructor(readonly url: string) { sockets.push(this); }
    send(text: string) { this.sent.push(text); }
    close() { this.closed = true; }
  }
  vi.stubGlobal("document", document);
  vi.stubGlobal("window", { setTimeout, clearTimeout, setInterval, clearInterval, addEventListener: (name: string, run: () => void) => listeners.set(name, run), removeEventListener: (name: string) => listeners.delete(name) });
  vi.stubGlobal("WebSocket", FakeSocket);
  return { sockets, document, fire: (name: string) => listeners.get(name)?.() };
}

describe("the live connection", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("waits longer each time it drops, and rarely when it keeps failing", () => {
    expect([0, 1, 2, 6, 8, 9].map(waitFor)).toEqual([1000, 2000, 4000, 60_000, 60_000, 300_000]);
  });

  it("connects only while the app is on screen", () => {
    const screen = fakeScreen();
    screen.document.visibilityState = "hidden";
    const live = connectLive({ url: () => "wss://x/live", onMessage: () => undefined });
    expect(screen.sockets).toHaveLength(0);
    screen.document.visibilityState = "visible";
    screen.fire("visibilitychange");
    expect(screen.sockets).toHaveLength(1);
    screen.document.visibilityState = "hidden";
    screen.fire("visibilitychange");
    expect(screen.sockets[0]!.closed).toBe(true);
    vi.advanceTimersByTime(600_000);
    expect(screen.sockets).toHaveLength(1);
    live.close();
  });

  it("opens again after a drop with growing waits, at once when told to sign in again, and never after it is closed", () => {
    const screen = fakeScreen();
    const mayConnect = vi.fn(async () => true);
    const live = connectLive({ url: () => "wss://x/live", onMessage: () => undefined, mayConnect });
    screen.sockets[0]!.onclose!({ code: 1006 });
    vi.advanceTimersByTime(999);
    expect(screen.sockets).toHaveLength(1);
    vi.advanceTimersByTime(1);
    screen.sockets[1]!.onclose!({ code: 1006 });
    vi.advanceTimersByTime(2000);
    // asked once: it may connect, so the tries go on
    expect([screen.sockets.length, mayConnect.mock.calls.length]).toEqual([3, 1]);
    screen.sockets[2]!.onopen!();
    screen.sockets[2]!.onclose!({ code: REAUTHORIZE });
    vi.advanceTimersByTime(0);
    expect(screen.sockets).toHaveLength(4);
    live.close();
    vi.advanceTimersByTime(600_000);
    expect(screen.sockets).toHaveLength(4);
  });

  it("stops after a refusal until the app is shown again or the network returns", async () => {
    const screen = fakeScreen();
    const mayConnect = vi.fn(async () => false);
    const live = connectLive({ url: () => "wss://x/live", onMessage: () => undefined, mayConnect });
    screen.sockets[0]!.onclose!({ code: 1006 });
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect([screen.sockets.length, mayConnect.mock.calls.length]).toEqual([1, 1]);
    screen.fire("visibilitychange");
    expect(screen.sockets).toHaveLength(2);
    screen.sockets[1]!.onclose!({ code: 1006 });
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect([screen.sockets.length, mayConnect.mock.calls.length]).toEqual([2, 2]);
    screen.fire("online");
    expect(screen.sockets).toHaveLength(3);
    live.close();
  });

  it("keeps trying when the Worker cannot be asked, and asks again", async () => {
    const screen = fakeScreen();
    const mayConnect = vi.fn(async () => undefined);
    const live = connectLive({ url: () => "wss://x/live", onMessage: () => undefined, mayConnect });
    screen.sockets[0]!.onclose!({ code: 1006 });
    await vi.advanceTimersByTimeAsync(1000);
    screen.sockets[1]!.onclose!({ code: 1006 });
    await vi.advanceTimersByTimeAsync(2000);
    expect([screen.sockets.length, mayConnect.mock.calls.length]).toEqual([3, 2]);
    live.close();
  });

  it.each([
    [426, {}, true], [401, { error: "unauthorized" }, false], [403, { error: "forbidden" }, false], [404, { error: "not_found" }, false],
    [403, { error: "stale_revision" }, "stale"], [500, {}, undefined], [501, { error: "live_unavailable" }, undefined],
  ] as const)("reads a plain answer of %i %j as %s", async (status, body, may) => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(body, { status })));
    expect(await askAccess("/live")).toBe(may);
  });

  it("reads a sign-in redirect as refused, and no connection as no answer", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ type: "opaqueredirect", status: 0 })));
    expect(await askAccess("/live")).toBe(false);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    expect(await askAccess("/live")).toBeUndefined();
  });

  it("passes on messages but not pongs, and replaces a connection that stopped answering", () => {
    const screen = fakeScreen();
    const heard: unknown[] = [];
    const live = connectLive({ url: () => "wss://x/live", onMessage: (data) => heard.push(data) });
    const socket = screen.sockets[0]!;
    socket.onopen!();
    socket.onmessage!({ data: "pong" });
    socket.onmessage!({ data: "{}" });
    live.send("saved 1");
    expect([heard, socket.sent]).toEqual([["{}"], ["saved 1"]]);
    vi.advanceTimersByTime(20_000);
    expect(socket.sent).toEqual(["saved 1", "ping"]);
    socket.onmessage!({ data: "pong" });
    vi.advanceTimersByTime(19_999);
    expect([socket.closed, screen.sockets.length]).toEqual([false, 1]);
    // the next ping gets nothing back: replaced 8 s after it, 28 s at most after the line died
    vi.advanceTimersByTime(8_002);
    expect([socket.sent.length, socket.closed, screen.sockets.length]).toEqual([3, true, 2]);
    live.close();
  });

  it("gives up a connection that neither opens nor fails, and tries again", () => {
    const screen = fakeScreen();
    const live = connectLive({ url: () => "wss://x/live", onMessage: () => undefined });
    vi.advanceTimersByTime(9_999);
    expect(screen.sockets[0]!.closed).toBe(false);
    vi.advanceTimersByTime(1_001);
    expect([screen.sockets[0]!.closed, screen.sockets.length]).toEqual([true, 2]);
    live.close();
  });

  it.each([["answers", true], ["is dead", false]] as const)("on return with a tap in flight, keeps a connection that %s only if it does, and sends the tap once", async (_, alive) => {
    const screen = fakeScreen();
    const base = "/owner/businesses/b/pages/p/", path = `${base}counter/orders/${id(1)}`;
    const line = createLine(base, (message) => live.send(message));
    const live: ReturnType<typeof connectLive> = connectLive({ url: () => "wss://x/live", onMessage: () => undefined, line });
    const socket = screen.sockets[0]!;
    socket.onopen!();
    socket.onmessage!({ data: JSON.stringify({ type: "hello", cashierPhone: true, open: [], calls: true }) });
    const request = vi.fn(async () => new Response("{}"));
    const tap = overLine(path, { method: "POST", body: "{}" }, request);
    const n = Number(/"n":(\d+)/.exec(socket.sent.at(-1)!)![1]);
    socket.onmessage!({ data: JSON.stringify({ type: "got", n }) });
    screen.document.visibilityState = "hidden";
    screen.fire("visibilitychange");
    screen.document.visibilityState = "visible";
    screen.fire("visibilitychange");
    expect([socket.closed, socket.sent.at(-1)]).toEqual([false, "ping"]);
    if (alive) socket.onmessage!({ data: "pong" });
    await vi.advanceTimersByTimeAsync(8_002);
    expect([socket.closed, screen.sockets.length, request.mock.calls.length]).toEqual(alive ? [false, 1, 0] : [true, 2, 1]);
    if (alive) socket.onmessage!({ data: JSON.stringify({ type: "answer", n, status: 200, headers: {}, body: "{}" }) });
    expect((await tap).status).toBe(200);
    expect(request).toHaveBeenCalledTimes(alive ? 0 : 1);
    live.close();
  });
});

describe("saving a held order on the phone", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const worker = (answer: unknown) => ({ postMessage: (_message: unknown, ports: MessagePort[]) => ports[0]!.postMessage(answer) });
  const container = (registration: object) => {
    vi.stubGlobal("window", { setTimeout, clearTimeout });
    vi.stubGlobal("navigator", { serviceWorker: { register: async () => registration } });
  };

  it("asks the newest worker first and passes on only a saved order", async () => {
    const saved = { kept: true, cancelled: false, order: { table: "4" }, b: "b", p: "p" };
    container({ waiting: worker(saved), active: worker({ kept: false }) });
    expect(await keepHeldOrder({})).toEqual(saved);
    container({ active: worker({ kept: false }) });
    expect(await keepHeldOrder({})).toBeNull();
    vi.stubGlobal("navigator", {});
    expect(await keepHeldOrder({})).toBeNull();
  });
});

describe("whether staff are in the middle of something", () => {
  const doc = (parts: { focused?: boolean; video?: boolean; dialog?: boolean }) => ({
    activeElement: parts.focused ? { matches: () => true, closest: () => null } : null,
    querySelector: () => (parts.video ? {} : null),
    querySelectorAll: () => (parts.dialog ? [{ closest: () => null, matches: () => false }] : []),
  }) as unknown as Document;
  const typed = (value: string, before = "", isConnected = true) => new Map([[{ value, isConnected } as HTMLInputElement, before]]);
  const none = new Map();

  it("is after a tap, in a field, or with a dialog or the camera open", () => {
    expect(busyNow(doc({}), 0, NOW, none)).toBe(false);
    expect(busyNow(doc({}), NOW - TAP_QUIET_MS + 1, NOW, none)).toBe(true);
    for (const parts of [{ focused: true }, { video: true }, { dialog: true }]) expect(busyNow(doc(parts), 0, NOW, none)).toBe(true);
  });

  it("is with typing that is not saved, not with a field that only shows a value", () => {
    expect(busyNow(doc({}), 0, NOW, typed("0101"))).toBe(true);
    // a saved setting cleared away is a change too
    expect(busyNow(doc({}), 0, NOW, typed("", "8"))).toBe(true);
    // typed and taken back, or the field has left the screen
    expect(busyNow(doc({}), 0, NOW, typed("", ""))).toBe(false);
    expect(busyNow(doc({}), 0, NOW, typed("0101", "", false))).toBe(false);
  });
});

describe("orders the owner has opened", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const storage = () => {
    const kept = new Map<string, string>();
    return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); } };
  };

  it("are remembered for the next time the app opens, the newest ones only", () => {
    vi.stubGlobal("localStorage", storage());
    let list = keepOpened(openedOrders(), id(1));
    expect(openedOrders()).toEqual([id(1)]);
    expect(keepOpened(list, id(1))).toBe(list);
    for (let n = 2; n <= OPENED_KEPT + 1; n += 1) list = keepOpened(list, id(n));
    expect([openedOrders().length, openedOrders()[0], openedOrders().at(-1)]).toEqual([OPENED_KEPT, id(2), id(OPENED_KEPT + 1)]);
  });

  it("are still remembered while the app is open when the phone cannot store", () => {
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("off"); }, setItem: () => { throw new Error("off"); } });
    expect(keepOpened(openedOrders(), id(1))).toEqual([id(1)]);
  });
});

describe("an unrung order in the cashier's New", () => {
  it("stays 24 hours, longer than a pushed order nobody answered", () => {
    const row = (n: number, more: object) => ({ id: id(n), key: id(n), pageId: "p", table: "4", name: "", items: [], note: "", truncated: 0, receivedAt: NOW - 20 * 3_600_000, ...more }) as KeptOrder;
    const entries = collect({ ring: [], handled: [], history: [row(1, {}), row(2, { unrung: true })], records: [], held: [], linked: null });
    expect(buildTabs(entries, NOW).new.map((entry) => entry.id)).toEqual([id(2)]);
  });
});
