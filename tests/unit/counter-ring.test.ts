// Owns counter mode's ring sound, order messages and the service worker's "will you ring?" question (no double sound).
// Excludes the ringing screen's layout and real audio playback, which need a phone.
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ringWav, RING_LOOP_SECONDS } from "../../apps/owner/counter-ring/ring-sound";

const origin = "https://owner.nextap.example";
const swSource = readFileSync(new URL("../../apps/owner/public/pager-sw.js", import.meta.url), "utf8");

describe("counter mode ring sound", () => {
  const sampleRate = 16000;
  const wav = ringWav(sampleRate);
  const view = new DataView(wav.buffer);
  const sample = (seconds: number) => view.getInt16(44 + Math.round(seconds * sampleRate) * 2, true);
  const peak = (from: number, to: number) => {
    let max = 0;
    for (let t = from; t < to; t += 1 / sampleRate) max = Math.max(max, Math.abs(sample(t)));
    return max;
  };

  it("is a valid 16-bit mono WAV of one 2 s loop, small enough to build on a weak phone", () => {
    expect(String.fromCharCode(...wav.slice(0, 4))).toBe("RIFF");
    expect(String.fromCharCode(...wav.slice(8, 12))).toBe("WAVE");
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(sampleRate);
    expect(view.getUint16(34, true)).toBe(16);
    expect(wav.length).toBe(44 + sampleRate * RING_LOOP_SECONDS * 2);
  });

  it("rings loud in two bursts and is quiet in between, without clipping or a click at the loop point", () => {
    expect(peak(0.05, 0.4)).toBeGreaterThan(25000);
    expect(peak(0.65, 1.0)).toBeGreaterThan(25000);
    expect(peak(0.46, 0.59)).toBe(0);
    expect(peak(1.06, 1.99)).toBe(0);
    expect(peak(0, 2 - 1 / sampleRate)).toBeLessThan(32767);
    expect(sample(0)).toBe(0);
  });
});

async function startStore(startResult: "ringing" | "blocked" | "never" = "ringing", wanted = false) {
  const start = vi.fn(() => (startResult === "never" ? new Promise<never>(() => undefined) : Promise.resolve(startResult)));
  vi.doMock("../../apps/owner/counter-ring/ringer", () => ({ Ringer: class { unlock = vi.fn(async () => true); start = start; stop = vi.fn(); off = vi.fn(); prepare = vi.fn(); shown = vi.fn(); ringing = false; } }));
  vi.doMock("../../apps/owner/counter-ring/wake-lock", () => ({ ScreenAwake: class { keep = vi.fn(async () => undefined); release = vi.fn(); state = "off"; } }));
  vi.stubGlobal("localStorage", { getItem: () => (wanted ? "1" : null), setItem: () => undefined, removeItem: () => undefined });
  vi.stubGlobal("window", { dispatchEvent: () => true, location: { origin } });
  const store = await import("../../apps/owner/counter-ring/store");
  return { store, start };
}
describe("an order the guest cancelled, in counter mode", () => {
  const first = "0d4b7c1e-2f3a-4b5c-8d6e-000000000001", second = "0d4b7c1e-2f3a-4b5c-8d6e-000000000002";
  const message = (orderId: string) => ({ tag: `pager-4-1-${orderId}`, title: "Table 4", body: "2 × Latte", url: "/owner/businesses/b/pages/p/pager-devices", test: false, at: Date.now() });
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  async function counter(cancelled: Set<string>) {
    vi.resetModules();
    vi.doMock("../../apps/owner/order-history/store", () => ({ keptByGuest: async (ids: string[]) => ids.filter((id) => cancelled.has(id)) }));
    const view = Object.assign(new EventTarget(), { location: { origin } });
    const { store } = await startStore("ringing", true);
    vi.stubGlobal("window", view);
    vi.resetModules();
    const fresh = await import("../../apps/owner/counter-ring/store");
    await fresh.turnCounterRingOn();
    void store;
    return { store: fresh, mark: async () => { view.dispatchEvent(new Event("nextap-kept-orders")); await settle(); await settle(); } };
  }
  afterEach(() => { vi.doUnmock("../../apps/owner/order-history/store"); vi.unstubAllGlobals(); });

  it("stops ringing, leaves the new list and is never Late; another waiting order keeps ringing", async () => {
    const cancelled = new Set<string>();
    const { store, mark } = await counter(cancelled);
    await store.receiveOrder(message(first), () => undefined);
    await store.receiveOrder(message(second), () => undefined);
    cancelled.add(first);
    await mark();
    expect([store.getCounterState().orders.map((order) => order.tag), store.getCounterState().ringing]).toEqual([[`pager-4-1-${second}`], true]);
    cancelled.add(second);
    await mark();
    const state = store.getCounterState();
    expect([state.orders, state.ringing]).toEqual([[], false]);
    expect(state.handled.map((order) => typeof order.answeredAt)).toEqual(["number", "number"]);
    // both were cancelled while it rang: kept for the cashier's screen until it is closed
    expect(state.calledOff.map((order) => order.tag)).toEqual([`pager-4-1-${first}`, `pager-4-1-${second}`]);
    store.forgetCalledOff(`pager-4-1-${first}`);
    expect(store.getCounterState().calledOff.map((order) => order.tag)).toEqual([`pager-4-1-${second}`]);
    store.silence();
    expect(store.getCounterState().calledOff).toEqual([]);
  });

  it("keeps nothing for the red screen when the ring was already closed", async () => {
    const cancelled = new Set<string>();
    const { store, mark } = await counter(cancelled);
    await store.receiveOrder(message(first), () => undefined);
    store.silence();
    cancelled.add(first);
    await mark();
    expect([store.getCounterState().orders, store.getCounterState().calledOff]).toEqual([[], []]);
  });
});

