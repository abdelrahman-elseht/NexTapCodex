// Covers writing the other language of a one-language menu (onboarding/menu-translate.ts, run by menu.ts) with a fake writer model: calls of up to 50 names, answers dropped when the
// catalog's validators or the plain-text rule refuse them, the source script never copied into the other field, written cells marked unsure, the owner's own sections and PDF rows
// never sent, add-on sections following a renamed section, the page's tone passed on, and the writer down or not configured.
import { describe, expect, it, vi } from "vitest";
import { ModelUnavailableError, type ClosedAnswer, type DecisionModel } from "../../workers/phase1-foundation/src/bot/models";
import { OTHER_LANGUAGE_LIMITS, otherLanguagePrompt, parseOtherLanguage } from "../../workers/phase1-foundation/src/bot/openrouter-parse";
import { toImportRow } from "../../workers/phase1-foundation/src/onboarding/import-rows";
import { readMenu } from "../../workers/phase1-foundation/src/onboarding/menu";
import type { ReadAddOn } from "../../workers/phase1-foundation/src/onboarding/menu-extras";
import { NAMES_PER_WRITE_CALL, writeOtherLanguage } from "../../workers/phase1-foundation/src/onboarding/menu-translate";
import { unconfiguredVisionModel, type MenuLanguageEntry, type MenuLanguageStyle, type RawMenuRow, type VisionTextModel, type WrittenMenuLanguage } from "../../workers/phase1-foundation/src/onboarding/models";
// The writer itself is under test here: the common-name list (menu-dictionary.ts, its own test) is switched off so these names still go to the fake writer.
vi.mock("../../workers/phase1-foundation/src/onboarding/menu-dictionary", () => ({ knownOtherLanguage: () => undefined }));

const ARABIC = /^[\p{Script=Arabic}\s]+$/u;
const noExtras = { readProfileFields: async () => ({}), suggestArabicName: async () => null, suggestAddOns: async () => [], suggestDescriptions: async () => [], writeBrandCopy: async () => ({ options: [] }) };
/** A fake writer: `answer` decides each entry's reply; every call's entries and style are kept. */
function writer(answer: (entry: MenuLanguageEntry) => Omit<WrittenMenuLanguage, "key"> | null = () => null) {
  const calls: MenuLanguageEntry[][] = [], styles: MenuLanguageStyle[] = [];
  const vision: VisionTextModel = { ...noExtras, extractMenuRows: async () => [], writeOtherLanguage: async (entries, style) => {
    calls.push(entries); styles.push(style);
    return entries.flatMap((entry) => { const reply = answer(entry); return reply ? [{ key: entry.key, ...reply }] : []; });
  } };
  return { vision, calls, styles };
}
const photoRow = (row: RawMenuRow, unsure: Parameters<typeof toImportRow>[2] = []) => toImportRow(row, "photo", unsure, "en");
/** An Arabic stand-in for each written entry: "ع" plus its source text length keeps it Arabic-only and plain. */
const arabicOf = (text: string) => `ع${"ب".repeat(Math.min(text.length, 20))}`;
const options = { language: "en" as const, known: [] as string[], style: {}, batch: false };

