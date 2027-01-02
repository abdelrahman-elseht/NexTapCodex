// The page tours (help/topics/tours.ts): one for every screen in the side menu, short parts in both languages, and only
// the parts this owner has are shown and counted (plan, permission, empty list, setting off). The same for the full-screen
// pages inside a route (help/topics/sub-tours.ts), the cashier phone (help/topics/counter-tours.ts) and the new café
// setup (help/topics/setup-tours.ts).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { initialState, reduce, view, type Event, type State, type World } from "@/apps/owner/help/tour/engine";
import { topics } from "@/apps/owner/help/topics";
import { counterTours } from "@/apps/owner/help/topics/counter-tours";
import { exampleTours } from "@/apps/owner/help/topics/example-tours";
import { setupTours } from "@/apps/owner/help/topics/setup-tours";
import { subTours } from "@/apps/owner/help/topics/sub-tours";
import { mayFollow } from "@/apps/owner/help/access";
import type { Topic } from "@/apps/owner/help/types";
import { tours } from "@/apps/owner/help/topics/tours";
import { navGroups } from "@/apps/owner/workspace";
import { SETUP_SCREENS } from "@/workers/phase1-foundation/src/domain/setup-screens";

const run = (state: State, ...events: Event[]) => events.reduce((current, event) => reduce(current, event, topics), state);
const seen = (screen: string, present: string[]): Event => ({ type: "world", world: { screen, present, states: {}, item: null } satisfies World });
const parts = (state: State) => view(state, topics)!.parts.map((index) => view(state, topics)!.topic.steps[index]!.anchor);
const begin = (present: string[]) => run(initialState, seen("loyalty", present), { type: "open", topicId: "tour-loyalty" }, { type: "start" });

const NO_MENU_ENTRY = ["tour-more", "tour-account"];
const ticks = ["tour.ticks.search", "tour.ticks.item"];
const makeTimes = ["tour.times.new", "tour.times.special"];

