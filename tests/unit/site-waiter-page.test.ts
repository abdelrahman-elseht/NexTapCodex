import { readFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { renderWaiterPage, waiterPageParts } from "../../workers/phase1-foundation/src/profile-ui/site/waiter-page";
import type { FreeItemPage } from "../../workers/phase1-foundation/src/domain/loyalty-guest";

// The waiter scan page (tier 2 and up): the server part takes the live page's menu and cart script names, and the
// browser part (public/profile-assets/waiter.js) reads a guest's order code and prices it from that menu.
const publicDir = new URL("../../workers/phase1-foundation/public/profile-assets/", import.meta.url);
const source = (path: string) => readFileSync(new URL(path, publicDir), "utf8");

const siteData = {
  publicPageSlug: null, language: "en", currency: "EGP", currencyCode: "EGP", media: {}, presentation: {}, liveOffers: null, waiter: 1,
  catalog: {
    pageId: "page-1", categories: [{ id: "drinks", title: { en: "Drinks" }, position: 0 }],
    products: [
      { id: "coffee", productCode: "coffee", title: { en: "Coffee", ar: "قهوة" }, position: 0, imageAssetId: null, categoryIds: ["drinks"], priceMinor: 5000,
        options: [{ id: "size", title: { en: "Size", ar: "الحجم" }, selection: "single", values: [{ label: { en: "Small", ar: "صغير" } }, { label: { en: "Large", ar: "كبير" }, priceMinorDelta: 1000 }] }] },
      { id: "tea", productCode: "tea", title: { en: "Tea" }, position: 1, imageAssetId: null, categoryIds: ["drinks"], priceMinor: 3000, options: [] },
    ],
  },
  settings: {
    orderModes: [{ id: "dine_in", label: { en: "Dine in" } }], whatsapp: "", business: { name: "Cafe", area: "" },
    charges: { onsite: { servicePercent: 12, taxPercent: 14 }, deals: [{ id: "d1", on: true, kind: "order_off", pct: 10 }] },
  },
};

const B45 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";
const base45 = (bytes: Uint8Array) => {
  let out = "";
  for (let i = 0; i < bytes.length; i += 2) {
    let n = i + 1 < bytes.length ? bytes[i]! * 256 + bytes[i + 1]! : bytes[i]!;
    for (let j = 0; j < (i + 1 < bytes.length ? 3 : 2); j++, n = Math.floor(n / 45)) out += B45[n % 45];
  }
  return out;
};
const ID = "00000000-0000-4000-8000-000000000001";
const code = (value: unknown) => `NXO2:${base45(deflateRawSync(Buffer.from(JSON.stringify(value))))}`;
// the order's minute, as the guest's cart puts it in the code
const now = () => Math.round(Date.now() / 6e4);

// clock: the phone's time (ms), for the list's day checks; the real clock when left out
function page(stored: Record<string, string> = {}, data: unknown = siteData, clock?: number) {
  const PhoneDate = clock === undefined ? Date : class extends Date {
    constructor(value?: number) { super(value ?? clock!); }
    static now() { return clock!; }
  };
  const el = (): Record<string, unknown> => ({ innerHTML: "", textContent: "", dataset: {}, insertAdjacentHTML() {}, addEventListener() {}, querySelector: () => null });
  const lists = { open: el(), done: el() };
  // the "To cashier" window, and the page's one click handler
  const dialog = { innerHTML: "", open: false, addEventListener() {}, querySelector: () => null, showModal() { this.open = true; }, close() { this.open = false; } };
  let click: (event: unknown) => void = () => {};
  const store = new Map(Object.entries(stored));
  const context = createContext({
    URL, TextEncoder, TextDecoder, Response, Blob, DecompressionStream, Uint8Array, atob, Date: PhoneDate, JSON, Math, Promise, clearTimeout, window: { innerWidth: 390 },
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) },
    document: {
      documentElement: { lang: "en", dataset: {} },
      body: { dataset: { slug: "cafe" } },
      getElementById: () => ({ textContent: JSON.stringify(data) }),
      addEventListener: (type: string, handler: (event: unknown) => void) => { if (type === "click") click = handler; },
      querySelector: (selector: string) => (selector === '[data-w-list="open"]' ? lists.open : selector === '[data-w-list="done"]' ? lists.done : selector === "[data-w-dialog]" ? dialog : el()),
    },
  });
  for (const file of ["profile-cart-routing.js", "site/catalog-data.js", "site/cart-order.js", "waiter.js"]) runInContext(source(file), context);
  const { take, paste } = (context as unknown as { SiteWaiterPage: { take(text: string): Promise<string | null>; paste(text: string): Promise<string | null> } }).SiteWaiterPage;
  // a press on one of the page's buttons, as the order it sits in (the open card, a row or the window) names it
  const press = (action: string, id?: string) => click({ target: { closest: () => ({ dataset: { w: action }, closest: () => (id ? { dataset: { id } } : null) }) } });
  return { take, paste, press, dialog, window: () => dialog.innerHTML, open: () => String(lists.open.innerHTML), done: () => String(lists.done.innerHTML), stored: () => store.get("nextap:waiter:cafe") };
}
/** The order's "To cashier" window: its total and the bill behind it. */
const cashierWindow = (view: ReturnType<typeof page>, id = ID) => { view.press("show", id); return view.window(); };

