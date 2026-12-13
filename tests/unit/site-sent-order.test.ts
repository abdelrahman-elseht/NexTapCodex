import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

// Every order this phone sent stays on the cart page until staff confirm it (sent-order.js), with a small stand-in DOM.
const script = readFileSync(new URL("../../workers/phase1-foundation/public/profile-assets/site/sent-order.js", import.meta.url), "utf8");
const KEY = "nextap:sent:cafe";
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const order = (n: number, at: number) => ({ id: id(n), at, body: { tableNumber: "4", items: [{ name: `Item ${n}`, quantity: 1 }] } });

function page(stored: unknown, states: Record<string, string>) {
  const store = new Map<string, string>([[KEY, JSON.stringify(stored)]]);
  const cards: { innerHTML: string; removed: boolean }[] = [];
  const ready: string[] = [];
  const context = createContext({
    document: {
      documentElement: { lang: "en" },
      addEventListener: () => undefined,
      querySelector: () => null,
      createElement: () => {
        const card = { innerHTML: "", removed: false, className: "", addEventListener: () => undefined, remove() { card.removed = true; } };
        cards.push(card);
        return card;
      },
      getElementById: () => ({ before: () => undefined }),
    },
    addEventListener: () => undefined,
    __nextapSiteData: { publicPageSlug: "cafe" },
    SiteEscape: { html: (value: string) => value },
    SiteWaiterCode: (body: { idempotencyKey: string }, mode: string) => { if (mode === "ready") ready.push(body.idempotencyKey); },
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) },
    fetch: async (_url: string, init: { body: string }) => {
      const state = states[JSON.parse(init.body).orderId as string] ?? "waiting";
      return { status: 200, json: async () => ({ state }) };
    },
    setTimeout: () => 0, clearTimeout: () => undefined,
    Date, JSON, Promise, crypto,
  });
  (context as { window?: unknown; globalThis?: unknown }).window = context;
  runInContext(script, context);
  const mount = (context as unknown as { SiteSentOrder: () => void }).SiteSentOrder;
  const kept = () => JSON.parse(store.get(KEY) ?? "[]") as { id: string }[];
  return { mount, cards, kept, ready, store };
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
});
