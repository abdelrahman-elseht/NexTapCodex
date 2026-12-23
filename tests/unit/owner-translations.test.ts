import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { normalizeProfileModel } from "../../apps/owner/screens/live-editor/profile-normalize";
import {
  missingCount, sourceText, translatableFields, translatedText, withTranslation,
} from "../../apps/owner/screens/live-editor/translations/translation-fields";
import {
  dictionaryTranslation, sectionKeywords, suggestTranslation,
} from "../../apps/owner/screens/live-editor/translations/section-dictionaries";
import TranslatePanel from "../../apps/owner/screens/live-editor/translations/translate-panel";
import { TranslateButton } from "../../apps/owner/screens/live-editor/translations/translate-button";
import { translatedProfile, validateProfileTranslations } from "../../workers/phase1-foundation/src/domain/profile-translations";

const model = () => normalizeProfileModel({
  language: "en", businessName: "Bean House", location: "Maadi, Cairo", openStatus: "Open today",
  services: [{ id: "s1", title: "Latte", description: "Fresh milk and a double shot", image: { src: "", alt: "" } }],
  faqs: [{ question: "Do you deliver?", answer: "Yes, free delivery in Maadi" }],
  about: { heading: "", body: "Family-owned since 2015" },
  visitorMessages: { hello: "Hi Bean House!" },
}, "ltr");

const ctx = { businessId: "b1", pageId: "p1", locale: "en" as const };

describe("owner second-language text (translation-fields)", () => {
  it("lists each section's text that has something to translate, with card limits", () => {
    const m = model();
    expect(translatableFields(m, "profile-hero", null).map((f) => f.field)).toEqual(["businessName", "location", "openStatus"]);
    const service = translatableFields(m, "services", 0);
    expect(service.map((f) => f.field)).toEqual(["title", "description"]);
    expect(service[0]!.limit).toBe(32);
    expect(translatableFields(m, "services", null)).toEqual([]);
    expect(translatableFields(m, "about", null).map((f) => f.field)).toEqual(["body"]);
    expect(translatableFields(m, "visitor-messages", null).map((f) => f.field)).toEqual(["hello"]);
    expect(translatableFields(m, "gallery", 0)).toEqual([]);
  });

  it("edits a service card's points as one line each, and the other-language page shows them (one language per view, Dec 21)", () => {
    let m = normalizeProfileModel({ language: "en", businessName: "Bean", services: [{ id: "s1", title: "Latte", points: ["Hot", "Iced"], image: { src: "", alt: "" } }] }, "ltr");
    const fields = translatableFields(m, "services", 0);
    const points = fields.find((field) => field.field === "points")!;
    expect(points.list).toBe(true);
    expect(sourceText(m, points)).toBe("Hot\nIced");
    m = withTranslation(m, fields.find((field) => field.field === "title")!, "ar", "لاتيه");
    m = withTranslation(m, points, "ar", "ساخن\nمثلج ");
    expect(translatedText(m, points, "ar")).toBe("ساخن\nمثلج ");
    expect(() => validateProfileTranslations(m)).not.toThrow();
    const ar = translatedProfile(m, "ar") as unknown as { services: Array<{ points?: string[] }> };
    expect(ar.services[0]!.points).toEqual(["ساخن", "مثلج "]);
  });

  it("writes beside the field, removes empty text and empty blocks, and counts what is left", () => {
    let m = model();
    const [title, description] = translatableFields(m, "services", 0);
    expect(missingCount(m, [title!, description!], "ar")).toBe(2);
    m = withTranslation(m, title!, "ar", "لاتيه");
    expect(m.services[0]).toMatchObject({ title: "Latte", i18n: { ar: { title: "لاتيه" } } });
    expect(translatedText(m, title!, "ar")).toBe("لاتيه");
    expect(missingCount(m, [title!, description!], "ar")).toBe(1);
    m = withTranslation(m, title!, "ar", "  ");
    expect("i18n" in m.services[0]!).toBe(false);
    expect(sourceText(m, title!)).toBe("Latte");
  });

  it("what the owner writes is what the Worker accepts and renders on the other page", () => {
    let m = model();
    for (const [section, index, texts] of [
      ["profile-hero", null, ["بيت البن", "المعادي، القاهرة", "مفتوح اليوم"]],
      ["services", 0, ["لاتيه", "حليب طازج وشوت مزدوج"]],
      ["visitor-messages", null, ["أهلاً بيت البن!"]],
    ] as const) {
      translatableFields(m, section, index).forEach((field, position) => { m = withTranslation(m, field, "ar", texts[position]!); });
    }
    expect(() => validateProfileTranslations({ ...m, languageSwitch: true })).not.toThrow();
    const ar = translatedProfile(m, "ar");
    expect(ar).toMatchObject({ businessName: "بيت البن", brandName: "بيت البن", location: "المعادي، القاهرة", direction: "rtl" });
    expect(ar.services[0]).toMatchObject({ title: "لاتيه", description: "حليب طازج وشوت مزدوج" });
    expect(ar.visitorMessages).toEqual({ hello: "أهلاً بيت البن!" });
  });
});

