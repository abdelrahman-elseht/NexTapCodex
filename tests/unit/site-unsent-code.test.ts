import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

// An order whose send failed and was shown as a waiter's code (group-cart.js): kept, asked about on the page's own moments,
// and handed to cart.js SiteCartSent once the café has it. Runs the real pager-request.js, cart-order.js and group-cart.js
// with a small stand-in page. Excludes cart.js itself (its four touch points are read as text) and the browser.
const site = (name: string) => readFileSync(new URL(`../../workers/phase1-foundation/public/profile-assets/site/${name}`, import.meta.url), "utf8");
const CODES = "nextap:code:cafe", CART = "nextap:cart:page-1", GROUP = "nextap:group:page-1";
const HOUR = 36e5;
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
type Line = { productId: string; name: string; quantity: number; options: { name: string; value: string }[]; priceMinor: number };
const line = (productId: string, quantity = 1, size?: string): Line => ({ productId, name: productId, quantity, options: size ? [{ name: "Size", value: size }] : [], priceMinor: 100 });
type Kept = { id: string; at: number; n: number; bill: unknown; body: Record<string, unknown>; lines: Line[] };
type Body = { idempotencyKey: string; tableNumber: string; items: unknown[]; unsent?: unknown; members?: unknown };

function page({ store = new Map<string, string>(), slug = "cafe" as string | null, clock = { now: Date.parse("2026-12-23T12:00:00Z") } } = {}) {
  // what the café's order book says for each id (absent: 404); "down": no network
  const net: { down: boolean; has: Record<string, string> } = { down: false, has: {} };
  const asked: string[] = [];
  const cards: { id: string; body: Record<string, unknown>; bill: unknown; cart: Line[] }[] = [];
  const listeners: Record<string, (() => void)[]> = {};
  const timers: { run: () => void; ms: number }[] = [];
  const listen = (type: string, handler: () => void) => { (listeners[type] ??= []).push(handler); };
  const element = (): Record<string, unknown> => ({ style: {}, append: () => undefined, addEventListener: () => undefined, querySelector: () => null });
  const dialog = { ...element(), open: false, showModal() { dialog.open = true; } };
  const read = <T,>(key: string, none: T) => (store.has(key) ? JSON.parse(store.get(key)!) as T : none);
  const cart = () => read<{ lines: Line[] }>(CART, { lines: [] }).lines;
  class PageDate extends Date { static override now() { return clock.now; } }
  const context = createContext({
    document: { documentElement: { lang: "en", style: { getPropertyValue: () => "" } }, visibilityState: "visible", addEventListener: listen,
      head: { append: () => undefined }, body: { append: () => undefined }, createElement: (tag: string) => (tag === "dialog" ? dialog : element()), getElementById: () => null },
    addEventListener: listen,
    __nextapSiteData: { catalog: { pageId: "page-1" }, ...(slug ? { publicPageSlug: slug } : {}) },
    SiteEscape: { html: (value: string) => value }, SiteCopy: { t: (text: string) => text },
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) },
    fetch: async (url: string, init: { body: string }) => {
      const orderId = (JSON.parse(init.body) as { orderId: string }).orderId;
      asked.push(`${url} ${orderId}`);
      if (net.down) throw new TypeError("offline");
      const state = net.has[orderId];
      return { ok: Boolean(state), status: state ? 200 : 404, json: async () => (state ? { state } : { error: "not_found" }) };
    },
    setTimeout: (run: (...args: unknown[]) => void, ms: number, ...args: unknown[]) => { timers.push({ run: () => run(...args), ms }); return 0; },
    requestIdleCallback: (run: () => void) => run(), requestAnimationFrame: (run: () => void) => run(),
    GoldQrSwarm: { mountGoldQrSwarm: () => ({ update: () => undefined }) },
    AbortSignal, Date: PageDate, TextEncoder, TextDecoder, btoa, atob, JSON, Promise, Math, Object, Map,
  });
  (context as { window?: unknown }).window = context;
  // cart.js keepSentOrder, as far as this file sees it: the order joins the sent list, the cart empties, the group is done
  const globals = context as unknown as {
    SiteCartSent: (orderId: string, body: Record<string, unknown>, bill: unknown) => void;
    Cart: { sync: () => void };
    SiteWaiterCode: ((body: unknown, ready?: string) => void) & { id: (sig: string) => string | undefined; ask: () => Promise<boolean | undefined> | undefined };
    SiteGroupCart: { done: (orderId: string) => void };
    SitePagerRequest: { body: (input: unknown) => Body };
  };
  globals.Cart = { sync: () => undefined };
  globals.SiteCartSent = (orderId, body, bill) => {
    cards.push({ id: orderId, body, bill, cart: cart() });
    store.set("nextap:sent:cafe", JSON.stringify([...read<unknown[]>("nextap:sent:cafe", []), { id: orderId, at: clock.now, body }]));
    store.set(CART, JSON.stringify({ updatedAt: clock.now, lines: [] }));
    globals.SiteGroupCart.done(orderId);
  };
  runInContext(site("pager-request.js"), context);
  runInContext(site("cart-order.js"), context);
  const setCart = (lines: Line[]) => store.set(CART, JSON.stringify({ updatedAt: clock.now, lines }));
  const load = () => runInContext(site("group-cart.js"), context);
  // the body cart.js builds for the cart as it is now, and the signature it looks an id up by
  const order = (orderId: string, table = "4") => globals.SitePagerRequest.body({ tableNumber: table, customerName: "Sara", note: "", idempotencyKey: orderId,
    items: cart().map((l) => ({ ...l, qty: l.quantity })) });
  const sig = (table = "4") => { const body = order(id(0), table); return JSON.stringify([table, body.items]); };
  // Order code tapped on the receipt of a send that failed (cart.js onCode marks the body with its receipt's lines)
  const show = (orderId: string, extra: Partial<Body> = {}) => globals.SiteWaiterCode({ ...order(orderId), unsent: { total: orderId }, ...extra });
  const fire = async (type: string) => { for (const handler of listeners[type] ?? []) handler(); for (const timer of timers.splice(0)) timer.run(); await settle(); };
  const kept = () => read<Kept[]>(CODES, []);
  return { store, net, asked, cards, listeners, timers, clock, globals, setCart, cart, load, order, sig, show, fire, kept, dialog };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
