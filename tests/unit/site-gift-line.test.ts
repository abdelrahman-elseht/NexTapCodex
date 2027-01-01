// The loyalty gift's line in the guest's cart (gift-line.js, owner Dec 28): what it says in each state, what a tap does, that the cart is
// priced with the gift only once the guest chose it, and that the order carries its code only while the gift is on the bill. Runs it with the
// page's own prices (cart-order.js, gift.js) in a vm context. Excludes those prices (gift-pricing.test.ts), the count and its code (site-stamps.test.ts), the
// server's one use (phase1-loyalty-gift.test.ts) and how it looks (browser checks).
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

const site = new URL("../../workers/phase1-foundation/public/profile-assets/site/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, site), "utf8");
const escapeLine = /globalThis\.SiteEscape = .*;/.exec(read("catalog-data.js"))?.[0] ?? "";
const CODE = "C".repeat(44), NEXT = "D".repeat(44);
type Line = { productId: string; priceMinor: number; qty: number };
const latte: Line = { productId: "latte", priceMinor: 5000, qty: 1 }, cake: Line = { productId: "cake", priceMinor: 8000, qty: 1 };
const FREE_LATTE = { deal: { id: "gift", kind: "buy_get", productIds: ["latte"], buy: 0, get: 1 } };
const kept = (gift: unknown = FREE_LATTE, card: object = {}, code = CODE) => ({ code, card: { state: "card", stamps: 0, stampsNeeded: 3, rewardsReady: 1, rewardEn: "A free latte", rewardAr: "لاتيه مجاني", gift, ...card } });
type Sums = { totalMinor: number; deals: Array<{ kind: string; name: string; minor: number }> };
type GiftLine = ((reason?: string) => void) & { amounts: (lines: Line[], charges: object, mode: string, now: Date) => Sums; body: () => { gift: string } | undefined; share: (turn?: number, full?: boolean, slot?: object) => { code?: string } };

function page(input: { stamps?: unknown; lines?: Line[]; mode?: string; lang?: string; store?: Record<string, unknown>; remote?: object; options?: unknown[]; withGift?: boolean; off?: string[]; own?: number[] } = {}) {
  const store = new Map(Object.entries({ "nextap:stamps:cafe": input.stamps ?? kept(), ...input.store }).map(([k, v]) => [k, JSON.stringify(v)]));
  let lines = input.lines ?? [latte, cake];
  const calls = { read: 0, menu: 0, synced: 0 }, hidden: boolean[] = [];
  let sums: Sums = { totalMinor: 0, deals: [] };
  const place = { before: () => undefined, append: () => undefined, querySelectorAll: () => [{ set hidden(value: boolean) { hidden.push(value); } }] };
  const host = { className: "", innerHTML: "", shown: true, nextSibling: null as unknown, parentNode: null as unknown, on: false, click: null as null | ((event: unknown) => void),
    remove() { host.innerHTML = ""; host.shown = false; }, classList: { toggle: (_: string, on: boolean) => { host.on = on; } }, addEventListener: (_: string, fn: (event: unknown) => void) => { host.click = fn; } };
  const context: Record<string, unknown> = {
    JSON, Math, Date, Object, Array, Set, String, CURRENCY: "EGP", setTimeout: () => 0,
    PRODUCTS: [{ id: "latte", name: "Latte", price: 50, options: input.options ?? [] }, { id: "cake", name: "Cake", price: 80, options: [] }, { id: "tea", name: "Tea", price: 30, options: [] }],
    __nextapSiteData: { publicPageSlug: "cafe", catalog: { pageId: "p1" }, settings: { remote: input.remote ?? {} } },
    document: { documentElement: { lang: input.lang ?? "en" }, head: { append: () => undefined }, createElement: (tag: string) => (tag === "div" ? host : {}),
      querySelector: (selector: string) => (selector.startsWith("#cart-summary") ? (lines.length ? place : null) : selector.startsWith("#cart-stamps") ? place : { click: () => { calls.menu += 1; } }) },
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) },
    SiteStamps: () => { calls.read += 1; },
    Cart: { roll: (el: { innerHTML: string }, html: string) => { el.innerHTML = html; }, rolled: (v: string) => v, sync: () => { calls.synced += 1; const saved = store.get("nextap:cart:p1"); if (saved) lines = (JSON.parse(saved) as { lines: Array<{ productId: string; quantity: number; priceMinor: number }> }).lines.map((line) => ({ productId: line.productId, qty: line.quantity, priceMinor: line.priceMinor })); price(); } },
  };
  if (input.off) context.SiteCartTimes = { off: (id: string) => input.off!.includes(id) };
  if (input.own) context.SiteSplit = { own: () => input.own };   // cart-split.js: this phone's units of each line
  context.window = context;
  createContext(context);
  runInContext(escapeLine, context);
  runInContext(readFileSync(new URL("../profile-cart-routing.js", site), "utf8"), context);
  runInContext(read("cart-order.js"), context);
  const order = context.SiteCartOrder as { toStored: (items: object[], now: number) => object };
  store.set("nextap:cart:p1", JSON.stringify(order.toStored(lines.map((line) => ({ ...line, name: line.productId, options: [] })), Date.now())));
  let mode = input.mode ?? "dine_in";
  const price = () => { const line = context.SiteGiftLine as GiftLine | undefined; if (line) sums = line.amounts(lines, {}, mode, new Date()); };
  if (input.withGift !== false) runInContext(read("gift.js"), context);
  runInContext(read("gift-line.js"), context);
  const line = context.SiteGiftLine as GiftLine;
  const words = () => host.innerHTML.replace(/<svg[^]*?<\/svg>/g, "").replace(/<[^>]*>/g, "|").replace(/(\|\s*)+/g, "|");
  const tap = () => { const act = /data-gl="(\w+)"/.exec(host.innerHTML)?.[1]; host.click!({ target: { closest: () => ({ dataset: { gl: act } }) } }); return act; };
  const change = (next: Line[], to = mode) => { lines = next; mode = to; store.set("nextap:cart:p1", JSON.stringify(order.toStored(next.map((one) => ({ ...one, name: one.productId, options: [] })), Date.now()))); price(); };
  return { line, words, tap, change, store, calls, hidden, sums: () => sums, host, put: (key: string, value: unknown) => store.set(key, JSON.stringify(value)) };
}

