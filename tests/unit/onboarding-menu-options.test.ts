// Covers the menu reader's options (onboarding/menu-options.ts, bot/openrouter.ts extractMenuRows): what GLM returns for sizes, extras with a
// price added and choices becomes catalog option groups checked by validateOptions and the 8192-byte options cap; invalid groups are dropped and noted;
// item-window details are checked by validateDetails; the importer's cell says what it can and the row says what it cannot.
import { describe, expect, it } from "vitest";
import { readDetails, readOptionGroups, optionsCell } from "../../workers/phase1-foundation/src/onboarding/menu-options";
import { toImportRow } from "../../workers/phase1-foundation/src/onboarding/import-rows";
import { validateCatalogInputForLanguage, validateOptions, CATALOG_OPTIONS_MAX_BYTES, catalogOptionsBytes } from "../../workers/phase1-foundation/src/domain/catalog-validation";
import { openRouterTextModel, type OpenRouterEnv } from "../../workers/phase1-foundation/src/bot/openrouter";
import { ModelUnavailableError } from "../../workers/phase1-foundation/src/bot/models";

function fakeApi(content: unknown) {
  const calls: Array<{ body: Record<string, unknown> }> = [];
  const api = { fetch: async (_url: string, init: RequestInit) => { calls.push({ body: JSON.parse(String(init.body)) }); return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] })); } };
  return { calls, env: { OPENROUTER_API_KEY: "k", AI_MODELS_ENABLED: "true", OPENROUTER_API: api as unknown as NonNullable<OpenRouterEnv["OPENROUTER_API"]> } satisfies OpenRouterEnv };
}

describe("options read from the menu", () => {
  it("maps sizes, extras with a price added and choices to catalog groups the page's validators accept", () => {
    const { groups, notes } = readOptionGroups({ nameAr: "شاورما فراخ", priceMinor: 4500, sizes: [{ label: "صغير", priceMinor: 4500 }, { label: "كبير", priceMinor: 6500 }],
      options: [{ title: "إضافات", multi: true, choices: [{ label: "جبنة", plusMinor: 1000 }, { label: "بطاطس" }] }] }, "ar");
    expect(notes).toEqual([]);
    expect(groups.map((group) => [group.title, group.selection])).toEqual([[{ en: "Size", ar: "الحجم" }, "single"], [{ ar: "إضافات" }, "multi"]]);
    expect(groups[0]!.values).toEqual([{ label: { ar: "صغير" }, priceMinorDelta: 0 }, { label: { ar: "كبير" }, priceMinorDelta: 2000 }]);
    expect(groups[1]!.values).toEqual([{ label: { ar: "جبنة" }, priceMinorDelta: 1000 }, { ar: "بطاطس" }]);
    expect(() => validateOptions(groups, "ar")).not.toThrow();
    // saves as given: the whole row passes the catalog's own validator
    expect(() => validateCatalogInputForLanguage({ categories: [], products: [{ id: "p", productCode: "c", title: { ar: "شاورما" }, options: groups, priceMinor: 4500, visible: true, priceVisible: true, status: "available" } as never] }, "ar")).not.toThrow();
  });

  it("copies a text into the page's language when it is written in the other script, as the importer shares a group title", () => {
    const { groups } = readOptionGroups({ nameEn: "Wrap", options: [{ title: "Extras", multi: true, choices: [{ label: "Cheese", plusMinor: 1000 }, { label: "Fries" }] }] }, "ar");
    expect(groups[0]!.title).toEqual({ en: "Extras", ar: "Extras" });
    expect(() => validateOptions(groups, "ar")).not.toThrow();
  });

  it("drops a group the validators or the plain-text rule refuse, and says so; keeps the rest", () => {
    const { groups, notes } = readOptionGroups({ nameEn: "Wrap", priceMinor: 1000, options: [{ title: "Bad", choices: [{ label: "<b>x</b>" }, { label: "a\\b" }] }, { title: "Sauce", choices: [{ label: "Garlic" }, { label: "<script>" }] }] }, "en");
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ title: { en: "Sauce" }, values: [{ en: "Garlic" }] });
    expect(notes).toEqual(["options_dropped"]);
  });

  it("keeps a row's options within the 8192-byte cap, dropping the groups that do not fit", () => {
    const choices = (prefix: string) => Array.from({ length: 12 }, (_, index) => ({ label: `${prefix}${"ا".repeat(53)}${index}`, plusMinor: 1000 }));
    const options = Array.from({ length: 6 }, (_, index) => ({ title: `Group ${index}`, multi: true, choices: choices(`g${index}`) }));
    // Arabic names on an English page are copied into en as well, so each choice is written twice
    const { groups, notes } = readOptionGroups({ nameEn: "Big", priceMinor: 1000, options }, "en");
    expect(notes).toContain("options_over_cap");
    expect(groups.length).toBeGreaterThan(0);
    expect(groups.length).toBeLessThan(6);
    expect(catalogOptionsBytes(groups)).toBeLessThanOrEqual(CATALOG_OPTIONS_MAX_BYTES);
  });

  it("leaves sizes out, and says so, when the row has no price to measure them from", () => {
    expect(readOptionGroups({ nameEn: "Latte", sizes: [{ label: "S", priceMinor: 1000 }, { label: "L", priceMinor: 1500 }] }, "en")).toEqual({ groups: [], notes: ["sizes_need_price"] });
  });

  it("writes the importer's cell and says when it cannot hold the groups (extras to tick, a separator in a name)", () => {
    const row = toImportRow({ nameEn: "Wrap", priceMinor: 4500, sizes: [{ label: "S", priceMinor: 4500 }, { label: "L", priceMinor: 5500 }] }, "photo", [], "en");
    expect(row.values["option groups"]).toBe("Size:S=0|L=10");
    expect(row.notes).toEqual([]);
    const extras = toImportRow({ nameEn: "Wrap", priceMinor: 4500, options: [{ title: "Extras", multi: true, choices: [{ label: "Cheese", plusMinor: 1000 }, { label: "Egg" }] }] }, "photo", [], "en");
    expect(extras.values["option groups"]).toBe("Extras:Cheese=10|Egg");
    expect(extras.notes).toEqual(["options_csv_lossy"]);
    expect(optionsCell(readOptionGroups({ nameEn: "x", options: [{ title: "Sauce", choices: [{ label: "A;B" }, { label: "C" }] }] }, "en").groups, "en").lossy).toBe(true);
  });

  it("reads item-window details only when printed, and drops them all, noted, when the catalog's validator refuses", () => {
    expect(readDetails({ nameEn: "x" }, "en")).toEqual({ notes: [] });
    const { details, notes } = readDetails({ nameEn: "x", tags: ["Spicy"], includes: ["Fries", "Drink"], facts: [{ label: "Calories", value: "350" }] }, "en");
    expect(notes).toEqual([]);
    expect(details).toEqual({ tags: [{ en: "Spicy" }], facts: [{ label: { en: "Calories" }, value: { en: "350" } }], includes: [{ en: "Fries" }, { en: "Drink" }] });
    expect(readDetails({ nameEn: "x", tags: Array.from({ length: 7 }, (_, index) => `t${index}`) }, "en").notes).toEqual(["details_dropped"]);
  });
});