describe("waiter scan page: reading and pricing an order code", () => {
  it("adds a guest's order once, priced from the page's own menu with its offers and table charges", async () => {
    const view = page();
    const order = { i: ID, t: "4", n: "Mona", p: "", o: "No sugar", l: [["Coffee", 2, ["Size: Large"]], ["Tea", 1, []]], a: now() };
    expect(await view.take(code(order))).toBe("Order added.");
    const list = view.open();
    expect(list).toContain("Table 4 · Mona");
    expect(list).toContain("No sugar");
    expect(list).toContain('<bdi dir="ltr">2×</bdi> <span>Coffee<small>Size: Large</small>');
    // one button on the order, and no money on it: the bill is behind that button
    expect([...list.matchAll(/data-w="(\w+)"/g)].map((match) => match[1])).toEqual(["show"]);
    expect(list).not.toContain("EGP");
    const html = cashierWindow(view);
    expect(html).toContain("Table 4 · 172.37 EGP");
    expect(html).toContain("120.00 EGP");   // (50 + 10) x 2
    expect(html).toContain("-15.00 EGP");   // 10% off 150
    expect(html).toContain("16.20 EGP");    // service 12% of 135
    expect(html).toContain("21.17 EGP");    // tax 14% of 151.20
    expect(html).toContain("172.37 EGP");   // total
    expect(html).not.toContain("not on the menu");
    // the same order again (the guest showed the code twice) is not added twice
    expect(await view.take(code(order))).toBe("This order is already in your list.");
    expect(JSON.parse(view.stored()!)).toHaveLength(1);
  });

  it("takes one order id once however its letters are cased (job 7 item 9)", async () => {
    const view = page();
    const id = "0000000a-0000-4000-8000-00000000000b";
    expect(await view.take(code({ i: id, t: "4", l: [["Tea", 1, []]], a: now() }))).toBe("Order added.");
    expect(await view.take(code({ i: id.toUpperCase(), t: "4", l: [["Tea", 1, []]], a: now() }))).toBe("This order is already in your list.");
  });

  it("reads the older NXO1 code too, and refuses text that is not an order code", async () => {
    const view = page();
    const plain = Buffer.from(JSON.stringify({ i: ID, t: "2", l: [["Tea", 3, []]], a: now() })).toString("base64url");
    expect(await view.take(`NXO1:j${plain}`)).toBe("Order added.");
    // tea 3 x 30, 10% off, then 12% service and 14% tax
    expect(cashierWindow(view)).toContain("90.00 EGP");
    expect(await view.take("https://example.com")).toBeNull();
    expect(await view.take(code({ i: "not-an-id", t: "2", l: [["Tea", 1, []]] }))).toBeNull();
    expect(await view.take(code({ i: ID, t: "", l: [["Tea", 1, []]] }))).toBeNull();
  });

  it("cuts a long guest name at a word boundary and marks the cut", async () => {
    const long = "Iced Vanilla Oat Cloud Latte with Extra Caramel Drizzle and Toasted Coconut Foam plus cream";
    const data = { ...siteData, catalog: { ...siteData.catalog, products: [...siteData.catalog.products,
      { id: "long", productCode: "long", title: { en: long }, position: 2, imageAssetId: null, categoryIds: ["drinks"], priceMinor: 7000, options: [] }] } };
    const clipped = [...long].slice(0, 80).join("");
    const viewWithLongName = page({}, data);
    await viewWithLongName.take(code({ i: ID, t: "2", l: [[clipped, 1, []]], a: now() }));
    expect(viewWithLongName.open()).toContain("Iced Vanilla Oat Cloud Latte with Extra Caramel Drizzle and Toasted Coconut…");
  });

  it("refuses a code with an item or choice the menu does not have (owner, Dec 15)", async () => {
    const view = page();
    expect(await view.take(code({ i: ID, t: "7", l: [["Hot chocolate", 1, []], ["Tea", 1, []]], a: now() }))).toBe("This order has items that are not on the menu, so it was not added.");
    expect(await view.take(code({ i: ID, t: "7", l: [["Coffee", 1, ["Size: Huge"]]], a: now() }))).toBe("This order has items that are not on the menu, so it was not added.");
    expect(view.stored()).toBeUndefined();
    // the other language's name is the same item: a guest on the Arabic page, a waiter on the English one
    expect(await view.take(code({ i: ID, t: "7", l: [["قهوة", 1, ["الحجم: كبير"]]], a: now() }))).toBe("Order added.");
    expect(cashierWindow(view)).toContain("60.00 EGP");
  });

  it("refuses a code with no time, older than 3 hours, or from the future, each with its own reason (owner, Dec 15; job 7)", async () => {
    const view = page();
    const tea = (a?: number) => code({ i: ID, t: "4", l: [["Tea", 1, []]], ...(a === undefined ? {} : { a }) });
    const old = "This order code is more than 3 hours old, so it was not added. Ask the guest to order again.";
    expect(await view.take(tea())).toBe("This order code has no time in it, so it was not added. Ask the guest to reload the page and order again.");
    expect(await view.take(tea(now() - 4 * 1440))).toBe(old);   // the test run's four-day-old code
    expect(await view.take(tea(now() - 181))).toBe(old);
    // a guest phone a day ahead used to read as "more than 3 hours old"
    const ahead = "This order code's time is ahead of this phone's clock, so it was not added. Check the date and time on the guest's phone and on this one.";
    expect(await view.take(tea(now() + 20))).toBe(ahead);
    expect(await view.take(tea(now() + 1440))).toBe(ahead);
    expect(view.stored()).toBeUndefined();
    expect(await view.take(tea(now() - 170))).toBe("Order added.");
  });

  it("prices a time-based offer at the order's own minute, not at the scan (Dec 15)", async () => {
    // a one-minute offer window two hours ago, and an order code made inside it
    const minute = Math.round((Date.now() - 2 * 36e5) / 6e4), then = new Date(minute * 6e4);
    const start = then.getHours() * 60 + then.getMinutes();
    const deals = [{ id: "d2", on: true, kind: "order_off", pct: 10, hours: [start, (start + 1) % 1440] }];
    const data = { ...siteData, settings: { ...siteData.settings, charges: { onsite: { servicePercent: 0, taxPercent: 0 }, deals } } };
    const timed = page({}, data);
    await timed.take(code({ i: ID, t: "4", l: [["Tea", 1, []]], a: minute }));
    expect(cashierWindow(timed)).toContain("-3.00 EGP");   // 10% off 30
    expect(cashierWindow(timed)).toContain("27.00 EGP");
  });

  it("checks an offer's hours on the café's clock, not the phone's (job 7 item 6)", async () => {
    // a café far from this phone's zone: a one-minute window two hours ago on the café's clock
    const tz = "Pacific/Kiritimati";
    const minute = Math.round((Date.now() - 2 * 36e5) / 6e4);
    const [h, m] = new Date(minute * 6e4).toLocaleString("en-GB", { timeZone: tz, hourCycle: "h23", hour: "2-digit", minute: "2-digit" }).split(":").map(Number);
    const deals = [{ id: "d3", on: true, kind: "order_off", pct: 10, hours: [h! * 60 + m!, (h! * 60 + m! + 1) % 1440] }];
    const data = { ...siteData, settings: { ...siteData.settings, charges: { onsite: { servicePercent: 0, taxPercent: 0 }, deals, tz } } };
    const view = page({}, data);
    await view.take(code({ i: ID, t: "4", l: [["Tea", 1, []]], a: minute }));
    expect(cashierWindow(view)).toContain("-3.00 EGP");
    expect(cashierWindow(view)).toContain("27.00 EGP");
  });

  it("takes a pasted code when the camera fails, with the same time and menu checks as a scan (owner, Dec 15)", async () => {
    const view = page();
    const text = code({ i: ID, t: "3", l: [["Tea", 1, []]], a: now() });
    // a copy from another app can wrap the code over lines and add spaces at its ends
    expect(await view.paste(`  ${text.slice(0, 20)}\n${text.slice(20)}\r\n `)).toBe("Order added.");
    expect(view.open()).toContain("Table 3");
    expect(await view.paste(code({ i: ID, t: "3", l: [["Tea", 1, []]], a: now() - 181 }))).toBe("This order code is more than 3 hours old, so it was not added. Ask the guest to order again.");
    expect(await view.paste(code({ i: "00000000-0000-4000-8000-000000000002", t: "3", l: [["Hot chocolate", 1, []]], a: now() }))).toBe("This order has items that are not on the menu, so it was not added.");
    expect(await view.paste("table 3, two teas")).toBeNull();
  });

  it("keeps today's orders on this phone, and an open order from the last 12 hours past midnight (job 7 item 10)", async () => {
    const entry = (t: string, at: number, done: boolean) => ({ i: ID, t, n: "", p: "", o: "", l: [["Tea", 1, []]], code: "NXO2:x", at, done });
    // the phone's clock at 2 AM: orders from 9 PM and 11 PM last night, and older ones
    const twoAm = new Date(); twoAm.setHours(2, 0, 0, 0);
    const at = (hoursAgo: number) => twoAm.getTime() - hoursAgo * 36e5;
    const list = [entry("9", at(48), false), entry("8", at(13), false), entry("7", at(5), false), entry("6", at(3), true)];
    const view = page({ "nextap:waiter:cafe": JSON.stringify(list) }, siteData, twoAm.getTime());
    expect(view.open()).toContain("Table 7");      // still open from 9 PM: stays past midnight
    expect(view.open()).not.toContain("Table 8");  // open but older than 12 hours
    expect(view.open()).not.toContain("Table 9");
    expect(view.done()).not.toContain("Table 6");  // done before midnight: gone with the day
  });

  it("cuts a long note by letters, as the guest page does, never splitting an emoji (job 7)", async () => {
    const view = page();
    expect(await view.take(code({ i: ID, t: "4", o: `${"a".repeat(99)}😀bbb`, l: [["Tea", 1, []]], a: now() }))).toBe("Order added.");
    expect(view.open()).toContain(`${"a".repeat(99)}😀`);
    expect(view.open()).not.toContain("bbb");
    expect(view.open()).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
    // the guest's note box takes the 100 letters that reach staff, not 300 cut without a word
    expect(source("site/cart.js")).toContain('id="cart-note-text" rows="1" maxlength="100"');
  });

  it("matches a menu name or choice longer than the code's cut (job 7 item 8)", async () => {
    const long = "Iced caramel macchiato with oat milk and a double shot of espresso";   // 66 characters
    const choice = "Extra syrup flavour for the drink";
    const data = { ...siteData, catalog: { ...siteData.catalog, products: [...siteData.catalog.products,
      { id: "long", productCode: "long", title: { en: long }, position: 2, imageAssetId: null, categoryIds: ["drinks"], priceMinor: 7000,
        options: [{ id: "syrup", title: { en: "Choose your syrup please" }, selection: "single", values: [{ label: { en: choice }, priceMinorDelta: 500 }] }] }] } };
    const view = page({}, data);
    // the guest's cart sends both cut to 60 characters (site/pager-request.js)
    const sent = [long.slice(0, 60), 1, [`Choose your syrup please: ${choice}`.slice(0, 60)]];
    expect(await view.take(code({ i: ID, t: "5", l: [sent], a: now() }))).toBe("Order added.");
    expect(cashierWindow(view)).toContain("75.00 EGP");
  });

  it("matches and shows a name up to 80 letters whole, as the guest's cart now sends it (Job 8 item 5)", async () => {
    const long = "Iced Vanilla Oat Cloud Latte with Extra Caramel Drizzle and Toasted Coconut Foam";   // 80 characters
    const data = { ...siteData, catalog: { ...siteData.catalog, products: [...siteData.catalog.products,
      { id: "long", productCode: "long", title: { en: long }, position: 2, imageAssetId: null, categoryIds: ["drinks"], priceMinor: 7000, options: [] }] } };
    const view = page({}, data);
    expect(await view.take(code({ i: ID, t: "5", l: [[long, 1, []]], a: now() }))).toBe("Order added.");
    expect(view.open()).toContain(long);
    expect(cashierWindow(view)).toContain("70.00 EGP");
  });

  it("refuses a code over 40 lines with its count, never cutting it to 40 (Job 8 item 4)", async () => {
    const view = page();
    const lines = Array.from({ length: 45 }, () => ["Tea", 1, []]);
    expect(await view.take(code({ i: ID, t: "5", l: lines, a: now() }))).toBe("This code has 45 items; only 40 can be sent. Ask the guest to send a second order.");
    expect(view.stored()).toBeUndefined();
    expect(await view.take(code({ i: ID, t: "5", l: lines.slice(0, 40), a: now() }))).toBe("Order added.");
  });

  it("warns about an item sold out since the order and leaves it out of the total, without refusing the code (job 7 item 5)", async () => {
    const soldOutUntilUtc = new Date(Date.now() + 36e5).toISOString();
    const data = { ...siteData, settings: { ...siteData.settings, charges: { onsite: { servicePercent: 0, taxPercent: 0 }, deals: [] } },
      catalog: { ...siteData.catalog, products: siteData.catalog.products.map((p) => (p.id === "tea" ? { ...p, soldOutUntilUtc } : p)) } };
    const view = page({}, data);
    expect(await view.take(code({ i: ID, t: "6", l: [["Tea", 2, []], ["Coffee", 1, []]], a: now() }))).toBe("Order added.");
    for (const html of [view.open(), cashierWindow(view)]) {
      expect(html).toContain("Sold out");
      expect(html).toContain("Some items are sold out now, so they are left out of the total. Check with the guest.");
    }
    expect(view.window()).toMatch(/Total<\/span><span>50\.00 EGP/);
  });
});

