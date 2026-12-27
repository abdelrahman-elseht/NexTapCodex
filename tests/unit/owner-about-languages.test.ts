import { describe, expect, it } from "vitest";
import { aboutIn, aboutLanguages, withAboutIn } from "@/apps/owner/screens/live-editor/about/about-screen";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { languagesShown } from "@/apps/owner/screens/live-editor/translations/language-view";
import { cardFields } from "@/apps/owner/screens/live-editor/translations/translation-fields";

const page = (more: Partial<ProfileModel> = {}) => ({
  language: "en", direction: "ltr", businessName: "Corner Cafe", about: { body: "We bake every morning." }, ...more,
}) as ProfileModel;

describe("About in two languages", () => {
  it("offers only the languages guests can read, the first one in front", () => {
    expect(aboutLanguages(page())).toEqual(["en"]);
    expect(aboutLanguages(page({ guestLanguage: "ar" }))).toEqual(["ar"]);
    expect(aboutLanguages(page({ languageSwitch: true, guestLanguage: "ar" }))).toEqual(["ar", "en"]);
  });

  it("shows the other language empty, under its own usual title", () => {
    expect(aboutIn(page({ languageSwitch: true }), "ar")).toEqual({ title: "عن Corner Cafe", body: "" });
  });

  it("writes each language in its own place and leaves the other as it was", () => {
    const arabic = withAboutIn(page(), "ar", { title: "عن Corner Cafe", body: " نخبز كل صباح. " });
    expect(arabic.about).toEqual({ body: "We bake every morning.", i18n: { ar: { body: "نخبز كل صباح." } } });
    const english = withAboutIn(arabic, "en", { title: "Our story", body: "New words." });
    expect(english.about).toEqual({ heading: "Our story", body: "New words.", i18n: { ar: { body: "نخبز كل صباح." } } });
    expect(withAboutIn(english, "ar", { title: "عن Corner Cafe", body: "" }).about).toEqual({ heading: "Our story", body: "New words." });
  });
});

describe("the second language on other screens", () => {
  it("offers a second language only when guests can see it", () => {
    expect(languagesShown(page())).toEqual(["en"]);
    expect(languagesShown(page({ guestLanguage: "ar" }))).toEqual(["ar", "en"]);
    expect(languagesShown(page({ languageSwitch: true }))).toEqual(["en", "ar"]);
  });

  it("gives a list card a box for each of its words, written yet or not", () => {
    const model = page({ services: [{ title: "Coffee", description: "" }] as ProfileModel["services"] });
    expect(cardFields(model, "services", 0).map((field) => field.field)).toEqual(["title", "description", "points", "actionLabel"]);
  });
});
