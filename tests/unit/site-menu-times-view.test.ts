// Menu times on the guest menu (public site menu-times-view.js, over the rule in menu-times.js): the order of sections, items and
// offers, the words in English and Arabic on the café's clock, the grey card, and a time that ends with the page open. The scripts run
// as the page loads them, over a small stand-in for catalog.js's lists and functions and for the DOM. Excludes the rule itself
// (menu-times.test.ts), which files a page loads (site-lazy-loader.test.ts) and how it looks, which needs a browser. At the end: the
// owner's preview at an hour (editor/menu-times-preview.js) over the same scripts.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { afterEach, describe, expect, it } from "vitest";

const site = (file: string) => readFileSync(new URL(`../../workers/phase1-foundation/public/profile-assets/site/${file}`, import.meta.url), "utf8");

/** Just enough of an element: class selectors, children, attributes. */
class El {
  children: El[] = [];
  parent: El | null = null;
  className = "";
  textContent = "";
  hidden = false;
  dataset: Record<string, string> = {};
  attrs = new Map<string, string>();
  scrollLeft = 0;
  offsetLeft = 0;
  offsetWidth = 0;
  clientWidth = 0;
  constructor(className = "", ...children: El[]) { this.className = className; this.append(...children); }
  private names() { return this.className.split(" ").filter(Boolean); }
  classList = {
    contains: (name: string) => this.names().includes(name),
    add: (name: string) => { if (!this.names().includes(name)) this.className = [...this.names(), name].join(" "); },
    remove: (name: string) => { this.className = this.names().filter((one) => one !== name).join(" "); },
    toggle: (name: string, on: boolean) => { if (on) this.classList.add(name); else this.classList.remove(name); },
  };
  append(...nodes: El[]) { for (const node of nodes) { node.remove(); node.parent = this; this.children.push(node); } }
  appendChild(node: El) { this.append(node); return node; }
  after(node: El) { node.remove(); node.parent = this.parent; this.parent?.children.splice(this.parent.children.indexOf(this) + 1, 0, node); }
  before() {}
  replaceChildren(...nodes: El[]) { [...this.children].forEach((node) => node.remove()); this.append(...nodes); }
  replaceWith(node: El) { this.after(node); this.remove(); }
  get isConnected() { return Boolean(this.parent); }
  remove() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; }
  get firstChild() { return this.children[0]; }
  get lastChild() { return this.children.at(-1); }
  querySelectorAll(selector: string): El[] {
    const own = selector.startsWith(":scope > ");
    const name = selector.slice(own ? 10 : 1);
    return this.children.flatMap((child) => [...(child.classList.contains(name) ? [child] : []), ...(own ? [] : child.querySelectorAll(selector))]);
  }
  querySelector(selector: string) { return this.querySelectorAll(selector)[0] ?? null; }
  setAttribute(name: string, value: string) { this.attrs.set(name, value); }
  getAttribute(name: string) { return this.attrs.get(name) ?? null; }
  toggleAttribute() {}
  addEventListener() {}
}

const t = (en: string, ar: string) => ({ en, ar });
const menuTimes = [
  { id: "b", name: t("Breakfast", "الفطار"), hours: [[480, 720]] },
  { id: "l", name: t("Lunch", "الغدا"), hours: [[780, 1020]] },
  { id: "d", name: t("Dinner", "العشا"), hours: [[1080, 60]] },
  { id: "f", name: t("Friday feast", "لمّة الجمعة"), hours: [[780, 1020]], days: [5] },
];
const categories = [
  { id: "bf", title: t("Breakfast", "الفطار"), times: ["b"] },
  { id: "coffee", title: t("Coffee", "القهوة") },
  { id: "lunch", title: t("Lunch", "الغدا"), times: ["l"] },
  { id: "dinner", title: t("Dinner", "العشا"), times: ["d"] },
  { id: "fri", title: t("Friday feast", "لمّة الجمعة"), times: ["f"] },
];
const product = (id: string, categoryIds: string[], extra: object = {}) => ({ id, categoryIds, priceMinor: 5000, ...extra });
const products = [
  product("toast", ["bf"]), product("flat", ["coffee"]), product("blend", ["coffee", "bf"]), product("affogato", ["coffee"], { times: ["d"] }),
  product("soup", ["lunch"]), product("stew", ["dinner"]), product("share", ["fri"]),
];
const offers = [{ productIds: ["stew", "flat"] }, { productIds: ["toast", "flat"] }, { productIds: ["flat"] }];

