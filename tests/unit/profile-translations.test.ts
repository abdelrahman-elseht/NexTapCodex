import { describe, expect, it } from "vitest";
import { rebasedProfile } from "../../workers/phase1-foundation/src/domain/profile-translations";
import {
  languageSwitchOn, MAX_TRANSLATED_TEXT_LENGTH, translatedProfile, validateProfileTranslations, withoutTranslations,
} from "../../workers/phase1-foundation/src/domain/profile-translations";
import { validateProfileVisitorSettings } from "../../workers/phase1-foundation/src/domain/profile-visitor-settings";
import { renderLanguageSwitch } from "../../workers/phase1-foundation/src/profile-ui/site/site-language-switch";
import { renderSitePage } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";

const base = {
  language: "en" as const, direction: "ltr" as const, brandName: "Bean", businessName: "Bean",
  i18n: { ar: { businessName: "بن", location: "القاهرة" } },
  about: { heading: "About", body: "Fresh coffee", i18n: { ar: { body: "قهوة طازجة" } } },
  services: [{ title: "Latte", description: "Milk", i18n: { ar: { title: "لاتيه" } } }, { title: "Mocha", description: "Choc" }],
};

describe("second-language text (profile-translations)", () => {
  it("switch is off unless the owner set it", () => {
    expect(languageSwitchOn({})).toBe(false);
    expect(languageSwitchOn({ languageSwitch: "yes" })).toBe(false);
    expect(languageSwitchOn({ languageSwitch: true })).toBe(true);
  });

  it("names an offer in each page's language, and one with a single name keeps it on both", () => {
    const deals = [
      { id: "new", kind: "order_off", on: true, pct: 10, name: "10% off", i18n: { ar: { name: "خصم 10%" } } },
      { id: "old", kind: "free_delivery", on: true, name: "Free delivery" },
    ];
    const names = (page: unknown) => (page as { orderDeals: Array<{ name: string; i18n?: unknown }> }).orderDeals.map((deal) => [deal.name, deal.i18n]);
    const page = { ...base, orderDeals: deals };
    expect(names(translatedProfile(page, "ar"))).toEqual([["خصم 10%", undefined], ["Free delivery", undefined]]);
    expect(names(translatedProfile(page, "en"))).toEqual([["10% off", undefined], ["Free delivery", undefined]]);
    const arabicFirst = rebasedProfile(page, "ar");
    expect(names(translatedProfile(arabicFirst, "ar"))).toEqual([["خصم 10%", undefined], ["Free delivery", undefined]]);
    expect(names(translatedProfile(arabicFirst, "en"))).toEqual([["10% off", undefined], ["Free delivery", undefined]]);
  });

  it("the other language takes the owner's text, shows no text in the page's own language, and drops i18n", () => {
    const ar = translatedProfile(base, "ar");
    expect(ar.language).toBe("ar");
    expect(ar.direction).toBe("rtl");
    expect(ar.businessName).toBe("بن");
    expect(ar.brandName).toBe("بن");
    expect((ar as Record<string, unknown>).location).toBe("القاهرة");
    // one language per view (owner, Dec 21): the untranslated heading falls back to the Arabic built-in one, the card with
    // no Arabic title is left off, and the English description is not shown
    expect(ar.about).toEqual({ heading: "", body: "قهوة طازجة" });
    expect(ar.services).toEqual([{ title: "لاتيه", description: "" }]);
    expect(JSON.stringify(ar)).not.toContain("i18n");
  });

  it("rebasing keeps each language's About and card text for its own page, points included", () => {
    const page = { ...base, services: [{ title: "Latte", description: "Milk", points: ["Hot", "Iced"], i18n: { ar: { title: "لاتيه", points: ["ساخن"] } } }] };
    const ar = rebasedProfile(page, "ar");
    expect(translatedProfile(ar, "ar").services).toEqual([{ title: "لاتيه", description: "", points: ["ساخن"] }]);
    expect(translatedProfile(ar, "en").services).toEqual([{ title: "Latte", description: "Milk", points: ["Hot", "Iced"] }]);
    expect(translatedProfile(ar, "en").about).toEqual({ heading: "About", body: "Fresh coffee" });
  });

  it("the page's own language keeps its text and only loses the i18n blocks", () => {
    const en = translatedProfile(base, "en");
    expect(en.businessName).toBe("Bean");
    expect(en.about).toEqual({ heading: "About", body: "Fresh coffee" });
    expect(JSON.stringify(withoutTranslations(base))).not.toContain("i18n");
  });

  it("a blank translation keeps the page's text", () => {
    const ar = translatedProfile({ ...base, i18n: { ar: { businessName: "   " } } }, "ar");
    expect(ar.businessName).toBe("Bean");
  });

  it("refuses unknown languages, non-text fields, long text and a non-boolean switch", () => {
    expect(() => validateProfileTranslations(base)).not.toThrow();
    expect(() => validateProfileTranslations({ ...base, languageSwitch: "on" })).toThrow("invalid_profile_translation");
    expect(() => validateProfileTranslations({ i18n: { fr: { name: "x" } } })).toThrow("invalid_profile_translation");
    expect(() => validateProfileTranslations({ services: [{ title: "x", i18n: { ar: { title: 3 } } }] })).toThrow("invalid_profile_translation");
    expect(() => validateProfileTranslations({ about: { body: "x", i18n: { ar: { body: "ب".repeat(MAX_TRANSLATED_TEXT_LENGTH + 1) } } } }))
      .toThrow("invalid_profile_translation");
    // only the object's own text fields: an object or list field cannot be overwritten by text
    expect(() => validateProfileTranslations({ about: { body: "x" }, i18n: { ar: { about: "y" } } })).toThrow("invalid_profile_translation");
    expect(() => validateProfileTranslations({ i18n: [] })).toThrow("invalid_profile_translation");
  });

  it("visitor messages: the other page keeps only wording written in its language, so the rest use its built-in text", () => {
    const profile = { ...base, visitorMessages: { hello: "Welcome!", total: "Sum", i18n: { ar: { hello: "أهلاً", bogus: "x" } } } };
    expect(() => validateProfileVisitorSettings(profile)).not.toThrow();
    expect(translatedProfile(profile, "ar").visitorMessages).toEqual({ hello: "أهلاً" });
    expect(translatedProfile(profile, "en").visitorMessages).toEqual({ hello: "Welcome!", total: "Sum" });
    expect(() => validateProfileVisitorSettings({ visitorMessages: { bogus: "x" } })).toThrow("invalid_visitor_messages");
  });
});