/** The parts each state of a screen with tabs (or of a window with steps) can show at once, beside `all`, which are always there. */
const TABS: Record<string, { all: string[]; tabs: Record<string, string[]> }> = {
  "tour-loyalty": { all: ["tour.loyalty.tabs"], tabs: {
    customers: ["tour.loyalty.fix", "tour.loyalty.summary"],
    "customers, stamps off": ["loyalty.customers-off", "tour.loyalty.turn-on", "tour.loyalty.summary"],
    card: ["loyalty.on", "loyalty.change", "loyalty.rule-wait"],
    staff: ["loyalty.staff", "loyalty.add-open", "loyalty.counter-mode"],
  } },
  "tour-pager-devices": { all: ["pager.tabs"], tabs: {
    phones: ["tour.pager.devices", "pager.test", "pager.connect"],
    settings: ["tour.pager.stops", "pager.line-counter", "pager.line-tables", "tour.pager.limits"],
  } },
  "tour-catalog-offer": { all: [], tabs: {
    "no offer": ["tour.offer.item", "tour.offer.mode", "catalog.offer.save"],
    offer: ["tour.offer.mode", "catalog.offer.amount", "tour.offer.sticker", "catalog.offer.starts", "catalog.offer.ends", "catalog.offer.words", "catalog.offer.save"],
    "made elsewhere": ["tour.offer.item", "catalog.offer.shared", "tour.offer.open"],
  } },
  "tour-catalog-menu-times": { all: [], tabs: {
    empty: ["tour.times.empty", ...makeTimes],
    "no row open": ["tour.times.runs", "tour.times.warning", "tour.times.bar", "tour.times.time", "tour.times.menu", ...makeTimes],
    "only ended menus": ["tour.times.warning", "tour.times.bar", "tour.times.time", "tour.times.ended", ...makeTimes],
    "to read only": ["tour.times.runs", "tour.times.warning", "tour.times.bar", "tour.times.row"],
    "a time open": ["tour.times.hours", "tour.times.days", "tour.times.sections", "tour.times.edit", "tour.times.delete", ...makeTimes],
    "a special menu open": ["tour.times.menu-change", "tour.times.menu-skip", "tour.times.menu-end", "tour.times.menu-delete", ...makeTimes],
    "an ended menu open": ["tour.times.menu-again", "tour.times.menu-delete", ...makeTimes],
  } },
  "tour-catalog-menu-time": { all: [], tabs: {
    "ready-made": ["tour.time.preset", "tour.time.dated", "tour.time.own"],
    form: ["tour.time.name", "tour.time.hours", "tour.time.days", "tour.time.dates", "tour.time.stops", "tour.time.save"],
  } },
  "tour-catalog-special-menu": { all: [], tabs: {
    occasions: ["tour.special.start-days", "tour.special.start-ramadan", "tour.special.start-dates"],
    "some days, once": ["tour.special.days", "tour.special.often", "tour.special.dates", "tour.special.hours", "tour.special.mode", "tour.special.name", "tour.special.next"],
    "some days, two menus meet": ["tour.special.days", "tour.special.dates", "tour.special.hours", "tour.special.mode", "tour.special.name", "tour.special.rival", "tour.special.next"],
    christmas: ["tour.special.day", "tour.special.dates", "tour.special.hours", "tour.special.mode", "tour.special.name", "tour.special.rival", "tour.special.next"],
    items: ["tour.special.back", ...ticks, "tour.special.save"],
  } },
  "tour-catalog-options": { all: [], tabs: {
    ask: ["catalog.option.choice", "catalog.option.extras", "catalog.option.items"],
    group: ["tour.option.name", "tour.option.required", "tour.option.many", "catalog.option.row", "tour.option.add", "catalog.option.remove", "catalog.option.done"],
    items: ["tour.option.search", "catalog.option.item", "tour.option.must", "catalog.option.name.show", "catalog.option.items.add"],
  } },
  // Your page's screens (topics/sub-tours-page.ts)
  "tour-page-hours": { all: ["hours.days", "hours.same", "tour.hours.week", "tour.hours.save"], tabs: {
    "days picked": ["tour.hours.times", "tour.hours.closed", "tour.hours.special"],
    "special days open": ["tour.hours.closed", "tour.hours.add-day"],
  } },
  "tour-page-contact-add": { all: ["tour.add.box", "editor.done"], tabs: {
    "nothing typed": ["tour.add.paste", "tour.add.icons"],
    "a number": ["tour.add.uses", "tour.add.name"],
    "a link": ["tour.add.found", "tour.add.change"],
    "its places open": ["tour.add.found", "tour.add.name", "tour.add.places", "tour.add.icons"],
  } },
  "tour-page-contact-entry": { all: ["tour.entry.value", "tour.entry.name", "tour.entry.places", "tour.entry.move", "tour.entry.remove"], tabs: {
    changed: ["tour.entry.handle", "editor.done"],
    "waiting to be published": ["tour.entry.handle", "pages.publish"],
  } },
  "tour-page-identity": { all: ["identity.picture"], tabs: {
    rows: ["identity.cover", "identity.logo", "identity.name", "identity.location", "identity.rating", "identity.status"],
    typing: ["tour.identity.box", "tour.identity.hint"],
  } },
  "tour-page-style": { all: ["tour.style.full"], tabs: {
    choosing: ["tour.style.search", "tour.style.name", "tour.style.colours", "tour.style.use"],
    chosen: ["tour.style.chosen", "template.set"],
  } },
  "tour-page-photos": { all: ["photos.cover", "photos.add", "pages.publish"], tabs: {
    photos: ["photos.picture", "photos.photo", "tour.photos.under", "photos.before"],
    empty: ["tour.photos.empty", "photos.before"],
  } },
  "tour-page-offer-card": { all: ["tour.deal.bill", "tour.deal.when", "offers.save", "tour.deal.delete"], tabs: {
    "money off": ["tour.deal.off", "tour.deal.min"],
    "buy some, get some": ["tour.deal.buys", "tour.deal.percent", "tour.deal.items"],
    "another item": ["tour.deal.buys", "tour.deal.items", "tour.deal.given"],
    gift: ["tour.deal.items", "tour.deal.min"],
  } },
  "tour-page-offer-own": { all: [], tabs: {
    "first question": ["tour.own.nothing", "tour.own.spend", "tour.own.buy", "tour.own.next"],
    "second, after buying": ["tour.own.sentence", "tour.own.next-free", "tour.own.other-free", "tour.own.next-cheaper", "tour.own.next"],
    second: ["tour.own.sentence", "tour.own.money", "tour.own.delivery", "tour.own.item", "tour.own.next"],
    check: ["tour.own.sentence", "tour.deal.bill", "tour.deal.when", "tour.deals.both", "offers.save"],
  } },
  "tour-page-ordering-price": { all: ["tour.price.bill", "field.page-currency", "editor.done"], tabs: {
    delivery: ["tour.price.box", "tour.price.free"],
    "tax or service": ["tour.price.no", "tour.price.yes", "ordering.tax-on"],
  } },
  "tour-page-ordering-times": { all: ["tour.order-times.which", "tour.order-times.open", "tour.order-times.always", "tour.order-times.own", "editor.done"], tabs: {
    "opening hours": ["tour.order-times.result", "tour.order-times.margin"],
    "chosen times": ["tour.order-times.day", "tour.order-times.result"],
  } },
  "tour-page-list-card": { all: ["editor.done"], tabs: {
    service: ["tour.photo.tile", "field.card-price", "card.back", "card.button", "tour.list.move", "tour.list.remove"],
    review: ["tour.review.stars", "field.review-quote", "field.review-author", "field.review-note", "tour.list.move", "tour.list.remove"],
    branch: ["tour.photo.tile", "field.branch-address", "field.branch-map", "tour.branch.opens", "tour.list.move", "tour.list.remove"],
    question: ["field.faq-question", "field.faq-answer", "tour.list.move", "tour.list.remove"],
    "card button": ["field.card-service-button", "tour.cta.to", "tour.cta.number", "tour.cta.message", "tour.cta.insert"],
  } },
};

