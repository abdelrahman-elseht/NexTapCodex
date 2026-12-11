import { describe, expect, it } from "vitest";
import {
  assignPhoto, attachPhotoAssets, batchCatalogRows, categoriesWithImported, IMPORT_COLUMNS, matchPhotoFilename, matchPhotos, parseCsv, previewImport,
  saveImportBatches, searchProducts, templateCsv,
} from "@/apps/owner/screens/live-editor/editors/catalog-import";
import type { CatalogDraft, CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";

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

  it("flags missing names, section, and an unknown sold-out value", () => {
    const [row] = previewImport(parseCsv(`${header}\n,,,,,10,,,,maybe`), emptyDraft);
    expect(row?.errors.map((error) => error.column)).toEqual(["name EN", "name AR", "sold out", "section"]);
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
