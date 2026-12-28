// The guest page's part of order-times.js (the rule itself is site-order-rule.test.ts): what the cart shows and lets
// through when a type cannot be sent. Runs open-status.js and order-times.js in a vm context with a small stand-in cart and
// a fixed clock. Excludes the /v read (site-menu-refresh.test.ts) and the real cart, which the browser walk covers.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { closedOrder, type ClosedOrderInput } from "../../workers/phase1-foundation/src/domain/order-closed";

const site = new URL("../../workers/phase1-foundation/public/profile-assets/site/", import.meta.url);
const source = (name: string) => readFileSync(new URL(name, site), "utf8");

type Mode = "dine_in" | "delivery" | "pickup";
type Window = { w: number[][]; x: unknown[] };
const daily = (from: number, to: number): Window => ({ w: [0, 1, 2, 3, 4, 5, 6].map((day) => [day, from, to]), x: [] });
const planOf = (hours: Window, extra: object = {}) => ({ on: 1, tz: "Africa/Cairo", m: { dine_in: hours, delivery: hours, pickup: hours }, ...extra });
const NINE_TO_ELEVEN = planOf(daily(540, 1380));
/** A Cairo winter time (UTC+2) as an instant. */
const cairo = (time: string, date = "2026-12-16") => Date.parse(`${date}T${time}:00+02:00`);

/** Attributes, text and style of one stand-in element. */
function element(text = "") {
  const attributes: Record<string, string> = {};
  let hidden = false, writes = 0;   // in a browser every set of `hidden` calls the page's observer, also to the same value
  return { textContent: text, get hidden() { return hidden; }, set hidden(value: boolean) { hidden = value; writes += 1; }, get writes() { return writes; }, disabled: false, style: { opacity: "" as string | number }, attributes,
    getAttribute: (name: string) => attributes[name] ?? null, setAttribute: (name: string, value: unknown) => { attributes[name] = String(value); },
    removeAttribute: (name: string) => { delete attributes[name]; } };
}

interface Options {
  now?: number; lang?: "en" | "ar"; times?: unknown; booking?: boolean; days?: number; modes?: Mode[]; chosen?: Mode; endpoint?: boolean;
  /** The /v read: the stops line and the answer's headers; null before any read. */
  version?: { stops?: string; date?: string; age?: string } | null;
}

