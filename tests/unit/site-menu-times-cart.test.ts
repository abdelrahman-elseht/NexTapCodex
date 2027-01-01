// Menu times in the cart (public site menu-times-cart.js, over menu-times-view.js, menu-times.js and cart-time.js): which line is grey at
// which moment and why, the button that takes it out, the next time that fits, what the server's 429 greys, and the words in English and
// Arabic. The moments are the server's own: each is also put to domain/menu-times.ts or the server's price of the order, so phone and
// server cannot drift. The cart around it is a small stand-in for cart.js (whose hooks are read from its source); excludes how it looks,
// which needs a browser.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { servedAt, type MenuTime } from "../../workers/phase1-foundation/src/domain/menu-times";
import { priceOrder, type PricingSource } from "../../workers/phase1-foundation/src/domain/order-pricing";
import { menuMoment, offTimeRefusal } from "../../workers/phase1-foundation/src/domain/order-refused";

const read = (file: string) => readFileSync(new URL(`../../workers/phase1-foundation/public/profile-assets/site/${file}`, import.meta.url), "utf8");
const ZONE = "Africa/Cairo";
/** A time on the café's clock: Cairo is UTC+2 in winter. January 12, 2027 is a Tuesday. */
const cairo = (wall: string) => Date.parse(`${wall}+02:00`);

const t = (en: string, ar: string) => ({ en, ar });
const menuTimes: MenuTime[] = [
  { id: "b", name: t("Breakfast", "الفطار"), hours: [[480, 720]] },
  { id: "l", name: t("Lunch", "الغدا"), hours: [[780, 1020]] },
];
const categories = [{ id: "morning", title: t("Morning", "الصبح"), times: ["b"] }, { id: "drinks", title: t("Drinks", "مشروبات") }, { id: "noon", title: t("Noon", "الظهر"), times: ["l"] }];
const item = (id: string, title: { en: string; ar: string }, category: string, more: object = {}) => ({ id, title, categoryIds: [category], priceMinor: 1000, options: [], position: 0, ...more });
const products = [
  item("croissant", t("Croissant", "كرواسون"), "morning"), item("eggs", t("Eggs", "بيض"), "morning"), item("coffee", t("Coffee", "قهوة"), "drinks"), item("soup", t("Soup", "شوربة"), "noon"),
  item("tea", t("Tea", "شاي"), "drinks", { options: [{ id: "x", title: t("Add", "إضافة"), selection: "multi", max: 2, values: [{ label: t("Eggs", "بيض"), productId: "eggs" }, { label: t("Mint", "نعناع") }] }] }),
  item("roll", t("Roll", "لفة"), "morning", { soldOutUntilUtc: "2099-01-01T00:00:00Z" }),
];
const offers = [{ productIds: ["croissant", "coffee"], title: "Morning deal", priceMinor: 1500, endsAtUtc: "2099-01-01T00:00:00Z" },
  { productIds: ["coffee"], title: "Coffee box", priceMinor: 900, endsAtUtc: "2099-01-01T00:00:00Z",
    options: [{ id: "s", title: t("Side", "جانب"), selection: "single", values: [{ label: t("Eggs", "بيض"), productId: "eggs" }, { label: t("None", "بدون") }] }] }];

type Line = { key: string; productId: string; name: string; options: Array<{ name: string; value: string }>; qty?: number; price?: number; out?: unknown; off?: string };
type Row = { it: Line; qty: number; who: string; amt: number; head?: string };
const line = (productId: string, name = products.find((one) => one.id === productId)?.title.en ?? "Morning deal", options: Line["options"] = []): Line =>
  ({ key: `${productId}|${options.map((o) => o.value).join()}`, productId, name, options });

type Time = { at: string; words: string; due: number };
type Api = {
  mark(lines: Line[]): void; stub(set: (at: string, words: string, due: number) => void): void; fix(): boolean; said(): boolean;
  fits(lines: Line[], at?: string, mode?: string): boolean; next(lines: Line[], mode?: string): Promise<Time | null>; off(line: string | object): boolean;
};

/** A stand-in element: what the file reads and writes of one. */
function el(more: Record<string, unknown> = {}) {
  const classes = new Set<string>(), attrs: Record<string, unknown> = {};
  const node = {
    textContent: "", hidden: false, disabled: false, type: "", className: "", style: {} as Record<string, string>, dataset: {} as Record<string, string>,
    attrs, clicks: [] as Array<() => void>, after_: null as unknown, removed: false,
    classList: { add: (name: string) => classes.add(name), remove: (name: string) => classes.delete(name), contains: (name: string) => classes.has(name) },
    setAttribute: (name: string, value: unknown) => { attrs[name] = value; },
    addEventListener: (_: string, fn: () => void) => node.clicks.push(fn),
    after: (next: unknown) => { node.after_ = next; },
    remove: () => { node.removed = true; },
    ...more,
  };
  return node;
}

