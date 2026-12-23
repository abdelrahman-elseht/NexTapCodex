// Owner's guest page language choice (user, Dec 16: guest page in Arabic, English or both, owner's choice).
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { normalizeProfileModel } from "../../apps/owner/screens/live-editor/profile-normalize";
import { pageMissingCount, secondTextShown } from "../../apps/owner/screens/live-editor/translations/translation-fields";
import { TranslateButton } from "../../apps/owner/screens/live-editor/translations/translate-button";
import {
  GuestLanguageField, guestLanguageMode, missingNote, withGuestLanguage,
} from "../../apps/owner/screens/live-editor/editors/guest-language";
import {
  guestLanguageOf, rebasedProfile, translatedProfile, validateProfileTranslations, withoutTranslations,
} from "../../workers/phase1-foundation/src/domain/profile-translations";
import { withoutBlankServices } from "../../workers/phase1-foundation/src/domain/profile-language-bound";
import { guestFirstProfile } from "../../workers/phase1-foundation/src/domain/publication-pages";
import { missingLanguageCount } from "../../workers/phase1-foundation/src/domain/localized-text";

const page = {
  language: "en" as const, direction: "ltr" as const, brandName: "Bean", businessName: "Bean", location: "Maadi",
  i18n: { ar: { businessName: "بن" } },
  about: { heading: "About", body: "Fresh coffee", i18n: { ar: { body: "قهوة طازجة" } } },
  services: [{ title: "Latte", i18n: { ar: { title: "لاتيه" } } }, { title: "Mocha" }],
  visitorMessages: { hello: "Hi!", i18n: { ar: { hello: "أهلًا" } } },
};

describe("guest language on the Worker (profile-translations)", () => {
  it("is the page's own language unless the owner chose the other one", () => {
    expect(guestLanguageOf(page)).toBe("en");
    expect(guestLanguageOf({ ...page, guestLanguage: "ar" })).toBe("ar");
    expect(guestLanguageOf({ ...page, guestLanguage: "fr" })).toBe("en");
    expect(() => validateProfileTranslations({ guestLanguage: "ar" })).not.toThrow();
    expect(() => validateProfileTranslations({ guestLanguage: "fr" })).toThrow();
  });

  it("rebases an English page on Arabic: Arabic text first, English kept for the other page", () => {
    const ar = rebasedProfile(page, "ar");
    expect(ar.language).toBe("ar");
    expect(ar.direction).toBe("rtl");
    expect(ar.businessName).toBe("بن");
    expect(ar.brandName).toBe("بن");
    expect(ar.location).toBe("Maadi");
    // one language per view (owner, Dec 21): English-only About and services text moves to i18n.en
    expect(ar.about).toEqual({ heading: "", body: "قهوة طازجة", i18n: { en: { heading: "About", body: "Fresh coffee" } } });
    expect(ar.services).toEqual([{ title: "لاتيه", i18n: { en: { title: "Latte" } } }, { title: "", i18n: { en: { title: "Mocha" } } }]);
    expect(withoutBlankServices(withoutTranslations(ar)).services).toEqual([{ title: "لاتيه" }]);
    expect(ar.visitorMessages).toEqual({ hello: "أهلًا", i18n: { en: { hello: "Hi!" } } });
    // the English page drawn from the rebased one is the page as written
    const en = translatedProfile(ar, "en");
    expect(en.businessName).toBe("Bean");
    expect(en.about).toEqual({ heading: "About", body: "Fresh coffee" });
    expect(en.services).toEqual([{ title: "Latte" }, { title: "Mocha" }]);
    expect(en.visitorMessages).toEqual({ hello: "Hi!" });
  });

  it("leaves a page shown in its own language as it is", () => {
    expect(rebasedProfile(page, "en")).toBe(page);
    expect(guestFirstProfile(page)).toBe(page);
    expect(guestFirstProfile({ ...page, guestLanguage: "ar" as const }).language).toBe("ar");
  });

  it("counts menu names with nothing in a language", () => {
    const items = [{ title: { en: "Latte", ar: "لاتيه" } }, { title: { en: "Mocha" } }, { title: { ar: "شاي", en: " " } }];
    expect(missingLanguageCount(items, "ar")).toBe(1);
    expect(missingLanguageCount(items, "en")).toBe(1);
  });
});

