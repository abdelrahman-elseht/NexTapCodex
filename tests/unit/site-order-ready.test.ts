import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

// From the confirm to "Your order is ready" on the guest's page (order-ready.js with sent-order.js), on a clock the test moves,
// with a small stand-in DOM and server. How it looks and sounds on a phone is the browser checklist's.
const read = (name: string) => readFileSync(new URL(`../../workers/phase1-foundation/public/profile-assets/site/${name}`, import.meta.url), "utf8");
const files = { ready: read("order-ready.js"), sent: read("sent-order.js"), stamps: read("stamps.js") };
const ID = "00000000-0000-4000-8000-000000000001";
const SENT = "nextap:sent:cafe", MADE = "nextap:made:cafe";
const MIN = 60_000, START = 1_800_000_000_000;
type Reply = Record<string, unknown>;
type Handler = (event: unknown) => void;

class Host {
  innerHTML = ""; className = ""; textContent = ""; type = ""; parentNode: Host | null = null; children: Host[] = []; handlers: Record<string, Handler[]> = {}; status = { textContent: "" }; style: Record<string, string> = {};
  constructor(readonly name: string) {}
  get isConnected(): boolean { return this.name === "body" || this.name === "cart" || Boolean(this.parentNode?.isConnected); }
  addEventListener(type: string, handler: Handler) { (this.handlers[type] ??= []).push(handler); }
  querySelector(selector: string) { return selector === ".cart-status" ? this.status : null; }
  querySelectorAll() { return []; }
  contains() { return false; }
  append(child: Host) { child.remove(); child.parentNode = this; this.children.push(child); }
  before(child: Host) { this.parentNode!.append(child); }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((one) => one !== this); this.parentNode = null; }
  click(attribute: string, got = "1") { const dataset = attribute === "data-got" ? { got } : {}; for (const handler of this.handlers.click ?? []) handler({ target: { dataset, closest: (selector: string) => selector.includes(attribute) ? { dataset } : null } }); }
}