/** A guest who is offline: the café's page open, a cart, and the code of its failed send shown. */
async function offline(lines = [line("latte")]) {
  const view = page();
  view.load();
  view.setCart(lines);
  view.net.down = true;
  view.show(id(1));
  await settle();
  return view;
}

describe("an unsent order shown as a code", () => {
  it("keeps it only when the code is opened for a failed send, without the mark or the id in its body", async () => {
    const view = page();
    view.load();
    view.setCart([line("latte")]);
    view.globals.SiteWaiterCode({ ...view.order(id(1)), unsent: {} }, "ready");   // drawn ahead: not shown
    view.globals.SiteWaiterCode(view.order(id(2)));                                // a sent order's card
    await settle();
    expect(view.kept()).toEqual([]);
    view.show(id(3));
    expect(view.kept()).toEqual([{ id: id(3), at: view.clock.now, n: 0, bill: { total: id(3) }, lines: [line("latte")], body: expect.objectContaining({ tableNumber: "4", customerName: "Sara" }) }]);
    expect(Object.keys(view.kept()[0]!.body)).not.toContain("idempotencyKey");
    expect(Object.keys(view.kept()[0]!.body)).not.toContain("unsent");
    expect(view.dialog.open).toBe(true);
    expect(view.asked).toEqual([]);   // showing it asks nothing
  });

  it("asks on opening, back online and back on the page, at most every 15 s, and leaves no timer behind", async () => {
    const first = await offline();
    const view = page({ store: first.store, clock: first.clock });
    view.load();   // closed and reopened
    await settle();
    expect(view.asked).toEqual([`/api/pager/cafe/status ${id(1)}`]);
    expect(view.timers).toEqual([]);
    await view.fire("visibilitychange");
    await view.fire("pageshow");
    expect(view.asked).toHaveLength(1);   // too soon
    view.clock.now += 16e3;
    await view.fire("visibilitychange");
    await view.fire("pageshow");
    expect(view.asked).toHaveLength(2);
    await view.fire("online");   // the network is back: at once, after one short wait
    expect(view.asked).toHaveLength(3);
    expect(view.timers).toEqual([]);
  });

  it("asks nothing and listens for nothing where the page has no pager, and nothing when no code is kept", async () => {
    const bare = page({ slug: null });
    bare.load();
    bare.setCart([line("latte")]);
    bare.show(id(1));
    await settle();
    expect([bare.kept(), Object.keys(bare.listeners)]).toEqual([[], ["storage"]]);   // the group cart's own, as before
    const fresh = page();
    fresh.load();
    await fresh.fire("online");
    expect(fresh.asked).toEqual([]);
  });

  it("scan never made: the cart stays, the same table and items keep the id, after a reload too", async () => {
    const first = await offline([line("latte", 2, "Large")]);
    const view = page({ store: first.store, clock: first.clock });
    view.load();
    await settle();
    expect(view.cart()).toEqual([line("latte", 2, "Large")]);
    expect(view.cards).toEqual([]);
    expect(view.kept()).toMatchObject([{ id: id(1), n: 1 }]);
    expect(view.globals.SiteWaiterCode.id(view.sig())).toBe(id(1));
    expect(view.globals.SiteWaiterCode.id(view.sig("5"))).toBeUndefined();
  });

  it("café has it: the cart empties and the order goes on as one the phone sent, once", async () => {
    const view = await offline();
    view.net.down = false;
    view.net.has[id(1)] = "waiting";
    await view.fire("online");
    expect(view.cards).toEqual([{ id: id(1), body: expect.objectContaining({ tableNumber: "4" }), bill: { total: id(1) }, cart: [line("latte")] }]);
    expect([view.cart(), view.kept(), view.store.has(CODES)]).toEqual([[], [], false]);
    view.clock.now += 16e3;
    await view.fire("online");
    view.show(id(1));   // Order code tapped again on the receipt still open
    expect([view.cards.length, view.kept(), view.asked.length]).toEqual([1, [], 1]);
  });

  for (const state of ["confirmed", "ignored", "cancelled"]) {
    it(`hands over an order the café already ${state === "cancelled" ? "cancelled" : state === "ignored" ? "marked not accepted" : "confirmed"}, whose card says so`, async () => {
      const view = await offline();
      view.net.down = false;
      view.net.has[id(1)] = state;
      await view.fire("online");
      expect([view.cards.map((card) => card.id), view.cart()]).toEqual([[id(1)], []]);
    });
  }

  it("cart edited after the code: only what the code held leaves it, and the changed order takes a new id", async () => {
    const view = await offline([line("latte", 2), line("tea")]);
    view.setCart([line("latte", 3), line("cake")]);   // one more latte, the tea removed, a cake added
    expect(view.globals.SiteWaiterCode.id(view.sig())).toBeUndefined();
    view.net.down = false;
    view.net.has[id(1)] = "waiting";
    await view.fire("online");
    expect(view.cards[0]!.cart).toEqual([line("latte", 2)]);
    expect(view.cart()).toEqual([line("latte"), line("cake")]);
  });

  it("Confirm asks first: true only when the café has the code, so nothing it holds is sent again", async () => {
    const view = await offline();
    view.net.down = false;
    view.setCart([line("latte"), line("cake")]);
    expect(await view.globals.SiteWaiterCode.ask()).toBeFalsy();   // not scanned: Confirm goes on
    view.net.has[id(1)] = "waiting";
    expect(await view.globals.SiteWaiterCode.ask()).toBe(true);    // scanned: the latte left, the cake waits for its own tap
    expect([view.cards.length, view.cart()]).toEqual([1, [line("cake")]]);
    const asked = view.asked.length;
    expect(await view.globals.SiteWaiterCode.ask()).toBeFalsy();   // nothing kept: no request, no wait
    expect(view.asked).toHaveLength(asked);
  });

  it("two unsent orders: each is asked about, and only the one the café has leaves", async () => {
    const view = await offline([line("latte")]);
    view.setCart([line("latte", 1, "Large")]);
    view.show(id(2));
    expect(view.kept().map((o) => o.id)).toEqual([id(1), id(2)]);
    view.net.down = false;
    view.net.has[id(2)] = "waiting";
    await view.fire("online");
    expect(view.asked.map((entry) => entry.split(" ")[1])).toEqual([id(1), id(2)]);
    expect([view.cards.map((card) => card.id), view.kept().map((o) => o.id), view.cart()]).toEqual([[id(2)], [id(1)], []]);
    view.net.has[id(1)] = "waiting";
    view.clock.now += 16e3;
    await view.fire("visibilitychange");
    expect(view.cards.map((card) => card.id)).toEqual([id(2), id(1)]);
  });

  it("code over 3 hours old: asked once more, and dropped when the café does not have it; dropped unasked after a day", async () => {
    const view = await offline();
    view.net.down = false;
    view.clock.now += 3 * HOUR - 1;
    await view.fire("online");
    expect(view.kept()).toHaveLength(1);
    view.clock.now += 2;
    await view.fire("online");
    expect([view.kept(), view.cart()]).toEqual([[], [line("latte")]]);
    const late = await offline();
    late.net.down = false;
    late.net.has[id(1)] = "confirmed";   // scanned in time, heard of hours later
    late.clock.now += 5 * HOUR;
    await late.fire("online");
    expect(late.cards).toHaveLength(1);
    const old = await offline();
    old.clock.now += 24 * HOUR;
    old.net.down = false;
    await old.fire("online");
    expect([old.asked, old.store.has(CODES)]).toEqual([[], false]);
  });

  it("asks about one code at most 30 times while the café does not have it, and a network failure counts nothing", async () => {
    const view = await offline();
    for (let i = 0; i < 3; i++) await view.fire("online");
    expect(view.kept()[0]!.n).toBe(0);
    view.net.down = false;
    const before = view.asked.length;
    for (let i = 0; i < 40; i++) await view.fire("online");
    expect(view.asked.length - before).toBe(30);
    expect(view.cart()).toEqual([line("latte")]);
  });

  it("forgets a code once the order went by the phone's own send, and never asks about one already on a card", async () => {
    const view = await offline();
    view.globals.SiteGroupCart.done(id(1));   // cart.js, after a 202 with this id
    expect(view.kept()).toEqual([]);
    const other = await offline();
    other.store.set("nextap:made:cafe", JSON.stringify([{ id: id(1) }]));
    other.net.down = false;
    await other.fire("online");
    expect([other.asked, other.kept(), other.cards]).toEqual([[], [], []]);
  });

  it("another tab answered while this one asked: no second card", async () => {
    const view = await offline();
    view.net.down = false;
    view.net.has[id(1)] = "waiting";
    for (const handler of view.listeners.online!) handler();
    for (const timer of view.timers.splice(0)) timer.run();   // the request is out
    view.store.delete(CODES);
    await settle();
    expect(view.cards).toEqual([]);
  });

  it("group order: the friends' items go with the order, and their list is cleared", async () => {
    const view = page();
    view.load();
    view.setCart([line("latte", 2)]);
    view.store.set(GROUP, JSON.stringify({ at: view.clock.now, ids: [], members: [{ id: "f", name: "Mona", phone: "01012345678", lines: [] }] }));
    view.show(id(1), { members: [{ phone: "01012345678", name: "Mona" }] });
    view.net.has[id(1)] = "waiting";
    await view.fire("online");
    expect(view.cards[0]!.body.members).toEqual([{ phone: "01012345678", name: "Mona" }]);
    expect([view.cart(), view.store.has(GROUP)]).toEqual([[], false]);
  });
});