describe("writeOtherLanguage", () => {
  it("writes the Arabic of an English-only name, description and section, and lists each written cell as AI-written, never unsure", async () => {
    const { vision, calls } = writer((entry) => entry.kind === "section" ? { name: "مشروبات باردة" } : { name: "سبانش لاتيه", description: "قهوة بالحليب المحلى" });
    const rows = [photoRow({ section: "Cold Drinks", nameEn: "SPANISH LATTE", descriptionEn: "Espresso with sweet milk", priceMinor: 9500 }, ["price"])];
    const addOns = [{ group: { id: "g", title: { en: "Extras" }, values: [], selection: "multi", max: 1 }, sections: ["Cold Drinks"], suggested: true, needsPrice: false }] as unknown as ReadAddOn[];
    const out = await writeOtherLanguage(vision, rows, addOns, options);
    const row = out.rows[0]!;
    expect(row.values["name EN"]).toBe("SPANISH LATTE");
    expect(row.values["name AR"]).toBe("سبانش لاتيه");
    expect(row.values["description EN"]).toBe("Espresso with sweet milk");
    expect(row.values["description AR"]).toBe("قهوة بالحليب المحلى");
    expect(row.values.section).toBe("مشروبات باردة Cold Drinks");
    expect(row.unsure).toEqual(["price"]);
    expect(row.aiWritten).toEqual(["name AR", "description AR"]); // the section's written half is not marked at all
    expect(out.addOns[0]!.sections).toEqual(["مشروبات باردة Cold Drinks"]);
    expect(out.counts).toMatchObject({ asked: 3, names: 1, descriptions: 1, sections: 1, dropped: 0, calls: 1, unavailable: 0 });
    // The writer is told each text with its language, a section once, and the add-on's English-only title (plan item 4).
    expect(calls[0]).toEqual([
      { key: "i0", kind: "item", name: { lang: "en", text: "SPANISH LATTE" }, description: { lang: "en", text: "Espresso with sweet milk" }, context: "Cold Drinks" },
      { key: "s0", kind: "section", name: { lang: "en", text: "Cold Drinks" } },
      { key: "o0", kind: "item", name: { lang: "en", text: "Extras" }, context: "a menu option or add-on choice" }]);
  });

  it("writes the other language of option titles and choices, each text once, on copies of the rows (plan item 4)", async () => {
    const answers: Record<string, string> = { "Milk": "اللبن", "Oat": "شوفان", "Almond": "لوز", "Sauces": "صوصات", "Mint": "نعناع" };
    const { vision, calls } = writer((entry) => (entry.kind === "item" && answers[entry.name!.text] ? { name: answers[entry.name!.text]! } : null));
    const withMilk = (nameEn: string) => photoRow({ nameEn, nameAr: "قهوة", priceMinor: 5000, options: [{ title: "Milk", multi: false, choices: [{ label: "Oat" }, { label: "Almond", plusMinor: 500 }] }] });
    const rows = [withMilk("Latte"), withMilk("Mocha")];
    const addOns = [{ group: { id: "g", title: { en: "Sauces" }, values: [{ en: "Mint" }], selection: "multi", max: 1 }, sections: [], suggested: true, needsPrice: false }] as unknown as ReadAddOn[];
    const out = await writeOtherLanguage(vision, rows, addOns, options);
    // each text is asked once, though both rows print it
    expect(calls[0]!.map((entry) => entry.name!.text)).toEqual(["Milk", "Oat", "Almond", "Sauces", "Mint"]);
    for (const row of out.rows) {
      expect(row.options[0]!.title).toEqual({ en: "Milk", ar: "اللبن" });
      expect(row.options[0]!.values).toEqual([{ en: "Oat", ar: "شوفان" }, { label: { en: "Almond", ar: "لوز" }, priceMinorDelta: 500 }]);
      expect(row.values["option groups"]).toBe("Milk:Oat|Almond=5"); // the importer cell holds the page's language
    }
    expect(out.addOns[0]!.group.title).toEqual({ en: "Sauces", ar: "صوصات" });
    expect(out.addOns[0]!.group.values).toEqual([{ en: "Mint", ar: "نعناع" }]);
    expect(out.counts.options).toBe(8);
    // the input rows are left as they were
    expect(rows[0]!.options[0]!.title).toEqual({ en: "Milk" });
  });

  it("writes the English of an Arabic-only item, and leaves a row that already has both languages alone", async () => {
    const { vision, calls } = writer(() => ({ name: "Mocha" }));
    const rows = [photoRow({ nameAr: "موكا", priceMinor: 5000 }), photoRow({ nameAr: "لاتيه", nameEn: "Latte", priceMinor: 6000 })];
    const out = await writeOtherLanguage(vision, rows, [], options);
    expect(out.rows[0]!.values["name EN"]).toBe("Mocha");
    expect(out.rows[0]!.unsure).toEqual([]);
    expect(out.rows[0]!.aiWritten).toEqual(["name EN"]);
    expect(out.rows[1]).toEqual(rows[1]);
    expect(calls[0]!.map((entry) => entry.key)).toEqual(["i0"]);
  });

  it("asks in calls of up to 50 names, each section once, and keeps every answer in place", async () => {
    const total = 230;
    const { vision, calls } = writer((entry) => ({ name: arabicOf(entry.name!.text) }));
    const rows = Array.from({ length: total }, (_, index) => photoRow({ section: index % 2 ? "Hot Drinks" : "Cold Drinks", nameEn: `Item ${index}`, priceMinor: 1000 }));
    const out = await writeOtherLanguage(vision, rows, [], options);
    // 230 items and 2 sections are 232 names: 50, 50, 50, 50, 32
    expect(calls.map((part) => part.length)).toEqual([NAMES_PER_WRITE_CALL, NAMES_PER_WRITE_CALL, NAMES_PER_WRITE_CALL, NAMES_PER_WRITE_CALL, 32]);
    expect(calls.flat().filter((entry) => entry.kind === "section")).toHaveLength(2);
    expect(out.counts).toMatchObject({ asked: 232, names: total, sections: 2, calls: 5 });
    expect(out.rows.every((row) => ARABIC.test(row.values["name AR"]))).toBe(true);
    expect(out.rows[7]!.values.section).toMatch(/Hot Drinks$/);
  });

  it("drops what the validators or the plain-text rule refuse, never copies the source script, and leaves the cell empty", async () => {
    const replies: Record<string, Omit<WrittenMenuLanguage, "key">> = {
      copy: { name: "SPANISH LATTE" },                       // the source again
      mixed: { name: "Latte لاتيه" },                         // the source script inside the other field
      markup: { name: "<b>سبانش</b>" },                       // not plain text
      long: { name: "ل".repeat(201) },                        // over the catalog's 200-character title
      quote: { name: 'سبانش "لاتيه"' },
      ok: { name: "سبانش لاتيه" },
      desccopy: { name: "موكا", description: "Chocolate coffee" },  // a good name, a description in the source script
    };
    const { vision } = writer((entry) => replies[entry.name!.text.toLowerCase().replace(/ /g, "")] ?? null);
    const names = ["copy", "mixed", "markup", "long", "quote", "ok", "descCopy"];
    const rows = names.map((name) => photoRow({ nameEn: name, ...(name === "descCopy" ? { descriptionEn: "Chocolate coffee" } : {}), priceMinor: 1000 }));
    const out = await writeOtherLanguage(vision, rows, [], options);
    expect(out.rows.map((row) => row.values["name AR"])).toEqual(["", "", "", "", "", "سبانش لاتيه", "موكا"]);
    expect(out.rows[6]!.values["description AR"]).toBe("");
    expect(out.rows[6]!.aiWritten).toEqual(["name AR"]);
    expect(out.rows.filter((row) => row.aiWritten?.length).length).toBe(2);
    expect(out.rows.every((row) => row.unsure.length === 0)).toBe(true);
    expect(out.counts).toMatchObject({ names: 2, descriptions: 0, dropped: 6 });
    for (const row of out.rows) for (const [kind, other] of [["name AR", "name EN"], ["description AR", "description EN"]] as const) {
      if (row.values[kind]) expect(row.values[kind]).not.toMatch(/\p{Script=Latin}/u);
      expect(row.values[other]).not.toMatch(/\p{Script=Arabic}/u);
    }
  });

  it("drops a section the writer copies or mixes, and keeps the section as read", async () => {
    const { vision } = writer(() => ({ name: "Cold Drinks" }));
    const out = await writeOtherLanguage(vision, [photoRow({ section: "Cold Drinks", nameAr: "موكا", nameEn: "Mocha", priceMinor: 1 })], [], options);
    expect(out.rows[0]!.values.section).toBe("Cold Drinks");
    expect(out.counts).toMatchObject({ sections: 0, dropped: 1 });
  });

  it("never sends the owner's own section names or a PDF's rows, and an owner section keeps its text", async () => {
    const { vision, calls } = writer(() => ({ name: "مشروبات باردة" }));
    const rows = [photoRow({ section: "Cold Drinks", nameAr: "موكا", nameEn: "Mocha", priceMinor: 1 }), toImportRow({ section: "Sandwiches", nameEn: "Club", priceMinor: 100 }, "pdf_text", [], "en")];
    const out = await writeOtherLanguage(vision, rows, [], { ...options, known: ["cold  drinks"] });
    expect(calls).toEqual([]);
    expect(out.rows.map((row) => row.values.section)).toEqual(["Cold Drinks", "Sandwiches"]);
    expect(out.counts).toMatchObject({ asked: 0, calls: 0 });
  });

  it("passes the page's tone and language style to the writer", async () => {
    const { vision, styles } = writer();
    await writeOtherLanguage(vision, [photoRow({ nameEn: "Latte", priceMinor: 1 })], [], { ...options, style: { tone: "premium", languageStyle: "arabic" } });
    expect(styles).toEqual([{ tone: "premium", languageStyle: "arabic" }]);
    expect(otherLanguagePrompt({ tone: "premium" })).toContain("The page's tone is premium");
    expect(otherLanguagePrompt({})).toContain("Egyptian cafés");
    expect(otherLanguagePrompt({})).not.toContain("tone is");
    expect(OTHER_LANGUAGE_LIMITS.maxTokens).toBeGreaterThan(4500);
  });

  it("leaves the other language empty when the writer is down, and for a call that failed only that call", async () => {
    const down: VisionTextModel = { ...noExtras, extractMenuRows: async () => [], writeOtherLanguage: async () => { throw new ModelUnavailableError("text"); } };
    const rows = [photoRow({ nameEn: "Latte", priceMinor: 1 })];
    const out = await writeOtherLanguage(down, rows, [], options);
    expect(out.rows).toEqual(rows);
    expect(out.counts).toMatchObject({ asked: 1, calls: 1, unavailable: 1, names: 0 });
    let call = 0;
    const flaky: VisionTextModel = { ...down, writeOtherLanguage: async (entries) => { call += 1; if (call === 1) throw new ModelUnavailableError("text"); return entries.map((entry) => ({ key: entry.key, name: "ع" })); } };
    const many = Array.from({ length: 3 * NAMES_PER_WRITE_CALL }, (_, index) => photoRow({ nameEn: `Item ${index}`, priceMinor: 1 }));
    const partial = await writeOtherLanguage(flaky, many, [], options);
    expect(partial.rows.filter((row) => row.values["name AR"]).length).toBe(2 * NAMES_PER_WRITE_CALL);
    expect(partial.counts).toMatchObject({ calls: 3, unavailable: 1, names: 2 * NAMES_PER_WRITE_CALL });
  });

  it("is a stand-in that throws ModelUnavailableError when no model is configured", async () => {
    await expect(unconfiguredVisionModel.writeOtherLanguage([], {}, { batch: false })).rejects.toBeInstanceOf(ModelUnavailableError);
  });

  it("does not let a thrown error other than the model being down hide", async () => {
    const broken: VisionTextModel = { ...noExtras, extractMenuRows: async () => [], writeOtherLanguage: async () => { throw new TypeError("bug"); } };
    await expect(writeOtherLanguage(broken, [photoRow({ nameEn: "Latte", priceMinor: 1 })], [], options)).rejects.toThrow("bug");
  });

  it("checks a title the way the catalog does for an Arabic page (the page's language is required)", async () => {
    const { vision } = writer(() => ({ name: "Mocha" }));
    const out = await writeOtherLanguage(vision, [toImportRow({ nameAr: "موكا", priceMinor: 1 }, "photo", [], "ar")], [], { ...options, language: "ar" });
    expect(out.rows[0]!.values).toMatchObject({ "name AR": "موكا", "name EN": "Mocha" });
  });
});

