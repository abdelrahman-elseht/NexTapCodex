// Covers how the wizard's fields live in the profile-view draft (read, write, status after an edit), the AI reading,
// and clearing red fields before a publish without them. The phone and the main WhatsApp number are two fields; the page's Book now
// button follows the main WhatsApp number, so there is no booking choice to store.
import { describe, expect, it } from "vitest";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import {
  allRedKeys, applyReading, clearRedFields, contactMinimumMet, QUICK_FIELDS, readField, statusAfterEdit, statusOf, withStatus, writeField,
} from "@/apps/owner/screens/onboarding/fields";
import { emptyStatuses, type ProfileReading } from "@/apps/owner/screens/onboarding/types";
import { templateIdsOf } from "@/apps/owner/screens/onboarding/use-onboarding";

const fresh = () => normalizeProfileModel({}, "ltr");
const reading = (fields: ProfileReading["fields"]): ProfileReading => ({ fields, logoCandidate: null, coverCandidate: null });

describe("wizard fields in the draft", () => {
  it("a fresh page becomes an Arabic-first bilingual page, and both names are kept", () => {
    let model = writeField(fresh(), "nameAr", "جريفين كافيه");
    model = writeField(model, "nameEn", "Griffin Café");
    expect(model).toMatchObject({ language: "ar", direction: "rtl", guestLanguage: "ar", languageSwitch: true, businessName: "جريفين كافيه", brandName: "جريفين كافيه" });
    expect(readField(model, "nameAr")).toBe("جريفين كافيه");
    expect(readField(model, "nameEn")).toBe("Griffin Café");
    expect((model.i18n as { en: { businessName: string } }).en.businessName).toBe("Griffin Café");
  });

  it("one typed name is enough to publish: the page name falls back to the other language", () => {
    const model = writeField(fresh(), "nameEn", "Griffin Café");
    expect(model.businessName).toBe("Griffin Café");
    expect(contactMinimumMet(writeField(model, "phone", "01000000000"))).toBe(true);
  });

  it("an existing English page keeps its language and gets the Arabic name beside it", () => {
    const model = writeField(normalizeProfileModel({ businessName: "Cafe", language: "en" }, "ltr"), "nameAr", "كافيه");
    expect(model.language).toBe("en");
    expect(model.businessName).toBe("Cafe");
    expect(readField(model, "nameAr")).toBe("كافيه");
    expect(readField(model, "nameEn")).toBe("Cafe");
  });

  it("writes the area, number, hours and address where the page shows them, and never touches the About heading", () => {
    let model = writeField(fresh(), "area", "الزمالك");
    model = writeField(model, "phone", "01000000000");
    model = writeField(model, "hours", "كل يوم ٨ص – ١٢م");
    model = writeField(model, "address", "١ شارع النيل");
    expect(model.about.heading).toBe("");
    expect(model.location).toBe("الزمالك");
    expect(model.contact.phone).toBe("01000000000");
    expect(readField(writeField(model, "whatsapp", "01011111111"), "whatsapp")).toBe("01011111111");
    expect(writeField(model, "whatsapp", "01011111111").contact.phone).toBe("01000000000");
    // hours become the week the page works "Open now" out from, with a row per day
    expect(model.openingWeek?.intervals).toHaveLength(7);
    expect(model.openingWeek?.intervals[0]).toMatchObject({ startMinute: 480, endMinute: 0, allDay: false });
    expect(model.openingHours).toHaveLength(7);
    expect(model.openingHours[0]).toEqual({ day: "الاثنين", hours: "08:00–00:00" });
    expect(writeField(model, "hours", "text it cannot read").openingWeek).toEqual(model.openingWeek);
    const cleared = writeField(model, "hours", "");
    expect(cleared.openingHours).toEqual([]);
    expect(cleared.openingWeek).toBeUndefined();
    expect(model.actions.directions).toContain("https://www.google.com/maps/search/?api=1&query=");
    expect(readField(model, "address")).toBe("١ شارع النيل");
    expect(readField(writeField(model, "address", "https://maps.app.goo.gl/x"), "address")).toBe("https://maps.app.goo.gl/x");
    expect(readField(writeField(model, "address", ""), "address")).toBe("");
  });

  it("an empty status reads blank whatever the page holds", () => {
    expect(readField(writeField(fresh(), "area", "الزمالك"), "area", "empty")).toBe("");
  });

  it("typing makes an empty field ok, keeps a red one red, and clearing makes it empty", () => {
    expect(statusAfterEdit("empty", "x")).toBe("ok");
    expect(statusAfterEdit("unsure", "x")).toBe("unsure");
    expect(statusAfterEdit("ok", "x")).toBe("ok");
    expect(statusAfterEdit("unsure", "  ")).toBe("empty");
  });

  it("the phone and the main WhatsApp number are separate fields with their own status", () => {
    const fields = withStatus(emptyStatuses(), "phone", "unsure");
    expect(fields).toMatchObject({ phone: "unsure", whatsapp: "empty" });
    expect(statusOf(fields, "phone")).toBe("unsure");
    expect(statusOf(fields, "whatsapp")).toBe("empty");
    expect(QUICK_FIELDS).toEqual(["phone", "whatsapp", "address"]);
  });
});

