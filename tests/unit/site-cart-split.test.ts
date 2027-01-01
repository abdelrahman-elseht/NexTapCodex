import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { beforeEach, describe, expect, it } from "vitest";

// A group order's bill person by person (cart-split.js; owner, Dec 29): who has how many of each line, what each one pays, and that the
// parts always add up to the bill the café gets (cart-order.js amounts). Drawing it in the cart is in tests/e2e/journey-j12-cart-states.
const site = (file: string) => readFileSync(new URL(`../../workers/phase1-foundation/public/profile-assets/site/${file}`, import.meta.url), "utf8");
const routing = readFileSync(new URL("../../workers/phase1-foundation/public/profile-assets/profile-cart-routing.js", import.meta.url), "utf8");

type Item = { productId: string; key: string; name: string; qty: number; price: number; options: { name: string; value: string }[] };
type Row = { it: Item; qty: number; who: string; amt: number; head?: string; tail?: string };
type Sums = { subtotalMinor: number; serviceMinor: number; taxMinor: number; deliveryFeeMinor: number; totalMinor: number; deals: { kind: string; minor: number; name?: string }[] };
type Order = { amounts(lines: unknown[], charges: unknown, mode: string): Sums; chargeRows(charges: unknown, mode: string, sums: Sums): unknown };
type Split = { rows(items: Item[], lineOf: (it: Item) => number): Row[] | undefined; add(who: string, it: Item, n: number): void; pay(host: unknown, plain: Sums, fees: unknown, sums: Sums): void; own(): number[] | undefined };

const GROUP = "nextap:group:page", store: Record<string, string> = {};
const MENU = ["tea", "cake", "latte", "juice"].map((id) => ({ id, name: id, soldOut: false, options: [] }));
const ctx = createContext({
  store, document: { documentElement: { lang: "en" } }, PRODUCTS: MENU, CURRENCY: "EGP", Date, JSON, Math,
  Cart: { roll: (el: { innerHTML: string }, html: string) => { el.innerHTML = html; }, rolled: (v: string) => v, sync: () => undefined },
  __nextapSiteData: { catalog: { pageId: "page" } }, SiteEscape: { html: (v: unknown) => String(v) }, SiteCopy: { t: (v: string) => v },
  localStorage: { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } },
}) as Record<string, unknown> & { SiteSplit: Split; SiteCartOrder: Order };
ctx.window = ctx; ctx.globalThis = ctx;
runInContext(routing, ctx); runInContext(site("cart-order.js"), ctx); runInContext(site("cart-split.js"), ctx);
const { SiteSplit: split, SiteCartOrder: order } = ctx;

const item = (id: string, qty: number, price: number): Item => ({ productId: id, key: id, name: id, qty, price, options: [] });
const lineOf = (it: Item) => Math.round(it.price * it.qty * 100) / 100;
const key = (id: string) => JSON.stringify([id, []]);
/** The group record as group-cart.js keeps it: { Mona: { tea: 1 } }. */
const friends = (from: Record<string, Record<string, number>>, at = Date.now()) => {
  store[GROUP] = JSON.stringify({ at, ids: [], members: Object.keys(from).map((id, i) => ({ id, name: id, phone: `0100000000${i}` })),
    from: Object.fromEntries(Object.entries(from).map(([id, lines]) => [id, { t: 1, lines: Object.entries(lines).map(([p, n]) => [key(p), n]) }])) });
};
const kept = (who: string) => (JSON.parse(store[GROUP]!) as { from: Record<string, { lines: unknown[] }> }).from[who]!.lines;
const seen = (rows?: Row[]) => rows?.map((r) => `${r.who || "you"} ${r.qty} ${r.it.productId}`);
/** Each person's amounts as the bill writes them, read back in minor units: { sub, total }. */
const bill = (items: Item[], charges: unknown, mode = "dine_in", gift?: { minor: number; saved: number }) => {
  const rows = split.rows(items, lineOf)!, cells: Record<string, { innerHTML: string; hidden?: boolean }> = {};
  const lines = items.map((it) => ({ ...it, priceMinor: lineOf(it) * 100 / it.qty }));
  const plain = order.amounts(lines, charges, mode), sums = gift ? { ...plain, totalMinor: plain.totalMinor - gift.saved, deals: [{ kind: "gift", name: "Gift: tea", minor: gift.minor }, ...plain.deals] } : plain;
  split.pay({ querySelector: (q: string) => (q === '[data-gift=""]' && !rows.some((r) => r.tail) ? null : (cells[q] ??= { innerHTML: "" })) }, plain, order.chargeRows(charges, mode, plain), sums);
  const people = Object.fromEntries(Object.entries(cells).filter(([q]) => q.startsWith("[data-pay")).map(([q, { innerHTML }]) => {
    const [, sub, total] = /^(?:Subtotal ([\d.]+) · )?<b>Total (-?[\d.]+) EGP<\/b>$/.exec(innerHTML) ?? [];
    return [/"(.*)"/.exec(q)![1] || "you", { sub: sub && Math.round(+sub * 100), total: Math.round(Number(total) * 100) }];
  }));
  return { people, sums, gift: cells['[data-gift=""]'], cells, added: Object.values(people).reduce((n, p) => n + p.total, 0) };
};

