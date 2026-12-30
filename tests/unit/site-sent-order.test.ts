import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

// Every order this phone sent stays on the cart page until staff confirm it (sent-order.js), with a small stand-in DOM.
const script = readFileSync(new URL("../../workers/phase1-foundation/public/profile-assets/site/sent-order.js", import.meta.url), "utf8");
const KEY = "nextap:sent:cafe";
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const order = (n: number, at: number) => ({ id: id(n), at, body: { tableNumber: "4", items: [{ name: `Item ${n}`, quantity: 1 }] } });

function page(stored: unknown, states: Record<string, string>, ahead = true, reach = false, answers: Record<string, unknown> = {}) {
  const store = new Map<string, string>([[KEY, JSON.stringify(stored)]]);
  type Card = { innerHTML: string; removed: boolean; status: { textContent: string }; tap: (action: string) => void };
  const cards: Card[] = [];
  const ready: string[] = [];
  const opened: string[] = [];
  const posts: string[] = [];
  const stamps: unknown[] = [];
  const timers: Array<[() => void, number]> = [];
  const context = createContext({
    document: {
      documentElement: { lang: "en" },
      addEventListener: () => undefined,
      // the page's call link, when the test page has one
      querySelector: (selector: string) => (reach && selector.includes("tel:") ? { getAttribute: () => "tel:+201000000000" } : null),
      createElement: () => {
        const card = { innerHTML: "", removed: false, className: "", dataset: {}, status: { textContent: "" }, tap: ((): void => undefined) as (action: string) => void,
          addEventListener: (_type: string, handler: (e: unknown) => void) => { card.tap = (action) => handler({ target: { closest: () => ({ dataset: { sent: action } }) } }); },
          querySelector: (selector: string) => (selector === ".cart-status" ? card.status : null), querySelectorAll: () => [], contains: () => false, remove() { card.removed = true; } };
        cards.push(card);
        return card;
      },
      getElementById: (name: string) => (name === "cart-orders" ? { append: () => undefined } : null),
    },
    addEventListener: () => undefined, navigator: {},
    __nextapSiteData: { publicPageSlug: "cafe", ...(reach ? { settings: { whatsapp: "https://wa.me/201000000000" } } : {}) },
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
      return { status: 200, json: async () => ({ state: state === "kept" ? "waiting" : state, ...answers }) };
    },
    SiteStamps: (reply: unknown, at: number) => { stamps.push([reply, at]); },
    setTimeout: (fn: () => void, ms: number) => { timers.push([fn, ms]); return 0; }, clearTimeout: () => undefined,
    Date, JSON, Promise, crypto,
  });
  (context as { window?: unknown; globalThis?: unknown }).window = context;
  runInContext(script, context);
  const mount = (context as unknown as { SiteSentOrder: () => void }).SiteSentOrder;
  const kept = () => JSON.parse(store.get(KEY) ?? "[]") as { id: string }[];
  return { mount, cards, kept, ready, opened, posts, store, stamps, timers, answers, context: context as Record<string, unknown> };
}
const settle = () => new Promise(resolve => setImmediate(resolve));