describe("parseOtherLanguage", () => {
  const entries: MenuLanguageEntry[] = [{ key: "i0", kind: "item", name: { lang: "en", text: "Latte" }, description: { lang: "en", text: "Milk coffee" } }, { key: "s0", kind: "section", name: { lang: "ar", text: "ساخن" } }];
  it("keeps only the language opposite to the source, and only keys that were sent", () => {
    expect(parseOtherLanguage({ items: [
      { key: "i0", name: "لاتيه", description: "Milk coffee" }, { key: "s0", name: "Hot" }, { key: "zz", name: "ع" }, { key: "i0", name: "تاني" }] }, entries))
      .toEqual([{ key: "i0", name: "لاتيه" }, { key: "s0", name: "Hot" }]);
    expect(parseOtherLanguage(null, entries)).toEqual([]);
    // GLM sometimes echoes the input's shape ({lang, text}) for a whole call (live 2026-12-20): the text is read, the language still checked
    expect(parseOtherLanguage({ items: [{ key: "i0", name: { lang: "ar", text: "لاتيه" }, description: { lang: "ar", text: "Milk coffee" } }, { key: "s0", name: { lang: "en", text: "ساخن" } }] }, entries))
      .toEqual([{ key: "i0", name: "لاتيه" }]);
    expect(parseOtherLanguage({ items: [{ key: "s0", name: "ساخن" }] }, entries)).toEqual([]);
  });
});

