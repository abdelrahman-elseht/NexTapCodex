import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { siteOrderRule, type OrderPlan, type OrderStops, type OrderType } from "../../workers/phase1-foundation/src/domain/order-rule";

// The ordering times rule (public/profile-assets/site/order-times.js on open-status.js), through the typed import the
// Worker and the owner app use.
type Windows = NonNullable<OrderPlan["m"]["delivery"]>;
type Week = Windows["w"];
const everyDay = (start: number, end: number): Week => [0, 1, 2, 3, 4, 5, 6].map((day): Week[number] => [day, start, end]);
const hours = (w: Week, x: Windows["x"] = []): Windows => ({ w, x });
const plan = (windows: Windows, extra: Partial<OrderPlan> = {}): OrderPlan => ({ on: 1, tz: "Africa/Cairo", m: { delivery: windows, pickup: windows }, ...extra });
// 2026-12-14 is a Monday; Cairo is UTC+2 in December.
const cairo = (time: string, date = "2026-12-14", offset = "+02:00") => Date.parse(`${date}T${time}:00${offset}`);
const day = plan(hours(everyDay(540, 1020)));
const rule = (p: OrderPlan | null, ms: number, mode: OrderType = "delivery", stops: OrderStops | null = null, pickup?: string) => siteOrderRule(p, stops, mode, ms, pickup);

