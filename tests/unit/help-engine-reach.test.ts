// What the lesson engine does for lessons that reach into the Pages preview and the editor window (tour/engine.ts): a
// new item among others, a window that closes, a Done that answers after its window is gone, a tap whose result cannot
// be seen, and a preview that is reloading, on another tab or in Customer view. A test-only topic; no owner sees it.
import { describe, expect, it } from "vitest";
import { initialState, reduce, view, type Event, type State, type Topics, type World } from "@/apps/owner/help/tour/engine";
import type { Step, Topic } from "@/apps/owner/help/types";

const words = (en: string) => ({ en, ar: en });
const step = (patch: Omit<Partial<Step>, "kind" | "anchor"> & Pick<Step, "kind" | "anchor">): Step => ({ title: words("t"), short: words("s"), say: words("say"), ...patch });
const world = (present: string[], patch: Partial<World> = {}): Event =>
  ({ type: "world", world: { screen: "pages", present, states: {}, item: null, preview: "ready", panel: "home", ...patch } });

function play(steps: Step[], first: Event) {
  const topics: Topics = { test: { id: "test", title: words("Test"), steps } as Topic };
  const run = (state: State, ...events: Event[]) => events.reduce((current, event) => reduce(current, event, topics), state);
  return { run, topics, start: run(initialState, first, { type: "open", topicId: "test" }, { type: "start" }) };
}

describe("a new one appears", () => {
  const add = [step({ kind: "see", anchor: "catalog.add-product", appears: "catalog.product", fresh: true }), step({ kind: "tap", anchor: "catalog.publish" })];
  const list = (ids: string[]) => world(["catalog.add-product", "catalog.publish", ...(ids.length ? ["catalog.product"] : [])], { items: ids.length ? { "catalog.product": ids } : {} });

  it("waits for one that was not there, however many were", () => {
    const { run, start } = play(add, list(["a", "b"]));
    expect(start.step).toBe(0);
    // a reload empties the list and brings the same ones back
    expect(run(start, list([]), list(["a", "b"])).step).toBe(0);
    expect(run(start, list(["a", "b", "c"])).step).toBe(1);
    // one removed and one added: the count is the same, the new one still counts
    expect(run(start, list(["a", "c"])).step).toBe(1);
  });

  it("counts the first one of an empty list, and only after the control that adds it is on screen", () => {
    const { run, start } = play(add, world([]));
    expect(start.step).toBe(0);
    expect(run(start, list(["a"])).step).toBe(0);
    expect(run(start, list([]), list(["a"])).step).toBe(1);
  });
});

describe("a window that closes", () => {
  const close = [step({ kind: "see", anchor: "editor.close", gone: true }), step({ kind: "tap", anchor: "pages.publish" })];

  it("goes on when the lit control is gone, by whichever button, and at once when it never was there", () => {
    const { run, start } = play(close, world(["editor.close", "pages.publish"]));
    expect(start.step).toBe(0);
    expect(run(start, world(["pages.publish"])).step).toBe(1);
    expect(play(close, world(["pages.publish"])).start.step).toBe(1);
  });
});

it("finishes a step whose goal arrived in place of its control, instead of going back", () => {
  const form = [
    step({ kind: "see", anchor: "page.catalog-offers", appears: "offers.add" }),
    step({ kind: "see", anchor: "offers.add", appears: "offers.products" }),
    step({ kind: "tap", anchor: "offers.products" }),
  ];
  const { run, start } = play(form, world(["page.catalog-offers"], { panel: "catalog" }));
  expect(run(start, world(["offers.add"]), world(["offers.products"])).step).toBe(2);
});

describe("Done in the editor window", () => {
  const edit = [
    step({ kind: "see", anchor: "page.profile-hero", appears: "field.hero-name" }),
    step({ kind: "fill", anchor: "field.hero-name" }),
    step({ kind: "done", anchor: "editor.done", failed: words("Not saved") }),
    step({ kind: "tap", anchor: "pages.publish" }),
  ];
  const page = ["page.profile-hero", "pages.publish"];
  const openWindow = (states: Record<string, string> = {}) => world([...page, "field.hero-name", "editor.done"], { states });
  const closedWindow = (answer?: string) => world(page, { states: answer ? { "editor.done": answer } : {} });
  const atDone = () => {
    const { run } = play(edit, closedWindow());
    const { start } = play(edit, closedWindow());
    return { run, state: run(start, openWindow(), { type: "fill", anchor: "field.hero-name", value: "Cafe" }) };
  };

  it("counts an answer that arrives after the window closed", () => {
    const { run, state } = atDone();
    expect(state.step).toBe(2);
    const saving = run(state, closedWindow("saving"));
    expect(saving).toMatchObject({ step: 2, status: "running" });
    expect(run(saving, closedWindow("saved"))).toMatchObject({ step: 3, checkpoint: 3, outcome: "saved" });
  });

  it.each([["closed by Cancel", "idle"], ["refused after it closed", "failed"]])("goes back to opening it when the window was %s", (_name, answer) => {
    const { run, state } = atDone();
    expect(run(state, closedWindow("saving"), closedWindow(answer)).step).toBe(0);
  });

  it("does not take an earlier window's answer for this one", () => {
    const { run } = play(edit, closedWindow("saved"));
    const { start } = play(edit, closedWindow("saved"));
    const state = run(start, openWindow({ "editor.done": "saved" }), { type: "fill", anchor: "field.hero-name", value: "Cafe" });
    expect(state.step).toBe(2);
    expect(run(state, closedWindow("saved")).step).toBe(0);
  });

  it("says the failure while the window is still open", () => {
    const { run, topics } = play(edit, closedWindow());
    const { state } = atDone();
    expect(view(run(state, openWindow({ "editor.done": "saving" }), openWindow({ "editor.done": "failed" })), topics))
      .toMatchObject({ failed: true, say: { en: "Not saved" }, anchor: "editor.done" });
  });
});

