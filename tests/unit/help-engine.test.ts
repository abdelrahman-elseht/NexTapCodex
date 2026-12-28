// The lesson and tour state machine (apps/owner/help/tour/engine.ts): every step kind, skipping what is already done,
// going back, pausing, failure, a missing item with its offered lesson, stop and resume. Events in, state out.
import { describe, expect, it } from "vitest";
import { changePrice } from "@/apps/owner/help/topics/menu";
import { initialState, reduce, view, WRONG_BOX, type Event, type State, type Topics, type World } from "@/apps/owner/help/tour/engine";
import type { Step, Topic } from "@/apps/owner/help/types";

const words = (en: string) => ({ en, ar: en });
const step = (patch: Omit<Partial<Step>, "kind" | "anchor"> & Pick<Step, "kind" | "anchor">): Step => ({ title: words("t"), short: words("s"), say: words("say"), ...patch });
const addProduct: Topic = { id: "add-product", title: words("Add"), steps: [step({ kind: "tap", anchor: "catalog.list", on: "catalog.product.open" })] };
const risky: Topic = { id: "delete", title: words("Delete"), steps: [step({ kind: "tap", anchor: "catalog.product.save", risky: { title: words("Delete {item}?"), lose: words("lost"), keep: words("keep") } })] };
const tour: Topic = { id: "tour-catalog", tour: true, title: words("Tour"), steps: [step({ kind: "read", anchor: "catalog.publish" }), step({ kind: "read", anchor: "catalog.list" })] };
const topics: Topics = { [changePrice.id]: changePrice, "add-product": addProduct, delete: risky, "tour-catalog": tour };

const run = (state: State, ...events: Event[]) => events.reduce((current, event) => reduce(current, event, topics), state);
const world = (screen: string, present: string[] = [], states: Record<string, string> = {}, item: string | null = null): Event =>
  ({ type: "world", world: { screen, present, states, item } satisfies World });
const home = world("overview", ["nav.menu"]);
const list = world("catalog", ["catalog.list", "catalog.publish", "catalog.product.price"]);
// The list with no price box in sight, as on a product's own page or while the list loads again.
const bare = world("catalog", ["catalog.list", "catalog.publish"]);
const open = (states: Record<string, string> = {}, item = "p1") =>
  world("catalog", ["catalog.list", "catalog.publish", "catalog.product.price", "catalog.product.save"], states, item);
const fill: Event = { type: "fill", anchor: "catalog.product.price", value: "5" };
const started = (first: Event = home) => run(initialState, first, { type: "open", topicId: "change-price" }, { type: "start" });
const atSave = () => run(started(), list, open(), fill);
const atPublish = () => run(atSave(), open({ "catalog.product.save": "saving" }), open({ "catalog.product.save": "saved" }));

