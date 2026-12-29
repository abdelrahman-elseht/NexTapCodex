import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

type Product = { id: string; name: string; price: number; options: { label: string; alt: string; choices: { label: string; alt: string }[] }[] };
let menu: Product[] = [];
// Exercises how a friend's group-cart code is applied to the collecting phone's cart, without a DOM.
const script = new URL("../../workers/phase1-foundation/public/profile-assets/site/group-cart.js", import.meta.url);
const context = createContext({
  document: { documentElement: { lang: "en" } },
  addEventListener: () => undefined,
  __nextapSiteData: { catalog: { pageId: "page-1" } },
  SiteEscape: { html: (value: string) => value },
  SiteCartOrder: { isNote: () => false },
  SiteCatalogData: { embedded: () => ({ PRODUCTS: menu }) },
  TextEncoder, TextDecoder, btoa, atob,
});
(context as { window?: unknown }).window = context;
runInContext(readFileSync(script, "utf8"), context);

type Line = { productId: string; name: string; qty: number; options: { name: string; value: string }[] };
type Applied = { mine: Line[]; gone: Line[]; added: Line[] };
type Code = { f: string; t: number; n: string; p: string; l: [number, number, number, [number, number][]][] };
const group = (context as unknown as { SiteGroup: {
  apply(mine: Line[], before: [string, number][] | undefined, lines: Line[]): Applied;
  encode(code: Code): string;
  decode(text: string): (Omit<Code, "t"> & { t: number; i: string }) | null;
  toCode(line: Line): [number, number, number, [number, number][]] | undefined;
  fromCode(entry: [number, number, number, [number, number][]]): { productId: string; options: { name: string; value: string }[] } | null | false;
} }).SiteGroup;
const apply = group.apply;

const line = (productId: string, name: string, qty: number): Line => ({ productId, name, qty, options: [] });
const key = (l: Line) => JSON.stringify([l.productId, []]);
const sent = (lines: Line[]): [string, number][] => lines.map(l => [key(l), l.qty]);

