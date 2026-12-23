// Covers the wizard writing the page in the demos' shape: the opening week (same hours every day, day toggles, a day's own hours), the About
// section and the brand route's About, one phone and one WhatsApp with the social links and Wi-Fi, no tagline anywhere, and the About text the
// services step sends the AI.
import { describe, expect, it } from "vitest";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import { pickAboutOption, readAbout, withAboutOption, writeAbout, type AboutOption } from "@/apps/owner/screens/onboarding/about";
import {
  clearHours, DEFAULT_TIMES, emptyWeek, everyDay, hasHours, hasOwnHours, mainTimes, weekOf, withDayOpen, withDayTimes, withMainTimes, withWeek,
} from "@/apps/owner/screens/onboarding/hours-week";
import { handleOf, readExtras, writeExtras, writeQuick, readQuick } from "@/apps/owner/screens/onboarding/quick-actions";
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

  it("toggles days with the main hours, gives a day its own hours, and moves only the days that follow the main hours", () => {
    let rows = withDayOpen(emptyWeek(), 5, true, { start: "10:00", end: "00:00" });
    rows = withDayOpen(rows, 6, true, { start: "10:00", end: "00:00" });
    rows = withDayOpen(rows, 4, true, { start: "10:00", end: "00:00" });
    expect(rows.filter((row) => row.open)).toHaveLength(3);
    rows = withDayTimes(rows, 4, { start: "14:00" });
    expect(hasOwnHours(rows)).toBe(true);
    expect(mainTimes(rows)).toEqual({ start: "10:00", end: "00:00" });
    rows = withMainTimes(rows, mainTimes(rows), { start: "11:00", end: "01:00" });
    expect(rows[5]).toEqual({ open: true, start: "11:00", end: "01:00" });
    expect(rows[4]).toEqual({ open: true, start: "14:00", end: "00:00" });
    expect(withDayOpen(rows, 5, false, DEFAULT_TIMES)[5]).toMatchObject({ open: false });
    const model = withWeek(fresh(), rows);
    expect(weekOf(model)).toEqual(rows.map((row) => (row.open ? row : { ...row, start: "09:00", end: "17:00" })));
  });

  it("a week with no open day is no hours at all", () => {
    const model = withWeek(withWeek(fresh(), everyDay(DEFAULT_TIMES)), emptyWeek());
    expect(hasHours(model)).toBe(false);
    expect(model.openingWeek).toBeUndefined();
    expect(weekOf(model)).toBeNull();
    expect(clearHours(withWeek(fresh(), everyDay(DEFAULT_TIMES))).openingHours).toEqual([]);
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
  it("writes the phone and WhatsApp as the page's two buttons and no extra number tiles", () => {
    const model = writeQuick(fresh(), { phone: "01000000000", whatsapp: "01011111111", instapay: [], vodafone: "", links: [] });
    expect(model.contact).toMatchObject({ phone: "01000000000", whatsapp: "01011111111" });
    expect(model.socialLinks).toEqual([]);
    expect(Object.keys(readQuick(model)).sort()).toEqual(["instapay", "links", "phone", "vodafone", "whatsapp"]);
    expect(Object.keys(readExtras(model)).sort()).toEqual(["instapay", "links", "vodafone"]);
  });

  it("keeps the phone and WhatsApp typed meanwhile, and the number tiles already on the page", () => {
    const base = normalizeProfileModel({ businessName: "Cafe", contact: { phone: "01000000000", whatsapp: "01011111111" }, socialLinks: [
      { label: "Phone", href: "tel:+20233333333", handle: "02 3333 3333" }, { label: "WhatsApp", href: "https://wa.me/201022222222" }, { label: "Instagram", href: "https://www.instagram.com/old/" }] }, "ltr");
    const next = writeExtras(base, { instapay: [], vodafone: "01004060919", links: ["https://www.tiktok.com/@cafe"] });
    expect(next.contact).toMatchObject({ phone: "01000000000", whatsapp: "01011111111" });
    expect(next.socialLinks.map((link) => link.href)).toEqual(["tel:+20233333333", "https://wa.me/201022222222", "https://www.tiktok.com/@cafe"]);
    expect(next.vodafoneCash).toEqual({ number: "01004060919" });
    expect(next.payments.map((payment) => payment.alt)).toEqual(["Vodafone Cash"]);
  });

  it("makes Instagram, TikTok and Facebook tiles with their icon and name like the demo's", () => {
    const next = writeExtras(fresh(), { instapay: ["https://ipn.eg/S/cafe"], vodafone: "", links: ["instagram.com/northside/", "https://www.tiktok.com/@northsidecoffee", "https://www.facebook.com/northsidecoffee", "https://cafe.example"] });
    expect(next.socialLinks).toEqual([
      { label: "InstaPay", href: "https://ipn.eg/S/cafe", icon: "/profile-assets/site/assets/icon-instapay.svg" },
      { label: "Instagram", href: "https://instagram.com/northside/", icon: "/profile-assets/site/assets/icon-instagram.svg", handle: "@northside" },
      { label: "TikTok", href: "https://www.tiktok.com/@northsidecoffee", icon: "/profile-assets/site/assets/icon-tiktok.svg", handle: "@northsidecoffee" },
      { label: "Facebook", href: "https://www.facebook.com/northsidecoffee", icon: "/profile-assets/site/assets/icon-facebook.svg", handle: "northsidecoffee" },
      { href: "https://cafe.example", label: "cafe.example" },
    ]);
    expect(handleOf("https://www.instagram.com/p/abc/")).toBe("");
    expect(handleOf("not a link")).toBe("");
  });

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