function boot(input: { at?: string; lang?: "en" | "ar"; mode?: "dine_in" | "delivery" | "pickup"; picked?: string; cart?: Line[]; times?: MenuTime[] | null; days?: number;
  friends?: Record<string, string>; stops?: object; serverAt?: string; blocked?: boolean;
  /** A group order: { friend: { productId: how many are theirs } }, drawn and changed by cart-split.js and cart.js's own change(). */
  group?: Record<string, Record<string, number>> } = {}) {
  const lang = input.lang ?? "en", times = input.times === undefined ? menuTimes : input.times;
  const clock = { now: cairo(input.at ?? "2027-01-12T10:00") };
  const timers: Array<{ fn: () => void; ms: number }> = [];
  const state = { mode: input.mode ?? "pickup", menuTab: 0, painted: 0, menuChecks: 0, blocked: input.blocked ?? false };
  let stored = (input.cart ?? [line("croissant"), line("coffee")]).map((one) => ({ ...one }));
  const items: Line[] = [];
  // `when` as newer browsers have it on every element: cart-time.js must not take it for a tap on Change
  const details = { at: input.picked ?? "", when: () => undefined };
  const note = el(), confirm = el(), fees = el(), total = el(), status = el();
  const foot = el({ querySelector: (selector: string) => ({ ".cart-confirm": confirm, ".bill-note": note, ".cart-sum-lines": fees, ".cart-sum-total flow-number": total, ".cart-status": status })[selector] ?? null });
  const made: ReturnType<typeof el>[] = [];
  const observers: Array<() => void> = [], receive = {}, labelled: Array<() => void> = [];
  /** #cart-items: a friend's name over their rows (cart-split.js), then a row a line. */
  let rows: Array<ReturnType<typeof el> & { line?: Line; part?: Row; isConnected?: boolean }> = [];
  const list = {
    get children() { return rows; },
    querySelector: () => rows.find((row) => row.line?.out) ?? null,
    removeRow: (row: (typeof rows)[number]) => {
      if (row.part) (globals.change as (part: Row, n: number) => void)(row.part, -row.part.qty);
      else stored = stored.filter((one) => one.key !== row.line!.key);
      row.isConnected = false;
      sync();
      observers.splice(0).forEach((fn) => fn());
    },
  };
  const page = el() as ReturnType<typeof el> & { off?: unknown };
  const draw = () => {
    rows.forEach((row) => { row.isConnected = false; });
    const parts: Array<Row | undefined> = input.group ? split().rows(items, (one) => one.price! * one.qty!)! : [];
    rows = (input.group ? parts.map((part) => part!.it) : items).flatMap((one, index) => {
      const part = parts[index];
      const row = Object.assign(el({ querySelector: (s: string) => (s === ".cart-name" ? { textContent: one.name } : null) }), { line: one, part, isConnected: true });
      row.classList.add("cart-item");
      if (one.out) row.classList.add("is-out");
      // cart-split.js's head over a friend's rows; the guest's own ("You", no pay id of a friend) names no one
      const who = part ? (part.head && part.who ? /<bdi>(.*?)<\/bdi>/.exec(part.head)![1] : "") : input.friends?.[one.key];
      if (part?.head && !part.who) {
        const mine = el({ querySelector: (s: string) => (s === "bdi" ? { textContent: "You" } : { dataset: { pay: "" } }) });
        mine.classList.add("cart-from");
        return [mine, row];
      }
      if (!who) return [row];
      const head = el({ querySelector: (s: string) => (s === "bdi" ? { textContent: who } : { dataset: { pay: "f1" } }) });
      head.classList.add("cart-from");
      return [head, row];
    });
  };
  const globals: Record<string, unknown> = {
    __nextapSiteData: { language: lang, menuTimeZone: times ? ZONE : undefined,
      catalog: { categories, products, offers, ...(times ? { menuTimes: times } : {}) },
      settings: { orderModes: [{ id: "dine_in" }, { id: "delivery" }, { id: "pickup" }], remote: { days: input.days ?? 7 } } },
    document: { documentElement: { lang }, hidden: false, addEventListener: () => undefined, getElementById: (id: string) => (id === "cart-details" ? details : null), body: { appendChild: () => el() },
      createElement: () => { const node = el(); made.push(node); return node; },
      querySelector: (selector: string) => {
        if (selector === '#cart-receive [aria-pressed="true"]') return { dataset: { mode: ["dine_in", "delivery", "pickup"].indexOf(state.mode) },
          hasAttribute: (name: string) => name === "aria-label" && state.blocked };
        if (selector === "#cart-receive") return receive;
        if (selector === "#cart-details") return details;
        if (selector === "#cart-summary") return foot;
        if (selector === "#cart-summary .cart-confirm") return confirm;
        if (selector === "#cart-summary .cart-status") return status;
        if (selector === "#cart-items") return list;
        if (selector === ".cart-page") return page;
        if (selector === '.tab[data-index="1"]') return { click: () => { state.menuTab += 1; } };
        return null;
      } },
    addEventListener: () => undefined,
    setTimeout: (fn: () => void, ms: number) => timers.push({ fn, ms }), clearTimeout: () => { timers.length = 0; },
    MutationObserver: class { constructor(private readonly fn: () => void) {} observe(on: unknown) { (on === receive ? labelled : observers).push(this.fn); } disconnect() {} },
    SiteCopy: { t: (text: string) => (text === "Sold out" && lang === "ar" ? "نفد" : text) },
    SiteEscape: { html: (value: string) => value },
    SiteMenuCheck: () => { state.menuChecks += 1; },
    ...(input.stops ? { SiteVersion: [JSON.stringify(input.stops), { get: () => null }, 0] } : {}),
    ...(input.serverAt ? { SiteVersion: ["", { get: () => new Date(cairo(input.serverAt!)).toUTCString() }, clock.now] } : {}),
    clock,
  };
  globals.window = globals;
  const vm = createContext(globals);
  runInContext("Date.now = () => clock.now;", vm);
  runInContext(read("open-status.js"), vm);
  if (times) for (const file of ["menu-times.js", "menu-times-view.js"]) runInContext(read(file), vm);
  runInContext(read("cart-time.js"), vm);
  const split = () => (globals as unknown as { SiteSplit: { rows(items: Line[], lineOf: (one: Line) => number): Row[] | undefined } }).SiteSplit;
  if (input.group) {
    const members = Object.keys(input.group).map((name) => ({ id: name, name }));
    const from = Object.fromEntries(members.map(({ id }, n) => [id, { n, lines: Object.entries(input.group![id]!).map(([productId, qty]) => [JSON.stringify([productId, []]), qty]) }]));
    const saved: Record<string, string> = { "nextap:group:demo": JSON.stringify({ at: clock.now, members, from }) };
    Object.assign(globals, { localStorage: { getItem: (key: string) => saved[key] ?? null, setItem: (key: string, value: string) => { saved[key] = value; } }, saved, ITEMS: stored });
    (globals.__nextapSiteData as { catalog: { pageId?: string } }).catalog.pageId = "demo";
    runInContext(read("cart-split.js"), vm);
    const cart = read("cart.js"), at = cart.indexOf("    const change = ({ it, who }, n) => {");
    runInContext(`globalThis.change = ${cart.slice(at + "    const change = ".length, cart.indexOf("\n    };", at))}\n    };`, vm);
  }
  const set: Time[] = [];
  const setTime = (at: string, words: string, due: number) => { set.push({ at, words, due }); details.at = at; sync(); };
  // cart.js's paint: the saved cart read again (sold out marked), this file's mark, then the foot
  function sync() {
    state.painted += 1;
    items.length = 0;
    items.push(...stored.map((one) => ({ ...one, out: products.find((p) => p.id === one.productId && "soldOutUntilUtc" in p) ? true : undefined })));
    api().mark(items);
    draw();
    confirm.textContent = "Send order";
    note.textContent = items.some((one) => one.out) ? "Remove the sold-out item to send the rest." : "";
    api().stub(setTime);
  }
  const api = () => (globals as unknown as { SiteCartTimes: Api }).SiteCartTimes;
  globals.Cart = { sync };
  runInContext(read("menu-times-cart.js"), vm);
  const link = () => { const last = note.after_ as ReturnType<typeof el> | null; return last && !last.removed ? last : null; };
  const relabel = (blocked: boolean) => { state.blocked = blocked; labelled.forEach((fn) => fn()); };
  return { api: api(), items, note, confirm, fees, total, status, page, state, details, clock, timers, set, link, sync, relabel, vm: globals,
    whys: () => items.map((one) => one.off ?? (one.out ? "sold out" : "")) };
}

