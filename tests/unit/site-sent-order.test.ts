import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

// Every order this phone sent stays on the cart page until staff confirm it (sent-order.js), with a small stand-in DOM.
const script = readFileSync(new URL("../../workers/phase1-foundation/public/profile-assets/site/sent-order.js", import.meta.url), "utf8");
const KEY = "nextap:sent:cafe";
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const order = (n: number, at: number) => ({ id: id(n), at, body: { tableNumber: "4", items: [{ name: `Item ${n}`, quantity: 1 }] } });

function page(stored: unknown, states: Record<string, string>, ahead = true) {
  const store = new Map<string, string>([[KEY, JSON.stringify(stored)]]);
  type Card = { innerHTML: string; removed: boolean; status: { textContent: string }; tap: (action: string) => void };
  const cards: Card[] = [];
  const ready: string[] = [];
  const opened: string[] = [];
  const posts: string[] = [];
  const context = createContext({
    document: {
      documentElement: { lang: "en" },
      addEventListener: () => undefined,
      querySelector: () => null,
      createElement: () => {
        const card = { innerHTML: "", removed: false, className: "", status: { textContent: "" }, tap: (_action: string) => undefined as void,
          addEventListener: (_type: string, handler: (e: unknown) => void) => { card.tap = (action) => handler({ target: { closest: () => ({ dataset: { sent: action } }) } }); },
          querySelector: (selector: string) => (selector === ".cart-status" ? card.status : null), remove() { card.removed = true; } };
        cards.push(card);
        return card;
      },
      getElementById: () => ({ before: () => undefined }),
    },
    addEventListener: () => undefined,
    __nextapSiteData: { publicPageSlug: "cafe" },
    SiteEscape: { html: (value: string) => value },
    // the page's order code: drawn ahead only through a page that says it knows 'ready' (.ahead), never opened by it
    SiteWaiterCode: Object.assign((body: { idempotencyKey: string }, mode: string) => { (mode === "ready" ? ready : opened).push(body.idempotencyKey); }, ahead ? { ahead: true } : {}),
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) },
    fetch: async (url: string, init: { body: string }) => {
      const orderId = JSON.parse(init.body).orderId as string;
      posts.push(`${url.split("/").pop()}:${orderId}`);
      const state = states[orderId] ?? "waiting";
      // a resend is a new order with a new id
      if (!url.endsWith("/cancel") && !url.endsWith("/status")) return { status: 202, json: async () => ({ orderId: id(9) }) };
      // the server cancels only a waiting order; a confirmed one answers 409 with its state, and one it keeps
      // (too old, or marked fake: "kept" here) answers 409 waiting
      if (url.endsWith("/cancel")) return state === "waiting" ? { status: 200, json: async () => ({ state: "cancelled" }) } : { status: 409, json: async () => ({ state: state === "kept" ? "waiting" : state }) };
      return { status: 200, json: async () => ({ state: state === "kept" ? "waiting" : state }) };
    },
    setTimeout: () => 0, clearTimeout: () => undefined,
    Date, JSON, Promise, crypto,
  });
  (context as { window?: unknown; globalThis?: unknown }).window = context;
  runInContext(script, context);
  const mount = (context as unknown as { SiteSentOrder: () => void }).SiteSentOrder;
  const kept = () => JSON.parse(store.get(KEY) ?? "[]") as { id: string }[];
  return { mount, cards, kept, ready, opened, posts, store };
}
const settle = () => new Promise(resolve => setImmediate(resolve));