/** `answer` is the server's order at a moment (ms since the start); `socket` false: no live connection can be had. */
function phone(answer: (at: number) => Reply, options: { socket?: boolean; made?: unknown; sent?: unknown; iphone?: boolean; push?: boolean; permission?: string; without?: boolean; stamps?: boolean; pager?: boolean; live?: boolean } = {}) {
  let now = START, seq = 0;
  const timers = new Map<number, { at: number; every: number; fn: () => void }>();
  const store = new Map<string, string>();
  if (options.sent !== undefined) store.set(SENT, JSON.stringify(options.sent)); else store.set(SENT, JSON.stringify([{ id: ID, at: START, body: { tableNumber: "4", items: [{ name: "Latte", quantity: 2 }] } }]));
  if (options.made !== undefined) store.set(MADE, JSON.stringify(options.made));
  const body = new Host("body"), cart = new Host("cart"), list = new Host("list"), head = new Host("head");
  cart.append(list);
  const listeners: Record<string, Handler[]> = {};
  const listen = (type: string, handler: Handler) => { (listeners[type] ??= []).push(handler); };
  const seen = { posts: [] as string[], opens: 0, pings: 0, tunes: 0, vibrations: 0, stamps: [] as unknown[], notify: [] as Reply[], locks: 0, films: [] as string[] };
  let dialog: Host | null = null;
  class Socket {
    readyState = 0; onmessage: Handler | null = null; onclose: (() => void) | null = null; onopen: (() => void) | null = null;
    constructor(readonly url: string, readonly order: string) {
      seen.opens += 1; sockets.push(this);
      set(() => {
        if (options.socket === false) { this.readyState = 3; this.onclose?.(); return; }
        this.readyState = 1; this.push();
      }, 100);
    }
    dead = false;
    push() { if (this.readyState === 1 && !this.dead) this.onmessage?.({ data: JSON.stringify(answer(now - START)) }); }
    send(text: string) { if (text === "ping" && !this.dead) { seen.pings += 1; this.onmessage?.({ data: "pong" }); } }
    close() { if (this.readyState === 3) return; this.readyState = 3; this.onclose?.(); }
  }
  const sockets: Socket[] = [];
  const set = (fn: () => void, ms = 0, every = 0) => { timers.set(++seq, { at: now + ms, every, fn }); return seq; };
  const clear = (id: number) => { timers.delete(id); };
  const documentStub = { documentElement: { lang: "en", dataset: {} }, title: "Cafe", visibilityState: "visible", head, body, addEventListener: listen,
    createElement: (tag: string) => new Host(tag), getElementById: () => list, querySelector: (selector: string) => selector === "dialog[open]" ? dialog : null };
  class Clock extends Date { constructor(value?: number) { super(value ?? now); } static override now() { return now; } }
  const sub = { toJSON: () => ({ endpoint: "https://fcm.googleapis.com/x", keys: {} }) };
  const notification = { permission: options.permission ?? "default", requestPermission: async () => (notification.permission = "granted") };
  const context = createContext({
    document: documentStub, location: { origin: "https://cafe.test", pathname: "/b/cafe" }, addEventListener: listen, Date: Clock,
    navigator: { userAgent: options.iphone ? "iPhone" : "Android", maxTouchPoints: 5, vibrate: (pattern: unknown) => { if (Array.isArray(pattern)) seen.vibrations += 1; return true; },
      wakeLock: { request: async () => { seen.locks += 1; return { release: async () => undefined, addEventListener: () => undefined }; } },
      ...(options.push ? { serviceWorker: { ready: Promise.resolve({ pushManager: { getSubscription: async () => null, subscribe: async () => sub } }) } } : {}) },
    ...(options.push ? { PushManager: class {}, Notification: notification } : {}),
    WebSocket: Socket, MutationObserver: class { observe() { /* the test calls nothing back */ } },
    AudioContext: class { state = "running"; currentTime = 0; destination = {}; async resume() { return undefined; }
      createOscillator() { seen.tunes += 1 / 6; return { frequency: {}, connect: (next: unknown) => next, start() { /* silent */ }, stop() { /* silent */ } }; }
      createGain() { return { gain: { setValueAtTime() { /* silent */ }, exponentialRampToValueAtTime() { /* silent */ } }, connect: (next: unknown) => next }; } },
    __nextapSiteData: { publicPageSlug: "cafe", settings: { whatsapp: "https://wa.me/201000000000" } }, SiteEscape: { html: (value: unknown) => String(value) },
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) },
    fetch: async (url: string, init?: { body: string }) => {
      seen.posts.push(url.split("/").pop()!);
      if (url.endsWith("/push-key")) return { arrayBuffer: async () => new ArrayBuffer(65) };
      if (url.endsWith("/notify")) { seen.notify.push(JSON.parse(init!.body) as Reply); return { ok: true, status: 200, json: async () => ({ saved: true }) }; }
      return { ok: true, status: 200, json: async () => answer(now - START) };
    },
    SiteStamps: (reply: Reply, at: number) => { seen.stamps.push([reply.card, at]); },
    setTimeout: (fn: () => void, ms?: number) => set(fn, ms), clearTimeout: clear, setInterval: (fn: () => void, ms: number) => set(fn, ms, ms), clearInterval: clear,
    JSON, Promise, Uint8Array, atob, console,
  });
  (context as { window?: unknown }).window = context;
  // the count's own file in place of the stand-in, with the parts of the page it needs
  if (options.stamps) {
    Object.assign(context, { SiteStamps: undefined, SiteCopy: { t: (text: string) => text }, performance: { timeOrigin: START, now: () => now - START }, removeEventListener: () => undefined,
      StampCard: { play: (film: { qr: string; onClose: () => void }) => { seen.films.push(film.qr); return { close: () => { seen.films.push("closed"); film.onClose(); } }; } } });
    Object.assign((context as { __nextapSiteData: object }).__nextapSiteData, { loyalty: true });
    runInContext(files.stamps, context);
  }
  // pager-show.js as order-ready.js sees it: told of each card, and playing its own tune
  const shown: unknown[] = [];
  if (options.pager) Object.assign(context, { SitePagerShow: (...args: unknown[]) => { shown.push(args); return !args.length; } });
  if (!options.without) runInContext(options.live === false ? files.ready.replace("const LIVE = true;", "const LIVE = false;") : files.ready, context);
  runInContext(files.sent, context);
  (context as unknown as { SiteSentOrder: () => void }).SiteSentOrder();
  const settle = async () => { for (let i = 0; i < 12; i += 1) await new Promise((resolve) => setImmediate(resolve)); };
  /** Moves the clock, running each timer at its time. */
  const pass = async (ms: number) => {
    const end = now + ms;
    // an iPhone runs nothing on a hidden page: what was due runs when it is shown again
    if (options.iphone && documentStub.visibilityState === "hidden") { now = end; return settle(); }
    for (;;) {
      await settle();
      const next = [...timers].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      const [id, timer] = next;
      now = Math.max(now, timer.at);
      if (timer.every) timer.at = now + timer.every; else timers.delete(id);
      timer.fn();
    }
    now = end;
    await settle();
  };
  const show = async (visible: boolean) => { documentStub.visibilityState = visible ? "visible" : "hidden"; for (const handler of listeners.visibilitychange ?? []) handler({}); await settle(); };
  const texts = () => [...cart.children, ...body.children, ...(dialog?.children ?? [])].map((host) => host.innerHTML).filter(Boolean);
  const card = (text: string) => [...cart.children, ...body.children, ...(dialog?.children ?? [])].find((host) => host.innerHTML.includes(text));
  return { pass, show, texts, card, seen, store, head, body, shown, title: () => documentStub.title, checks: () => seen.posts.filter((path) => path === "status").length,
    /** The network drops the connection without a word. */ drop: () => { for (const socket of sockets) socket.dead = true; },
    /** No network at all, then back. */ offline: () => { options.socket = false; for (const socket of sockets) socket.close(); },
    online: async () => { options.socket = true; for (const handler of listeners.online ?? []) handler({}); await pass(200); },
    /** The server's push after staff did something. */ tell: async () => { for (const socket of sockets) socket.push(); await settle(); },
    tap: async () => { for (const handler of listeners.click ?? []) handler({}); await settle(); }, openDialog: () => { dialog = new Host("body"); return dialog; },
    closeDialog: async () => { dialog = null; for (const handler of listeners.close ?? []) handler({}); await pass(10); } };
}

