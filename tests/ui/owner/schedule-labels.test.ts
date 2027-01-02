import { describe, expect, it } from "vitest";
import { plannedFact } from "@/apps/owner/screens/home/texts";
import { announcementOverlap, announcementText, offerRowWords, scheduleIsClosed, scheduleKindLabel, scheduleSaveProblem, scheduleStateLabel, scheduleWhenLabel } from "@/apps/owner/schedule-labels";

describe("owner schedule wording", () => {
  it("names types and states in plain words in both languages", () => {
    expect(scheduleKindLabel("weekly_hours", "en")).toBe("Weekly hours");
    expect(scheduleKindLabel("announcement", "ar")).toBe("إعلان");
    expect(scheduleStateLabel("active", "en")).toBe("Live");
    expect(scheduleStateLabel("cancelled", "ar")).toBe("ملغى");
    // Running but not on the live page (never published, or waiting for the page's Publish) is not called Live.
    expect(scheduleStateLabel("active", "en", false)).toBe("Waiting for Publish");
    expect(scheduleStateLabel("active", "ar", false)).toBe("في انتظار النشر");
    expect(scheduleStateLabel("active", "en", true)).toBe("Live");
    expect(scheduleStateLabel("scheduled", "en", false)).toBe("Scheduled");
  });

  it("treats cancelled and ended schedules as closed, so they offer no Edit", () => {
    expect(scheduleIsClosed("cancelled")).toBe(true);
    expect(scheduleIsClosed("completed")).toBe(true);
    expect(scheduleIsClosed("draft")).toBe(false);
    expect(scheduleIsClosed("active")).toBe(false);
  });

  it("describes when a schedule applies instead of a revision number", () => {
    expect(scheduleWhenLabel({ kind: "weekly_hours", timezone: "UTC", startsAtUtc: null, endsAtUtc: null }, "en")).toBe("Every week");
    expect(scheduleWhenLabel({ kind: "announcement", timezone: "UTC", startsAtUtc: null, endsAtUtc: null }, "en")).toBe("No end date");
    const range = scheduleWhenLabel({ kind: "availability_override", timezone: "Africa/Cairo",
      startsAtUtc: "2026-12-24T08:00:00.000Z", endsAtUtc: "2026-12-25T20:00:00.000Z" }, "en");
    expect(range).toBe("24 Dec, 10:00 AM – 25 Dec, 10:00 PM");
    expect(range).not.toMatch(/\br\d|T08/);
  });

  it("stops an override or offer with no dates, and an announcement with no text", () => {
    expect(scheduleSaveProblem({ kind: "availability_override", startsAtUtc: "", endsAtUtc: "", draft: { state: "closed" } }, "en"))
      .toBe("Enter a start and an end first.");
    expect(scheduleSaveProblem({ kind: "offer", startsAtUtc: "2026-12-24T08:00:00Z", endsAtUtc: "", draft: {} }, "ar")).not.toBe("");
    expect(scheduleSaveProblem({ kind: "announcement", startsAtUtc: "", endsAtUtc: "", draft: { message: { en: " ", ar: "" } } }, "en"))
      .toBe("Write the announcement text first.");
    expect(scheduleSaveProblem({ kind: "announcement", startsAtUtc: "2026-12-24T08:00:00Z", endsAtUtc: "", draft: { message: { en: "Hi", ar: "" } } }, "en"))
      .toBe("Enter both a start and an end, or leave both empty.");
    expect(scheduleSaveProblem({ kind: "announcement", startsAtUtc: "", endsAtUtc: "", draft: { message: { en: "", ar: "مرحبا" } } }, "en")).toBe("");
    expect(scheduleSaveProblem({ kind: "weekly_hours", startsAtUtc: "", endsAtUtc: "", draft: [] }, "en")).toBe("");
  });

  it("warns when an announcement runs at the same time as another scheduled or live one (job 7)", () => {
    const notice = (id: string, state: string, startsAtUtc: string | null, endsAtUtc: string | null, en = "Eid hours", ar = "مواعيد العيد") =>
      ({ id, kind: "announcement" as const, state, startsAtUtc, endsAtUtc, draft: { message: { en, ar } } });
    const items = [notice("eid", "scheduled", "2027-01-10T08:00:00Z", "2027-01-12T20:00:00Z"),
      notice("old", "cancelled", "2027-01-01T00:00:00Z", "2027-02-01T00:00:00Z", "Cancelled one")];
    expect(announcementOverlap(items, { startsAtUtc: "2027-01-11T00:00:00Z", endsAtUtc: "2027-01-13T00:00:00Z" }, "en"))
      .toBe("This overlaps “Eid hours”. Your page shows one announcement, so while both run, guests see the one that starts later.");
    expect(announcementOverlap(items, { startsAtUtc: "2027-01-11T00:00:00Z", endsAtUtc: "2027-01-13T00:00:00Z" }, "ar"))
      .toBe("يتداخل هذا مع إعلان «مواعيد العيد». تعرض صفحتك إعلانًا واحدًا فقط، وأثناء عملهما معًا يظهر الذي يبدأ لاحقًا.");
    // touching ends, the announcement itself and a cancelled one are not overlaps
    expect(announcementOverlap(items, { startsAtUtc: "2027-01-12T20:00:00Z", endsAtUtc: "2027-01-14T00:00:00Z" }, "en")).toBe("");
    expect(announcementOverlap(items, { id: "eid", startsAtUtc: "2027-01-11T00:00:00Z", endsAtUtc: "2027-01-13T00:00:00Z" }, "en")).toBe("");
    // no dates runs the whole time, on either side
    expect(announcementOverlap(items, { startsAtUtc: "", endsAtUtc: "" }, "en")).toContain("Eid hours");
    expect(announcementOverlap([notice("always", "active", null, null, "A very long announcement that keeps going on and on and on")],
      { startsAtUtc: "2030-01-01T00:00:00Z", endsAtUtc: "2030-01-02T00:00:00Z" }, "en")).toContain("“A very long announcement that keeps goi…”");
  });
});

