import { describe, expect, it } from "vitest";
import {
  assignPhoto, attachPhotoAssets, batchCatalogRows, categoriesWithImported, IMPORT_COLUMNS, matchPhotoFilename, matchPhotos, parseCsv, previewImport,
  previewRead, saveImportBatches, searchProducts, templateCsv, unattachedAddOns,
} from "@/apps/owner/screens/live-editor/editors/catalog-import";
import type { CatalogDraft, CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import { validateCatalogInputForLanguage } from "@/workers/phase1-foundation/src/domain/catalog-validation";
import { toImportRow } from "@/workers/phase1-foundation/src/onboarding/import-rows";
import { cleanRead } from "@/workers/phase1-foundation/src/onboarding/menu-clean";
import type { RawMenuRow } from "@/workers/phase1-foundation/src/onboarding/models";

const emptyDraft: CatalogDraft = { categories: [], products: [] };
const header = IMPORT_COLUMNS.join(",");

function product(id: string, title = id): CatalogProduct {
  return { id, productCode: id, title: { en: title, ar: title }, options: [], priceMinor: 100, visible: true, priceVisible: true } as CatalogProduct;
}

describe("catalog import parsing", () => {
  it("parses quoted CSV cells with commas, escaped quotes, and Arabic text", () => {
    const rows = parseCsv(`${header}\nMain,"Tea, mint ""fresh""",شاي,Fresh,,12.5,,,,false`);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.["name EN"]).toBe('Tea, mint "fresh"');
    expect(rows[0]?.["name AR"]).toBe("شاي");
    expect(rows[0]?.price).toBe("12.5");
  });

  it("accepts CRLF line endings and an Excel UTF-8 byte order mark", () => {
    const rows = parseCsv(`\uFEFF${header}\r\nMain,Tea,شاي,,,10,,,,false\r\n`);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.section).toBe("Main");
  });

  it("maps headers regardless of column order and ignores blank lines", () => {
    const rows = parseCsv("name EN,section,name AR,price\nTea,Main,شاي,10\n\n");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ "name EN": "Tea", section: "Main", "name AR": "شاي", price: "10", "sold out": "" });
  });
});

describe("catalog import template", () => {
  it("writes the documented header and one example row that passes the domain validators", () => {
    const [first] = parseCsv(templateCsv());
    expect(templateCsv().split("\n")[0]).toBe(header);
    expect(first?.section).toBe("Main");
    const [row] = previewImport(parseCsv(templateCsv()), emptyDraft);
    expect(row?.errors).toEqual([]);
    expect(row?.product?.options[0]?.values).toEqual(["Small", "Large"]);
    expect(row?.product?.details?.tags).toEqual([{ en: "Popular", ar: "Popular" }, { en: "Spicy", ar: "Spicy" }]);
  });
});

describe("catalog import validation", () => {
  it("reports a bad price in the price cell and keeps the row out of the import", () => {
    const [row] = previewImport(parseCsv(`${header}\nDrinks,Tea,شاي,,,abc,,,,false`), emptyDraft);
    expect(row?.product).toBeUndefined();
    expect(row?.errors.map((error) => error.column)).toEqual(["price"]);
    expect(row?.errors[0]?.message.en).toBe("Enter a price such as 150 or 12.50.");
  });

  it("flags a row with no name in either language, a section, and an unknown sold-out value", () => {
    const [row] = previewImport(parseCsv(`${header}\n,,,,,10,,,,maybe`), emptyDraft);
    expect(row?.errors.map((error) => error.column)).toEqual(["name EN", "sold out", "section"]);
    expect(row?.errors[0]?.message.ar).toBe("أدخل الاسم بالعربية أو بالإنجليزية.");
  });

  it("maps a domain validator rejection to the cell that caused it", () => {
    const [row] = previewImport(parseCsv(`${header}\nMain,Tea,شاي,,,10,,,":Small|Large",false`), emptyDraft);
    expect(row?.product).toBeUndefined();
    expect(row?.errors.map((error) => error.column)).toEqual(["option groups"]);
  });

  it("gives each product a code that does not collide with existing products", () => {
    const existing: CatalogDraft = { categories: [], products: [{ ...product("a"), productCode: "IMPORT-1" }] };
    const [row] = previewImport(parseCsv(`${header}\nMain,Tea,شاي,,,10,,,,false`), existing);
    expect(row?.product?.productCode).toBe("IMPORT-1-2");
  });

  it("reuses an existing section by name and creates one new category for a new section", () => {
    const existing: CatalogDraft = { categories: [{ id: "c-drinks", title: { en: "Drinks", ar: "مشروبات" } }], products: [] };
    const rows = previewImport(parseCsv(`${header}\ndrinks,Tea,شاي,,,10,,,,false\nDesserts,Cake,كيك,,,20,,,,false\nDesserts,Pie,فطيرة,,,20,,,,false`), existing);
    expect(rows[0]?.product?.categoryIds).toEqual(["c-drinks"]);
    const newId = rows[1]?.product?.categoryIds?.[0];
    expect(newId).toMatch(/^import-/);
    expect(rows[2]?.product?.categoryIds).toEqual([newId]);
  });

  it("parses option groups with several choices and keeps colons after the first one", () => {
    const [row] = previewImport(parseCsv(`${header}\nMain,Tea,شاي,,,10,,,"Size:Small|Large;Note: extra",false`), emptyDraft);
    expect(row?.product?.options.map((option) => [option.title.en, option.values])).toEqual([["Size", ["Small", "Large"]], ["Note", ["extra"]]]);
  });
});

