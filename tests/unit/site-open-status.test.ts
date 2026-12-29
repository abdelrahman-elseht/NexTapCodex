import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { openingScheduleData } from "../../workers/phase1-foundation/src/profile-ui/site/opening-schedule";
import { renderSitePage } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import type { BusinessProfileViewModel } from "../../workers/phase1-foundation/src/profile-ui/profile-view-model";

// "Open now" worked out on the guest's phone (open-status.js) from the hours the Worker puts on the hero (opening-schedule.ts).
const script = readFileSync(new URL("../../workers/phase1-foundation/public/profile-assets/site/open-status.js", import.meta.url), "utf8");
type Data = { tz: string; w: Array<[number, number, number]>; x: Array<[string, string, Array<[number, number]>]> };
type State = { open: boolean; at: number | null; wd: number; row: number };
type Api = { state: (data: Data, ms: number) => State; words: (s: State, lang: string) => { status: string; detail: string; line: string } };

function load(document?: unknown): Api {
  const context = createContext({ setInterval: () => 0, dispatchEvent: () => true, Event: class {}, addEventListener: () => undefined, ...(document ? { document } : {}) });
  context.self = context;
  runInContext(script, context);
  return context.SiteOpenStatus as Api;
}

const api = load();
// 2026-12-14 is a Monday; Cairo is UTC+2 in December.
const cairo = (time: string, date = "2026-12-14") => Date.parse(`${date}T${time}:00+02:00`);
const weekdays = (start: number, end: number): Data["w"] => [1, 2, 3, 4, 5].map((day): [number, number, number] => [day, start, end]);
const cafe: Data = { tz: "Africa/Cairo", w: [...weekdays(540, 1020), [6, 600, 840]], x: [] };
const say = (data: Data, ms: number, lang = "en") => api.words(api.state(data, ms), lang);

describe("open-status.js", () => {
  it("says open with the closing time inside the hours", () => {
    expect(say(cafe, cairo("12:00"))).toEqual({ status: "Open now", detail: "until 5:00 PM", line: "Open until 5:00 PM" });
  });

  it("says closed after hours, and when it opens next", () => {
    expect(say(cafe, cairo("18:00"))).toEqual({ status: "Closed now", detail: "opens tomorrow at 9:00 AM", line: "Closed now · opens tomorrow at 9:00 AM" });
    expect(say(cafe, cairo("07:00")).detail).toBe("opens at 9:00 AM");
  });

  it("skips a day off to the next open day", () => {
    expect(say(cafe, cairo("15:00", "2026-12-19")).detail).toBe("opens Monday at 9:00 AM");
  });

  it("lets a special date close the café or change its hours", () => {
    expect(say({ ...cafe, x: [["2026-12-14", "2026-12-14", []]] }, cairo("12:00")).detail).toBe("opens tomorrow at 9:00 AM");
    const short: Data = { ...cafe, x: [["2026-12-14", "2026-12-14", [[600, 720]]]] };
    expect(say(short, cairo("11:00")).detail).toBe("until 12:00 PM");
    expect(say(short, cairo("12:30")).status).toBe("Closed now");
    // a holiday covering several days
    expect(say({ ...cafe, x: [["2026-12-14", "2026-12-16", []]] }, cairo("12:00")).detail).toBe("opens Thursday at 9:00 AM");
  });

  it("keeps a café open past midnight and all day when hours say so", () => {
    const late: Data = { tz: "Africa/Cairo", w: [[1, 1080, 120]], x: [] };
    expect(say(late, cairo("01:00", "2026-12-15")).detail).toBe("until 2:00 AM");
    const always: Data = { tz: "Africa/Cairo", w: [0, 1, 2, 3, 4, 5, 6].map((day): [number, number, number] => [day, 0, 1440]), x: [] };
    expect(say(always, cairo("03:00"))).toEqual({ status: "Open now", detail: "", line: "Open now" });
  });

  it("reads the clock of the café's own time zone", () => {
    const toronto: Data = { tz: "America/Toronto", w: weekdays(540, 1020), x: [] };
    // 2:00 PM in Cairo is 7:00 AM in Toronto
    expect(say(toronto, cairo("14:00")).detail).toBe("opens at 9:00 AM");
  });

  it("speaks Arabic on an Arabic page", () => {
    expect(say(cafe, cairo("12:00"), "ar")).toEqual({ status: "مفتوح الآن", detail: "حتى 5:00 م", line: "مفتوح حتى 5:00 م" });
    expect(say(cafe, cairo("18:00"), "ar").detail).toBe("يفتح غدًا الساعة 9:00 ص");
  });

  it("names the day whose hours count now, for the ring in Opening hours: last night's row while its hours run on past midnight", () => {
    const late: Data = { tz: "Africa/Cairo", w: [[1, 600, 120], [2, 600, 1320]], x: [] };
    expect(api.state(late, cairo("12:00")).row).toBe(1);
    expect(api.state(late, cairo("01:30", "2026-12-15"))).toMatchObject({ open: true, row: 1 });
    expect(api.state(late, cairo("03:00", "2026-12-15"))).toMatchObject({ open: false, row: 2 });
    expect(api.state(late, cairo("12:00", "2026-12-16"))).toMatchObject({ open: false, row: 3 });   // a closed day is still today
  });

  it("paints the hero line and the hours band from data-hours", () => {
    const spans = [{ textContent: "Open now", hidden: false }, { textContent: "", hidden: true }];
    const band = { textContent: "" }, header = { textContent: "" };   // the hours band and the menu page's header
    const always: Data = { tz: "Africa/Cairo", w: [0, 1, 2, 3, 4, 5, 6].map((day): [number, number, number] => [day, 0, 1440]), x: [] };
    const shut: unknown[] = [];
    const hero = { classList: { toggle: (...sent: unknown[]) => shut.push(sent) }, getAttribute: () => JSON.stringify({ ...always, w: always.w.map(([day]) => [day, 0, 0]) }), querySelectorAll: () => spans };
    load({ documentElement: { lang: "en" }, addEventListener: () => undefined,
      querySelector: (selector: string) => (selector === "[data-hours]" ? hero : null),
      querySelectorAll: (selector: string) => (selector === "[data-open-line]" ? [band, header] : []) });
    expect(spans[0]!.textContent).toBe("Open now");
    expect(spans[1]!.hidden).toBe(true);
    expect(shut).toEqual([["is-shut", false]]);   // the dot is green
    expect([band.textContent, header.textContent]).toEqual(["Open now", "Open now"]);
  });
});