describe("cart.js's part in it", () => {
  const cart = site("cart.js");
  it("marks the code of a failed send, reuses its id, loads group-cart.js while one is kept, and hands its receipt over", () => {
    expect(cart).toContain("(() => { codeBody.unsent = !pagerSent && lastBill; codeBody.say = failed; window.SiteWaiterCode?.(codeBody); })");
    expect(cart).toContain("body.idempotencyKey = lost.sig === sig ? lost.key : window.SiteWaiterCode?.id?.(sig) || nextKey;");
    expect(cart).toContain("const sig = JSON.stringify(remote ? [body.items, id, body.at, body.details] : [tableNumber, body.items]);");
    expect(cart).toContain("|| localStorage.getItem(`nextap:code:${SITE_RAW.publicPageSlug}`)) window.SiteGroup?.();");
    expect(cart).toContain("const keepSentOrder = (id, body, bill, unrung) => {");
    expect(cart).toContain("keep(bill || lastBill)");
    expect(cart).toContain("window.SiteGroupCart?.done(id);");
    // before a Confirm sends anything it asks, and stops when the café already had the coded order
    expect(cart).toMatch(/const asked = window\.SiteWaiterCode\?\.ask\?\.\(\);\s+if \(asked && await asked\) return;\s+const endpoint/);
    // an id whose order went is never offered to the next round of the same items
    expect(cart).toMatch(/if \(!id\) return;\s+lost = \{\};/);
  });
});
