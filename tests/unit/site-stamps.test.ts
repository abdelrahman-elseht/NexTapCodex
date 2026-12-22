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

function page(input: { lang?: "en" | "ar"; kept?: unknown; token?: string; open?: boolean; answers?: Array<{ status: number; body?: unknown }>; now?: number; loyalty?: boolean; intro?: string; hidden?: boolean; film?: boolean } = {}) {
  const lang = input.lang ?? "en";
  const store = new Map<string, string>();
  if (input.kept !== undefined) store.set("nextap:stamps:cafe", JSON.stringify(input.kept));
  if (input.token !== "") store.set("nextap:card:cafe", input.token ?? TOKEN);
  const requests: string[] = [], films: Film[] = [], scripts: Array<{ src: string; onload: () => void; onerror: () => void }> = [];
  const answers = [...(input.answers ?? [])];
  const observers: Array<{ fn: () => void; target: unknown }> = [];
  const windowOn = new Map<string, Set<() => void>>();
  const on = (type: string, fn: () => void) => { if (!windowOn.has(type)) windowOn.set(type, new Set()); windowOn.get(type)!.add(fn); };
  const off = (type: string, fn: () => void) => { windowOn.get(type)?.delete(fn); };
  let empty = true, clock = input.now ?? NOW, counts = 0;
  const host = { id: "", innerHTML: "", style: {} as Record<string, string>, parentNode: null as unknown, click: (() => undefined) as (e: unknown) => void,
    addEventListener(_type: string, fn: (e: unknown) => void) { host.click = fn; } };
  const list = { querySelector: () => (empty ? {} : null), append: (node: typeof host) => { node.parentNode = list; } };
  const cart = { inert: !input.open };
  const logo = { tag: "logo" };
  const root = { lang, dataset: (input.intro ? { intro: input.intro } : {}) as Record<string, string> };
  const document = { documentElement: root, visibilityState: input.hidden ? "hidden" : "visible", addEventListener: on, removeEventListener: off,
    createElement: (tag: string) => (tag === "script" ? {} : host), querySelector: (s: string) => (s === "img.site-hero-logo" ? logo : null),
    body: { append: (script: never) => { scripts.push(script); } },
    getElementById: (id: string) => ({ "cart-items": list, "page-cart": cart, "nextap-asset-map": { textContent: '{"/profile-assets/site/stamp-card.js":"/profile-assets/site/stamp-card.0123456789abcdef.js"}' } })[id] ?? null };
  const film = { play: (options: Film) => { films.push(options); } };
  const context: Record<string, unknown> = { document, addEventListener: on, removeEventListener: off, performance: { timeOrigin: NOW - 5 * MIN },
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) },
    MutationObserver: class { constructor(private fn: () => void) {} observe(target: unknown) { observers.push({ fn: this.fn, target }); } },
    fetch: async (url: string) => { requests.push(url); const answer = answers.shift(); if (!answer) throw new Error("offline"); return { ok: answer.status === 200, status: answer.status, json: async () => answer.body }; },
    SitePhone: { showCount: () => { counts += 1; } },
    __nextapSiteData: { publicPageSlug: "cafe", settings: { business: { name: "Cafe Nile" } }, ...(input.loyalty === false ? {} : { loyalty: { line: null } }) } };
  if (input.film !== false) context.StampCard = film;
  createContext(context);
  runInContext(`Date.now = () => __now();`, Object.assign(context, { __now: () => clock }));
  context.SiteCopy = { t: (key: string, values?: Record<string, string | number>) => siteCopy(lang)(key, values) };
  runInContext(escapeLine, context);
  runInContext(read("stamps.js"), context);
  const stamps = context.SiteStamps as ((reply?: unknown, at?: number) => void) & { due: (kept: unknown, token: string, now: number) => boolean };
  return { stamps, store, requests, films, scripts, host, document, root, context, film, counts: () => counts,
    kept: () => JSON.parse(store.get("nextap:stamps:cafe") ?? "null") as Record<string, unknown> | null,
    text: () => host.innerHTML.replace(/<[^>]*>/g, "|").replace(/\s+/g, " ").replace(/\|+/g, "|"),
    dots: () => ({ all: (host.innerHTML.match(/<i /g) ?? []).length, full: (host.innerHTML.match(/<i [^>]*background/g) ?? []).length }),
    fire: (type: string) => { for (const fn of [...(windowOn.get(type) ?? [])]) fn(); },
    openCart: async (at?: number) => { if (at) clock = at; cart.inert = true; cart.inert = false; for (const o of observers) if (o.target === cart) o.fn(); await settle(); },
    setEmpty: (value: boolean) => { empty = value; },
    tap: () => host.click({ target: { closest: (s: string) => (s === ".cart-code" ? {} : null) } }) };
}
const keptCard = (value: Card, over: Card = {}) => ({ at: NOW - MIN, t: TOKEN.slice(-8), card: value, d: 0, ...over });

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
    // the chest's file is asked for by the film, not before
    expect(p.scripts).toEqual([]);
    void p.films[0]!.chest();
    expect(p.scripts[0]!.src).toBe("/profile-assets/site/last-stamp.js");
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
    p.fire("nextap:intro");
    await settle();
    expect(p.films).toEqual([]);
    p.document.visibilityState = "visible";
    p.fire("visibilitychange");
    await settle();
    expect(p.films).toHaveLength(1);
  });

  it("downloads the film's file only for a new stamp, by its hashed name, and keeps the news when the download drops", async () => {
    const p = page({ kept: keptCard(card(2)), film: false });
    p.stamps();
    await p.openCart();
    expect(p.scripts).toEqual([]);
    p.stamps({ card: card(3) }, NOW - MIN);
    expect(p.scripts.map((script) => script.src)).toEqual(["/profile-assets/site/stamp-card.0123456789abcdef.js"]);
    p.scripts[0]!.onerror();
    await settle();
    expect(p.kept()!.news).toEqual({ added: 1, won: false });
    await p.openCart();
    expect(p.scripts).toHaveLength(2);
    p.context.StampCard = p.film;
    p.scripts[1]!.onload();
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
    expect(p.text()).toBe("|Your free item is ready: A free coffee|Tell the cashier your number to get it|Show my code|");
    p.tap();
    await settle();
    expect(p.films[0]).toMatchObject({ still: true, stamps: 5, qr: CODE });
    expect(page({ kept: keptCard(won) }).text()).not.toContain("Show my code");
  });
});