/** 3 to 7 parts on screen, at least 2 of them about the open tab, each said in at most 12 words, and look only. */
function checkParts(tour: Topic) {
  const anchors = tour.steps.map((step) => step.anchor as string);
  const { all, tabs } = TABS[tour.id] ?? { all: [], tabs: { page: anchors } };
  // every part belongs to a tab, and every tab names real parts
  expect([...new Set([...all, ...Object.values(tabs).flat()])].sort(), tour.id).toEqual([...anchors].sort());
  for (const [tab, own] of Object.entries(tabs)) {
    expect(own.length, `${tour.id} ${tab}`).toBeGreaterThanOrEqual(2);
    expect(all.length + own.length, `${tour.id} ${tab}`).toBeGreaterThanOrEqual(3);
    expect(all.length + own.length, `${tour.id} ${tab}`).toBeLessThanOrEqual(7);
  }
  for (const step of tour.steps) {
    expect(step.kind).toBe("read");
    expect(step.screen, tour.id).toBe(tour.id.slice("tour-".length));
    expect(step.say.en.split(" ").length, step.say.en).toBeLessThanOrEqual(12);
    expect(step.say.ar.split(" ").length, step.say.ar).toBeLessThanOrEqual(12);
  }
}

function sources(dir: string): string {
  return readdirSync(dir, { withFileTypes: true }).map((entry) => entry.isDirectory() ? entry.name === "node_modules" ? "" : sources(join(dir, entry.name))
    : entry.name.endsWith(".tsx") ? readFileSync(join(dir, entry.name), "utf8") : "").join("\n");
}