/** A time on the café's clock: Cairo is UTC+2 in winter. January 13, 2027 is a Wednesday. */
const cairo = (wall: string) => Date.parse(`${wall}:00+02:00`);

type State = { on: boolean; starts: number | null; ends: number | null };
type View = {
  start(): void; on(id: string): boolean; off(p: { id: string }): boolean; label(id: string): string; state(id: string): State;
  section(id: string): State | null; line(s: State): string; nextLine(): string; later(s: State, where: string): string;
};

function boot({ at = "2027-01-13T10:00", language = "en", times = menuTimes as object[] | null, editor = false } = {}) {
  const clock = { now: cairo(at) };
  const timers: { fn: () => void; ms: number }[] = [];
  const heard = new Map<string, () => void>();
  const head = new El();
  const chosen: number[] = [], added: string[] = [];
  const listed = categories.filter((category) => times || !category.times);
  const CHIPS = [{ category: null, label: "All" }, ...listed.map((category) => ({ category: category.id, label: category.title.en }))];
  const chipButtons: El[] = [];
  const items = products.map((p) => ({ id: p.id }));
  const OFFERS = offers.map((_, n) => ({ cartProductId: `__bundle_offer_${n}`, image: `offer-${n}` }));
  const homeOffers = new El();
  const globals: Record<string, unknown> = {
    __nextapSiteData: { language, menuTimeZone: "Africa/Cairo", catalog: { categories, products, offers, menuTimes: times } },
    document: { head, hidden: false, createElement: () => new El(), getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener: (type: string, fn: () => void) => heard.set(type, fn) },
    addEventListener: (type: string, fn: () => void) => heard.set(type, fn),
    setTimeout: (fn: () => void, ms: number) => timers.push({ fn, ms }), clearTimeout: () => {},
    clock, EDITOR: editor, RTL: language === "ar" ? -1 : 1, CHIPS, chipButtons, chipIndex: 0, chipsEl: new El(), chipRuns: [], runner: new El(),
    items, OFFERS, PRODUCTS: [] as { nodes: El[] }[], pages: new Map(), shownPage: null, homeOffers, offersEl: null, turn: null, sw: null, scores: new Map(),
    productCard: (p: { id: string; soldOut?: boolean; photo?: string }) =>
      new El(`product${p.soldOut ? " is-sold-out" : ""}`, new El("pc", new El("product-info")), new El("product-add")),
    door: () => new El("door"),
    pageOf: (i: number) => Object.assign(new El("section", new El("big-word")), { list: [], i }),
    forAll: () => ({ list: items }), addCards: () => {}, showResults: () => {}, setChip: () => {},
    chooseChip: (i: number) => { chosen.push(i); }, endTurn: () => {},
    // the item window's own: the item it shows, its drawing, and catalog.js's loader of a script by name
    current: null as { id: string; options: object[] } | null, syncOptionGroups: () => {}, late: (name: string) => added.push(name),
  };
  globals.window = globals;
  const vm = createContext(globals);
  runInContext("Date.now = () => clock.now;", vm);
  for (const file of ["open-status.js", "menu-times.js", "menu-times-view.js"]) runInContext(site(file), vm);
  const view = globals.SiteMenuView as View;
  // catalog.js calls start() before it draws the strip, so the buttons are made in the order start() leaves
  const start = () => {
    view.start();
    chipButtons.push(...CHIPS.map((chip) => new El("chip", new El("chip-in", Object.assign(new El("chip-text"), { textContent: chip.label })))));
  };
  return {
    view, start, globals, head, timers, chosen, added, clock, CHIPS, chipButtons, items, OFFERS, homeOffers,
    /** The sections along the strip, an off one with the small words under its name. */
    strip: () => CHIPS.map((chip, k) => {
      const small = chipButtons[k]!.querySelector(".mt-time")?.textContent;
      return chipButtons[k]!.querySelector(".chip-text")!.textContent + (chipButtons[k]!.classList.contains("mt-off") ? ` (${small})` : "");
    }),
    card: (p: object) => (globals.productCard as (p: object) => El)(p),
    page: (i: number) => (globals.pageOf as (i: number) => El)(i),
    /** The page comes back to the front, as after a locked screen: the same check the timer makes. */
    wake: (wall: string) => { clock.now = cairo(wall); heard.get("visibilitychange")!(); },
    tap: (label: string) => (globals.chooseChip as (i: number) => void)(CHIPS.findIndex((chip) => chip.label === label)),
  };
}

