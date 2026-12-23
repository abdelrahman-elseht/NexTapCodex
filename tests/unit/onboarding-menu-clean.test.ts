// Covers the offline clean-up of the rows the vision model returns (onboarding/menu-clean.ts and the rules it runs): app chrome and the NEW badge (menu-chrome.ts),
// price bands and odd decimals (menu-prices.ts), repeats across overlapping screenshots (menu-dedupe.ts), S/D and M/L size columns (menu-sizes.ts), an Extras section
// as add-on groups (menu-extras.ts, trial-catalog.ts), the wiring in readMenu, and the whole chain on a trimmed copy of the real Griffin café truth
// (tests/fixtures/griffin-model-rows.json: rows shaped like the model's output, with its mistakes; griffin-menu-truth-trimmed.json: what they should come out as).
import { describe, expect, it } from "vitest";
import type { ClosedAnswer, DecisionModel } from "../../workers/phase1-foundation/src/bot/models";
import { toImportRow } from "../../workers/phase1-foundation/src/onboarding/import-rows";
import { dropChrome, stripNewBadge } from "../../workers/phase1-foundation/src/onboarding/menu-chrome";
import { cleanRead } from "../../workers/phase1-foundation/src/onboarding/menu-clean";
import { dedupeRows } from "../../workers/phase1-foundation/src/onboarding/menu-dedupe";
import { splitExtras } from "../../workers/phase1-foundation/src/onboarding/menu-extras";
import { priceFlags } from "../../workers/phase1-foundation/src/onboarding/menu-prices";
import { groupSizes } from "../../workers/phase1-foundation/src/onboarding/menu-sizes";
import { readMenu } from "../../workers/phase1-foundation/src/onboarding/menu";
import type { RawMenuRow, VisionTextModel } from "../../workers/phase1-foundation/src/onboarding/models";
import { catalogFromRows } from "../../workers/phase1-foundation/src/onboarding/trial-catalog";
import griffinRows from "../fixtures/griffin-model-rows.json";
import griffinTruth from "../fixtures/griffin-menu-truth-trimmed.json";

const entry = (row: RawMenuRow, image?: object) => ({ row, ...(image ? { image } : {}) });
const named = (rows: RawMenuRow[]) => rows.map((row) => entry(row));

describe("app chrome", () => {
  it.each(["5:06", "11:42 PM", "5:07 5G 63%", "87%", "11 of 20", "19/20", "Ask Gemini", "Ask AI", "Follow", "Following", "Highlights", "Edit profile", "NEW", "Message"])(
    "drops %s read as an unpriced row", (name) => {
      const { kept, dropped } = dropChrome(named([{ nameEn: name }, { nameEn: "LATTE", priceMinor: 9499 }]));
      expect(kept.map((item) => item.row.nameEn)).toEqual(["LATTE"]);
      expect(dropped).toEqual([{ name, reason: "chrome" }]);
    });

  it("drops a row with no name or a name of only digits and symbols, and keeps the other language's name when it is fine", () => {
    const { kept, dropped } = dropChrome(named([{ priceMinor: 1000 }, { nameEn: "12 - 3", priceMinor: 1000 }, { nameEn: "٢٣" }, { nameAr: "٤٥", nameEn: "ESPRESSO", priceMinor: 4999 }]));
    expect(dropped.map((item) => item.reason)).toEqual(["no_name", "not_a_name", "not_a_name"]);
    expect(kept.map((item) => item.row)).toEqual([{ nameEn: "ESPRESSO", priceMinor: 4999 }]);
  });

  it("never drops a priced row as chrome, and keeps a chrome-like name inside a longer one", () => {
    const { kept } = dropChrome(named([{ nameEn: "Menu", priceMinor: 5000 }, { nameEn: "Follow Me Latte" }, { nameEn: "Share Platter", priceMinor: 18000 }]));
    expect(kept.map((item) => item.row.nameEn)).toEqual(["Menu", "Follow Me Latte", "Share Platter"]);
  });

  it("strips a NEW badge, fused or apart, and keeps the item", () => {
    expect([ "NEWUBE MATCHA", "NEW COCONUT STRAWBERRY MOJITO", "NEW: APPLE CEDAR MOJITO", "NEW MANGO MATCHA", "جديد قهوة تركي"].map(stripNewBadge))
      .toEqual(["UBE MATCHA", "COCONUT STRAWBERRY MOJITO", "APPLE CEDAR MOJITO", "MANGO MATCHA", "قهوة تركي"]);
    const { kept } = dropChrome(named([{ nameEn: "NEWUBE BOBA", priceMinor: 12499 }]));
    expect(kept[0]!.row.nameEn).toBe("UBE BOBA");
  });

  it("leaves names that start with the word new alone", () => {
    expect(["NEW YORK CHEESECAKE", "NEWYORK STEAK", "NEWCASTLE BROWN ALE", "New Potatoes", "NEWPORT SALAD", "NEW", "NEW 1"].map(stripNewBadge))
      .toEqual(["NEW YORK CHEESECAKE", "NEWYORK STEAK", "NEWCASTLE BROWN ALE", "New Potatoes", "NEWPORT SALAD", "NEW", "NEW 1"]);
  });
});