describe("section dictionaries", () => {
  it("puts words the owner's text uses first, from the section list and the catalog glossary", () => {
    const words = sectionKeywords("services", "en", ["Latte", "Fresh milk and a double shot"]);
    const found = words.filter((w) => w.found).map((w) => `${w.term}=${w.translation}`);
    expect(found).toEqual(expect.arrayContaining(["Latte=لاتيه", "Milk=حليب", "Fresh=طازج", "Double=مزدوج"]));
    expect(words.findIndex((w) => !w.found)).toBeGreaterThan(found.length - 1);
    expect(words.length).toBeLessThanOrEqual(24);
    // a word inside another word is not a match
    expect(sectionKeywords("faq", "en", ["Teacher"]).some((w) => w.found)).toBe(false);
  });

  it("works from Arabic to English too, and each section has its own list", () => {
    const words = sectionKeywords("branches", "ar", ["الفرع الرئيسي بجوار المول"]);
    expect(words.filter((w) => w.found).map((w) => w.translation)).toEqual(expect.arrayContaining(["Main branch", "Next to"]));
    expect(sectionKeywords("payment-options", "en", []).map((w) => w.term)).toContain("InstaPay");
    expect(sectionKeywords("faq", "en", []).map((w) => w.term)).not.toContain("InstaPay");
  });

  it("suggests a whole field from the lists, both ways, and gives up without a translator", async () => {
    expect(dictionaryTranslation("profile-hero", " open   today ", "en")).toBe("مفتوح اليوم");
    expect(dictionaryTranslation("faq", "هل يوجد توصيل؟", "ar")).toBe("Do you deliver?");
    expect(await suggestTranslation("services", "Cappuccino", "en")).toBe("كابتشينو");
    expect(await suggestTranslation("about", "Family-owned since 2015 with love", "en")).toBeNull();
  });
});

describe("translate button and panel", () => {
  it("the button shows only when the switch is on and the section has text", () => {
    const off = renderToStaticMarkup(createElement(TranslateButton, { section: "about", ctx, model: model(), index: null, onChange: () => undefined }));
    expect(off).toBe("");
    const on = renderToStaticMarkup(createElement(TranslateButton, { section: "about", ctx, model: { ...model(), languageSwitch: true }, index: null, onChange: () => undefined }));
    expect(on).toContain("Arabic text");
    expect(on).toContain("1 to write");
    const none = renderToStaticMarkup(createElement(TranslateButton, { section: "gallery", ctx, model: { ...model(), languageSwitch: true }, index: 0, onChange: () => undefined }));
    expect(none).toBe("");
  });

  it("the panel shows the page's text, an RTL box for Arabic and the section's words", () => {
    const html = renderToStaticMarkup(createElement(TranslatePanel, {
      section: "faq", ctx, model: { ...model(), languageSwitch: true }, index: 0, onChange: () => undefined, onDone: () => undefined,
    }));
    expect(html).toContain("Do you deliver?");
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('lang="ar"');
    expect(html).toContain("هل يوجد توصيل؟");
    expect(html).toContain("Fill empty boxes");
  });
});