function openCart(options: Options = {}) {
  const clock = { now: options.now ?? cairo("08:00") };
  class PageDate extends Date {
    constructor(...parts: unknown[]) { super(...((parts.length ? parts : [clock.now]) as [number])); }
    static override now() { return clock.now; }
  }
  const modes = options.modes ?? ["dine_in", "delivery", "pickup"];
  let chosen: Mode = options.chosen ?? "delivery";
  const confirm = element(), status = element();
  status.hidden = true;
  const segments = modes.map((mode, index) => Object.assign(element(), { mode, dataset: { mode: String(index) } }));
  let line: (ReturnType<typeof element> & { isConnected?: boolean; className?: string }) | null = null;
  const observers: Array<() => void> = [];
  const timers: Array<() => void> = [];
  const listeners: Record<string, Array<(event: unknown) => void>> = {};
  const listen = (type: string, fn: (event: unknown) => void) => { (listeners[type] ??= []).push(fn); };
  const asked: unknown[] = [];
  let checked = 0;   // the cart's own input handler: it paints its Confirm again
  const cartButtonText = () => (chosen === "dine_in" ? "Confirm" : "Confirm on whatsapp");
  const receive = {
    querySelector: (selector: string) => (selector === '[aria-pressed="true"]' ? segments.find((seg) => seg.mode === chosen) ?? null
      : null),
    querySelectorAll: () => segments,
  };
  const stub = { contains: (node: typeof line) => node!.isConnected === true, prepend: (node: typeof line) => { node!.isConnected = true; } };
  let windows = 0;   // taps on Change beside the time, which opens the time window (cart-time.js)
  const summary = {
    querySelector: (selector: string) => (selector === ".cart-confirm" ? confirm : selector === ".cart-status" ? status : selector === ".bill-stub" ? stub : null),
    addEventListener: (_type: string, fn: (event: unknown) => void) => listen("click", fn),
  };
  const details = {
    at: "", querySelector: () => ({ click: () => { windows += 1; } }),
    addEventListener: (_type: string, fn: (event: unknown) => void) => listen("input", fn),
    dispatchEvent: () => { checked += 1; confirm.textContent = cartButtonText(); confirm.setAttribute("aria-disabled", "false"); listeners.input?.forEach((fn) => fn({})); return true; },
  };
  const document = {
    documentElement: { lang: options.lang ?? "en" }, addEventListener: listen, querySelector: () => null,
    getElementById: (id: string) => (id === "cart-summary" ? summary : id === "cart-receive" ? receive : id === "cart-details" ? details
      : null),
    createElement: () => { line = element(); return line; },
  };
  const versionOf = (read: NonNullable<Options["version"]>) => [read.stops, { get: (name: string) => (name === "date" ? read.date ?? null : read.age ?? null) }, clock.now];
  const data = {
    waiter: 1, settings: { times: "times" in options ? options.times : NINE_TO_ELEVEN, booking: options.booking ? 1 : undefined, remote: options.days === undefined ? undefined : { days: options.days },
      orderModes: modes.map((id) => ({ id })) },
  };
  const context = createContext({
    document, __nextapSiteData: data, Date: PageDate, Intl, JSON, Object,
    MutationObserver: class { constructor(fn: () => void) { observers.push(fn); } observe() { /* the test calls redraw() */ } },
    setInterval: (fn: () => void) => { timers.push(fn); return 0; },
    addEventListener: listen,
    Event: class { constructor(public type: string) {} },
    SitePagerRequest: { endpoint: () => (options.endpoint === false ? "" : "/api/pager") },
    SiteMenuCheck: (soon: unknown) => asked.push(soon),
  });
  (context as { globalThis?: unknown }).globalThis = context;
  confirm.textContent = cartButtonText();
  if (options.version !== null) (context as { SiteVersion?: unknown }).SiteVersion = versionOf(options.version ?? {});
  runInContext(source("open-status.js"), context);
  runInContext(source("order-times.js"), context);
  const redraw = () => observers.forEach((fn) => fn());
  return {
    clock, confirm, windows: () => windows, segments, data, context, asked, listeners,
    /** The line under Confirm: what the guest reads there, and cart.js's and phone.js's way of writing it. */
    under: () => (status.hidden ? "" : status.textContent),
    say: (text: string) => { status.textContent = text; status.hidden = !text; redraw(); },
    checked: () => checked,
    note: () => (line && !line.hidden ? line.textContent : ""),
    writes: () => line?.writes,
    redraw,
    /** Its first sentence: why the chosen type cannot be sent. */
    reason: () => (line && !line.hidden ? line.textContent.split(". ")[0] : ""),
    /** The 15 seconds' check. */
    tick: (at?: number) => { if (at !== undefined) clock.now = at; timers.forEach((fn) => fn()); redraw(); },
    /** menu-refresh.js read /v. */
    read: (read: NonNullable<Options["version"]>) => { (context as { SiteVersion?: unknown }).SiteVersion = versionOf(read);
      (context as { SiteOrderTimes?: () => void }).SiteOrderTimes?.(); redraw(); },
    /** cart.js changes the order type and paints its button for it. */
    choose: (mode: Mode) => { chosen = mode; confirm.textContent = cartButtonText(); confirm.setAttribute("aria-disabled", "false"); redraw(); },
    /** cart.js builds the summary again (a new item): an empty button, then its text. */
    rebuild: () => { confirm.textContent = ""; redraw(); confirm.textContent = cartButtonText(); redraw(); },
    /** The time window sets a time (cart.js setTime). */
    pickAt: (value: string) => { details.at = value; confirm.textContent = cartButtonText(); (context as { SiteOrderTimes?: () => void }).SiteOrderTimes?.(); redraw(); },
    /** A tap on the send button: true when it reaches the cart's own handler. */
    send: () => { let reached = true; listeners.click?.forEach((fn) => fn({ target: { closest: () => confirm }, stopPropagation: () => { reached = false; } })); return reached; },
  };
}
const stop = (type: Mode, from: number, until: number | null) => JSON.stringify({ [type]: { from, until } });