describe("when the count is read from the server", () => {
  const { due } = page().stamps;
  it("once a day; five minutes after an order's last read; once an hour while a free item is ready; at once for another card", () => {
    const t = TOKEN.slice(-8), at = (minutes: number, over: Card = {}) => due({ at: NOW - minutes * MIN, t, card: card(1), d: 0, ...over }, TOKEN, NOW);
    expect([at(1439), at(1440)]).toEqual([false, true]);
    expect([at(4, { d: 3 }), at(5, { d: 3 })]).toEqual([false, true]);
    expect([at(59, { card: won }), at(60, { card: won })]).toEqual([false, true]);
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

  it("asks nothing without a card token, and forgets a card the shop no longer knows", async () => {
    const none = page({ token: "", kept: {}, open: true });
    none.stamps();
    await settle();
    expect(none.requests).toEqual([]);
    const gone = page({ kept: keptCard(card(2), { at: 0 }), answers: [{ status: 404 }], open: true });
    gone.stamps();
    await settle();
    expect(gone.store.size).toBe(0);
    expect(gone.text()).toBe("");
  });
});

describe("the stamps card under the empty cart", () => {
  const shown = (value: Card, lang: "en" | "ar" = "en") => { const p = page({ kept: keptCard(value), lang }); p.stamps(); return p; };
  it("says how many are left to the reward by name, with one dot per stamp", () => {
    const p = shown(card(3, { stampsNeeded: 8 }));
    expect(p.text()).toBe("|5 more stamps for a free coffee|Stamps: 3 of 8|");
    expect(p.dots()).toEqual({ all: 8, full: 3 });
    expect(shown(card(4)).text()).toContain("|1 more stamp for a free coffee|");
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
    expect(shown(won).text()).toBe("|Your free item is ready: A free coffee|Tell the cashier your number to get it|");
    expect(shown(won).dots().all).toBe(0);
    expect(shown(card(2, { rewardsReady: 1 })).text()).toContain("|Stamps: 2 of 5|");
    expect(shown(won, "ar").text()).toBe("|هديتك جاهزة: قهوة مجانية|قل رقمك للكاشير لتحصل عليها|");
  });

  it("uses the other language's reward name, or a plain word, when one is missing", () => {
    expect(shown(card(3, { rewardEn: "" })).text()).toContain("2 more stamps for قهوة مجانية");
    expect(shown(card(3, { rewardEn: "", rewardAr: "" })).text()).toContain("2 more stamps for your free item");
    expect(shown(card(3, { rewardEn: "", rewardAr: "" }), "ar").text()).toContain("للحصول على هديتك");
    expect(shown(card(3, { rewardEn: "BLT sandwich" })).text()).toContain("for BLT sandwich");
    expect(shown(card(3, { rewardEn: "<img onerror=x>" })).host.innerHTML).toContain("&lt;img onerror=x&gt;");
  });

  it("shows nothing with loyalty off, no count yet, a pending card, or items in the cart", () => {
    const off = page({ kept: keptCard(card(3)), loyalty: false });
    off.stamps();
    expect(off.text()).toBe("");
    for (const kept of [{ d: 3 }, keptCard({ state: "pending" }), "text"]) { const p = page({ kept }); p.stamps(); expect(p.text()).toBe(""); }
    const full = page({ kept: keptCard(card(3)) });
    full.setEmpty(false);
    full.stamps();
    expect(full.host.parentNode).toBeNull();
  });
});