describe("the menu reader with a one-language menu", () => {
  const answer = (questionId: string, ...ranked: Array<[string, number]>): ClosedAnswer => ({ questionId, ranked: ranked.map(([optionId, confidence]) => ({ optionId, confidence })) });
  const page = [answer("guard", ["clean", 0.98]), answer("kind", ["menu_page", 0.95]), answer("readable", ["yes", 0.92]), answer("prices", ["yes", 0.94])];
  const decision: DecisionModel = { classify: async (input) => input.purpose === "menu.review" ? input.questions.map((question) => answer(question.id, [question.options[0]!.id, 0.95])) : page };
  const photo = { id: "p", name: "p.jpg", mimeType: "image/jpeg", bytes: new TextEncoder().encode("p").buffer as ArrayBuffer };
  const menu: RawMenuRow[] = [{ section: "Cold Drinks", nameEn: "SPANISH LATTE", priceMinor: 9500 }, { section: "Cold Drinks", nameEn: "ICED MOCHA", priceMinor: 9000 }];

  it("fills the Arabic in the rows and the CSV, keeps the English as read, and reports counts only", async () => {
    const { vision, styles } = writer((entry) => ({ name: entry.kind === "section" ? "مشروبات باردة" : entry.name!.text === "SPANISH LATTE" ? "سبانش لاتيه" : "موكا مثلج" }));
    const result = await readMenu({ decision, vision: { ...vision, extractMenuRows: async () => menu } }, { images: [photo], sections: [], batch: false, tone: "friendly" });
    expect(result.rows.map((row) => [row.values["name EN"], row.values["name AR"], row.values.section, `${row.unsure.join()}|${row.aiWritten?.join()}`])).toEqual([
      ["SPANISH LATTE", "سبانش لاتيه", "مشروبات باردة Cold Drinks", "|name AR"], ["ICED MOCHA", "موكا مثلج", "مشروبات باردة Cold Drinks", "|name AR"]]);
    expect(result.csv).toContain("SPANISH LATTE,سبانش لاتيه");
    expect(result.written).toEqual({ asked: 3, names: 2, descriptions: 0, sections: 1, dropped: 0, calls: 1, unavailable: 0, fromList: 0, options: 0 });
    expect(styles).toEqual([{ tone: "friendly" }]);
    expect(result.reviewed).toBe(true);
  });

  it("leaves the Arabic empty and the review result untouched when the writer is down or not configured", async () => {
    const result = await readMenu({ decision, vision: { ...unconfiguredVisionModel, extractMenuRows: async () => menu } }, { images: [photo], sections: [], batch: false });
    expect(result.rows.map((row) => [row.values["name AR"], row.values.section, row.unsure.join()])).toEqual([["", "Cold Drinks", ""], ["", "Cold Drinks", ""]]);
    expect(result.reviewed).toBe(true);
    expect(result.written).toMatchObject({ asked: 3, calls: 1, unavailable: 1, names: 0 });
  });
});