describe("an order for now, at the server's own edge", () => {
  const moments = ["2027-01-12T07:59:00", "2027-01-12T08:00:00", "2027-01-12T11:59:00", "2027-01-12T12:00:00", "2027-01-12T12:14:00",
    "2027-01-12T12:15:00.000", "2027-01-12T12:15:00.001", "2027-01-12T12:16:00"];
  const server = (wall: string, productId = "croissant") => servedAt({ menuTimes, categories }, ZONE, menuMoment(null, cairo(wall)))(products.find((one) => one.id === productId)!) === null;

  it("greys the line exactly when the server would refuse it", () => {
    expect(moments.map((wall) => boot({ at: wall }).api.fits([line("croissant")]))).toEqual(moments.map((wall) => server(wall)));
    expect(moments.map((wall) => boot({ at: wall }).api.fits([line("croissant")]))).toEqual([false, true, true, true, true, true, false, false]);
  });

  it("wakes once for that edge, and greys then with the page open", () => {
    const p = boot({ at: "2027-01-12T11:00:00" });
    expect(p.whys()).toEqual(["", ""]);
    expect(p.timers).toHaveLength(1);
    expect(p.clock.now + p.timers[0]!.ms).toBe(cairo("2027-01-12T12:15:00") + 201);
    p.clock.now += p.timers[0]!.ms;
    p.timers[0]!.fn();
    expect(p.whys()).toEqual(["Breakfast ended at 12:00 PM", ""]);
    // a cart painted just after the start still knows its end
    const early = boot({ at: "2027-01-12T08:05:00" });
    expect(early.clock.now + early.timers[0]!.ms).toBe(cairo("2027-01-12T12:15:00") + 201);
  });

  it("takes the server's clock over a phone set wrong, once the page has it", () => {
    expect(boot({ at: "2027-01-12T11:00:00", serverAt: "2027-01-12T12:30:00" }).whys()[0]).toBe("Breakfast ended at 12:00 PM");
  });
});