describe("a gift that is ready", () => {
  it("is offered on the bill and changes nothing until the guest taps", () => {
    const p = page();
    expect(p.words()).toBe("|Your gift is ready|A free latte|Use it now|");
    expect([p.sums().totalMinor, p.line.body()]).toEqual([13000, undefined]);
  });
  it("goes on the bill with a tap, with what it saves, and the order then carries its code; Not now takes it off", () => {
    const p = page();
    p.tap();
    expect(p.words()).toBe("|Your gift is on the bill|You save 50.00 EGP|Not now|");
    expect(p.sums().deals[0]).toMatchObject({ kind: "gift", name: "Gift: A free latte", minor: 5000 });
    expect([p.sums().totalMinor, p.line.body(), p.host.on]).toEqual([8000, { gift: CODE }, true]);
    p.tap();
    expect([p.sums().totalMinor, p.line.body(), p.words()]).toEqual([13000, undefined, "|Your gift is ready|A free latte|Use it now|"]);
  });
  it("stays chosen after a reload, and is a new choice for the next gift", () => {
    expect(page({ store: { "nextap:use:cafe": CODE } }).sums().totalMinor).toBe(8000);
    expect(page({ store: { "nextap:use:cafe": CODE }, stamps: kept(FREE_LATTE, {}, NEXT) }).sums().totalMinor).toBe(13000);
  });
  it("reads as well in Arabic", () => {
    const p = page({ lang: "ar" });
    expect(p.words()).toBe("|هديتك جاهزة|لاتيه مجاني|استخدمها الآن|");
    p.tap();
    expect(p.words()).toBe("|هديتك في الفاتورة|وفّرت 50.00\u00a0EGP|ليس الآن|");
    expect(p.sums().deals[0]!.name).toBe("هدية: لاتيه مجاني");
  });
});

describe("a gift this cart cannot use yet", () => {
  it("adds its one item with the same tap when it has no choices to make", () => {
    const p = page({ lines: [cake] });
    p.tap();
    expect([p.words(), p.sums().totalMinor, p.calls.menu]).toEqual(["|Your gift is on the bill|You save 50.00 EGP|Not now|", 8000, 0]);
  });
  it("names the item and opens the menu when it has choices, or there are more of them", () => {
    const p = page({ lines: [cake], options: [{ label: "Size", choices: [] }] });
    p.tap();
    expect(p.words()).toBe("|Add Latte to use your gift|A free latte|Open the menu|");
    expect(p.tap()).toBe("menu");
    expect(p.calls.menu).toBe(1);
    const two = page({ lines: [cake], stamps: kept({ deal: { ...FREE_LATTE.deal, productIds: ["latte", "tea"] } }) });
    two.tap();
    expect(two.words()).toContain("|Add Latte or Tea to use your gift|");
  });
  it("says how much more its minimum needs, that offers save more, and that an order type is not in it", () => {
    const more = page({ stamps: kept({ deal: { id: "gift", kind: "order_off", pct: 10, minSubtotalMinor: 20000 } }), store: { "nextap:use:cafe": CODE } });
    expect(more.words()).toContain("|Add 70.00 EGP more to use your gift|");
    const mode = page({ stamps: kept({ deal: { id: "gift", kind: "order_off", pct: 10, modes: ["delivery"] } }), store: { "nextap:use:cafe": CODE } });
    expect(mode.words()).toContain("|Your gift doesn't work with this order type. It stays saved.|".replace("'", "&#39;"));
    mode.change([latte], "delivery");
    expect(mode.words()).toContain("|Your gift is on the bill|");
  });
  it("is not offered on an order that only goes by WhatsApp", () => {
    const p = page({ mode: "delivery", remote: { wa: 1 }, store: { "nextap:use:cafe": CODE } });
    expect(p.words()).toContain("Show your gift code to the cashier.");
    expect([p.sums().totalMinor, p.line.body()]).toEqual([13000, undefined]);
    p.change([latte, cake], "dine_in");
    expect(p.sums().totalMinor).toBe(8000);
  });
});

