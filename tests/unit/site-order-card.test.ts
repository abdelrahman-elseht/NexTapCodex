// How a sent order's card reads on the cart page (order-card.js, owner Dec 28): waiting with its three steps, confirmed with one Pay
// button that opens in place, booked, on its way, ready to collect, cancelled, and after "I got it" the thanks with one ask for a review.
// Runs the file in a vm context on a small stand-in page. Excludes the orders, the connection and the ring, which are sent-order.js's and
// order-ready.js's (their own tests), the paper beside it (pager-show.js) and how it looks (browser checks).
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

const site = new URL("../../workers/phase1-foundation/public/profile-assets/site/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, site), "utf8");
const escapeLine = /globalThis\.SiteEscape = .*;/.exec(read("catalog-data.js"))?.[0] ?? "";
const MIN = 6e4, NOW = new Date(2026, 11, 16, 15, 0).getTime(), ID = "00000000-0000-4000-8000-000000000001";
type Order = Record<string, unknown>;
type State = { state?: string; late?: boolean; canDrop?: boolean; all?: boolean; note?: string };
type Card = { lost: (o: Order, total: number) => { sums: string[][] }; sent: (o: Order, s: State) => string; made: (o: Order) => string; say: (o: Order) => string | undefined; stamp: (o: Order) => string | undefined; thank: (o?: Order) => void; cancelled: (o: Order) => void };

/** A tile of the page's Payment options band. */
const tile = (name: string, kind: "wallet" | "link" | "account") => {
  const make = () => {
    const node = { className: "pay", dataset: (kind === "account" ? { copy: "EG12" } : {}) as Record<string, string>, extra: "",
      matches: (selector: string) => selector.split(",").some((part) => (part === "a" ? kind === "link" : part === "[data-copy]" ? kind === "account" : part === "[data-md-trigger]" && kind === "wallet")),
      cloneNode: () => make(), insertAdjacentHTML: (_at: string, html: string) => { node.extra = html; },
      get outerHTML() { return `<tile class="${node.className}" data-oc="${node.dataset.oc}">${name}${node.extra}</tile>`; } };
    return node;
  };
  return make();
};

function page(input: { lang?: "en" | "ar"; store?: Record<string, unknown>; tiles?: ReturnType<typeof tile>[]; tel?: boolean; whatsapp?: boolean; google?: boolean; socials?: string[]; notify?: { ring?: string[] | false; line?: string; again?: string }; fetchOk?: boolean } = {}) {
  const store = new Map(Object.entries(input.store ?? {}).map(([k, v]) => [k, JSON.stringify(v)]));
  const listeners: Array<(event: unknown) => void> = [], added: Array<{ className: string; innerHTML: string; removed?: boolean }> = [], posts: string[] = [], copied: string[] = [], timers: Array<() => void> = [];
  const calls = { painted: 0, ended: [] as string[], asked: [] as string[], told: [] as unknown[], synced: 0 };
  const node = (tag: string) => { const made = { tag, className: "", innerHTML: "", textContent: "", removed: false, remove() { made.removed = true; }, showModal() { /* shown */ }, close() { /* closed */ }, onclick: null as unknown, oncancel: null as unknown,
    classList: { contains: (name: string) => made.className.split(" ").includes(name) } }; return made; };
  let sheet: ReturnType<typeof node> | undefined;
  const list = { append: (one: never) => added.push(one), prepend: (one: never) => added.unshift(one) };
  const wallet = { value: "", events: 0, dispatchEvent() { wallet.events += 1; return true; } };
  const document = {
    documentElement: { lang: input.lang ?? "en" }, head: { append: () => undefined }, addEventListener: (_type: string, fn: (event: unknown) => void) => listeners.push(fn),
    createElement: (tag: string) => { const one = node(tag); if (tag === "dialog") sheet = one; return one; }, body: { appendChild: (one: unknown) => one },
    getElementById: (id: string) => (id === "cart-orders" ? list : id === "wallet-window" ? { querySelector: () => wallet } : null),
    querySelector: (selector: string) => (selector.includes("tel:") ? (input.tel === false ? null : { getAttribute: () => "tel:+20100" })
      : selector === ".footer-socials" ? { querySelectorAll: () => (input.socials ?? []).map((href) => ({ cloneNode: () => ({ outerHTML: `<a href="${href}"></a>` }) })) } : null),
    querySelectorAll: (selector: string) => (selector === "#payment-band .pay" ? input.tiles ?? [] : selector === "a[href]" && input.google ? [{ href: "https://g.page/r/cafe/review", querySelector: () => ({}) }] : []),
  };
  class Clock extends Date { constructor(value?: number) { super(value ?? NOW); } static override now() { return NOW; } }
  const context: Record<string, unknown> = {
    document, Date: Clock, JSON, Math, Promise, Object, matchMedia: () => ({ matches: true }), Event: class { constructor(public type: string) {} },
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) },
    navigator: { clipboard: { writeText: async (text: string) => { copied.push(text); } } }, setTimeout: (fn: () => void) => timers.push(fn), encodeURIComponent,
    fetch: async (url: string, init: { body: string }) => { posts.push(`${url} ${init.body}`); return { ok: input.fetchOk !== false, json: async () => ({ cancelled: true }) }; },
    __nextapSiteData: { publicPageSlug: "cafe", settings: { whatsapp: input.whatsapp === false ? "" : "https://wa.me/201000000000", business: { name: "Cafe <Nile>", area: "26 July St" } }, media: { m1: "/media/m1.avif" },
      catalog: { pageId: "p1", products: [{ id: "latte", imageAssetId: "m1" }] } },
    Cart: { sync: () => { calls.synced += 1; } },
    SiteOrderReady: { paint: () => { calls.painted += 1; }, end: (id: string) => calls.ended.push(id), ask: (id: string) => calls.asked.push(id),
      news: (id: string, reply: { state: string }) => calls.told.push([id, reply.state, calls.ended.length]) },
    SiteOrderNotify: { of: () => input.notify ?? { ring: ["Ring me when it's ready", "Ring me"], line: "" } },
    SiteStamps: Object.assign(() => undefined, { places: (n: number, of: number) => `[${n}/${of}]` }),
  };
  context.window = context;
  createContext(context);
  runInContext(escapeLine, context);
  runInContext(read("order-card.js"), context);
  const card = context.SiteOrderCard as Card;
  /** A tap on one of the file's own buttons, in the card of an order. */
  const tap = (act: string, over: Record<string, unknown> = {}) => {
    const clicks: string[] = [], host = { dataset: { order: ID }, removed: false, classList: { contains: () => false }, remove() { host.removed = true; },
      querySelector: (selector: string) => ({ textContent: "Latte", click: () => clicks.push(selector) }) };
    const button = { dataset: { oc: act, ...(over.copy ? { copy: over.copy } : {}) }, getAttribute: () => "wallet-window", remove() { /* gone */ }, querySelector: () => ({ textContent: "" }), closest: (selector: string) => (selector === "section" ? over.host ?? host : null) };
    for (const fn of listeners) fn({ target: { closest: () => button } });
    return { clicks, host };
  };
  /** Answers "Cancel this order?". */
  const answer = async (act: "yes" | "no") => { (sheet!.onclick as (event: unknown) => void)({ target: { closest: () => ({ dataset: { oc: act } }) } }); for (let i = 0; i < 6; i += 1) await new Promise((resolve) => setImmediate(resolve)); };
  return { card, store, added, posts, copied, calls, wallet, tap, answer, sheet: () => sheet, later: () => timers.splice(0).forEach((fn) => fn()) };
}
const words = (html: string) => html.replace(/<style[^]*?<\/style>/g, "").replace(/<[^>]*>/g, "|").replace(/\s+/g, " ").replace(/(\| ?)+/g, "|");
const order = (over: Order = {}, body: Order = {}): Order => ({ id: ID, at: NOW - MIN, bill: { total: "319.20 EGP" }, body: { mode: "dine_in", tableNumber: "7", customerName: "Sara Ali", items: [{ id: "latte", name: "Latte", quantity: 1, options: ["Milk: Oat"] }, { id: "x", name: "<Bun>", quantity: 2 }], ...body }, ...over });
const wait: State = { state: "wait", canDrop: true };