describe("catalog import filename matching", () => {
  const crème = { ...product("p1", "Crème brûlée"), title: { en: "Crème brûlée", ar: "كريم بروليه" } } as CatalogProduct;

  it("matches English and Arabic names ignoring case, punctuation, and accents", () => {
    expect(matchPhotoFilename("creme-brulee.webp", [crème])).toBe(crème);
    expect(matchPhotoFilename("CRÈME BRULEE.JPG", [crème])).toBe(crème);
    expect(matchPhotoFilename("كريم بروليه.jpg", [crème])).toBe(crème);
  });

  it("returns null for unmatched or empty names", () => {
    expect(matchPhotoFilename("tea.jpg", [crème])).toBeNull();
    expect(matchPhotoFilename(".jpg", [crème])).toBeNull();
  });
});

describe("catalog import batching and partial saves", () => {
  it("splits imports into bounded batches", () => {
    const products = Array.from({ length: 51 }, (_, index) => product(String(index)));
    expect(batchCatalogRows(products, 25).map((batch) => batch.length)).toEqual([25, 25, 1]);
  });

  it("reports every product as saved when all batches succeed", async () => {
    const products = Array.from({ length: 30 }, (_, index) => product(String(index)));
    const saved: number[] = [];
    const run = await saveImportBatches(products, async (batch) => { saved.push(batch.length); });
    expect(saved).toEqual([25, 5]);
    expect(run).toEqual({ saved: products, pending: [], failure: null });
  });

  it("stops at the failed batch and returns the unsaved products as pending", async () => {
    const products = Array.from({ length: 60 }, (_, index) => product(String(index)));
    let calls = 0;
    const run = await saveImportBatches(products, async () => {
      calls += 1;
      if (calls === 2) throw new Error("Revision conflict");
    });
    expect(calls).toBe(2);
    expect(run.saved.map((entry) => entry.id)).toEqual(products.slice(0, 25).map((entry) => entry.id));
    expect(run.pending.map((entry) => entry.id)).toEqual(products.slice(25).map((entry) => entry.id));
    expect(run.failure).toBe("Revision conflict");
  });
});

describe("catalog import categories", () => {
  it("adds only missing categories referenced by a batch, using the section name as title", () => {
    const existing = [{ id: "c1", title: { en: "Main", ar: "Main" } }];
    const batch = [{ ...product("a"), categoryIds: ["c1"] }, { ...product("b"), categoryIds: ["import-x"] }] as CatalogProduct[];
    const next = categoriesWithImported(existing, batch, new Map([["import-x", "Desserts"]]));
    expect(next).toEqual([...existing, { id: "import-x", title: { en: "Desserts", ar: "Desserts" } }]);
  });
});

