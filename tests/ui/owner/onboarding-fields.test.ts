// Covers how the wizard's fields live in the profile-view draft (read, write, status after an edit), the AI reading,
// clearing red fields before a publish without them, and the booking choice.
import { describe, expect, it } from "vitest";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import {
  allRedKeys, applyReading, clearRedFields, contactMinimumMet, readBookingWay, readField, statusAfterEdit, statusOf, withStatus, writeBookingWay, writeField,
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

  it("writes the tagline, area, number, hours and address where the page shows them", () => {
    let model = writeField(fresh(), "tagline", "قهوة مختصة");
    model = writeField(model, "area", "الزمالك");
    model = writeField(model, "phone", "01000000000");
    model = writeField(model, "hours", "كل يوم ٨ص – ١٢م");
    model = writeField(model, "address", "١ شارع النيل");
    expect(model.about.heading).toBe("قهوة مختصة");
    expect(model.location).toBe("الزمالك");
    expect(model.contact).toMatchObject({ phone: "01000000000", whatsapp: "01000000000" });
    expect(model.openingHours).toEqual([{ day: "", hours: "كل يوم ٨ص – ١٢م" }]);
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

  it("the number box carries phone and WhatsApp together", () => {
    const fields = withStatus(emptyStatuses(), "phone", "unsure");
    expect(fields).toMatchObject({ phone: "unsure", whatsapp: "unsure" });
    expect(statusOf(fields, "phone")).toBe("unsure");
  });
});

describe("AI reading", () => {
  it("fills empty fields, keeps the owner's own, and always leaves the number red", () => {
    const owner = writeField(fresh(), "nameAr", "اسمي");
    const fields = withStatus(emptyStatuses(), "nameAr", "ok");
    const outcome = applyReading(owner, fields, reading({
      nameAr: { value: "من الصور", status: "ok", source: { imageIndex: 0 } },
      nameEn: { value: "Griffin", status: "ok", source: { imageIndex: 0 } },
      tagline: { value: "قهوة", status: "unsure", source: null },
      whatsapp: { value: "01012345678", status: "ok", source: { imageIndex: 1 } },
      hours: { value: "كل يوم", status: "unsure", source: null },
    }));
    expect(readField(outcome.model, "nameAr")).toBe("اسمي");
    expect(outcome.fields).toMatchObject({ nameAr: "ok", nameEn: "ok", tagline: "unsure", phone: "unsure", whatsapp: "unsure", hours: "unsure", area: "empty", address: "empty" });
    expect(outcome.model.contact.whatsapp).toBe("01012345678");
  });

  it("clears every red field's value and status, and leaves the confirmed ones", () => {
    const outcome = applyReading(fresh(), emptyStatuses(), reading({
      nameAr: { value: "كافيه", status: "ok", source: null }, tagline: { value: "قهوة", status: "unsure", source: null }, phone: { value: "010", status: "ok", source: null },
    }));
    expect(allRedKeys(outcome.fields)).toEqual(["tagline", "phone"]);
    const cleared = clearRedFields(outcome.model, outcome.fields);
    expect(allRedKeys(cleared.fields)).toEqual([]);
    expect(cleared.fields).toMatchObject({ tagline: "empty", phone: "empty", whatsapp: "empty", nameAr: "ok" });
    expect(cleared.model.about.heading).toBe("");
    expect(cleared.model.contact).toMatchObject({ phone: "", whatsapp: "" });
    expect(cleared.model.businessName).toBe("كافيه");
    expect(contactMinimumMet(cleared.model)).toBe(false);
  });

  it("orders template suggestions closest first, at most three", () => {
    expect(templateIdsOf({ templateIds: ["a", "b", "c", "d"], templateChoice: { source: "colour", closest: "c", candidates: [], chooseAnother: true } })).toEqual(["c", "a", "b"]);
    expect(templateIdsOf({ templateIds: [] })).toEqual([]);
  });
});

describe("how customers book", () => {
  it("maps WhatsApp, call and no booking to the page's Book now button", () => {
    const model = fresh();
    expect(readBookingWay(model)).toBe("whatsapp");
    expect(writeBookingWay(model, "call", null).bookNow).toEqual({ to: "call" });
    expect(readBookingWay(writeBookingWay(model, "call", null))).toBe("call");
    expect(writeBookingWay(model, "whatsapp", null).bookNow).toEqual({ to: "whatsapp" });
    const none = writeBookingWay(model, "none", "https://nextap.me/b/griffin");
    expect(none.bookNow).toEqual({ to: "link", address: "https://nextap.me/b/griffin" });
    expect(readBookingWay(none)).toBe("none");
    expect(writeBookingWay(model, "none", "http://localhost/b/x").bookNow).toBeUndefined();
  });
});