describe("page tours", () => {
  it("has one for every screen in the side menu, of 3 to 7 parts on screen with about 12 words each", () => {
    // a page that takes orders has no "Page presses" entry (it is a part of Sales), so both menus are read
    const menu = [...new Set([true, false].flatMap((store) => navGroups("b", "p", "en", store).flatMap((group) => group.items.map((item) => `tour-${item.id}`))))];
    expect(tours.map((tour) => tour.id).sort()).toEqual(menu.sort());
    tours.forEach(checkParts);
  });

  it("has one for every page inside a route that shows a \"?\", by the same rules, and no other", () => {
    const shown = [...sources("apps/owner").matchAll(/<TourButton sub="([\w-]+)"/g)].map(([, page]) => `tour-${page}`);
    expect(subTours.map((tour) => tour.id).sort()).toEqual(shown.sort());
    for (const tour of subTours) {
      checkParts(tour);
      // More and Your account are screens of their own, with no side-menu entry and so no tour offered by itself
      if (!NO_MENU_ENTRY.includes(tour.id)) expect(tours.map((one) => one.id), tour.id).toContain(`tour-${tour.within}`);
      expect(tours.map((one) => one.id), tour.id).not.toContain(tour.id);
      expect(topics[tour.id]).toBe(tour);
    }
  });

  it("leads to the written steps from every page but Help itself, and the Telegram bot, More and Your account, which have none yet", () => {
    expect([...tours, ...subTours].filter((tour) => !tour.help).map((tour) => tour.id)).toEqual(["tour-help", "tour-telegram", ...NO_MENU_ENTRY]);
  });

  it("gives a team member the tour of a product's page with the Products screen, and not without it", () => {
    const tour = topics["tour-catalog-product"]!;
    expect(mayFollow(tour, new Set(["catalog:products_edit"]))).toBe(true);
    expect(mayFollow(tour, new Set(["media:upload"]))).toBe(false);
  });

  it("keeps a product's page and the list around it apart, though both have an offer and a sold out switch", () => {
    const both = ["catalog.product", "catalog.product.offer", "catalog.product.sold-out"];
    const at = (sub?: string): Event => ({ type: "world", world: { screen: "catalog", ...(sub ? { sub } : {}), present: both, states: {}, item: null } });
    const open = (id: string, first: Event) => run(initialState, first, { type: "open", topicId: id }, { type: "start" });
    const product = open("tour-catalog-product", at("catalog-product"));
    expect(parts(product)).toEqual(["catalog.product.offer", "catalog.product.sold-out"]);
    expect(run(product, at()).status).toBe("idle");
    const list = open("tour-catalog", at());
    expect(parts(list)).toEqual(["catalog.product"]);
    expect(run(list, at("catalog-product")).status).toBe("idle");
  });

  it("explains the open time's row on Menu times, and the page itself once the row is closed", () => {
    const at = (present: string[]): Event => ({ type: "world", world: { screen: "catalog", sub: "catalog-menu-times", present, states: {}, item: null } });
    const open = (present: string[]) => parts(run(initialState, at(present), { type: "open", topicId: "tour-catalog-menu-times" }, { type: "start" }));
    expect(open(["tour.times.new", "tour.times.sections", "tour.times.hours"])).toEqual(["tour.times.hours", "tour.times.sections", "tour.times.new"]);
    expect(open(["tour.times.new", "tour.times.special", "tour.times.empty"])).toEqual(["tour.times.empty", "tour.times.new", "tour.times.special"]);
  });

  it("ends a window's tour when the window closes over the same route", () => {
    const at = (sub?: string): Event => ({ type: "world", world: { screen: "catalog", ...(sub ? { sub } : {}), present: ["catalog.add-product.names", "catalog.add-product.price"], states: {}, item: null } });
    const adding = run(initialState, at("catalog-add-product"), { type: "open", topicId: "tour-catalog-add-product" }, { type: "start" });
    expect(parts(adding)).toEqual(["catalog.add-product.names", "catalog.add-product.price"]);
    expect(run(adding, at()).status).toBe("idle");
    expect(run(adding, at("catalog-options")).status).toBe("idle");
  });

  it("keeps the owner's tours off the cashier phone and the cashier's off the owner app", () => {
    // the host gives each side only its own (tour/host.tsx), by this mark
    expect(tours.filter((tour) => tour.counter || tour.id.startsWith("tour-counter"))).toEqual([]);
    expect(counterTours.filter((tour) => !tour.counter || !tour.tour || !tour.id.startsWith("tour-counter-"))).toEqual([]);
    for (const tour of [...tours, ...counterTours]) expect(topics[tour.id]).toBe(tour);
  });

  it("shows and counts only the parts on this owner's screen, such as loyalty without stamps in the plan", () => {
    let state = begin(["loyalty.staff", "loyalty.add-open", "loyalty.counter-mode"]);
    expect(parts(state)).toEqual(["loyalty.staff", "loyalty.add-open", "loyalty.counter-mode"]);
    state = run(state, { type: "next" });
    expect(view(state, topics)!.anchor).toBe("loyalty.add-open");
    state = run(state, { type: "back" });
    expect(view(state, topics)!.anchor).toBe("loyalty.staff");
    state = run(state, { type: "next" }, { type: "next" });
    expect(view(state, topics)!.anchor).toBe("loyalty.counter-mode");
    expect(run(state, { type: "next" }).status).toBe("idle");
  });

  it("starts from the first part that is there, also when it loads late, until the owner moves", () => {
    let state = begin(["loyalty.change"]);
    expect(view(state, topics)!.anchor).toBe("loyalty.change");
    state = run(state, seen("loyalty", ["loyalty.on", "loyalty.change"]));
    expect(view(state, topics)!.anchor).toBe("loyalty.on");
    state = run(state, { type: "next" }, seen("loyalty", ["tour.loyalty.tabs", "loyalty.on", "loyalty.change"]));
    expect(view(state, topics)!.anchor).toBe("loyalty.change");
  });

  it("ends when its screen is left", () => {
    expect(run(begin(["loyalty.on"]), seen("catalog", ["catalog.list"])).status).toBe("idle");
  });
});