beforeEach(() => { delete store[GROUP]; });

describe("whose the lines are", () => {
  it("a guest alone has no split, nor one whose friends' record is 6 hours old", () => {
    expect(split.rows([item("tea", 1, 10)], lineOf)).toBeUndefined();
    friends({ Mona: { tea: 1 } }, Date.now() - 6.1 * 3600e3);
    expect(split.rows([item("tea", 1, 10)], lineOf)).toBeUndefined();
  });

  it("the same item stands once under each person who has it, the guest first, each friend with their own number", () => {
    friends({ Mona: { tea: 1, cake: 1 }, Ali: { tea: 2 } });
    const rows = split.rows([item("tea", 4, 10), item("cake", 1, 30)], lineOf)!;
    expect(seen(rows)).toEqual(["you 1 tea", "Mona 1 tea", "Mona 1 cake", "Ali 2 tea"]);
    expect(rows.map((r) => r.amt)).toEqual([10, 10, 30, 20]);
    expect(rows[1]!.head).toContain('href="tel:01000000000"');
    expect(rows[1]!.head).not.toContain("01000000001");
    expect(rows[3]!.head).toContain('href="tel:01000000001"');
    expect(rows[2]!.head).toBeUndefined();
  });

  it("counts this phone's own units of each line that is sent, for its gift", () => {
    friends({ Mona: { tea: 1, cake: 1 }, Ali: { tea: 2 } });
    split.rows([item("tea", 4, 10), { ...item("juice", 2, 5), out: true } as Item, item("cake", 1, 30), item("latte", 2, 20)], lineOf);
    expect(split.own()).toEqual([1, 0, 2]);
    delete store[GROUP];
    split.rows([item("tea", 4, 10)], lineOf);
    expect(split.own()).toBeUndefined();
  });

  it("a line's parts add up to the line when its price has a fraction", () => {
    friends({ Mona: { tea: 1 }, Ali: { tea: 1 } });
    const rows = split.rows([item("tea", 3, 10.025)], lineOf)!;
    expect(Math.round(rows.reduce((n, r) => n + r.amt * 100, 0))).toBe(Math.round(lineOf(item("tea", 3, 10.025)) * 100));
  });

  it("a cart from before the change, with fewer than the friends sent, shows only what is in the cart", () => {
    friends({ Mona: { tea: 2 }, Ali: { tea: 2, cake: 1 } });
    expect(seen(split.rows([item("tea", 3, 10)], lineOf))).toEqual(["Mona 2 tea", "Ali 1 tea"]);
  });

  it("a change to a friend's line is that friend's only; the guest's own is what is left", () => {
    friends({ Mona: { tea: 1 }, Ali: { tea: 1 } });
    const tea = item("tea", 3, 10);
    tea.qty += 2; split.add("Mona", tea, 2);
    expect(seen(split.rows([tea], lineOf))).toEqual(["you 1 tea", "Mona 3 tea", "Ali 1 tea"]);
    tea.qty -= 1; split.add("", tea, -1);
    expect(seen(split.rows([tea], lineOf))).toEqual(["Mona 3 tea", "Ali 1 tea"]);
    tea.qty -= 3; split.add("Mona", tea, -3);
    expect(kept("Mona")).toEqual([]);
    expect(seen(split.rows([tea], lineOf))).toEqual(["Ali 1 tea"]);
  });
});

