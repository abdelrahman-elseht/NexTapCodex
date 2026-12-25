// The page tours (help/topics/tours.ts): one for every screen in the side menu, short parts in both languages, and only
// the parts this owner has are shown and counted (plan, permission, empty list, setting off).
import { describe, expect, it } from "vitest";
import { initialState, reduce, view, type Event, type State, type World } from "@/apps/owner/help/tour/engine";
import { topics } from "@/apps/owner/help/topics";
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

  it("keeps every tour off the cashier phone, which has the lessons marked `counter` only", () => {
    expect(tours.filter((tour) => tour.counter || tour.id === "tour-counter")).toEqual([]);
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
