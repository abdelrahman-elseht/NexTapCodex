// The time window of a delivery or pickup (cart-time.js, owner Dec 28): the days, the open half hours to tap, any other minute the café
// is open, and what a closed one is answered with. Runs the file's pure part (SiteCartTime.of) with the page's own opening-hours rule
// (open-status.js) in a vm context. Excludes how the window looks and moves (browser checks) and the server's judge (order-later.test.ts).
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

const site = new URL("../../workers/phase1-foundation/public/profile-assets/site/", import.meta.url);
const source = (name: string) => readFileSync(new URL(name, site), "utf8");
type Times = { count: number; day: (k: number) => string; slots: (k: number) => number[]; nearest: (t: number) => number[]; words: (t: number) => string; said: (k: number) => string;
  typed: (k: number, minutes: number) => number; open: (t: number) => boolean; soon: (t: number) => boolean };
const daily = (from: number, to: number) => ({ w: [0, 1, 2, 3, 4, 5, 6].map((day) => [day, from, to]), x: [] });
/** The café's clock on a Wednesday, as the file writes it: UTC milliseconds. */
const wall = (time: string, date = "2026-12-16") => Date.parse(`${date}T${time}:00Z`);
const read = (t: number) => new Date(t).toISOString().slice(5, 16);

function times(input: { now?: number; hours?: unknown; can?: (t: number) => boolean; count?: number; lang?: string } = {}) {
  const context = createContext({ document: { documentElement: { lang: input.lang ?? "en" }, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => undefined }, SiteEscape: { html: String }, Date, Intl, JSON, Math });
  (context as { window?: unknown; globalThis?: unknown }).window = context;
  runInContext(source("open-status.js"), context);
  runInContext(source("cart-time.js"), context);
  const { of } = (context as unknown as { SiteCartTime: { of: (options: object) => Times } }).SiteCartTime;
  return of({ now: input.now ?? wall("15:10"), hours: "hours" in input ? input.hours : daily(480, 60), can: input.can, count: input.count ?? 7 });
}

describe("the times a guest can tap", () => {
  it("are the open half hours from half an hour on, a day's night with it, to the closing minute", () => {
    const t = times();
    expect(t.slots(0).map(read)[0]).toBe("12-16T16:00");   // 3:10 PM and half an hour: 3:40, so 4:00
    expect(t.slots(0).map(read).at(-1)).toBe("12-17T01:00");   // open until 1 AM: still the 16th's evening
    expect(t.slots(1).map(read)[0]).toBe("12-17T08:00");
    expect(t.slots(1).map(read).at(-1)).toBe("12-18T01:00");
  });

  it("follow the order type's own rule too: a stop leaves its times out", () => {
    const until = wall("18:00");
    expect(times({ can: (t) => t >= until }).slots(0).map(read)[0]).toBe("12-16T18:00");
  });

  it("are any time of the day on a page with no hours, and none on a day it is closed", () => {
    expect(times({ hours: null }).slots(1)).toHaveLength(48);
    const closedThursday = { w: [0, 1, 2, 3, 5, 6].map((day) => [day, 540, 1020]), x: [] };
    const t = times({ hours: closedThursday });
    expect(t.slots(1)).toEqual([]);
    expect(t.said(1)).toBe("Closed tomorrow");
  });
});

describe("the hours in words, on top of the times", () => {
  it("says the day's opening and closing times, in English and Arabic", () => {
    expect(times().said(0)).toBe("Open today from 8:00 AM to 1:00 AM");
    expect(times().said(2)).toBe("Open Fri 18 from 8:00 AM to 1:00 AM");
    expect(times({ lang: "ar" }).said(0)).toBe("مفتوح اليوم من 8:00 ص إلى 1:00 ص");
    expect(times({ hours: null }).said(0)).toBe("");
  });
  it("names both parts of a day with a break", () => {
    const split = { w: [0, 1, 2, 3, 4, 5, 6].flatMap((day) => [[day, 540, 840], [day, 1020, 1320]]), x: [] };
    expect(times({ hours: split, now: wall("08:00") }).said(0)).toBe("Open today from 9:00 AM to 2:00 PM and from 5:00 PM to 10:00 PM");
  });
  it("says a chosen time as the guest would: tonight, tomorrow, or the day and its date", () => {
    const t = times();
    expect([t.words(wall("16:00")), t.words(wall("20:30")), t.words(wall("00:30", "2026-12-17")), t.words(wall("09:00", "2026-12-17")), t.words(wall("18:00", "2026-12-19"))])
      .toEqual(["Today, 4:00 PM", "Tonight, 8:30 PM", "Tonight, 12:30 AM", "Tomorrow, 9:00 AM", "Sat 19, 6:00 PM"]);
  });
});

describe("another time, typed by the minute", () => {
  it("takes any minute the café is open, one after midnight as that evening's", () => {
    const t = times();
    expect(read(t.typed(0, 18 * 60 + 7))).toBe("12-16T18:07");
    expect(t.open(t.typed(0, 18 * 60 + 7))).toBe(true);
    expect(read(t.typed(0, 30))).toBe("12-17T00:30");
    expect(t.open(t.typed(0, 30))).toBe(true);
  });
  it("answers a closed one with the two nearest open times, around it", () => {
    const t = times(), three = t.typed(0, 3 * 60);
    expect(t.open(three)).toBe(false);
    expect(t.nearest(three).map(t.words)).toEqual(["Tonight, 12:30 AM", "Tonight, 1:00 AM"]);
    expect(t.nearest(wall("07:30", "2026-12-17")).map(t.words)).toEqual(["Tomorrow, 8:00 AM", "Tomorrow, 8:30 AM"]);
  });
  it("tells one that has passed, or is minutes away, apart from a closed one", () => {
    const t = times();
    expect([t.soon(wall("15:00")), t.soon(wall("15:15")), t.soon(wall("15:20"))]).toEqual([true, true, false]);
  });
});

describe("the window itself", () => {
  // menu-times-cart.js offers times between the half hours (a time's start, 15 minutes before its end), and Another time takes any
  it("opens on a chosen time that is none of its half hours, with it under Another time", () => {
    let drawn = "";
    const node = (): object => ({ setAttribute: () => undefined, addEventListener: () => undefined, append: () => undefined, showModal: () => undefined, focus: () => undefined,
      animate: () => ({ finished: Promise.resolve() }), contains: () => false, querySelector: () => null, set innerHTML(html: string) { drawn = html; } });
    const details = { when: { mode: "pickup", at: "2026-12-17T11:45", booking: false, days: 7, set: () => undefined } };
    const context = createContext({ __nextapSiteData: { settings: {} }, SiteEscape: { html: String }, matchMedia: () => ({ matches: false }), Date, Intl, JSON, Math,
      document: { documentElement: { lang: "en" }, activeElement: null, head: node(), body: node(), createElement: node, getElementById: () => details, querySelector: () => null } });
    (context as { window?: unknown }).window = context;
    runInContext(source("open-status.js"), context);
    runInContext(source("cart-time.js"), context);
    expect(drawn).toContain('type="time" value="11:45"');
  });
});
