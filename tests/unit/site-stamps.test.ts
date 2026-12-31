// The guest's stamp count and a new stamp's film (stamps.js, owner Dec 22): the count carried by the order's status answer, when
// the server is read again, the stamps card under the empty cart, and when, how often and with what the film starts. Runs the
// file with a small stand-in DOM. Excludes the films themselves (browser checks) and the server's answer (phase1-loyalty-confirm).
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { siteCopy } from "../../workers/phase1-foundation/src/profile-ui/site/site-copy";

const read = (name: string) => readFileSync(new URL(`../../workers/phase1-foundation/public/profile-assets/site/${name}`, import.meta.url), "utf8");
const escapeLine = /globalThis\.SiteEscape = .*;/.exec(read("catalog-data.js"))?.[0] ?? "";
const settle = async () => { for (let turn = 0; turn < 4; turn += 1) await new Promise((resolve) => setImmediate(resolve)); };
const NOW = 40 * 864e5, MIN = 6e4, TOKEN = "S".repeat(43), CODE = "Q".repeat(44);
type Card = Record<string, unknown>;
const card = (stamps: number, over: Card = {}): Card => ({ state: "card", stamps, stampsNeeded: 5, rewardsReady: 0, rewardEn: "A free coffee", rewardAr: "قهوة مجانية", ...over });
const won = card(0, { rewardsReady: 1 });
type Film = { lang: string; stamps: number; goal: number; added: number; reward: string; qr: string; still?: boolean; name: string; logo: unknown; chest: () => Promise<unknown>; onClose: () => void };