describe("counter mode order messages", () => {
  beforeEach(() => vi.resetModules());

  const order = (extra: Record<string, unknown> = {}) => ({ type: "nextap-pager-order", tag: "pager-4-1", title: "Table 4", body: "2 × Latte", url: `${origin}/owner/businesses/b/pages/p/pager-devices#order=abc`, test: false, ...extra });

  it("reads only pager orders, and keeps their links inside the owner app", async () => {
    const { store } = await startStore();
    expect(store.readOrderMessage(order(), origin, 5)).toEqual({ tag: "pager-4-1", title: "Table 4", body: "2 × Latte", url: "/owner/businesses/b/pages/p/pager-devices#order=abc", test: false, at: 5 });
    expect(store.readOrderMessage({ ...order(), type: "nextap-pager-open" }, origin)).toBeNull();
    expect(store.readOrderMessage(order({ tag: "" }), origin)).toBeNull();
    expect(store.readOrderMessage(order({ url: "https://evil.example/owner/x" }), origin)?.url).toBeNull();
    expect(store.readOrderMessage(order({ url: `${origin}/staff/x` }), origin)?.url).toBeNull();
    expect(store.readOrderMessage(order({ test: true }), origin)?.url).toBeNull();
  });

  it("answers off while counter mode is off or the sound was never unlocked, so the notification keeps its sound", async () => {
    const { store, start } = await startStore();
    const answer = vi.fn();
    await store.receiveOrder(store.readOrderMessage(order(), origin)!, answer);
    expect(answer).toHaveBeenCalledWith("off");
    expect(start).not.toHaveBeenCalled();
    expect(store.getCounterState().orders).toEqual([]);
  });

  it("rings once for several orders, lists each, and stops when the last one is dismissed", async () => {
    const { store, start } = await startStore();
    await store.turnCounterRingOn();
    const answer = vi.fn();
    await store.receiveOrder(store.readOrderMessage(order(), origin)!, answer);
    await store.receiveOrder(store.readOrderMessage(order({ tag: "pager-5-2", title: "Table 5" }), origin)!, answer);
    expect(answer.mock.calls).toEqual([["ringing"], ["ringing"]]);
    expect(store.getCounterState()).toMatchObject({ ringing: true, blocked: false });
    expect(store.getCounterState().orders.map((o) => o.tag)).toEqual(["pager-5-2", "pager-4-1"]);
    expect(start).toHaveBeenCalledTimes(2);
    store.silence();
    expect(store.getCounterState()).toMatchObject({ ringing: false });
    expect(store.getCounterState().orders).toHaveLength(2);
    store.dismissOrders(["pager-5-2", "pager-4-1"]);
    expect(store.getCounterState().orders).toEqual([]);
  });

  it("starts the sound before the screen updates for a new order", async () => {
    const { store, start } = await startStore();
    await store.turnCounterRingOn();
    const startsWhenListed: number[] = [];
    store.subscribeCounter(() => { if (store.getCounterState().orders.length) startsWhenListed.push(start.mock.calls.length); });
    await store.receiveOrder(store.readOrderMessage(order(), origin)!, vi.fn());
    expect(startsWhenListed[0]).toBe(1);
  });

  it("answers off when the browser refused the sound or it did not start in time", async () => {
    const blocked = await startStore("blocked");
    await blocked.store.turnCounterRingOn();
    const answer = vi.fn();
    await blocked.store.receiveOrder(blocked.store.readOrderMessage(order(), origin)!, answer);
    expect(answer).toHaveBeenCalledWith("off");
    expect(blocked.store.getCounterState()).toMatchObject({ ringing: true, blocked: true });
    vi.resetModules();
    const slow = await startStore("never");
    await slow.store.turnCounterRingOn();
    const late = vi.fn();
    await slow.store.receiveOrder(slow.store.readOrderMessage(order(), origin)!, late);
    expect(late).toHaveBeenCalledWith("off");
  });
});

