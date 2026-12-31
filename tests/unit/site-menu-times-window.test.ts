// The item window of an item that menu times have off (public site menu-times-window.js): which hours "Choose a time" offers, when there is
// no button, what an On-site order turns into, and which choices cannot be picked. Runs the real menu-times.js, menu-times-view.js,
// menu-times-cart.js, cart-time.js and catalog.js's own option code in a vm context; the window and the cart around them are stand-ins.
// Excludes how it looks, the time window's own drawing and a real order (tests/e2e/journey-j14-menu-times.spec.ts).
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { servedAt, type MenuTime } from "../../workers/phase1-foundation/src/domain/menu-times";
import { menuMoment } from "../../workers/phase1-foundation/src/domain/order-refused";

const read = (file: string) => readFileSync(new URL(`../../workers/phase1-foundation/public/profile-assets/site/${file}`, import.meta.url), "utf8");
const catalogSource = read("catalog.js");
const optionCode = catalogSource.slice(catalogSource.indexOf("const selectedFor"), catalogSource.indexOf("// One row that is picked"));
/** A time on the café's clock: Cairo is UTC+2 in winter. January 12, 2027 is a Tuesday. */
const cairo = (wall: string) => Date.parse(`${wall}+02:00`);

const t = (en: string, ar: string) => ({ en, ar });
const menuTimes: MenuTime[] = [
  { id: "lunch", name: t("Lunch", "الغدا"), hours: [[780, 1020]] },
  { id: "breakfast", name: t("Breakfast", "الفطار"), hours: [[480, 720]] },
  { id: "afternoon", name: t("Afternoon", "العصر"), hours: [[840, 900]] },
  { id: "night", name: t("Night", "السهرة"), hours: [[1320, 120]] },
  { id: "friday", name: t("Friday feast", "لمّة الجمعة"), days: [5], hours: [[780, 1020]] },
  { id: "short", name: t("Short", "قصير"), hours: [[785, 800]] },
  { id: "lull", name: t("Lull", "هدوء"), hours: [[770, 800]] },
];
const categories = [...menuTimes.map((time) => ({ id: time.id, title: time.name, times: [time.id] })), { id: "drinks", title: t("Drinks", "مشروبات") }];
const item = (id: string, category: string, options: object[] = []) => ({ id, title: t(id, id), categoryIds: [category], priceMinor: 1000, options, position: 0 });
const side = [{ id: "side", title: t("Side", "جانب"), selection: "multi", max: 3, values: [
  { label: t("Scones", "سكونز"), productId: "scones" }, { label: t("Eggs", "بيض"), productId: "eggs" }, { label: t("Mint", "نعناع") }] }];
const products = [item("soup", "lunch", side), item("eggs", "breakfast"), item("scones", "afternoon"), item("shisha", "night"), item("feast", "friday"), item("brief", "short"), item("pause", "lull"),
  item("tea", "drinks", side)];

type Mode = "dine_in" | "delivery" | "pickup";
type When = { mode: Mode; at: string; booking: boolean; days: number; zone: string; fit: (c: number) => boolean;
  paint: (dialog: unknown, times: Times, k: number, at: number) => void; set: (at: string, words: string, due: number) => void };
type Times = { count: number; wall: number; slots: (k: number) => number[]; words: (c: number) => string; open: (c: number) => boolean };
type Row = { attrs: Record<string, string>; className: string; why: () => string };

/** A stand-in element: what the files read and write of one. */
function el(found: Record<string, unknown> = {}) {
  const classes = new Set<string>(), attrs: Record<string, string> = {};
  const node = {
    textContent: "", hidden: false, disabled: false, className: "", innerHTML: "", dataset: {} as Record<string, string>, style: {} as Record<string, string>,
    attrs, found, children: [] as unknown[], before_: [] as unknown[], after_: null as unknown,
    get lastChild() { return node.children.at(-1); },
    classList: {
      add: (name: string) => classes.add(name), remove: (name: string) => classes.delete(name), contains: (name: string) => classes.has(name),
      toggle: (name: string, want: boolean) => { if (want) classes.add(name); else classes.delete(name); },
    },
    setAttribute: (name: string, value: string) => { attrs[name] = value; },
    removeAttribute: (name: string) => { delete attrs[name]; },
    querySelector: (selector: string): unknown => found[selector] ?? null,
    querySelectorAll: () => [] as unknown[],
    append: (...more: unknown[]) => { node.children.push(...more); },
    appendChild: <T>(child: T) => { node.children.push(child); return child; },
    before: (next: unknown) => { node.before_.push(next); },
    after: (next: unknown) => { node.after_ = next; },
    remove: () => undefined as void,
    click: () => undefined as void,
  };
  return node;
}