describe("the grey line and its button", () => {
  it("says why, leaves the foot with one button, and that button only removes", () => {
    const p = boot({ at: "2027-01-12T12:30:00", mode: "dine_in" });
    expect(p.whys()).toEqual(["Breakfast ended at 12:00 PM", ""]);
    expect(p.items[0]!.out).toBeTruthy();   // cart.js: grey, not counted, not sent
    expect([p.note.textContent, p.confirm.textContent, p.confirm.attrs["aria-disabled"], p.link()]).toEqual(["Remove it to send the rest.", "Remove it and continue", false, null]);
    expect(p.api.fix()).toBe(true);
    expect([p.items.map((one) => one.productId), p.state.menuTab, p.set, p.confirm.textContent]).toEqual([["coffee"], 0, [], "Send order"]);
  });

  it("takes out two at once", () => {
    const p = boot({ at: "2027-01-12T12:30:00", mode: "dine_in", cart: [line("croissant"), line("eggs"), line("coffee")] });
    expect([p.note.textContent, p.confirm.textContent]).toEqual(["Remove them to send the rest.", "Remove them and continue"]);
    p.api.fix();
    expect(p.items.map((one) => one.productId)).toEqual(["coffee"]);
  });

  it("with nothing left to order: says so, no money, and the button goes to the menu", () => {
    const p = boot({ at: "2027-01-12T12:30:00", mode: "dine_in", cart: [line("croissant"), line("eggs")] });
    expect([p.note.textContent, p.confirm.textContent, p.fees.hidden, p.total.attrs.value]).toEqual(["Nothing here can be ordered now.", "Empty cart, see the menu", true, 0]);
    p.api.fix();
    expect([p.items, p.state.menuTab]).toEqual([[], 1]);
  });

  it("leaves a sold-out line to the cart's own words: sold out wins, also over off", () => {
    const p = boot({ at: "2027-01-12T12:30:00", cart: [line("roll"), line("croissant")] });
    expect(p.whys()).toEqual(["sold out", "Breakfast ended at 12:00 PM"]);
    expect([p.note.textContent, p.confirm.textContent]).toEqual(["Remove the sold-out item to send the rest.", "Send order"]);
    expect([p.api.fix(), p.status.textContent, p.items.length]).toEqual([true, "Sold out: Roll", 2]);
    // a line greyed here that the menu then marks sold out stays sold out
    const grey = boot({ at: "2027-01-12T12:30:00", cart: [line("croissant")] });
    grey.items[0]!.out = true;
    grey.api.mark(grey.items);
    expect([grey.items[0]!.out, grey.items[0]!.off]).toEqual([true, undefined]);
  });

  it("names the friend whose item it is", () => {
    const p = boot({ at: "2027-01-12T12:30:00", mode: "dine_in", friends: { "croissant|": "Omar" } });
    expect([p.note.textContent, p.confirm.textContent]).toEqual(["\u2068Omar\u2069's Croissant: Breakfast ended at 12:00 PM.", "Remove it and continue"]);
  });

  it("follows an extra that is another item, and a meal deal's every item, as the server prices them", () => {
    const eggs = line("tea", "Tea", [{ name: "Add", value: "Eggs" }]), mint = line("tea", "Tea", [{ name: "Add", value: "Mint" }]), deal = line("__bundle_offer_0");
    const source: PricingSource = { products: products as never, categories, offers, liveOffers: null, charges: null, deals: [], best: false, currency: "EGP", menuTimes };
    for (const wall of ["2027-01-12T09:00:00", "2027-01-12T13:30:00"]) {
      const priced = priceOrder(source, [eggs, mint, deal].map((one) => ({ id: one.productId, name: one.name, quantity: 1, options: one.options.map((o) => `${o.name}: ${o.value}`) })),
        { mode: "pickup", now: new Date(cairo(wall)), timeZone: ZONE, language: "en" })!;
      const p = boot({ at: wall });
      expect([eggs, mint, deal].map((one) => p.api.fits([one])), wall).toEqual(priced.lines.map((one) => one.problem !== "off_time"));
    }
    expect(boot({ at: "2027-01-12T13:30:00", cart: [eggs, deal] }).whys()).toEqual(["Eggs: Breakfast ended at 12:00 PM", "Breakfast ended at 12:00 PM"]);
  });

  it("speaks Arabic", () => {
    const one = boot({ at: "2027-01-12T12:30:00", lang: "ar", mode: "dine_in" });
    expect([one.whys()[0], one.note.textContent, one.confirm.textContent]).toEqual(["انتهى الفطار الساعة 12:00 م", "احذفه لترسل الباقي.", "احذفه وأكمل"]);
    const two = boot({ at: "2027-01-12T12:30:00", lang: "ar", mode: "dine_in", cart: [line("croissant"), line("eggs"), line("coffee")] });
    expect([two.note.textContent, two.confirm.textContent]).toEqual(["احذفهما لترسل الباقي.", "احذفهما وأكمل"]);
    const all = boot({ at: "2027-01-12T12:30:00", lang: "ar", mode: "pickup", cart: [line("croissant")] });
    expect([all.note.textContent, all.confirm.textContent, all.link()?.textContent]).toEqual(["لا يمكن طلب أي صنف هنا الآن.", "أفرغ السلة وشاهد القائمة", "اطلب غدًا، 8:00 ص"]);
    const later = boot({ at: "2027-01-12T09:00:00", lang: "ar", picked: "2027-01-12T20:00" });
    expect([later.whys()[0], later.note.textContent, later.confirm.textContent]).toEqual(["لا يُقدَّم الساعة 8:00 م", "الفطار يُقدَّم حتى 12:00 م.", "غيّر إلى اليوم، 11:45 ص"]);
    expect(boot({ at: "2027-01-12T12:30:00", lang: "ar", friends: { "croissant|": "عمر" } }).note.textContent).toBe("Croissant لـ\u2068عمر\u2069: انتهى الفطار الساعة 12:00 م.");
  });
});

