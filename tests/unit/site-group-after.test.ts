import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

// A friend's own phone waiting for its stamp (group-after.js), as group-cart.js starts it, on a clock the test moves, with a stand-in
// page and connection. How the window looks and moves is the browser tests' (tests/e2e/journey-j11-friends-stamps.spec.ts); the server's
// side is tests/integration/phase1-order-book-runtime.test.ts.
const site = (name: string) => readFileSync(new URL(`../../workers/phase1-foundation/public/profile-assets/site/${name}`, import.meta.url), "utf8");
const source = site("group-after.js");
const GROUP = "nextap:group:page-1", CARD = "nextap:card:cafe", STAMPS = "nextap:stamps:cafe";
const START = Date.parse("2026-12-27T12:00:00Z"), MIN = 60_000;
const code = (n: number) => `0a1b2c3${n}${START}`;
type Wait = { at: number; ids: string[] };
type Kept = { at: number; ids: string[]; members: unknown[]; wait?: Wait };

class Socket {
  readyState = 1; sent: string[] = []; onmessage?: (event: { data: string }) => void; onclose?: () => void;
  constructor(readonly url: string, readonly codes: string[], private readonly page: { now(): number; answers: boolean }) {}
  send(text: string) { this.sent.push(text); if (text === "ping" && this.page.answers) this.onmessage?.({ data: "pong" }); }
  close() { this.readyState = 3; }
  /** The server, or the network, ends it. */
  drop() { this.readyState = 3; this.onclose?.(); }
}

function phone({ store = new Map<string, string>(), lang = "en", iphone = false, cartOpen = true, answers = true, own = undefined as { news: boolean } | undefined, slug = "cafe" as string | null, start = START } = {}) {
  let now = start, seq = 0;
  const net = { answers, now: () => now };
  const sockets: Socket[] = [], shown: { html: string; title: string }[] = [], films: number[] = [];
  let used = 0;
  let timers: { id: number; at: number; every?: number; run: () => void }[] = [];
  const handlers: Record<string, (() => void)[]> = {};
  const listen = (type: string, run: () => void) => { (handlers[type] ??= []).push(run); };
  const fire = (type: string) => { for (const run of handlers[type] ?? []) run(); };
  const read = <T,>(key: string) => (store.has(key) ? JSON.parse(store.get(key)!) as T : null);
  const document = { hidden: false, documentElement: { lang, dataset: {} as Record<string, string> }, box: null as null | { given: boolean }, overlay: false,
    addEventListener: listen, getElementById: (id: string) => (id === "page-cart" ? { inert: !cartOpen } : null),
    querySelector: (selector: string): unknown => selector === ".cf-overlay" ? (document.overlay ? {} : null)
      : selector === ".gc[open]" ? document.box && { querySelector: () => (document.box!.given ? {} : null) }
      : selector === '.gc[open] [data-gc="close"]' ? document.box && { click: () => { document.box = null; } } : null };
  class PageDate extends Date { static override now() { return now; } }
  const context = createContext({ document, location: { origin: "https://cafe.test" }, navigator: { userAgent: iphone ? "iPhone" : "Android", maxTouchPoints: 5 }, performance: { now: () => now - START },
    addEventListener: listen, matchMedia: () => ({ matches: true }), Date: PageDate, JSON, Promise, Math, Object, Array, Number,
    setTimeout: (run: () => void, ms: number) => { timers.push({ id: ++seq, at: now + ms, run }); return seq; },
    setInterval: (run: () => void, ms: number) => { timers.push({ id: ++seq, at: now + ms, every: ms, run }); return seq; },
    clearInterval: (id: number) => { timers = timers.filter((timer) => timer.id !== id); },
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) },
    __nextapSiteData: { catalog: { pageId: "page-1" }, ...(slug ? { publicPageSlug: slug } : {}) },
    WebSocket: function (url: string, codes: string[]) { const one = new Socket(url, [...codes], net); sockets.push(one); return one; },
    // stamps.js: {} reads this phone's own card from the server (news: its count went up); no argument opens what waits
    SiteStamps: async (reply?: unknown) => { if (reply) { if (own?.news) store.set(STAMPS, JSON.stringify({ news: { added: 1 } })); } else films.push(now); } });
  (context as { window?: unknown }).window = context;
  runInContext(source, context);
  const after = (context as unknown as { SiteGroupAfter: { wait(id: string | undefined, open: (html?: string, title?: string) => void): void } }).SiteGroupAfter;
  const wait = (id?: string) => after.wait(id, (html, title) => { used += 1; if (html) shown.push({ html, title: title ?? "" }); });
  const settle = async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); };
  /** Moves the clock and runs what falls due on the way. */
  const pass = async (ms: number) => {
    for (const end = now + ms; ;) {
      const next = timers.filter((timer) => timer.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) { now = end; break; }
      now = Math.max(now, next.at);
      if (next.every) next.at += next.every; else timers = timers.filter((timer) => timer !== next);
      next.run();
      await settle();
    }
    await settle();
  };
  const hide = () => { document.hidden = true; fire("visibilitychange"); }, back = () => { document.hidden = false; fire("visibilitychange"); };
  const stamped = async (socket = sockets.at(-1)!) => { socket.onmessage?.({ data: "stamped" }); socket.drop(); await settle(); };
  return { store, sockets, shown, films, document, net, wait, pass, hide, back, fire, stamped, used: () => used, kept: () => read<Kept>(GROUP), stamps: () => read<Record<string, unknown>>(STAMPS), open: () => sockets.filter((one) => one.readyState === 1).length };
}

