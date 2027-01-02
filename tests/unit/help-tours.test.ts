// The page tours (help/topics/tours.ts): one for every screen in the side menu, short parts in both languages, and only
// the parts this owner has are shown and counted (plan, permission, empty list, setting off). And the cashier phone's own
// (help/topics/counter-tours.ts).
import { describe, expect, it } from "vitest";
import { initialState, reduce, view, type Event, type State, type World } from "@/apps/owner/help/tour/engine";
import { topics } from "@/apps/owner/help/topics";
import { counterTours } from "@/apps/owner/help/topics/counter-tours";
import { tours } from "@/apps/owner/help/topics/tours";
import { navGroups } from "@/apps/owner/workspace";

const run = (state: State, ...events: Event[]) => events.reduce((current, event) => reduce(current, event, topics), state);
const seen = (screen: string, present: string[]): Event => ({ type: "world", world: { screen, present, states: {}, item: null } satisfies World });
const parts = (state: State) => view(state, topics)!.parts.map((index) => view(state, topics)!.topic.steps[index]!.anchor);
const begin = (present: string[]) => run(initialState, seen("loyalty", present), { type: "open", topicId: "tour-loyalty" }, { type: "start" });

describe("page tours", () => {
  it("has one for every screen in the side menu, of 3 to 7 parts with about 12 words each", () => {
    // a page that takes orders has no "Page presses" entry (it is a part of Sales), so both menus are read
    const menu = [...new Set([true, false].flatMap((store) => navGroups("b", "p", "en", store).flatMap((group) => group.items.map((item) => `tour-${item.id}`))))];
    expect(tours.map((tour) => tour.id).sort()).toEqual(menu.sort());
    for (const tour of tours) {
      expect(tour.steps.length, tour.id).toBeGreaterThanOrEqual(3);
      expect(tour.steps.length, tour.id).toBeLessThanOrEqual(7);
      for (const step of tour.steps) {
        expect(step.screen, tour.id).toBe(tour.id.slice("tour-".length));
        expect(step.say.en.split(" ").length, step.say.en).toBeLessThanOrEqual(12);
        expect(step.say.ar.split(" ").length, step.say.ar).toBeLessThanOrEqual(12);
      }
    }
  });

  it("keeps the owner's tours off the cashier phone and the cashier's off the owner app", () => {
    // the host gives each side only its own (tour/host.tsx), by this mark
    expect(tours.filter((tour) => tour.counter || tour.id.startsWith("tour-counter"))).toEqual([]);
    expect(counterTours.filter((tour) => !tour.counter || !tour.tour || !tour.id.startsWith("tour-counter-"))).toEqual([]);
    for (const tour of [...tours, ...counterTours]) expect(topics[tour.id]).toBe(tour);
  });

  it("shows and counts only the parts on this owner's screen, such as loyalty without stamps in the plan", () => {
    let state = begin(["tour.how", "loyalty.cashiers", "loyalty.counter-mode"]);
    expect(parts(state)).toEqual(["tour.how", "loyalty.cashiers", "loyalty.counter-mode"]);
    state = run(state, { type: "next" });
    expect(view(state, topics)!.anchor).toBe("loyalty.cashiers");
    state = run(state, { type: "back" });
    expect(view(state, topics)!.anchor).toBe("tour.how");
    state = run(state, { type: "next" }, { type: "next" });
    expect(view(state, topics)!.anchor).toBe("loyalty.counter-mode");
    expect(run(state, { type: "next" }).status).toBe("idle");
  });

  it("starts from the first part that is there, also when it loads late, until the owner moves", () => {
    let state = begin(["loyalty.cashiers"]);
    expect(view(state, topics)!.anchor).toBe("loyalty.cashiers");
    state = run(state, seen("loyalty", ["loyalty.on", "loyalty.cashiers"]));
    expect(view(state, topics)!.anchor).toBe("loyalty.on");
    state = run(state, { type: "next" }, seen("loyalty", ["tour.how", "loyalty.on", "loyalty.cashiers"]));
    expect(view(state, topics)!.anchor).toBe("loyalty.cashiers");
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
