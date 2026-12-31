// Covers the hour slider over "See my page" (apps/owner/screens/live-editor/menu-hour): when it shows, its days and ends, past
// midnight, the one message a move posts (and no request), "Now", leaving, and Arabic. No DOM: the component runs over a stand-in for
// React's state. Excludes what the preview does with the message (tests/unit/site-menu-times-view.test.ts) and layout.
import type { ReactElement, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const react = vi.hoisted(() => ({ slots: [] as unknown[], at: 0, effects: [] as Array<{ at: number; run: () => unknown; deps: unknown[] }> }));
vi.mock("react", async (original) => {
  const slot = <T,>(initial: () => T): [number, T] => {
    const at = react.at++;
    if (!(at in react.slots)) react.slots[at] = initial();
    return [at, react.slots[at] as T];
  };
  return {
    ...await original<typeof import("react")>(),
    useState: (initial: unknown) => { const [at, value] = slot(() => initial); return [value, (next: unknown) => { react.slots[at] = next; }]; },
    useRef: (initial: unknown) => slot(() => ({ current: initial }))[1],
    useEffect: (run: () => unknown, deps: unknown[]) => { react.effects.push({ at: react.at++, run, deps }); },
  };
});

import HourSlider from "@/apps/owner/screens/live-editor/menu-hour/hour-slider";
import { cafeNow, previewDays, sliderEnds } from "@/apps/owner/screens/live-editor/menu-hour/days";
import { previewMenu, type PreviewMenu } from "@/apps/owner/screens/live-editor/menu-hour/preview-menu";
import type { MenuTime } from "@/workers/phase1-foundation/src/domain/menu-times";

type Element = ReactElement<Record<string, unknown>>;
const time = (id: string, hours: Array<[number, number]>, more: Partial<MenuTime> = {}): MenuTime => ({ id, name: { en: id, ar: id }, hours, ...more });
const TIMES = [time("breakfast", [[480, 720]]), time("dinner", [[1080, 60]])];
/** Open 8:00 AM to 1:00 AM every day. */
const HOURS = { openingWeek: { timezone: "Africa/Cairo", intervals: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: 480, endMinute: 60, allDay: false })) } };
/** Wednesday January 13 2027 on Cairo's clock. */
const cairo = (wall: string) => Date.parse(`2027-01-${wall}:00+02:00`);