describe("group cart: how many dishes a code added", () => {
  it("counts them right in Arabic, added and put back", () => {
    const source = readFileSync(script, "utf8"), dishes = /const dishes = ([^\n]+);/.exec(source)![1];
    const say = (which: string) => new Function(`const dishes = ${dishes}; return ${new RegExp(`${which}: (\\(n, c\\) => \`[^\`]*\`)`).exec(source)![1]}`)() as (name: string, count: number) => string;
    expect([1, 2, 3, 10, 11, 25].map((count) => say("added")("علي", count))).toEqual(["تمت إضافة صنف واحد من علي", "تمت إضافة صنفين من علي",
      "تمت إضافة 3 أصناف من علي", "تمت إضافة 10 أصناف من علي", "تمت إضافة 11 صنفًا من علي", "تمت إضافة 25 صنفًا من علي"]);
    expect([1, 2, 5].map((count) => say("back")("علي", count))).toEqual(["تمت إعادة صنف واحد من علي", "تمت إعادة صنفين من علي", "تمت إعادة 5 أصناف من علي"]);
  });
});

describe("the cart count's pop", () => {
  it("grows in place: the pop is the scale property, which would also stretch a position kept in transform", () => {
    const site = new URL("./", script), css = readFileSync(new URL("site.css", site), "utf8"), shell = readFileSync(new URL("shell.js", site), "utf8");
    expect(css).toMatch(/@keyframes cart-badge-pop \{ 40% \{ scale: 1\.35; \} 100% \{ scale: 1; \} \}/);
    expect(/\n {2}\.cart-badge \{[^}]*\}/.exec(css)![0]).toMatch(/ translate: -50% -50%;(?!.* transform:)/);
    expect(shell).toContain("navBadge.style.translate = ");
    expect(/navBadge\.style\.transform = (.*);/.exec(shell)![1]).toBe("`scale(${onCart ? scale : 1})`");
  });
});

describe("group cart: applying a friend's code", () => {
  it("adds a first code to what the collector already has, never replacing it", () => {
    const result = apply([line("tea", "Tea", 1)], undefined, [line("latte", "Latte", 1), line("tea", "Tea", 1)]);
    expect(result.mine.map(l => [l.name, l.qty])).toEqual([["Tea", 2], ["Latte", 1]]);
    expect(result.gone).toEqual([]);
  });

  it("replaces only that friend's earlier items when they send again: 1 then 2 leaves 2, not 3", () => {
    const first = [line("latte", "Latte", 1)];
    const cart = apply([line("tea", "Tea", 1)], undefined, first).mine;
    const result = apply(cart, sent(first), [line("latte", "Latte", 2)]);
    expect(result.mine.map(l => [l.name, l.qty])).toEqual([["Tea", 1], ["Latte", 2]]);
    expect(result.gone).toEqual([]);
    expect(result.added.map(l => [l.name, l.qty])).toEqual([["Latte", 1]]);
  });

  it("reports what the friend dropped, so the collector can keep the cappuccino when they only added a Pepsi", () => {
    const first = [line("cap", "Cappuccino", 1)];
    const cart = apply([], undefined, first).mine;
    const result = apply(cart, sent(first), [line("pepsi", "Pepsi", 1)]);
    expect(result.mine.map(l => [l.name, l.qty])).toEqual([["Pepsi", 1]]);
    expect(result.gone.map(l => [l.name, l.qty])).toEqual([["Cappuccino", 1]]);
    expect(result.added.map(l => [l.name, l.qty])).toEqual([["Pepsi", 1]]);
  });

  it("never offers back more than the cart held, and offers nothing the collector already removed", () => {
    const first = [line("cap", "Cappuccino", 2), line("cake", "Cake", 1)];
    const cart = apply([], undefined, first).mine.filter(l => l.productId !== "cake");
    cart[0]!.qty = 1;
    const result = apply(cart, sent(first), [line("pepsi", "Pepsi", 1)]);
    expect(result.gone.map(l => [l.name, l.qty])).toEqual([["Cappuccino", 1]]);
    expect(result.mine.map(l => l.name)).toEqual(["Pepsi"]);
  });
});

describe("group cart: the friend's code", () => {
  const code: Code = { f: "0a1b2c3d", t: 1_797_000_000, n: "أحمد Ahmed", p: "+201012345678", l: [[3, 200, 2, [[0, 1], [2, 0]]], [300, 7, 1, []]] };

  it("round-trips the friend id, time, name, number and lines", () => {
    const text = group.encode(code);
    expect(text.startsWith("b")).toBe(true);
    expect(group.decode(text)).toEqual({ ...code, t: code.t * 1000, i: `0a1b2c3d${code.t * 1000}` });
  });

  it("stays short: one item with its choices, a name and a number fit in under 60 characters (the old JSON code took about 140)", () => {
    expect(group.encode({ ...code, l: [code.l[0]!] }).length).toBeLessThan(60);
  });

  it("cuts a long name at 24 bytes without breaking a letter", () => {
    const decoded = group.decode(group.encode({ ...code, n: "عبدالرحمن عبدالرحمن عبدالرحمن" }));
    expect(new TextEncoder().encode(decoded?.n).length).toBeLessThanOrEqual(24);
    expect(decoded?.n.includes("\uFFFD")).toBe(false);
  });

  it("refuses anything that is not a whole code", () => {
    const text = group.encode(code);
    expect(group.decode(text.slice(0, -3))).toBeNull();
    expect(group.decode(`${text}AA`)).toBeNull();
    expect(group.decode("zAbCd")).toBeNull();
    expect(group.decode("b")).toBeNull();
  });
});

describe("group cart: items in a friend's code (Dec 13: a scan said 'another place' and added nothing)", () => {
  const latte: Product = { id: "honey-oat-latte", name: "Honey oat latte", price: 95, options: [
    { label: "Size", alt: "الحجم", choices: [{ label: "Small", alt: "صغير" }, { label: "Large", alt: "كبير" }] },
    { label: "Milk", alt: "الحليب", choices: [{ label: "Oat", alt: "شوفان" }, { label: "Whole", alt: "كامل" }] },
  ] };
  const tea: Product = { id: "mint-tea", name: "Mint tea", price: 40, options: [] };
  const cartLine = (options: { name: string; value: string }[]): Line => ({ productId: latte.id, name: latte.name, qty: 1, options });

  it("matches a choice saved on the other language's page, so the item reaches the friend's cart", () => {
    menu = [tea, latte];
    const entry = group.toCode(cartLine([{ name: "الحجم", value: "كبير" }, { name: "Milk", value: "Oat" }]))!;
    expect(entry[3]).toEqual([[0, 1], [1, 0]]);
    expect(group.fromCode(entry)).toMatchObject({ productId: latte.id, options: [{ name: "Size", value: "Large" }, { name: "Milk", value: "Oat" }] });
  });

  it("leaves out an option with no choice instead of sending one no menu has", () => {
    menu = [tea, latte];
    expect(group.toCode(cartLine([{ name: "Size", value: "Small" }, { name: "Milk", value: "" }]))![3]).toEqual([[0, 0]]);
  });

  it("finds the item when the menu order changed since the code was made", () => {
    menu = [tea, latte];
    const entry = group.toCode(cartLine([]))!;
    menu = [latte, tea];
    expect(group.fromCode(entry)).toMatchObject({ productId: latte.id });
  });

  it("adds nothing for an item that is not on this menu", () => {
    menu = [tea, latte];
    const entry = group.toCode(cartLine([]))!;
    menu = [tea];
    expect(group.fromCode(entry)).toBeNull();
  });
});

describe("group cart: the code's address", () => {
  const source = readFileSync(script, "utf8");
  it("keeps the page's query (?lang=ar), and the in-site scan compares the page path only", () => {
    expect(source).toContain("value = `${here()}${location.search}#gc=");
    expect(source).toContain("where.split('?')[0] === here()");
  });
  it("tells the guest the items are missing instead of 'another place' when a code reads but nothing matches", () => {
    expect(source).toMatch(/if \(!lines\.length\) return w\.none;/);
  });
});