function page(input: { lang?: "en" | "ar"; kept?: unknown; token?: string; open?: boolean; answers?: Array<{ status: number; body?: unknown }>; now?: number; loyalty?: boolean; intro?: string; hidden?: boolean; film?: boolean; hang?: boolean; accent?: string } = {}) {
  const lang = input.lang ?? "en";
  const store = new Map<string, string>();
  if (input.kept !== undefined) store.set("nextap:stamps:cafe", JSON.stringify(input.kept));
  if (input.token !== "") store.set("nextap:card:cafe", input.token ?? TOKEN);
  const requests: string[] = [], sent: unknown[] = [], timers: Array<{ ms: number; fn: () => void }> = [], films: Film[] = [], scripts: Array<{ src: string; onload: () => void; onerror: () => void }> = [];
  const answers = [...(input.answers ?? [])];
  const observers: Array<{ fn: () => void; target: unknown }> = [];
  const windowOn = new Map<string, Set<() => void>>();
  const on = (type: string, fn: () => void) => { if (!windowOn.has(type)) windowOn.set(type, new Set()); windowOn.get(type)!.add(fn); };
  const off = (type: string, fn: () => void) => { windowOn.get(type)?.delete(fn); };
  let empty = true, clock = input.now ?? NOW, counts = 0;
  const host = { id: "", innerHTML: "", isConnected: false, remove() { host.isConnected = false; }, click: (() => undefined) as (e: unknown) => void,
    addEventListener(_type: string, fn: (e: unknown) => void) { host.click = fn; } };
  const list = { querySelector: () => (empty ? {} : null), parentNode: { after: (node: typeof host) => { node.isConnected = true; } } };
  const cart = { inert: !input.open };
  const logo = { tag: "logo" };
  const root = { lang, dataset: (input.intro ? { intro: input.intro } : {}) as Record<string, string> };
  const document = { documentElement: root, hidden: Boolean(input.hidden), addEventListener: on, removeEventListener: off,
    createElement: (tag: string) => (tag === "script" ? {} : host), querySelector: (s: string) => (s === "img.site-hero-logo" ? logo : s === ".cf-overlay" ? context.receipt ?? null : s === ".pg-card .is-held" ? context.held ?? null : null),
    body: { append: (script: never) => { scripts.push(script); } },
    getElementById: (id: string) => ({ "cart-items": list, "page-cart": cart, "nextap-asset-map": { textContent: '{"/profile-assets/site/stamp-card.js":"/profile-assets/site/stamp-card.0123456789abcdef.js"}' } })[id] ?? null };
  const closed: number[] = [];
  const film = { play: (options: Film) => { const at = films.push(options) - 1; return { close: () => { if (!closed.includes(at)) { closed.push(at); options.onClose(); } } }; } };
  const context: Record<string, unknown> = { document, addEventListener: on, removeEventListener: off, performance: { timeOrigin: NOW - 5 * MIN, now: () => clock - NOW },
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) },
    MutationObserver: class { constructor(private fn: () => void) {} observe(target: unknown) { observers.push({ fn: this.fn, target }); } },
    setTimeout: (fn: () => void, ms: number) => { timers.push({ fn, ms }); },
    fetch: async (url: string, init: { method: string; body: string }) => { requests.push(url); sent.push(JSON.parse(init.body)); if (input.hang) return new Promise(() => undefined); const answer = answers.shift(); if (!answer) throw new Error("offline"); return { ok: answer.status === 200, status: answer.status, json: async () => answer.body }; },
    SitePhone: { showCount: () => { counts += 1; } },
    getComputedStyle: () => ({ getPropertyValue: () => ` ${input.accent ?? "#d7ad58"}` }),
    __nextapSiteData: { publicPageSlug: "cafe", settings: { business: { name: "Cafe Nile" } }, ...(input.loyalty === false ? {} : { loyalty: { line: null } }) } };
  if (input.film !== false) context.StampCard = film;
  createContext(context);
  runInContext(`Date.now = () => __now();`, Object.assign(context, { __now: () => clock }));
  context.SiteCopy = { t: (key: string, values?: Record<string, string | number>) => siteCopy(lang)(key, values) };
  runInContext(escapeLine, context);
  runInContext(read("stamps.js"), context);
  const stamps = context.SiteStamps as ((reply?: unknown, at?: number) => void) & { due: (kept: unknown, token: string, now: number) => boolean };
  return { stamps, store, requests, sent, closed, films, scripts, host, document, root, context, film, counts: () => counts,
    kept: () => JSON.parse(store.get("nextap:stamps:cafe") ?? "null") as Record<string, unknown> | null,
    text: () => host.innerHTML.replace(/<[^>]*>/g, "|").replace(/\s+/g, " ").replace(/\|+/g, "|"),
    // the card's places in order: 's' a stamp, 'n' the next one's thicker ring, '-' another empty ring, 'c' the chest
    places: () => [...host.innerHTML.matchAll(/<svg viewBox="0 0 40 40" width="100%">(.*?)<\/svg>/g)].map(([, inner]) => inner!.includes("stroke-dasharray") ? "s" : inner!.includes("M-5.4") ? "c" : inner!.includes('stroke-width="2.2"') ? "n" : "-").join(""),
    openCart: async (at?: number) => { if (at) clock = at; cart.inert = true; cart.inert = false; for (const o of observers) if (o.target === cart) o.fn(); await settle(); },
    setEmpty: (value: boolean) => { empty = value; },
    /** Leaves the page for another app and comes back at `at`. */
    comeBack: async (at: number) => { document.hidden = true; for (const fn of windowOn.get("visibilitychange") ?? []) fn(); clock = at; document.hidden = false; for (const fn of windowOn.get("visibilitychange") ?? []) fn(); await settle(); },
    /** Runs the page's timers of `ms` that are waiting. */
    after: async (ms: number) => { for (const timer of timers.splice(0)) if (timer.ms === ms) timer.fn(); else timers.push(timer); await settle(); },
    /** Taps Show my code; the button it hands back shows whether it is waiting. */
    tap: () => { const button = { disabled: false }; host.click({ target: { closest: (s: string) => (s === ".cart-code" ? button : null) } }); return button; } };
}
const keptCard = (value: Card, over: Card = {}) => ({ at: NOW - MIN, t: TOKEN.slice(-8), card: value, d: 0, ...over });

describe("who downloads this file", () => {
  it("is a phone that keeps a count or a card token, asked once by cart.js, and nobody else", () => {
    const lines = read("cart.js").split("\n");
    const line = ["const keepsCard = ", "window.SiteStamps?.()"].map((part) => lines.find((text) => text.includes(part))!).join("\n");
    for (const [keys, asked] of [[[], 0], [["nextap:stamps:cafe"], 1], [["nextap:card:cafe"], 1], [["nextap:stamps:cafe", "nextap:card:cafe"], 1], [["nextap:card:other"], 0]] as const) {
      let loads = 0;
      const context: Record<string, unknown> = { SITE_RAW: { publicPageSlug: "cafe" }, localStorage: { getItem: (key: string) => (keys as readonly string[]).includes(key) ? "kept" : null }, SiteStamps: () => { loads += 1; } };
      context.window = context;
      runInContext(line, createContext(context));
      expect(loads, keys.join()).toBe(asked);
    }
  });
});