const when = (card: El) => card.querySelector(".mt-when")?.lastChild?.textContent ?? "";
const lineOf = (page: El) => page.querySelector(":scope > .mt-line")?.lastChild?.textContent ?? "";

describe("menu times on the guest menu: the order", () => {
  it("puts the sections, items and offers that are on first, and the others by the next one to come on", () => {
    const page = boot();
    page.start();
    page.page(0);
    expect(page.strip()).toEqual(["All", "Breakfast", "Coffee", "Lunch (1:00 PM)", "Dinner (6:00 PM)", "Friday feast (Fridays)"]);
    expect(page.items.map((item) => item.id)).toEqual(["toast", "flat", "blend", "affogato", "soup", "stew", "share"].sort((a, b) => Number(!page.view.on(a)) - Number(!page.view.on(b))));
    expect(page.items.map((item) => item.id).slice(0, 3)).toEqual(["toast", "flat", "blend"]);
    expect(page.OFFERS.map((offer) => offer.cartProductId)).toEqual(["__bundle_offer_1", "__bundle_offer_2", "__bundle_offer_0"]);
  });
  it("leaves a section that is not on today until tomorrow behind the ones still to come", () => {
    const page = boot({ at: "2027-01-13T12:30" });
    page.start();
    page.page(0);
    expect(page.strip()).toEqual(["All", "Coffee", "Lunch (1:00 PM)", "Dinner (6:00 PM)", "Breakfast (Tomorrow)", "Friday feast (Fridays)"]);
  });
  it("does nothing on a menu without times, or in the owner's preview", () => {
    for (const page of [boot({ times: null }), boot({ editor: true })]) {
      const own = page.globals.productCard;
      page.view.start();
      expect(page.head.children).toHaveLength(0);
      expect(page.globals.productCard).toBe(own);
    }
  });
});

describe("menu times on the guest menu: the words", () => {
  const sectionLine = (at: string, id: string, language = "en") => { const { view } = boot({ at, language }); return view.line(view.section(id)!); };

  it("says until, from, tomorrow, the weekday and the days of a weekly time", () => {
    expect(sectionLine("2027-01-13T10:00", "bf")).toBe("Until 12:00 PM");
    expect(sectionLine("2027-01-14T00:30", "dinner")).toBe("Until 1:00 AM");
    expect(sectionLine("2027-01-13T10:00", "lunch")).toBe("From 1:00 PM");
    expect(sectionLine("2027-01-13T12:00", "bf")).toBe("Tomorrow 8:00 AM");
    expect(sectionLine("2027-01-13T10:00", "fri")).toBe("Fridays, 1:00 PM to 5:00 PM");
    expect(boot().view.label("share")).toBe("Fridays 1:00 PM");
    expect(boot().view.label("flat")).toBe("");
  });
  it("says the same in Arabic", () => {
    expect(sectionLine("2027-01-13T10:00", "bf", "ar")).toBe("حتى 12:00 م");
    expect(sectionLine("2027-01-13T10:00", "lunch", "ar")).toBe("من 1:00 م");
    expect(sectionLine("2027-01-13T12:00", "bf", "ar")).toBe("غدًا 8:00 ص");
    expect(sectionLine("2027-01-13T10:00", "fri", "ar")).toBe("الجمعة، من 1:00 م إلى 5:00 م");
    expect(boot({ at: "2027-01-13T12:30", language: "ar" }).view.nextLine()).toBe("الغدا من 1:00 م");
  });
  it("names the next time under All only while every timed item is off and one still starts today", () => {
    expect(boot().view.nextLine()).toBe("");                                                   // breakfast is on
    expect(boot({ at: "2027-01-13T12:30" }).view.nextLine()).toBe("Lunch from 1:00 PM");
  });

  const zone = process.env.TZ;
  afterEach(() => { process.env.TZ = zone; });
  it("is the café's clock, whatever zone the phone is in", () => {
    const words = () => ["bf", "lunch", "dinner", "fri"].map((id) => sectionLine("2027-01-13T10:00", id));
    const here = words();
    for (const away of ["America/New_York", "Asia/Tokyo", "Pacific/Kiritimati"]) {
      process.env.TZ = away;
      expect(words(), away).toEqual(here);
    }
    expect(here).toEqual(["Until 12:00 PM", "From 1:00 PM", "From 6:00 PM", "Fridays, 1:00 PM to 5:00 PM"]);
  });
});