describe("opening hours on the page", () => {
  const base = northsideDemoProfile;
  const now = new Date("2026-12-14T10:00:00Z");

  it("ships the week, time zone and coming special dates", () => {
    const data = openingScheduleData({ ...base, openingExceptions: [
      { from: "2026-12-01", to: "2026-12-02", hours: [] },
      { from: "2026-12-25", to: "2026-12-25", hours: [] },
      { from: "2026-12-20", to: "2026-12-20", hours: [{ startMinute: 600, endMinute: 720 }] },
    ] }, now);
    expect(data?.tz).toBe("America/Toronto");
    expect(data?.w).toContainEqual([1, 420, 1080]);
    expect(data?.x).toEqual([["2026-12-20", "2026-12-20", [[600, 720]]], ["2026-12-25", "2026-12-25", []]]);
  });

  const ramadan = { from: "2026-12-14", to: "2027-01-12", hours: [{ startMinute: 1080, endMinute: 120 }] };
  const at = (openingExceptions: NonNullable<BusinessProfileViewModel["openingExceptions"]>, time: string, date: string) => {
    const data = openingScheduleData({ ...base, openingWeek: { timezone: "Africa/Cairo", intervals: [] }, openingExceptions }, now)!;
    return say(data, cairo(time, date));
  };

  it("lets a closed day inside a longer range close that day", () => {
    const dates = [ramadan, { from: "2026-12-20", to: "2026-12-20", hours: [] }];
    expect(at(dates, "20:00", "2026-12-20")).toMatchObject({ status: "Closed now", detail: "opens tomorrow at 6:00 PM" });
    expect(at(dates, "20:00", "2026-12-19").status).toBe("Open now");
    expect(at(dates, "20:00", "2026-12-21").status).toBe("Open now");
  });

  it("takes the entry added last when two cover the same range", () => {
    const day = (startMinute: number) => ({ from: "2026-12-20", to: "2026-12-20", hours: [{ startMinute, endMinute: 1320 }] });
    expect(at([day(600), day(1200)], "12:00", "2026-12-20")).toMatchObject({ status: "Closed now", detail: "opens at 8:00 PM" });
    expect(at([day(1200), { ...day(0), hours: [] }], "21:00", "2026-12-20").status).toBe("Closed now");
  });

  it("lets last night's hours of a range run out on a closed day", () => {
    const dates = [ramadan, { from: "2026-12-20", to: "2026-12-20", hours: [] }];
    expect(at(dates, "01:00", "2026-12-20")).toMatchObject({ status: "Open now", detail: "until 2:00 AM" });
    expect(at(dates, "18:30", "2026-12-20").status).toBe("Closed now");
    expect(at(dates, "01:00", "2026-12-21").status).toBe("Closed now");
  });

  it("keeps 60 special dates, dropping the farthest and not the longest or shortest", () => {
    const iso = (offset: number) => new Date(Date.UTC(2026, 11, 15 + offset)).toISOString().slice(0, 10);
    const day = (offset: number) => ({ from: iso(offset), to: iso(offset), hours: [] });
    const openingExceptions = [day(200), { ...ramadan }, ...Array.from({ length: 59 }, (_, index) => day(index))];
    const x = openingScheduleData({ ...base, openingExceptions }, now)!.x;
    expect(x).toHaveLength(60);
    expect(x.some(([from]) => from === iso(200))).toBe(false);
    expect(x.at(-1)?.slice(0, 2)).toEqual([ramadan.from, ramadan.to]);
  });

  it("reads plain hours rows when no week was saved, in Cairo time", () => {
    const model: BusinessProfileViewModel = { ...base, openingHours: [{ day: "Monday", hours: "09:00–17:00" }, { day: "Sunday", hours: "Closed" }] };
    delete model.openingWeek;
    expect(openingScheduleData(model, now)).toEqual({ tz: "Africa/Cairo", w: [[1, 540, 1020]], x: [] });
    expect(openingScheduleData({ ...model, openingHours: [{ day: "MON — FRI", hours: "7:00 AM — 6:00 PM" }] }, now)).toBeNull();
  });

  it("leaves the owner's own text when an open or closed schedule is live", () => {
    expect(openingScheduleData({ ...base, openOverride: "closed" }, now)).toBeNull();
  });

  it("marks the hero line and the hours band for the script", () => {
    const html = renderSitePage(base);
    expect(html).toMatch(/data-hours="\{&quot;tz&quot;:&quot;America\/Toronto&quot;/);
    expect(html).toContain("data-open-line");
    expect(html).toMatch(/open-status(\.[a-z0-9]+)?\.js/);
  });
});
