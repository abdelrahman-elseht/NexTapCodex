// Covers the common café names list (onboarding/menu-dictionary.ts) and its use by the other-language writer (menu-translate.ts): a whole listed name or heading
// gets its other language from the list with no writer call, a longer name that only contains a listed one still goes to the writer, and an item with a
// listed name still sends its description.
import { describe, expect, it } from "vitest";
import { toImportRow } from "../../workers/phase1-foundation/src/onboarding/import-rows";
import { dictionarySize, knownOtherLanguage } from "../../workers/phase1-foundation/src/onboarding/menu-dictionary";
import { writeOtherLanguage } from "../../workers/phase1-foundation/src/onboarding/menu-translate";
import { arabicCopyProblem } from "../../workers/phase1-foundation/src/domain/arabic-copy";
import type { MenuLanguageEntry, RawMenuRow, VisionTextModel } from "../../workers/phase1-foundation/src/onboarding/models";

const noExtras = { readProfileFields: async () => ({}), suggestArabicName: async () => null, suggestAddOns: async () => [], suggestDescriptions: async () => [], writeBrandCopy: async () => ({ options: [] }), extractMenuRows: async () => [] };
const row = (raw: RawMenuRow) => toImportRow(raw, "photo", [], "en");
const options = { language: "en" as const, known: [] as string[], style: {}, batch: false };

describe("common café names list", () => {
  it("knows common add-on, size and option words, and falls back to item names for a choice (plan item 4)", () => {
    expect(knownOtherLanguage("choice", "Oat milk", "en")).toBe("لبن شوفان");
    expect(knownOtherLanguage("choice", "large", "en")).toBe("كبير");
    expect(knownOtherLanguage("choice", "إضافات", "ar")).toBe("Extras");
    expect(knownOtherLanguage("choice", "Espresso", "en")).toBe("إسبريسو");
    expect(knownOtherLanguage("item", "Oat milk", "en")).toBeUndefined();
  });

  it("knows whole names both ways, folding case, alef and ya forms, never part of a longer name", () => {
    expect(knownOtherLanguage("item", "SPANISH LATTE", "en")).toBe("سبانش لاتيه");
    expect(knownOtherLanguage("item", "spanish latte", "en")).toBe("سبانش لاتيه");
    expect(knownOtherLanguage("item", "اسبريسو", "ar")).toBe("Espresso");
    expect(knownOtherLanguage("item", "إسبريسو", "ar")).toBe("Espresso");
    expect(knownOtherLanguage("item", "Pistachio Spanish Latte", "en")).toBeUndefined();
    expect(knownOtherLanguage("section", "Cold Drinks", "en")).toBe("مشروبات باردة");
    expect(knownOtherLanguage("section", "Spanish Latte", "en")).toBeUndefined();
  });

  it("writes only clean Arabic", () => {
    expect(dictionarySize.items).toBeGreaterThan(50);
    for (const name of ["Espresso", "Cold Brew", "Iced Spanish Latte", "Hot Chocolate", "Club Sandwich", "Caesar Salad"]) {
      const ar = knownOtherLanguage("item", name, "en")!;
      expect(arabicCopyProblem(ar), name).toBeNull();
    }
  });

  it("fills listed names and headings with no writer call, and sends only what the list does not hold", async () => {
    const calls: MenuLanguageEntry[][] = [];
    const vision: VisionTextModel = { ...noExtras, writeOtherLanguage: async (entries) => { calls.push(entries); return entries.map((entry) => ({ key: entry.key, name: "اسم من الكاتب", description: "وصف من الكاتب" })); } };
    const rows = [row({ section: "Cold Drinks", nameEn: "ICED MOCHA", priceMinor: 9000 }), row({ section: "Cold Drinks", nameEn: "Lotus Frappe", priceMinor: 9500 }),
      row({ section: "Cold Drinks", nameEn: "Latte", descriptionEn: "Espresso with steamed milk", priceMinor: 8000 })];
    const out = await writeOtherLanguage(vision, rows, [], options);
    expect(out.rows.map((entry) => entry.values["name AR"])).toEqual(["آيس موكا", "اسم من الكاتب", "لاتيه"]);
    expect(out.rows[2]!.values["description AR"]).toBe("وصف من الكاتب");
    expect(out.rows[0]!.values.section).toBe("مشروبات باردة Cold Drinks");
    expect(calls).toHaveLength(1);
    expect(calls[0]!.map((entry) => [entry.kind, entry.name?.text, entry.description?.text])).toEqual([["item", "Lotus Frappe", undefined], ["item", undefined, "Espresso with steamed milk"]]);
    expect(out.counts).toMatchObject({ asked: 2, fromList: 3, calls: 1 });
  });

  it("makes no writer call when the list holds every name", async () => {
    let called = 0;
    const vision: VisionTextModel = { ...noExtras, writeOtherLanguage: async () => { called += 1; return []; } };
    const out = await writeOtherLanguage(vision, [row({ section: "Hot Drinks", nameEn: "Espresso", priceMinor: 5000 })], [], options);
    expect(called).toBe(0);
    expect(out.rows[0]!.values["name AR"]).toBe("إسبريسو");
  });
});