/** Confirmed at 90 seconds with a 15 minute countdown, ready at 16 minutes. */
const usual = (at: number): Reply => at < 90_000 ? { state: "waiting" }
  : { state: "confirmed", made: at - 90_000, in: 15, ...(at >= 16 * MIN ? { ready: at - 16 * MIN } : {}) };

describe("the guest's page from the confirm to ready", () => {
  it("rings again and again from the moment staff tap Ready until the guest taps I got it, with one connection and no check", async () => {
    const p = phone(usual);
    await p.tap();
    await p.pass(90_000);
    expect(p.texts().join()).toContain("Waiting for the restaurant to confirm");
    await p.tell();
    expect(p.card("Confirmed, being prepared")!.innerHTML).toContain("Ready in about 15 min");
    expect(p.store.get(SENT)).toBeUndefined();
    await p.pass(14.5 * MIN);
    expect(p.seen.tunes).toBe(0);
    await p.tell();
    const ready = p.card("Your order is ready")!;
    // over the page, wherever the guest is
    expect([ready.parentNode, ready.className]).toEqual([p.body, "cart-card or-top"]);
    expect(p.title()).toContain("Your order is ready");
    await p.pass(21_000);
    expect(Math.round(p.seen.tunes)).toBe(6);
    expect(p.seen.vibrations).toBe(6);
    ready.click("data-got");
    // five seconds to take it back, and then the order is over
    await p.pass(4900);
    expect(ready.innerHTML).toContain("Enjoy!");
    expect(ready.innerHTML).toContain("Undo");
    expect(p.title()).toBe("Cafe");
    await p.pass(5 * MIN);
    expect(Math.round(p.seen.tunes)).toBe(6);
    expect(p.texts()).toEqual([]);
    expect([p.title(), p.store.get(MADE)]).toEqual(["Cafe", undefined]);
    expect([p.seen.opens, p.checks()]).toEqual([1, 0]);
    // the tap told nobody
    expect(p.seen.posts).toEqual([]);
    expect(p.seen.pings).toBeLessThanOrEqual(13);
  });

  it("keeps the switch for the live connection: off, the checks alone carry the order to ready", async () => {
    expect(files.ready).toContain("const LIVE = true;");
    const p = phone(usual, { live: false });
    await p.pass(2 * MIN + 2000);
    expect(p.card("Confirmed, being prepared")).toBeTruthy();
    await p.pass(14.5 * MIN);
    expect(p.card("Your order is ready")).toBeTruthy();
    expect([p.seen.opens, p.checks() > 0]).toEqual([0, true]);
  });

  it("has I got it from the start, and an order taken before Ready does not ring unless it is taken back first", async () => {
    for (const undo of [false, true]) {
      const p = phone(usual);
      await p.tap();
      await p.pass(90_000); await p.tell();
      const card = p.card("Confirmed, being prepared")!;
      expect(card.innerHTML).toContain('data-got="1">I got it<');
      await p.pass(MIN);
      card.click("data-got");
      expect(card.innerHTML).toContain('data-got="0">Undo<');
      await p.pass(4000);
      if (undo) card.click("data-got", "0");
      await p.pass(13.5 * MIN); await p.tell();
      expect([Boolean(p.card("Your order is ready")), p.seen.tunes > 0, p.store.has(MADE)], String(undo)).toEqual([undo, undo, undo]);
      // only Undo asks the server, once: it says where the order stands now
      expect([p.seen.posts, p.seen.opens]).toEqual([undo ? ["status"] : [], 1]);
    }
  });

  it("leaves a ready order in its place on the cart page when the pager is there to show it", async () => {
    const p = phone(usual, { pager: true });
    await p.pass(90_000); await p.tell(); await p.pass(14.5 * MIN); await p.tell();
    const ready = p.card("Your order is ready")!;
    expect([ready.parentNode === p.body, ready.className]).toEqual([false, "cart-card"]);
    // the pager plays the café's own tune: the plain one is silent
    expect([p.shown.length > 0, p.seen.tunes]).toEqual([true, 0]);
  });

  it("stops by itself after two minutes, rings again when the guest comes back, and leaves twenty minutes after ready", async () => {
    const p = phone(usual);
    await p.tap();
    await p.pass(90_000); await p.tell(); await p.pass(14.5 * MIN); await p.tell();
    await p.pass(5 * MIN);
    const rung = Math.round(p.seen.tunes);
    expect(rung).toBeGreaterThanOrEqual(29); expect(rung).toBeLessThanOrEqual(31);
    await p.show(false); await p.pass(MIN); await p.show(true);
    expect(Math.round(p.seen.tunes)).toBe(rung + 1);
    await p.pass(15 * MIN);
    expect(p.texts()).toEqual([]);
  });

  it("shows Ready at once to a guest who comes back to the page or opens it again, for one connection", async () => {
    const made = [{ id: ID, at: START - 20 * MIN, made: START - 18 * MIN, in: 15, body: { tableNumber: "4", items: [{ name: "Latte", quantity: 2 }] } }];
    const p = phone(() => ({ state: "confirmed", made: 18 * MIN, in: 15, ready: 2 * MIN }), { sent: [], made });
    await p.pass(200);
    expect(p.card("Your order is ready")).toBeTruthy();
    expect([p.seen.opens, p.checks()]).toEqual([1, 0]);
  });

  it("opens nothing for a guest who puts the phone away at once, and one connection when they come back", async () => {
    const p = phone(usual, { iphone: true });
    await p.pass(5000); await p.show(false); await p.pass(16 * MIN);
    expect([p.seen.opens, p.checks()]).toEqual([0, 0]);
    await p.show(true); await p.pass(200);
    expect(p.card("Your order is ready")).toBeTruthy();
    expect([p.seen.opens, p.checks()]).toEqual([1, 0]);
  });

  it("closes a hidden iPhone page's connection, so staff read that the page is closed, and keeps an Android's", async () => {
    for (const [iphone, opens] of [[true, 2], [false, 1]] as const) {
      const p = phone(usual, { iphone });
      await p.pass(20_000); await p.show(false); await p.pass(5000); await p.show(true); await p.pass(200);
      expect(p.seen.opens, String(iphone)).toBe(opens);
    }
  });

  it("goes back to today's checks when no connection can be had, then asks once a minute for a confirmed order", async () => {
    const p = phone(usual, { socket: false });
    await p.pass(2 * MIN + 2000);
    expect(p.seen.opens).toBe(2);
    expect(p.card("Confirmed, being prepared")).toBeTruthy();
    await p.pass(14.5 * MIN);
    expect(p.card("Your order is ready")).toBeTruthy();
    expect(p.checks()).toBeLessThanOrEqual(20);
    const after = p.checks();
    await p.pass(10 * MIN);
    expect(p.checks()).toBe(after);
  });

  it("notices a connection the network dropped without a word, opens it again and still rings", async () => {
    const p = phone(usual);
    await p.tap();
    await p.pass(90_000);
    await p.tell();
    await p.pass(8 * MIN);
    p.drop();
    await p.pass(7 * MIN);
    await p.tell();
    await p.pass(1000);
    expect(p.card("Your order is ready")).toBeTruthy();
    expect(p.seen.tunes).toBeGreaterThan(0);
    expect(p.seen.opens).toBe(2);
  });

  it("opens the connection again as soon as the network is back, however long it was away", async () => {
    const p = phone(usual);
    await p.pass(90_000);
    await p.tell();
    p.offline();
    await p.pass(5 * MIN);
    const opens = p.seen.opens;
    expect(opens).toBeLessThanOrEqual(5);
    await p.online();
    expect(p.seen.opens).toBe(opens + 1);
    const checks = p.checks();
    await p.pass(5 * MIN);
    expect(p.checks()).toBe(checks);
  });

  it("stops asking for a confirmed order after 45 checks, and drops one never marked ready after two hours", async () => {
    const p = phone((at) => at < 90_000 ? { state: "waiting" } : { state: "confirmed", made: at - 90_000 }, { socket: false });
    await p.pass(119 * MIN);
    expect(p.checks()).toBeLessThanOrEqual(52);
    // I got it is still there for staff who never tap Ready
    expect(p.card("Confirmed, being prepared")!.innerHTML).toContain("I got it");
    await p.pass(4 * MIN);
    expect(p.texts()).toEqual([]);
  });

  it("says staff cancelled a confirmed order, with a way to reach them, and asks nothing more", async () => {
    const card = { state: "card", stamps: 3, stampsNeeded: 5, rewardsReady: 0 };
    const p = phone((at) => at < 90_000 ? { state: "waiting" } : at < 5 * MIN ? { state: "confirmed", made: at - 90_000, card } : { state: "cancelled", by: "staff" });
    p.store.set("nextap:stamps:cafe", JSON.stringify({ at: START, card, news: { added: 1 }, code: "c", t: "x" }));
    await p.pass(90_000); await p.tell(); await p.tell();
    expect(p.seen.stamps).toEqual([[card, START]]);
    await p.pass(4 * MIN); await p.tell();
    const off = p.card("The restaurant cancelled this order")!;
    expect(off.innerHTML).toContain("https://wa.me/201000000000");
    // in English its words take the page's own font, as the texts around it do; the Arabic page's body already gives one
    expect(off.innerHTML).toContain('<p class="cart-status or-say" role="alert">');
    expect(p.head.children.map((style) => style.textContent).join()).toContain(".or-say:lang(en){font-family:Open Sans,sans-serif}");
    // the stand-in SiteStamps heard the stamp, then the count without it; no request was made for it
    expect(p.seen.stamps).toEqual([[card, START], [{ ...card, stamps: 2 }, 0]]);
    expect(p.checks()).toBe(0);
    expect(Math.round(p.seen.tunes)).toBe(0);
    off.click("data-got");
    expect(p.texts()).toEqual([]);
  });

  describe("a stamp taken back while the page is open", () => {
    const COUNT = "nextap:stamps:cafe", before = { state: "card", stamps: 4, stampsNeeded: 5, rewardsReady: 0 }, full = { ...before, stamps: 0, rewardsReady: 1 };
    const won = { state: "confirmed", made: 1000, card: full, won: true, code: "ONE-TIME" };
    const open = async (after: Reply) => {
      let now: Reply = { state: "waiting" };
      const p = phone(() => now, { stamps: true });
      p.store.set(COUNT, JSON.stringify({ at: START, t: "", card: before, d: 3 }));
      const step = async (reply: Reply) => { now = reply; await p.tell(); return JSON.parse(p.store.get(COUNT)!) as Reply; };
      await p.pass(10_000);
      expect(await step(won)).toMatchObject({ card: full, code: "ONE-TIME" });
      expect(p.seen.films).toEqual(["ONE-TIME"]);
      const kept = await step(after);
      expect(p.checks()).toBe(0);
      expect(p.seen.opens).toBe(1);
      return { p, step, kept };
    };
    it("on Undo, takes the free item, its code and its film away, and shows a stamp given again", async () => {
      const { p, step, kept } = await open({ state: "confirmed", made: 2000 });
      expect(kept).toMatchObject({ card: before });
      expect(kept.code ?? kept.news).toBeUndefined();
      // the code that was on screen closes with it
      expect(p.seen.films).toEqual(["ONE-TIME", "closed"]);
      expect(p.card("Confirmed, being prepared")).toBeTruthy();
      expect(await step(won)).toMatchObject({ card: full, code: "ONE-TIME" });
    });
    it("on a staff cancel, once the stamp really went back", async () => {
      const { p, step, kept } = await open({ state: "cancelled", by: "staff", held: true });
      expect(kept).toMatchObject({ card: full, code: "ONE-TIME" });
      expect(p.card("The restaurant cancelled this order")).toBeTruthy();
      const after = await step({ state: "cancelled", by: "staff" });
      expect(after).toMatchObject({ card: before });
      expect(after.code ?? after.news).toBeUndefined();
    });
    it("keeps the count while the server says the stamp stands, and one read again since", async () => {
      expect((await open({ state: "confirmed", made: 2000, held: true })).kept).toMatchObject({ card: full, code: "ONE-TIME" });
      const { p, step } = await open(won);
      p.store.set(COUNT, JSON.stringify({ at: START, t: "", card: before, d: 0 }));
      expect(await step({ state: "confirmed", made: 3000 })).toMatchObject({ card: before });
    });
  });

  it("puts the ready card inside a window that is open, and back over the page when it closes", async () => {
    const p = phone(usual);
    await p.pass(90_000); await p.tell(); await p.pass(14.5 * MIN);
    const dialog = p.openDialog();
    await p.tell();
    expect(p.card("Your order is ready")!.parentNode).toBe(dialog);
    const card = p.card("Your order is ready")!;
    await p.closeDialog();
    expect(card.parentNode).toBe(p.body);
  });

  it("asks for notifications only on a tap, once for the order, and with nothing to tap where they were allowed before", async () => {
    const p = phone(usual, { push: true });
    await p.pass(10_000);
    expect(p.seen.notify).toEqual([]);
    p.card("Ring me")!.click("button");
    await p.pass(100);
    expect(p.seen.notify).toEqual([{ orderId: ID, sub: { endpoint: "https://fcm.googleapis.com/x", keys: {} }, path: "/b/cafe", lang: "en" }]);
    expect(p.card("You'll get a notification")).toBeTruthy();
    // the tap is heard, so the guest knows the sound is on
    expect(Math.round(p.seen.tunes)).toBe(1);
    await p.pass(5 * MIN);
    expect(p.seen.notify).toHaveLength(1);
    const allowed = phone(usual, { push: true, permission: "granted" });
    await allowed.pass(10_000);
    expect(allowed.seen.notify).toHaveLength(1);
  });

  it("costs fewer requests than the checks it replaces, however the guest behaves (docs/REBUILD_EXECUTION_PLAN.md, Cost)", async () => {
    // [stays on the page, puts the phone away at once and comes back when it is ready, looks for 30 s, at 4 minutes and at 16 minutes]
    const visits: Array<Array<[number, number]>> = [[[0, 17]], [[0, 0.08], [16.1, 17]], [[0, 0.5], [4, 4.2], [16.1, 17]]];
    const requests = async (without: boolean) => Promise.all(visits.map(async (shown) => {
      const p = phone(usual, { iphone: true, without });
      let at = 0;
      for (const [from, to] of shown) {
        if (from > 0) { await p.show(false); await p.pass((from - at) * MIN); await p.show(true); }
        if (from === 0 && to > 2) { await p.pass(90_000); await p.tell(); await p.pass(14.5 * MIN); await p.tell(); await p.pass((to - 16) * MIN); } else await p.pass((to - from) * MIN);
        at = to;
      }
      return p.seen.opens + p.checks();
    }));
    expect({ before: await requests(true), now: await requests(false) }).toEqual({ before: [4, 2, 3], now: [1, 1, 3] });
  });

  it("without this file, sent-order.js still says the order is confirmed, as before", async () => {
    const p = phone(usual, { without: true });
    await p.pass(121_000);
    expect(p.store.get(SENT)).toBeUndefined();
    expect(p.seen.opens).toBe(0);
    await p.pass(10 * MIN);
    expect(p.texts()).toEqual([]);
    // what the same order costs today's page: at 0, 20, 60 and 120 seconds
    expect(p.checks()).toBe(4);
  });
});