describe("a new stamp's film", () => {
  it("plays at once for an order sent on this visit, showing the empty places left, with no request", async () => {
    const p = page({ kept: keptCard(card(2), { d: 3 }) });
    p.stamps({ state: "confirmed", card: card(3) }, NOW - MIN);
    await settle();
    expect(p.films).toHaveLength(1);
    expect(p.films[0]).toMatchObject({ lang: "en", stamps: 3, goal: 5, added: 1, reward: "A free coffee", qr: "", name: "Cafe Nile", logo: { tag: "logo" } });
    expect(p.kept()).toEqual({ at: NOW, t: TOKEN.slice(-8), card: card(3), d: 0 });
    expect(p.requests).toEqual([]);
    expect(p.counts()).toBeGreaterThan(0);
  });

  it("shows the full card, the chest and the one-time code when the stamp completes it", async () => {
    const p = page({ kept: keptCard(card(4)), lang: "ar" });
    p.stamps({ card: won, won: true, code: CODE }, NOW - MIN);
    await settle();
    expect(p.films[0]).toMatchObject({ lang: "ar", stamps: 5, goal: 5, added: 1, reward: "قهوة مجانية", qr: CODE });
    // the chest's file is asked for by the film, not before; the sounds come beside the film
    expect(p.scripts.map((script) => script.src)).toEqual(["/profile-assets/site/stamp-sound.js"]);
    void p.films[0]!.chest();
    expect(p.scripts[1]!.src).toBe("/profile-assets/site/last-stamp.js");
  });

  it("waits for the guest's next cart visit when the order was sent on an earlier one, then plays once", async () => {
    const p = page({ kept: keptCard(card(4)) });
    p.stamps({ card: won, won: true, code: CODE }, NOW - 60 * MIN);
    await settle();
    expect(p.films).toEqual([]);
    expect(p.kept()).toMatchObject({ news: { added: 1, won: true }, code: CODE });
    // the page is closed and opened again: the kept news is all that is left
    const later = page({ kept: p.kept(), now: NOW + 10 * MIN });
    later.stamps();
    await settle();
    expect(later.films).toEqual([]);
    await later.openCart();
    expect(later.films).toHaveLength(1);
    expect(later.films[0]).toMatchObject({ stamps: 5, qr: CODE });
    later.films[0]!.onClose();
    await later.openCart();
    const third = page({ kept: later.kept(), open: true, now: NOW + 11 * MIN });
    third.stamps();
    await settle();
    expect([later.films.length, third.films.length]).toEqual([1, 0]);
  });

  it("never plays twice for one stamp: the same answer again, two tabs, or the server's count after it", async () => {
    const p = page({ kept: keptCard(card(1)), answers: [{ status: 200, body: card(2) }] });
    p.stamps({ card: card(2) }, NOW - MIN);
    await settle();
    p.films[0]!.onClose();
    await settle();
    p.stamps({ card: card(2) }, NOW - MIN);
    await settle();
    await p.openCart(NOW + 2 * 864e5);
    expect(p.requests).toHaveLength(1);
    expect(p.films).toHaveLength(1);
  });

  it("does not open a second film over one still open; the second stamp shows on the next cart visit", async () => {
    const p = page({ kept: keptCard(card(1)) });
    p.stamps({ card: card(2) }, NOW - MIN);
    await settle();
    p.stamps({ card: card(3) }, NOW - MIN);
    await settle();
    expect(p.films).toHaveLength(1);
    expect(p.kept()!.news).toEqual({ added: 1, won: false });
    p.films[0]!.onClose();
    await settle();
    await p.openCart();
    expect(p.films.map((film) => film.stamps)).toEqual([2, 3]);
  });

  it("joins two stamps that were not shown yet into one film", async () => {
    const p = page({ kept: keptCard(card(1)) });
    p.stamps({ card: card(2) }, 1);
    p.stamps({ card: card(3) }, 1);
    await p.openCart();
    expect(p.films).toHaveLength(1);
    expect(p.films[0]).toMatchObject({ stamps: 3, added: 2 });
  });

  it("plays for a stamp the page heard of only from the server's count, without a code", async () => {
    const p = page({ kept: keptCard(card(4), { d: 3, at: NOW - 6 * MIN }), answers: [{ status: 200, body: won }] });
    p.stamps();
    await p.openCart();
    expect(p.films[0]).toMatchObject({ stamps: 5, added: 1, qr: "" });
  });

  it("plays for the first stamp of a new guest, and not for a guest whose older count this phone never kept", async () => {
    const first = page({ kept: { at: NOW - 6 * MIN, t: TOKEN.slice(-8), d: 3 }, answers: [{ status: 200, body: card(1) }], open: true });
    first.stamps();
    await settle();
    expect(first.films).toHaveLength(1);
    const old = page({ kept: { at: NOW - 6 * MIN, t: TOKEN.slice(-8), d: 3 }, answers: [{ status: 200, body: card(3) }], open: true });
    old.stamps();
    await settle();
    expect(old.films).toEqual([]);
    // but an order's own confirm is news whatever this phone kept
    const own = page({ kept: { at: NOW, t: TOKEN.slice(-8), d: 3 } });
    own.stamps({ card: card(3) }, NOW - MIN);
    await settle();
    expect(own.films[0]).toMatchObject({ stamps: 3, added: 1 });
  });

  it("waits until the page is in view and its intro is over", async () => {
    const p = page({ kept: keptCard(card(2)), intro: "on", hidden: true });
    p.stamps({ card: card(3) }, NOW - MIN);
    await settle();
    p.root.dataset.intro = "off";
    await p.after(400);
    expect(p.films).toEqual([]);
    p.document.hidden = false;
    await p.after(400);
    expect(p.films).toHaveLength(1);
  });

  it("waits while another film has the stage, looked at only once its own file is in", async () => {
    const p = page({ kept: keptCard(card(2)) });
    p.context.SiteStage = 1000;
    p.stamps({ card: card(3) }, NOW - MIN);
    await settle();
    await p.after(400);
    expect(p.films).toEqual([]);
    p.context.SiteStage = 0;
    await p.after(400);
    expect(p.films).toHaveLength(1);
    // a slow file: the order pager began to print while it was on its way
    const slow = page({ kept: keptCard(card(2)), film: false });
    slow.stamps({ card: card(3) }, NOW - MIN);
    await settle();
    slow.context.SiteStage = 1000;
    slow.context.StampCard = slow.film;
    (slow.scripts[0] as unknown as { onload: () => void }).onload();
    await settle();
    expect(slow.films).toEqual([]);
    slow.context.SiteStage = 0;
    await slow.after(400);
    expect(slow.films).toHaveLength(1);
  });

  it("lets the order pager print a confirmed order first, on the open cart", async () => {
    const p = page({ kept: keptCard(card(2)), open: true });
    p.context.held = {};   // the order's paper, not printed yet
    p.stamps({ card: card(3) }, NOW - MIN);
    await settle();
    await p.after(400);
    expect(p.films).toEqual([]);
    p.context.held = null;
    p.context.SiteStage = 1000;   // it prints
    await p.after(400);
    expect(p.films).toEqual([]);
    p.context.SiteStage = 0;
    await p.after(400);
    expect(p.films).toHaveLength(1);
  });

  it("is not lost when that print never starts, and does not wait for it on another tab of the site", async () => {
    const stuck = page({ kept: keptCard(card(2)), open: true });
    stuck.context.held = {};
    stuck.stamps({ card: card(3) }, NOW - MIN);
    await settle();
    for (let i = 0; i < 11; i += 1) await stuck.after(400);
    expect(stuck.films).toEqual([]);
    await stuck.after(400);
    expect(stuck.films).toHaveLength(1);
    const away = page({ kept: keptCard(card(2)) });   // the cart is not open: the paper prints only once it is
    away.context.held = {};
    away.stamps({ card: card(3) }, NOW - MIN);
    await settle();
    expect(away.films).toHaveLength(1);
  });

  it("waits until the guest's receipt is closed, never playing over it", async () => {
    const p = page({ kept: keptCard(card(2)) });
    p.context.receipt = {};   // staff confirmed while it is open
    p.stamps({ card: card(3) }, NOW - MIN);
    await settle();
    await p.after(400);
    expect(p.films).toEqual([]);
    p.context.receipt = null;
    await p.after(400);
    expect(p.films).toHaveLength(1);
  });

  it("downloads the film's file only for a new stamp, by its hashed name, and keeps the news when the download drops", async () => {
    const p = page({ kept: keptCard(card(2)), film: false });
    p.stamps();
    await p.openCart();
    expect(p.scripts).toEqual([]);
    p.stamps({ card: card(3) }, NOW - MIN);
    expect(p.scripts.map((script) => script.src)).toEqual(["/profile-assets/site/stamp-card.0123456789abcdef.js", "/profile-assets/site/stamp-sound.js"]);
    p.scripts[0]!.onerror();
    await settle();
    expect(p.kept()!.news).toEqual({ added: 1, won: false });
    await p.openCart();
    expect(p.scripts).toHaveLength(4);
    p.context.StampCard = p.film;
    p.scripts[2]!.onload();
    await settle();
    expect(p.films).toHaveLength(1);
    expect(p.kept()!.news).toBeUndefined();
  });

  it("drops a waiting film when the free item was given or the stamp was undone meanwhile", async () => {
    const p = page({ kept: keptCard(won, { at: NOW - 61 * MIN, news: undefined, code: CODE }), answers: [{ status: 200, body: card(0) }], open: true });
    p.stamps();
    await settle();
    expect(p.kept()).toEqual({ at: NOW, t: TOKEN.slice(-8), card: card(0), d: 0 });
    expect(p.films).toEqual([]);
  });
});