describe("under a special menu", () => {
  // January 12, 2027 is a Tuesday: soup is on its menu, coffee is all day and has no time to name
  const times: MenuTime[] = [menuTimes[0]!, { ...menuTimes[1]!, name: t("Tuesday menu", "قائمة الثلاثاء"), days: [2], hours: [[600, 600]], only: true }];
  it.each([["en", "Tomorrow 10:00 AM"], ["ar", "غدًا 10:00 ص"]] as const)("says when an all day item is back, in %s", (lang, back) => {
    const p = boot({ at: "2027-01-12T12:00:00", lang, times, cart: [line("coffee"), line("soup")] });
    expect(p.whys()).toEqual([back, ""]);
  });
  it("names the item, not the menu that took its place, when only the server knows", () => {
    const p = boot({ at: "2027-01-12T12:00:00", times: null, cart: [line("coffee"), line("soup")] });
    p.page.off = { off: [{ name: "Coffee", time: "Tuesday menu", next: "2027-01-13T10:00", only: true }] };
    expect([p.api.said(), p.whys()]).toEqual([true, ["Coffee is not served now", ""]]);
  });
});

describe("delivery and pickup", () => {
  it("offers the next time that fits every item while the order is for now, and takes it on a tap", () => {
    const p = boot({ at: "2027-01-12T12:30:00" });
    expect([p.link()?.textContent, p.confirm.textContent]).toEqual(["Order for tomorrow, 8:00 AM", "Remove it and continue"]);
    p.link()!.clicks[0]!();
    expect(p.set).toEqual([{ at: "2027-01-13T08:00", words: "Tomorrow, 8:00 AM", due: cairo("2027-01-13T08:00:00") }]);
    expect([p.whys(), p.confirm.textContent, p.link()]).toEqual([["", ""], "Send order", null]);
  });

  it("judges a picked time by that time alone, with no 15 minutes, as the server does", () => {
    const server = (due: string) => servedAt({ menuTimes, categories }, ZONE, menuMoment(cairo(due), cairo("2027-01-12T09:00:00")))(products[0]!) === null;
    const picks = ["2027-01-13T07:59:00", "2027-01-13T08:00:00", "2027-01-13T11:59:00", "2027-01-13T12:00:00", "2027-01-13T12:14:00"];
    expect(picks.map((due) => boot({ at: "2027-01-12T09:00:00", picked: due.slice(0, 16) }).whys()[0] === "")).toEqual(picks.map(server));
    expect(picks.map(server)).toEqual([false, true, true, false, false]);
  });

  it("under a picked time that does not fit, the button changes it to the fitting time closest to it", () => {
    const p = boot({ at: "2027-01-12T09:00:00", picked: "2027-01-12T20:00" });
    expect([p.whys()[0], p.note.textContent, p.confirm.textContent]).toEqual(["Not served at 8:00 PM", "Breakfast is served until 12:00 PM.", "Change to today, 11:45 AM"]);
    expect(p.api.fix()).toBe(true);
    expect([p.set.map((one) => one.at), p.items.length, p.confirm.textContent]).toEqual([["2027-01-12T11:45"], 2, "Send order"]);
    expect(boot({ at: "2027-01-12T09:00:00", picked: "2027-01-13T06:00" }).confirm.textContent).toBe("Change to tomorrow, 8:00 AM");
  });

  it("offers nothing to a table order, with later times off, or when no time fits them all", () => {
    for (const p of [boot({ at: "2027-01-12T12:30:00", mode: "dine_in" }), boot({ at: "2027-01-12T12:30:00", days: 0 })]) {
      expect([p.link(), p.confirm.textContent]).toEqual([null, "Remove it and continue"]);
    }
    const never = boot({ at: "2027-01-12T12:30:00", cart: [line("croissant"), line("soup")] });
    expect([never.link(), never.confirm.textContent]).toEqual([null, "Empty cart, see the menu"]);
  });

  it("gives the item window the same answer: whether a set fits, and the next time that does", async () => {
    const p = boot({ at: "2027-01-12T12:30:00" });
    expect([p.api.fits([line("croissant")]), p.api.fits([line("croissant")], "2027-01-13T09:00"), p.api.fits([line("croissant")], "2027-01-13T09:00", "dine_in"), p.api.fits([line("coffee")])])
      .toEqual([false, true, false, true]);
    expect((await p.api.next([line("croissant"), line("coffee")]))?.at).toBe("2027-01-13T08:00");
    expect((await p.api.next([line("soup")]))?.at).toBe("2027-01-12T13:00");
    expect(await p.api.next([line("croissant"), line("soup")])).toBeNull();
    expect(await p.api.next([line("croissant")], "dine_in")).toBeNull();
  });

  it("keeps to the order times the café allows: a paused type is not offered before it is back", async () => {
    const p = boot({ at: "2027-01-12T09:00:00", cart: [line("soup")], stops: { pickup: { until: cairo("2027-01-12T15:05:00") } } });
    expect((await p.api.next([line("soup")]))?.at).toBe("2027-01-12T15:30");
  });
});

