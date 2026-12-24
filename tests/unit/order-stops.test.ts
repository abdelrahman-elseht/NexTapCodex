// "Stop orders" times (domain/order-stops.ts): how long each stop lasts on the café's clock, which stops still run, and the
// version file's second line. The routes and the stored rows are tests/integration/phase1-order-stops.test.ts.
import { describe, expect, it } from "vitest";
import { activeStops, stopsAfterResume, stopsAfterStop, stopsLine } from "../../workers/phase1-foundation/src/domain/order-stops";

const at = (iso: string) => Date.parse(iso);
const untilOf = (now: string, duration: "30_minutes" | "today" | "until_on") =>
  stopsAfterStop({}, "delivery", duration, new Date(now), "Africa/Cairo").delivery!.until;

describe("how long a stop lasts", () => {
  it("is 30 minutes, or open until it is turned on again", () => {
    expect(untilOf("2026-12-24T10:00:00Z", "30_minutes")).toBe(at("2026-12-24T10:30:00Z"));
    expect(untilOf("2026-12-24T10:00:00Z", "until_on")).toBeNull();
  });

  it.each([
    ["at 03:00 ends at 04:00 the same morning", "2026-12-24T01:00:00Z", "2026-12-24T02:00:00Z"],
    ["at 05:00 ends at 04:00 the next morning", "2026-12-24T03:00:00Z", "2026-12-25T02:00:00Z"],
    // Cairo's clocks jump from 00:00 to 01:00 on the night of 2026-04-23, and go back from 00:00 to 23:00 on 2026-10-29
    ["on the spring daylight saving night ends at 04:00 summer time", "2026-04-23T20:00:00Z", "2026-04-24T01:00:00Z"],
    ["on the autumn daylight saving night ends at 04:00 winter time", "2026-10-29T19:00:00Z", "2026-10-30T02:00:00Z"],
  ])("rest of today %s", (_name, now, until) => {
    expect(untilOf(now, "today")).toBe(at(until));
  });
});

describe("which stops run", () => {
  const now = new Date("2026-12-24T10:00:00Z");

  it("stops all types, then turns one on", () => {
    const all = stopsAfterStop({}, "all", "until_on", now, "Africa/Cairo");
    expect(all).toEqual({ dine_in: { from: now.getTime(), until: null }, delivery: { from: now.getTime(), until: null }, pickup: { from: now.getTime(), until: null } });
    expect(Object.keys(stopsAfterResume(all, "delivery"))).toEqual(["dine_in", "pickup"]);
    expect(stopsAfterResume(all, "all")).toEqual({});
  });

  it("stops with \"all\" only what the page offers, and turning on \"all\" clears a hidden type too", () => {
    const hidden = stopsAfterStop({}, "delivery", "until_on", now, "Africa/Cairo");
    expect(Object.keys(stopsAfterStop({}, "all", "until_on", now, "Africa/Cairo", ["dine_in", "pickup"]))).toEqual(["dine_in", "pickup"]);
    expect(stopsAfterResume(hidden, "all")).toEqual({});
  });

  it("keeps when a running stop started when it is made longer", () => {
    const first = stopsAfterStop({}, "pickup", "30_minutes", now, "Africa/Cairo");
    const longer = stopsAfterStop(first, "pickup", "until_on", new Date("2026-12-24T10:20:00Z"), "Africa/Cairo");
    expect(longer.pickup).toEqual({ from: now.getTime(), until: null });
  });

  it("drops an ended stop and anything unreadable", () => {
    const stored = JSON.stringify({ delivery: { from: 1, until: now.getTime() }, pickup: { from: 1, until: now.getTime() + 1 },
      dine_in: { from: "x", until: null }, other: { from: 1, until: null } });
    expect(activeStops(stored, now.getTime())).toEqual({ pickup: { from: 1, until: now.getTime() + 1 } });
    expect(activeStops("{not json", now.getTime())).toEqual({});
    expect(stopsLine(stored, now.getTime())).toBe(JSON.stringify({ pickup: { from: 1, until: now.getTime() + 1 } }));
    expect(stopsLine(stored, now.getTime() + 1)).toBe("");
    expect(stopsLine(null, now.getTime())).toBe("");
  });
});