describe("pager service worker and counter mode", () => {
  type Client = { url: string; visibilityState?: string; focus: () => Promise<void>; postMessage: (message: unknown, ports?: MessagePort[]) => void };

  function loadWorker(clients: Client[], language = "en-GB") {
    const handlers: Record<string, (event: Record<string, unknown>) => void> = {};
    const notifications: Array<{ title: string; options: Record<string, unknown> }> = [];
    const self = {
      addEventListener: (name: string, handler: (event: Record<string, unknown>) => void) => { handlers[name] = handler; },
      location: { origin },
      navigator: { language },
      registration: { showNotification: async (title: string, options: Record<string, unknown>) => { notifications.push({ title, options }); } },
      clients: { matchAll: async () => clients, openWindow: async () => undefined },
    };
    runInNewContext(swSource, { self, caches: {}, fetch, Request, Response, URL, TextEncoder, btoa, Date, JSON, String, Array, Number, Promise, Set, MessageChannel, setTimeout, clearTimeout });
    const push = async (payload: unknown) => {
      let work: Promise<unknown> = Promise.resolve();
      handlers.push!({ data: { json: () => payload }, waitUntil: (promise: Promise<unknown>) => { work = promise; } });
      await work;
      return notifications.at(-1)!;
    };
    return { push, notifications, handlers };
  }

  const answering = (reply: "ringing" | "off" | null, seen: unknown[] = [], visibilityState = "visible"): Client => ({
    url: `${origin}/owner/businesses/b/pages/p/overview`,
    visibilityState,
    focus: async () => undefined,
    postMessage: (message, ports) => {
      seen.push(message);
      if (reply) ports![0]!.postMessage(reply);
      else ports![0]!.close();
    },
  });
  const payload = { table: "4", name: "Mona", items: [{ q: 2, n: "Latte" }], b: "biz1", p: "page1" };

  it.each([
    ["en-GB", "Possible repeat", "Check: possible spam"],
    ["ar-EG", "قد يكون طلبًا مكررًا", "تحقق: قد يكون طلبًا مزعجًا"],
  ])("adds a repeat line and order flag only to repeat pushes in %s", async (language, repeatLine, spamLine) => {
    const { push } = loadWorker([], language);
    const repeat = await push({ ...payload, f: 1, r: 1 });
    expect(String(repeat.options.body).split("\n")).toEqual([spamLine, repeatLine, "2 × Latte"]);
    expect(repeat.options.data).toMatchObject({ order: { flagged: true, repeat: true } });

    const regular = await push(payload);
    expect(regular.options.body).toBe("2 × Latte");
    expect(regular.options.data).not.toHaveProperty("order.repeat");
  });

  it("names a delivery or pickup order and carries the guest's number and the stamp mark into the order card", async () => {
    const id = "0d4b7c1e-2f3a-4b5c-8d6e-7f8091a2b3c4";
    const shown = await loadWorker([]).push({ table: "", name: "Ali", items: [{ q: 1, n: "Tea" }], b: "biz1", p: "page1", o: id, m: "delivery", ph: "01012345678", ad: "12 Nile St", s: 1 });
    expect(shown.title).toBe("Delivery · Ali");
    const order = (shown.options.data as { order: Record<string, unknown> }).order;
    expect(order).toMatchObject({ mode: "delivery", phone: "01012345678", details: "12 Nile St", stamp: true, id });
    const pickup = await loadWorker([]).push({ table: "", name: "Mona", items: [], m: "pickup", ph: "+20 10", ad: "17:30" });
    expect(pickup.title).toBe("Pickup · Mona");
    expect((pickup.options.data as { order: Record<string, unknown> }).order.phone).toBeUndefined();
  });

  it("carries the customer's loyalty card (`lc`) into the order card, and drops one that does not read", async () => {
    const id = "0d4b7c1e-2f3a-4b5c-8d6e-7f8091a2b3c4";
    const shown = await loadWorker([]).push({ ...payload, o: id, lc: [3, 8, 1, 2] });
    expect((shown.options.data as { order: Record<string, unknown> }).order.card).toEqual({ stamps: 3, needed: 8, ready: 1, taken: 2 });
    const cardOf = async (more: Record<string, unknown>) => ((await loadWorker([]).push({ ...payload, o: id, ...more })).options.data as { order: { card: unknown } }).order.card;
    expect(await cardOf({ lc: [3, 8, 1, 2], lg: ["Free latte", "لاتيه مجاني"] })).toEqual({ stamps: 3, needed: 8, ready: 1, taken: 2, gift: { en: "Free latte", ar: "لاتيه مجاني" } });
    // no gift ready, or a name that does not read: the card without one
    for (const more of [{ lc: [3, 8, 0, 2], lg: ["Free latte", "لاتيه"] }, { lc: [3, 8, 1, 2], lg: ["Free latte"] }, { lc: [3, 8, 1, 2], lg: ["Free latte", 4] }]) expect(await cardOf(more)).not.toHaveProperty("gift");
    const broken = await loadWorker([]).push({ ...payload, o: id, lc: [3, 0, 1, 2] });
    expect((broken.options.data as { order: Record<string, unknown> }).order.card).toBeUndefined();
  });

  it("marks a table order for a stamp by typed number (`l`), and never a delivery order", async () => {
    const id = "0d4b7c1e-2f3a-4b5c-8d6e-7f8091a2b3c4";
    const table = await loadWorker([]).push({ ...payload, o: id, l: 1 });
    expect((table.options.data as { order: Record<string, unknown> }).order).toMatchObject({ stampByPhone: true, id });
    const delivery = await loadWorker([]).push({ table: "", name: "Ali", items: [], o: id, m: "delivery", ph: "01012345678", l: 1 });
    expect((delivery.options.data as { order: Record<string, unknown> }).order.stampByPhone).toBeUndefined();
  });

  it("puts each item on its own line, the note on its own line, and keeps delivery instructions apart from the address", async () => {
    const shown = await loadWorker([]).push({ table: "", name: "Ali", items: [{ q: 2, n: "Latte", o: ["Milk: Oat"] }, { q: 1, n: "Tea" }], note: "Extra napkins",
      b: "biz1", p: "page1", m: "delivery", ph: "01012345678", ad: "12 Nile St, Maadi", bu: "Building 1, flat 4", di: "Gate code 55" });
    expect(String(shown.options.body).split("\n")).toEqual(["12 Nile St, Maadi · Building 1, flat 4", "2 × Latte (Milk: Oat)", "1 × Tea", "Note: Extra napkins"]);
    expect((shown.options.data as { order: Record<string, unknown> }).order).toMatchObject({ details: "12 Nile St, Maadi", building: "Building 1, flat 4", instructions: "Gate code 55", note: "Extra napkins" });
    // instructions only belong to a delivery
    const table = await loadWorker([]).push({ ...payload, di: "Gate code 55", bu: "Apt 4" });
    expect((table.options.data as { order: Record<string, unknown> }).order.instructions).toBeUndefined();
    expect((table.options.data as { order: Record<string, unknown> }).order.building).toBeUndefined();
  });

  it("does not ask counter mode to ring for an order the owner set to table orders only, and keeps the normal sound", async () => {
    const seen: unknown[] = [];
    const shown = await loadWorker([answering("ringing", seen)]).push({ ...payload, table: "", m: "delivery", ph: "01012345678", ad: "12 Nile St", q: 1 });
    expect(seen).toEqual([]);
    expect(shown.options.silent).toBeUndefined();
    expect(shown.options.vibrate).toBeDefined();
    expect((shown.options.data as { quiet?: boolean }).quiet).toBe(true);
  });

  it("shows ten orders that arrive in the same millisecond as ten notifications, none replacing another", async () => {
    vi.spyOn(Date, "now").mockReturnValue(1_765_000_000_000);
    try {
      const worker = loadWorker([]);
      await Promise.all(Array.from({ length: 10 }, (_, i) => worker.push({ ...payload, table: "4", o: `0d4b7c1e-2f3a-4b5c-8d6e-${String(i).padStart(12, "0")}` })));
      // same table, two orders without a server id
      await Promise.all([worker.push(payload), worker.push(payload)]);
      expect(worker.notifications).toHaveLength(12);
      expect(new Set(worker.notifications.map((n) => n.options.tag)).size).toBe(12);
    } finally { vi.restoreAllMocks(); }
  });

  // The codespace (and any host that answers the app page only to a page request) gives a plain fetch of /owner/ no page;
  // the iPhone then had nothing saved and Safari showed "FetchEvent.respondWith received an error".
  const offlineWorker = (options: { pageOnlyForHtml?: boolean; openFails?: boolean } = {}) => {
    const built = swSource.replace('const PRECACHE = { version: "dev", files: [] };', 'const PRECACHE = { version: "v1", files: ["/owner/assets/index-abc.js"] };');
    const handlers: Record<string, (event: Record<string, unknown>) => void> = {};
    const saved = new Map<string, Response>();
    const cache = { match: async (key: string) => saved.get(key), put: async (key: string, response: Response) => { saved.set(key, response); } };
    const state = { online: true };
    const net = async (request: Request) => {
      if (!state.online) throw new TypeError("Load failed");
      const path = new URL(request.url, origin).pathname;
      const accept = request.headers instanceof Headers ? request.headers.get("accept") ?? "" : "";
      const asPage = request.mode === "navigate" || accept.includes("text/html");
      if (options.pageOnlyForHtml && !asPage) return new Response("{}", { status: 404, headers: { "content-type": "application/json" } });
      return new Response(`page ${path}`, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
    };
    const self = { addEventListener: (name: string, handler: (event: Record<string, unknown>) => void) => { handlers[name] = handler; }, location: { origin }, navigator: { language: "en" },
      registration: { showNotification: async () => undefined }, clients: { matchAll: async () => [] } };
    const RequestAt = class extends Request { constructor(input: string, init?: RequestInit) { super(new URL(input, origin), init); } };
    runInNewContext(built, { self, caches: { open: async () => { if (options.openFails) throw new TypeError("cache unavailable"); return cache; }, match: async () => undefined, keys: async () => [] }, fetch: net, Request: RequestAt, Response, URL, TextEncoder, btoa, Date, JSON, String, Array, Number, Promise, Set, MessageChannel, setTimeout, clearTimeout, Boolean });
    const install = async () => {
      let installed: Promise<unknown> = Promise.resolve();
      handlers.install!({ waitUntil: (work: Promise<unknown>) => { installed = work; } });
      await installed;
    };
    const open = async (path: string, mode = "navigate") => {
      let answer: Promise<Response> | undefined;
      const later: Promise<unknown>[] = [];
      handlers.fetch!({ request: { method: "GET", mode, url: `${origin}${path}` }, respondWith: (work: Promise<Response>) => { answer = work; },
        waitUntil: (work: Promise<unknown>) => { later.push(work); } });
      const response = await answer;
      await Promise.all(later);
      return response;
    };
    return { saved, state, install, open };
  };

  it("opens the saved app page when an owner page can't load offline, and leaves other pages alone", async () => {
    const worker = offlineWorker();
    await worker.install();
    expect(await worker.saved.get("/owner/")?.clone().text()).toBe("page /owner/");
    expect(await (await worker.open("/owner/businesses/b/pages/p/pager-devices"))!.text()).toBe("page /owner/businesses/b/pages/p/pager-devices");
    worker.state.online = false;
    expect(await (await worker.open("/owner/businesses/b/pages/p/pager-devices"))!.text()).toBe("page /owner/businesses/b/pages/p/pager-devices");
    expect(await worker.open("/elsewhere")).toBeUndefined();
  });

  it("saves the app page from a normal open when the install could not, so airplane mode still opens the app", async () => {
    const worker = offlineWorker({ pageOnlyForHtml: true });
    await worker.install();
    expect(worker.saved.get("/owner/")).toBeDefined();
    worker.saved.delete("/owner/");
    expect(await (await worker.open("/owner/businesses/b/pages/p/preview"))!.text()).toBe("page /owner/businesses/b/pages/p/preview");
    expect(worker.saved.get("/owner/")).toBeUndefined();
    expect(await (await worker.open("/owner/businesses/b/pages/p/pager-devices"))!.text()).toBe("page /owner/businesses/b/pages/p/pager-devices");
    worker.state.online = false;
    const offline = await worker.open("/owner/businesses/b/pages/p/order-history");
    expect(offline!.status).toBe(200);
    expect(await offline!.text()).toBe("page /owner/businesses/b/pages/p/pager-devices");
  });

  it("never fails a page open offline: with nothing saved it shows a small no-connection page", async () => {
    const worker = offlineWorker();
    worker.state.online = false;
    await worker.install();
    const offline = await worker.open("/owner/businesses/b/pages/p/pager-devices");
    expect(offline!.status).toBe(503);
    expect(await offline!.text()).toContain("No connection");
  });

  it("shows the offline page when opening offline and the cache cannot be opened", async () => {
    const worker = offlineWorker({ openFails: true });
    worker.state.online = false;
    const offline = await worker.open("/owner/businesses/b/pages/p/pager-devices");
    expect(offline!.status).toBe(503);
    expect(await offline!.text()).toContain("No connection");
  });

  it("makes the notification silent when the open app says it is ringing, and still shows it", async () => {
    const seen: unknown[] = [];
    const shown = await loadWorker([answering("ringing", seen)]).push(payload);
    expect(shown.title).toBe("Table 4 · Mona");
    expect(shown.options.silent).toBe(true);
    expect(shown.options.vibrate).toBeUndefined();
    expect(seen[0]).toMatchObject({ type: "nextap-pager-order", tag: shown.options.tag, title: "Table 4 · Mona", body: "2 × Latte", test: false });
    expect(String((seen[0] as { url: string }).url)).toMatch(/\/owner\/businesses\/biz1\/pages\/page1\/pager-devices#order=/);
  });

  it("keeps the normal sound when the app has counter mode off, does not answer, or is hidden", async () => {
    expect((await loadWorker([answering("off")]).push(payload)).options).toMatchObject({ vibrate: [250, 100, 250, 100, 500] });
    expect((await loadWorker([answering("off")]).push(payload)).options.silent).toBeUndefined();
    const started = Date.now();
    expect((await loadWorker([answering(null)]).push(payload)).options.silent).toBeUndefined();
    expect(Date.now() - started).toBeLessThan(1500);
    const seen: unknown[] = [];
    expect((await loadWorker([answering("ringing", seen, "hidden")]).push(payload)).options.silent).toBeUndefined();
    expect(seen).toEqual([]);
    expect((await loadWorker([]).push(payload)).options.silent).toBeUndefined();
  });

  it("rings for a test ring too, with no order link", async () => {
    const seen: unknown[] = [];
    const shown = await loadWorker([answering("ringing", seen)]).push({ kind: "test" });
    expect(shown.title).toBe("Test ring");
    expect(shown.options.silent).toBe(true);
    expect(seen[0]).toMatchObject({ test: true });
  });

  it("rings for a real order the same way as for a test ring: worker asks, app starts the loop, notification is silent", async () => {
    for (const push of [payload, { kind: "test" }]) {
      vi.resetModules();
      const { store, start } = await startStore();
      await store.turnCounterRingOn();
      const app: Client = {
        url: `${origin}/owner/businesses/biz1/pages/page1/overview`, visibilityState: "visible", focus: async () => undefined,
        postMessage: (message, ports) => {
          const order = store.readOrderMessage(message, origin);
          void store.receiveOrder(order!, (reply) => ports![0]!.postMessage(reply));
        },
      };
      const shown = await loadWorker([app]).push(push);
      expect(shown.options.silent).toBe(true);
      expect(start).toHaveBeenCalledTimes(1);
      expect(store.getCounterState()).toMatchObject({ ringing: true });
      const [rang] = store.getCounterState().orders;
      expect(rang!.tag).toBe(shown.options.tag);
      if ("table" in push) expect(rang!.url).toMatch(/^\/owner\/businesses\/biz1\/pages\/page1\/pager-devices#order=/);
      else expect(rang).toMatchObject({ test: true, url: null });
      const data = shown.options.data as { open: string; at: number; test: boolean };
      expect(typeof data.at).toBe("number");
      expect(data.test).toBe(!("table" in push));
    }
  });
});

describe("one order that comes over the connection and by push", () => {
  const orderId = "0d4b7c1e-2f3a-4b5c-8d6e-000000000007";
  const message = (stamp: number) => ({ tag: `pager-4-${stamp}-${orderId}`, title: "Table 4", body: "2 × Latte", url: "/owner/businesses/b/pages/p/pager-devices", test: false, at: Date.now() });
  beforeEach(() => vi.resetModules());
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

  it("is listed once and rung once; the second copy's notification stays silent", async () => {
    const { store, start } = await startStore();
    await store.turnCounterRingOn();
    const first = vi.fn(), second = vi.fn();
    await store.receiveOrder(message(1), first);
    await store.receiveOrder(message(2), second);
    expect([first.mock.calls, second.mock.calls]).toEqual([[["ringing"]], [["ringing"]]]);
    expect(start).toHaveBeenCalledTimes(1);
    expect(store.getCounterState().orders.map((order) => order.tag)).toEqual([`pager-4-1-${orderId}`]);
    // answered: its push, however late, brings nothing back
    store.dismissOrders([`pager-4-1-${orderId}`]);
    await store.receiveOrder(message(3), second);
    expect(store.getCounterState()).toMatchObject({ orders: [], ringing: false });
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("keeps the notification's sound when the first copy was not heard", async () => {
    const { store } = await startStore("blocked");
    await store.turnCounterRingOn();
    const answer = vi.fn();
    await store.receiveOrder(message(1), () => undefined);
    await store.receiveOrder(message(2), answer);
    expect(answer).toHaveBeenCalledWith("off");
  });

  it("leaves the ring when it was answered on another phone", async () => {
    const { store } = await startStore();
    await store.turnCounterRingOn();
    await store.receiveOrder(message(1), () => undefined);
    store.dropAnswered([orderId]);
    expect(store.getCounterState()).toMatchObject({ orders: [], ringing: false });
  });

  it("is not listed twice by the catch-up from its push's notification", async () => {
    const { store } = await startStore("ringing", true);
    await store.turnCounterRingOn();
    await store.receiveOrder(message(1), () => undefined);
    vi.stubGlobal("document", { visibilityState: "visible", addEventListener: () => undefined });
    vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => ({ getNotifications: async () => [{ tag: `pager-4-2-${orderId}`, title: "Table 4", body: "2 × Latte", data: { at: Date.now() }, close: () => undefined }] }) } });
    await store.catchUp();
    expect(store.getCounterState().orders.map((order) => order.tag)).toEqual([`pager-4-1-${orderId}`]);
  });
});

describe("counter mode after the app reopened from a notification, before any tap", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllGlobals());
  const message = { type: "nextap-pager-order", tag: "pager-4-1", title: "Table 4", body: "2 × Latte", url: `${origin}/owner/`, test: false };
  const visible = () => vi.stubGlobal("document", { visibilityState: "visible", addEventListener: () => undefined, removeEventListener: () => undefined });

  it("rings at once where the phone allows sound without a tap, and counts sound as unlocked", async () => {
    visible();
    const { store, start } = await startStore("ringing", true);
    expect(store.getCounterState()).toMatchObject({ wanted: true, armed: false });
    const answer = vi.fn();
    await store.receiveOrder(store.readOrderMessage(message, origin)!, answer);
    expect(answer).toHaveBeenCalledWith("ringing");
    expect(start).toHaveBeenCalled();
    expect(store.getCounterState()).toMatchObject({ armed: true, ringing: true, blocked: false });
  });

  it("lists the order and leaves the ring to the notification where sound needs a tap", async () => {
    visible();
    const { store } = await startStore("blocked", true);
    const answer = vi.fn();
    await store.receiveOrder(store.readOrderMessage(message, origin)!, answer);
    expect(answer).toHaveBeenCalledWith("off");
    expect(store.getCounterState()).toMatchObject({ armed: false, ringing: false, blocked: false });
    expect(store.getCounterState().orders.map((o) => o.tag)).toEqual(["pager-4-1"]);
  });
});

