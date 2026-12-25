// Covers when leaving a screen with unsaved typing asks first (apps/owner/leave-guard.tsx): in-app moves, browser back,
// reload and closing, and that nothing is asked when nothing is unsaved. Excludes the dialog's drawing. There is no DOM in
// these tests: a small stand-in plays the router's navigator and the browser's history.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { guardLeaving } from "@/apps/owner/leave-guard";
import type { hearHistoryFirst } from "@/apps/owner/history-first";

const catalog = "/owner/businesses/b/pages/p/catalog";
let entries: string[], at: number, unsaved: boolean, questions: Array<() => void>, stop: () => void;
let listeners: Array<{ type: string; run: (event: Event) => void }>;
/** What the router would hear: the addresses it was told about by back and forward. */
let heard: string[];

const location = { get pathname() { return entries[at]!; } };
const go = (delta: number) => {
  at += delta;
  let stopped = false;
  const event = { stopImmediatePropagation: () => { stopped = true; } } as unknown as Event;
  listeners.filter((one) => one.type === "popstate").forEach((one) => one.run(event));
  if (!stopped) heard.push(location.pathname);
};
const win = {
  location,
  history: { get state() { return { idx: at }; }, go },
  addEventListener: (type: string, run: (event: Event) => void) => { listeners.push({ type, run }); },
  removeEventListener: (type: string, run: (event: Event) => void) => { listeners = listeners.filter((one) => one.type !== type || one.run !== run); },
} as unknown as Parameters<typeof guardLeaving>[0]["win"];
const hearHistory = (run: (event: Event) => void) => { win.addEventListener("popstate", run); return () => win.removeEventListener("popstate", run); };
const push = vi.fn((to: unknown) => { entries = [...entries.slice(0, at + 1), (to as { pathname: string }).pathname]; at += 1; });
const navigator = { push, replace: vi.fn() } as Parameters<typeof guardLeaving>[0]["navigator"];
const unload = () => {
  const event = { preventDefault: vi.fn(), returnValue: undefined as unknown };
  listeners.filter((one) => one.type === "beforeunload").forEach((one) => one.run(event as unknown as Event));
  return event.preventDefault.mock.calls.length > 0;
};

beforeEach(() => {
  entries = ["/owner/businesses/b/pages/p/overview", catalog];
  at = 1; unsaved = true; questions = []; heard = []; listeners = [];
  push.mockClear();
  stop?.();
  stop = guardLeaving({ navigator, win, hearHistory, unsaved: () => unsaved, ask: (next) => questions.push(next) });
});

describe("leaving a screen with unsaved typing", () => {
  it("asks before an in-app link and moves only on Leave", () => {
    navigator.push({ pathname: "/owner/businesses/b/pages/p/media" });
    expect([push.mock.calls.length, questions.length]).toEqual([0, 1]);
    questions[0]!();
    expect(location.pathname).toBe("/owner/businesses/b/pages/p/media");
  });

  it("asks before browser back, stays on the screen meanwhile and hides it from the router", () => {
    go(-1);
    expect([location.pathname, heard, questions.length]).toEqual([catalog, [], 1]);
    questions[0]!();
    expect([location.pathname, heard]).toEqual(["/owner/businesses/b/pages/p/overview", ["/owner/businesses/b/pages/p/overview"]]);
  });

  it("asks the browser to warn on reload and close", () => {
    expect(unload()).toBe(true);
  });

  it("asks nothing when nothing is unsaved", () => {
    unsaved = false;
    expect(unload()).toBe(false);
    go(-1);
    go(1);
    navigator.push({ pathname: "/owner/businesses/b/pages/p/media" });
    expect([questions.length, heard.length, push.mock.calls.length]).toEqual([0, 2, 1]);
  });

  it("lets a move on the same screen through", () => {
    navigator.push({ pathname: catalog, hash: "#top" } as never);
    expect([questions.length, push.mock.calls.length]).toEqual([0, 1]);
  });

  it("puts the router and the browser back when the screen is left", () => {
    stop();
    expect([navigator.push, listeners]).toEqual([push, []]);
  });
});

describe("hearing back before the router", () => {
  it("comes before a listener the router added earlier than the screen", async () => {
    // The browser runs window's popstate listeners in the order they were added, as EventTarget does.
    const page = new EventTarget();
    vi.stubGlobal("window", page);
    vi.resetModules();
    const first: { hearHistoryFirst: typeof hearHistoryFirst } = await import("@/apps/owner/history-first");
    vi.unstubAllGlobals();
    const router = vi.fn();
    page.addEventListener("popstate", router);
    const stopHearing = first.hearHistoryFirst((event) => event.stopImmediatePropagation());
    page.dispatchEvent(new Event("popstate"));
    expect(router).not.toHaveBeenCalled();
    stopHearing();
    page.dispatchEvent(new Event("popstate"));
    expect(router).toHaveBeenCalledTimes(1);
  });
});

describe("a view kept in the history's state, as a phone's page is", () => {
  const path = "/owner/businesses/b/pages/p/pager-devices";
  const screenOf = (pathname: string, state: unknown) => `${pathname}#${(state as { phone?: string } | null)?.phone ?? ""}`;
  let stack: Array<{ usr?: unknown }>, where: number;
  const fire = () => listeners.filter((one) => one.type === "popstate").forEach((one) => one.run({ stopImmediatePropagation: () => {} } as unknown as Event));
  beforeEach(() => {
    stop();
    listeners = []; stack = [{}, { usr: { phone: "p1" } }]; where = 1;
    const view = {
      location: { pathname: path },
      history: { get state() { return { idx: where, ...stack[where] }; }, go: (delta: number) => { where += delta; fire(); } },
      addEventListener: win.addEventListener, removeEventListener: win.removeEventListener,
    } as unknown as typeof win;
    stop = guardLeaving({ navigator, win: view, hearHistory, unsaved: () => unsaved, ask: (next) => questions.push(next), screenOf });
  });

  it("asks before browser back to the list, at the same address", () => {
    where = 0;
    fire();
    expect([where, questions.length]).toEqual([1, 1]);
    questions[0]!();
    expect(where).toBe(0);
  });

  it("asks before a link to the same page, which would close the view", () => {
    navigator.replace({ pathname: path });
    expect(questions.length).toBe(1);
  });

  it("says where the move goes, so a screen can ask only about what that move drops", () => {
    stop();
    const seen: Array<string | undefined> = [];
    stop = guardLeaving({ navigator, win, hearHistory, unsaved: (to) => { seen.push(to); return false; }, ask: (next) => questions.push(next) });
    navigator.push({ pathname: "/owner/businesses/b/pages/p/media" });
    expect(seen).toEqual(["/owner/businesses/b/pages/p/media"]);
  });
});