describe("what tells planned offers apart", () => {
  const products = [
    { id: "esp", title: { en: "Espresso", ar: "إسبريسو" } },
    { id: "cro", title: { en: "Butter croissant", ar: "كرواسون بالزبدة" } },
    { id: "bun", title: { en: "Cardamom bun" } },
  ];
  const percent = { type: "percent", value: 10 };

  it("names the items and what is taken off, in the owner's language", () => {
    expect(offerRowWords({ productIds: ["esp"], discount: percent }, products, "en")).toEqual({ name: "Espresso", value: "10% off" });
    expect(offerRowWords({ productIds: ["cro"], discount: percent }, products, "ar")).toEqual({ name: "كرواسون بالزبدة", value: "خصم 10%" });
    expect(offerRowWords({ productIds: ["esp", "cro", "bun"], discount: { type: "fixed", value: 1000 } }, products, "en"))
      .toEqual({ name: "Espresso, Butter croissant and 1 more", value: "10.00 EGP off" });
    expect(offerRowWords({ productIds: ["bun"], discount: percent }, products, "ar").name).toBe("Cardamom bun");
  });

  it("uses the offer's own name when it has one", () => {
    const bundle = { productIds: ["esp", "cro"], discount: { type: "price", value: 9900 }, title: "Morning pair", titleAr: "فطار الصباح" };
    expect(offerRowWords(bundle, products, "en")).toEqual({ name: "Morning pair", value: "Bundle price 99.00 EGP" });
    expect(offerRowWords(bundle, products, "ar")).toEqual({ name: "فطار الصباح", value: "مجموعة بسعر 99.00 ج.م" });
    expect(offerRowWords({ productIds: ["esp"], discount: { type: "price", value: 3500 } }, products, "en").value).toBe("New price 35.00 EGP");
  });

  it("says nothing it does not know", () => {
    expect(offerRowWords({ productIds: ["gone"], discount: percent }, products, "en").name).toBe("");
    expect(offerRowWords({ productIds: ["esp"], discount: percent }, [], "en").name).toBe("");
    expect(offerRowWords(null, products, "en")).toEqual({ name: "", value: "" });
  });
});

describe("planned changes in short", () => {
  it("shows an announcement in the screen's language, else in the other", () => {
    expect(announcementText({ message: { en: " Live music ", ar: "موسيقى" } }, "en")).toBe("Live music");
    expect(announcementText({ message: { en: "Live music", ar: " " } }, "ar")).toBe("Live music");
    expect(announcementText(null, "en")).toBe("");
  });

  it("names what Home counts in Arabic, so the number never reads as days", () => {
    const on = (count: number, day = "2027-01-08") => plannedFact({ count, day, today: "2027-01-02" } as Parameters<typeof plannedFact>[0], "ar");
    expect([1, 2, 3, 11].map((count) => on(count))).toEqual(["تغيير واحد في 8 يناير", "تغييران في 8 يناير", "3 تغييرات في 8 يناير", "11 تغييرًا في 8 يناير"]);
    expect([on(1, "2027-01-02"), on(2, "2027-01-03")]).toEqual(["تغيير واحد اليوم", "تغييران غدًا"]);
  });
});