describe("catalog import manual photo picks", () => {
  const tea = { ...product("tea", "Tea"), title: { en: "Tea", ar: "شاي" } } as CatalogProduct;
  const creme = { ...product("creme", "Crème brûlée"), title: { en: "Crème brûlée", ar: "كريم بروليه" } } as CatalogProduct;
  const products = [tea, creme];

  it("auto-matches by name and leaves other photos unassigned for a manual pick", () => {
    const plan = matchPhotos([{ name: "tea.jpg" }, { name: "IMG_0042.jpg" }], products);
    expect(plan).toEqual([
      { name: "tea.jpg", productId: "tea", auto: true },
      { name: "IMG_0042.jpg", productId: null, auto: false },
    ]);
  });

  it("assigns an unmatched photo to a chosen product without marking it auto", () => {
    const plan = matchPhotos([{ name: "IMG_0042.jpg" }], products);
    const next = assignPhoto(plan, 0, "creme");
    expect(next[0]).toMatchObject({ productId: "creme", auto: false });
    expect(plan[0]?.productId).toBeNull();
  });

  it("re-assigns a wrong auto-match and clears it when the owner unpicks", () => {
    const plan = matchPhotos([{ name: "tea.jpg" }, { name: "other.jpg" }], products);
    const moved = assignPhoto(plan, 0, "creme");
    expect(moved[0]).toMatchObject({ productId: "creme", auto: false });
    expect(moved[1]).toEqual(plan[1]);
    const cleared = assignPhoto(moved, 0, null);
    expect(cleared[0]).toMatchObject({ productId: null, auto: false });
  });

  it("searches English and Arabic names ignoring accents, and limits the list", () => {
    expect(searchProducts(products, "creme").map((entry) => entry.id)).toEqual(["creme"]);
    expect(searchProducts(products, "بروليه").map((entry) => entry.id)).toEqual(["creme"]);
    expect(searchProducts(products, "").map((entry) => entry.id)).toEqual(["tea", "creme"]);
    expect(searchProducts(products, "", 1).map((entry) => entry.id)).toEqual(["tea"]);
  });

  it("attaches uploaded photo assets, leaving other products untouched and keeping the last photo for a product", () => {
    const next = attachPhotoAssets(products, [
      { productId: "tea", assetId: "asset-1" },
      { productId: "tea", assetId: "asset-2" },
    ]);
    expect(next[0]?.imageAssetId).toBe("asset-2");
    expect(next[1]).toBe(creme);
    expect(tea.imageAssetId).toBeUndefined();
  });
});


describe("a menu printed in one language still imports (the catalog's rule: the page language is required, the other optional)", () => {
  const english = `${header}\nMain,Latte,,Hot milk coffee,,45,,,,false`;
  const arabic = `${header}\nMain,,لاتيه,,قهوة بالحليب,45,,,,false`;

  it.each([["en", english], ["ar", arabic]] as const)("accepts a %s-only row: ready, no error, the missing language only a warning", (_language, csv) => {
    const [row] = previewImport(parseCsv(csv), emptyDraft);
    expect(row?.errors).toEqual([]);
    expect(row?.product).toBeDefined();
    expect(row?.warnings.map((warning) => warning.column)).toEqual([csv === english ? "name AR" : "name EN"]);
  });

  it("gives the page language the only name read and leaves the other language out, for an Arabic page and an English page", () => {
    const [onAr] = previewImport(parseCsv(english), emptyDraft, "ar");
    expect(onAr?.product?.title).toEqual({ en: "Latte", ar: "Latte" });
    expect(onAr?.product?.description).toEqual({ en: "Hot milk coffee", ar: "Hot milk coffee" });
    const [onEn] = previewImport(parseCsv(arabic), emptyDraft, "en");
    expect(onEn?.product?.title).toEqual({ ar: "لاتيه", en: "لاتيه" });
    const [both] = previewImport(parseCsv(`${header}\nMain,Latte,لاتيه,,,45,,,,false`), emptyDraft, "ar");
    expect(both?.warnings).toEqual([]);
    expect(both?.product?.title).toEqual({ en: "Latte", ar: "لاتيه" });
  });

  it("with the page language known only the page language is filled; the other stays out", () => {
    const [row] = previewImport(parseCsv(`${header}\nMain,Latte,,,,45,,,,false`), emptyDraft, "en");
    expect(row?.product?.title).toEqual({ en: "Latte" });
  });

  it("the saved product validates for either page language (the save API's validator is the authority)", () => {
    for (const language of ["en", "ar"] as const) for (const csv of [english, arabic]) {
      const [row] = previewImport(parseCsv(csv), emptyDraft, language);
      expect(row?.product).toBeDefined();
      const section = row!.product!.categoryIds![0]!;
      expect(() => validateCatalogInputForLanguage({ products: [row!.product as never], categories: [{ id: section, title: { en: "Main", ar: "Main" } }] }, language)).not.toThrow();
    }
  });

  it("still blocks a row with no name at all, and a row with a bad price", () => {
    const [none, bad] = previewImport(parseCsv(`${header}\nMain,,,,,45,,,,false\nMain,Latte,,,,abc,,,,false`), emptyDraft);
    expect(none?.product).toBeUndefined();
    expect(none?.errors.map((error) => error.column)).toEqual(["name EN"]);
    expect(bad?.errors.map((error) => error.column)).toEqual(["price"]);
  });
});