describe("the one-time code", () => {
  it("stays behind Show my code while the free item is ready, and opens the last picture", async () => {
    const p = page({ kept: keptCard(won, { code: CODE }) });
    p.stamps();
    expect(p.text()).toBe("|Your free item is ready|Show your code to the cashier to get it|A free coffee|Show my code|Your stamps|0 of 5|");
    p.tap();
    await settle();
    // the English page's own font: its body has none for the film to take (the Arabic one does)
    expect(p.films[0]).toMatchObject({ still: true, stamps: 5, qr: CODE, font: "Poppins,sans-serif" });
    const other = page({ kept: keptCard(won), lang: "ar" });
    other.stamps();
    expect(other.text()).toContain("هديتك جاهزة");
    expect(other.host.innerHTML).not.toContain("cart-code");
  });

  it("asks the server first on a tap, and opens the code when it still works", async () => {
    const p = page({ kept: keptCard(won, { code: CODE }), answers: [{ status: 200, body: { ...won, code: true } }] });
    p.stamps();
    const button = p.tap();
    expect([button.disabled, p.films.length]).toEqual([true, 0]);
    await settle();
    expect(p.sent).toEqual([{ token: TOKEN, code: CODE, gift: 1 }]);
    expect([button.disabled, p.films.length]).toEqual([false, 1]);
    expect(p.kept()).toEqual({ at: NOW, t: TOKEN.slice(-8), card: won, d: 0, code: CODE });
  });

  for (const [why, left, text] of [["staff undid the stamp", card(4), "|1 more stamp for a free coffee|4 of 5|"], ["it was used", card(0), "|5 more stamps for a free coffee|0 of 5|"],
    ["it was used and another free item is ready", won, "|Your free item is ready|Show your code to the cashier to get it|A free coffee|Your stamps|0 of 5|"]] as const) {
    it(`opens nothing when ${why}, and the page shows the count as it is now`, async () => {
      const p = page({ kept: keptCard(won, { code: CODE }), answers: [{ status: 200, body: { ...left, code: false } }] });
      p.stamps();
      p.tap();
      await settle();
      expect(p.films).toEqual([]);
      expect(p.text()).toBe(text);
      expect(p.kept()!.code).toBeUndefined();
    });
  }

  it("still opens when the read fails (offline) or has no answer after 4 s", async () => {
    const offline = page({ kept: keptCard(won, { code: CODE }) });
    offline.stamps();
    offline.tap();
    await settle();
    expect(offline.films[0]).toMatchObject({ still: true, qr: CODE });
    const slow = page({ kept: keptCard(won, { code: CODE }), hang: true });
    slow.stamps();
    const button = slow.tap();
    await settle();
    expect([slow.films.length, button.disabled]).toEqual([0, true]);
    await slow.after(4000);
    expect(slow.films[0]).toMatchObject({ still: true, qr: CODE });
    expect(button.disabled).toBe(false);
  });

  it("goes from the page on the next visit once it was used or undone, and no film celebrates it", async () => {
    // kept on an earlier visit, its film not shown yet
    const p = page({ kept: keptCard(won, { at: NOW - 60 * MIN, code: CODE, news: { added: 1, won: true } }), answers: [{ status: 200, body: { ...card(4), code: false } }], open: true });
    p.stamps();
    await settle();
    expect(p.requests).toHaveLength(1);
    expect(p.films).toEqual([]);
    expect(p.text()).toContain("1 more stamp");
    expect(p.kept()).toEqual({ at: NOW, t: TOKEN.slice(-8), card: card(4), d: 0 });
  });

  it("is checked at once when a page hears that the stamp was taken back", async () => {
    const p = page({ kept: keptCard(won, { code: CODE }), answers: [{ status: 200, body: { ...card(4), code: false } }] });
    p.stamps({});
    await settle();
    expect(p.requests).toHaveLength(1);
    expect(p.text()).toContain("1 more stamp");
  });

  it("leaves the screen when it stops working while the guest has it open: on coming back to the page, or when the page hears of it", async () => {
    const answers = [{ status: 200, body: { ...won, code: true } }, { status: 200, body: { ...won, code: true } }, { status: 200, body: { ...card(0), code: false } }];
    // the cart is not the page shown: the film of an order just confirmed can be over any of them
    const p = page({ kept: keptCard(card(4)), answers });
    p.stamps({ card: won, won: true, code: CODE }, NOW - MIN);
    await settle();
    expect(p.films).toHaveLength(1);
    await p.comeBack(NOW + MIN);
    await p.comeBack(NOW + 2 * MIN);
    expect([p.requests.length, p.closed.length]).toEqual([2, 0]);
    await p.comeBack(NOW + 3 * MIN);
    expect(p.closed).toEqual([0]);
    // with nothing on screen and the cart closed, coming back asks nothing
    await p.comeBack(NOW + 4 * MIN);
    expect(p.requests).toHaveLength(3);
    // an order's page that hears of the Undo passes the count as it was before (order-ready.js)
    const heard = page({ kept: keptCard(card(4)) });
    heard.stamps({ card: won, won: true, code: CODE }, NOW - MIN);
    await settle();
    heard.stamps({ card: card(4) }, 0);
    await settle();
    expect([heard.closed.length, heard.films.length, heard.requests.length]).toEqual([1, 1, 0]);
  });

  it("is not needed by a film: one with no code stays on screen until the guest closes it", async () => {
    for (const [before, after] of [[card(4), won], [card(1), card(2)]] as const) {
      const p = page({ kept: keptCard(before) });
      p.stamps({ card: after, won: after === won }, NOW - MIN);
      await settle();
      p.stamps();
      await p.comeBack(NOW + MIN);
      expect([p.films.length, p.closed.length]).toEqual([1, 0]);
    }
  });

  it("is checked on a phone that keeps only the code (staff typed the number), and a newer code that came meanwhile stays", async () => {
    const p = page({ token: "", kept: keptCard(won, { t: "", at: NOW - 60 * MIN, code: CODE }), answers: [{ status: 200, body: { state: "pending", code: false } }], open: true });
    p.stamps();
    await settle();
    expect(p.sent).toEqual([{ token: "", code: CODE, gift: 1 }]);
    expect(p.text()).toBe("");
    const newer = "N".repeat(44), two = page({ kept: keptCard(won, { code: CODE }), answers: [{ status: 200, body: { ...won, code: false } }] });
    two.stamps({});
    two.store.set("nextap:stamps:cafe", JSON.stringify(keptCard(won, { code: newer })));
    await settle();
    expect(two.kept()!.code).toBe(newer);
  });
});