describe("sent orders: every unconfirmed order stays on the page", () => {
  it("hands the stamp a confirmed order's answer carries to stamps.js, once, with no request of its own", async () => {
    const at = Date.now() - 60e3, card = { state: "card", stamps: 0, stampsNeeded: 5, rewardsReady: 1 };
    const view = page([order(1, at)], { [id(1)]: "confirmed" }, true, false, { card, won: true, code: "c" });
    view.mount();
    await settle();
    expect(view.stamps).toEqual([[{ state: "confirmed", card, won: true, code: "c" }, at]]);
    expect(view.posts).toHaveLength(1);
    const plain = page([order(1, at)], { [id(1)]: "confirmed" });
    plain.mount();
    await settle();
    expect(plain.stamps).toEqual([]);
  });

  it("asks once more, 4 seconds later, when the order is confirmed while its stamp is still being written", async () => {
    const view = page([order(1, Date.now() - 60e3)], { [id(1)]: "confirmed" }, true, false, { soon: true });
    view.mount();
    await settle();
    expect(view.cards[0]!.innerHTML).toContain("Your order is confirmed");
    expect(view.kept()).toHaveLength(1);
    const again = view.timers.filter(([, ms]) => ms === 4000);
    expect(again).toHaveLength(1);
    delete view.answers.soon;
    view.answers.card = { state: "card" };
    again[0]![0]();
    await settle();
    expect(view.stamps).toHaveLength(1);
    expect(view.kept()).toHaveLength(0);
  });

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

  it("says an ignored order was not accepted, and forgets it", async () => {
    const now = Date.now();
    const view = page([order(1, now - 60e3), order(2, now - 30e3)], { [id(1)]: "ignored" }, true, true);
    view.mount();
    await settle();
    const card = view.cards[0]!;
    expect(card.innerHTML).toContain("Not accepted by the restaurant. If this is a mistake, call or message them.");
    for (const gone of ['data-sent="check"', 'data-sent="drop"', 'data-sent="hide"', 'data-sent="code"']) expect(card.innerHTML).not.toContain(gone);
    expect(view.kept().map(o => o.id)).toEqual([id(2)]);
    expect(view.cards[1]!.innerHTML).toContain("Waiting for the restaurant to confirm");
  });

  it("reads an order an older page kept as one object, and drops orders not confirmed in an hour", () => {
    const now = Date.now();
    const legacy = page(order(3, now - 60e3), {});
    legacy.mount();
    expect(legacy.cards).toHaveLength(1);
    expect(legacy.kept().map(o => o.id)).toEqual([id(3)]);

    const old = page([order(4, now - 61 * 60e3), order(5, now - 50 * 60e3)], {});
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
    // the server keeps it, so Cancel gives way to Remove from my screen
    expect(kept.cards[0]!.innerHTML).not.toContain("Cancel order");
    expect(kept.cards[0]!.innerHTML).toContain("Remove from my screen");
  });

  it("offers no Send again, and after 10 minutes removes the card from this phone only, sending nothing", async () => {
    const now = Date.now();
    const late = page([order(1, now - 6 * 60e3)], {});
    late.mount();
    await settle();
    expect(late.cards[0]!.innerHTML).not.toContain("Send again");
    expect(late.cards[0]!.innerHTML).not.toContain("Remove from my screen");

    const view = page([order(2, now - 11 * 60e3), order(3, now - 60e3)], {});
    view.mount();
    await settle();
    const card = view.cards[0]!;
    expect(card.innerHTML).toContain("Too late to cancel here. Please ask a waiter.");
    card.tap("hide");
    // the first tap says plainly that the order still stands
    expect(card.innerHTML).toContain("Tap again to remove. The order is not cancelled.");
    expect(card.removed).toBe(false);
    card.tap("hide");
    await settle();
    expect(card.removed).toBe(true);
    expect(view.kept().map(o => o.id)).toEqual([id(3)]);
    // nothing reaches the server: no cancel, and no new order
    expect(view.posts.filter(p => !p.startsWith("status"))).toEqual([]);
  });
  it("gives the card's words and look to order-card.js when it is in, and its cancelled card too", async () => {
    const now = Date.now();
    const view = page([order(1, now - 60e3)], {});
    const drawn: unknown[] = [], gone: unknown[] = [];
    view.context.SiteOrderCard = { sent: (o: { id: string }, state: unknown) => { drawn.push([o.id, state]); return "drawn"; }, cancelled: (o: { id: string }) => { gone.push(o.id); } };
    view.mount();
    await settle();
    expect(view.cards[0]!.innerHTML).toBe("drawn");
    expect(drawn[0]).toEqual([id(1), { state: "wait", late: false, canDrop: true, all: false, note: "" }]);
    view.cards[0]!.tap("more");
    expect(drawn.at(-1)).toMatchObject([id(1), { all: true }]);
    view.cards[0]!.tap("drop");
    view.cards[0]!.tap("drop");
    await settle();
    expect(gone).toEqual([id(1)]);
    expect(view.cards[0]!.removed).toBe(true);
    expect(view.kept()).toEqual([]);
  });
});