describe("waiter scan page: one order open, the rest a line each", () => {
  const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
  const order = (n: number) => code({ i: id(n), t: String(n), l: [["Tea", n, []]], a: now() - n });
  const openCards = (html: string) => [...html.matchAll(/class="wp-open" data-id="([^"]+)"/g)].map((match) => match[1]);
  const rows = (html: string) => [...html.matchAll(/class="wp-row[^"]*" data-id="([^"]+)"/g)].map((match) => match[1]);
  const saved = (view: ReturnType<typeof page>) => JSON.parse(view.stored()!) as Array<{ i: string; done: boolean }>;
  async function three() {
    const view = page();
    for (const n of [1, 2, 3]) await view.take(order(n));
    return view;
  }

  it("opens the newest scan, and another on a press, closing the first", async () => {
    const view = await three();
    expect(openCards(view.open())).toEqual([id(3)]);
    expect(rows(view.open()).sort()).toEqual([id(1), id(2)]);
    view.press("open", id(1));
    expect(openCards(view.open())).toEqual([id(1)]);
    expect(rows(view.open()).sort()).toEqual([id(2), id(3)]);
    // the same code again brings its order up
    expect(await view.take(order(2))).toBe("This order is already in your list.");
    expect(openCards(view.open())).toEqual([id(2)]);
  });

  it("moves an order to Done and back, on this phone, keeping its window's actions", async () => {
    const view = await three();
    const inside = cashierWindow(view, id(3));
    expect([...inside.matchAll(/data-w="(\w+)"/g)].map((match) => match[1])).toEqual(["help", "close", "whatsapp", "toggle", "remove"]);
    view.press("toggle", id(3));
    expect(view.dialog.open).toBe(false);
    expect(saved(view).find((entry) => entry.i === id(3))!.done).toBe(true);
    expect(rows(view.done())).toEqual([id(3)]);
    expect(view.done()).toContain(">Reopen</button>");
    expect(openCards(view.open())).toHaveLength(1);
    // a done order still has its bill and its code for the cashier
    expect(cashierWindow(view, id(3))).toContain("<canvas>");
    view.press("toggle", id(3));
    expect(openCards(view.open())).toEqual([id(3)]);
    expect(view.done()).toBe("");
  });

  it("removes an order only after asking, and takes the same code again afterwards", async () => {
    const view = await three();
    cashierWindow(view, id(2));
    view.press("remove", id(2));
    expect(view.window()).toContain("There is no other copy.");
    expect(saved(view)).toHaveLength(3);
    view.press("keep", id(2));
    expect(view.window()).toContain("<canvas>");
    view.press("remove", id(2));
    view.press("removeyes", id(2));
    expect(saved(view).map((entry) => entry.i).sort()).toEqual([id(1), id(3)]);
    expect(view.open()).not.toContain(id(2));
    expect(await view.take(order(2))).toBe("Order added.");
  });

  it("says to ask the guest when nothing is open", () => {
    expect(page().open()).toContain("No open orders. Ask the guest for their order code.");
  });
});

describe("waiter scan page: a choice too long for the code", () => {
  it("ends with …, on the order and in the bill", async () => {
    const value = "Whole grain bread baked fresh with toasted sesame seeds and local thyme";
    const data = { ...siteData, catalog: { ...siteData.catalog, products: [...siteData.catalog.products,
      { id: "roll", productCode: "roll", title: { en: "Roll" }, position: 2, imageAssetId: null, categoryIds: ["drinks"], priceMinor: 4000,
        options: [{ id: "bread", title: { en: "Bread" }, selection: "single", values: [{ label: { en: value }, priceMinorDelta: 700 }] }] }] } };
    const sent = `Bread: ${value}`.slice(0, 60);
    const view = page({}, data);
    expect(await view.take(code({ i: ID, t: "4", l: [["Roll", 1, [sent]]], a: now() }))).toBe("Order added.");
    const marked = `${sent.slice(0, 59).trimEnd()}…`;
    expect(view.open()).toContain(marked);
    const bill = cashierWindow(view);
    expect(bill).toContain(marked);
    expect(bill).toContain("47.00 EGP");
  });
});

describe("waiter scan page: already with the cashier", () => {
  const order = { i: ID, t: "4", l: [["Tea", 1, []]] };
  const unknown = "Not known if the cashier has it. Check with them.";

  it("says so for a marked code, and never calls an unmarked one not sent", async () => {
    const marked = page();
    await marked.take(code({ ...order, r: 1, a: now() }));
    expect(marked.open()).toContain("Already with the cashier.");
    expect(marked.open()).not.toContain(unknown);
    const plain = page();
    await plain.take(code({ ...order, a: now() }));   // also every code from an older saved page
    expect(plain.open()).toContain(unknown);
    expect(plain.open()).not.toMatch(/Already with|not sent/i);
  });

  it("takes the mark from a later code of the same order, and never takes it back", async () => {
    const view = page();
    await view.take(code({ ...order, a: now() }));
    expect(await view.take(code({ ...order, r: 1, a: now() }))).toBe("This order is already in your list.");
    expect(view.open()).toContain("Already with the cashier.");
    await view.take(code({ ...order, a: now() }));
    expect(view.open()).toContain("Already with the cashier.");
    expect(JSON.parse(view.stored()!)).toMatchObject([{ got: true }]);
  });
});

describe("waiter scan page: rendered from the live page", () => {
  const facts: FreeItemPage = { businessName: "Cafe <One>", language: "en", logo: null, cover: null, mediaBasePath: undefined, primary: "#123456", secondary: null };
  const live = (data: unknown, map?: Record<string, string>) => `<html><body><script type="application/json" id="nextap-site-data">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`
    + (map ? `<script type="application/json" id="nextap-asset-map">${JSON.stringify(map)}</script>` : "") + "</body></html>";

  it("takes the menu, the tier flag and the cart scripts' hashed names, and nothing the waiter does not need", () => {
    const parts = waiterPageParts(live({ ...siteData, page: { wifi: "secret" }, previews: { a: "data:" } }, {
      "/profile-assets/profile-cart-routing.js": "/profile-assets/profile-cart-routing.0123456789abcdef.js",
      "/profile-assets/site/catalog-data.js": "/profile-assets/site/catalog-data.0123456789abcdef.js",
      "/profile-assets/site/cart-order.js": "javascript:alert(1)",
    }))!;
    expect(parts.waiter).toBe(true);
    expect(parts.scripts).toEqual(["/profile-assets/profile-cart-routing.0123456789abcdef.js",
      "/profile-assets/site/catalog-data.0123456789abcdef.js", "/profile-assets/site/cart-order.js"]);
    const data = JSON.parse(parts.siteData) as Record<string, unknown>;
    expect(data.page).toBeUndefined();
    expect(data.previews).toBeUndefined();
    expect((data.catalog as { products: unknown[] }).products).toHaveLength(2);
  });

  it("signs up for offline use with the service worker script the live page itself loads (job 7 call 9)", async () => {
    const hashed = live(siteData).replace("<body>", '<body><script src="/profile-assets/site/sw-register.0123456789abcdef.js" defer fetchpriority="high"></script>');
    const parts = waiterPageParts(hashed)!;
    expect(parts.scripts.at(-1)).toBe("/profile-assets/site/sw-register.0123456789abcdef.js");
    const { html } = await renderWaiterPage(facts, parts, { slug: "cafe" });
    expect(html).toContain('<script src="/profile-assets/site/sw-register.0123456789abcdef.js" defer></script>');
    // a look-alike name is not taken
    const odd = live(siteData).replace("<body>", '<body><script src="/profile-assets/site/sw-register.evil.js"></script>');
    expect(waiterPageParts(odd)!.scripts).toHaveLength(3);
  });

  it("has no page without a menu, and reports a page below tier 2", () => {
    expect(waiterPageParts(live({ ...siteData, catalog: { ...siteData.catalog, products: [] } }))).toBeNull();
    expect(waiterPageParts("<html></html>")).toBeNull();
    expect(waiterPageParts(live({ ...siteData, waiter: undefined }))?.waiter).toBe(false);
  });

  it("is a page in the café's name and colours with no inline script, and its scripts in order", async () => {
    const { html, csp } = await renderWaiterPage(facts, waiterPageParts(live(siteData))!, { slug: "cafe" });
    expect(html).toContain("Cafe &lt;One&gt;");
    expect(html).toContain("--primary:#123456");
    expect(html).toContain('<meta name="robots" content="noindex,nofollow">');
    expect(csp).toContain("script-src 'self';");
    expect(csp).toContain("worker-src 'self'");
    const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map((match) => match[1]);
    expect(scripts).toEqual(["/profile-assets/profile-cart-routing.js", "/profile-assets/site/catalog-data.js", "/profile-assets/site/cart-order.js",
      "/profile-assets/site/assets/vendor/gold-qr-swarm.js", "/profile-assets/waiter.js"]);
    expect(html).not.toMatch(/<script>(?!<)/);
    expect(html).not.toContain(" style=");
    // the order code in the café's own colours, dark on white (owner, Dec 15)
    expect(html).toContain('<body data-slug="cafe" data-qr="#123456,#0b2035,#123456">');
  });

  it("keeps NexTap's gold order code for the template's own colours", async () => {
    const { html } = await renderWaiterPage({ ...facts, primary: "#490f24", secondary: null }, waiterPageParts(live(siteData))!, { slug: "cafe" });
    expect(html).toContain('<body data-slug="cafe">');
    expect(html).not.toContain("data-qr");
  });
});

describe("waiter scan page: the camera", () => {
  // Writing the window's markup gives it a new, empty text box, as in a browser; that is what lost the typed code.
  function scanWindow() {
    let html = "";
    const parts = { say: { textContent: "" }, box: { value: "" } };
    let click: (event: unknown) => void = () => {};
    let refuse: () => void = () => {};
    const video = { play: async () => {}, remove() { html = html.replace(/<video[^>]*><\/video>/, ""); } };
    const dialog = { open: false, addEventListener() {}, showModal() { this.open = true; }, close() { this.open = false; },
      get innerHTML() { return html; },
      set innerHTML(next: string) { html = next; parts.say.textContent = /data-w-say>([^<]*)</.exec(next)?.[1] ?? ""; parts.box.value = ""; },
      querySelector: (selector: string) => selector === "video" ? (html.includes("<video") ? video : null) : selector === "[data-w-say]" ? parts.say : parts.box };
    const el = () => ({ innerHTML: "", textContent: "", dataset: {}, insertAdjacentHTML() {}, querySelector: () => null });
    const context = createContext({ JSON, Math, Date, Promise, Worker: class {}, clearTimeout,
      navigator: { mediaDevices: { getUserMedia: () => new Promise((_resolve, reject) => { refuse = () => reject(new Error("NotAllowedError")); }) } },
      localStorage: { getItem: () => null, setItem() {} },
      document: { documentElement: { lang: "en" }, body: { dataset: { slug: "cafe" } }, getElementById: () => ({ textContent: "{}" }),
        addEventListener: (type: string, handler: (event: unknown) => void) => { if (type === "click") click = handler; },
        querySelector: (selector: string) => (selector === "[data-w-dialog]" ? dialog : el()) } });
    runInContext(source("waiter.js"), context);
    const scan = () => click({ target: { closest: (selector: string) => (selector === "[data-w]" ? { dataset: { w: "scan" }, closest: () => null } : null) } });
    return { dialog, parts, scan, refuse: async () => { refuse(); await new Promise((done) => setTimeout(done, 0)); } };
  }

  it("keeps what was typed when the camera is refused while the window is open", async () => {
    const view = scanWindow();
    view.scan();
    expect(view.dialog.innerHTML).toContain("<video");
    view.parts.box.value = "NXO1:jtyped";
    await view.refuse();
    expect(view.parts.box.value).toBe("NXO1:jtyped");
    expect(view.parts.say.textContent).toContain("The camera cannot open here.");
    expect(view.dialog.innerHTML).not.toContain("<video");
    expect(view.dialog.innerHTML).toContain("data-w-code");
  });
});