describe("menu times on the guest menu: items", () => {
  it("keeps an item on through any of its sections, and greys one with its own time inside a section that is on", () => {
    const page = boot({ at: "2027-01-13T12:30" });
    page.start();
    expect(page.view.on("blend")).toBe(true);        // breakfast is over, coffee is all day
    const own = page.card({ id: "affogato" });
    expect(when(own)).toBe("From 6:00 PM");
    expect(own.querySelector(".pc")!.classList.contains("mt-off")).toBe(true);
    expect(own.querySelector(".product-add")!.hidden).toBe(true);
    const coffee = page.page(page.CHIPS.findIndex((chip) => chip.category === "coffee"));
    expect(coffee.classList.contains("mt-off")).toBe(false);
    expect(page.card({ id: "flat" }).querySelector(".product-add")!.hidden).toBe(false);
  });
  it("lets Sold out win: that card gets no time", () => {
    const page = boot();
    page.view.start();
    const card = page.card({ id: "soup", soldOut: true });
    expect(when(card)).toBe("");
    expect(card.querySelector(".pc")!.classList.contains("mt-off")).toBe(false);
    expect(when(page.card({ id: "soup" }))).toBe("From 1:00 PM");
  });
  it("reads a meal deal as off while one of its items is", () => {
    const { view } = boot();
    expect(view.label("__bundle_offer_0")).toBe("From 6:00 PM");
    expect(view.on("__bundle_offer_1")).toBe(true);
  });
  it("never suggests an item that is off in the sold-out window", () => {
    const page = boot();
    const near = /\n {2}(function near\(p\) \{[\s\S]*?\n {2}\})\n/.exec(site("quick-add.js"))![1]!;
    const instead = new El();
    const of = ["soup", "stew", "flat", "toast"].map((id) => ({ id, photo: `${id}.avif`, name: id, price: 50 }));
    Object.assign(page.globals, { instead, sheetBox: new El(), inSection: () => of, items: of, pressable: () => {}, money: String, esc: String, t: (s: string) => s });
    runInContext(`(${near})({ id: "gone", soldOut: true, section: "x" })`, page.globals as never);
    expect(instead.querySelector(".near-row")!.children.map((card) => (card as El & { innerHTML: string }).innerHTML.match(/src="(\w+)/)![1])).toEqual(["flat", "toast"]);
  });
});

describe("menu times on the guest menu: a time that ends with the page open", () => {
  const open = () => {
    const page = boot({ at: "2027-01-13T11:59" });
    page.start();
    const breakfast = page.page(page.CHIPS.findIndex((chip) => chip.category === "bf"));
    const card = page.card({ id: "toast" });
    breakfast.append(card);
    Object.assign(page.globals, { shownPage: breakfast, chipIndex: 1, PRODUCTS: [{ nodes: [card] }] });
    return { ...page, breakfast, toast: card };
  };

  it("waits for the change with one timer", () => {
    const page = open();
    expect(page.timers.map((timer) => timer.ms)).toEqual([60_200]);
  });
  it("greys the section where it is, and takes the new order only when another section is opened", () => {
    const page = open();
    const before = page.strip();
    page.wake("2027-01-13T12:00");
    expect(lineOf(page.breakfast)).toBe("Ended at 12:00 PM");
    expect(page.breakfast.classList.contains("mt-off")).toBe(true);
    expect(when(page.toast)).toBe("Tomorrow 8:00 AM");
    expect(page.strip().map((words) => words.replace(/ \(.*/, ""))).toEqual(before.map((words) => words.replace(/ \(.*/, "")));
    expect(page.strip()[1]).toBe("Breakfast (Tomorrow)");
    page.tap("Coffee");
    expect(page.strip()).toEqual(["All", "Coffee", "Lunch (1:00 PM)", "Dinner (6:00 PM)", "Breakfast (Tomorrow)", "Friday feast (Fridays)"]);
    expect(page.chosen).toEqual([1]);   // Coffee, where it now stands
  });
  it("lets a swipe land first, on the neighbour the finger saw", async () => {
    const page = open();
    page.wake("2027-01-13T12:00");
    Object.assign(page.globals, { chipIndex: 2 });
    (page.globals.endTurn as (t: object) => void)({ going: false });
    await new Promise((done) => setImmediate(done));
    expect(page.strip()[1]).toBe("Breakfast (Tomorrow)");   // a swipe that sprang back
    (page.globals.endTurn as (t: object) => void)({ going: true });
    await new Promise((done) => setImmediate(done));
    expect(page.strip()[1]).toBe("Coffee");
    expect(page.globals.chipIndex).toBe(1);
  });
  it("comes back on by itself too", () => {
    const page = boot({ at: "2027-01-13T12:59" });
    page.start();
    const lunch = page.page(page.CHIPS.findIndex((chip) => chip.category === "lunch"));
    Object.assign(page.globals, { shownPage: lunch });
    expect(lineOf(lunch)).toBe("From 1:00 PM");
    page.wake("2027-01-13T13:00");
    expect(lineOf(lunch)).toBe("Until 5:00 PM");
    expect(lunch.classList.contains("mt-off")).toBe(false);
  });
  it("draws an open item window or turned card again", () => {
    const page = boot({ at: "2027-01-13T12:59" });
    let drawn = 0;
    Object.assign(page.globals, { current: { id: "flat", options: [] }, syncOptionGroups: () => { drawn += 1; } });
    page.start();
    page.wake("2027-01-13T13:00");
    expect(drawn).toBe(1);
  });
});

describe("menu times in the item window", () => {
  it.each([
    { what: "an item that is off", id: "soup", options: [], files: ["menu-times-window"] },
    { what: "an item with choices", id: "flat", options: [{}], files: ["menu-times-window"] },
    { what: "nothing for an item that is on with none", id: "flat", options: [], files: [] },
  ])("adds its file for $what", ({ id, options, files }) => {
    const page = boot({ at: "2027-01-13T10:00" });
    page.start();
    page.globals.current = { id, options };
    (page.globals.syncOptionGroups as () => void)();
    expect(page.added).toEqual(files);
  });
});

describe("menu times in the owner's preview at an hour", () => {
  const origin = "https://app.test";
  const script = readFileSync(new URL("../../workers/phase1-foundation/public/profile-assets/editor/menu-times-preview.js", import.meta.url), "utf8");

  /** The draft preview at 8:00 PM on a Wednesday, framed by the owner app (or, `framed` false, a page of its own). */
  async function preview({ language = "en", framed = true, chip = "All" } = {}) {
    const page = boot({ at: "2027-01-13T20:00", language });
    page.start();
    const sections = new El("sections");
    const chipIndex = page.CHIPS.findIndex((one) => one.category === null ? chip === "All" : one.category === chip);
    const shown = page.page(chipIndex);
    sections.append(shown);
    const heard: Array<(event: object) => void> = [], clicked: string[] = [], loaded: string[] = [];
    const parent = {};
    Object.assign(page.globals, {
      chipIndex, shownPage: shown, pageEl: { scrollTop: 420 }, fill: () => {}, paintCounts: () => {},
      location: { origin }, parent: framed ? parent : null, window: framed ? {} : null,
      addEventListener: (type: string, fn: (event: object) => void) => { if (type === "message") heard.push(fn); },
      SiteLazyLoader: { ensure: async (group: string) => { loaded.push(group); } },
    });
    (page.globals.document as { querySelector: unknown }).querySelector = (selector: string) => ({ click: () => clicked.push(selector) });
    // a page of its own is its own parent
    if (!framed) runInContext("globalThis.window = globalThis.parent = globalThis;", page.globals as never);
    runInContext(script, page.globals as never);
    const send = async (at: object | null, from: object = { origin, source: parent }) => {
      heard.forEach((hear) => hear({ ...from, data: { type: "nextap-editor:menu-at", at } }));
      await new Promise((done) => setImmediate(done));
    };
    return { ...page, heard, clicked, loaded, parent, sections, send, shown: () => page.globals.shownPage as El };
  }
  const at = (date: string, hour: number, minute = 0) => ({ date, minute: hour * 60 + minute });
  const WED = "2027-01-13", FRI = "2027-01-15";

  it("shows the menu as guests would see it then: the sections on first, the others grey with their time", async () => {
    const page = await preview();
    const make = page.globals.productCard as (p: object, offer: boolean) => El;
    page.homeOffers.append(...[0, 1, 2].map((n) => make({ id: `__bundle_offer_${n}`, photo: `offer-${n}` }, true)));
    expect(page.view.on("toast")).toBe(false);
    await page.send(at(WED, 10));
    expect(page.strip()).toEqual(["All", "Breakfast", "Coffee", "Lunch (1:00 PM)", "Dinner (6:00 PM)", "Friday feast (Fridays)"]);
    expect(page.items.map((item) => item.id).slice(0, 3)).toEqual(["toast", "flat", "blend"]);
    expect(page.homeOffers.children.map((card) => card.dataset.mt)).toEqual(["__bundle_offer_1", "__bundle_offer_2", "__bundle_offer_0"]);
    await page.send(at(WED, 12, 30));
    expect(page.strip()).toEqual(["All", "Coffee", "Lunch (1:00 PM)", "Dinner (6:00 PM)", "Breakfast (Tomorrow)", "Friday feast (Fridays)"]);
    await page.send(at(FRI, 14));
    expect(page.strip()).toEqual(["All", "Coffee", "Lunch", "Friday feast", "Dinner (6:00 PM)", "Breakfast (Tomorrow)"]);
    expect(page.loaded).toEqual(["catalog", "catalog", "catalog"]);
    expect(page.clicked[0]).toBe('.tab[data-index="1"]:not([aria-current="page"])');
  });

  it("rebuilds the open section where it stands, at the same scroll, and leaves no 'Ended at' behind", async () => {
    const page = await preview({ chip: "bf" });
    await page.send(at(WED, 10));
    expect(lineOf(page.shown())).toBe("Until 12:00 PM");
    const before = page.shown();
    await page.send(at(WED, 10, 15));
    expect(page.shown()).toBe(before);   // the same things are on: nothing is built again
    await page.send(at(WED, 12, 30));
    expect(page.shown()).not.toBe(before);
    expect(page.sections.children).toEqual([page.shown()]);
    expect(lineOf(page.shown())).toBe("Tomorrow 8:00 AM");
    expect(page.shown().classList.contains("mt-off")).toBe(true);
    expect((page.globals.pageEl as { scrollTop: number }).scrollTop).toBe(420);
    expect(page.CHIPS[page.globals.chipIndex as number]!.category).toBe("bf");
  });

  it("reads a minute past 1440 as the next day, and goes back to the real clock on null", async () => {
    const page = await preview();
    await page.send(at(WED, 24, 30));
    expect(page.view.line(page.view.section("dinner")!)).toBe("Until 1:00 AM");
    await page.send(at(WED, 10));
    expect(page.view.on("toast")).toBe(true);
    await page.send(null);
    expect(page.view.on("toast")).toBe(false);
    expect(page.strip().slice(0, 3)).toEqual(["All", "Coffee", "Dinner"]);
    expect(page.clicked).toHaveLength(2);   // "Now" opens nothing
  });

  it("says it in Arabic", async () => {
    const page = await preview({ language: "ar" });
    await page.send(at(WED, 10));
    expect(page.view.label("soup")).toBe("من 1:00 م");
    expect(page.strip().slice(3)).toEqual(["Lunch (1:00 م)", "Dinner (6:00 م)", "Friday feast (الجمعة)"]);
  });

  it("hears only the window that frames it, and nothing on a page of its own", async () => {
    const page = await preview();
    await page.send(at(WED, 10), { origin: "https://evil.test", source: page.parent });
    await page.send(at(WED, 10), { origin, source: {} });
    expect(page.view.on("toast")).toBe(false);
    const own = await preview({ framed: false });
    expect(own.heard).toHaveLength(0);
  });
});
