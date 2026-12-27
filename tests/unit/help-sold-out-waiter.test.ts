// The sold out and waiter page lessons in the cases a café really has: the engine walked on what each screen marks.
import { describe, expect, it } from "vitest";
import { topics } from "@/apps/owner/help/topics";
import { initialState, reduce, view, type Event, type State, type World } from "@/apps/owner/help/tour/engine";

const world = (screen: string, present: string[], states: Record<string, string> = {}): World => ({ screen, present, states, item: null });
const run = (state: State, ...events: Event[]) => events.reduce((current, event) => reduce(current, event, topics), state);
const see = (screen: string, present: string[], states?: Record<string, string>): Event => ({ type: "world", world: world(screen, present, states) });
const begin = (topicId: string, first: Event) => run(initialState, first, { type: "open", topicId }, { type: "start" });
const lit = (state: State) => view(state, topics)?.anchor;

const LIST = ["nav.catalog", "catalog.list", "catalog.product.sold-out"];
const state = (value: string) => ({ "catalog.product.sold-out": value });

describe("Sold out today on Products", () => {
  it("lights the whole list, and counts only an item marked now", () => {
    let now = begin("sold-out", see("catalog", LIST, state("idle")));
    expect(lit(now)).toBe("catalog.list");
    now = run(now, see("catalog", LIST, state("saving")));
    expect(view(now, topics)!.busy).toBe(true);
    now = run(now, see("catalog", [...LIST, "catalog.sold-out-today"], state("published")));
    expect(lit(now)).toBe("catalog.sold-out-today");
    expect(view(now, topics)!.next).toBe(true);
    now = run(now, { type: "next" });
    expect([now.status, now.outcome]).toEqual(["done", "published"]);
  });

  it("stays on the list while a search leaves no row in it", () => {
    const now = run(begin("sold-out", see("catalog", LIST, state("idle"))), see("catalog", ["nav.catalog", "catalog.list"]));
    expect([now.status, now.step, lit(now)]).toEqual(["running", 1, "catalog.list"]);
  });
});

const MORE = ["counter.nav-more", "counter.sold-out"];
const PAGE = ["counter.nav-more", "counter.sold-out.page"];

describe("Sold out today on the cashier phone", () => {
  const onPage = () => run(begin("counter-sold-out", see("", ["counter.nav-more"])), see("", MORE), see("", PAGE));

  it("waits on the page while the menu loads, and counts the item marked now", () => {
    let now = onPage();
    expect([now.step, lit(now)]).toEqual([2, "counter.sold-out.page"]);
    now = run(now, see("", [...PAGE, "counter.sold-out.toggle"]), see("", [...PAGE, "counter.sold-out.toggle"], { "counter.sold-out.toggle": "saving" }),
      see("", [...PAGE, "counter.sold-out.toggle"], { "counter.sold-out.toggle": "saved" }));
    expect(now.status).toBe("done");
  });

  it.each(["counter.sold-out.unpublished", "counter.sold-out.empty"])("says why when there is nothing to mark (%s)", (marker) => {
    const now = run(onPage(), see("", [...PAGE, marker]));
    expect([now.status, now.lack?.when]).toEqual(["missing", marker]);
  });
});

describe("the waiter page lesson", () => {
  const PHONES = ["nav.pager-devices", "pager.tabs"];

  it("says so where there is no waiter page", () => {
    const now = run(begin("waiter-link", see("pager-devices", PHONES)), see("pager-devices", [...PHONES, "pager.waiter-none"]));
    expect(now.status).toBe("missing");
  });

  it("leads back to the Phones tab, then ends without asking for a tap on the link", () => {
    let now = begin("waiter-link", see("pager-devices", [...PHONES, "pager.tab-phones"]));
    expect(lit(now)).toBe("pager.tab-phones");
    const open = [...PHONES, "pager.waiter", "pager.waiter-qr", "pager.waiter-send"];
    now = run(now, see("pager-devices", open), { type: "next" }, { type: "next" });
    expect(now.status).toBe("done");
  });
});