describe("sent orders: every unconfirmed order stays on the page", () => {
  it("shows one card per waiting order, and a confirmed one goes without taking the others", async () => {
    const now = Date.now();
    const view = page([order(1, now - 60e3), order(2, now - 30e3)], { [id(1)]: "confirmed" });
    view.mount();
    expect(view.cards).toHaveLength(2);
    await settle();
    expect(view.cards[0]!.innerHTML).toContain("Your order is confirmed");
    expect(view.cards[1]!.innerHTML).toContain("Item 2");
    expect(view.kept().map(o => o.id)).toEqual([id(2)]);
    // the table orders' codes are drawn ahead
    expect(view.ready).toContain(id(2));
  });

  it("reads an order an older page kept as one object, and drops orders past 3 hours", () => {
    const now = Date.now();
    const legacy = page(order(3, now - 60e3), {});
    legacy.mount();
    expect(legacy.cards).toHaveLength(1);
    expect(legacy.kept().map(o => o.id)).toEqual([id(3)]);

    const old = page([order(4, now - 4 * 36e5), order(5, now - 60e3)], {});
    old.mount();
    expect(old.cards).toHaveLength(1);
    expect(old.kept().map(o => o.id)).toEqual([id(5)]);
  });

  it("adds a card for an order sent later, keeping the earlier one", () => {
    const now = Date.now();
    const view = page([order(6, now - 60e3)], {});
    view.mount();
    view.store.set(KEY, JSON.stringify([order(6, now - 60e3), order(7, now)]));
    view.mount();
    expect(view.cards).toHaveLength(2);
    expect(view.cards[1]!.innerHTML).toContain("Item 7");
  });

  it("never opens the order code by itself, and draws it ahead only through a page that knows how", async () => {
    const now = Date.now();
    const view = page([order(1, now - 60e3)], {});
    view.mount();
    await settle();
    expect(view.opened).toEqual([]);
    expect(view.ready).toContain(id(1));
    // an older cached page whose code window has no 'ready' mode: nothing is drawn ahead, and nothing opens
    const older = page([order(2, now - 60e3)], {}, false);
    older.mount();
    await settle();
    expect(older.ready).toEqual([]);
    expect(older.opened).toEqual([]);
  });

  it("cancels a waiting order on a second tap, and a confirmed one stays confirmed", async () => {
    const now = Date.now();
    const view = page([order(1, now - 60e3), order(2, now - 30e3)], {});
    view.mount();
    await settle();
    expect(view.cards[0]!.innerHTML).toContain("Cancel order");
    view.cards[0]!.tap("drop");
    await settle();
    // the first tap only asks again
    expect(view.posts.filter(p => p.startsWith("cancel"))).toEqual([]);
    expect(view.cards[0]!.innerHTML).toContain("Tap again to cancel");
    view.cards[0]!.tap("drop");
    await settle();
    expect(view.posts).toContain(`cancel:${id(1)}`);
    expect(view.cards[0]!.status.textContent).toBe("Order cancelled");
    expect(view.kept().map(o => o.id)).toEqual([id(2)]);

    // staff confirmed it first: the cancel answers 409 with the state, and the card shows it confirmed
    const states: Record<string, string> = {};
    const late = page([order(3, now - 60e3)], states);
    late.mount();
    await settle();
    late.cards[0]!.tap("drop");
    states[id(3)] = "confirmed";   // staff confirm between the guest's two taps
    late.cards[0]!.tap("drop");
    await settle();
    expect(late.cards[0]!.innerHTML).toContain("Your order is confirmed");
    expect(late.cards[0]!.status.textContent).toBe("");
  });

  it("offers Cancel only in the first 10 minutes, and says to ask a waiter when the server keeps the order", async () => {
    const now = Date.now();
    const old = page([order(1, now - 11 * 60e3)], {});
    old.mount();
    await settle();
    expect(old.cards[0]!.innerHTML).not.toContain("Cancel order");
    const kept = page([order(2, now - 60e3)], { [id(2)]: "kept" });
    kept.mount();
    await settle();
    kept.cards[0]!.tap("drop");
    kept.cards[0]!.tap("drop");
    await settle();
    expect(kept.cards[0]!.innerHTML).toContain("Can't cancel now. Please ask a waiter.");
    expect(kept.kept().map(o => o.id)).toEqual([id(2)]);
  });

  it("sends a late order again first, then cancels the old copy", async () => {
    const view = page([order(1, Date.now() - 6 * 60e3)], {});
    view.mount();
    await settle();
    view.cards[0]!.tap("again");
    view.cards[0]!.tap("again");
    await settle();
    await settle();
    expect(view.posts.slice(-2)).toEqual(["cafe:undefined", `cancel:${id(1)}`]);
    expect(view.kept().map(o => o.id)).toEqual([id(9)]);
  });
});