describe("price bands", () => {
  const section = (prices: number[], name = "Cortado") => prices.map((priceMinor, index) => entry({ section: name, nameEn: `Item ${index}`, priceMinor }));

  it("flags a price more than 4 times or less than a quarter of its section's median, and keeps the value", () => {
    const rows = section([7999, 8499, 8499, 84999, 8499, 1999]);
    expect(priceFlags(rows)).toEqual([undefined, undefined, undefined, "outlier", undefined, "outlier"]);
    expect(rows[3]!.row.priceMinor).toBe(84999);
  });

  it("does not flag the edge of the band, a menu's own spread, or a section with fewer than 3 priced rows", () => {
    expect(priceFlags(section([10000, 10000, 40000, 2500]))).toEqual([undefined, undefined, undefined, undefined]);
    expect(priceFlags([...section([5000, 5500, 6000], "Coffee"), ...section([30000, 45000, 60000], "Platters")])).toEqual(Array(6).fill(undefined));
    expect(priceFlags(section([5000, 90000]))).toEqual([undefined, undefined]);
  });

  it("flags decimals no menu prints, whole and .99 and .50 and .95 are fine, a size's too", () => {
    const rows = [18444, 18499, 18000, 7950, 9995, 4949, 8001].map((priceMinor, index) => entry({ section: "Crepe", nameEn: `Item ${index}`, priceMinor }));
    expect(priceFlags(rows)).toEqual(["odd_decimals", undefined, undefined, undefined, undefined, undefined, "odd_decimals"]);
    expect(priceFlags([entry({ section: "C", nameEn: "X", priceMinor: 5000, sizes: [{ label: "S", priceMinor: 5000 }, { label: "D", priceMinor: 6437 }] })])).toEqual(["odd_decimals"]);
  });

  it("flags a decimal slip per section, so a cheap section's own prices are not outliers of the menu", () => {
    const rows = [...section([1500, 2000, 1800], "Water"), ...section([15000, 18000, 16000, 150000], "Pasta")];
    expect(priceFlags(rows)).toEqual([undefined, undefined, undefined, undefined, undefined, undefined, "outlier"]);
  });
});