describe("ordering times rule", () => {
  it("takes an order inside the hours and says until when", () => {
    expect(rule(day, cairo("12:00"))).toEqual({ ok: true, why: null, state: { open: true, at: 1020, wd: 1 }, from: null, last: cairo("17:05") });
  });

  it("refuses outside the hours and says when it opens", () => {
    expect(rule(day, cairo("18:00"))).toEqual({ ok: false, why: "hours", state: { open: false, at: 1980, wd: 1 }, from: cairo("09:00", "2026-12-15"), last: null });
    expect(rule(plan(hours([], [["2026-12-14", "2026-12-14", []]])), cairo("12:00"))).toMatchObject({ ok: false, from: null, state: { open: false, at: null } });
  });

  it("gives 5 minutes after closing, told apart by a closed state", () => {
    expect(rule(day, cairo("17:00"))).toMatchObject({ ok: true, state: { open: false }, last: cairo("17:05") });
    expect(rule(day, cairo("17:05") - 1).ok).toBe(true);
    expect(rule(day, cairo("17:05"))).toMatchObject({ ok: false, why: "hours" });
  });

  it("is always open with no plan, and for a type the plan does not name", () => {
    const stops = { delivery: { from: 0, until: null } };
    expect(rule(null, cairo("03:00"), "delivery", stops)).toEqual({ ok: true, why: null, state: { open: true, at: null }, from: null, last: null });
    expect(rule(day, cairo("03:00"), "dine_in")).toMatchObject({ ok: true, state: { open: true, at: null }, last: null });
  });

  it("closes after midnight, all day, and between split shifts", () => {
    const late = plan(hours(everyDay(1080, 120)));
    expect(rule(late, cairo("01:00"))).toMatchObject({ ok: true, state: { at: 120 }, last: cairo("02:05") });
    expect(rule(late, cairo("03:00"))).toMatchObject({ ok: false, from: cairo("18:00") });
    expect(rule(plan(hours(everyDay(0, 1440))), cairo("03:00"))).toMatchObject({ ok: true, state: { open: true, at: null }, last: null });
    const split = plan(hours([...everyDay(540, 720), ...everyDay(960, 1320)]));
    expect(rule(split, cairo("11:00")).ok).toBe(true);
    expect(rule(split, cairo("13:00"))).toMatchObject({ ok: false, from: cairo("16:00") });
    expect(rule(split, cairo("17:00")).ok).toBe(true);
  });

  it("keeps a window that runs into the day after next", () => {
    // Monday 23:00 to Wednesday 00:30, as a long day with a late buffer compiles.
    expect(rule(plan(hours([[1, 1380, 2910]])), cairo("00:15", "2026-12-16"))).toMatchObject({ ok: true, state: { open: true, at: 30 } });
  });

  it("lets last night run out on a closed day", () => {
    const closed = plan(hours(everyDay(1080, 120), [["2026-12-14", "2026-12-14", []]]));
    expect(rule(closed, cairo("01:00")).ok).toBe(true);
    expect(rule(closed, cairo("19:00"))).toMatchObject({ ok: false, from: cairo("18:00", "2026-12-15") });
  });

  describe("live open or closed schedule", () => {
    const override = (open: 0 | 1, date = "2026-12-14", time = "20:00"): Partial<OrderPlan> => ({ o: [open, cairo(time, date), `${date}T${time}`] });

    it("closed: closes every type until its end, then the hours count again", () => {
      const closed = plan(hours(everyDay(540, 1320)), override(0));
      expect(rule(closed, cairo("12:00"))).toMatchObject({ ok: false, why: "hours", from: cairo("20:00") });
      expect(rule(closed, cairo("12:00"), "dine_in")).toMatchObject({ ok: false, from: cairo("20:00") });
      // The cron that takes it off the page may be late.
      expect(rule(closed, cairo("20:00")).ok).toBe(true);
    });

    it("closed past closing time: opens at the next window", () => {
      expect(rule(plan(hours(everyDay(540, 1020)), override(0)), cairo("12:00")).from).toBe(cairo("09:00", "2026-12-15"));
    });

    it("open: opens a type that follows the hours, even on a closed date, but not one with its own times", () => {
      const off: Windows = hours(everyDay(540, 1020), [["2026-12-14", "2026-12-14", []]]);
      expect(rule(plan(off, override(1)), cairo("19:00"))).toMatchObject({ ok: true, state: { open: true, at: 1200 }, last: cairo("20:05") });
      expect(rule(plan({ ...off, own: 1 }, override(1)), cairo("19:00"))).toMatchObject({ ok: false, why: "hours" });
    });

    it("open ending outside the hours: the same 5 minutes of grace", () => {
      const p = plan(hours(everyDay(540, 1020)), override(1));
      expect(rule(p, cairo("20:02"))).toMatchObject({ ok: true, state: { open: false }, last: cairo("20:05") });
      expect(rule(p, cairo("20:05")).ok).toBe(false);
    });

    it("open ending inside the hours: stays open to closing time", () => {
      expect(rule(plan(hours(everyDay(540, 1320)), override(1)), cairo("19:00")).last).toBe(cairo("22:05"));
    });
  });

  describe("stops", () => {
    const stop = (from: number, until: number | null): OrderStops => ({ delivery: { from, until } });

    it("beats open hours and a live open schedule", () => {
      const open: Partial<OrderPlan> = { o: [1, cairo("20:00"), "2026-12-14T20:00"] };
      expect(rule(plan(hours(everyDay(540, 1320)), open), cairo("12:00"), "delivery", stop(cairo("11:00"), cairo("19:30"))))
        .toEqual({ ok: false, why: "stopped", state: { open: true, at: 1170, wd: 1 }, from: cairo("19:30"), last: null });
    });

    it("says only that it is paused when it has no end", () => {
      expect(rule(day, cairo("12:00"), "delivery", stop(0, null))).toMatchObject({ ok: false, why: "stopped", state: { open: false, at: null }, from: null });
    });

    it("that ends while closed shows the next opening", () => {
      expect(rule(day, cairo("12:00"), "delivery", stop(0, cairo("04:00", "2026-12-15"))))
        .toMatchObject({ why: "stopped", state: { open: false, at: 1980 }, from: cairo("09:00", "2026-12-15") });
    });

    it("is over at its end, not in force before its start, and stops only its own type", () => {
      expect(rule(day, cairo("12:00"), "delivery", stop(0, cairo("12:00"))).ok).toBe(true);
      expect(rule(day, cairo("12:00"), "delivery", stop(cairo("12:01"), null)).ok).toBe(true);
      expect(rule(day, cairo("12:00"), "pickup", stop(0, null)).ok).toBe(true);
    });
  });

  describe("pickup", () => {
    const at = (pickup: string | undefined, ms = cairo("22:00"), p = day) => rule(p, ms, "pickup", null, pickup);

    it("is judged by its pickup time, open or closed now", () => {
      expect(at("2026-12-15T10:00")).toEqual({ ok: true, why: null, state: { open: true, at: null }, from: null, last: null });
      expect(at("2026-12-14T18:00", cairo("12:00"))).toMatchObject({ ok: false, why: "pickup" });
    });

    it("counts the closing minute and gives no grace after it", () => {
      expect(at("2026-12-15T17:00").ok).toBe(true);
      expect(at("2026-12-15T17:01").ok).toBe(false);
      expect(at("2026-12-15T08:59").ok).toBe(false);
    });

    it("reads the pickup time as café time", () => {
      expect(at("2026-12-15T09:00", cairo("22:00"), plan(hours(everyDay(540, 1020)), { tz: "America/Toronto" })).ok).toBe(true);
    });

    it("accepts a booking with no time, but not while stopped", () => {
      expect(at(undefined).ok).toBe(true);
      expect(at("").ok).toBe(true);
      expect(rule(day, cairo("12:00"), "pickup", { pickup: { from: 0, until: null } }, "2026-12-15T10:00")).toMatchObject({ ok: false, why: "stopped" });
    });

    it("is refused inside a live closed schedule and judged by the hours after it", () => {
      const closed = plan(hours(everyDay(540, 1320)), { o: [0, cairo("20:00"), "2026-12-14T20:00"] });
      expect(at("2026-12-14T15:00", cairo("12:00"), closed).ok).toBe(false);
      expect(at("2026-12-14T21:00", cairo("12:00"), closed).ok).toBe(true);
    });
  });

  describe("daylight saving in Cairo", () => {
    it("spring: the clock jumps from midnight to 1:00 and the grace stays 5 real minutes", () => {
      // Thursday 29 April 2027, hours 18:00 to 1:00: the café closes when the clock jumps.
      const late = plan(hours(everyDay(1080, 60)));
      const jump = Date.parse("2027-04-29T22:00:00Z");
      expect(rule(late, jump - 60000)).toMatchObject({ ok: true, state: { at: 1500 }, last: jump + 5 * 60000 });
      expect(rule(late, jump + 4 * 60000)).toMatchObject({ ok: true, state: { open: false } });
      expect(rule(late, jump + 5 * 60000)).toMatchObject({ ok: false, from: cairo("18:00", "2027-04-30", "+03:00") });
    });

    it("autumn: the 11 PM hour comes twice and the times after it are right", () => {
      // Thursday 28 October 2027, closing 23:30.
      const p = plan(hours(everyDay(540, 1410)));
      expect(rule(p, cairo("23:15", "2027-10-28", "+03:00"))).toMatchObject({ ok: true, state: { at: 1410 } });
      expect(rule(p, cairo("23:45", "2027-10-28", "+03:00"))).toMatchObject({ ok: false, from: cairo("09:00", "2027-10-29") });
      expect(rule(p, cairo("23:15", "2027-10-28"))).toMatchObject({ ok: true, last: cairo("23:35", "2027-10-28") });
      expect(rule(p, cairo("08:00", "2027-10-29")).from).toBe(cairo("09:00", "2027-10-29"));
    });
  });

  it("runs as the page loads it, two classic scripts in turn", () => {
    const context = createContext({ setInterval: () => 0, addEventListener: () => undefined });
    for (const name of ["open-status", "order-times"]) {
      runInContext(readFileSync(new URL(`../../workers/phase1-foundation/public/profile-assets/site/${name}.js`, import.meta.url), "utf8"), context);
    }
    const run = context.SiteOrderRule as typeof siteOrderRule;
    expect(run(day, null, "delivery", cairo("12:00")).last).toBe(cairo("17:05"));
  });
});
