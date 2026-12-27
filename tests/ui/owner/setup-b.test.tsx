import { describe, expect, it } from "vitest";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { emptyStatuses } from "@/apps/owner/screens/onboarding/types";
import { nameValue, placeValue, typeName, typePlace } from "@/apps/owner/screens/setup/screens/cafe-name";
import { firstStyles, logoDots, postColoursOf, postDots, SHOWN, stylesNear } from "@/apps/owner/screens/setup/screens/look-colours";
import { siteTemplate } from "@/workers/phase1-foundation/src/domain/site-templates";

const page = (language: "en" | "ar", businessName = "") => ({ language, businessName, location: "", contact: { phone: "" }, actions: { directions: "" }, openingHours: [] }) as unknown as ProfileModel;

/** A 10 by 100 screenshot, painted row by row. */
function screenshot(colourOfRow: (y: number) => [number, number, number]) {
  const data: number[] = [];
  for (let y = 0; y < 100; y += 1) for (let x = 0; x < 10; x += 1) data.push(...colourOfRow(y), 255);
  return { data, width: 10, height: 100 };
}
const WHITE: [number, number, number] = [255, 255, 255];
const APP_BLUE: [number, number, number] = [0, 149, 246];
const BROWN: [number, number, number] = [110, 62, 34];
const reddish = (hex: string) => parseInt(hex.slice(1, 3), 16) > parseInt(hex.slice(5, 7), 16);

describe("new setup, your café", () => {
  it("writes each language's name in its own box, whichever is typed first", () => {
    const english = typeName(page("en"), emptyStatuses(), "nameEn", "Dar El Bon");
    expect(nameValue(english.model, english.fields, "nameEn")).toBe("Dar El Bon");
    expect(nameValue(english.model, english.fields, "nameAr")).toBe("");
    const both = typeName(english.model, english.fields, "nameAr", "دار البن");
    expect(nameValue(both.model, both.fields, "nameAr")).toBe("دار البن");
    expect(nameValue(both.model, both.fields, "nameEn")).toBe("Dar El Bon");
  });

  it("keeps a Latin name the page already had when the Arabic one is typed", () => {
    const made = page("ar", "Dar El Bon");
    expect(nameValue(made, emptyStatuses(), "nameEn")).toBe("Dar El Bon");
    const both = typeName(made, emptyStatuses(), "nameAr", "دار البن");
    expect(nameValue(both.model, both.fields, "nameEn")).toBe("Dar El Bon");
    expect(both.model.businessName).toBe("دار البن");
  });

  it("takes the name off the page when both name boxes are emptied", () => {
    // a page made with only a Latin name, which the Arabic page holds in its own slot
    const made = typeName(page("ar", "Dar El Bon"), emptyStatuses(), "nameEn", "");
    expect(made.model.businessName).toBe("");
    expect(nameValue(made.model, made.fields, "nameEn")).toBe("");
    // the same after a name typed in one language only lent itself to the page
    for (const [language, key, value] of [["ar", "nameEn", "Dar El Bon"], ["en", "nameAr", "دار البن"]] as const) {
      const typed = typeName(page(language), emptyStatuses(), key, value);
      const erased = typeName(typed.model, typed.fields, key, "");
      expect(erased.model.businessName).toBe("");
      expect(erased.model.language).toBe(typed.model.language);
    }
  });

  it("keeps the other language's name when one box is emptied", () => {
    const english = typeName(page("ar"), emptyStatuses(), "nameEn", "Dar El Bon");
    const both = typeName(english.model, english.fields, "nameAr", "دار البن");
    const left = typeName(both.model, both.fields, "nameAr", "");
    expect(left.model.businessName).toBe("Dar El Bon");
    expect(nameValue(left.model, left.fields, "nameEn")).toBe("Dar El Bon");
  });

  it("keeps an unsure value unsure while it is typed in, and empties it when erased", () => {
    const unsure = { ...emptyStatuses(), area: "unsure" as const };
    expect(typeName(page("en"), unsure, "area", "Maadi").fields.area).toBe("unsure");
    expect(typeName(page("en"), unsure, "area", "").fields.area).toBe("empty");
  });

  it("keeps the place in both languages, and lends the page the other one while its own is empty", () => {
    const english = typePlace(page("ar"), emptyStatuses(), "en", "Zamalek, Cairo");
    expect(english.model.location).toBe("Zamalek, Cairo");
    expect(placeValue(english.model, english.fields, "ar")).toBe("");
    const both = typePlace(english.model, english.fields, "ar", "الزمالك، القاهرة");
    expect(both.model.location).toBe("الزمالك، القاهرة");
    expect(placeValue(both.model, both.fields, "en")).toBe("Zamalek, Cairo");
    expect(placeValue(both.model, both.fields, "ar")).toBe("الزمالك، القاهرة");
  });
});

describe("new setup, the look's colours", () => {
  it("reads the posts' colours without the app's white and blue", () => {
    const shot = screenshot((y) => (y < 30 ? WHITE : y < 40 ? APP_BLUE : BROWN));
    expect(postColoursOf([shot, shot])).toEqual(["#6e3e22"]);
  });

  it("offers no colour for screenshots that are all app", () => {
    expect(postColoursOf([screenshot((y) => (y < 50 ? WHITE : APP_BLUE))])).toEqual([]);
    expect(postColoursOf([])).toEqual([]);
  });

  it("shows the logo's two colours together, without the soft edge between them", () => {
    const dots = logoDots(["#4a0f26", "#d9ad56", "#8e5a3a"]);
    expect(dots.map((dot) => dot.colours)).toEqual([["#4a0f26", "#d9ad56"], ["#d9ad56"]]);
    expect(logoDots(["#4a0f26", "#d9ad56", "#1d5a34"])).toHaveLength(3);
    expect(logoDots(["#4a0f26"])).toHaveLength(1);
    expect(logoDots([])).toEqual([]);
    expect(postDots(["#111111", "#222222", "#333333", "#444444"])).toHaveLength(3);
  });

  it("shows the styles nearest a pressed colour", () => {
    const red = stylesNear(["#aa1f2e"]);
    expect(red).toHaveLength(SHOWN);
    expect(reddish(siteTemplate(red[0]).colors.main)).toBe(true);
    expect(stylesNear(["#1f3db8"])[0]).not.toBe(red[0]);
  });

  it("starts with what the reader suggested, and always has five to swipe", () => {
    const none = firstStyles({ suggested: [], closest: null, logo: [], posts: [] });
    expect(none[0]).toBe("classic");
    expect(none).toHaveLength(SHOWN);
    const read = firstStyles({ suggested: ["classic", "olive"], closest: "espresso", logo: ["#4a0f26", "#d9ad56"], posts: ["#1d5a34"] });
    expect(read.slice(0, 3)).toEqual(["espresso", "classic", "olive"]);
    expect(read.length).toBeGreaterThanOrEqual(SHOWN);
    expect(new Set(read).size).toBe(read.length);
  });
});