describe("repeats across screenshots", () => {
  const row = (nameEn: string, priceMinor: number, section = "Breakfast", extra: Partial<RawMenuRow> = {}): RawMenuRow => ({ section, nameEn, priceMinor, ...extra });

  it("keeps one of a row with the same normalised name, section and price", () => {
    const { kept, dropped } = dedupeRows(named([row("Japanese Breakfast", 17999), row("JAPANESE  BREAKFAST", 17999), row("Latte", 9499, "Coffee"), row("Latte", 9499, "Coffee")]), ["Breakfast", "Coffee"]);
    expect(kept.map((item) => item.row.nameEn)).toEqual(["Japanese Breakfast", "Latte"]);
    expect(dropped).toEqual([{ name: "JAPANESE  BREAKFAST", reason: "repeat" }, { name: "Latte", reason: "repeat" }]);
  });

  it("keeps the same name at another price or in another section", () => {
    const { kept } = dedupeRows(named([row("Classic Omelette", 14999), row("Classic Omelette", 18999), row("Classic Omelette", 14999, "Sourdough"), row("Classic Omelette", 14999, "Breakfast", { sizes: [{ label: "S", priceMinor: 14999 }, { label: "D", priceMinor: 17999 }] })]), ["Breakfast", "Sourdough"]);
    expect(kept).toHaveLength(4);
  });

  it("drops an unpriced row that is only a section heading", () => {
    const { kept, dropped } = dedupeRows(named([{ section: "Crepe", nameEn: "CREPE" }, { section: "Crepe", nameEn: "OREO CREPE" }, { section: "Cakes", nameAr: "الكيك" }, { section: "Croissant", nameEn: "CROISSANT", priceMinor: 6000 }]), ["Crepe", "Cakes الكيك", "Croissant"]);
    expect(kept.map((item) => item.row.nameEn ?? item.row.nameAr)).toEqual(["OREO CREPE", "CROISSANT"]);
    expect(dropped.map((item) => item.reason)).toEqual(["heading", "heading"]);
  });
});

describe("size columns", () => {
  const coffee = (row: RawMenuRow): RawMenuRow => ({ section: "Coffee Drinks", ...row });
  const sized = (rows: RawMenuRow[]) => groupSizes(named(rows)).map((item) => item.row);

  it("makes S and D one size group, the item's price the smallest, with the labels in full", () => {
    expect(sized([coffee({ nameEn: "TURKISH COFFEE", sizes: [{ label: "S", priceMinor: 4999 }, { label: "D", priceMinor: 6499 }] })])).toEqual([
      coffee({ nameEn: "TURKISH COFFEE", priceMinor: 4999, sizes: [{ label: "Single", priceMinor: 4999 }, { label: "Double", priceMinor: 6499 }] })]);
    expect(sized([coffee({ nameEn: "LATTE", sizes: [{ label: "L", priceMinor: 12000 }, { label: "m", priceMinor: 10000 }, { label: "S", priceMinor: 8000 }] })])[0]!.sizes)
      .toEqual([{ label: "Large", priceMinor: 12000 }, { label: "Medium", priceMinor: 10000 }, { label: "Small", priceMinor: 8000 }]);
    expect(sized([coffee({ nameEn: "LATTE", sizes: [{ label: "M", priceMinor: 10000 }, { label: "L", priceMinor: 12000 }] })])[0]!.sizes!.map((size) => size.label)).toEqual(["Medium", "Large"]);
  });

  it("keeps size labels that are not a known set as printed", () => {
    expect(sized([coffee({ nameEn: "TEA", sizes: [{ label: "Pot", priceMinor: 4000 }, { label: "Cup", priceMinor: 2500 }] })])[0]!.sizes!.map((size) => size.label)).toEqual(["Pot", "Cup"]);
    expect(sized([coffee({ nameEn: "TEA", sizes: [{ label: "S", priceMinor: 2500 }, { label: "Pot", priceMinor: 4000 }] })])[0]!.sizes!.map((size) => size.label)).toEqual(["S", "Pot"]);
  });

  it("joins columns read as rows of their own", () => {
    expect(sized([coffee({ nameEn: "FRENCH COFFEE (S)", priceMinor: 6999 }), coffee({ nameEn: "ESPRESSO", priceMinor: 4999 }), coffee({ nameEn: "FRENCH COFFEE (D)", priceMinor: 7999 })])).toEqual([
      coffee({ nameEn: "FRENCH COFFEE", priceMinor: 6999, sizes: [{ label: "Single", priceMinor: 6999 }, { label: "Double", priceMinor: 7999 }] }), coffee({ nameEn: "ESPRESSO", priceMinor: 4999 })]);
    // one column alone, or the same word twice, is not a size group
    expect(sized([coffee({ nameEn: "ESPRESSO D", priceMinor: 6000 }), coffee({ nameEn: "LATTE M", priceMinor: 9000 }), coffee({ nameEn: "LATTE M", priceMinor: 9500 })]).map((row) => row.nameEn)).toEqual(["ESPRESSO D", "LATTE M", "LATTE M"]);
  });

  it("keeps one price printed under an S/D header as a plain price", () => {
    const plain = (sizes: NonNullable<RawMenuRow["sizes"]>, priceMinor?: number) => sized([coffee({ nameEn: "CONPANA", ...(priceMinor ? { priceMinor } : {}), sizes })])[0]!;
    expect(plain([{ label: "S/D", priceMinor: 7499 }])).toEqual(coffee({ nameEn: "CONPANA", priceMinor: 7499 }));
    expect(plain([{ label: "S", priceMinor: 7499 }, { label: "D", priceMinor: 7499 }], 7499)).toEqual(coffee({ nameEn: "CONPANA", priceMinor: 7499 }));
    expect(plain([{ label: "S", priceMinor: 7499 }])).toEqual(coffee({ nameEn: "CONPANA", priceMinor: 7499 }));
    expect(plain([{ label: "Single / Double", priceMinor: 7499 }, { label: "S", priceMinor: 7499 }], 7499).sizes).toBeUndefined();
    expect(sized([coffee({ nameEn: "AFFOGATO", priceMinor: 6999 })])[0]).toEqual(coffee({ nameEn: "AFFOGATO", priceMinor: 6999 }));
  });
});