describe("the server's word (429 off_time)", () => {
  /** The server's own refusal of the cart at its own moment, on the café's published menu. */
  const refusal = (lines: Line[], wall: string, language: "en" | "ar" = "en", due: string | null = null) => {
    const source: PricingSource = { products: products as never, categories, offers, liveOffers: null, charges: null, deals: [], best: false, currency: "EGP", menuTimes };
    const sent = lines.map((one) => ({ id: one.productId, name: one.name, quantity: 1, options: one.options.map((o) => `${o.name}: ${o.value}`) }));
    const served = menuMoment(due ? cairo(due) : null, cairo(wall));
    const priced = priceOrder(source, sent, { mode: "pickup", now: new Date(cairo(wall)), timeZone: ZONE, language, served })!;
    return offTimeRefusal(priced.lines, sent, { language, now: cairo(wall), timeZone: ZONE, moment: served })!;
  };
  const cart = [line("croissant"), line("tea", "Tea", [{ name: "Add", value: "Eggs" }]), line("tea", "Tea", [{ name: "Add", value: "Mint" }])];

  it("greys what it names, with the same button, though this phone thinks it is on", () => {
    const p = boot({ at: "2027-01-12T11:50:00", cart });
    expect(p.whys()).toEqual(["", "", ""]);
    p.page.off = refusal(cart, "2027-01-12T12:20:00");
    expect(p.api.said()).toBe(true);
    expect(p.whys()).toEqual(["Breakfast is not served now", "Breakfast is not served now", ""]);
    expect([p.confirm.textContent, p.link()?.textContent, p.page.off]).toEqual(["Remove them and continue", "Order for tomorrow, 8:00 AM", null]);
    expect(p.api.said()).toBe(false);   // one answer, once
    p.api.fix();
    expect(p.items.map((one) => one.key)).toEqual(["tea|Mint"]);
  });

  it("does the same on a page published before the menu had times", () => {
    const p = boot({ at: "2027-01-12T12:20:00", times: null, mode: "dine_in" });
    p.page.off = refusal([line("croissant"), line("coffee")], "2027-01-12T12:20:00");
    expect(p.api.said()).toBe(true);
    expect([p.whys(), p.confirm.textContent]).toEqual([["Breakfast is not served now", ""], "Remove it and continue"]);
  });

  it("keeps a picked time's refusal to that time", () => {
    const p = boot({ at: "2027-01-12T09:00:00", times: null, picked: "2027-01-12T20:00" });
    p.page.off = refusal([line("croissant")], "2027-01-12T09:00:00", "en", "2027-01-12T20:00:00");
    p.api.said();
    expect(p.whys()[0]).toBe("Not served at 8:00 PM");
    p.details.at = "";
    p.sync();
    expect(p.whys()[0]).toBe("");
  });

  it("leaves the server's words up when something sold out was said too", () => {
    const p = boot({ at: "2027-01-12T11:50:00", cart: [line("croissant")] });
    const sold = refusal([line("croissant"), line("roll")], "2027-01-12T12:20:00");
    p.page.off = sold;
    expect(sold.message.startsWith("Sold out: Roll")).toBe(true);
    expect([p.api.said(), p.state.menuChecks, p.whys()[0]]).toEqual([false, 1, "Breakfast is not served now"]);
  });
});