describe("what each person pays", () => {
  const dineIn = (more: object) => ({ onsite: { servicePercent: 12, taxPercent: 14 }, delivery: { taxPercent: 14, deliveryFeeMinor: 2500 }, deals: [], ...more });

  it("subtotal and total with service and tax, adding up to the bill", () => {
    friends({ Mona: { tea: 1 } });
    const { people, sums, added } = bill([item("tea", 2, 100)], dineIn({}));
    expect(people).toEqual({ you: { sub: 10000, total: 12768 }, Mona: { sub: 10000, total: 12768 } });
    expect(added).toBe(sums.totalMinor);
  });

  it("with no fees the total stands alone, and with one person's items there are no amounts", () => {
    friends({ Mona: { tea: 1 } });
    expect(bill([item("tea", 2, 100)], { deals: [] }).people.Mona).toEqual({ sub: undefined, total: 10000 });
    expect(bill([item("tea", 1, 100)], dineIn({})).people.Mona!.total).toBeNaN();
  });

  it("a fixed fee is shared equally, a percentage by what each one has", () => {
    friends({ Mona: { cake: 1 } });
    const items = [item("tea", 1, 100), item("cake", 1, 300)];
    expect(bill(items, { onsite: { serviceFeeMinor: 1000 }, deals: [] }).people).toEqual({ you: { sub: 10000, total: 10500 }, Mona: { sub: 30000, total: 30500 } });
    expect(bill(items, dineIn({}), "delivery").people).toEqual({ you: { sub: 10000, total: 12650 }, Mona: { sub: 30000, total: 35450 } });
  });

  it("an item offer goes to those whose items it is about, an order discount to everyone by what they have", () => {
    friends({ Mona: { tea: 1 }, Ali: { cake: 1 } });
    const items = [item("tea", 2, 100), item("cake", 1, 300)];
    const offer = { id: "a", kind: "buy_get", on: true, productIds: ["tea"], buy: 1, get: 1 };
    expect(bill(items, { deals: [offer] }).people).toEqual({ you: { sub: 10000, total: 5000 }, Mona: { sub: 10000, total: 5000 }, Ali: { sub: undefined, total: 30000 } });
    expect(bill(items, { deals: [{ id: "b", kind: "order_off", on: true, pct: 10 }] }).people).toEqual({ you: { sub: 10000, total: 9000 }, Mona: { sub: 10000, total: 9000 }, Ali: { sub: 30000, total: 27000 } });
  });

  it("the guest's gift comes off their own part alone, with one line; only what that cannot take comes off the others'", () => {
    friends({ Mona: { cake: 1 } });
    const items = [item("tea", 1, 100), item("cake", 1, 300)];
    const own = bill(items, dineIn({}), "dine_in", { minor: 6000, saved: 7661 });
    expect(own.people).toEqual({ you: { sub: 10000, total: 5107 }, Mona: { sub: 30000, total: 38304 } });
    expect(own.gift).toMatchObject({ hidden: false, innerHTML: '<span>Gift: tea</span><span dir="ltr">-60.00</span>' });
    expect(own.added).toBe(own.sums.totalMinor);
    const over = bill(items, { deals: [] }, "dine_in", { minor: 15000, saved: 15000 });
    expect(over.people).toEqual({ you: { sub: 10000, total: 0 }, Mona: { sub: 30000, total: 25000 } });
  });

  it("a sold-out item is on nobody's part", () => {
    friends({ Mona: { cake: 1, juice: 1 } });
    MENU[3]!.soldOut = true;
    const items = [item("tea", 1, 100), item("cake", 1, 300), item("juice", 1, 50)], rows = split.rows(items, lineOf)!;
    MENU[3]!.soldOut = false;
    expect(seen(rows)).toEqual(["you 1 tea", "Mona 1 cake", "Mona 1 juice"]);
  });

  it("always adds up to the bill to the piastre, over 3,000 made-up orders", () => {
    let seed = 7;
    const n = (max: number) => { seed = (seed * 48271) % 2147483647; return seed % max; };
    for (let round = 0; round < 3000; round += 1) {
      const items = MENU.slice(0, 2 + n(3)).map(({ id }) => item(id, 1 + n(9), (1 + n(30000)) / 100 + (n(4) ? 0 : 0.005)));
      friends(Object.fromEntries(["Mona", "Ali", "Omar", "Sara"].slice(0, 1 + n(4)).map((id) => [id, Object.fromEntries(items.map((it) => [it.productId, n(4)]))])));
      if (!split.rows(items, lineOf)) continue;
      const fees = { servicePercent: n(2) * 12, serviceFeeMinor: n(3) * 777, taxPercent: n(2) * 14, deliveryFeeMinor: n(2) * 2503 };
      const deals = [{ id: "a", kind: "buy_get", on: n(2) > 0, productIds: ["tea", "cake"], buy: 1 + n(2), get: 1, pct: n(2) * 50 || undefined }, { id: "b", kind: "order_off", on: n(2) > 0, pct: 7 }, { id: "c", kind: "free_delivery", on: n(2) > 0 }];
      const { people, sums, added } = bill(items, { onsite: fees, delivery: fees, deals }, n(2) ? "delivery" : "dine_in");
      if (Object.keys(people).length < 2) continue;
      expect(added, JSON.stringify({ round, people })).toBe(sums.totalMinor);
      for (const { total } of Object.values(people)) expect(total).toBeGreaterThanOrEqual(0);
    }
  });
});