describe("order-times.js in the cart: hours", () => {
  it("writes nothing when nothing changed: its own observer sees every write, so one more each time would freeze the page", () => {
    for (const now of [cairo("08:00"), cairo("12:00")]) {
      const cart = openCart({ now });
      cart.redraw();
      const before = cart.writes();
      cart.redraw(); cart.redraw();
      expect(cart.writes()).toBe(before);
    }
  });

  it("says in the bill's stub why and when it opens, offers a time to book on the button, and sends nothing", () => {
    const cart = openCart({ now: cairo("08:00") });
    expect(cart.confirm.textContent).toBe("Book a time");
    expect(cart.reason()).toBe("Delivery opens at 9:00 AM");
    expect(cart.confirm.attributes["aria-disabled"]).toBe("false");
    expect(cart.note()).toBe("Delivery opens at 9:00 AM. Your cart is kept.");
    expect(cart.send()).toBe(false);
    expect(cart.windows()).toBe(1);   // the tap opens the time window instead
    // the closed types are marked, not hidden
    expect(cart.segments.map((seg) => seg.style.opacity)).toEqual([".45", ".45", ".45"]);
    expect(cart.segments[0]!.attributes["aria-label"]).toBe("Table orders open at 9:00 AM");
    expect(cart.segments[2]!.attributes["aria-label"]).toBe("Pickup opens at 9:00 AM");
  });

  it("only says closed where nothing can be booked: a table order, an owner who turned later orders off, no opening in sight", () => {
    for (const options of [{ chosen: "dine_in" }, { days: 0 }, { times: planOf({ w: [], x: [] }) }] as Options[]) {
      const cart = openCart({ now: cairo("08:00"), ...options });
      expect([cart.confirm.textContent, cart.confirm.attributes["aria-disabled"], cart.send(), cart.windows()]).toEqual(["Closed now", "true", false, 0]);
    }
    const paused = openCart({ now: cairo("12:00"), lang: "ar", version: { stops: stop("delivery", cairo("11:00"), null) } });
    expect(paused.confirm.textContent).toBe("الطلب متوقف");
    expect(openCart({ now: cairo("08:00"), lang: "ar" }).confirm.textContent).toBe("احجز لموعد");
  });

  it("opens by itself when the time comes, giving the button back to the cart, which checks its fields again", () => {
    const cart = openCart({ now: cairo("08:59") });
    cart.tick(cairo("09:00"));
    expect(cart.confirm.textContent).toBe("Confirm on whatsapp");
    expect(cart.checked()).toBe(1);
    expect(cart.note()).toBe("");
    expect(cart.segments[0]!.style.opacity).toBe("");
    expect(cart.segments[0]!.attributes["aria-label"]).toBeUndefined();
    expect(cart.send()).toBe(true);
  });

  it("writes the approved Arabic, a table order's too, and tomorrow's opening", () => {
    const cart = openCart({ lang: "ar", now: cairo("23:30"), chosen: "dine_in" });
    expect(cart.reason()).toBe("الطلب داخل المكان يفتح غدًا الساعة 9:00 ص");
    expect(cart.note()).toBe("الطلب داخل المكان يفتح غدًا الساعة 9:00 ص. طلبك محفوظ في السلة.");
  });

  it("warns in the five minutes' grace after closing and then closes, after midnight too", () => {
    const cart = openCart({ times: planOf(daily(1080, 120)), now: cairo("01:00") });
    expect(cart.send()).toBe(true);
    cart.tick(cairo("02:03"));
    expect(cart.note()).toBe("We just closed. Send your order in the next 5 minutes.");
    expect(cart.send()).toBe(true);
    cart.tick(cairo("02:05"));
    expect(cart.reason()).toBe("Delivery opens at 6:00 PM");
    expect(cart.send()).toBe(false);
  });

  it("follows the cafe's clock across the night Egypt's clocks go forward", () => {
    // 24 April 2026: UTC+3 from midnight, so 9:00 in Cairo is 06:00 UTC, an hour earlier than the day before
    const cart = openCart({ now: Date.parse("2026-04-24T05:59:00Z") });
    expect(cart.reason()).toBe("Delivery opens at 9:00 AM");
    cart.tick(Date.parse("2026-04-24T06:00:00Z"));
    expect(cart.confirm.textContent).toBe("Confirm on whatsapp");
  });

  it("corrects a wrong phone clock by the Date of /v, a cached answer's too, but not without a readable Date", () => {
    const date = new Date(cairo("10:00")).toUTCString();
    expect(openCart({ now: cairo("03:00"), version: { date } }).send()).toBe(true);
    expect(openCart({ now: cairo("10:00"), version: { date: new Date(cairo("03:00")).toUTCString() } }).send()).toBe(false);
    // Cloudflare sends the current Date on a cache hit, with its Age
    expect(openCart({ now: cairo("03:00"), version: { date, age: "2856" } }).send()).toBe(true);
    expect(openCart({ now: cairo("10:00"), version: {} }).send()).toBe(true);
    expect(openCart({ now: cairo("10:00"), version: { date: "not a date" } }).send()).toBe(true);
    // the correction holds for a later answer with no Date
    const cart = openCart({ now: cairo("03:00"), version: { date } });
    cart.read({});
    expect(cart.send()).toBe(true);
  });

  it("blocks nothing before the version file was read once, then judges at once", () => {
    const cart = openCart({ version: null });
    expect(cart.confirm.textContent).toBe("Confirm on whatsapp");
    expect(cart.send()).toBe(true);
    cart.read({});
    expect(cart.reason()).toBe("Delivery opens at 9:00 AM");
  });

  it("names the other types that are open, and frees the button when the guest takes one", () => {
    const plan = { on: 1, tz: "Africa/Cairo", m: { delivery: daily(780, 1380) } };
    const cart = openCart({ times: plan, now: cairo("10:00") });
    expect(cart.note()).toBe("Delivery opens at 1:00 PM. Your cart is kept. Open now: Table orders, Pickup");
    cart.choose("dine_in");
    expect(cart.confirm.textContent).toBe("Confirm");
    expect(cart.note()).toBe("");
    expect(cart.send()).toBe(true);
    cart.choose("delivery");
    expect(cart.reason()).toBe("Delivery opens at 1:00 PM");
  });

  it("says only that it is closed when no opening is within a week", () => {
    const cart = openCart({ times: planOf({ w: [], x: [] }), lang: "ar" });
    expect(cart.reason()).toBe("التوصيل مغلق الآن");
    expect(openCart({ times: planOf({ w: [], x: [] }), chosen: "dine_in" }).reason()).toBe("Table orders are closed now");
  });
});