describe("suggestions, and what a page without times gets", () => {
  it("never offers an off item: no 15 minutes there, and the empty cart can say why", () => {
    const p = boot({ at: "2027-01-12T12:05:00" });
    expect([p.api.off("croissant"), p.api.off("coffee"), p.api.fits([line("croissant")])]).toEqual([true, false, true]);
    const named = { productId: "croissant", name: "Croissant", options: [] };
    p.api.off(named);
    expect(named.name).toBe("Croissant (Breakfast ended at 12:00 PM)");
  });

  it("gives no free item or loyalty gift on a grey line: the sums that would give it never see the line", () => {
    const p = boot({ at: "2027-01-12T12:30:00" }), cart = read("cart.js");
    const filter = /const validItems = \(\) => (ITEMS\.filter\(.*?\))\.map\(/.exec(cart)![1]!;
    expect(cart).toContain("window.SiteGiftLine || SiteCartOrder).amounts(validItems(),");
    const left = runInContext(filter, createContext({ ITEMS: p.items, PRODUCTS: [], SiteCartOrder: { isValidLine: () => true } })) as Line[];
    expect([p.items.map((one) => one.productId), left.map((one) => one.productId)]).toEqual([["croissant", "coffee"], ["coffee"]]);
  });

  it("is loaded by cart.js only for a menu with times or the server's off_time, and every hook asks first", () => {
    const cart = read("cart.js");
    expect(cart).toContain("if (SITE_RAW.catalog.menuTimes) lateFile('menu-times-cart');");
    expect(cart).toContain("if (reply.off && (cartPage.off = reply, lateFile('menu-times-cart'), window.SiteCartTimes?.said())) return;");
    expect(cart.match(/SiteCartTimes\??\.\w+/g)).toEqual(["SiteCartTimes?.stub", "SiteCartTimes?.mark", "SiteCartTimes?.fix", "SiteCartTimes?.said"]);
    for (const file of ["lazy-loader.js", "gift-line.js", "empty-cart.js", "phone.js"]) expect(read(file), file).not.toMatch(/SiteCartTimes\./);
    expect(read("lazy-loader.js")).not.toContain("menu-times-cart");
  });
});

describe("the time offered nearest a menu time's end (owner, Dec 30: 15 minutes before it)", () => {
  const takes = (p: ReturnType<typeof boot>) => { p.api.fix(); return p.set[0]?.at; };
  const night: MenuTime[] = [{ id: "b", name: t("Supper", "العشا"), hours: [[1200, 120]] }];

  it("is what the button gives under a picked time that does not fit, and the server takes it", () => {
    const p = boot({ at: "2027-01-12T09:00:00", picked: "2027-01-12T17:00" });
    expect(p.confirm.textContent).toBe("Change to today, 11:45 AM");
    expect(takes(p)).toBe("2027-01-12T11:45");
    expect(p.whys()).toEqual(["", ""]);
    const source: PricingSource = { products: products as never, categories, offers, liveOffers: null, charges: null, deals: [], best: false, currency: "EGP", menuTimes };
    const priced = priceOrder(source, [{ id: "croissant", name: "Croissant", quantity: 1, options: [] }],
      { mode: "pickup", now: new Date(cairo("2027-01-12T09:00:00")), timeZone: ZONE, language: "en", served: menuMoment(cairo("2027-01-12T11:45:00"), cairo("2027-01-12T09:00:00")) })!;
    expect(priced.lines[0]!.problem).toBeUndefined();
  });

  it("lands on the right day when the end is past midnight", () => {
    const p = boot({ at: "2027-01-12T22:00:00", times: night, picked: "2027-01-13T03:00" });
    expect([p.confirm.textContent, takes(p)]).toEqual(["Change to tonight, 1:45 AM", "2027-01-13T01:45"]);
  });

  it("is not offered when it is too soon, or under a stop: the next allowed time that fits is", () => {
    const soon = boot({ at: "2027-01-12T11:20:00", picked: "2027-01-12T17:00" });
    expect(takes(soon)).toBe("2027-01-13T08:00");
    const stopped = boot({ at: "2027-01-12T10:00:00", picked: "2027-01-12T17:00", stops: { pickup: { from: cairo("2027-01-12T09:00:00"), until: cairo("2027-01-12T11:50:00") } } });
    expect(takes(stopped)).toBe("2027-01-13T08:00");
  });

  it("must fit every line, and the next time asked without a picked one is still the earliest", async () => {
    // breakfast and lunch never meet: nothing to change to
    expect(boot({ at: "2027-01-12T09:00:00", picked: "2027-01-12T19:00", cart: [line("croissant"), line("soup"), line("coffee")] }).confirm.textContent).toBe("Remove them and continue");
    expect((await boot({ at: "2027-01-12T11:00:00" }).api.next([line("croissant"), line("coffee")]))?.at).toBe("2027-01-12T11:30");
  });
});

describe("a stop or closed hours, which order-times.js says by labelling the chosen type", () => {
  it("wins over the grey line whole: no note of this file's, no button of its own, no link", () => {
    for (const mode of ["dine_in", "delivery", "pickup"] as const) {
      const p = boot({ at: "2027-01-12T12:30:00", mode, blocked: true });
      expect([p.whys()[0], p.note.textContent, p.note.hidden, p.confirm.textContent, p.link()], mode).toEqual(["Breakfast ended at 12:00 PM", "", true, "Send order", null]);
    }
    // a picked time that does not fit: no "Change to" either
    const picked = boot({ at: "2027-01-12T09:00:00", picked: "2027-01-12T17:00", blocked: true });
    expect([picked.note.textContent, picked.confirm.textContent]).toEqual(["", "Send order"]);
    // a sold-out line keeps the cart's own words, stopped or not
    expect(boot({ at: "2027-01-12T12:30:00", cart: [line("roll"), line("croissant")], blocked: true }).note.textContent).toBe("Remove the sold-out item to send the rest.");
  });

  it("is followed when it starts and when it ends with the cart open, painting once each", () => {
    const p = boot({ at: "2027-01-12T12:30:00", mode: "pickup" }), painted = p.state.painted;
    expect(p.confirm.textContent).toBe("Remove it and continue");
    p.relabel(true);
    p.relabel(true);   // order-times.js writes the same label again on every paint
    expect([p.note.textContent, p.confirm.textContent, p.link(), p.state.painted - painted]).toEqual(["", "Send order", null, 1]);
    p.relabel(false);
    expect([p.note.textContent, p.confirm.textContent, p.state.painted - painted]).toEqual(["Remove it to send the rest.", "Remove it and continue", 2]);
  });
});

describe("the phone's judge and the server's, on the same cases", () => {
  const source: PricingSource = { products: products as never, categories, offers, liveOffers: null, charges: null, deals: [], best: false, currency: "EGP", menuTimes };
  const price = (lines: Line[], wall: string, due: string | null = null, gift?: { on: object; name: string }) => priceOrder(source,
    lines.map((one) => ({ id: one.productId, name: one.name, quantity: one.qty ?? 1, options: one.options.map((o) => `${o.name}: ${o.value}`) })),
    { mode: "pickup", now: new Date(cairo(wall)), timeZone: ZONE, language: "en", served: menuMoment(due ? cairo(due) : null, cairo(wall)), ...(gift ? { gift: gift as never } : {}) })!;
  const at = (time: string) => `2027-01-12T${time}:00`;
  // an order for now: at the end, inside the 15 minutes, on their edge and past them; then a picked time, which has none
  const moments: Array<[string, string?]> = [["11:59"], ["12:00"], ["12:14"], ["12:15"], ["12:16"], ["09:00", "11:45"], ["09:00", "12:00"], ["09:00", "12:10"], ["09:00", "20:00"]];
  const same = (lines: Line[]) => moments.map(([now, due]) => {
    const phone = boot({ at: at(now), picked: due ? `2027-01-12T${due}` : "", cart: lines });
    const server = price(lines, at(now), due ? at(due) : null).lines.map((one) => one.problem === "off_time");
    expect(phone.items.map((one) => Boolean(one.off)), `${now} ${due ?? ""}`).toEqual(server);
    expect(lines.map((one) => !phone.api.fits([one])), `${now} ${due ?? ""} fits`).toEqual(server);
    return server.map((off) => (off ? "off" : "on")).join(" ");
  });
  const ON = "on", OFF = "off";

  it("an extra that is another item, in either language", () => {
    const lines = [line("tea", "Tea", [{ name: "Add", value: "Eggs" }]), line("tea", "Tea", [{ name: "إضافة", value: "بيض" }]), line("tea", "Tea", [{ name: "Add", value: "Mint" }])];
    const off = `${OFF} ${OFF} ${ON}`, on = `${ON} ${ON} ${ON}`;
    expect(same(lines)).toEqual([on, on, on, on, off, on, off, off, off]);
  });

  it("a meal deal with one member off, and an extra inside a meal deal", () => {
    const lines = [line("__bundle_offer_0"), line("__bundle_offer_1", "Coffee box", [{ name: "Side", value: "Eggs" }]), line("__bundle_offer_1", "Coffee box", [{ name: "Side", value: "None" }])];
    const off = `${OFF} ${OFF} ${ON}`, on = `${ON} ${ON} ${ON}`;
    expect(same(lines)).toEqual([on, on, on, on, off, on, off, off, off]);
  });

  it("a gift that gives an off item free: not given on either side, the bills agree, and Add never offers the item", () => {
    const gift = { deal: { kind: "buy_get", productIds: ["coffee"], freeIds: ["croissant"], buy: 1, get: 1, pct: 100 } };
    const sums = createContext({ Date, JSON, Math });
    (sums as { window?: unknown }).window = sums;
    for (const file of ["../profile-cart-routing.js", "cart-order.js", "gift.js"]) runInContext(read(file), sums);
    const { SiteGift } = sums as unknown as { SiteGift: { amounts(lines: object[], charges: object, mode: string, gift: object, now: Date): { totalMinor: number; deals: Array<{ kind: string }> } } };
    const seen = ["09:00", "12:10", "12:30"].map((time) => {
      const cart = [line("croissant"), line("coffee")], p = boot({ at: at(time), cart });
      const server = price(cart, at(time), null, { on: gift, name: "Croissant" });
      const kept = p.items.filter((one) => !one.out);
      const phone = SiteGift.amounts(kept.map((one) => ({ productId: one.productId, priceMinor: 1000, qty: 1 })), {}, "pickup", { ...gift, name: "Gift" }, new Date(cairo(at(time))));
      expect(phone.totalMinor, time).toBe(server.totalMinor);
      return [server.offers.some((one) => one.id === "loyalty-gift"), phone.deals.some((one) => one.kind === "gift"), server.lines[0]!.problem ?? "", server.totalMinor, p.api.off("croissant")];
    });
    // inside the 15 minutes the server still takes it for now, but nothing new is offered
    expect(seen).toEqual([[true, true, "", 1000, false], [true, true, "", 1000, true], [false, false, "off_time", 1000, true]]);
  });

  it("a friend with two items of which one ended: the button takes only that one, and the shares are the server's bill", () => {
    const priced = (id: string) => ({ ...line(id), qty: 2, price: 10 });
    const p = boot({ at: at("12:30"), cart: [priced("croissant"), priced("coffee")], group: { Mona: { croissant: 1, coffee: 1 } } });
    const vm = p.vm as { SiteCartOrder?: unknown; saved: Record<string, string>; SiteSplit: { rows(items: Line[], lineOf: (one: Line) => number): Row[]; shares(list: object[], plain: object, fees: object, total: number): Array<{ total: number }> } };
    const people = () => {
      const rows = vm.SiteSplit.rows(p.items, (one) => one.price! * one.qty!);
      const list = [...new Set(rows.map((row) => row.who))].map((who) => ({ id: who, rows: rows.filter((row) => row.who === who).map((row) => ({ ...row, valid: !row.it.out })) }));
      const bill = price(p.items.filter((one) => !one.out), at("12:30")).totalMinor;
      const shares = vm.SiteSplit.shares(list, { deals: [], deliveryFeeMinor: 0, serviceMinor: 0, taxMinor: 0, totalMinor: bill }, {}, bill);
      return { who: rows.map((row) => `${row.who || "You"} ${row.qty} ${row.it.productId}`), shares: shares.map((one) => one.total), bill };
    };
    expect(p.note.textContent).toBe("\u2068Mona\u2069's Croissant: Breakfast ended at 12:00 PM.");
    expect(people()).toEqual({ who: ["You 1 croissant", "You 1 coffee", "Mona 1 croissant", "Mona 1 coffee"], shares: [1000, 1000], bill: 2000 });
    p.api.fix();
    expect(people()).toEqual({ who: ["You 1 coffee", "Mona 1 coffee"], shares: [1000, 1000], bill: 2000 });
    expect(JSON.parse(vm.saved["nextap:group:demo"]!).from.Mona.lines).toEqual([[JSON.stringify(["coffee", []]), 1]]);
    expect([p.confirm.textContent, p.note.textContent]).toEqual(["Send order", ""]);
  });
});
