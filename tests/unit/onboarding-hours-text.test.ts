// Covers the deterministic reader of AI-read opening hours text: common English and Arabic shapes become the editor's seven rows (Monday first),
// past-midnight closing, Arabic-Indic digits, day ranges and per-day overrides, and anything uncertain is null (shown as a hint, never guessed).
import { describe, expect, it } from "vitest";
import { normalizeHoursText, parseHoursText } from "@/apps/owner/screens/onboarding/hours-text";

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
type Day = (typeof DAYS)[number];
/** The parsed week as { day: "10:00-00:00" | "closed" }. */
const summary = (text: string): Record<Day, string> | null => {
  const rows = parseHoursText(text);
  return rows ? (Object.fromEntries(rows.map((row, index) => [DAYS[index]!, row.open ? `${row.start}-${row.end}` : "closed"])) as Record<Day, string>) : null;
};
const daily = (hours: string): Record<Day, string> => ({ mon: hours, tue: hours, wed: hours, thu: hours, fri: hours, sat: hours, sun: hours });

describe("AI-read opening hours text", () => {
  it("reads the same hours every day when no days are named", () => {
    expect(summary("10 AM - 12 AM")).toEqual(daily("10:00-00:00"));
    expect(summary("9am-5pm")).toEqual(daily("09:00-17:00"));
    expect(summary("9:30 AM to 11:45 PM")).toEqual(daily("09:30-23:45"));
    expect(summary("Open from 8 a.m. until 4 p.m.")).toEqual(daily("08:00-16:00"));
    expect(summary("daily 10AM-12AM")).toEqual(daily("10:00-00:00"));
    expect(summary("10:00-23:00 every day")).toEqual(daily("10:00-23:00"));
    expect(summary("10 AM - 12 AM Daily")).toEqual(daily("10:00-00:00"));
  });

  it("reads Arabic marks and words", () => {
    expect(summary("10ص - 12م")).toEqual(daily("10:00-00:00"));
    expect(summary("من 10 الصبح لـ 2 بالليل")).toEqual(daily("10:00-02:00"));
    expect(summary("من 9 صباحا إلى 11 مساء")).toEqual(daily("09:00-23:00"));
    expect(summary("يوميا من 12 الضهر لحد 10 بالليل")).toEqual(daily("12:00-22:00"));
    expect(summary("كل يوم ١٠ ص - ١٢ م")).toEqual(daily("10:00-00:00"));
    expect(summary("من ٩ الصبح الى ١١ بالليل")).toEqual(daily("09:00-23:00"));
  });

  it("reads Arabic-Indic digits in 24-hour times", () => {
    expect(summary("١٠:٠٠ - ٢٣:٠٠")).toEqual(daily("10:00-23:00"));
    expect(summary("08:00 - 02:00")).toEqual(daily("08:00-02:00"));
  });

  it("closes after midnight when the closing time is at or before the opening time", () => {
    expect(summary("6 PM - 2 AM")).toEqual(daily("18:00-02:00"));
    expect(summary("10 AM - 12 AM")?.sat).toBe("10:00-00:00");
    expect(summary("10 - 2 بالليل")).toEqual(daily("22:00-02:00"));
  });

  it("gives a bare closing time the reading that follows the opening time", () => {
    expect(summary("10 AM - 2")).toEqual(daily("10:00-14:00"));
    expect(summary("9 - 5 PM")).toEqual(daily("09:00-17:00"));
    expect(summary("10 - 12 AM")).toEqual(daily("10:00-00:00"));
  });

  it("reads day ranges, wrapping past Saturday, and the days left out are closed", () => {
    expect(summary("Sat-Thu 10 AM - 12 AM")).toEqual({ ...daily("10:00-00:00"), fri: "closed" });
    expect(summary("Mon - Fri: 9am-5pm")).toEqual({ ...daily("09:00-17:00"), sat: "closed", sun: "closed" });
    expect(summary("السبت - الخميس 10ص - 12م")).toEqual({ ...daily("10:00-00:00"), fri: "closed" });
    expect(summary("من السبت للخميس من 10 الصبح لـ 2 بالليل")).toEqual({ ...daily("10:00-02:00"), fri: "closed" });
    expect(summary("10 AM - 12 AM Sat-Thu")).toEqual({ ...daily("10:00-00:00"), fri: "closed" });
    expect(summary("Sunday 10-6pm")?.sun).toBe("10:00-18:00");
  });

  it("reads separate hours for some days, and closed days", () => {
    expect(summary("Sat-Thu 10AM-12AM, Fri 2PM-12AM")).toEqual({ ...daily("10:00-00:00"), fri: "14:00-00:00" });
    expect(summary("Daily 10AM-12AM, Fri 2PM-12AM")).toEqual({ ...daily("10:00-00:00"), fri: "14:00-00:00" });
    expect(summary("Sat-Thu 9am-5pm; Fri closed")).toEqual({ ...daily("09:00-17:00"), fri: "closed" });
    expect(summary("10 AM - 12 AM, Fri closed")).toEqual({ ...daily("10:00-00:00"), fri: "closed" });
    expect(summary("Mon, Wed 9-5pm")).toEqual({ ...daily("closed"), mon: "09:00-17:00", wed: "09:00-17:00" });
  });

  it("reads 24 hours as the same time twice", () => {
    expect(summary("24 hours")).toEqual(daily("00:00-00:00"));
    expect(summary("Sat-Thu 24/7")?.fri).toBe("closed");
    expect(summary("مفتوح ٢٤ ساعة")).toEqual(daily("00:00-00:00"));
  });

  it("reads an Arabic 12 in the evening that closes within hours of opening as midnight, and an English one literally", () => {
    expect(summary("10ص - 12م")?.mon).toBe("10:00-00:00");
    expect(summary("8 صباحا - 12 مساء")?.mon).toBe("08:00-00:00");
    expect(summary("10 AM - 12 PM")?.mon).toBe("10:00-12:00");
    expect(summary("9ص - 12 الظهر")?.mon).toBe("09:00-12:00");
    expect(summary("6ص - 12م")?.mon).toBe("06:00-12:00");
  });

  it("is null for anything it is not sure of", () => {
    for (const text of ["", "   ", "open late", "9-5", "10 - 12", "every Tuesday after the football", "10 AM - 25 PM", "Fri closed", "Sat", "10 AM - 6 PM Mon-Fri, Sat call us",
      "10:61 AM - 2 PM", "13 PM - 2 AM", "Sat-Thu 10 AM - 12 AM and Friday"]) {
      expect(parseHoursText(text), text).toBeNull();
    }
  });

  it("makes rows the live editor's mapping accepts", () => {
    const rows = parseHoursText("Sat-Thu 10 AM - 12 AM")!;
    expect(rows).toHaveLength(7);
    expect(rows[4]).toMatchObject({ open: false });
    expect(rows[0]).toEqual({ open: true, start: "10:00", end: "00:00" });
  });

  it("normalizes digits, vowel marks and letter variants", () => {
    expect(normalizeHoursText("١٠:٣٠ مساءً الأحد الى ة")).toBe("10:30 مساء الاحد الي ه");
    expect(normalizeHoursText("9 A.M. - 5 P.M.")).toBe("9 am - 5 pm");
  });
});