describe("rows read from menu photos keep their sizes, options, marks and add-ons", () => {
  const rawRows: RawMenuRow[] = [
    { section: "Coffee", nameEn: "Latte", priceMinor: 6000, sizes: [{ label: "Small", priceMinor: 6000 }, { label: "Large", priceMinor: 8000 }] },
    { section: "Coffee", nameEn: "Espresso", priceMinor: 4000 },
    { section: "Sandwiches", nameEn: "Cheese toast", priceMinor: 5000, descriptionEn: "Melted cheese" },
    { section: "Extras", nameEn: "Extra cheese", priceMinor: 1500 },
    { section: "Extras", nameEn: "Extra shot", priceMinor: 1000 },
  ];
  const read = (language: "en" | "ar") => {
    const cleaned = cleanRead(rawRows.map((row) => ({ row })), [], language);
    return { addOns: cleaned.addOns, rows: cleaned.rows.map((entry, index) => toImportRow(entry.row, "photo", index === 1 ? ["price"] : [], language)) };
  };

  it.each(["en", "ar"] as const)("keeps the size group of a sized item and marks the unsure cell (%s page)", (language) => {
    const preview = previewRead(read(language), emptyDraft, language);
    const latte = preview.find((row) => row.values["name EN"] === "Latte")!;
    expect(latte.errors).toEqual([]);
    expect(latte.product?.options).toHaveLength(1);
    expect(latte.product?.options[0]?.values).toEqual([{ label: expect.anything(), priceMinorDelta: 0 }, { label: expect.anything(), priceMinorDelta: 2000 }]);
    expect(preview.find((row) => row.values["name EN"] === "Espresso")!.warnings.map((warning) => warning.column)).toEqual(expect.arrayContaining(["price", "name AR"]));
    for (const row of preview) expect(row.product, row.values["name EN"]).toBeDefined();
  });

  it("puts the Extras add-on group on the items of the sections it names (and no others), keeping their own sizes, and the products still validate", () => {
    const input = read("en");
    // the stand-in reader found the extras mention cheese: the cheese toast's section takes the group
    const addOn = { ...input.addOns[0]!, sections: ["Sandwiches"] };
    const preview = previewRead({ ...input, addOns: [addOn] }, emptyDraft, "en");
    const toast = preview.find((row) => row.values["name EN"] === "Cheese toast")!;
    expect(toast.addOnsAttached).toBe(1);
    expect(toast.product?.options.map((group) => group.id)).toEqual([addOn.group.id]);
    expect(preview.find((row) => row.values["name EN"] === "Latte")!.addOnsAttached).toBe(0);
    expect(preview.find((row) => row.values["name EN"] === "Latte")!.product?.options.map((group) => group.id)).toEqual(["read-size"]);
    const products = preview.map((row) => row.product!);
    const categories = [...new Set(products.flatMap((entry) => entry.categoryIds ?? []))].map((id) => ({ id, title: { en: "S", ar: "S" } }));
    expect(() => validateCatalogInputForLanguage({ products: products as never, categories }, "en")).not.toThrow();
  });

  it("reports the add-on groups that no imported item received", () => {
    const input = read("en");
    // the reader itself matches "Extra cheese" to the Sandwiches section (the cheese toast mentions cheese)
    expect(input.addOns[0]!.sections).toEqual(["Sandwiches"]);
    expect(previewRead(input, emptyDraft, "en").reduce((sum, row) => sum + row.addOnsAttached, 0)).toBe(1);
    const nowhere = { ...input, addOns: input.addOns.map((addOn) => ({ ...addOn, sections: [] })) };
    const preview = previewRead(nowhere, emptyDraft, "en");
    expect(preview.reduce((sum, row) => sum + row.addOnsAttached, 0)).toBe(0);
    expect(unattachedAddOns(preview, nowhere.addOns)).toEqual(nowhere.addOns);
    expect(unattachedAddOns(preview, [{ ...input.addOns[0]!, sections: ["Coffee"] }])).toEqual([]);
  });

  it("a menu printed in English only on an Arabic page imports whole: sizes and add-ons kept", () => {
    const input = read("ar");
    const preview = previewRead({ ...input, addOns: input.addOns.map((addOn) => ({ ...addOn, sections: ["Coffee"] })) }, emptyDraft, "ar");
    expect(preview.every((row) => row.product)).toBe(true);
    const latte = preview.find((row) => row.values["name EN"] === "Latte")!;
    expect(latte.product?.title).toEqual({ en: "Latte", ar: "Latte" });
    expect(latte.product?.options).toHaveLength(2);
  });
});
