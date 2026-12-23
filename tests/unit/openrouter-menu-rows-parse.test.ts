// Covers how the menu reader's answer is read (bot/openrouter-parse.ts parseMenuRows): the section as {ar, en} or as one string, kept in one "ar en" string.
import { describe, expect, it } from "vitest";
import { MENU_ROWS_PROMPT, parseMenuRows } from "../../workers/phase1-foundation/src/bot/openrouter-parse";

describe("menu rows section", () => {
  it("asks for the page as one group per heading, the heading as {ar, en}", () => {
    expect(MENU_ROWS_PROMPT).toContain('"section"?:{"ar"?:string,"en"?:string}');
    expect(MENU_ROWS_PROMPT).toContain("A group is the items printed under one heading");
  });

  it("keeps a section's two languages in one string, each only in its own script, and still reads a plain string", () => {
    const rows = parseMenuRows({ rows: [
      { section: { ar: "المشروبات الساخنة", en: "Hot Drinks" }, nameEn: "Latte", price: 45 },
      { section: { ar: "الحلويات" }, nameAr: "كيك", price: 30 },
      { section: { ar: "Hot Drinks", en: "المشروبات" }, nameEn: "Tea", price: 20 },
      { section: "Salads", nameEn: "Caesar", price: 60 },
      { section: { ar: 5 }, nameEn: "Water", price: 10 },
    ] });
    expect(rows.map((row) => row.section)).toEqual(["المشروبات الساخنة Hot Drinks", "الحلويات", undefined, "Salads", undefined]);
  });
});