const model = () => normalizeProfileModel({
  language: "en", businessName: "Bean House", location: "Maadi", openStatus: "Open today",
  services: [{ id: "s1", title: "Latte", description: "Fresh milk", image: { src: "", alt: "" } }],
  faqs: [{ question: "Do you deliver?", answer: "Yes" }],
  about: { heading: "", body: "Family-owned" },
}, "ltr");
const ctx = { businessId: "b1", pageId: "p1", locale: "en" as const };

describe("guest language in the owner editor", () => {
  it("maps Arabic, English and Both onto the draft", () => {
    expect(guestLanguageMode(model())).toBe("en");
    const ar = withGuestLanguage(model(), "ar");
    expect(ar).toMatchObject({ languageSwitch: false, guestLanguage: "ar" });
    expect(guestLanguageMode(ar)).toBe("ar");
    const both = withGuestLanguage(ar, "both");
    expect(both).toMatchObject({ languageSwitch: true, guestLanguage: "ar" });
    const englishFirst = withGuestLanguage(both, "both", "en");
    expect(englishFirst.languageSwitch).toBe(true);
    expect("guestLanguage" in englishFirst).toBe(false);
    expect(guestLanguageMode(withGuestLanguage(both, "en"))).toBe("en");
  });

  it("shows the per-section text button once guests can see the other language", () => {
    const render = (value: ReturnType<typeof model>) =>
      renderToStaticMarkup(createElement(TranslateButton, { section: "about", ctx, model: value, index: null, onChange: () => undefined }));
    expect(secondTextShown(model())).toBe(false);
    expect(render(model())).toBe("");
    expect(secondTextShown(withGuestLanguage(model(), "ar"))).toBe(true);
    expect(render(withGuestLanguage(model(), "ar"))).toContain("Arabic text");
  });

  it("counts page text guests would see untranslated, leaving hidden sections out", () => {
    // name, location, open status, 2 service fields, faq question + answer, about body
    expect(pageMissingCount(model(), "ar")).toBe(8);
    expect(pageMissingCount({ ...model(), hiddenSections: ["faq", "services"] }, "ar")).toBe(4);
  });

  it("says plainly what guests see in the other language, in both owner languages", () => {
    expect(missingNote("en", "ar", 0, 0)).toBe("");
    expect(missingNote("en", "ar", 3, 2)).toBe(
      '3 texts on your page and 2 menu names have nothing in Arabic yet, so guests see them in English. Add it from the "Arabic text" button at the top of each section and Products.');
    expect(missingNote("ar", "ar", 1, 0)).toContain("بالإنجليزية");
    expect(missingNote("ar", "ar", 1, 0)).toContain("«النص العربي»");
  });

  it("renders the choice, the first-language choice for Both and the note", () => {
    const html = (value: ReturnType<typeof model>, locale: "en" | "ar" = "en") =>
      renderToStaticMarkup(createElement(GuestLanguageField, { ctx: { ...ctx, locale }, model: value, onChange: () => undefined }));
    const single = html(model());
    expect(single).toContain("Guest page language");
    expect(single).toContain("Guests see your page in English only.");
    expect(single).not.toContain("Shows first");
    expect(single).not.toContain('role="status"');
    const both = html(withGuestLanguage(model(), "both", "ar"));
    expect(both).toContain("Shows first");
    expect(both).toContain("Guests see Arabic first");
    expect(both).toContain("8 texts on your page have nothing in Arabic yet");
    const arabic = html(withGuestLanguage(model(), "ar"), "ar");
    expect(arabic).toContain("لغة صفحة الزوار");
    expect(arabic).toContain("يرى الزوار صفحتك بالعربية فقط.");
    expect(arabic).not.toMatch(/Guest|Arabic|English|Both/);
  });
});
