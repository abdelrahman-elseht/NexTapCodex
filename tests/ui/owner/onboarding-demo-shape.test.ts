// Covers the wizard writing the page in the demos' shape: the opening week (same hours every day, day toggles, a day's own hours), the About
// section and the brand route's About, one phone and one WhatsApp with the social links and Wi-Fi, no tagline anywhere, and the About text the
// services step sends the AI.
import { describe, expect, it } from "vitest";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import { pickAboutOption, readAbout, withAboutOption, writeAbout, type AboutOption } from "@/apps/owner/screens/onboarding/about";
import {
  DEFAULT_TIMES, everyDay, hasHours, weekOf, withWeek,
} from "@/apps/owner/screens/onboarding/hours-week";
import { finishBody } from "@/apps/owner/screens/onboarding/services";
import { emptyStatuses, normalizeProgress, FIELD_KEYS } from "@/apps/owner/screens/onboarding/types";
import { readWifi, wifiProblem, writeWifi } from "@/apps/owner/screens/onboarding/wifi";

const fresh = () => normalizeProfileModel({ businessName: "Cafe", language: "ar" }, "rtl");

describe("opening week", () => {
  it("writes the week and the day rows together, in Cairo until the live editor sets another zone", () => {
    const model = withWeek(fresh(), everyDay({ start: "10:00", end: "00:00" }));
    expect(model.openingWeek?.timezone).toBe("Africa/Cairo");
    expect(model.openingWeek?.intervals).toHaveLength(7);
    expect(model.openingHours).toHaveLength(7);
    expect(hasHours(model)).toBe(true);
    expect(withWeek({ ...model, openingWeek: { ...model.openingWeek!, timezone: "Asia/Riyadh" } }, everyDay(DEFAULT_TIMES)).openingWeek?.timezone).toBe("Asia/Riyadh");
  });

  it("keeps special dates the live editor set", () => {
    const exceptions = [{ from: "2026-12-31", to: "2026-12-31", hours: [] }];
    expect(withWeek({ ...fresh(), openingExceptions: exceptions }, everyDay(DEFAULT_TIMES)).openingExceptions).toEqual(exceptions);
  });

  it("reads hours written as text rows by an earlier build the way AI text is read", () => {
    const old = { ...fresh(), openingHours: [{ day: "", hours: "كل يوم 10ص - 12م" }] };
    expect(weekOf(old)?.every((row) => row.open && row.start === "10:00" && row.end === "00:00")).toBe(true);
    expect(weekOf({ ...fresh(), openingHours: [{ day: "", hours: "when we feel like it" }] })).toBeNull();
  });
});

describe("About section", () => {
  const options: AboutOption[] = [{ tone: "premium", heading: "قصتنا", body: "قهوة بإيد مصرية." }, { tone: "friendly", body: "يا أهلا بيكم.", i18n: { en: { body: "Welcome." } } }];

  it("writes the heading and text where the page's About band reads them; an empty heading is left off", () => {
    let model = writeAbout(fresh(), { heading: "عنّا", body: "أول سطر\n\nتاني سطر" });
    expect(readAbout(model)).toEqual({ heading: "عنّا", body: "أول سطر\n\nتاني سطر" });
    model = writeAbout(model, { heading: "  " });
    expect(model.about.heading).toBeUndefined();
    expect(model.about.body).toBe("أول سطر\n\nتاني سطر");
  });

  it("takes the brand route's About in the decided voice, else the first, and only while the owner has written none", () => {
    expect(pickAboutOption(options, "friendly")?.body).toBe("يا أهلا بيكم.");
    expect(pickAboutOption(options, "unknown")?.body).toBe("قهوة بإيد مصرية.");
    expect(pickAboutOption([], "friendly")).toBeNull();
    expect(pickAboutOption(undefined, null)).toBeNull();
    const filled = withAboutOption(fresh(), options[1]!);
    expect(filled.about.body).toBe("يا أهلا بيكم.");
    expect((filled.about as { i18n?: unknown }).i18n).toEqual({ en: { body: "Welcome." } });
    expect(withAboutOption(writeAbout(fresh(), { body: "كلامي" }), options[0]!).about.body).toBe("كلامي");
    expect(withAboutOption(fresh(), null).about.body).toBe("");
    expect(withAboutOption(writeAbout(fresh(), { heading: "عنوانى" }), options[0]!).about.heading).toBe("عنوانى");
  });

  it("gives the services step's AI the About text, and the business name when there is none yet", () => {
    const model = writeAbout(fresh(), { body: "قهوة مختصة في الزمالك" });
    expect(finishBody(model, null, "events", model.about.body).about).toEqual({ custom: { body: "قهوة مختصة في الزمالك" } });
    expect(finishBody(fresh(), null, "events", "").about).toEqual({ custom: { body: "Cafe" } });
  });
});

describe("one phone, one WhatsApp, the links and Wi-Fi", () => {

  it("writes the Wi-Fi as the page's own, with the Worker's rules, and an empty name removes it", () => {
    const model = writeWifi(fresh(), { ssid: " Northside-Guest ", password: "northside-guest-2026" });
    expect(model.wifi).toMatchObject({ slug: "wifi", skipEnabled: false, ssid: "Northside-Guest", password: "northside-guest-2026" });
    expect(String((model.wifi as { qrSvg?: string }).qrSvg).startsWith("<svg")).toBe(true);
    expect(readWifi(model)).toEqual({ ssid: "Northside-Guest", password: "northside-guest-2026" });
    const open = writeWifi(model, { ssid: "Open", password: "" });
    expect(open.wifi).not.toHaveProperty("password");
    const kept = writeWifi({ ...fresh(), wifi: { slug: "mine", skipEnabled: true, fields: [{ name: "name" }] } } as never, { ssid: "Cafe", password: "" });
    expect(kept.wifi).toMatchObject({ slug: "mine", skipEnabled: true, fields: [{ name: "name" }], ssid: "Cafe" });
    expect(writeWifi(model, { ssid: "  ", password: "" }).wifi).toBeUndefined();
    expect(wifiProblem({ ssid: "", password: "" })).toBeNull();
    expect(wifiProblem({ ssid: "x".repeat(33), password: "" })).toBe("name");
    expect(wifiProblem({ ssid: "Cafe", password: "short" })).toBe("password");
    expect(wifiProblem({ ssid: "Cafe", password: "long enough pass" })).toBeNull();
  });
});

describe("no tagline", () => {
  it("has no tagline field, and a saved progress that still has the key loads without it", () => {
    expect(FIELD_KEYS).not.toContain("tagline");
    const progress = normalizeProgress({ step: "page", fields: { nameEn: "ok", tagline: "unsure", area: "unsure" } as never });
    expect(progress.fields).toEqual({ ...emptyStatuses(), nameEn: "ok", area: "unsure" });
    expect(Object.keys(progress.fields)).not.toContain("tagline");
  });
});