describe("the cashier phone's tours", () => {
  const start = (present: string[]) => run(initialState, seen("counter-orders", present), { type: "open", topicId: "tour-counter-orders" }, { type: "start" });
  const frame = ["tour.counter.tabs", "tour.counter.ring", "counter.nav-stamps", "counter.nav-more", "tour.counter.help"];
  const emptyNew = [...frame, "tour.counter.empty-new", "tour.counter.scan"];

  it("says each part in at most 12 words, and only looks", () => {
    for (const tour of counterTours) for (const step of tour.steps) {
      expect(step.kind).toBe("read");
      expect(step.screen).toBe(tour.id.slice("tour-".length));
      expect(step.say.en.split(" ").length, step.say.en).toBeLessThanOrEqual(12);
      expect(step.say.ar.split(" ").length, step.say.ar).toBeLessThanOrEqual(12);
    }
  });

  it("teaches an empty page to the end, and names the list instead when there are orders", () => {
    let state = start(emptyNew);
    expect(parts(state)).toEqual(["tour.counter.tabs", "tour.counter.empty-new", "tour.counter.scan", "tour.counter.ring", "counter.nav-stamps", "counter.nav-more", "tour.counter.help"]);
    for (let n = 0; n < 6; n++) state = run(state, { type: "next" });
    expect(view(state, topics)!.anchor).toBe("tour.counter.help");
    expect(run(state, { type: "next" }).status).toBe("idle");
    expect(parts(start([...frame, "tour.counter.list"]))[1]).toBe("tour.counter.list");
  });

  it("leaves Stamps out on a plan without loyalty", () => {
    expect(parts(start(emptyNew.filter((anchor) => anchor !== "counter.nav-stamps")))).not.toContain("counter.nav-stamps");
  });

  it("goes back to the same part after an order, or to the next one still there", () => {
    // while the order has the screen the host reports nothing (tour/host.tsx), so this is the page as it is afterwards
    const scan = run(start(emptyNew), { type: "next" }, { type: "next" });
    expect(view(scan, topics)!.anchor).toBe("tour.counter.scan");
    expect(view(run(scan, seen("counter-orders", emptyNew)), topics)!.anchor).toBe("tour.counter.scan");
    expect(view(run(scan, seen("counter-orders", [...frame, "tour.counter.list"])), topics)!.anchor).toBe("tour.counter.ring");
  });

  it("ends when another page is opened, and then starts from the first part", () => {
    const left = run(start(emptyNew), { type: "next" }, seen("counter-more", ["counter.nav-more"]));
    expect(left.status).toBe("idle");
    const again = run(left, seen("counter-orders", emptyNew), { type: "open", topicId: "tour-counter-orders" }, { type: "start" });
    expect(view(again, topics)!.anchor).toBe("tour.counter.tabs");
  });

  const shown = (page: string, present: string[]) =>
    parts(run(initialState, seen(page, present), { type: "open", topicId: `tour-${page}` }, { type: "start" })).map((anchor) => anchor.replace("tour.counter.", ""));

  it("teaches Stamps as it stands: the form, a customer's card, or only that loyalty is off", () => {
    const s = (...names: string[]) => names.map((name) => `tour.counter.${name}`);
    expect(shown("counter-stamps", s("stamps.how", "stamps.scan", "stamps.find", "stamps.add", "stamps.phone"))).toEqual(["stamps.phone", "stamps.add", "stamps.find", "stamps.scan", "stamps.how"]);
    expect(shown("counter-stamps", s("card.next", "card.pin", "card.message", "card.undo", "card.give", "stamps.add-bill", "card.count")))
      .toEqual(["card.count", "stamps.add-bill", "card.give", "card.undo", "card.pin", "card.message", "card.next"]);
    // the lessons' own markers stay on the form while loyalty is off, and the tour names none of them
    expect(shown("counter-stamps", [...s("stamps.how", "stamps.off"), "counter.phone", "counter.stamp", "counter.find"])).toEqual(["stamps.off", "stamps.how"]);
  });

  it("makes sense of Sold out today with no items, and with a page that is not published", () => {
    const always = ["tour.counter.sold-out.until", "tour.counter.sold-out.back"];
    expect(shown("counter-sold-out", [...always, "counter.sold-out.empty"])).toEqual(["sold-out.until", "counter.sold-out.empty", "sold-out.back"]);
    expect(shown("counter-sold-out", [...always, "counter.sold-out.unpublished"])).toEqual(["sold-out.until", "counter.sold-out.unpublished", "sold-out.back"]);
  });

  it("ends More when Sold out today opens over it", () => {
    const more = run(initialState, seen("counter-more", ["counter.sold-out"]), { type: "open", topicId: "tour-counter-more" }, { type: "start" });
    expect(run(more, seen("counter-sold-out", ["tour.counter.sold-out.until"])).status).toBe("idle");
  });

  it("does not stop a cashier lesson, which names no screen, when the page changes", () => {
    const lesson = run(initialState, seen("counter-stamps", ["counter.phone"]), { type: "open", topicId: "counter-stamp" }, { type: "start" });
    expect(run(lesson, seen("counter-orders", ["counter.nav-stamps"])).status).toBe("running");
  });
});