interface Input { at?: string; lang?: "en" | "ar"; item?: string; modes?: Mode[]; mode?: Mode; picked?: string; days?: number; booking?: boolean;
  hours?: [number, number]; stops?: object; editing?: boolean; soldOut?: boolean;
  /** cart-time.js not on the page yet, and how many requests for it are dropped before one arrives. */
  drops?: number }

async function open(input: Input = {}) {
  const lang = input.lang ?? "en", modes = input.modes ?? ["dine_in", "delivery", "pickup"];
  const clock = { now: cairo(input.at ?? "2027-01-12T12:30") };
  const log: string[] = [];
  const state = { mode: input.mode ?? modes[0]! };
  const details: { at: string; when?: When } = { at: input.picked ?? "" };
  const product = products.find((one) => one.id === (input.item ?? "soup"))!;
  const current = { id: product.id, price: 10, soldOut: input.soldOut ?? false, options: product.options.map((group) => {
    const values = (group as (typeof side)[number]).values;
    return { id: "side", label: (group as (typeof side)[number]).title[lang], selection: "multi", max: 3,
      choices: values.map((value) => ({ id: value.label.en, label: value.label[lang], price: 0 })) };
  }) };
  const rows = current.options.map((group) => group.choices.map(() => {
    const text = el(), row = el({ ".sel-text": text });
    row.querySelector = (selector: string) => {
      if (selector === ".sel-text") return text;
      const note = text.children[0] as ReturnType<typeof el> | undefined;
      return selector === ".mt-why" && note ? Object.assign(note, { remove: () => { text.children.length = 0; } }) : null;
    };
    return row;
  }));
  const wraps = rows.map((list) => el({ ".options": { children: list } }));
  let served: ReturnType<typeof el> | null = null;
  const priceRow = el(), noteBox = el(), addNote = el();
  const itemSheet = Object.assign(el(), { open: true, matches: () => false, _fit: () => undefined,
    querySelector: (selector: string) => (selector === ".mt-served" ? served : selector === ".price-row" ? priceRow : null) });
  const addCartBtn = el();
  const globals: Record<string, unknown> = {
    __nextapSiteData: { language: lang, menuTimeZone: "Africa/Cairo", catalog: { categories, products, offers: [], menuTimes },
      settings: { booking: input.booking ? 1 : 0, remote: { days: input.days ?? 7 },
        orderModes: modes.map((id) => ({ id, label: { en: { dine_in: "On-site", delivery: "Delivery", pickup: "Pickup" }[id], ar: { dine_in: "داخل المكان", delivery: "توصيل", pickup: "استلام" }[id] } })) } },
    document: { documentElement: { lang }, hidden: false, addEventListener: () => undefined, head: el(), body: el(),
      createElement: () => el(), getElementById: (id: string) => (id === "cart-details" ? details : null),
      querySelector: (selector: string) => {
        if (selector === '#cart-receive [aria-pressed="true"]') return { dataset: { mode: modes.indexOf(state.mode) }, hasAttribute: () => false };
        const button = /^#cart-receive \[data-mode="(\d)"\]$/.exec(selector);
        if (button) return { click: () => { state.mode = modes[Number(button[1])]!; log.push(`mode ${state.mode}`); } };
        if (selector === "#cart-details") return details;
        if (selector === "[data-hours]" && input.hours) return { dataset: { hours: JSON.stringify({ tz: "Africa/Cairo", w: [0, 1, 2, 3, 4, 5, 6].map((day) => [day, ...input.hours!]), x: [] }) } };
        return null;
      } },
    addEventListener: () => undefined, setTimeout: (fn: () => void) => fn(), clearTimeout: () => undefined,
    MutationObserver: class { observe() {} disconnect() {} },
    SiteCopy: { t: (text: string) => text }, SiteEscape: { html: String },
    SiteLazyLoader: { ensure: () => Promise.resolve() },
    ...(input.stops ? { SiteVersion: [JSON.stringify(input.stops), { get: () => null }, 0] } : {}),
    current, sheetState: { qty: 1, choices: { side: [] as string[] } }, editing: input.editing ? {} : null, addLabelTimer: 0,
    builtGroups: new Map([[current, wraps]]), sheetBox: el(), reduceMotion: { matches: true }, move: () => undefined,
    itemSheet, addCartBtn, noteBox, addNote, fitKept: new Map(), updatePrice: () => undefined, clock,
  };
  globals.window = globals;
  const vm = createContext(globals);
  runInContext("Date.now = () => clock.now;", vm);
  const script = (file: string) => {
    runInContext(read(file), vm);
    // the time window itself is not drawn here: what it would open with is kept
    if (file === "cart-time.js") runInContext("{ const real = SiteCartTime; SiteCartTime = Object.assign(() => { opened = document.getElementById('cart-details').when; }, real); }", vm);
  };
  for (const file of ["open-status.js", "menu-times.js", "menu-times-view.js", "cart-order.js", "menu-times-cart.js"]) script(file);
  if (input.drops === undefined) script("cart-time.js");
  let drops = input.drops ?? 0;
  // catalog.js's loader, and cart.js's own marker on the page
  globals.late = (name: string, done: () => void, fail: () => void) => { if (drops-- > 0) return fail(); script(`${name}.js`); done(); };
  globals.Cart = { sync: () => undefined };
  (globals as { SiteCartTimes: { stub(set: (at: string) => void): void } }).SiteCartTimes.stub((at) => { details.at = at; log.push(`time ${at}`); });
  addCartBtn.before = (node: unknown) => { served = Object.assign(node as ReturnType<typeof el>, { remove: () => { served = null; } }); };
  runInContext(optionCode, vm);
  // catalog.js's Add to cart, and menu-times-view.js's wrap around syncOptionGroups
  Object.assign(addCartBtn, { click: () => runInContext("askMissing() || pressed()", vm) });
  globals.pressed = () => { log.push("added"); };
  runInContext("{ const own = syncOptionGroups; globalThis.syncOptionGroups = () => { own(); window.SiteTimesWindow?.(); }; }", vm);
  runInContext(read("menu-times-window.js"), vm);
  const settle = () => new Promise((done) => setImmediate(done));
  await settle();

  const api = globals as unknown as { syncOptionGroups(): void; SiteCartTime: { allowed(mode: string, days: number, zone: string, fit?: When["fit"]): Times }; SiteCartTimes: { fits(lines: object[]): boolean } };
  const press = async () => { addCartBtn.click(); await settle(); return (globals as { opened?: When }).opened; };
  const offered = (when: When, day = 0) => api.SiteCartTime.allowed(when.mode, when.days, when.zone, when.fit).slots(day).map((c) => new Date(c).toISOString().slice(5, 16));
  const pick = async (label: string) => { (globals.sheetState as { choices: { side: string[] } }).choices.side.push(label); api.syncOptionGroups(); await settle(); };
  const list = (): Row[] => (rows[0] ?? []).map((row) => ({ attrs: row.attrs, className: row.className, why: () => (row.querySelector(".mt-why") as { textContent: string } | null)?.textContent ?? "" }));
  return {
    press, offered, pick, rows: list, log, state, details, clock, api,
    button: () => (addCartBtn.hidden ? null : addCartBtn.textContent),
    served: () => (served ? (served.lastChild as { textContent: string }).textContent : null),
    price: () => !priceRow.hidden,
    sync: async () => { api.syncOptionGroups(); await settle(); },
  };
}