describe("language switch on the guest page", () => {
  it("names the other language, in that language, and puts the page's own label under the thumb", () => {
    const en = renderLanguageSwitch("en", "/b/bean/ar#lang");
    expect(en).toContain('id="lang"');
    expect(en).toContain('href="/b/bean/ar#lang" hreflang="ar" lang="ar" aria-label="العربية"');
    expect(en).toMatch(/site-lang-o" aria-hidden="true">EN</);
    const ar = renderLanguageSwitch("ar", "/b/bean#lang");
    expect(ar).toContain('aria-label="English"');
    expect(ar).toMatch(/site-lang-o" aria-hidden="true">ع</);
    expect(en).toContain("prefers-reduced-motion");
  });

  it("shows only when a page sets its address, never in the owner's Edit preview", () => {
    expect(renderSitePage(northsideDemoProfile)).not.toContain('class="site-lang"');
    const withSwitch = { ...northsideDemoProfile, languageSwitchHref: "?lang=ar#lang" };
    const page = renderSitePage(withSwitch);
    expect(page).toContain('class="site-lang"');
    // beside the address on the first line, so it covers nothing
    expect(page).toMatch(/<header class="site-head">[\s\S]*class="site-place"[\s\S]*class="site-lang"[\s\S]*<\/header>/);
    expect(renderSitePage(withSwitch, { editor: true })).not.toContain('class="site-lang"');
  });
});