describe("order-times.js in the cart: Stop orders", () => {
  it("starts, ends and is lifted while the cart is open, leaving the other types alone", () => {
    const cart = openCart({ now: cairo("19:00") });
    expect(cart.send()).toBe(true);
    cart.read({ stops: stop("delivery", cairo("18:59"), cairo("19:30")) });
    expect(cart.reason()).toBe("Delivery is paused until 7:30 PM");
    expect(cart.note()).toBe("Delivery is paused until 7:30 PM. Open now: Table orders, Pickup");
    expect(cart.send()).toBe(false);
    expect(cart.asked).toEqual([1]);   // a tap asks, within the minute rule, whether it was lifted
    cart.tick(cairo("19:30"));
    expect(cart.confirm.textContent).toBe("Confirm on whatsapp");
    cart.read({ stops: stop("delivery", cairo("19:30"), null) });
    expect(cart.reason()).toBe("Delivery is paused for now");
    cart.read({});
    expect(cart.confirm.textContent).toBe("Confirm on whatsapp");
    expect(cart.send()).toBe(true);
  });

  it("writes the approved Arabic, and shows the next opening when the stop ends while closed", () => {
    const paused = openCart({ lang: "ar", now: cairo("19:00"), version: { stops: stop("delivery", cairo("18:00"), cairo("19:30")) } });
    expect(paused.reason()).toBe("التوصيل متوقف مؤقتًا حتى 7:30 م");
    expect(paused.note()).toBe("التوصيل متوقف مؤقتًا حتى 7:30 م. متاح الآن: الطلب داخل المكان، الاستلام");
    const open = openCart({ lang: "ar", now: cairo("19:00"), version: { stops: stop("delivery", cairo("18:00"), null) } });
    expect(open.reason()).toBe("التوصيل متوقف مؤقتًا");
    const night = openCart({ now: cairo("22:45"), version: { stops: stop("delivery", cairo("22:00"), cairo("23:15")) } });
    expect(night.reason()).toBe("Delivery opens tomorrow at 9:00 AM");
  });

  it("works on a page whose owner has not turned hours on (m: {}), and stops a booking with no time", () => {
    const cart = openCart({ times: { on: 1, tz: "Africa/Cairo", m: {} }, booking: true, chosen: "pickup", now: cairo("03:00") });
    expect(cart.send()).toBe(true);
    cart.read({ stops: stop("pickup", cairo("02:00"), null) });
    expect(cart.reason()).toBe("Booking is paused for now");
    expect(cart.segments[2]!.style.opacity).toBe(".45");
  });
});