describe("change a price", () => {
  it("lights the menu (More on a phone) while Products is not on screen, then Products, and moves on when the list appears", () => {
    let state = started();
    expect(view(state, topics)).toMatchObject({ anchor: "nav.menu", say: { en: "Tap More." } });
    state = run(state, world("overview", ["nav.menu", "nav.catalog"]));
    expect(view(state, topics)).toMatchObject({ anchor: "nav.catalog", say: { en: "Tap Products." } });
    state = run(state, world("catalog", []));
    expect(view(state, topics)).toMatchObject({ anchor: null });
    expect(run(state, list).step).toBe(1);
  });

  it("lights Products when the lesson starts on an item's own page, where the list is not coming", () => {
    const page = world("catalog", ["nav.catalog", "nav.menu", "catalog.back", "catalog.product.words"]);
    const state = started(page);
    expect(view(state, topics)).toMatchObject({ anchor: "nav.catalog", say: { en: "Tap Products." } });
    expect(run(state, list).step).toBe(1);
  });

  it("skips the menu steps when the owner is already on Products", () => {
    expect(started(list)).toMatchObject({ status: "running", step: 1 });
    expect(started(open())).toMatchObject({ status: "running", step: 1 });
  });

  it("keeps the typed value for the later words, and returns to the price box when it is out of sight", () => {
    const save = atSave();
    expect(save).toMatchObject({ step: 2, value: "5" });
    expect(run(save, bare).step).toBe(2);
    // the same product again: the typed price is still in it
    expect(run(save, bare, open()).step).toBe(2);
    // one Save covers every price on the list, so another product's row changes nothing
    expect(run(save, bare, open({}, "p2")).step).toBe(2);
  });

  it("stays on the price on an item's own page: through Edit while the box is closed, on the box once it is open", () => {
    const page = world("catalog", ["catalog.back", "catalog.product.words"]);
    expect(view(run(started(), list, page), topics)).toMatchObject({ anchor: "catalog.product.words" });
    const window = world("catalog", ["catalog.back", "catalog.product.words", "catalog.product.price"]);
    expect(view(run(started(), list, page, window), topics)).toMatchObject({ anchor: "catalog.product.price" });
  });

  it("counts a save only when the button changes to saved, and shows the wait meanwhile", () => {
    const stale = run(started(open({ "catalog.product.save": "saved" })), fill);
    expect(stale.step).toBe(2);
    const busy = run(stale, open({ "catalog.product.save": "saving" }));
    expect(view(busy, topics)).toMatchObject({ busy: true, say: { en: "Wait a moment." } });
    expect(run(busy, open({ "catalog.product.save": "saved" }))).toMatchObject({ step: 3, checkpoint: 3, outcome: "saved" });
  });

  it("keeps the step on failure and says it instead of the instruction", () => {
    const failed = run(atSave(), open({ "catalog.product.save": "saving" }), open({ "catalog.product.save": "failed" }));
    expect(failed).toMatchObject({ status: "running", step: 2, checkpoint: 0 });
    expect(view(failed, topics)).toMatchObject({ failed: true, say: { en: "Not saved. Read why, then try again." } });
  });

  it.each(["published", "sent"] as const)("finishes as %s when publishing answers that", (answer) => {
    const done = run(atPublish(), open({ "catalog.publish": "publishing" }), open({ "catalog.publish": answer }));
    expect(done).toMatchObject({ status: "done", outcome: answer });
    expect(run(done, { type: "finish" }).status).toBe("idle");
  });

  it("completes the publish step without claiming guests see it when the page was never published", () => {
    const done = run(atPublish(), open({ "catalog.publish": "publishing" }), open({ "catalog.publish": "offline" }));
    expect(done).toMatchObject({ status: "done", outcome: "offline" });
  });

  it("stops at once and forgets", () => {
    expect(run(atSave(), { type: "stop" })).toMatchObject({ status: "idle", topicId: null, value: null });
  });
});

describe("left midway", () => {
  it("pauses when the owner leaves the screen, and the unsaved price is typed again", () => {
    const paused = run(atSave(), home);
    expect(paused).toMatchObject({ status: "paused", step: 2, filled: null });
    const back = run(paused, { type: "continue" });
    expect(back).toMatchObject({ status: "running", step: 0 });
    expect(run(back, list, open()).step).toBe(1);
  });

  it("returns to publishing after a reload when the price was already saved", () => {
    const restored = run(initialState, { type: "restore", topicId: "change-price", step: 3, checkpoint: 3 }, home);
    expect(restored).toMatchObject({ status: "paused", step: 3 });
    const back = run(restored, { type: "continue" });
    expect(back.step).toBe(0);
    expect(run(back, list).step).toBe(3);
    expect(view(run(back, list), topics)?.note).toEqual(changePrice.steps[3]!.noteNoValue);
  });

  it("ignores a saved place that no longer exists", () => {
    expect(run(initialState, { type: "restore", topicId: "gone", step: 1, checkpoint: 0 }).status).toBe("idle");
    expect(run(initialState, { type: "restore", topicId: "change-price", step: 9, checkpoint: 0 }).status).toBe("idle");
  });
});