describe("counter mode rings for an order that came in silently, once a tap unlocks sound", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllGlobals());
  const message = { type: "nextap-pager-order", tag: "pager-4-1", title: "Table 4", body: "2 × Latte", url: `${origin}/owner/`, test: false };
  const visible = () => vi.stubGlobal("document", { visibilityState: "visible", addEventListener: () => undefined, removeEventListener: () => undefined });

  it("rings for it right after the first tap (iPhone shows no notification sound for an app open on screen)", async () => {
    visible();
    const { store, start } = await startStore("ringing", true);
    start.mockImplementationOnce(() => Promise.resolve("blocked"));
    await store.receiveOrder(store.readOrderMessage(message, origin)!, vi.fn());
    expect(store.getCounterState()).toMatchObject({ armed: false, ringing: false });
    expect(await store.armFromTap()).toBe(true);
    await vi.waitFor(() => expect(store.getCounterState()).toMatchObject({ armed: true, ringing: true }), { timeout: 2000 });
    expect(start).toHaveBeenCalledTimes(2);
  });

  it("does not ring when that tap opened the order", async () => {
    visible();
    const { store, start } = await startStore("ringing", true);
    start.mockImplementationOnce(() => Promise.resolve("blocked"));
    await store.receiveOrder(store.readOrderMessage(message, origin)!, vi.fn());
    await store.armFromTap();
    store.dismissOrders(["pager-4-1"]);
    await new Promise((resolve) => setTimeout(resolve, store.UNHEARD_RING_DELAY_MS + 100));
    expect(start).toHaveBeenCalledTimes(1);
    expect(store.getCounterState().ringing).toBe(false);
  });

  it("does not ring again for an order that already rang", async () => {
    visible();
    const { store, start } = await startStore("ringing", true);
    await store.receiveOrder(store.readOrderMessage(message, origin)!, vi.fn());
    store.silence();
    await new Promise((resolve) => setTimeout(resolve, store.UNHEARD_RING_DELAY_MS + 100));
    expect(start).toHaveBeenCalledTimes(1);
  });
});