describe("extras as add-ons", () => {
  const extra = (nameEn: string, priceMinor?: number, section = "Extras"): RawMenuRow => ({ section, nameEn, ...(priceMinor ? { priceMinor } : {}) });
  const dish = (nameEn: string, section: string, priceMinor = 15000, descriptionEn?: string): RawMenuRow => ({ section, nameEn, priceMinor, ...(descriptionEn ? { descriptionEn } : {}) });

  it("makes the extras one suggested multi-select group with each printed price, attached to the sections whose items mention them; real sides stay products", () => {
    const rows = named([dish("PASTRAMI SCRAMBLE SOURDOUGH", "Sourdough"), dish("CHEESE PLATTER", "Breakfast"), dish("LATTE", "Coffee", 9499),
      extra("EXTRA MOZZARELLA", 2499), extra("GREEN SALAD", 7499), extra("CHEESE SAUCE", 2999), extra("EXTRA PASTRAMI", 2999), extra("EXTRA TOAST", 1499), extra("WEDGES POTATOES", 4999), extra("HASH BROWNS POTATOES", 5499), extra("FRENCH FRIES", 4999)]);
    const { kept, addOns } = splitExtras(rows, "en");
    expect(kept.map((item) => item.row.nameEn)).toEqual(["PASTRAMI SCRAMBLE SOURDOUGH", "CHEESE PLATTER", "LATTE", "GREEN SALAD", "WEDGES POTATOES", "HASH BROWNS POTATOES", "FRENCH FRIES"]);
    expect(addOns).toHaveLength(1);
    expect(addOns[0]).toMatchObject({ suggested: true, needsPrice: false, sections: ["Sourdough", "Breakfast"],
      group: { selection: "multi", max: 4, title: { en: "Extras" }, values: [{ label: { en: "EXTRA MOZZARELLA" }, priceMinorDelta: 2499 }, { label: { en: "CHEESE SAUCE" }, priceMinorDelta: 2999 }, { label: { en: "EXTRA PASTRAMI" }, priceMinorDelta: 2999 }, { label: { en: "EXTRA TOAST" }, priceMinorDelta: 1499 }] } });
  });

  it("treats a side named 'extra' as an add-on, keeps unpriced extras as names for the owner to price, and names no section when no item mentions them", () => {
    const { kept, addOns } = splitExtras(named([dish("LATTE", "Coffee", 9499), extra("EXTRA FRIES", 3000), extra("DIP"), extra("HASH BROWNS", 5000)]), "en");
    expect(kept.map((item) => item.row.nameEn)).toEqual(["LATTE", "HASH BROWNS"]);
    expect(addOns[0]).toMatchObject({ sections: [], needsPrice: true });
    expect(addOns[0]!.group.values).toEqual([{ label: { en: "EXTRA FRIES" }, priceMinorDelta: 3000 }, { en: "DIP" }]);
  });

  it("reads an Arabic or bilingual heading, in the page's own language, and makes a group per eight extras", () => {
    const ar = splitExtras(named([{ section: "السندوتشات", nameAr: "ساندوتش جبنة رومي", priceMinor: 15000 }, { section: "إضافات", nameAr: "جبنة زيادة", priceMinor: 1500 }, { section: "إضافات", nameAr: "بطاطس", priceMinor: 3000 }]), "ar");
    expect(ar.kept.map((item) => item.row.nameAr)).toEqual(["ساندوتش جبنة رومي", "بطاطس"]);
    expect(ar.addOns[0]).toMatchObject({ sections: ["السندوتشات"], group: { title: { ar: "إضافات" }, values: [{ label: { ar: "جبنة زيادة" }, priceMinorDelta: 1500 }] } });
    const many = splitExtras(named(Array.from({ length: 10 }, (_, index) => extra(`EXTRA ${String.fromCharCode(65 + index)}${String.fromCharCode(97 + index)}${index}`, 1000))), "en");
    expect(many.addOns.map((addOn) => addOn.group.values.length)).toEqual([8, 2]);
    expect(many.addOns.map((addOn) => addOn.group.id)).toEqual(["read-addon-1", "read-addon-2"]);
    expect(splitExtras(named([{ section: "Add-ons", nameEn: "EXTRA CHEESE", priceMinor: 1000 }, { section: "إضافات Extras", nameEn: "EXTRA EGG", priceMinor: 1000 }]), "en").addOns).toHaveLength(2);
  });

  it("keeps a row the catalog's validators refuse as a product, and leaves a menu with no Extras section alone", () => {
    const { kept, addOns } = splitExtras(named([extra("EXTRA <b>CHEESE</b>", 1000), extra("EXTRA EGG", 1000)]), "en");
    expect(kept.map((item) => item.row.nameEn)).toEqual(["EXTRA <b>CHEESE</b>"]);
    expect(addOns).toHaveLength(1);
    const plain = named([dish("LATTE", "Coffee", 9499)]);
    expect(splitExtras(plain, "en")).toEqual({ kept: plain, addOns: [] });
  });

  it("is attached to the products of its sections in the trial catalog, within the options cap", () => {
    const { kept, addOns } = splitExtras(named([dish("PASTRAMI SANDWICH", "Sandwiches"), dish("LATTE", "Coffee", 9499), extra("EXTRA PASTRAMI", 2999), extra("EXTRA CHEESE", 2000)]), "en");
    expect(addOns[0]!.sections).toEqual(["Sandwiches"]);
    const catalog = catalogFromRows(kept.map((item) => toImportRow(item.row, "photo")), "en", "t", addOns);
    expect(catalog.products.map((product) => (product.options as Array<{ id: string }>).map((group) => group.id))).toEqual([["read-addon-1"], []]);
    expect(catalogFromRows(kept.map((item) => toImportRow(item.row, "photo")), "en", "t").products[0]!.options).toEqual([]);
  });
});