/** The time window painted as cart-time.js would leave it, then read back. */
function painted(when: When, times: Times, mode: { at?: number; typedBad?: string } = {}) {
  const title = el(), ok = el(), note = mode.typedBad ? el() : null;
  if (note) note.textContent = mode.typedBad!;
  const dialog = el({ ".ct-g": el(), ".ct-t": title, ".ct-ok": ok, ...(note ? { ".ct-n b": note } : {}) });
  when.paint(dialog, times, 0, mode.at ?? Date.parse(`${when.at}Z`));
  const head = title.after_ as ReturnType<typeof el> | null;
  return { head: head && (head.lastChild as { textContent: string }).textContent, ok: ok.textContent, switch: (ok.before_[0] as { textContent: string } | undefined)?.textContent ?? "", bad: note?.textContent };
}

describe("an item that is off, on a café with pickup or delivery", () => {
  it("offers Choose a time, on the item's own hours only", async () => {
    const p = await open();
    expect([p.button(), p.served(), p.price()]).toEqual(["Choose a time", "Served from 1:00 PM", true]);
    const when = (await p.press())!;
    expect(when.at).toBe("2027-01-12T13:00");
    // every half hour of lunch, not its end (a picked time has no 15 minutes), and the same tomorrow
    expect(p.offered(when)).toEqual(["13:00", "13:30", "14:00", "14:30", "15:00", "15:30", "16:00", "16:30"].map((time) => `01-12T${time}`));
    expect(p.offered(when, 1)[0]).toBe("01-13T13:00");
    expect(p.log).toEqual([]);   // nothing is added before the guest agrees
  });

  it("narrows the hours to a picked extra, and cannot pick one never served with it", async () => {
    const p = await open();
    expect(p.rows().map((row) => row.why())).toEqual(["", "Not served at the same time", ""]);
    expect(p.rows()[1]!.attrs["aria-disabled"]).toBe("true");
    await p.pick("Scones");
    const when = (await p.press())!;
    expect(p.offered(when)).toEqual(["01-12T14:00", "01-12T14:30"]);
  });

  it("keeps inside the café's own hours and a stop", async () => {
    const short = await open({ hours: [600, 900] });
    expect(short.offered((await short.press())!)).toEqual(["13:00", "13:30", "14:00", "14:30", "15:00"].map((time) => `01-12T${time}`));
    const stopped = await open({ stops: { pickup: { until: cairo("2027-01-12T15:00") } }, modes: ["dine_in", "pickup"] });
    const when = (await stopped.press())!;
    expect(stopped.offered(when)[0]).toBe("01-12T15:00");
    expect(when.at).toBe("2027-01-12T15:00");
  });

  it("goes on past midnight", async () => {
    const p = await open({ item: "shisha", at: "2027-01-12T20:00" });
    const when = (await p.press())!;
    expect([p.offered(when)[0], p.offered(when).at(-1)]).toEqual(["01-12T22:00", "01-13T01:30"]);
  });

  it("opens a Friday-only item on Friday", async () => {
    const p = await open({ item: "feast" });
    expect(p.served()).toBe("Served on Fridays from 1:00 PM");
    const when = (await p.press())!;
    expect(when.at).toBe("2027-01-15T13:00");
    expect(p.offered(when)).toEqual([]);
  });

  it("finds a time that holds no half hour, 15 minutes before its end", async () => {
    const p = await open({ item: "brief" });   // served 1:05 to 1:20 PM
    expect(p.button()).toBe("Choose a time");
    expect((await p.press())!.at).toBe("2027-01-12T13:05");
  });

  it("opens on 15 minutes before the end when that is all a stop leaves", async () => {
    // 12:50 to 1:20 PM, pickup stopped until 1:02, today only
    const p = await open({ item: "pause", at: "2027-01-12T12:00", modes: ["pickup"], days: 1, booking: true, stops: { pickup: { until: cairo("2027-01-12T13:02") } } });
    expect((await p.press())!.at).toBe("2027-01-12T13:05");
  });

  it("takes a typed time up to the end, exclusive, as the server does", async () => {
    const p = await open();
    const when = (await p.press())!, times = p.api.SiteCartTime.allowed(when.mode, when.days, when.zone, when.fit);
    const typed = ["16:59", "17:00"].map((time) => `2027-01-12T${time}`);
    const server = typed.map((at) => servedAt({ menuTimes, categories }, "Africa/Cairo", menuMoment(cairo(at), cairo("2027-01-12T12:30")))(products[0]!) === null);
    expect(typed.map((at) => times.open(Date.parse(`${at}Z`)))).toEqual(server);
    expect(server).toEqual([true, false]);
  });

  it("asks again on the next tap for a file that did not arrive", async () => {
    const p = await open({ drops: 2 });
    expect(await p.press()).toBeUndefined();
    expect(p.button()).toBe("Choose a time");
    expect((await p.press())!.at).toBe("2027-01-12T13:00");
  });

  it("chooses the cart's own time when the item fits it", async () => {
    const p = await open({ mode: "pickup", picked: "2027-01-13T14:30" });
    expect((await p.press())!.at).toBe("2027-01-13T14:30");
  });

  it("is off in the window the minute its time ends, while the cart still takes a line for now for 15 minutes", async () => {
    const p = await open({ at: "2027-01-12T17:05", mode: "pickup" });
    expect([p.button(), p.served()]).toEqual(["Choose a time", "Served tomorrow from 1:00 PM"]);
    expect(p.api.SiteCartTimes.fits([{ productId: "soup", options: [] }])).toBe(true);
    p.clock.now = cairo("2027-01-12T17:16");
    expect(p.api.SiteCartTimes.fits([{ productId: "soup", options: [] }])).toBe(false);
  });

  it("is today's window again once its time starts with the window open", async () => {
    const p = await open({ at: "2027-01-12T12:59" });
    expect(p.button()).toBe("Choose a time");
    p.clock.now = cairo("2027-01-12T13:00");
    await p.sync();
    expect([p.button(), p.served()]).toEqual(["Add to cart", null]);
  });
});