describe("order-times.js in the cart: the button gets the cart's own text back", () => {
  const TYPES = [
    ["delivery", "Confirm on whatsapp", "Delivery opens", "Delivery is"],
    ["dine_in", "Confirm", "Table orders open", "Table orders are"],
  ] as const;

  it.each(TYPES)("after the reason changed once while closed (%s)", (mode, own, opens, is) => {
    const cart = openCart({ chosen: mode, now: cairo("08:00") });
    expect(cart.reason()).toBe(`${opens} at 9:00 AM`);
    cart.read({ stops: stop(mode, cairo("07:59"), cairo("09:30")) });
    expect(cart.reason()).toBe(`${is} paused until 9:30 AM`);
    cart.tick(cairo("09:30"));
    expect(cart.confirm.textContent).toBe(own);
  });

  it.each(TYPES)("after it changed twice, over midnight and into a stop (%s)", (mode, own, opens, is) => {
    const cart = openCart({ chosen: mode, now: cairo("23:30") });
    expect(cart.reason()).toBe(`${opens} tomorrow at 9:00 AM`);
    cart.tick(cairo("00:10", "2026-12-17"));
    expect(cart.reason()).toBe(`${opens} at 9:00 AM`);
    cart.read({ stops: stop(mode, cairo("00:00", "2026-12-17"), cairo("09:30", "2026-12-17")) });
    expect(cart.reason()).toBe(`${is} paused until 9:30 AM`);
    cart.tick(cairo("09:30", "2026-12-17"));
    expect(cart.confirm.textContent).toBe(own);
  });

  it.each([[TYPES[0], TYPES[1]], [TYPES[1], TYPES[0]]])("takes the text of the type chosen while closed, after the cart built its button again too (%s)", (from, to) => {
    const [mode, own, opens, is] = to;
    const cart = openCart({ chosen: from[0], now: cairo("08:00") });
    cart.choose(mode);
    cart.rebuild();
    expect(cart.reason()).toBe(`${opens} at 9:00 AM`);
    cart.read({ stops: stop(mode, cairo("07:59"), cairo("09:30")) });
    expect(cart.reason()).toBe(`${is} paused until 9:30 AM`);
    cart.tick(cairo("09:30"));
    expect(cart.confirm.textContent).toBe(own);
  });
});

describe("order-times.js in the cart: the server's refusal under Confirm", () => {
  /** The server's own words for a stopped type, or for hours that are over. */
  const refusal = (mode: Mode, language: "en" | "ar" = "en", stopped = true) => closedOrder({
    planJson: JSON.stringify(NINE_TO_ELEVEN), stopsJson: stopped ? stop(mode, 0, null) : null, mode, now: cairo("08:00"),
    newPage: true, language,
  } satisfies ClosedOrderInput)!.message;
  /** The server refused, then the page read the running stop. */
  const refused = (mode: Mode, lang: "en" | "ar" = "en") => {
    const cart = openCart({ now: cairo("12:00"), chosen: mode, lang });
    cart.say(refusal(mode, lang));
    cart.read({ stops: stop(mode, cairo("11:59"), null) });
    return cart;
  };

  it.each(["en", "ar"] as const)("stays while the type is closed and goes when it can be sent again (%s)", (lang) => {
    for (const mode of ["dine_in", "delivery", "pickup"] as const) {
      const cart = refused(mode, lang);
      cart.tick(cairo("12:05"));
      expect(cart.under()).toBe(refusal(mode, lang));
      cart.read({ stops: "" });
      expect(cart.under()).toBe("");
      expect(cart.confirm.attributes["aria-disabled"]).toBe("false");
    }
  });

  it.each(["en", "ar"] as const)("goes when another type is chosen, a closed one too (%s)", (lang) => {
    const cart = refused("delivery", lang);
    cart.choose("dine_in");
    expect(cart.under()).toBe("");

    const both = openCart({ now: cairo("08:00"), lang });   // every type is shut by the hours, but a pickup by its time
    both.say(refusal("delivery", lang, false));
    expect(both.under()).not.toBe("");
    both.choose("dine_in");
    expect(both.under()).toBe("");
  });

  it("goes when the opening hour comes, or a time is chosen", () => {
    const cart = openCart({ now: cairo("08:59") });
    cart.say(refusal("delivery", "en", false));
    cart.tick(cairo("09:00"));
    expect(cart.under()).toBe("");

    const pickup = openCart({ now: cairo("08:00"), chosen: "pickup" });
    pickup.say(refusal("delivery", "en", false));
    pickup.pickAt("2026-12-17T10:00");
    expect(pickup.under()).toBe("");
  });

  it("stays while the page does not know the type is closed", () => {
    const cart = openCart({ now: cairo("12:00") });
    cart.say(refusal("delivery"));
    cart.tick(cairo("12:05"));
    expect(cart.under()).toBe(refusal("delivery"));
  });

  it.each([
    "Too many orders from this network. Try again in 30 s", "Prices or items changed. New total EGP 90. Check your order and tap Confirm again.",
    "This table already has orders waiting. Please ask a staff member.", "You just sent an order. You can send another in 1 min.",
    "An order can have up to 40 different items. Remove some and send them as a second order.", "Please wait a moment and try again",
    "Review changed items or contact the business directly.",
    "طلبات كثيرة من هذه الشبكة. حاول مرة أخرى بعد 30 ث", "تغيّرت الأسعار أو الأصناف. الإجمالي الجديد 90. راجع طلبك ثم اضغط تأكيد مرة أخرى.",
    "هذه الطاولة لديها طلبات قيد الانتظار. من فضلك اسأل أحد الموظفين.", "لقد أرسلت طلبًا للتو. يمكنك إرسال طلب آخر بعد 1 دقيقة.",
    "يمكن أن يضم الطلب حتى ٤٠ صنفًا مختلفًا. احذف بعضها وأرسلها في طلب ثانٍ.", "يرجى الانتظار قليلًا ثم المحاولة مرة أخرى",
    "راجع العناصر التي تغيرت، أو تواصل مع النشاط التجاري مباشرة.",
  ])("leaves any other line alone: %s", (message) => {
    const cart = openCart({ now: cairo("12:00") });
    cart.read({ stops: stop("delivery", cairo("11:00"), null) });
    cart.say(message);
    cart.read({ stops: "" });
    cart.choose("dine_in");
    expect(cart.under()).toBe(message);
  });
});