describe("a gift that is in an order, or gone", () => {
  it("is not offered twice: the server holds it, or this phone's own order carries it", () => {
    expect(page({ stamps: kept(FREE_LATTE, { held: true }) }).words()).toBe("|Your gift is in the order you sent|");
    const sent = page({ store: { "nextap:sent:cafe": [{ id: "1", body: { gift: CODE } }], "nextap:use:cafe": CODE } });
    expect([sent.words(), sent.sums().totalMinor]).toEqual(["|Your gift is in the order you sent|", 13000]);
    // the café cancelled that one
    expect(page({ store: { "nextap:made:cafe": [{ id: "1", off: 1, body: { gift: CODE } }] } }).words()).toContain("|Your gift is ready|");
  });
  it("goes off with the server's reason, which stays though the count then says there is none", () => {
    const p = page({ store: { "nextap:use:cafe": CODE } });
    expect(p.sums().totalMinor).toBe(8000);
    p.line("used");
    expect([p.calls.read, p.store.get("nextap:use:cafe")]).toEqual([1, '""']);
    p.put("nextap:stamps:cafe", kept(FREE_LATTE, { rewardsReady: 0, gift: undefined }));
    p.line();
    expect([p.words(), p.sums().totalMinor]).toEqual(["|Your gift was already used, so this order is at its normal price.|", 13000]);
  });
  it("asks once what a gift just won does here", () => {
    const p = page({ stamps: kept(1) });
    expect([p.calls.read, p.sums().totalMinor]).toEqual([1, 13000]);
    p.line();
    expect(p.calls.read).toBe(1);
    p.put("nextap:stamps:cafe", kept());
    p.line();
    expect(p.words()).toContain("|Use it now|");
  });
});

describe("a gift item outside its menu time", () => {
  it("is not offered with Add it: the menu is, until it is on again", () => {
    const chosen = { "nextap:use:cafe": CODE };
    expect(page({ lines: [cake], store: chosen }).words()).toContain("|Add it|");
    const off = page({ lines: [cake], store: chosen, off: ["latte"] });
    expect([off.words().includes("Add it"), off.words()]).toEqual([false, "|Add Latte to use your gift|A free latte|Open the menu|"]);
  });
});

describe("in a shared cart", () => {
  const use = { "nextap:use:cafe": CODE }, half = kept({ deal: { id: "gift", kind: "order_off", pct: 50 } });
  it("takes the gift off this phone's own items, and the order says which are", () => {
    const p = page({ store: use, stamps: half, own: [0, 1] });
    expect([p.sums().totalMinor, p.line.body()]).toEqual([9000, { gift: CODE, own: [0, 1] }]);
  });
  it("says that it works on their own items when only a friend's would use it, and adds theirs with a tap", () => {
    const p = page({ store: use, own: [0, 1] });
    expect([p.words(), p.sums().totalMinor, p.line.body()]).toEqual(["|Your gift works on your own items only. Add yours to use it.|A free latte|Add it|", 13000, undefined]);
    expect(page({ store: use, own: [0, 1], lang: "ar" }).words()).toContain("|هديتك تعمل على أصنافك أنت فقط.");
    // a friend's cake is no reason when nobody has what the gift needs
    expect(page({ store: use, lines: [cake], own: [0] }).words()).toContain("|Add Latte to use your gift|");
  });
  it("goes from a friend's phone with its items, unless the friend says not this time or there is no room, and each is said", () => {
    const p = page(), share = (turn?: number, full?: boolean) => { let said = ""; const { code } = p.line.share(turn, full, { insertAdjacentHTML: (_: string, html: string) => { said = html.replace(/<[^>]*>/g, "|"); } }); return [code, said]; };
    expect([share(), share(0, true)]).toEqual([[CODE, "|Your gift will be used on your own items.||Not this time|"], ["", "|Your items fill this code, so your gift is not in it. It stays saved.|"]]);
    expect([share(1), share(1)[0]]).toEqual([["", "|Your gift stays saved.||Use it|"], CODE]);
    expect(page({ stamps: kept(FREE_LATTE, { held: true }) }).line.share()).toEqual({});
  });
  it("waits while whose items they are is not known yet", () => {
    expect(page({ store: { ...use, "nextap:group:p1": { from: { f: { lines: [] } } } }, stamps: half }).line.body()).toBeUndefined();
  });
});

describe("in the empty cart", () => {
  it("stands in the stamps card, and Use it now opens the menu; with it in an order, its code is not shown", () => {
    const p = page({ lines: [], options: [{ label: "Size", choices: [] }] });
    expect(p.words()).toBe("|Your gift is ready|A free latte|Use it now|");
    p.tap();
    expect([p.calls.menu, p.words()]).toEqual([1, "|Your gift goes on your next order|A free latte|Open the menu|"]);
    expect(page({ lines: [], stamps: kept(FREE_LATTE, { held: true }) }).hidden).toContain(true);
  });
});
