// Covers what a guest page carries about loyalty (domain/loyalty-page-line.ts): off, the program's own line, the owner's own
// text, or no line, in English and Arabic, and that the page data takes it from the profile. Excludes saving the program
// (phase1-loyalty-counter) and drawing the line (site-phone).
import { describe, expect, it } from "vitest";
import { defaultProgram, type LoyaltyProgram } from "../../workers/phase1-foundation/src/domain/loyalty";
import { pageLoyalty } from "../../workers/phase1-foundation/src/domain/loyalty-page-line";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { siteDataForProfile } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { northsideDemoProfileAr } from "../../workers/phase1-foundation/src/profile-ui/site/site-demo-ar";

const on = (program: Partial<LoyaltyProgram> = {}): LoyaltyProgram => ({ ...defaultProgram, enabled: true, ...program });

describe("the loyalty line a guest page carries", () => {
  it("carries nothing when the program is off, so the page shows no number box on-site", () => {
    expect(pageLoyalty({ ...defaultProgram, lineMode: "custom", lineEn: "Hi", lineAr: "مرحبا" })).toBeNull();
  });

  it("builds the default line from the stamps and the free item in both languages", () => {
    expect(pageLoyalty(on({ stampsNeeded: 8, rewardEn: "A free coffee", rewardAr: "قهوة مجانية" }))).toEqual({
      line: { en: "Collect 8 stamps, get a free coffee", ar: "اجمع 8 أختام واحصل على قهوة مجانية" } });
    // a name that starts with a capital word keeps its capital
    expect(pageLoyalty(on({ stampsNeeded: 5, rewardEn: "Latte" }))!.line!.en).toBe("Collect 5 stamps, get latte");
    expect(pageLoyalty(on({ stampsNeeded: 5, rewardEn: "KitKat" }))!.line!.en).toBe("Collect 5 stamps, get KitKat");
  });

  it("carries the owner's own text, and falls back to the default line if a language is empty", () => {
    expect(pageLoyalty(on({ lineMode: "custom", lineEn: "Every 8th coffee is on us", lineAr: "كل قهوة ثامنة علينا" }))).toEqual({
      line: { en: "Every 8th coffee is on us", ar: "كل قهوة ثامنة علينا" } });
    expect(pageLoyalty(on({ lineMode: "custom", lineEn: "Only English", lineAr: "" }))!.line!.en).toMatch(/^Collect 8 stamps/);
  });

  it("carries no line when the owner turned it off, but still marks loyalty as on", () => {
    expect(pageLoyalty(on({ lineMode: "off" }))).toEqual({ line: null });
  });

  it("reaches the page data from the profile, in the demo of either language", () => {
    expect(siteDataForProfile(northsideDemoProfile).loyalty).toEqual({ line: { en: "Collect 8 stamps, get a free coffee", ar: "اجمع 8 أختام واحصل على قهوة مجانية" } });
    expect(siteDataForProfile(northsideDemoProfileAr).loyalty?.line?.ar).toBe("اجمع 8 أختام واحصل على قهوة مجانية");
    expect(siteDataForProfile({ ...northsideDemoProfile, loyalty: null })).not.toHaveProperty("loyalty");
  });
});
