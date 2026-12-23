// Covers the add-ons suggested by rule (onboarding/add-on-rules.ts, used by menu-suggest.ts): a section whose name says its kind gets its fixed group in both
// languages with no model call and no guard call; only the other sections reach the writer; the usual checks still apply.
import { describe, expect, it } from "vitest";
import { ruleAddOns } from "../../workers/phase1-foundation/src/onboarding/add-on-rules";
import { menuSuggestSchema, suggestMenuExtras } from "../../workers/phase1-foundation/src/onboarding/menu-suggest";
import { arabicCopyProblem } from "../../workers/phase1-foundation/src/domain/arabic-copy";
import type { DecisionInput, DecisionModel } from "../../workers/phase1-foundation/src/bot/models";
import { unconfiguredVisionModel, type AddOnCategoryInput, type VisionTextModel } from "../../workers/phase1-foundation/src/onboarding/models";

const body = (titles: string[]) => menuSuggestSchema.parse({ categories: titles.map((title, index) => ({ key: `c${index}`, title, items: [{ key: `p${index}`, name: "Item" }] })), languages: ["ar", "en"], descriptions: false });

describe("add-ons by rule", () => {
  it("knows common section kinds in both languages, the heavier kind first, and nothing else", () => {
    expect(ruleAddOns("كلوب ساندوتشات Club Sandwiches")?.[0]?.titleEn).toBe("Sides");
    expect(ruleAddOns("Breakfast Sandwiches")?.[0]?.names.map((name) => name.en)).toContain("Extra egg");
    expect(ruleAddOns("مشروبات باردة Cold Drinks")?.[0]?.names.map((name) => name.en)).toContain("Whipped cream");
    expect(ruleAddOns("قهوة مختصة")?.[0]?.names.map((name) => name.en)).toContain("Extra shot");
    expect(ruleAddOns("وافل")?.[0]?.names.map((name) => name.en)).toContain("Nutella");
    expect(ruleAddOns("Chef's corner")).toBeNull();
    expect(ruleAddOns("Specials")).toBeNull();
  });

  it("writes only clean Arabic and no numbers", () => {
    for (const title of ["Breakfast", "Burgers", "Sandwiches", "Pasta", "Salads", "Waffles", "Cold Drinks", "Coffee"])
      for (const name of ruleAddOns(title)![0]!.names) { expect(arabicCopyProblem(name.ar!), name.ar).toBeNull(); expect(`${name.ar}${name.en}`).not.toMatch(/\d/); }
  });

  it("answers known sections with no model or guard call, and sends only the others to the writer", async () => {
    const decided: DecisionInput[] = [], asked: AddOnCategoryInput[][] = [];
    const decision: DecisionModel = { classify: async (input) => { decided.push(input); return input.questions.map((question) => ({ questionId: question.id, ranked: [{ optionId: "clean", confidence: 0.99 }] })); } };
    const vision: VisionTextModel = { ...unconfiguredVisionModel, suggestAddOns: async (categories) => { asked.push(categories); return categories.map((category) => ({ key: category.key, groups: [{ titleEn: "House extras", titleAr: "إضافات البيت", names: [{ en: "Honey", ar: "عسل" }, { en: "Jam", ar: "مربى" }] }] })); } };
    const known = await suggestMenuExtras({ decision, vision }, body(["Sandwiches", "Cold Drinks"]), "ar");
    expect(decided).toHaveLength(0);
    expect(asked).toHaveLength(0);
    expect(known.refused).toBe(false);
    if (!known.refused) expect(known.addOns.map((entry) => [entry.categoryKey, entry.group.title.en])).toEqual([["c0", "Sides"], ["c1", "Extras"]]);
    const mixed = await suggestMenuExtras({ decision, vision }, body(["Sandwiches", "Chef's corner"]), "ar");
    expect(decided).toHaveLength(1);
    expect(asked.map((call) => call.map((category) => category.title))).toEqual([["Chef's corner"]]);
    if (!mixed.refused) expect(mixed.addOns.map((entry) => [entry.categoryKey, entry.group.title.en])).toEqual([["c0", "Sides"], ["c1", "House extras"]]);
  });
});