describe("nothing to work on", () => {
  const empty = world("catalog", ["catalog.empty"]);

  it("offers the lesson that adds it, then returns", () => {
    let state = started(empty);
    expect(state.status).toBe("missing");
    state = run(state, list, { type: "accept" });
    expect(state).toMatchObject({ status: "running", topicId: "add-product", stack: ["change-price"] });
    state = run(state, { type: "tap", anchor: "catalog.product.open" });
    expect(state.status).toBe("done");
    expect(run(state, { type: "finish" })).toMatchObject({ status: "running", topicId: "change-price", step: 1, stack: [] });
  });

  it("does not call the job that removed the last thing \"missing\"", () => {
    const off: Topic = { id: "off", title: words("Off"), missing: { when: "loyalty.no-phones", offer: "", title: words("None"), body: words("None"), action: words("Ok") },
      steps: [step({ kind: "done", anchor: "loyalty.phones" })] };
    const phones = (present: string[], state: string) => world("loyalty", present, { "loyalty.phones": state });
    const state = [phones(["loyalty.phones"], "idle"), { type: "open", topicId: "off" } as Event, { type: "start" } as Event,
      phones(["loyalty.no-phones"], "saving"), phones(["loyalty.no-phones"], "saved")].reduce((current, event) => reduce(current, event, { off }), initialState);
    expect(state).toMatchObject({ status: "done", outcome: "saved" });
  });

  it("waits while a later step's screen is loading, instead of starting again", () => {
    const publish: Topic = { id: "far", title: words("Far"), steps: [
      step({ kind: "see", anchor: "nav.loyalty", appears: "loyalty.program", opens: "loyalty" }),
      step({ kind: "see", anchor: "nav.pages", appears: "pages.publish", opens: "pages" }),
      step({ kind: "done", anchor: "pages.publish", screen: "pages" })] };
    const state = [world("loyalty", ["loyalty.program", "nav.pages"]), { type: "open", topicId: "far" } as Event, { type: "start" } as Event, world("pages", [])]
      .reduce((current, event) => reduce(current, event, { far: publish }), initialState);
    expect(state).toMatchObject({ status: "running", step: 1 });
  });

  it("says which of several things is in the way, with that one's words and document", () => {
    const connect: Topic = { id: "connect", title: words("Connect"), steps: [step({ kind: "tap", anchor: "pager.connect" })], missing: [
      { when: "pager.ios", title: words("Home Screen"), body: words("Add it"), doc: "install", action: words("Show") },
      { when: "pager.blocked", title: words("Blocked"), body: words("Allow them"), doc: "allow-notifications", action: words("Show") }] };
    const state = [world("pager-devices", ["pager.blocked"]), { type: "open", topicId: "connect" } as Event, { type: "start" } as Event]
      .reduce((current, event) => reduce(current, event, { connect }), initialState);
    expect(state).toMatchObject({ status: "missing", lack: { title: { en: "Blocked" }, doc: "allow-notifications" } });
  });

  it("offers nothing when that lesson does not exist yet", () => {
    const only: Topics = { "change-price": changePrice };
    const state = [empty, { type: "open", topicId: "change-price" } as Event, { type: "start" } as Event, { type: "accept" } as Event]
      .reduce((current, event) => reduce(current, event, only), initialState);
    expect(state).toMatchObject({ status: "missing", topicId: "change-price" });
  });
});

describe("tap, risky and read steps", () => {
  const begin = (topicId: string) => run(initialState, list, { type: "open", topicId }, { type: "start" });

  it("advances a tap only for the control that counts", () => {
    const state = begin("add-product");
    expect(run(state, { type: "tap", anchor: "catalog.list" }).status).toBe("running");
    expect(run(state, { type: "tap", anchor: "catalog.product.open" }).status).toBe("done");
  });

  it("leaves a risky step to the owner: nothing moves until they tap, and stopping keeps the item", () => {
    const state = run(begin("delete"), open());
    expect(view(state, topics)?.step.risky).toBeDefined();
    expect(state.status).toBe("running");
    expect(run(state, { type: "stop" }).status).toBe("idle");
  });

  it("walks a page tour with Next and Back and closes after the last part", () => {
    const first = begin("tour-catalog");
    expect(run(first, { type: "back" }).step).toBe(0);
    const second = run(first, { type: "next" });
    expect(second.step).toBe(1);
    expect(run(second, { type: "back" }).step).toBe(0);
    // looking only: a tap or leaving the screen changes nothing
    expect(run(second, { type: "tap", anchor: "catalog.list" }, home)).toMatchObject({ status: "running", step: 1 });
    expect(run(second, { type: "next" }).status).toBe("idle");
  });
});