describe("order-times.js in the cart: a chosen time, and a booking", () => {
  it.each(["delivery", "pickup"] as const)("judges a %s now while it is as soon as possible, and lets a chosen time through (cart-time.js offers open ones, the server checks)", (chosen) => {
    const cart = openCart({ chosen, now: cairo("03:00") });
    expect(cart.send()).toBe(false);
    cart.pickAt("2026-12-16T12:00");
    expect([cart.confirm.textContent, cart.note(), cart.send()]).toEqual(["Confirm on whatsapp", "", true]);
    cart.pickAt("");
    expect(cart.send()).toBe(false);
  });

  it("accepts a booking with no time while closed", () => {
    expect(openCart({ chosen: "pickup", booking: true, now: cairo("03:00") }).send()).toBe(true);
  });
});

describe("order-times.js in the cart: when it keeps out", () => {
  it("does nothing on a page with no order times", () => {
    const cart = openCart({ times: undefined });
    expect(cart.confirm.textContent).toBe("Confirm on whatsapp");
    expect(Object.keys(cart.listeners)).toEqual([]);
  });

  it("opens everything when the plan or the stops cannot be read, and an error never keeps an order back", () => {
    for (const times of [{ on: 1, tz: "Africa/Cairo" }, { on: 1, tz: "Nowhere/City", m: {} }]) {
      expect(openCart({ times }).send()).toBe(true);
    }
    const cart = openCart({ now: cairo("10:00"), version: { stops: "{not json" } });
    expect(cart.send()).toBe(true);
    expect(cart.confirm.textContent).toBe("Confirm on whatsapp");
  });

  it("never blocks a table order that only shows a code to a waiter", () => {
    const cart = openCart({ chosen: "dine_in", endpoint: false });
    expect(cart.send()).toBe(true);
    expect(cart.confirm.textContent).toBe("Confirm");
  });

  it("leaves a button whose order is being sent exactly as it is", () => {
    const cart = openCart({ now: cairo("10:00") });
    cart.confirm.disabled = true;
    cart.read({ stops: stop("delivery", cairo("09:00"), null) });
    expect(cart.confirm.textContent).toBe("Confirm on whatsapp");
    expect(cart.confirm.attributes["aria-disabled"]).toBeUndefined();
    cart.confirm.disabled = false;
    cart.tick();
    expect(cart.reason()).toBe("Delivery is paused for now");
  });

  it("takes the new times when the page is published again while open", () => {
    const cart = openCart({ now: cairo("08:00") });
    (cart.context as { SiteNext?: unknown }).SiteNext = { settings: { times: planOf(daily(420, 1380)) } };
    cart.tick();
    expect(cart.send()).toBe(true);
  });
});