describe("a gift on the order that was given elsewhere before the confirm", () => {
  // Ahmed 200 and Sara 100, both half off: 150; without Sara's gift the café charges 200
  const bill = { total: "150.00 EGP", sums: [["Subtotal", "300.00 EGP"], ["Your gift: Half off", "-100.00 EGP"], ["Sara's gift: Half off", "-50.00 EGP"]] };
  it.each([[undefined, "A friend's gift was already used. The total is now 200.00 EGP."], ["lost", "Your gift was already used. The total is now 200.00 EGP."]])("adds a row, so the bill adds up to what staff charge, and says whose (%s)", (gift, line) => {
    const { card } = page(), { sums } = card.lost(order({ bill }), 20000), after = order({ made: NOW, in: 15, lost: 1, theirs: gift !== "lost", bill: { total: "200.00 EGP", sums } });
    expect(sums.at(-1)).toEqual(["Gift already used", "+50.00 EGP"]);
    expect(sums.reduce((sum, [, amount]) => sum + parseFloat(amount!), 0)).toBe(200);
    expect(words(card.made(after))).toContain(line.replace("'", "&#39;"));
  });
});

describe("an order the café has not confirmed yet", () => {
  it("offers to tell of Ready in the words sent-order.js gives, and says of it only what it was given", () => {
    const notify = { ring: ["Notify me when it's ready", "Notify me"], line: "", again: "Play it again" };
    const asking = page({ notify }).card.sent(order(), wait);
    expect(asking).toMatch(/<button class="so-btn" type="button" data-notify="ring">.*?<span>Notify me when it&#39;s ready<\/span>/);
    expect(asking).not.toContain("Play it again");
    const after = page({ notify: { ...notify, ring: false, line: "Keep this page open and it rings when your order is ready." } }).card;
    const html = after.sent(order(), wait), made = after.made(order({ made: NOW, ready: 0, in: 15 }));
    for (const one of [html, made]) {
      expect(one).toContain("Keep this page open and it rings when your order is ready.");
      expect(one).toContain('data-notify="again"');
      expect(one).not.toContain('data-notify="ring"');
    }
    // the short words where the button is small, and nothing of it once it is ready
    expect(page({ notify }).card.made(order({ made: NOW, ready: 0, in: 15 }))).toContain('data-notify="ring"');
    expect(words(page({ notify }).card.made(order({ made: NOW, ready: 0, in: 15 })))).toContain("|Notify me|");
    expect(after.made(order({ made: NOW, ready: NOW, in: 15 }))).not.toContain("Keep this page open");
  });
  it("shows where it is in three steps, its items with their photo, and one main button", () => {
    const html = page().card.sent(order(), wait), said = words(html);
    expect(said).toContain("|Waiting for confirmation|Table 7 · sent at 2:59 PM|");
    expect(said).toContain("|Sent|Confirmed|Ready|");
    expect(html).toContain('src="/media/m1.avif"');
    expect(html).toContain("Latte, 2 × &lt;Bun&gt;");
    expect(html.match(/class="so-btn"/g)).toHaveLength(1);
    // everything else is four small ones
    for (const more of ["|Order code|", "|WhatsApp|", "|Call|", "|Cancel|"]) expect(said).toContain(more);
  });
  it("keeps the order code small once the order arrived, with a line that says when it is needed, and makes it the main button only when no phone rang", () => {
    const main = /class="so-btn" type="button" data-sent="code"/, small = /class="[^"]*oc-four[^"]*" type="button" data-sent="code"/;
    const line = "|Waiter asked for your code? |Show it|";
    const asked = { ring: false as const, line: "", again: "" };
    // also after "Notify me" was used, late, and too late to cancel
    for (const [o, s] of [[order(), wait], [order({ at: NOW - 6 * MIN }), { ...wait, late: true }], [order({ at: NOW - 12 * MIN }), { state: "wait", late: true, canDrop: false }]] as Array<[Order, State]>)
      for (const input of [{}, { notify: asked }, { notify: asked, whatsapp: false, tel: false }]) {
        const html = page(input).card.sent(o, s);
        expect(html).not.toMatch(main);
        expect(html).toMatch(small);
        expect(words(html)).toContain(line);
      }
    const unrung = page().card.sent(order({ unrung: true }), wait);
    expect(unrung).toMatch(main);
    expect(unrung).not.toMatch(small);
    expect(words(unrung)).toContain("|Show code to waiter|");
    expect(words(unrung)).not.toContain("Waiter asked");
  });
  it("ends a delivery's steps at On its way, and gives it no order code", () => {
    const said = words(page().card.sent(order({}, { mode: "delivery", tableNumber: undefined }), wait));
    expect(said).toContain("|Delivery · sent at 2:59 PM|");
    expect(said).toContain("|Sent|Confirmed|On its way|");
    expect(said).not.toContain("Order code");
  });
  it("says to tell the waiter when no staff phone rang, then to ask on WhatsApp once it is late, then that it is too late to cancel", () => {
    const { card } = page();
    expect(words(card.sent(order({ unrung: true }), wait))).toContain("|Please tell your waiter too|We can't be sure the order rang at the café.|".replace("'", "&#39;"));
    const late = card.sent(order({ at: NOW - 6 * MIN }), { ...wait, late: true });
    expect(words(late)).toContain("|Not confirmed yet|It&#39;s been 6 minutes. Ask on WhatsApp or call.|");
    expect(late).toMatch(/class="so-btn" href="https:\/\/wa\.me\/201000000000/);
    const gone = card.sent(order({ at: NOW - 12 * MIN }), { state: "wait", late: true, canDrop: false });
    expect(words(gone)).toContain("|It&#39;s too late to cancel here. Please ask the café.|");
    expect(gone).toContain('data-oc="hide"');
    expect(gone).not.toContain('data-oc="cancel"');
  });
  it("opens the list of items on a tap, each with its choices", () => {
    expect(words(page().card.sent(order(), { ...wait, all: true }))).toContain("|1×|Latte|Milk: Oat|2×|&lt;Bun&gt;|");
  });
  it("gives a refused one the ways to reach the café and nothing else", () => {
    const html = page().card.sent(order(), { state: "ignored" });
    expect(words(html)).toContain("|The café didn&#39;t accept your order|If this is a mistake, message or call them.|");
    expect(words(html)).toContain("|Message the café|Call the café|");
    for (const none of ["Cancel", "Order code", "Remove"]) expect(html).not.toContain(none);
  });
  it("asks before it cancels, then hands the cancel to sent-order.js", async () => {
    const p = page(), { clicks } = p.tap("cancel");
    expect(words(p.sheet()!.innerHTML)).toContain("|Cancel this order?|Latte|No, keep it|Yes, cancel it|");
    await p.answer("no");
    expect(clicks).toEqual([]);
    const again = p.tap("cancel");
    await p.answer("yes");
    expect(again.clicks).toEqual(["[data-sent=drop]", "[data-sent=drop]"]);   // its two taps
  });
  it("puts a cancelled order's items back in the cart from the last order this phone kept", () => {
    const p = page({ store: { "nextap:last:p1": { updatedAt: 1, lines: [{ productId: "latte" }] } } });
    p.card.cancelled(order());
    expect(words(p.added[0]!.innerHTML)).toContain("|Order cancelled|The café won&#39;t make it.|");
    p.tap("back");
    expect(JSON.parse(p.store.get("nextap:cart:p1")!)).toEqual({ updatedAt: NOW, lines: [{ productId: "latte" }] });
    expect(p.calls.synced).toBe(1);
  });
});

describe("a confirmed order", () => {
  const tiles = () => [tile("Vodafone Cash", "wallet"), tile("InstaPay", "link"), tile("Bank", "account")];
  const made = (over: Order = {}, body: Order = {}) => order({ made: NOW - 4 * MIN, in: 15, ...over }, body);
  const kept = { "nextap:made:cafe": [made()] };

  it("has one Pay button with the total, which opens the café's own ways to pay in place", () => {
    const p = page({ tiles: tiles(), store: kept });
    expect(words(p.card.made(made()))).toContain("|Pay 319.20 EGP|I got it|");
    p.tap("pay");
    const open = p.card.made(made());
    expect(words(open)).toContain("|Vodafone Cash|The amount is already in the code|InstaPay|Copies the amount, then opens|Bank|Tap to copy the account number|Pay in person|To your waiter|");
    expect(p.calls.painted).toBe(1);
    p.tap("pay");
    expect(p.card.made(made())).not.toContain("Vodafone");
  });
  it("writes the total in the wallet's window, so its code carries it, and copies it for a link", () => {
    const p = page({ tiles: tiles(), store: kept });
    p.tap("wallet");
    expect([p.wallet.value, p.wallet.events]).toEqual(["319.20", 1]);
    p.tap("link");
    p.tap("account", { copy: "EG12" });
    expect(p.copied).toEqual(["319.20", "EG12"]);
  });
  it("has no Pay button where the café shows no way to pay, only I got it", () => {
    const html = page().card.made(made());
    expect(html).not.toContain('data-oc="pay"');
    expect(html).toMatch(/class="so-btn" type="button" data-got="1"/);
  });
  it("draws I got it as a button under Pay, and keeps it while the ways to pay are open", () => {
    const p = page({ tiles: tiles(), store: { "nextap:made:cafe": [made()] } }), outlined = /class="so-btn so-alt" type="button" data-got="1"/;
    const html = p.card.made(made());
    expect(html).toMatch(/class="so-btn" type="button" data-oc="pay"/);
    expect(html).toMatch(outlined);
    expect(html).not.toMatch(/text-link" type="button" data-got/);
    p.tap("pay");
    const open = p.card.made(made());
    expect(open).toContain("oc-pay");
    expect(open.match(/data-got="1"/g)).toHaveLength(1);
    expect(open).toMatch(outlined);
    // a booked one has its Cancel there instead
    expect(p.card.made(made({ booked: true, in: 0, due: NOW + 5 * 60 * MIN, start: NOW + 4 * 60 * MIN }))).not.toContain('data-got="1"');
  });
  it("puts I got it first once it is ready, with Pay after it", () => {
    const said = words(page({ tiles: tiles() }).card.made(made({ ready: NOW })));
    expect(said).toContain("|I got it|Pay 319.20 EGP|");
  });
  it("says a delivery is on its way and where to, and a pickup where to collect it", () => {
    const { card } = page(), way = made({ ready: NOW }, { mode: "delivery", details: "12 Nile St" }), here = made({ ready: NOW }, { mode: "pickup" });
    expect([card.say(way), card.stamp(way), card.say(here), card.stamp(here)]).toEqual(["Your order is on its way", "On its way", "Ready, come and collect it", undefined]);
    expect(words(card.made(way))).toContain("|To \u206812 Nile St\u2069|I got it|Call the café|");
    expect(words(card.made(here))).toContain("|Collect from \u206826 July St\u2069|I collected it|");
  });
  it("shows a booked one's time, when the café starts, and a Cancel that asks first", async () => {
    const later = made({ booked: true, in: 0, due: NOW + 5 * 60 * MIN, start: NOW + 4.5 * 60 * MIN }, { mode: "delivery" });
    const p = page({ tiles: tiles(), store: { "nextap:made:cafe": [later] } });
    expect([p.card.say(later), p.card.stamp(later)]).toEqual(["Booked for tonight, 8:00 PM", "Booked"]);
    expect(p.card.say({ ...later, due: NOW + 26 * 60 * MIN })).toBe("Booked for tomorrow, 5:00 PM");
    expect(words(p.card.made(later))).toContain("|We start at about 7:30 PM, and the minutes show here.|Pay 319.20 EGP|Cancel|Call the café|");
    p.tap("unbook");
    expect(p.posts).toEqual([]);
    await p.answer("yes");
    expect(p.posts).toEqual([`/api/pager/cafe/cancel {"orderId":"${ID}"}`]);
    expect(p.calls.ended).toEqual([ID]);
    expect(p.calls.told).toEqual([[ID, "cancelled", 0]]);   // before the card goes, so a gift on it comes off
    expect(words(p.added[0]!.innerHTML)).toContain("|Order cancelled|");
    // staff started on it meanwhile: the server keeps it, and the card asks what became of it
    const kept_ = page({ store: { "nextap:made:cafe": [later] }, fetchOk: false });
    kept_.tap("unbook");
    await kept_.answer("yes");
    expect([kept_.calls.ended, kept_.calls.asked, kept_.added]).toEqual([[], [ID], []]);
  });
  it("shows the café's links while the guest waits, and Call and WhatsApp once it runs late", () => {
    const p = page({ tiles: tiles(), socials: ["https://instagram.com/cafe"] });
    expect(p.card.made(made())).toContain('<a href="https://instagram.com/cafe">');
    expect(p.card.made(made({ ready: NOW }))).not.toContain("instagram");
    expect(words(p.card.made(made({ made: NOW - 20 * MIN })))).toContain("|I got it|Call|WhatsApp|");
  });
  it("says the café cancelled it, how to reach them, and offers the items back", () => {
    expect(words(page().card.made(made({ off: 1 })))).toContain("|The café cancelled this order|If this is a mistake, message or call them.|");
    expect(words(page().card.made(made({ off: 1 })))).toContain("|Message the café|Call the café|Put the items back in my cart|Close|");
  });
  it("reads as well in Arabic", () => {
    const { card } = page({ lang: "ar", tiles: tiles() });
    expect(card.say(made({ booked: true, due: NOW + 5 * 60 * MIN }, { mode: "pickup" }))).toBe("محجوز الليلة، 8:00 م");
    expect(words(card.made(made()))).toContain("|ادفع 319.20 EGP|استلمت|");
  });
});

describe("after I got it", () => {
  const stamps = { "nextap:stamps:cafe": { card: { stamps: 6, stampsNeeded: 8, rewardsReady: 0 } } };
  it("thanks the guest by name, shows the new stamp on their card, and asks for a review once", () => {
    const p = page({ google: true, store: stamps });
    p.card.thank(order({ stamp: 6 }));
    expect(words(p.added[0]!.innerHTML)).toContain("|Enjoy, Sara|You got a stamp|[6/8]|6 of 8|");
    expect(words(p.added[0]!.innerHTML)).toContain("|How was it? A short review helps Cafe &lt;Nile&gt;.|Review us on Google|No, thanks|");
    p.tap("nope");
    expect(p.store.get("nextap:asked:cafe")).toBe("1");
    // never again, on this order or the next
    p.card.thank(order({ stamp: 6 }));
    expect(p.added[0]!.innerHTML).not.toContain("Review us");
  });
  it("is still there when the page opens again within three hours, and shows nothing when there is nothing to say", () => {
    expect(page({ google: true, store: { "nextap:after:cafe": { at: NOW - 60 * MIN, n: "Sara", s: 0 } } }).added).toHaveLength(1);
    const old = page({ google: true, store: { "nextap:after:cafe": { at: NOW - 200 * MIN, n: "Sara", s: 0 } } });
    expect([old.added.length, old.store.has("nextap:after:cafe")]).toEqual([0, false]);
    const plain = page();
    plain.card.thank(order());
    expect(plain.added).toEqual([]);
  });
});

describe("the cart page's header and press feedback", () => {
  const css = read("site.css"), shell = read("shell.js");

  it("shows a copy of the menu header's logo, name and opening line in its brand bar", () => {
    const lines = /\/\/ The cart's bar says[^]*?replaceWith\(who\.cloneNode\(true\)\);/.exec(shell)?.[0] ?? "";
    const copy = { logoNameAndLine: true }, name = { replaceWith(node: unknown) { name.now = node; }, now: undefined as unknown }, asked: string[] = [];
    const document = { querySelector: (selector: string) => { asked.push(selector); return selector === ".cat-who" ? { cloneNode: (deep: boolean) => deep && copy } : name; } };
    runInContext(lines, createContext({ document }));
    expect([name.now, asked]).toEqual([copy, [".cat-who", "[data-brandbar] .brand-name"]]);
    // cloned on the phone, so the logo's inline bytes are written into the page once; styled in the sheet that is there first
    for (const selector of [".cat-who {", ".cat-logo {", ".cat-name {", ".cat-open {"]) expect(css).toContain(selector);
    expect(read("open-status.js")).toContain("querySelectorAll('[data-open-line]')");
  });

  it("answers a press on the cart and the receipt: link buttons press, the ones that read as words dim", () => {
    expect(css).toContain(":where(.cart-page, .cf-overlay) a.so-btn:active {");
    expect(css).toContain(":where(.cart-page, .cf-overlay) :is(.text-link, .cart-act, .cart-seg):not(:disabled):active { opacity: .55; }");
    // iOS Safari shows :active only on a page that listens for touches
    expect(read("lazy-loader.js")).toMatch(/'touchstart'[^\n]*addEventListener\(type, onIntent, \{ capture: true, passive: true \}\)/);
  });
});