describe("GLM menu extraction of options (extractMenuRows)", () => {
  const image = { bytes: new Uint8Array([1]).buffer, mimeType: "image/jpeg" };
  it("keeps sizes, extras with the amount added, choices, tags, includes and facts, in piastres, and cuts the shapes it does not know", async () => {
    const { calls, env } = fakeApi({ rows: [{ section: "ساندوتشات", nameAr: "شاورما فراخ", sizes: [{ label: "كبير", price: 65 }, { label: "صغير", price: 45 }, { label: "بدون سعر" }],
      options: [{ title: "إضافات", multi: true, choices: [{ label: "جبنة", plus: 10 }, { label: "بطاطس", plus: "عشرة" }, { label: "" }] }, { title: "فاضي", choices: [] }, "junk"],
      tags: ["حار"], includes: ["بطاطس"], facts: [{ label: "سعرات", value: "350" }, { label: "x" }], discount: 99 }, { nameEn: "" }] });
    const rows = await openRouterTextModel(env).extractMenuRows(image, { batch: false });
    expect(rows).toEqual([{ section: "ساندوتشات", nameAr: "شاورما فراخ", priceMinor: 4500, sizes: [{ label: "كبير", priceMinor: 6500 }, { label: "صغير", priceMinor: 4500 }],
      options: [{ title: "إضافات", multi: true, choices: [{ label: "جبنة", plusMinor: 1000 }, { label: "بطاطس" }] }], tags: ["حار"], includes: ["بطاطس"], facts: [{ label: "سعرات", value: "350" }] }]);
    expect(JSON.stringify(calls[0]!.body.messages)).toContain("بالجبنة +10");
    expect(calls[0]!.body).toMatchObject({ max_tokens: 40000, reasoning: { effort: "medium" } });
  });

  it("treats a failing API as no model", async () => {
    const api = { fetch: async () => new Response("{}", { status: 500 }) };
    await expect(openRouterTextModel({ OPENROUTER_API_KEY: "k", AI_MODELS_ENABLED: "true", OPENROUTER_API: api as never }).extractMenuRows(image, { batch: false })).rejects.toBeInstanceOf(ModelUnavailableError);
  });
});