describe("publish now, or not yet", () => {
  const later: Event = { type: "later" };
  const offered = (state: State) => view(state, topics)?.later;

  it("asks at the publish step, only after a save and only while nothing is going on", () => {
    expect(offered(atSave())).toBe(false);
    expect(offered(atPublish())).toBe(true);
    expect(view(atPublish(), topics)!.say.en).toBe("Publish now? Tap Publish changes.");
    for (const state of ["publishing", "failed"]) {
      const busy = run(atPublish(), open({ "catalog.publish": "publishing" }), ...(state === "failed" ? [open({ "catalog.publish": "failed" })] : []));
      expect(offered(busy), state).toBe(false);
      expect(run(busy, later), state).toBe(busy);
    }
  });

  it("ends the lesson without publishing, on the publish step, with nothing left to continue", () => {
    const done = run(atPublish(), later);
    expect(done).toMatchObject({ status: "done", outcome: "later", step: 3 });
    expect(run(done, list, open({ "catalog.publish": "published" }))).toMatchObject({ status: "done", outcome: "later", step: 3 });
    expect(run(done, { type: "continue" })).toBe(done);
    expect(run(done, { type: "finish" })).toMatchObject({ status: "idle", topicId: null });
  });

  it("is still offered after a reload, because the save came before it", () => {
    const back = run(initialState, open(), { type: "restore", topicId: "change-price", step: 3, checkpoint: 3 }, { type: "continue" });
    expect(run(back, later)).toMatchObject({ status: "done", outcome: "later" });
  });

  it("is never offered when the lesson has saved nothing, and works for any topic with a publish step", () => {
    const publishOnly: Topic = { id: "only", title: words("Only"), steps: [step({ kind: "done", anchor: "catalog.publish", later: words("later") })] };
    const reduceOnly = (state: State, event: Event) => reduce(state, event, { only: publishOnly });
    const fresh = [list, { type: "open", topicId: "only" } as Event, { type: "start" } as Event].reduce(reduceOnly, initialState);
    expect(view(fresh, { only: publishOnly })!.later).toBe(false);
    expect(reduceOnly(fresh, later)).toBe(fresh);
  });
});

describe("a window that is filled in, then saved", () => {
  const fillThenDone: Topic = { id: "fill-window", title: words("Fill"), steps: [step({ kind: "read", anchor: "editor.fields" }), step({ kind: "done", anchor: "editor.done" })] };
  const only: Topics = { "fill-window": fillThenDone };
  const inWindow = (off: string[]): Event => ({ type: "world", world: { screen: "pages", present: ["editor.fields", "editor.done"], states: {}, off, item: null } });
  const send = (state: State, event: Event) => reduce(state, event, only);

  it("offers no Next while the Done that follows is switched off, so the owner is not left on a button that cannot work", () => {
    const blocked = [inWindow(["editor.done"]), { type: "open", topicId: "fill-window" } as Event, { type: "start" } as Event].reduce(send, initialState);
    expect(view(blocked, only)).toMatchObject({ next: false, anchor: "editor.fields" });
    expect(send(blocked, { type: "next" }).step).toBe(0);
    const ready = send(blocked, inWindow([]));
    expect(view(ready, only)).toMatchObject({ next: true });
    expect(send(ready, { type: "next" }).step).toBe(1);
  });
});

describe("a tap that waits for something (Step.until)", () => {
  const dates: Topics = { dates: { id: "dates", title: words("Dates"), steps: [
    step({ kind: "tap", anchor: "schedules.times", until: "schedules.starts-set", next: words("Set Ends too.") }),
    step({ kind: "read", anchor: "schedules.form" }),
  ] } };
  const send = (state: State, event: Event) => reduce(state, event, dates);
  const times = (...present: string[]) => world("schedules", ["schedules.times", "schedules.form", ...present]);

  it("keeps its own words, with no Next, until the date is chosen", () => {
    const tapped = [times(), { type: "open", topicId: "dates" } as Event, { type: "start" } as Event, { type: "tap", anchor: "schedules.times" } as Event].reduce(send, initialState);
    expect(view(tapped, dates)).toMatchObject({ next: false, say: { en: "say" } });
    expect(send(tapped, { type: "next" }).step).toBe(0);
    const chosen = send(tapped, times("schedules.starts-set"));
    expect(view(chosen, dates)).toMatchObject({ next: true, say: { en: "Set Ends too." } });
    expect(send(chosen, { type: "next" }).step).toBe(1);
  });
});