describe("when the count is read from the server", () => {
  const { due } = page().stamps;
  it("once a day; five minutes after an order's last read; once a visit while a free item is ready; at once for another card", () => {
    const t = TOKEN.slice(-8), at = (minutes: number, over: Card = {}) => due({ at: NOW - minutes * MIN, t, card: card(1), d: 0, ...over }, TOKEN, NOW);
    expect([at(1440), at(1441)]).toEqual([false, true]);
    expect([at(5, { d: 3 }), at(6, { d: 3 })]).toEqual([false, true]);
    // this visit began 5 minutes ago (timeOrigin)
    expect([at(5, { card: won }), at(6, { card: won })]).toEqual([false, true]);
    expect(due({ t, card: card(1) }, TOKEN, NOW)).toBe(true);
    expect(at(1, { t: "another1" })).toBe(true);
    expect(due(null, TOKEN, NOW)).toBe(true);
  });

  it("only while the cart is open, at most three times after an order nobody stamped, then once a day", async () => {
    const p = page({ kept: keptCard(card(2), { d: 3 }), answers: Array.from({ length: 9 }, () => ({ status: 200, body: card(2) })) });
    p.stamps();
    await settle();
    expect(p.requests).toEqual([]);
    for (let minute = 1; minute <= 60; minute += 3) await p.openCart(NOW + minute * MIN);
    expect(p.requests).toEqual(["/api/loyalty/card/cafe", "/api/loyalty/card/cafe", "/api/loyalty/card/cafe"]);
    expect(p.films).toEqual([]);
  });

  it("not at all after the status answer brought the stamp (before: up to three reads an order)", async () => {
    const p = page({ kept: keptCard(card(2), { d: 3 }) });
    p.stamps({ card: card(3) }, NOW - MIN);
    await settle();
    for (let minute = 1; minute <= 60; minute += 3) await p.openCart(NOW + minute * MIN);
    expect(p.requests).toEqual([]);
  });

  it("once each time the guest comes back while a free item is ready, however often the cart opens; a guest without one asks nothing", async () => {
    const body = { ...won, code: true }, p = page({ kept: keptCard(won, { code: CODE }), answers: [{ status: 200, body }, { status: 200, body }], open: true });
    p.stamps();
    for (let minute = 1; minute < 200; minute += 20) await p.openCart(NOW + minute * MIN);
    expect(p.requests).toHaveLength(0);
    await p.comeBack(NOW + 200 * MIN);
    await p.openCart(NOW + 201 * MIN);
    expect(p.requests).toHaveLength(1);
    await p.comeBack(NOW + 210 * MIN);
    expect(p.requests).toHaveLength(2);
    const none = page({ kept: keptCard(card(3)), open: true });
    none.stamps();
    for (let minute = 1; minute < 200; minute += 20) await none.comeBack(NOW + minute * MIN);
    expect(none.requests).toEqual([]);
  });

  it("asks nothing without a card token, and forgets a card the shop no longer knows", async () => {
    const none = page({ token: "", kept: {}, open: true });
    none.stamps();
    await settle();
    expect(none.requests).toEqual([]);
    const gone = page({ kept: keptCard(card(2), { at: 0 }), answers: [{ status: 404 }], open: true });
    gone.stamps();
    await settle();
    expect([...gone.store.values()]).toEqual(["", ""]);
    await gone.openCart(NOW + 3 * 864e5);
    expect(gone.requests).toHaveLength(1);
    expect(gone.text()).toBe("");
  });
});