describe("group cart: the friends' numbers on the order", () => {
  const load = (loyalty: unknown, older: unknown[] = []) => {
    const stored = new Map([["nextap:group:page-1", JSON.stringify({ at: Date.now(), ids: [], members: [{ id: "a1b2c3d4", name: "Ali", phone: "01012345678", c: "a1b2c3d41798372800000" }, { id: "b1", name: "", phone: "", c: "b" }, ...older] })]]);
    const ctx = createContext({
      document: { documentElement: { lang: "en" } }, addEventListener: () => undefined,
      __nextapSiteData: { catalog: { pageId: "page-1" }, ...(loyalty ? { loyalty } : {}) },
      SiteEscape: { html: (value: string) => value }, SiteCartOrder: {}, SiteCatalogData: { embedded: () => ({ PRODUCTS: [] }) },
      localStorage: { getItem: (k: string) => stored.get(k) ?? null, setItem: () => undefined, removeItem: () => undefined },
      TextEncoder, TextDecoder, btoa, atob,
    });
    (ctx as { window?: unknown }).window = ctx;
    runInContext(readFileSync(script, "utf8"), ctx);
    return (ctx as unknown as { SiteGroupCart: { body(): Record<string, unknown>; codes: Record<string, string> } }).SiteGroupCart;
  };
  it("sends the numbers only when the owner chose to stamp the group's guests", () => {
    expect(load({ line: null, group: true }).body()).toEqual({ members: [{ phone: "01012345678", name: "Ali" }] });
    expect(load({ line: null }).body()).toEqual({});
    expect(load(null).body()).toEqual({});
  });
  it("names the code each of them showed in a header, in the same order, so each friend's own phone hears of its stamp", () => {
    expect(load({ line: null, group: true }).codes).toEqual({ "x-nextap-friends": "a1b2c3d41798372800000" });
    // one kept by a page from before has no code: its place is held, so the others keep theirs
    const older = load({ line: null, group: true }, [{ id: "c1", name: "", phone: "01112345678" }, { id: "d1", name: "Mai", phone: "01212345678", c: "d1b2c3d41798372800000" }]);
    expect((older.body().members as unknown[]).length).toBe(3);
    expect(older.codes).toEqual({ "x-nextap-friends": "a1b2c3d41798372800000,-,d1b2c3d41798372800000" });
    for (const none of [{ line: null }, null]) expect(load(none).codes).toEqual({});
  });
  it("leaves the order of a guest with no friends exactly as it was", () => {
    const cart = readFileSync(new URL("./cart.js", script), "utf8"), headers = /const response = await fetch\(endpoint[^,]*, \{[^]*?headers: (\{[^}]*\})/.exec(cart)![1]!;
    const sent = (window: unknown) => new Function("window", `return ${headers}`)(window) as unknown;
    // group-cart.js not loaded, loaded with no friends, or one from before
    for (const window of [{}, { SiteGroupCart: { codes: {} } }, { SiteGroupCart: {} }]) expect(sent(window)).toEqual({ "content-type": "application/json" });
    expect(sent({ SiteGroupCart: { codes: { "x-nextap-friends": "a" } } })).toEqual({ "content-type": "application/json", "x-nextap-friends": "a" });
  });
});
