// Covers the Arabic copy rules (domain/arabic-copy.ts) and how the writer's calls use them (bot/openrouter.ts): a field with Persian or Urdu letters, Latin words
// (other than the owner's brand or name) or another script is rejected, the call is asked once more, and then only the bad field is dropped.
import { describe, expect, it } from "vitest";
import { arabicCopyProblem, emptyProblem } from "../../workers/phase1-foundation/src/domain/arabic-copy";
import { openRouterTextModel, type OpenRouterEnv, type UsageEntry } from "../../workers/phase1-foundation/src/bot/openrouter";

describe("Arabic copy rules", () => {
  it("refuses brackets that do not pair and a lone letter standing as a word (run 3, P2), but keeps a written-apart و", () => {
    expect(arabicCopyProblem("بيض مخفوق ويدجز - هاش براون)")).toBe("unbalanced_brackets");
    expect(arabicCopyProblem("توست (جبنة")).toBe("unbalanced_brackets");
    expect(arabicCopyProblem("توست [جبنة)")).toBe("unbalanced_brackets");
    expect(arabicCopyProblem("توست (جبنة رومي) مع خيار")).toBeNull();
    expect(arabicCopyProblem("قهوة س ساخنة")).toBe("stray_letter");
    expect(arabicCopyProblem("قهوة و شاي")).toBeNull();
    expect(arabicCopyProblem("وجبة ٢ قطعة")).toBeNull();
    expect(arabicCopyProblem("مَكان هادئ")).toBeNull();
  });

  it("refuses a letter three times running and letters run together past any real word, but keeps long real words", () => {
    expect(arabicCopyProblem("قهوووة ساخنة")).toBe("repeated_letter");
    expect(arabicCopyProblem("كابتشينوبالحليبالساخنجدا")).toBe("overlong_word");
    expect(arabicCopyProblem("والمشروبات الساخنة")).toBeNull();
    expect(arabicCopyProblem("بالشوكولاتة والكراميل")).toBeNull();
    expect(arabicCopyProblem("مشروبات ٢٠٠٠ مل")).toBeNull();
  });

  it("accepts standard Arabic with marks, digits, punctuation and Egyptian wording", () => {
    for (const ok of ["قهوة ساخنة", "كابتشينو بالحليب", "مَكان هادئ، للجميع!", "ـ مشروبات باردة", "فرع ٢ في المعادي", "سندوتش الجبنة 3 قطع", "إسبريسو وأيس لاتيه", "مأكولات بحرية مستوى عالي"])
      expect(arabicCopyProblem(ok), ok).toBeNull();
  });

  it.each(["ی", "ک", "گ", "پ", "چ", "ژ", "ڤ", "ٹ", "ڈ", "ڑ", "ں", "ھ", "ہ", "ے"])("rejects the non-Arabic letter %s", (letter) => {
    expect(arabicCopyProblem(`قهو${letter} ساخنة`)).toBe("persian_or_urdu_letter");
  });

  it("rejects Latin script and other scripts in Arabic text, unless the word is a name the owner gave", () => {
    expect(arabicCopyProblem("مطعم Griffin")).toBe("latin_script");
    expect(arabicCopyProblem("مطعم جريفين cafe")).toBe("latin_script");
    expect(arabicCopyProblem("قهوة кофе")).toBe("other_script");
    expect(arabicCopyProblem("قهوة 咖啡")).toBe("other_script");
    expect(arabicCopyProblem("مطعم Griffin", ["Griffin"])).toBeNull();
    expect(arabicCopyProblem("مطعم griffin الجميل", ["Griffin Cafe"])).toBeNull();
    expect(arabicCopyProblem("مطعم Griffins", ["Griffin"])).toBe("latin_script"); // a different word is not the name
    expect(arabicCopyProblem("مطعم Griffin و Pizza", ["Griffin"])).toBe("latin_script");
  });

  it("treats a missing or blank required title or name as empty", () => {
    expect(emptyProblem("")).toBe(true);
    expect(emptyProblem("  ")).toBe(true);
    expect(emptyProblem(undefined)).toBe(true);
    expect(emptyProblem("x")).toBe(false);
  });
});

function api(...answers: unknown[]) {
  const calls: unknown[] = [];
  const fake = { fetch: async () => { const content = answers[Math.min(calls.length, answers.length - 1)]; calls.push(content);
    return new Response(JSON.stringify({ provider: "Wafer", choices: [{ message: { content: JSON.stringify(content) } }] })); } };
  return { calls, env: { OPENROUTER_API_KEY: "k", AI_MODELS_ENABLED: "true", OPENROUTER_API: fake as unknown as NonNullable<OpenRouterEnv["OPENROUTER_API"]> } satisfies OpenRouterEnv };
}
const brandInput = { businessName: "Griffin", tones: ["friendly"], languages: ["ar", "en"] as Array<"ar" | "en">, amenities: [], ownerText: [], about: true, services: [{ id: "events", name: "events" }],
  limits: { aboutHeading: 40, aboutBody: 500, serviceTitle: 32, serviceDescription: 125, actionLabel: 18 } };