describe("agreeing to the time", () => {
  it.each([
    { modes: ["dine_in", "delivery", "pickup"] as Mode[], to: "pickup", words: "Pickup" },
    { modes: ["dine_in", "delivery"] as Mode[], to: "delivery", words: "Delivery" },
  ])("turns an On-site order to $to, said before the guest agrees", async ({ modes, to, words }) => {
    const p = await open({ modes });
    const when = (await p.press())!;
    const times = p.api.SiteCartTime.allowed(when.mode, when.days, when.zone, when.fit);
    expect(painted(when, times)).toMatchObject({ head: "Lunch: 1:00 PM to 5:00 PM", ok: "Add for today, 1:00 PM", switch: `This changes your order from On-site to ${words}.` });
    when.set(when.at, "Today, 1:00 PM", 1);
    expect(p.log).toEqual([`mode ${to}`, `time ${when.at}`, "added"]);
  });

  it("says nothing of a change to an order that is already a pickup, and refuses a typed time in the item's words", async () => {
    const p = await open({ mode: "pickup" });
    const when = (await p.press())!;
    const times = p.api.SiteCartTime.allowed(when.mode, when.days, when.zone, when.fit);
    expect(painted(when, times, { at: Date.parse("2027-01-12T18:00Z"), typedBad: "We're closed at 6:00 PM" })).toMatchObject({ switch: "", bad: "Not served at 6:00 PM" });
  });

  it("says it all in Arabic", async () => {
    const p = await open({ lang: "ar" });
    expect([p.button(), p.served()]).toEqual(["اختر وقتًا", "يُقدَّم من 1:00 م"]);
    const when = (await p.press())!;
    const times = p.api.SiteCartTime.allowed(when.mode, when.days, when.zone, when.fit);
    expect(painted(when, times)).toMatchObject({ head: "الغدا: من 1:00 م إلى 5:00 م", ok: "أضفه لليوم، 1:00 م", switch: "سيتغيّر طلبك من «داخل المكان» إلى «استلام»." });
  });
});