describe("the new café setup's tours", () => {
  const say = (name: string) => `tour.setup.${name}`;
  const START = "tour.setup.next";
  const live = ["live.qr", "live.link", "live.share", "live.next"].map(say);
  /** What can be on view at once, on the screens that have more than one state. */
  const STATES: Record<string, string[][]> = {
    services: [["services.tick", "services.open", "services.idea", "services.own", "next"].map(say),
      [say("services.sides"), "photo.service", say("services.description"), say("services.other"), say("done")],
      ["services.sides", "services.points", "services.opens", "services.message", "services.other", "done"].map(say)],
    words: [["words.tabs", "words.button", "next"], ["words.tabs", "words.title", "words.cart", "next"], ["words.tabs", "words.message", "words.line", "words.ready", "next"],
      ["words.tabs", "words.big", "words.footer-line", "words.links", "words.logo", "words.contact", "next"]].map((state) => state.map(say)),
    "page-ready": [["ready.fix", "ready.page", "ready.parts", "ready.news", "ready.again", "next", "keep-going"].map(say), live],
    sections: [["steps", "sections.move", "sections.edit", "sections.idea", "sections.own", "next"], ["steps", "sections.type", "sections.paste", "sections.tick", "sections.own", "next"],
      ["steps", "sections.move", "sections.edit", "sections.own", "sections.wait", "next"]].map((state) => state.map(say)),
    prices: [["prices.tabs", "prices.doubts", "prices.open", "prices.price", "prices.add", "prices.several", "next"].map(say),
      ["photo.catalog", ...["prices.words", "prices.extras", "prices.tags", "prices.place", "prices.guests", "done"].map(say)],
      // the item as guests see it: the picture and the way back
      ["prices.seen", "done"].map(say)],
    photos: [["photos.check", "photos.add", "photos.open", "photos.split", "photos.tips", "next", "skip"], ["photos.tabs", "photos.one", "photos.change", "next"],
      ["photos.which", "photos.other", "photos.type", "photos.not", "next", "skip"]].map((state) => state.map(say)),
    // a stop before closing goes with the opening hours, the chosen times with times of its own
    ways: [["ways.ways", "ways.tables", "ways.price", "ways.free", "ways.times", "ways.stop", "next"], ["ways.ways", "ways.tables", "ways.price", "ways.free", "ways.times", "ways.chosen", "next"]].map((state) => state.map(say)),
    "menu-ready": [["ready.fix", "ready.page", "ready.menu", "ready.no-price", "ready.no-photo", "next", "keep-going"].map(say), live],
    "orders-ready": [["ready.fix", "ready.page", "ready.done", "ready.left", "ready.again", "next", "skip"].map(say), [...live, say("live.lessons"), say("live.special")]],
  };

  it("has one for every screen of setup, of at most 7 parts on view with at most 12 words each", () => {
    expect(setupTours.map((tour) => tour.id).sort()).toEqual(SETUP_SCREENS.map((screen) => `tour-setup-${screen}`).sort());
    for (const tour of setupTours) {
      const anchors = tour.steps.map((step) => step.anchor as string);
      const states = STATES[tour.id.slice("tour-setup-".length)] ?? [anchors];
      expect([...new Set(states.flat())].sort(), tour.id).toEqual([...anchors].sort());
      for (const state of states) {
        expect(state.length, tour.id).toBeGreaterThanOrEqual(2);
        expect(state.length, tour.id).toBeLessThanOrEqual(7);
      }
      for (const { kind, screen, say: words } of tour.steps) {
        expect(kind).toBe("read");
        expect(`tour-${screen}`).toBe(tour.id);
        expect(words.en.split(" ").length, words.en).toBeLessThanOrEqual(12);
        expect(words.ar.split(" ").length, words.ar).toBeLessThanOrEqual(12);
        expect(`${words.en} ${words.ar}`).not.toMatch(/\bPOS\b|بي او اس|\u2014/i);
      }
    }
  });

  it("never leads out of setup to the written steps", () => {
    for (const tour of setupTours) {
      expect(topics[tour.id]).toBe(tour);
      expect(tour).toMatchObject({ tour: true, within: "setup" });
      expect(tour.help).toBeUndefined();
    }
  });

  it("explains the button under the screen on every one, and ends when the next screen opens", () => {
    for (const tour of setupTours) expect(tour.steps.map((step) => step.anchor), tour.id).toContain(START);
    const at = (sub: string): Event => ({ type: "world", world: { screen: "setup", sub, present: [START, say("hours.days")], states: {}, item: null } });
    const hours = run(initialState, at("setup-hours"), { type: "open", topicId: "tour-setup-hours" }, { type: "start" });
    expect(parts(hours)).toEqual([say("hours.days"), START]);
    expect(run(hours, at("setup-reach")).status).toBe("idle");
  });
});

describe("the tours of the example orders", () => {
  it("have 2 to 6 parts of at most 12 words in each language, and never say POS", () => {
    const words = (text: string) => text.split(/\s+/).length;
    for (const tour of exampleTours) {
      expect(tour.steps.length, tour.id).toBeGreaterThanOrEqual(2);
      expect(tour.steps.length, tour.id).toBeLessThanOrEqual(6);
      for (const { say } of tour.steps) {
        expect(words(say.en), say.en).toBeLessThanOrEqual(12);
        expect(words(say.ar), say.ar).toBeLessThanOrEqual(12);
        expect(`${say.en} ${say.ar}`).not.toMatch(/\bPOS\b|بي او اس/i);
      }
    }
  });

  it("run only on their own example, and only the Orders tour opens the list", () => {
    for (const tour of exampleTours) {
      expect(topics[tour.id]).toBe(tour);
      expect(tour).toMatchObject({ tour: true, counter: true, example: true });
      for (const step of tour.steps) expect(`tour-${step.screen}`).toBe(tour.id);
    }
    expect(Object.values(topics).filter((topic) => topic.examples).map((topic) => topic.id)).toEqual(["tour-counter-orders"]);
  });
});