describe("a tap whose result cannot be seen", () => {
  const share = [step({ kind: "tap", anchor: "share.share", next: words("Send it, then tap Next") }), step({ kind: "tap", anchor: "share.copy" })];
  const screen = world(["share.share", "share.copy"]);
  const tap: Event = { type: "tap", anchor: "share.share" };

  it("counts the tap, then waits for Next without claiming anything", () => {
    const { run, start, topics } = play(share, screen);
    expect(run(start, { type: "next" })).toBe(start);
    const waiting = run(start, tap);
    expect(waiting).toMatchObject({ step: 0, status: "running", outcome: null });
    expect(view(waiting, topics)).toMatchObject({ say: { en: "Send it, then tap Next" }, next: true, anchor: "share.share" });
    expect(run(waiting, tap, screen).step).toBe(0);
    expect(run(waiting, { type: "next" })).toMatchObject({ step: 1, outcome: null });
    expect(view(run(waiting, { type: "next" }), topics)?.next).toBe(false);
  });

  it("stays when the control it lit disappears, as a photo picker button does while uploading", () => {
    const { run, start } = play([step({ kind: "see", anchor: "nav.share", appears: "share.actions" }), ...share], world(["share.actions", "share.share"]));
    const waiting = run(start, tap);
    expect(run(waiting, world(["share.copy"])).step).toBe(1);
  });
});

describe("the preview", () => {
  const offers = [
    step({ kind: "see", anchor: "nav.pages", appears: "pages.publish" }),
    step({ kind: "see", anchor: "page.catalog-offers", appears: "offers.add" }),
  ];
  const here = (patch: Partial<World>) => world(["nav.pages", "pages.publish", "pages.view.edit"], patch);

  it("holds its place while the preview reloads", () => {
    const { run, start } = play([offers[0]!, step({ kind: "tap", anchor: "page.gallery" })], here({}));
    const lit = run(start, world(["nav.pages", "pages.publish", "page.gallery"]));
    expect(lit.step).toBe(1);
    expect(run(lit, here({ preview: "loading" })).step).toBe(1);
    const skipping = play([step({ kind: "see", anchor: "page.gallery", appears: "editor.done" })], here({ preview: "loading" }));
    expect(skipping.start).toMatchObject({ step: 0, status: "running" });
    expect(view(skipping.start, skipping.topics)?.anchor).toBeNull();
  });

  it.each([
    ["Customer view is on", { preview: "customer" as const }, "pages.view.edit"],
    ["the part is on another tab", { panel: "home" as const }, "page.tab.catalog"],
  ])("leads the owner back when %s, without losing the step", (_name, patch, lit) => {
    const { start, topics } = play(offers, here(patch));
    expect(start.step).toBe(1);
    expect(view(start, topics)?.anchor).toBe(lit);
  });

  it("lights the part itself once its tab is open", () => {
    const { run, start, topics } = play(offers, here({ panel: "home" }));
    const there = run(start, world(["pages.publish", "page.catalog-offers"], { panel: "catalog" }));
    expect(view(there, topics)).toMatchObject({ anchor: "page.catalog-offers", say: { en: "say" } });
  });
});

describe("a side menu entry after another screen", () => {
  const via = { anchor: "nav.menu", say: words("menu") } as const;
  const steps = [
    step({ kind: "see", anchor: "nav.wifi", appears: "wifi.network", opens: "wifi", via }),
    step({ kind: "done", anchor: "editor.done" }),
    step({ kind: "see", anchor: "nav.pages", appears: "pages.publish", opens: "pages", via }),
  ];

  it("is not left for an earlier screen while this one reloads: nothing before it opens the menu", () => {
    const { run, start } = play(steps, world(["wifi.network", "editor.done"]));
    expect(start.step).toBe(1);
    // the save answers, and the screen reads its values again: the menu is closed and the fields are gone for a moment
    expect(run(start, world(["nav.menu"], { states: { "editor.done": "saved" } }), world(["nav.menu"], { states: { "editor.done": "saved" } })).step).toBe(2);
  });
});