/** Rows as the trimmed Griffin fixture's model gave them, as cleanRead gets them (upload order, one photo each). */
const fixtureEntries = () => griffinRows.screenshots.flatMap((shot) => shot.rows.map((row) => ({ row: row as RawMenuRow, image: shot })));
const fold = (text: string | undefined) => (text ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

describe("the trimmed Griffin café read", () => {
  const out = cleanRead(fixtureEntries(), [], "en");
  const addOnNames = out.addOns.flatMap((addOn) => addOn.group.values.map((value) => (typeof value === "object" && "label" in value && typeof value.label === "object" ? value.label.en : "")));

  it("comes out as the ground truth: every item once, in its section, as a product or an add-on", () => {
    const truth = griffinTruth.items;
    expect(out.rows).toHaveLength(truth.filter((item) => !(item.isExtra && !item.isSide)).length);
    for (const item of truth) {
      if (item.isExtra && !item.isSide) { expect(addOnNames, item.nameEn).toContain(item.nameEn); continue; }
      const match = out.rows.filter((entry) => fold(entry.row.nameEn) === fold(item.nameEn) && fold(entry.row.section) === fold(item.section));
      expect(match, `${item.nameEn} / ${item.section}`).toHaveLength(1);
      const row = match[0]!.row;
      const effective = item.price ?? Math.min(...item.sizes.map((size) => size.price));
      // a misread price is kept as read and flagged (MOCHA CORTO printed 84.99, read 849.99)
      if (item.nameEn === "MOCHA CORTO") expect([row.priceMinor, match[0]!.priceFlag]).toEqual([84999, "outlier"]);
      else if (item.price === null && !item.sizes.length) expect(row.priceMinor).toBeUndefined();
      else expect(row.priceMinor).toBe(Math.round(effective * 100));
      expect((row.sizes ?? []).map((size) => [size.label[0], size.priceMinor])).toEqual(item.sizes.map((size) => [size.label === "S" ? "S" : "D", Math.round(size.price * 100)]));
    }
    expect(out.addOns).toHaveLength(1);
  });

  it("flags only the prices that look misread: the slip, and the real odd 184.44 (kept as read)", () => {
    expect(out.rows.filter((entry) => entry.priceFlag).map((entry) => [entry.row.nameEn, entry.row.priceMinor, entry.priceFlag])).toEqual([["MOCHA CORTO", 84999, "outlier"], ["FETTUCCINE PISTACHIO", 18444, "odd_decimals"]]);
  });

  it("names what it dropped, carries Breakfast over the screenshot's heading-less rows, and lists no section it emptied", () => {
    expect(out.dropped.map((item) => item.name)).toEqual(["5:06", "11 of 20", "Ask Gemini", "Follow", "Highlights", "٢٣", "JAPANESE BREAKFAST"]);
    expect(out.rows.find((entry) => entry.row.nameEn === "CHEESY OMELETTE")!.row.section).toBe("Breakfast");
    expect(out.sections).toContain("Extras");
    expect(cleanRead(named([extra("EXTRA EGG")]), [], "en").sections).toEqual([]);
  });

  function extra(nameEn: string): RawMenuRow { return { section: "Extras", nameEn, priceMinor: 1000 }; }
});

describe("menu reading with the clean-up", () => {
  const noExtras = { readProfileFields: async () => ({}), suggestArabicName: async () => null, suggestAddOns: async () => [], suggestDescriptions: async () => [], writeOtherLanguage: async () => [], writeBrandCopy: async () => ({ options: [] }) };
  const answer = (questionId: string, ...ranked: Array<[string, number]>): ClosedAnswer => ({ questionId, ranked: ranked.map(([optionId, confidence]) => ({ optionId, confidence })) });
  const page = [answer("guard", ["clean", 0.98]), answer("kind", ["menu_page", 0.95]), answer("readable", ["yes", 0.92]), answer("prices", ["yes", 0.94])];
  const photo = (id: string) => ({ id, name: `${id}.jpg`, mimeType: "image/jpeg", bytes: new TextEncoder().encode(id).buffer as ArrayBuffer });
  const shots: Record<string, RawMenuRow[]> = {
    one: [{ nameEn: "5:06" }, { section: "Extras", nameEn: "EXTRA SHOT", priceMinor: 1500 }, { section: "Extras", nameEn: "EXTRA CORTO CUP", priceMinor: 2000 },
      { section: "Cortado", nameEn: "CLASSIC CORTO", priceMinor: 7999 }, { section: "Cortado", nameEn: "CARAMEL CORTO", priceMinor: 8499 }, { section: "Cortado", nameEn: "MOCHA CORTO", priceMinor: 84999 }, { section: "Cortado", nameEn: "VANILLA CORTO", priceMinor: 8499 }],
    // a size grid keeps its row asking d1 the option prices, so the review runs (and can fail)
    sized: [{ section: "Cortado", nameEn: "CLASSIC CORTO", priceMinor: 7999 }, { section: "Cortado", nameEn: "CARAMEL CORTO", priceMinor: 8499 }, { section: "Cortado", nameEn: "VANILLA CORTO", priceMinor: 8499 },
      { section: "Cortado", nameEn: "MOCHA CORTO", priceMinor: 84999, sizes: [{ label: "S", priceMinor: 84999 }, { label: "D", priceMinor: 90000 }] }],
    two: [{ nameEn: "VANILLA CORTO", priceMinor: 8499 }, { nameEn: "IRISH CORTO", priceMinor: 8499 }],
  };
  /** d1 says "yes" to every review question, so only the clean-up marks a price. */
  const decision = (down = false): DecisionModel => ({ classify: async (input) => {
    if (input.purpose === "menu.review") { if (down) throw new (await import("../../workers/phase1-foundation/src/bot/models")).ModelUnavailableError("decision"); return input.questions.map((question) => answer(question.id, [question.options[0]!.id, 0.95])); }
    return page;
  } });
  const vision: VisionTextModel = { extractMenuRows: async (image) => shots[Buffer.from(image.bytes).toString()]!, ...noExtras };

  it("drops chrome and repeats, carries the section, turns the Extras into an add-on, and marks a price that looks misread although d1 agrees with it", async () => {
    const result = await readMenu({ decision: decision(), vision }, { images: [photo("one"), photo("two")], sections: [], batch: false });
    expect(result.rows.map((row) => [row.values["name EN"], row.values.section, row.values.price, row.unsure.join()])).toEqual([
      ["CLASSIC CORTO", "Cortado", "79.99", ""], ["CARAMEL CORTO", "Cortado", "84.99", ""], ["MOCHA CORTO", "Cortado", "849.99", "price"], ["VANILLA CORTO", "Cortado", "84.99", ""], ["IRISH CORTO", "Cortado", "84.99", ""]]);
    expect(result.dropped).toEqual([{ name: "5:06", reason: "chrome" }, { name: "VANILLA CORTO", reason: "repeat" }]);
    expect(result.addOns).toHaveLength(1);
    expect(result.addOns[0]).toMatchObject({ suggested: true, sections: ["Cortado"], group: { selection: "multi", values: [{ priceMinorDelta: 1500 }, { priceMinorDelta: 2000 }] } });
    expect(result.csv).not.toContain("EXTRA SHOT");
    expect(result.reviewed).toBe(true);
  });

  it("still marks the flagged price when the review cannot run", async () => {
    const result = await readMenu({ decision: decision(true), vision }, { images: [photo("sized")], sections: [], batch: false });
    expect(result.reviewed).toBe(false);
    expect(result.rows.map((row) => row.unsure.join())).toEqual(["", "", "", "price"]);
  });
});