describe("the stamps card under the empty cart", () => {
  const shown = (value: Card, lang: "en" | "ar" = "en") => { const p = page({ kept: keptCard(value), lang }); p.stamps(); return p; };
  it("says how many are left to the reward by name, with one place per stamp of the goal: had, next, empty, and the chest last", () => {
    const p = shown(card(3, { stampsNeeded: 8 }));
    expect(p.text()).toBe("|5 more stamps for a free coffee|3 of 8|");
    expect(p.places()).toBe("sssn---c");
    expect(shown(card(4)).places()).toBe("ssssc");
    expect(shown(card(1, { stampsNeeded: 2 })).places()).toBe("sc");
    expect(shown(card(4)).text()).toContain("|1 more stamp for a free coffee|");
  });

  it("lays the places out in one row up to 6, in fives up to 10, then in sevens, hidden from readers", () => {
    for (const [of, columns] of [[2, 2], [6, 6], [7, 5], [10, 5], [11, 7], [20, 7]] as const) {
      const html = shown(card(1, { stampsNeeded: of })).host.innerHTML;
      expect(html, String(of)).toContain(`<div aria-hidden="true" style="grid-template-columns:repeat(${columns},`);
    }
  });

  it("turns the empty places' gold toward the primary only when the accent is too pale to see on the card", () => {
    const share = (accent: string) => {
      const p = page({ kept: keptCard(card(1)), accent });
      p.stamps();
      return Number(/var\(--primary\) ([\d.]+)%,color-mix\(in srgb,var\(--accent\) 80%/.exec(p.host.innerHTML)![1]);
    };
    expect(share("#d7ad58")).toBeLessThan(5);
    expect(share("#c8915a")).toBe(0);
    expect(share("#d9ff3a")).toBeGreaterThan(30);
  });

  it("counts in Arabic: one, two, three to ten, eleven and more", () => {
    const left = (stamps: number, stampsNeeded = 8) => shown(card(stamps, { stampsNeeded }), "ar").text().split("|")[1];
    expect(left(7)).toBe("باقي لك ختم واحد للحصول على قهوة مجانية");
    expect(left(6)).toBe("باقي لك ختمان للحصول على قهوة مجانية");
    expect(left(5)).toBe("باقي لك 3 أختام للحصول على قهوة مجانية");
    expect(left(0, 10)).toBe("باقي لك 10 أختام للحصول على قهوة مجانية");
    expect(left(0, 11)).toBe("باقي لك 11 ختمًا للحصول على قهوة مجانية");
  });

  it("says a ready reward and how to claim it instead, and keeps the count toward the next one when there is one", () => {
    expect(shown(won).text()).toBe("|Your free item is ready|Show your code to the cashier to get it|A free coffee|Your stamps|0 of 5|");
    expect(shown(won).places()).toBe("n---c");
    expect(shown(card(2, { rewardsReady: 1 })).text()).toContain("|2 of 5|");
    expect(shown(won, "ar").text()).toBe("|هديتك جاهزة|اعرض الكود للكاشير لتحصل عليها|قهوة مجانية|أختامك|0 من 5|");
  });

  it("says to show the code only where this browser has one: without it the claim line is hidden from the first paint", () => {
    for (const [lang, words] of [["en", "Show your code to the cashier to get it"], ["ar", "اعرض الكود للكاشير لتحصل عليها"]] as const) {
      const mine = page({ kept: keptCard(won, { code: CODE }), lang });
      mine.stamps();
      expect(mine.host.innerHTML).toContain(`<p class="cart-desc">${words}</p>`);
      // stamps.js alone does it: gift-help.js may not have loaded yet
      expect(shown(won, lang).host.innerHTML).toContain(`<p class="cart-desc" hidden>${words}</p>`);
    }
  });

  it("uses the other language's reward name, or a plain word, when one is missing", () => {
    expect(shown(card(3, { rewardEn: "" })).text()).toContain("2 more stamps for قهوة مجانية");
    expect(shown(card(3, { rewardEn: "", rewardAr: "" })).text()).toContain("2 more stamps for your free item");
    expect(shown(card(3, { rewardEn: "", rewardAr: "" }), "ar").text()).toContain("للحصول على هديتك");
    expect(shown(card(3, { rewardEn: "BLT sandwich" })).text()).toContain("for BLT sandwich");
    expect(shown(card(3, { rewardEn: "<img onerror=x>" })).host.innerHTML).toContain("&lt;img onerror=x&gt;");
  });

  // no layout runs here: the two rules are read from site.css (the card was looked at in a browser at 320 and 390 px, EN and AR)
  it("keeps the count on one line beside a long reward, which wraps instead", () => {
    const css = read("site.css");
    expect(css).toContain("#cart-stamps .cart-line .cart-desc { flex: none; white-space: nowrap; }");
    expect(css).toContain("#cart-stamps .cart-line .cart-card-title { overflow-wrap: anywhere; }");
    expect(shown(card(3)).host.innerHTML).toMatch(/<div class="cart-line"><p class="cart-card-title">[^<]+<\/p><p class="cart-desc" dir="auto">3 of 5<\/p><\/div>/);
  });

  it("shows nothing with loyalty off, no count yet, a pending card, or items in the cart", () => {
    const off = page({ kept: keptCard(card(3)), loyalty: false });
    off.stamps();
    expect(off.text()).toBe("");
    for (const kept of [{ d: 3 }, keptCard({ state: "pending" }), "text"]) { const p = page({ kept }); p.stamps(); expect(p.text()).toBe(""); }
    const full = page({ kept: keptCard(card(3)) });
    full.setEmpty(false);
    full.stamps();
    expect(full.host.isConnected).toBe(false);
  });
});
