// Covers a choice printed inside a menu description becoming a single-choice option group (onboarding/menu-options.ts descriptionChoices, plan 2026-12-21).
import { describe, expect, it } from "vitest";
import { descriptionChoices, readOptionGroups } from "../../workers/phase1-foundation/src/onboarding/menu-options";

describe("choices printed in a description", () => {
  it("reads the Arabic and the English forms, with the thing chosen as the title", () => {
    expect(descriptionChoices({ nameEn: "Pastrami Scramble Sourdough", descriptionAr: "مكس البسطرمة مع البيض سكرامبل والجبن البرميزان واختيارك من البطاطس (ويدجز - هاش براون - فرينش فرايز) والمكس سالاد" }))
      .toEqual([{ title: "البطاطس", multi: false, choices: [{ label: "ويدجز" }, { label: "هاش براون" }, { label: "فرينش فرايز" }] }]);
    expect(descriptionChoices({ nameEn: "Club", descriptionEn: "Served with your choice of potatoes (wedges, hash brown or french fries)." }))
      .toEqual([{ title: "Potatoes", multi: false, choices: [{ label: "wedges" }, { label: "hash brown" }, { label: "french fries" }] }]);
  });

  it("leaves plain descriptions, one-choice brackets and long lists alone", () => {
    expect(descriptionChoices({ nameEn: "Latte", descriptionEn: "Espresso with steamed milk (hot)" })).toEqual([]);
    expect(descriptionChoices({ nameEn: "X", descriptionAr: "اختيارك من (جبنة)" })).toEqual([]);
    expect(descriptionChoices({ nameEn: "X", descriptionEn: "choice of sauce (a, b, c, d, e, f, g)" })).toEqual([]);
  });

  it("becomes an option group in the page's language, unless the printed options already hold it", () => {
    const row = { nameEn: "Olive Cheese Sourdough", priceMinor: 20000, descriptionAr: "الجبن الكريمي مع الريحان واختيارك من البطاطس (ويدجز - هاش براون - فرينش فرايز)" };
    const { groups } = readOptionGroups(row, "ar");
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ title: { ar: "البطاطس" }, selection: "single" });
    expect(groups[0]!.values).toEqual([{ ar: "ويدجز" }, { ar: "هاش براون" }, { ar: "فرينش فرايز" }]);
    const printed = readOptionGroups({ ...row, options: [{ title: "Potatoes", choices: [{ label: "ويدجز" }, { label: "هاش براون" }] }] }, "ar");
    expect(printed.groups).toHaveLength(1);
  });
});