describe("AI reading", () => {
  it("fills empty fields, keeps the owner's own, and always leaves the number red", () => {
    const owner = writeField(fresh(), "nameAr", "اسمي");
    const fields = withStatus(emptyStatuses(), "nameAr", "ok");
    const outcome = applyReading(owner, fields, reading({
      nameAr: { value: "من الصور", status: "ok", source: { imageIndex: 0 } },
      nameEn: { value: "Griffin", status: "ok", source: { imageIndex: 0 } },
      area: { value: "الزمالك", status: "unsure", source: null },
      whatsapp: { value: "01012345678", status: "ok", source: { imageIndex: 1 } },
      hours: { value: "من 10 الصبح لـ 2 بالليل", status: "ok", source: null },
    }));
    expect(readField(outcome.model, "nameAr")).toBe("اسمي");
    expect(outcome.fields).toMatchObject({ nameAr: "ok", nameEn: "ok", area: "unsure", phone: "unsure", whatsapp: "unsure", hours: "unsure", address: "empty" });
    // the read hours become the week, red until the owner confirms them
    expect(outcome.model.openingWeek?.intervals[0]).toMatchObject({ startMinute: 600, endMinute: 120 });
    expect(outcome.hoursHint).toBe("");
    expect(outcome.model.contact.whatsapp).toBe("01012345678");
  });

  it("hours text it cannot read is a hint: the week stays empty and the field stays empty", () => {
    const outcome = applyReading(fresh(), emptyStatuses(), reading({ hours: { value: "open late on match days", status: "ok", source: null } }));
    expect(outcome.hoursHint).toBe("open late on match days");
    expect(outcome.fields.hours).toBe("empty");
    expect(outcome.model.openingWeek).toBeUndefined();
    expect(outcome.model.openingHours).toEqual([]);
  });

  it("clears every red field's value and status, and leaves the confirmed ones", () => {
    const outcome = applyReading(fresh(), emptyStatuses(), reading({
      nameAr: { value: "كافيه", status: "ok", source: null }, area: { value: "الزمالك", status: "unsure", source: null }, phone: { value: "010", status: "ok", source: null },
      hours: { value: "10 AM - 12 AM", status: "ok", source: null },
    }));
    // a number printed once fills both boxes, each red until confirmed
    expect(allRedKeys(outcome.fields)).toEqual(["area", "hours", "phone", "whatsapp"]);
    const cleared = clearRedFields(outcome.model, outcome.fields);
    expect(allRedKeys(cleared.fields)).toEqual([]);
    expect(cleared.fields).toMatchObject({ area: "empty", hours: "empty", phone: "empty", whatsapp: "empty", nameAr: "ok" });
    expect(cleared.model.location).toBe("");
    expect(cleared.model.openingWeek).toBeUndefined();
    expect(cleared.model.contact).toMatchObject({ phone: "", whatsapp: "" });
    expect(cleared.model.businessName).toBe("كافيه");
    expect(contactMinimumMet(cleared.model)).toBe(false);
  });

  it("orders template suggestions closest first, at most three", () => {
    expect(templateIdsOf({ templateIds: ["a", "b", "c", "d"], templateChoice: { source: "colour", closest: "c", candidates: [], chooseAnother: true } })).toEqual(["c", "a", "b"]);
    expect(templateIdsOf({ templateIds: [] })).toEqual([]);
  });
});
