// Covers the section names of a menu read (onboarding/section-names.ts): a bilingual heading is split by script, headings of one section merge when
// their Arabic or English part matches after folding, the owner's own name wins, and a row with no heading takes the one before it, on the same photo or the photo before.
import { describe, expect, it } from "vitest";
import { canonicalSections, normalizeSections, sectionParts } from "../../workers/phase1-foundation/src/onboarding/section-names";

describe("section names", () => {
  it("splits a heading into Arabic and English by script", () => {
    expect(sectionParts("المشروبات الساخنة Hot Drinks")).toEqual({ ar: "المشروبات الساخنة", en: "Hot Drinks" });
    expect(sectionParts("Tea & Herbal الشاي والأعشاب")).toEqual({ ar: "الشاي والأعشاب", en: "Tea Herbal" });
    expect(sectionParts("الحلويات")).toEqual({ ar: "الحلويات", en: "" });
  });

  it("merges the Arabic-only, English-only and bilingual spellings of one section, with diacritics, alef variants and word order folded", () => {
    const names = canonicalSections(["المشروبات الساخنة", "المشروبات الساخنة Hot Drinks", "Hot  drinks", "الحلويات", "الحلويات Desserts", "وجبات الإفطار Breakfast", "الإفطار وجبات", "الإفطار وجبات", "المَشروبات الباردة", "المشروبات الباردة Cold Drinks", "الْحَلَوِيَّات"]);
    expect([...new Set(names.values())]).toEqual(["المشروبات الساخنة Hot Drinks", "الحلويات Desserts", "وجبات الإفطار Breakfast", "المشروبات الباردة Cold Drinks"]);
    expect(names.get("الإفطار وجبات")).toBe("وجبات الإفطار Breakfast");
  });

  it("keeps different sections apart, even when they share a word", () => {
    const names = canonicalSections(["Hot Drinks", "Cold Drinks", "المشروبات الساخنة", "المشروبات الباردة"]);
    expect(new Set(names.values()).size).toBe(4);
  });

  it("uses the owner's own section text for the section it names", () => {
    const names = canonicalSections(["المشروبات الساخنة Hot Drinks"], ["Hot Drinks"]);
    expect(names.get("المشروبات الساخنة Hot Drinks")).toBe("Hot Drinks");
  });

  it("gives a row with no heading the heading of the row before it, from the photo before too (not from or into a PDF's text), and lists the sections in order", () => {
    const a = {}, b = {};
    const rows = [{ row: { section: "Hot Drinks" }, image: a }, { row: {}, image: a }, { row: { section: "المشروبات الباردة" }, image: a }, { row: {}, image: a },
      { row: {}, image: b }, { row: { section: "المشروبات الباردة Cold Drinks" }, image: b }, { row: {} }];
    const { raw, sections } = normalizeSections(rows, ["Desserts"]);
    expect(raw.map((entry) => entry.row.section)).toEqual(["Hot Drinks", "Hot Drinks", "المشروبات الباردة Cold Drinks", "المشروبات الباردة Cold Drinks", "المشروبات الباردة Cold Drinks", "المشروبات الباردة Cold Drinks", undefined]);
    expect(sections).toEqual(["Desserts", "Hot Drinks", "المشروبات الباردة Cold Drinks"]);
  });

  it("carries a section on to the first rows of the next screenshot that print no heading, but not between a PDF's text and a photo", () => {
    const first = {}, second = {}, third = {};
    const rows = [{ row: { section: "Breakfast" } }, { row: {}, image: first }, { row: { section: "Sourdough" }, image: first }, { row: {}, image: second }, { row: {}, image: third }];
    expect(normalizeSections(rows, []).raw.map((entry) => entry.row.section)).toEqual(["Breakfast", undefined, "Sourdough", "Sourdough", "Sourdough"]);
  });
});
