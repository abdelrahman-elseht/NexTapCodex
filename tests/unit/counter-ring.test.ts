// Owns counter mode's ring sound, order messages and the service worker's "will you ring?" question (no double sound).
// Excludes the ringing screen's layout and real audio playback, which need a phone.
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { beforeEach, describe, expect, it, vi } from "vitest";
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

describe("counter mode order messages", () => {
  beforeEach(() => vi.resetModules());

  const startStore = async (startResult: "ringing" | "blocked" | "never" = "ringing") => {
    const start = vi.fn(() => (startResult === "never" ? new Promise<never>(() => undefined) : Promise.resolve(startResult)));
    vi.doMock("../../apps/owner/counter-ring/ringer", () => ({ Ringer: class { unlock = vi.fn(async () => true); start = start; stop = vi.fn(); ringing = false; } }));
    vi.doMock("../../apps/owner/counter-ring/wake-lock", () => ({ ScreenAwake: class { keep = vi.fn(async () => undefined); release = vi.fn(); state = "off"; } }));
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
    vi.stubGlobal("window", { dispatchEvent: () => true, location: { origin } });
    const store = await import("../../apps/owner/counter-ring/store");
    return { store, start };
  };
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

  function loadWorker(clients: Client[]) {
    const handlers: Record<string, (event: Record<string, unknown>) => void> = {};
    const notifications: Array<{ title: string; options: Record<string, unknown> }> = [];
    const self = {
      addEventListener: (name: string, handler: (event: Record<string, unknown>) => void) => { handlers[name] = handler; },
      location: { origin },
      navigator: { language: "en-GB" },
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
    return { push };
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
});