describe("a save stopped by a box the page marks wrong (K-2)", () => {
  const set: Topic = { id: "set", title: words("Set"), steps: [
    step({ kind: "tap", anchor: "catalog.add-product.price", screen: "catalog", next: words("next") }),
    step({ kind: "done", anchor: "catalog.add-product.save", screen: "catalog", say: words("Tap Add and close."), failed: words("Read why.") }),
  ] };
  const only: Topics = { set };
  const page = (save: string, wrong = false) => ({ type: "world", world: { screen: "catalog", item: null, present: ["catalog.add-product.price", "catalog.add-product.save"],
    states: { "catalog.add-product.save": save }, ...(wrong ? { wrong: { number: true }, labels: { "catalog.add-product.save": "Add and close" } } : {}) } satisfies World }) as Event;
  const go = (state: State, ...events: Event[]) => events.reduce((current, event) => reduce(current, event, only), state);
  const begun = () => go(initialState, page("idle"), { type: "open", topicId: "set" }, { type: "start" });

  it("goes from any step to the save, lights the box and names the button", () => {
    const state = go(begun(), page("failed", true));
    expect(state.step).toBe(1);
    expect(view(state, only)).toMatchObject({ anchor: WRONG_BOX, failed: true, wrong: true,
      say: { en: "Not saved. Fix this number, then press Add and close.", ar: "لم يتم الحفظ. صحّح هذا الرقم، ثم اضغط «Add and close»." },
      short: { en: "Fix the number", ar: "صحّح الرقم" } });
  });

  it("asks for the save again once the box is fixed, and ends when it saves", () => {
    const fixed = go(begun(), page("failed", true), page("failed"));
    expect(view(fixed, only)).toMatchObject({ anchor: "catalog.add-product.save", failed: false, say: { en: "Tap Add and close." } });
    expect(go(fixed, page("saving"), page("saved"))).toMatchObject({ status: "done", outcome: "saved" });
  });

  it("keeps the reason on the save button when no box is marked, also after a box was fixed", () => {
    expect(view(go(begun(), { type: "tap", anchor: "catalog.add-product.price" }, { type: "next" }, page("saving"), page("failed")), only))
      .toMatchObject({ anchor: "catalog.add-product.save", failed: true, say: { en: "Read why." } });
    const again = go(begun(), page("failed", true), page("failed"), page("saving"), page("failed"));
    expect(view(again, only)).toMatchObject({ anchor: "catalog.add-product.save", failed: true, say: { en: "Read why." } });
  });
});

describe("a publish step", () => {
  const nothing = { when: "catalog.empty", offer: "", title: words("Nothing new"), body: words("b"), action: words("Done") } as const;
  const lesson: Topics = { live: { id: "live", title: words("t"), steps: [
    step({ kind: "see", anchor: "catalog.list", appears: "catalog.publish" }),
    step({ kind: "done", anchor: "catalog.publish", lack: nothing, later: words("later"), ask: { anchor: "catalog.category", say: words("read first") } }),
  ] } };
  const begin = (present: string[]) => [world("catalog", present), { type: "open", topicId: "live" } as Event, { type: "start" } as Event]
    .reduce((current, event) => reduce(current, event, lesson), initialState);

  it("ends on its sheet when there is nothing to publish, only once the lesson has reached it", () => {
    expect(begin(["catalog.empty"])).toMatchObject({ status: "running", step: 0 });
    expect(begin(["catalog.publish", "catalog.empty"])).toMatchObject({ status: "missing", lack: { title: { en: "Nothing new" } } });
  });

  it("lights the app's own question while it is up, and offers no \"Not yet\" beside it", () => {
    const state = { ...begin(["catalog.publish"]), checkpoint: 1 };
    expect(view(state, lesson)).toMatchObject({ anchor: "catalog.publish", say: { en: "say" }, later: true });
    const asked = reduce(state, world("catalog", ["catalog.publish", "catalog.category"]), lesson);
    expect(view(asked, lesson)).toMatchObject({ anchor: "catalog.category", say: { en: "read first" }, later: false });
  });
});