describe("no button, only when it is served", () => {
  it.each([
    { name: "a dine-in only café", input: { modes: ["dine_in"] as Mode[] } },
    { name: "a café that takes no orders for later", input: { days: 0 } },
    { name: "pickup and delivery both stopped", input: { modes: ["dine_in", "pickup"] as Mode[], stops: { pickup: { until: null } } } },
  ])("$name", async ({ input }) => {
    const p = await open(input);
    await p.sync();
    expect([p.button(), p.price(), p.served()]).toEqual([null, false, "Served from 1:00 PM to 5:00 PM"]);
  });

  it("when no day ahead fits", async () => {
    const p = await open({ item: "feast", days: 2 });
    await p.sync();
    expect([p.button(), p.served()]).toEqual([null, "Served on Fridays from 1:00 PM to 5:00 PM"]);
  });
});

describe("choices that are other items", () => {
  it("of an item that is on: off now, with when", async () => {
    const p = await open({ item: "tea" });
    expect(p.button()).toBe("Add to cart");
    expect(p.rows().map((row) => row.why())).toEqual(["From 2:00 PM", "Tomorrow 8:00 AM", ""]);
  });

  it("follow the cart's picked time", async () => {
    const p = await open({ item: "tea", mode: "pickup", picked: "2027-01-12T14:15" });
    expect(p.rows().map((row) => row.why())).toEqual(["", "Not served at 2:15 PM", ""]);
  });

  it("leaves sold out and a cart line being edited as they are", async () => {
    const sold = await open({ soldOut: true });
    expect([sold.button(), sold.served()]).toEqual(["Sold out", null]);
    const edited = await open({ editing: true });
    expect([edited.button(), edited.served()]).toEqual(["Update item", null]);
  });
});