const post = vi.fn();
let frames: Array<() => void> = [];
let cleanups: Array<() => void> = [];
let ran = new Map<number, unknown[]>();
beforeEach(() => {
  react.slots = []; frames = []; cleanups = []; ran = new Map(); post.mockReset();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(cairo("13T13:00"));
  vi.stubGlobal("requestAnimationFrame", (run: () => void) => frames.push(run));
  vi.stubGlobal("cancelAnimationFrame", () => { frames = []; });
  vi.stubGlobal("fetch", vi.fn());
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const parts = (node: ReactNode): Element[] => Array.isArray(node) ? node.flatMap(parts)
  : node && typeof node === "object" && "props" in node ? [node as Element, ...parts((node as Element).props.children as ReactNode)] : [];
const words = (node: ReactNode): string => Array.isArray(node) ? node.map(words).join("") : typeof node === "string" ? node
  : node && typeof node === "object" && "props" in node ? words((node as Element).props.children as ReactNode) : "";

function show(menu: PreviewMenu = { times: TIMES, zone: "Africa/Cairo" }, locale: "en" | "ar" = "en") {
  const draw = () => {
    react.at = 0; react.effects = [];
    const tree = HourSlider({ locale, menu, hours: HOURS, post }) as Element;
    for (const effect of react.effects) {
      const before = ran.get(effect.at);
      if (before && before.every((one, k) => Object.is(one, effect.deps[k]))) continue;
      ran.set(effect.at, effect.deps);
      const cleanup = effect.run();
      if (typeof cleanup === "function") cleanups.push(cleanup as () => void);
    }
    return parts(tree);
  };
  let tree = draw();
  const redraw = () => { tree = draw(); };
  const slider = () => tree.find((one) => one.props.type === "range")!.props;
  return {
    slider,
    text: () => words(tree[0]),
    days: () => tree.filter((one) => one.type === "button" && one.props["aria-pressed"] !== undefined).map((one) => words(one)),
    move: (minute: number) => { (slider().onChange as (event: object) => void)({ target: { value: String(minute) } }); redraw(); },
    press: (label: string) => { (tree.find((one) => one.type === "button" && words(one) === label)!.props.onClick as () => void)(); redraw(); },
    frame: () => { const due = frames; frames = []; due.forEach((run) => run()); },
  };
}

describe("the hour slider over See my page", () => {
  it("is there only for a page with menu times (a plan without them gets none)", () => {
    const page = (data: object) => ({ getElementById: () => ({ textContent: JSON.stringify(data) }) }) as unknown as Document;
    expect(previewMenu(page({ catalog: { categories: [] } }))).toBeNull();
    expect(previewMenu(page({ catalog: { menuTimes: [] } }))).toBeNull();
    expect(previewMenu(null)).toBeNull();
    expect(previewMenu(page({ menuTimeZone: "Asia/Dubai", catalog: { menuTimes: TIMES } }))).toEqual({ times: TIMES, zone: "Asia/Dubai" });
    expect(previewMenu(page({ menuTimeZone: "Nowhere", catalog: { menuTimes: TIMES } }))!.zone).toBe("Africa/Cairo");
  });

  it("goes from opening to closing, past midnight, and starts at the café's time now", () => {
    const view = show();
    expect(view.slider()).toMatchObject({ min: 480, max: 1500, value: 780, dir: "ltr", "aria-valuetext": "1:00 PM", "aria-label": "See the menu at" });
    expect(view.text()).toContain("8:00 AM");
    expect(view.text()).toContain("1:00 AM");
    expect(view.days()).toEqual([]);
    view.frame();
    expect(post).not.toHaveBeenCalled();
  });

  it("posts the day and hour once a frame, and sends no request", () => {
    const view = show();
    view.move(900);
    view.move(1470);
    expect(view.slider()["aria-valuetext"]).toBe("12:30 AM");
    view.frame();
    expect(post.mock.calls).toEqual([[{ type: "nextap-editor:menu-at", at: { date: "2027-01-13", minute: 1470 } }]]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("returns to the real clock on Now, and when the screen is left", () => {
    const view = show();
    view.move(600); view.frame();
    view.press("Now"); view.frame();
    expect(post).toHaveBeenLastCalledWith({ type: "nextap-editor:menu-at", at: null });
    expect(view.slider().value).toBe(780);
    view.move(600); view.frame();
    post.mockClear();
    cleanups.forEach((run) => run());
    expect(post.mock.calls).toEqual([[{ type: "nextap-editor:menu-at", at: null }]]);
  });

  it("reads and runs right to left in Arabic", () => {
    const view = show(undefined, "ar");
    expect(view.slider()).toMatchObject({ dir: "rtl", "aria-valuetext": "1:00 م", "aria-label": "شاهد القائمة في الساعة" });
    expect(view.text()).toContain("الآن");
  });

  it("offers a day only when the menu differs by day, and sends the day picked", () => {
    const view = show({ times: [...TIMES, time("friday", [[780, 1020]], { days: [5] })], zone: "Africa/Cairo" });
    expect(view.days()).toEqual(["Today", "Thu", "Fri", "Sat", "Sun", "Mon", "Tue"]);
    view.press("Fri"); view.frame();
    expect(post).toHaveBeenLastCalledWith({ type: "nextap-editor:menu-at", at: { date: "2027-01-15", minute: 780 } });
  });
});

describe("the slider's days and hours", () => {
  const dated = (from: string, to?: string) => time("iftar", [[1065, 1200]], { from, ...(to ? { to } : {}) });

  it("offers coming dates of a period, and normal days while today is inside one", () => {
    expect(previewDays(TIMES, "2027-01-13")).toHaveLength(1);
    expect(previewDays([dated("2026-01-01", "2026-02-01")], "2027-01-13")).toHaveLength(1);   // over
    expect(previewDays([dated("2027-02-08", "2027-03-09")], "2027-01-13").map((day) => day.date)).toEqual(["2027-01-13", "2027-02-08"]);
    expect(previewDays([dated("2027-01-01", "2027-01-20")], "2027-01-13").map((day) => [day.key, day.date])).toEqual([["today", "2027-01-13"], ["normal", "2027-01-21"]]);
  });

  it("keeps the hours after midnight on the day they opened", () => {
    expect(cafeNow("Africa/Cairo", HOURS, cairo("14T00:30"))).toEqual({ date: "2027-01-13", minute: 1470 });
    expect(cafeNow("Africa/Cairo", HOURS, cairo("14T02:00"))).toEqual({ date: "2027-01-14", minute: 120 });
  });

  it("ends the slider at that day's hours, the week's on a closed day, and around the times with none", () => {
    const weekend = { openingWeek: { timezone: "Africa/Cairo", intervals: [{ weekday: 3, startMinute: 600, endMinute: 900, allDay: false }] } };
    expect(sliderEnds(weekend, TIMES, "2027-01-13")).toEqual([600, 900]);
    expect(sliderEnds(weekend, TIMES, "2027-01-14")).toEqual([600, 900]);
    expect(sliderEnds({}, TIMES, "2027-01-13")).toEqual([360, 1500]);
  });
});