describe("a friend's phone waiting for its stamp", () => {
  it("asks the page's own address with the code's id alone, and says the stamp is in, in the page's language", async () => {
    for (const [lang, title, ask] of [["en", "You got your stamp", "To know how many you have, ask the cashier."], ["ar", "حصلت على ختمك", "لمعرفة عدد أختامك، اسأل الكاشير."]] as const) {
      const page = phone({ lang });
      page.wait(code(1));
      expect(page.sockets.map((one) => [one.url, one.codes])).toEqual([["wss://cafe.test/api/pager/cafe/friend", [code(1)]]]);
      expect(page.kept()!.wait).toEqual({ at: START, ids: [code(1)] });
      await page.stamped();
      expect(page.shown).toEqual([{ title, html: expect.stringContaining(ask) as string }]);
      expect(page.shown[0]!.html).toContain('role="status"');
      // heard once: nothing is kept, nothing waits, and nothing of this loads on the next visit
      expect([page.store.has(GROUP), page.open(), page.films]).toEqual([false, 0, []]);
      await page.pass(10 * MIN);
      page.back();
      expect(page.sockets).toHaveLength(1);
    }
  });

  it("fills this phone's own card with its film, where it keeps one and the count went up", async () => {
    const store = () => new Map([[CARD, "token"]]);
    const film = phone({ store: store(), own: { news: true } });
    film.document.box = { given: true };
    film.wait(code(1));
    await film.stamped();
    expect([film.films.length, film.shown, film.document.box, film.used()]).toEqual([1, [], null, 1]);
    // the cart is not on screen: the film waits for it, as after any order, and the window says where
    const away = phone({ store: store(), own: { news: true }, cartOpen: false });
    away.wait(code(1));
    await away.stamped();
    expect([away.films, away.shown[0]!.html.includes("Open your cart to see your stamps.")]).toEqual([[], true]);
    // the card kept here is another number's: its count did not move, and the stamp is still in
    const other = phone({ store: store(), own: { news: false } });
    other.wait(code(1));
    await other.stamped();
    expect([other.films, other.shown[0]!.html.includes("ask the cashier")]).toEqual([[], true]);
  });

  it("goes on after a reload or an emptied cart for an hour, and then stops asking", async () => {
    const first = phone();
    first.wait(code(1));
    const second = phone({ store: first.store, start: START + 59 * MIN });
    second.wait();
    expect(second.sockets.map((one) => one.codes)).toEqual([[code(1)]]);
    await second.pass(2 * MIN + 75_000);
    expect([second.open(), second.store.has(GROUP)]).toEqual([0, false]);
    const third = phone({ store: new Map(first.store), start: START + 61 * MIN });
    third.wait();
    expect(third.sockets).toEqual([]);
  });

  it("waits for the last three codes, the newest first, and keeps the friends this phone collected itself", () => {
    const store = new Map([[GROUP, JSON.stringify({ at: START, ids: ["x"], members: [{ id: "f", name: "Ali", phone: "1" }] })]]);
    const page = phone({ store });
    for (const n of [1, 2, 3, 2, 4]) page.wait(code(n));
    expect(page.sockets.at(-1)!.codes).toEqual([code(4), code(2), code(3)]);
    expect([page.open(), page.kept()!.members]).toEqual([1, [{ id: "f", name: "Ali", phone: "1" }]]);
  });

  it("keeps the friends this phone collected when its stamp comes, and its wait when it sends an order of its own", async () => {
    const store = new Map([[GROUP, JSON.stringify({ at: START, ids: ["x"], members: [{ id: "f" }] })]]);
    const page = phone({ store });
    page.wait(code(1));
    await page.stamped();
    expect(page.kept()).toEqual({ at: START, ids: ["x"], members: [{ id: "f" }] });
    const own = phone();
    own.wait(code(1));
    own.store.delete(GROUP);   // group-cart.js done(): this phone's own order went
    own.hide();
    expect(own.kept()!.wait!.ids).toEqual([code(1)]);
  });

  it("closes on an iPhone as it is locked and opens again on return; an Android keeps its connection", () => {
    const iphone = phone({ iphone: true });
    iphone.wait(code(1));
    iphone.hide();
    expect(iphone.open()).toBe(0);
    iphone.back();
    expect([iphone.open(), iphone.sockets.length]).toEqual([1, 2]);
    const android = phone();
    android.wait(code(1));
    android.hide();
    android.back();
    expect([android.open(), android.sockets.length]).toEqual([1, 1]);
  });

  it("opens again after a drop, a silent network and coming back online, a few times and no more", async () => {
    const page = phone();
    page.wait(code(1));
    await page.pass(75_000);
    expect(page.sockets[0]!.sent).toEqual(["ping"]);
    page.net.answers = false;   // the network goes without a word: the unanswered ping gives it away
    await page.pass(150_000);
    expect(page.sockets.length).toBe(2);
    page.net.answers = true;
    for (let i = 0; i < 8; i += 1) { page.sockets.at(-1)!.drop(); await page.pass(12_000); }
    expect([page.sockets.length, page.open()]).toEqual([5, 0]);
    page.fire("online");
    expect(page.open()).toBe(1);
  });

  it("tries twice where no connection can be had (switched off, too many, an older server), until the guest comes back", async () => {
    const page = phone();
    page.wait(code(1));
    for (let i = 0; i < 4; i += 1) { page.sockets.at(-1)!.drop(); await page.pass(30_000); }
    expect(page.sockets).toHaveLength(2);
    page.hide(); page.back();
    expect(page.sockets).toHaveLength(3);
  });

  it("never covers what the guest is doing: it waits for the page, the intro, a receipt and the camera", async () => {
    const page = phone();
    page.wait(code(1));
    page.document.hidden = true; page.document.documentElement.dataset.intro = "run"; page.document.overlay = true; page.document.box = { given: false };
    await page.stamped();
    for (const clear of [() => { page.document.hidden = false; }, () => { page.document.documentElement.dataset.intro = "off"; }, () => { page.document.overlay = false; }]) {
      await page.pass(2_000);
      expect(page.shown).toEqual([]);
      clear();
    }
    await page.pass(2_000);
    expect(page.shown).toEqual([]);   // the camera is still open
    // not seen yet: a page closed now still has its wait, and hears again on the next visit
    expect(page.kept()!.wait!.ids).toEqual([code(1)]);
    page.document.box = null;
    await page.pass(2_000);
    expect(page.shown).toHaveLength(1);
  });

  it("asks for the count sooner should no word come, on a phone that keeps one, and does nothing on a page with no address", () => {
    const page = phone({ store: new Map([[STAMPS, JSON.stringify({ at: 1, t: "x", card: { stamps: 1 }, d: 0 })]]) });
    page.wait(code(1));
    expect(page.stamps()).toEqual({ at: 1, t: "x", card: { stamps: 1 }, d: 3 });
    const bare = phone({ slug: null });
    bare.wait(code(1));
    expect([bare.sockets, bare.store.size]).toEqual([[], 0]);
  });
});