describe("counter mode catch-up after the app was hidden", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllGlobals());

  it("rings on return for orders still in the notification list from the last 15 minutes, once each", async () => {
    const now = Date.now();
    const link = `${origin}/owner/businesses/b/pages/p/pager-devices#order=abc`;
    const shown = [
      { tag: "pager-4-1", title: "Table 4", body: "2 × Latte", data: { open: link, at: now - 60_000, test: false } },
      { tag: "pager-6-2", title: "Table 6", body: "Tea", data: { open: link, at: now - 20 * 60_000, test: false } },
      { tag: "pager-7-3", title: "Table 7", body: "Old app version", data: { url: "/owner/" } },
      { tag: "other", title: "Something else", body: "", data: { open: link, at: now } },
    ];
    const listeners: Record<string, () => void> = {};
    vi.stubGlobal("document", { visibilityState: "visible", addEventListener: (name: string, cb: () => void) => { listeners[name] = cb; } });
    vi.stubGlobal("navigator", { serviceWorker: { addEventListener: () => undefined, getRegistration: async () => ({ getNotifications: async () => shown }) } });
    const { store, start } = await startStore();
    await store.turnCounterRingOn();
    await vi.waitFor(() => expect(store.getCounterState().orders.map((o) => o.tag)).toEqual(["pager-4-1"]));
    expect(store.getCounterState().orders[0]!.url).toBe("/owner/businesses/b/pages/p/pager-devices#order=abc");
    expect(start).toHaveBeenCalledTimes(1);
    store.silence();
    listeners.visibilitychange!();
    await store.catchUp();
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("stays quiet while counter mode is off", async () => {
    vi.stubGlobal("document", { visibilityState: "visible", addEventListener: () => undefined });
    vi.stubGlobal("navigator", { serviceWorker: { addEventListener: () => undefined, getRegistration: async () => ({ getNotifications: async () => [{ tag: "pager-1-1", title: "T", body: "", data: { open: "/owner/", at: Date.now() } }] }) } });
    const { store, start } = await startStore();
    await store.catchUp();
    expect(start).not.toHaveBeenCalled();
    expect(store.getCounterState().orders).toEqual([]);
  });
});
