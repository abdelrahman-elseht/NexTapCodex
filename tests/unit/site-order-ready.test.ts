import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

// From the confirm to "Your order is ready" on the guest's page (order-ready.js with sent-order.js), on a clock the test moves,
// with a small stand-in DOM and server. How it looks and sounds on a phone is the browser checklist's.
const read = (name: string) => readFileSync(new URL(`../../workers/phase1-foundation/public/profile-assets/site/${name}`, import.meta.url), "utf8");
const files = { ready: read("order-ready.js"), sent: read("sent-order.js"), stamps: read("stamps.js") };
const ID = "00000000-0000-4000-8000-000000000001";
const SENT = "nextap:sent:cafe", MADE = "nextap:made:cafe", GOT = "nextap:got:cafe";
const MIN = 60_000, START = 1_800_000_000_000;
type Reply = Record<string, unknown>;
type Handler = (event: unknown) => void;

class Host {
  innerHTML = ""; className = ""; textContent = ""; type = ""; parentNode: Host | null = null; children: Host[] = []; handlers: Record<string, Handler[]> = {}; status = { textContent: "" }; style: Record<string, string> = {}; dataset: Record<string, string> = {};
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

/** One phone's browser, shared by its tabs and visits: the storage, the clock's last reading, and what the café was told. */
function browser() {
  return { store: new Map<string, string>(), tabs: [] as Array<(type: string, event: unknown) => void>, at: START,
    /** every "got" that reached the café, and how */ got: [] as string[], keepalive: [] as boolean[] };
}
/** `answer` is the server's order at a moment (ms since the start); `socket` false: no live connection can be had. `browser`: a second
 * tab, or a later visit, of one phone. `post`: what the café answers "got" by request with (a status; 0, no network). `mute`: the
 * connection takes "got" and never answers. `refusal`: what "got" is answered with beside the id. */
function phone(answer: (at: number) => Reply, options: { socket?: boolean; made?: unknown; sent?: unknown; iphone?: boolean; push?: boolean; permission?: string; without?: boolean; stamps?: boolean; pager?: boolean; live?: boolean; cartOpen?: boolean;
  browser?: ReturnType<typeof browser>; post?: number; mute?: boolean; refusal?: Reply; online?: boolean;
  /** The push side: what the permission question is answered with, a worker that is never ready, the key the old subscription was made with,
   * and the statuses /push-key and /notify answer with, one per ask (200 once they run out). */
  answer?: string; noWorker?: boolean; oldKey?: number; keyStatus?: number[]; notifyStatus?: number[]; lang?: string;
  /** The loyalty card as the server has it now. */ server?: Reply } = {}) {
  const shared = options.browser ?? browser();
  let now = shared.at, seq = 0;
  const timers = new Map<number, { at: number; every: number; fn: () => void }>();
  const store = shared.store;
  if (!options.browser || options.sent !== undefined) store.set(SENT, JSON.stringify(options.sent ?? [{ id: ID, at: START, body: { tableNumber: "4", items: [{ name: "Latte", quantity: 2 }] } }]));
  if (options.made !== undefined) store.set(MADE, JSON.stringify(options.made));
  // another tab of this phone hears a change of the storage, as a browser tells it
  const me = (type: string, event: unknown) => { for (const handler of listeners[type] ?? []) handler(event); };
  shared.tabs.push(me);
  const changed = (key: string) => { for (const tab of shared.tabs) if (tab !== me) tab("storage", { key }); };
  const body = new Host("body"), cart = new Host("cart"), list = new Host("list"), head = new Host("head");
  cart.append(list);
  const listeners: Record<string, Handler[]> = {};
  const listen = (type: string, handler: Handler) => { (listeners[type] ??= []).push(handler); };
  const seen = { said: [] as string[], posts: [] as string[], opens: 0, pings: 0, tunes: 0, vibrations: 0, stamps: [] as unknown[], notify: [] as Reply[], locks: 0, films: [] as string[] };
  let dialog: Host | null = null;
  const push = { asks: 0, subscribed: 0, unsubscribed: 0, tabs: 0, scrolled: false };
  // the open receipts, by the order id on each one's element (cart.js)
  const receipts = new Map<string, { confirm: () => void; querySelector?: (selector: string) => unknown }>();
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
    send(text: string) {
      if (this.dead) return;
      if (text === "ping") { seen.pings += 1; this.onmessage?.({ data: "pong" }); return; }
      const id = text.slice("got ".length);
      seen.said.push(this.order === id ? "socket" : "another order's socket");
      if (options.mute) return;
      shared.got.push(id);
      set(() => { if (this.readyState === 1) this.onmessage?.({ data: JSON.stringify({ got: id, ...options.refusal }) }); }, 50);
    }
    close() { if (this.readyState === 3) return; this.readyState = 3; this.onclose?.(); }
  }
  const sockets: Socket[] = [];
  const set = (fn: () => void, ms = 0, every = 0) => { timers.set(++seq, { at: now + ms, every, fn }); return seq; };
  const clear = (id: number) => { timers.delete(id); };
  const documentStub = { documentElement: { lang: options.lang ?? "en", dataset: {} as Record<string, string> }, title: "Cafe", visibilityState: "visible", head, body, addEventListener: listen,
    createElement: (tag: string) => new Host(tag), getElementById: (id: string) => id === "cart-orders" ? cart : id === "page-cart" ? { inert: !options.cartOpen } : receipts.get(id) ?? null,
    querySelector: (selector: string) => selector.startsWith("dialog[open]") ? dialog : selector === '.tab[data-index="2"]' ? { click: () => { push.tabs += 1; options.cartOpen = true; } } : null };
  class Clock extends Date { constructor(value?: number) { super(value ?? now); } static override now() { return now; } }
  const made = (key: number) => ({ toJSON: () => ({ endpoint: `https://fcm.googleapis.com/${key}`, keys: {} }), options: { applicationServerKey: new Uint8Array(65).fill(key).buffer },
    unsubscribe: async () => { push.unsubscribed += 1; subscription = null; return true; } });
  let subscription = options.oldKey === undefined ? null : made(options.oldKey);
  const registration = { pushManager: { getSubscription: async () => subscription, subscribe: async () => { push.subscribed += 1; return (subscription = made(4)); } } };
  const swListeners: Handler[] = [];
  const notification = { permission: options.permission ?? "default", requestPermission: async () => { push.asks += 1; return (notification.permission = options.answer ?? "granted"); } };
  const context = createContext({
    document: documentStub, location: { origin: "https://cafe.test", pathname: "/b/cafe" }, addEventListener: listen, Date: Clock,
    navigator: { userAgent: options.iphone ? "iPhone" : "Android", maxTouchPoints: 5, get onLine() { return options.online !== false; }, vibrate: (pattern: unknown) => { if (Array.isArray(pattern)) seen.vibrations += 1; return true; },
      wakeLock: { request: async () => { seen.locks += 1; return { release: async () => undefined, addEventListener: () => undefined }; } },
      ...(options.push ? { serviceWorker: { ready: options.noWorker ? new Promise(() => undefined) : Promise.resolve(registration), addEventListener: (_type: string, handler: Handler) => { swListeners.push(handler); } } } : {}) },
    ...(options.push ? { PushManager: class {}, Notification: notification } : {}),
    WebSocket: Socket, MutationObserver: class { observe() { /* the test calls nothing back */ } },
    AudioContext: class { state = "running"; currentTime = 0; destination = {}; async resume() { return undefined; }
      createOscillator() { seen.tunes += 1 / 6; return { frequency: {}, connect: (next: unknown) => next, start() { /* silent */ }, stop() { /* silent */ } }; }
      createGain() { return { gain: { setValueAtTime() { /* silent */ }, exponentialRampToValueAtTime() { /* silent */ } }, connect: (next: unknown) => next }; } },
    __nextapSiteData: { publicPageSlug: "cafe", settings: { whatsapp: "https://wa.me/201000000000" } }, SiteEscape: { html: (value: unknown) => String(value) },
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { if (store.get(k) !== v) { store.set(k, v); changed(k); } },
      removeItem: (k: string) => { if (store.delete(k)) changed(k); } },
    fetch: async (url: string, init?: { body: string; keepalive?: boolean }) => {
      seen.posts.push(url.split("/").pop()!);
      if (url.endsWith("/got")) {
        const status = options.post ?? 200, id = (JSON.parse(init!.body) as { orderId: string }).orderId;
        seen.said.push("request");
        if (status === 0) throw new Error("offline");
        if (status === 200) { shared.got.push(id); shared.keepalive.push(init!.keepalive === true); }
        return { ok: status === 200, status, json: async () => ({ got: id, ...options.refusal }) };
      }
      if (url.endsWith("/push-key")) { const status = options.keyStatus?.shift() ?? 200; return { ok: status === 200, status, arrayBuffer: async () => new Uint8Array(65).fill(4).buffer }; }
      if (url.endsWith("/notify")) { const status = options.notifyStatus?.shift() ?? 200; seen.notify.push(JSON.parse(init!.body) as Reply); return { ok: status === 200, status, json: async () => ({ saved: status === 200 }) }; }
      if (options.server && url.startsWith("/api/loyalty/card/")) return { ok: true, status: 200, json: async () => options.server };
      return { ok: true, status: 200, json: async () => answer(now - START) };
    },
    SiteStamps: (reply: Reply, at: number) => { seen.stamps.push([reply.card, at]); },
    setTimeout: (fn: (...args: unknown[]) => void, ms?: number, ...args: unknown[]) => set(() => fn(...args), ms), clearTimeout: clear, setInterval: (fn: () => void, ms: number) => set(fn, ms, ms), clearInterval: clear,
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
      now = Math.max(now, timer.at); shared.at = Math.max(shared.at, now);
      if (timer.every) timer.at = now + timer.every; else timers.delete(id);
      timer.fn();
    }
    now = end; shared.at = Math.max(shared.at, now);
    await settle();
  };
  const show = async (visible: boolean) => { documentStub.visibilityState = visible ? "visible" : "hidden"; for (const handler of listeners.visibilitychange ?? []) handler({}); await settle(); };
  const texts = () => [...cart.children, ...body.children, ...(dialog?.children ?? [])].map((host) => host.innerHTML).filter(Boolean);
  const card = (text: string) => [...cart.children, ...body.children, ...(dialog?.children ?? [])].find((host) => host.innerHTML.includes(text));
  /** A tap on "Notify me" or "Play it again", wherever it is drawn. */
  const notify = async (act = "ring") => { for (const handler of listeners.click ?? []) handler({ target: { closest: (selector: string) => selector === "[data-notify]" ? { dataset: { notify: act } } : null } }); await settle(); };
  const event = async (type: string) => { for (const handler of listeners[type] ?? []) handler({}); await settle(); };
  /** The service worker's word to an open page after a tap on the notification. */
  const tapped = async () => { for (const handler of swListeners) handler({ data: { type: "nextap-order" } }); await settle(); };
  const tip = () => cart.children.find((host) => host.className.includes("or-tip"))?.innerHTML ?? "";
  return { pass, show, texts, card, seen, store, head, body, cart, shown, receipts, push, notify, event, tapped, tip, options, page: documentStub, notification, title: () => documentStub.title, checks: () => seen.posts.filter((path) => path === "status").length,
    /** The network drops the connection without a word. */ drop: () => { for (const socket of sockets) socket.dead = true; },
    /** No network at all, then back. */ offline: () => { options.socket = false; options.online = false; options.post = 0; for (const socket of sockets) socket.close(); },
    online: async () => { options.socket = true; options.online = true; options.post = 200; for (const handler of listeners.online ?? []) handler({}); await pass(200); },
    /** The page is closed or reloaded: nothing of it runs after this. */ close: async () => { for (const handler of listeners.pagehide ?? []) handler({}); await settle(); timers.clear(); shared.tabs.splice(shared.tabs.indexOf(me), 1); },
    /** The system kills it with no word at all. */ kill: () => { timers.clear(); shared.tabs.splice(shared.tabs.indexOf(me), 1); },
    got: shared.got, keepalive: shared.keepalive, hidden: () => documentStub.visibilityState,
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
    expect(p.card("Confirmed, being prepared")).toBeTruthy();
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
    // the tap told the café once, over the connection the page had: no request
    expect([p.got, p.seen.said, p.seen.posts]).toEqual([[ID], ["socket"], []]);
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
      // only Undo asks the server, once: it says where the order stands now; and only a tap left standing is sent
      expect([p.seen.posts, p.seen.opens, p.got]).toEqual([undo ? ["status"] : [], 1, undo ? [] : [ID]]);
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

  it("stops by itself after two minutes, rings again when the guest comes back, and stays until I got it, two hours at most", async () => {
    const p = phone(usual);
    await p.tap();
    await p.pass(90_000); await p.tell(); await p.pass(14.5 * MIN); await p.tell();
    await p.pass(5 * MIN);
    const rung = Math.round(p.seen.tunes);
    expect(rung).toBeGreaterThanOrEqual(29); expect(rung).toBeLessThanOrEqual(31);
    await p.show(false); await p.pass(MIN); await p.show(true);
    expect(Math.round(p.seen.tunes)).toBe(rung + 1);
    await p.pass(100 * MIN);
    expect(p.card("Your order is ready")!.innerHTML).toContain(">I got it<");
    await p.pass(15 * MIN);
    // gone, and nothing recorded: never guessed as received
    expect([p.texts(), p.got, p.seen.posts, p.store.has(MADE), p.store.has(GOT)]).toEqual([[], [], [], false, false]);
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

  it("closes a receipt still open for an order staff cancel after confirming it, before it can say Confirmed", async () => {
    let answer: Record<string, unknown> = { state: "confirmed", made: 0 };
    const p = phone(() => answer), taps: string[] = [];
    p.receipts.set(ID, { confirm: () => undefined, querySelector: (selector) => ({ click: () => taps.push(selector) }) });
    await p.pass(MIN); await p.tell();
    expect(p.card("Confirmed, being prepared")).toBeTruthy();
    expect(taps).toEqual([]);
    answer = { state: "cancelled", by: "staff" };
    await p.tell();
    expect(p.card("The restaurant cancelled this order")).toBeTruthy();
    expect(taps).toEqual([".cf-dock button"]);
  });

  it("says staff cancelled a confirmed order, and asks nothing more", async () => {
    const card = { state: "card", stamps: 3, stampsNeeded: 5, rewardsReady: 0 };
    const p = phone((at) => at < 90_000 ? { state: "waiting" } : at < 5 * MIN ? { state: "confirmed", made: at - 90_000, card } : { state: "cancelled", by: "staff" });
    p.store.set("nextap:stamps:cafe", JSON.stringify({ at: START, card, news: { added: 1 }, code: "c", t: "x" }));
    await p.pass(90_000); await p.tell(); await p.tell();
    expect(p.seen.stamps).toEqual([[card, START]]);
    await p.pass(4 * MIN); await p.tell();
    const off = p.card("The restaurant cancelled this order")!;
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

  it("keeps the cancelled order's card in its place on an open cart, and moves it there from over the page when the cart opens", async () => {
    const options = { cartOpen: false }, p = phone((at) => (at < 90_000 ? { state: "waiting" } : { state: "cancelled", by: "staff" }), options);
    await p.pass(MIN); await p.pass(MIN); await p.tell();
    const off = p.card("The restaurant cancelled this order")!;
    expect([off.parentNode, off.className]).toEqual([p.body, "cart-card or-top"]);
    options.cartOpen = true;
    await p.pass(31_000);
    expect([off.parentNode, off.className]).toEqual([p.cart, "cart-card"]);
  });

  describe("an order booked for later", () => {
    const DUE = START + 10 * 60 * MIN, begins = DUE - 30 * MIN, body = { mode: "delivery", items: [{ name: "Latte", quantity: 2 }] };
    const booked = { state: "confirmed", due: DUE, start: begins, booked: true };
    const kept = (p: { store: Map<string, string> }) => JSON.parse(p.store.get(MADE) ?? "[]") as Reply[];

    it("keeps no connection and rings nothing while it is far away: one check each time the page opens", async () => {
      const shared = browser(), p = phone(() => booked, { browser: shared, sent: [{ id: ID, at: START, body }] });
      await p.pass(20_000); await p.tell();
      const opens = p.seen.opens;
      expect(kept(p)[0]).toMatchObject({ due: DUE, start: begins, booked: true });
      await p.pass(60 * MIN);
      expect([p.seen.opens, p.checks(), Math.round(p.seen.tunes)]).toEqual([opens, 0, 0]);
      await p.show(false); await p.pass(60 * MIN); await p.show(true);
      expect([p.seen.opens, p.checks()]).toEqual([opens, 1]);
      const again = phone(() => booked, { browser: shared });
      await again.pass(MIN);
      expect([again.seen.opens, again.checks()]).toEqual([0, 1]);
      expect(kept(again)).toHaveLength(1);
    });

    it("has its connection again an hour before staff begin, and is kept two hours past its time, not the confirm's", async () => {
      const made = [{ id: ID, at: START, body, made: START, due: DUE, start: begins, booked: true }];
      const p = phone(() => booked, { made, sent: [] });
      await p.pass(8.4 * 60 * MIN);
      expect(p.seen.opens).toBe(0);
      await p.pass(12 * MIN);
      expect(p.seen.opens).toBe(1);
      expect(kept(p)).toHaveLength(1);
    });
  });

  it("says a delivery is on its way with one ring, not the two minutes of a ready one", async () => {
    const p = phone((at) => ({ state: "confirmed", made: 0, ...(at >= 5 * MIN ? { ready: at - 5 * MIN } : {}) }), { sent: [{ id: ID, at: START, body: { mode: "delivery", items: [{ name: "Latte", quantity: 1 }] } }] });
    await p.tap();
    await p.pass(5 * MIN); await p.tell();
    expect(Math.round(p.seen.tunes)).toBe(1);
    await p.pass(3 * MIN);
    expect(Math.round(p.seen.tunes)).toBe(1);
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

  describe("an order that uses the guest's loyalty gift", () => {
    const COUNT = "nextap:stamps:cafe", GIFT = "G".repeat(44), had = { state: "card", stamps: 0, stampsNeeded: 5, rewardsReady: 1 }, used = { ...had, stamps: 1, rewardsReady: 0 };
    const open = async () => {
      let now: Reply = { state: "waiting" };
      const p = phone(() => now, { stamps: true, sent: [{ id: ID, at: START, bill: { total: "88.00 EGP" }, body: { tableNumber: "4", gift: GIFT, items: [{ name: "Latte", quantity: 1 }] } }] });
      p.store.set(COUNT, JSON.stringify({ at: START, t: "", card: had, d: 0, code: GIFT }));
      const step = async (reply: Reply) => { now = reply; await p.tell(); return JSON.parse(p.store.get(COUNT)!) as Reply; };
      await p.pass(10_000);
      return { p, step };
    };
    it("on a cancel, waits for the gift to be back, then keeps the count and the new code, with no film for a gift won before", async () => {
      const { p, step } = await open();
      expect(await step({ state: "confirmed", made: 1000, gift: "used", card: used })).toMatchObject({ card: used });
      // cancelled, and the gift not back yet: the count is not touched and the connection stays
      expect(await step({ state: "cancelled", by: "staff", gift: "used" })).toMatchObject({ card: used });
      expect(p.card("The restaurant cancelled this order")).toBeTruthy();
      const back = await step({ state: "cancelled", by: "staff", gift: "back", card: had, code: "N".repeat(44) });
      expect(back).toMatchObject({ card: had, code: "N".repeat(44) });
      expect(p.seen.films).toEqual([]);
    });
    it.each([["stamped", true], ["not stamped", false]])("on a cancel of a gift the cashier gave (order %s), reads the count again once the gift is back", async (_name, held) => {
      // the gift is not in the order as sent, and the cancel's answers carry no count (order-book-gift.ts settleGift writes no note)
      let now: Reply = { state: "waiting" };
      const options = { stamps: true, cartOpen: true, server: used as Reply }, p = phone(() => now, options);
      p.store.set("nextap:card:cafe", "the-card-token");
      // the phone read its count after the gift went on the order: none ready
      p.store.set(COUNT, JSON.stringify({ at: START, t: "rd-token", card: used, d: 0 }));
      const step = async (reply: Reply) => { now = reply; await p.tell(); await p.pass(1000); return JSON.parse(p.store.get(COUNT)!) as Reply; };
      await p.pass(10_000);
      expect(await step({ state: "confirmed", made: 1000, ...(held ? { card: used } : {}) })).toMatchObject({ card: used });
      await step({ state: "cancelled", by: "staff", gift: "used", ...(held ? { held: true } : {}) });
      options.server = had;
      const back = await step({ state: "cancelled", by: "staff", gift: "back" });
      expect(back).toMatchObject({ card: had });
      // the gift was won before: it is not celebrated again
      await p.pass(5000);
      expect([back.news, p.seen.films]).toEqual([undefined, []]);
    });
    it("lost by the confirm: the order's total becomes what staff charge", async () => {
      const { p, step } = await open();
      await step({ state: "confirmed", made: 1000, gift: "lost", total: 14300 });
      const [order] = JSON.parse(p.store.get(MADE)!) as Array<{ lost: number; bill: { total: string } }>;
      expect([order!.lost, order!.bill.total]).toEqual([1, "143.00 EGP"]);
      // one more gift on it lost a moment later, a friend's: the total moves again
      await step({ state: "confirmed", made: 1000, gift: "used", total: 15000 });
      expect((JSON.parse(p.store.get(MADE)!) as Array<{ theirs: boolean; bill: { total: string } }>)[0]).toMatchObject({ theirs: true, bill: { total: "150.00 EGP" } });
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

  it("tells the open receipt of the confirmed order, once, and no other order's", async () => {
    for (const without of [false, true]) {
      const p = phone(usual, { without }), heard: string[] = [];
      for (const [id, name] of [[ID, "own"], ["00000000-0000-4000-8000-000000000002", "another"]] as const) p.receipts.set(id, { confirm: () => heard.push(name) });
      await p.tap();
      await p.pass(80_000);
      expect(heard).toEqual([]);
      await p.pass(41_000); await p.tell();
      expect(heard, String(without)).toEqual(["own"]);
    }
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

/** The card as a phone keeps it: confirmed `ago` ms before the clock's start, and ready `readyAgo` before it. */
const kept = (ago: number, readyAgo?: number) => [{ id: ID, at: START - ago - MIN, made: START - ago, in: 15, ...(readyAgo === undefined ? {} : { ready: START - readyAgo }), body: { tableNumber: "4", items: [{ name: "Latte", quantity: 2 }] } }];
const readyNow = (): Reply => ({ state: "confirmed", made: 20 * MIN, ready: 1000 });
const confirmed = (): Reply => ({ state: "confirmed", made: 1000 });
/** A tab with the order's card on screen and its connection open. */
async function onPage(answer: (at: number) => Reply = confirmed, options: Parameters<typeof phone>[1] = {}) {
  const p = phone(answer, { sent: [], made: kept(1000), ...options });
  await p.tap(); await p.pass(200);
  return p;
}

describe("I got it: every tap reaches the café once", () => {
  it("keeps a tap made offline and sends it once when the network is back", async () => {
    const p = await onPage();
    p.offline();
    p.card("I got it")!.click("data-got");
    await p.pass(MIN);
    expect([p.texts(), p.got]).toEqual([[], []]);
    // the list stays, empty, so that the next visit loads this file
    expect(p.store.get(MADE)).toBe("[]");
    await p.online(); await p.pass(10_000);
    expect([p.got, p.store.has(MADE)]).toEqual([[ID], false]);
    await p.online(); await p.pass(10_000); await p.show(false); await p.show(true); await p.pass(10_000);
    expect(p.got).toEqual([ID]);
  });

  it("sends a tap as the page is closed inside the five seconds, by a request that outlives it", async () => {
    const p = await onPage();
    p.card("I got it")!.click("data-got");
    await p.pass(1000);
    await p.close();
    expect([p.got, p.keepalive, p.store.has(MADE)]).toEqual([[ID], [true], false]);
  });

  it("sends it on the next visit when the page was killed inside the five seconds, and shows no card", async () => {
    const one = browser(), p = await onPage(confirmed, { browser: one });
    p.card("I got it")!.click("data-got");
    await p.pass(2000);
    p.kill();
    one.at += 3 * MIN;
    const back = phone(confirmed, { browser: one });
    await back.pass(200);
    expect([back.texts(), back.got]).toEqual([[], []]);
    await back.pass(15_000);
    expect([back.got, back.seen.said, back.store.has(MADE), back.seen.opens]).toEqual([[ID], ["request"], false, 0]);
  });

  it("sends it on the next visit when the page was closed with no network, and drops it after a day", async () => {
    for (const [away, sent] of [[3 * MIN, [ID]], [25 * 60 * MIN, []]] as const) {
      const one = browser(), p = await onPage(confirmed, { browser: one });
      p.offline();
      p.card("I got it")!.click("data-got");
      await p.pass(1000); await p.close();
      one.at += away;
      const back = phone(confirmed, { browser: one });
      await back.pass(MIN);
      expect(back.got, String(away)).toEqual(sent);
    }
  });

  it("forgets no tap on a refusal: a status of any kind, or an answer that says later", async () => {
    // once as the five seconds end, once from the visit's own look at what waits, then once per hide and per return
    for (const [post, refusal] of [[429, undefined], [503, undefined], [400, undefined], [404, undefined], [200, { later: true }]] as const) {
      const p = await onPage(confirmed, { socket: false, post, ...(refusal ? { refusal } : {}) });
      p.card("I got it")!.click("data-got");
      await p.pass(MIN); await p.show(false); await p.show(true); await p.pass(10_000);
      expect([p.seen.posts.filter((path) => path === "got").length, p.store.has(MADE), p.store.get(GOT)!.includes('"ok"')], String(post)).toEqual([4, true, false]);
    }
    // the same said over a connection: the card stays gone and the answer itself starts nothing; the visit's own look asks once more
    const p = await onPage(confirmed, { refusal: { later: true } });
    p.card("I got it")!.click("data-got");
    await p.pass(6000);
    expect(p.seen.said).toEqual(["socket"]);
    await p.pass(MIN);
    expect([p.texts(), p.seen.said, p.store.has(MADE), p.store.get(GOT)!.includes('"ok"')]).toEqual([[], ["socket", "request"], true, false]);
  });

  it("gives up on a connection that does not answer and says it by request, once", async () => {
    const p = await onPage(confirmed, { mute: true });
    p.card("I got it")!.click("data-got");
    await p.pass(MIN);
    expect([p.seen.said, p.got, p.store.has(MADE)]).toEqual([["socket", "request"], [ID], false]);
  });

  it("does not wait for a silent connection when the page goes", async () => {
    const p = await onPage(confirmed, { mute: true });
    p.card("I got it")!.click("data-got");
    await p.pass(6000); await p.close();
    expect([p.got, p.keepalive]).toEqual([[ID], [true]]);
  });

  it("sends nothing for a tap taken back, on this visit or the next", async () => {
    const one = browser(), p = await onPage(confirmed, { browser: one });
    const card = p.card("I got it")!;
    card.click("data-got"); await p.pass(3000); card.click("data-got", "0");
    await p.pass(MIN); await p.close();
    one.at += MIN;
    const back = phone(confirmed, { browser: one });
    await back.pass(MIN);
    expect(back.card("I got it")).toBeTruthy();
    expect([one.got, p.seen.said, back.seen.said]).toEqual([[], [], []]);
  });

  it("closes the card in the phone's other tabs without a ring, only once the five seconds are over", async () => {
    let now: Reply = confirmed();
    const one = browser(), first = await onPage(() => now, { browser: one }), other = phone(() => now, { browser: one });
    await other.tap(); await other.pass(200);
    first.card("I got it")!.click("data-got");
    await first.pass(4000);
    // still to be taken back: the other tab keeps its card
    expect(other.card("I got it")).toBeTruthy();
    await first.pass(2000);
    expect([other.texts(), Math.round(other.seen.tunes), one.got]).toEqual([[], 0, [ID]]);
    now = readyNow(); await other.tell(); await other.pass(MIN);
    expect([other.texts(), Math.round(other.seen.tunes), other.seen.said]).toEqual([[], 0, []]);
  });

  it("stops another tab's ringing, and takes a second tab's tap as the same one", async () => {
    const one = browser(), first = await onPage(readyNow, { browser: one }), other = phone(readyNow, { browser: one });
    await other.tap(); await other.pass(200);
    first.card("I got it")!.click("data-got");
    other.card("I got it")!.click("data-got");
    await first.pass(6000);
    const rung = Math.round(other.seen.tunes);
    await other.pass(MIN);
    expect([other.texts(), Math.round(other.seen.tunes), one.got]).toEqual([[], rung, [ID]]);
  });

  it("records the tap when staff tap Ready inside the five seconds, and does not ring", async () => {
    let now: Reply = confirmed();
    const p = await onPage(() => now);
    p.card("I got it")!.click("data-got");
    now = readyNow(); await p.tell(); await p.pass(MIN);
    expect([p.texts(), Math.round(p.seen.tunes), p.got]).toEqual([[], 0, [ID]]);
  });

  it("lets a staff cancel inside the five seconds win: the card says cancelled and nothing is sent", async () => {
    let now: Reply = confirmed();
    const p = await onPage(() => now);
    p.card("I got it")!.click("data-got");
    now = { state: "cancelled", by: "staff" }; await p.tell(); await p.pass(MIN);
    expect(p.card("The restaurant cancelled this order")!.innerHTML).toContain(">OK<");
    expect([p.seen.said, p.got, p.texts().length]).toEqual([[], [], 1]);
  });

  it("brings the card back as cancelled when the café answers that staff cancelled first", async () => {
    for (const socket of [true, false]) {
      const p = await onPage(confirmed, { socket, refusal: { state: "cancelled", by: "staff" } });
      p.card("I got it")!.click("data-got");
      await p.pass(MIN);
      const off = p.card("The restaurant cancelled this order")!;
      expect(off.parentNode, String(socket)).toBe(p.body);
      expect(p.store.get(GOT)).toBe("[]");
      off.click("data-got");
      expect([p.texts(), p.store.has(MADE)]).toEqual([[], false]);
    }
  });

  it("goes over another order's connection when its own has none, for no request", async () => {
    const SECOND = "00000000-0000-4000-8000-000000000002";
    const one = browser(), p = await onPage(confirmed, { browser: one, made: [...kept(1000), { ...kept(1000)[0], id: SECOND, body: { tableNumber: "5", items: [] } }] });
    p.offline();
    p.card("Your order · 4")!.click("data-got");
    await p.pass(1000); await p.close();
    one.at += MIN;
    const back = phone(confirmed, { browser: one });
    await back.pass(MIN);
    expect([back.got, back.seen.said]).toEqual([[ID], ["another order's socket"]]);
  });
});

describe("Undo pressed just as the card ends", () => {
  it("does nothing: the tap stands and the page has no error", async () => {
    const p = await onPage();
    const card = p.card("I got it")!;
    card.click("data-got");
    await p.pass(6000);
    expect(() => card.click("data-got", "0")).not.toThrow();
    await p.pass(MIN);
    expect([p.got, p.texts()]).toEqual([[ID], []]);
  });
});

describe("a ready card nobody tapped yet", () => {
  it("is still there 30 minutes after Ready on a reload, with no request until the tap, and records it", async () => {
    const p = phone(readyNow, { sent: [], made: kept(45 * MIN, 30 * MIN) });
    await p.pass(5 * MIN);
    expect([p.seen.opens, p.seen.posts]).toEqual([0, []]);
    p.card("Your order is ready")!.click("data-got");
    await p.pass(MIN);
    expect([p.got, p.seen.said, p.store.has(MADE)]).toEqual([[ID], ["request"], false]);
  });

  it("is gone 121 minutes after Ready, with nothing recorded", async () => {
    const p = phone(readyNow, { sent: [], made: kept(125 * MIN, 121 * MIN) });
    await p.pass(MIN);
    expect([p.texts(), p.got, p.seen.posts, p.seen.opens]).toEqual([[], [], [], 0]);
  });

  it("keeps the open connection for the tap after the ringing, and closes it 20 minutes after Ready", async () => {
    let now: Reply = { state: "waiting" };
    const p = phone(() => now);
    await p.pass(10_000); now = confirmed(); await p.tell(); now = readyNow(); await p.tell();
    await p.pass(10 * MIN);
    p.card("Your order is ready")!.click("data-got");
    await p.pass(MIN);
    expect([p.seen.said, p.seen.posts, p.seen.opens]).toEqual([["socket"], [], 1]);
    const late = phone(() => now);
    now = { state: "waiting" }; await late.pass(10_000); now = confirmed(); await late.tell(); now = readyNow(); await late.tell();
    await late.pass(21 * MIN);
    const pings = late.seen.pings;
    await late.pass(30 * MIN);
    expect([late.seen.pings, late.seen.opens, late.checks()]).toEqual([pings, 1, 0]);
    expect(pings).toBeLessThanOrEqual(16);
    late.card("Your order is ready")!.click("data-got");
    await late.pass(MIN);
    expect(late.seen.said).toEqual(["request"]);
  });

  it("never opens that connection again: a locked iPhone's tap goes by one request", async () => {
    let now: Reply = { state: "waiting" };
    const p = phone(() => now, { iphone: true });
    await p.pass(10_000); now = confirmed(); await p.tell(); now = readyNow(); await p.tell();
    await p.pass(3 * MIN); await p.show(false); await p.pass(MIN); await p.show(true); await p.pass(10_000);
    p.card("Your order is ready")!.click("data-got");
    await p.pass(MIN);
    expect([p.seen.opens, p.seen.said]).toEqual([1, ["request"]]);
  });
});

const SAVED = "You'll get a notification, even with this page closed. This is the ring if it's open.";
const KEEP_OPEN = "Keep this page open and it rings when your order is ready.";
const BLOCKED = "Notifications are blocked for this site. Allow them in the browser's site settings, or keep this page open and it rings.";
const PUSHED = "nextap:pushed:cafe";
const asks = (p: ReturnType<typeof phone>, path: string) => p.seen.posts.filter((one) => one === path).length;
const waiting = (): Reply => ({ state: "waiting" });

describe("Notify me when it's ready", () => {
  it("asks only on a tap, rings once when the question is answered, and says so only once the server saved it", async () => {
    const p = phone(waiting, { push: true });
    await p.pass(10_000);
    expect([p.push.asks, p.seen.notify, p.seen.posts.includes("push-key")]).toEqual([0, [], false]);
    expect(p.tip()).toContain(">Notify me when it's ready<");
    expect(p.tip()).not.toContain("Play it again");
    await p.notify();
    await p.pass(100);
    expect(p.seen.notify).toEqual([{ orderId: ID, sub: { endpoint: "https://fcm.googleapis.com/4", keys: {} }, path: "/b/cafe", lang: "en" }]);
    expect([p.push.asks, Math.round(p.seen.tunes), p.seen.vibrations]).toEqual([1, 1, 1]);
    expect(p.tip()).toContain(SAVED);
    expect(p.tip()).not.toContain('data-notify="ring"');
    await p.notify("again");
    expect([p.push.asks, Math.round(p.seen.tunes)]).toEqual([1, 2]);
    await p.pass(5 * MIN);
    expect(p.seen.notify).toHaveLength(1);
  });

  it("subscribes with nothing to tap where they were allowed before, and not again on the next visit", async () => {
    const shared = browser(), sent = [{ id: ID, at: START, body: { tableNumber: "4", items: [] } }];
    const p = phone(waiting, { push: true, permission: "granted", browser: shared, sent });
    await p.pass(10_000);
    expect([p.push.asks, p.seen.notify.length, p.seen.tunes]).toEqual([0, 1, 0]);
    expect(p.tip()).toContain(SAVED);
    p.kill();
    const later = phone(waiting, { push: true, permission: "granted", browser: shared });
    await later.pass(10_000);
    expect([later.seen.notify, asks(later, "push-key")]).toEqual([[], 0]);
    expect(later.tip()).toContain(SAVED);
  });

  it("speaks of one order at a time: saved for one is not saved for the next", async () => {
    const two = [ID, "00000000-0000-4000-8000-000000000002"].map((id) => ({ id, at: START, body: { tableNumber: "4", items: [] } }));
    const p = phone(waiting, { push: true, permission: "granted", sent: two, notifyStatus: [200, 404, 404, 404, 404] });
    await p.pass(100);
    expect(JSON.parse(p.store.get(PUSHED)!)).toEqual([ID]);
    expect(p.tip()).toContain(KEEP_OPEN);
    expect(p.tip()).not.toContain("You'll get a notification");
  });

  it("plays the ring and says they are blocked when the guest refuses, or had refused before", async () => {
    for (const options of [{ answer: "denied" }, { permission: "denied" }]) {
      const p = phone(waiting, { push: true, ...options });
      await p.pass(10_000);
      expect(p.tip()).toContain(KEEP_OPEN);
      await p.notify();
      await p.pass(100);
      expect(p.tip()).toContain(BLOCKED);
      expect(p.tip()).not.toContain('data-notify="ring"');
      expect([Math.round(p.seen.tunes), p.seen.notify, asks(p, "push-key")]).toEqual([1, [], 0]);
      expect(p.push.asks).toBe(options.permission ? 0 : 1);
    }
  });

  it("keeps the button when the question was closed without an answer, and says only that the page rings", async () => {
    const p = phone(waiting, { push: true, answer: "default" });
    await p.pass(10_000);
    await p.notify();
    expect(p.tip()).toContain(KEEP_OPEN);
    expect(p.tip()).toContain('data-notify="ring"');
    expect([Math.round(p.seen.tunes), p.seen.notify]).toEqual([1, []]);
  });

  it("keeps today's ring words where the phone has no notifications, and never speaks of them", async () => {
    const p = phone(waiting, { iphone: true });
    await p.pass(10_000);
    expect(p.tip()).toContain(">Ring me when it's ready<");
    await p.notify();
    expect(Math.round(p.seen.tunes)).toBe(1);
    expect(p.tip()).toContain(KEEP_OPEN);
    expect(p.tip().replace(/<[^>]*>/g, "|")).not.toMatch(/notif/i);
    expect(p.tip()).not.toContain('data-notify="ring"');
  });

  it("speaks Arabic on an Arabic page", async () => {
    const p = phone(waiting, { push: true, lang: "ar" });
    await p.pass(10_000);
    expect(p.tip()).toContain("أشعرني عندما يجهز طلبي");
    await p.notify();
    await p.pass(100);
    expect(p.tip()).toContain("سيصلك إشعار حتى لو أغلقت الصفحة. وهذه الرنة إذا كانت الصفحة مفتوحة.");
    expect(p.tip()).toContain("اسمعها مرة أخرى");
    expect(p.seen.notify[0]).toMatchObject({ lang: "ar" });
  });

  it("tries again by itself after a failed key, a refused save or a worker that is not ready, then when the guest comes back", async () => {
    // the key is refused once, then the save once: each is tried again after a moment
    const p = phone(waiting, { push: true, permission: "granted", keyStatus: [503], notifyStatus: [429] });
    await p.pass(100);
    expect([p.seen.notify, p.tip().includes(KEEP_OPEN)]).toEqual([[], true]);
    await p.pass(20_000);
    expect([asks(p, "push-key"), p.seen.notify.length]).toEqual([3, 2]);
    expect(p.tip()).toContain(SAVED);
    // no worker: given up after four tries, never a loop, and tried again when the guest is back
    const q = phone(waiting, { push: true, permission: "granted", noWorker: true });
    await q.pass(5 * MIN);
    expect(q.tip()).toContain(KEEP_OPEN);
    q.options.noWorker = false;
    await q.pass(MIN);
    expect(q.seen.notify).toEqual([]);
    const r = phone(waiting, { push: true, permission: "granted", notifyStatus: [503, 503, 503, 503] });
    await r.pass(5 * MIN);
    expect(r.seen.notify).toHaveLength(4);
    await r.show(false); await r.show(true);
    await r.pass(100);
    expect(r.seen.notify).toHaveLength(5);
    expect(r.tip()).toContain(SAVED);
  });

  it("makes again a subscription made with another key, and keeps one made with the server's", async () => {
    const old = phone(waiting, { push: true, permission: "granted", oldKey: 9 });
    await old.pass(100);
    expect([old.push.unsubscribed, old.push.subscribed]).toEqual([1, 1]);
    expect(old.seen.notify[0]).toMatchObject({ sub: { endpoint: "https://fcm.googleapis.com/4" } });
    const same = phone(waiting, { push: true, permission: "granted", oldKey: 4 });
    await same.pass(100);
    expect([same.push.unsubscribed, same.push.subscribed, same.seen.notify.length]).toEqual([0, 0, 1]);
  });

  it("forgets what it saved once the permission is taken back", async () => {
    const p = phone(waiting, { push: true, permission: "granted" });
    await p.pass(100);
    p.notification.permission = "denied";
    await p.event("pageshow");
    expect(p.store.get(PUSHED)).toBe("[]");
    // no longer said; a tap tells why
    expect(p.tip()).toContain('data-notify="ring"');
    await p.notify();
    expect(p.tip()).toContain(BLOCKED);
  });
});

describe("a ready order nobody has seen", () => {
  const ready = (at: number): Reply => ({ state: "confirmed", made: 60_000, in: 15, ready: at + 1000 });
  const kept = [{ id: ID, at: START, made: START, ready: START, in: 15, body: { mode: "dine_in", tableNumber: "4", items: [] } }];

  it("takes the page to the cart once, after a moment, and is left there on later visits", async () => {
    const shared = browser();
    const p = phone(ready, { made: kept, sent: [], pager: true, browser: shared });
    expect(p.push.tabs).toBe(0);
    await p.pass(1000);
    expect(p.push.tabs).toBe(1);
    expect(JSON.parse(p.store.get(MADE)!)).toMatchObject([{ shown: 1 }]);
    p.kill();
    const later = phone(ready, { sent: [], pager: true, browser: shared });
    await later.pass(2 * MIN);
    expect(later.push.tabs).toBe(0);
  });

  it("goes when the café taps Ready while the guest is elsewhere on the page", async () => {
    const p = phone(usual, { pager: true });
    await p.pass(90_000); await p.tell(); await p.pass(14.5 * MIN);
    expect(p.push.tabs).toBe(0);
    await p.tell();
    await p.pass(1000);
    expect(p.push.tabs).toBe(1);
  });

  it("waits for an open window, the intro and the paper, and stays put when the guest taps first", async () => {
    const p = phone(ready, { made: kept, sent: [], pager: true });
    p.openDialog();
    await p.pass(5000);
    // taps inside the window, the closing one too, are not the guest going elsewhere
    await p.event("pointerdown");
    expect(p.push.tabs).toBe(0);
    await p.closeDialog();
    await p.pass(1000);
    expect(p.push.tabs).toBe(1);
    const intro = phone(ready, { made: kept, sent: [], pager: true });
    intro.page.documentElement.dataset.intro = "run";
    await intro.pass(6000);
    expect(intro.push.tabs).toBe(0);
    intro.page.documentElement.dataset.intro = "off";
    await intro.pass(1000);
    expect(intro.push.tabs).toBe(1);
    // pager-show.js never came: gone anyway, after 10 s
    const bare = phone(ready, { made: kept, sent: [] });
    await bare.pass(9000);
    expect(bare.push.tabs).toBe(0);
    await bare.pass(3000);
    expect(bare.push.tabs).toBe(1);
    const busy = phone(ready, { made: kept, sent: [], pager: true });
    await busy.pass(100);
    await busy.event("pointerdown");
    await busy.pass(2 * MIN);
    expect(busy.push.tabs).toBe(0);
  });

  it("goes again for a tapped notification, but not when the guest is on the cart or said I got it", async () => {
    const p = phone(ready, { push: true, made: kept, sent: [], pager: true });
    await p.pass(1000);
    p.options.cartOpen = false;
    await p.tapped();
    await p.pass(1000);
    expect(p.push.tabs).toBe(2);
    await p.tapped();
    await p.pass(1000);
    expect(p.push.tabs).toBe(2);
    p.options.cartOpen = false;
    p.card("Your order is ready")!.click("data-got");
    await p.tapped();
    await p.pass(1000);
    expect(p.push.tabs).toBe(2);
  });
});