describe("the writer's calls and the Arabic copy rules", () => {
  it("asks the brand writer once more when Arabic has a Persian letter, keeps the cleaner answer, and allows the business name in Latin", async () => {
    const bad = { options: [{ tone: "friendly", about: { ar: { body: "مطعم گريفين" }, en: { body: "A place" } } }] };
    const good = { options: [{ tone: "friendly", about: { ar: { heading: "مطعم Griffin", body: "مطعم Griffin للقهوة" }, en: { body: "A place" } } }] };
    const { calls, env } = api(bad, good);
    const usage: UsageEntry[] = [];
    const copy = await openRouterTextModel(env, { record: (entry) => usage.push(entry) }).writeBrandCopy(brandInput, { batch: false });
    expect(calls).toHaveLength(2);
    expect(copy.options[0]?.about).toEqual({ ar: { heading: "مطعم Griffin", body: "مطعم Griffin للقهوة" }, en: { body: "A place" } });
    expect(usage.filter((entry) => entry.error?.startsWith("arabic copy"))).toHaveLength(1);
  });

  it("drops only the bad field when the second answer is no better: the Arabic heading goes, the Arabic body and English stay", async () => {
    const answer = { options: [{ tone: "friendly", about: { ar: { heading: "عن المكان ک", body: "مكان هادئ" }, en: { heading: "About", body: "A place" } },
      services: [{ id: "events", ar: { title: "Events", description: "موسيقى" }, en: { title: "Events", description: "Music" } }] }] };
    const { calls, env } = api(answer);
    const copy = await openRouterTextModel(env).writeBrandCopy(brandInput, { batch: false });
    expect(calls).toHaveLength(2); // asked once more, then no more
    expect(copy.options[0]!.about).toEqual({ ar: { body: "مكان هادئ" }, en: { heading: "About", body: "A place" } });
    expect(copy.options[0]!.services).toEqual([{ id: "events", en: { title: "Events", description: "Music" } }]); // the Arabic card has no valid title
  });

  it("does not ask again when the Arabic is clean", async () => {
    const { calls, env } = api({ options: [{ tone: "friendly", about: { ar: { body: "مكان هادئ" }, en: { body: "A place" } } }] });
    await openRouterTextModel(env).writeBrandCopy(brandInput, { batch: false });
    expect(calls).toHaveLength(1);
  });

  it("rejects Persian letters and Latin words in translated names, descriptions and add-ons, and an Arabic name with either", async () => {
    const entries = [{ key: "i1", kind: "item" as const, name: { lang: "en" as const, text: "Coffee" } }, { key: "i2", kind: "item" as const, name: { lang: "en" as const, text: "Tea" }, description: { lang: "en" as const, text: "Hot" } }];
    const written = await openRouterTextModel(api({ written: { i1: "قهوه ک", i2: { name: "شاي", description: "ساخن Hot" } } }).env).writeOtherLanguage(entries, {}, { batch: false });
    expect(written).toEqual([{ key: "i2", name: "شاي" }]);
    const descriptions = await openRouterTextModel(api({ items: [{ key: "a", ar: "قهوة پ", en: "Coffee" }, { key: "b", ar: "شاي ساخن" }] }).env)
      .suggestDescriptions([{ key: "a", name: "Coffee", section: "x" }, { key: "b", name: "Tea", section: "x" }], ["ar", "en"], { batch: false });
    expect(descriptions).toEqual([{ key: "a", en: "Coffee" }, { key: "b", ar: "شاي ساخن" }]);
    const addOns = await openRouterTextModel(api({ categories: [{ key: "k", groups: [{ titleAr: "إضافات", names: [{ ar: "جبنة", en: "Cheese" }, { ar: "چيز" }] }] }] }).env)
      .suggestAddOns([{ key: "k", title: "Sandwiches", items: [] }], ["ar", "en"], { batch: false });
    expect(addOns).toEqual([{ key: "k", groups: [{ titleAr: "إضافات", names: [{ ar: "جبنة", en: "Cheese" }] }] }]);
    expect(await openRouterTextModel(api({ name: "گريفين" }).env).suggestArabicName("Griffin", { batch: false })).toBeNull();
    expect(await openRouterTextModel(api({ name: "جريفين" }).env).suggestArabicName("Griffin", { batch: false })).toBe("جريفين");
    expect(await openRouterTextModel(api({ name: "قهوة ک" }).env).translateName("Coffee", "ar")).toBeNull();
  });
});
