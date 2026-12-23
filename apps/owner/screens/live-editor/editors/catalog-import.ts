// Owns browser-local catalog import parsing, row validation, batching, partial-save reporting, and filename matching.
// Persistence and media transport stay in catalog-import-editor.tsx and catalog-api.ts; catalog rules stay in the domain validators.
// A row needs a name in Arabic OR English (the catalog's own rule: the page language is required, the other optional): the missing
// language is a warning on its cell, never an error. Rows read from menu photos can bring their structured option groups, details,
// unsure marks and the menu's add-on groups (`ReadContext`), which win over the lossy CSV cells.
import { parseCatalogPriceMinor, type CatalogCategory, type CatalogDraft, type CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import type { CatalogOptionGroup, CatalogProductDetails } from "@/workers/phase1-foundation/src/domain/catalog";
import { DomainError } from "@/workers/phase1-foundation/src/domain/errors";
import { validateCatalogInputForLanguage } from "@/workers/phase1-foundation/src/domain/catalog-validation";
import { attachAddOns, type AttachableAddOn } from "@/workers/phase1-foundation/src/onboarding/addon-attach";

export const IMPORT_COLUMNS = ["section", "name EN", "name AR", "description EN", "description AR", "price", "original price", "tags", "option groups", "sold out"] as const;
export type ImportColumn = (typeof IMPORT_COLUMNS)[number];
export type ImportRow = Record<ImportColumn, string>;
export type ImportMessage = { en: string; ar: string };
/** `kind: "ai"` marks a warning that is only "translated by AI" (shown calm, not yellow); a warning without it is a real doubt or a missing cell. */
export type ImportCellError = { column: ImportColumn; message: ImportMessage; kind?: "ai" };
/** `errors` block the row; `warnings` mark a cell yellow (a language not given, a cell the reader was unsure of) and never block it; `addOnsAttached` counts the menu's add-on groups put on the product. */
export type ImportPreviewRow = { row: number; values: ImportRow; product?: CatalogProduct; errors: ImportCellError[]; warnings: ImportCellError[]; addOnsAttached: number };
/** What a menu reading knows about a row beyond its cells: the structured option groups and details (the cells are lossy), and the columns the review was unsure of. */
/** `unsure`: columns the reader doubted (yellow); `aiWritten`: cells the AI wrote in the other language (a calm "translated by AI" note, not a doubt). */
export type ReadRowExtra = { options?: readonly CatalogOptionGroup[]; details?: CatalogProductDetails; unsure?: readonly ImportColumn[]; aiWritten?: readonly ImportColumn[] };
/** `rows` line up with the rows previewed; `addOns` are the menu's Extras groups, attached to the products of the sections they name. */
export type ReadContext = { rows: ReadonlyArray<ReadRowExtra | undefined>; addOns?: readonly AttachableAddOn[] };
export type ImportRun = { saved: CatalogProduct[]; pending: CatalogProduct[]; failure: string | null };

const BATCH_SIZE = 25;
const emptyRow = (): ImportRow => Object.fromEntries(IMPORT_COLUMNS.map((column) => [column, ""])) as ImportRow;

/** Parses CSV text into cell rows (RFC 4180 quoting, CRLF or LF, optional UTF-8 BOM from Excel). Blank lines are dropped. */
export function parseCsvCells(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const source = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (char === '"') {
      if (quoted && (source[i + 1] ?? "") === '"') { cell += '"'; i += 1; } else quoted = !quoted;
    } else if (char === "," && !quoted) { row.push(cell); cell = ""; }
    else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && source[i + 1] === "\n") i += 1;
      row.push(cell); cell = "";
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
    } else cell += char;
  }
  if (cell || row.length) { row.push(cell); if (row.some((value) => value.trim())) rows.push(row); }
  return rows;
}

/** Maps cell rows (first non-blank row is the header) to rows keyed by IMPORT_COLUMNS. Shared by CSV and .xlsx input. */
export function rowsFromCells(cells: string[][]): ImportRow[] {
  const rows = cells.filter((row) => row.some((value) => value.trim()));
  if (!rows.length) return [];
  const header = rows[0]!.map((value) => value.trim().toLowerCase());
  const indexes = IMPORT_COLUMNS.map((column) => header.indexOf(column.toLowerCase()));
  return rows.slice(1).map((values) => IMPORT_COLUMNS.reduce((result, column, index) => {
    result[column] = (values[indexes[index] ?? -1] ?? "").trim(); return result;
  }, emptyRow()));
}

export function parseCsv(text: string): ImportRow[] {
  return rowsFromCells(parseCsvCells(text));
}

const TEMPLATE_EXAMPLE = ["Main", "Chicken shawarma", "شاورما دجاج", "Grilled chicken", "دجاج مشوي", "150", "180", "Popular|Spicy", "Size:Small|Large", "false"];

/** The template as cell rows: the header plus one example product. Used for both the .csv and .xlsx downloads. */
export function templateRows(): string[][] {
  return [[...IMPORT_COLUMNS], TEMPLATE_EXAMPLE];
}

export function templateCsv(): string {
  return templateRows().map((row) => row.join(",")).join("\n") + "\n";
}

function normalized(value: string): string {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "").trim();
}

function soldOutValue(value: string): boolean | undefined {
  const text = value.toLocaleLowerCase().trim();
  if (!text) return false;
  if (["true", "yes", "1", "sold out", "soldout"].includes(text)) return true;
  if (["false", "no", "0"].includes(text)) return false;
  return undefined;
}

/** "Size:Small|Large=10;Sauce:Garlic" -> two option groups. Group titles are shared by EN and AR until the owner edits them.
 *  "Large=10" is a choice that costs 10 more than the item (the AI menu reader writes sizes this way); a choice whose
 *  text after "=" is not a price stays plain text. */
function parseOptions(value: string): CatalogProduct["options"] {
  return value.split(";").map((group) => group.trim()).filter(Boolean).map((group) => {
    const colon = group.indexOf(":");
    const title = (colon === -1 ? group : group.slice(0, colon)).trim();
    const choices = colon === -1 ? "" : group.slice(colon + 1);
    const values = choices.split("|").map((choice) => choice.trim()).filter(Boolean).map((choice) => {
      const equals = choice.lastIndexOf("=");
      const extra = equals > 0 ? parseCatalogPriceMinor(choice.slice(equals + 1)) : undefined;
      return typeof extra === "number" ? { label: choice.slice(0, equals).trim(), priceMinorDelta: extra } : choice;
    });
    return { id: crypto.randomUUID(), title: { en: title, ar: title }, values };
  });
}

const COLUMN_FOR_ERROR_CODE: Record<string, ImportColumn> = {
  invalid_catalog_price: "price",
  invalid_catalog_description: "description EN",
  invalid_catalog_options: "option groups",
  invalid_catalog_category: "section",
};

const MESSAGE_FOR_ERROR_CODE: Record<string, ImportMessage> = {
  invalid_catalog_price: { en: "Check the price.", ar: "تحقق من السعر." },
  invalid_catalog_description: { en: "Check the description.", ar: "تحقق من الوصف." },
  invalid_catalog_options: { en: "Each option group needs a name and at least one choice.", ar: "كل مجموعة خيارات تحتاج إلى اسم وخيار واحد على الأقل." },
  invalid_catalog_category: { en: "Check the section.", ar: "تحقق من القسم." },
  invalid_catalog_localized_text: { en: "Check the name and section text.", ar: "تحقق من الاسم والقسم." },
};

const GENERIC_ROW_ERROR: ImportMessage = { en: "This row does not match the catalog rules.", ar: "هذا الصف لا يطابق قواعد الكتالوج." };

/**
 * A text per language with the page language always present (the catalog's validators require it; the other language is optional): the only
 * language given is copied to the page language, never to the other one. With no page language known the one given goes to both, so any page accepts it.
 */
function inLanguages(en: string, ar: string, language: "en" | "ar" | undefined): Record<string, string> {
  const own: Record<string, string> = { ...(en ? { en } : {}), ...(ar ? { ar } : {}) };
  if (!en && !ar) return own;
  for (const key of language ? [language] : (["en", "ar"] as const)) own[key] ??= en || ar;
  return own;
}

/**
 * Turns parsed rows into previews. Each row is checked for required cells, then run through the domain catalog
 * validator (the same rules the save API enforces). Rows without errors carry a ready CatalogProduct.
 */
export function previewImport(rows: ImportRow[], existing: CatalogDraft, language?: "en" | "ar", read?: ReadContext): ImportPreviewRow[] {
  const sections = new Map(existing.categories.map((category) => [normalized(category.title.en), category.id]));
  const codes = new Set(existing.products.map((product) => product.productCode));
  const uniqueCode = (index: number) => {
    let code = `IMPORT-${index + 1}`;
    for (let suffix = 2; codes.has(code); suffix += 1) code = `IMPORT-${index + 1}-${suffix}`;
    codes.add(code);
    return code;
  };
  return rows.map((values, index) => {
    const errors: ImportCellError[] = [];
    const fail = (column: ImportColumn, en: string, ar: string) => errors.push({ column, message: { en, ar } });
    const nameEn = values["name EN"], nameAr = values["name AR"], section = values.section;
    const warnings: ImportCellError[] = [];
    const warn = (column: ImportColumn, en: string, ar: string, kind?: "ai") => { if (!warnings.some((entry) => entry.column === column)) warnings.push({ column, message: { en, ar }, ...(kind ? { kind } : {}) }); };
    // A menu printed in one language still imports: one name is enough, the other language is only marked.
    if (!nameEn && !nameAr) fail("name EN", "Enter a name in Arabic or English.", "أدخل الاسم بالعربية أو بالإنجليزية.");
    else if (!nameEn) warn("name EN", "Add the English name too (optional).", "أضف الاسم بالإنجليزية أيضًا (اختياري).");
    else if (!nameAr) warn("name AR", "Add the Arabic name too (optional).", "أضف الاسم بالعربية أيضًا (اختياري).");
    const extra = read?.rows[index];
    for (const column of extra?.unsure ?? []) warn(column, "Check this cell: the reader was not sure.", "راجع هذه الخانة: لم يتأكد القارئ منها.");
    for (const column of extra?.aiWritten ?? []) warn(column, "Translated by AI: check the wording.", "ترجمة بالذكاء الاصطناعي: راجع الصياغة.", "ai");
    const price = parseCatalogPriceMinor(values.price);
    if (price === undefined || price === null) fail("price", "Enter a price such as 150 or 12.50.", "أدخل سعرًا مثل 150 أو 12.50.");
    const original = values["original price"] ? parseCatalogPriceMinor(values["original price"]) : null;
    if (original === undefined) fail("original price", "Enter a price such as 180 or 12.50.", "أدخل سعرًا مثل 180 أو 12.50.");
    const soldOut = soldOutValue(values["sold out"]);
    if (soldOut === undefined) fail("sold out", "Use true/false, yes/no, or 1/0.", "استخدم true/false أو yes/no أو 1/0.");
    if (!section) fail("section", "Enter a section.", "أدخل القسم.");

    let categoryId = sections.get(normalized(section));
    if (!categoryId && section) { categoryId = `import-${crypto.randomUUID()}`; sections.set(normalized(section), categoryId); }

    const tags = values.tags.split(/[|;]/).map((tag) => tag.trim()).filter(Boolean).map((tag) => ({ en: tag, ar: tag }));
    const facts = original === null || original === undefined ? undefined : [{ label: { en: "Original price", ar: "السعر الأصلي" }, value: { en: values["original price"], ar: values["original price"] } }];
    const description = inLanguages(values["description EN"], values["description AR"], language);
    const attached = extra?.options ? attachAddOns(extra.options, section, read?.addOns ?? []) : [];
    const readDetails = extra?.details;
    const details = { ...(readDetails ?? {}), ...(tags.length ? { tags: [...(readDetails?.tags ?? []), ...tags] } : {}), ...(facts ? { facts: [...(readDetails?.facts ?? []), ...facts] } : {}) };
    const product: CatalogProduct = {
      id: crypto.randomUUID(), productCode: uniqueCode(index), title: inLanguages(nameEn, nameAr, language) as CatalogProduct["title"],
      ...(Object.keys(description).length ? { description } : {}),
      options: (extra?.options ? attached : parseOptions(values["option groups"])) as CatalogProduct["options"],
      ...(Object.keys(details).length ? { details: details as NonNullable<CatalogProduct["details"]> } : {}),
      priceMinor: price ?? null, visible: !soldOut, priceVisible: price !== null && price !== undefined,
      status: soldOut ? "out_of_stock" : "available", categoryIds: categoryId ? [categoryId] : [],
    };

    if (errors.length === 0) {
      try {
        validateCatalogInputForLanguage({
          products: [product] as never,
          categories: categoryId ? [{ id: categoryId, title: { en: section, ar: section } }] : [],
        }, language ?? "en");
      } catch (error) {
        if (!(error instanceof DomainError)) throw error;
        const message = MESSAGE_FOR_ERROR_CODE[error.code] ?? GENERIC_ROW_ERROR;
        errors.push({ column: COLUMN_FOR_ERROR_CODE[error.code] ?? "name EN", message });
      }
    }
    const addOnsAttached = attached.length - (extra?.options?.length ?? 0);
    return errors.length ? { row: index + 2, values, errors, warnings, addOnsAttached: 0 } : { row: index + 2, values, product, errors, warnings, addOnsAttached };
  });
}

/** A menu reading as the owner app got it from the Worker: each row's cells plus its structured options, details and unsure columns, and the menu's add-on groups. */
export type MenuRead = { rows: ReadonlyArray<ReadRowExtra & { values: Partial<Record<ImportColumn, string>> }>; addOns?: readonly AttachableAddOn[] };

/** Previews the rows of a menu reading: their cells (trimmed, no CSV round trip), with the structured options, details, marks and add-ons the CSV cannot carry. */
export function previewRead(read: MenuRead, existing: CatalogDraft, language?: "en" | "ar"): ImportPreviewRow[] {
  const rows = read.rows.map(({ values }) => IMPORT_COLUMNS.reduce((result, column) => { result[column] = (values[column] ?? "").trim(); return result; }, emptyRow()));
  return previewImport(rows, existing, language, { rows: read.rows, addOns: read.addOns ?? [] });
}

/** The add-on groups no ready row received (no section names them, or none of their sections is in the import): the owner gets a line about them. */
export function unattachedAddOns<T extends AttachableAddOn>(rows: readonly ImportPreviewRow[], addOns: readonly T[]): T[] {
  const sections = new Set(rows.filter((row) => row.product).map((row) => row.values.section.trim()));
  return addOns.filter((addOn) => !addOn.sections.some((section) => sections.has(section)));
}

/** Adds sections the import created as categories, keeping existing categories and ids untouched. */
export function categoriesWithImported(categories: CatalogCategory[], batch: CatalogProduct[], sectionTitles: ReadonlyMap<string, string>): CatalogCategory[] {
  const next = [...categories];
  for (const product of batch) for (const categoryId of product.categoryIds ?? []) {
    if (next.some((category) => category.id === categoryId)) continue;
    const title = sectionTitles.get(categoryId) ?? "Imported";
    next.push({ id: categoryId, title: { en: title, ar: title } });
  }
  return next;
}

export function batchCatalogRows(rows: CatalogProduct[], size = BATCH_SIZE): CatalogProduct[][] {
  const batches: CatalogProduct[][] = [];
  for (let index = 0; index < rows.length; index += size) batches.push(rows.slice(index, index + size));
  return batches;
}

/**
 * Saves products batch by batch and stops at the first failed batch. Nothing after it is attempted, so the result
 * always lists which products were saved (`saved`) and which were not (`pending`) for the owner to retry.
 */
export async function saveImportBatches(products: CatalogProduct[], saveBatch: (batch: CatalogProduct[]) => Promise<void>, size = BATCH_SIZE): Promise<ImportRun> {
  const saved: CatalogProduct[] = [];
  for (const batch of batchCatalogRows(products, size)) {
    try {
      await saveBatch(batch);
      saved.push(...batch);
    } catch (error) {
      return { saved, pending: products.slice(saved.length), failure: error instanceof Error ? error.message : "The batch could not be saved." };
    }
  }
  return { saved, pending: [], failure: null };
}

export function matchPhotoFilename(filename: string, products: readonly CatalogProduct[]): CatalogProduct | null {
  const stem = filename.replace(/\.[^.]+$/, "");
  const key = normalized(stem);
  if (!key) return null;
  return products.find((product) => [product.title.en, product.title.ar].some((name) => normalized(name) === key)) ?? null;
}

export type PhotoPick = { productId: string | null; auto: boolean };

/** Auto-matches each photo by filename. Photos without a name match stay unassigned for a manual pick. */
export function matchPhotos<T extends { name: string }>(items: T[], products: readonly CatalogProduct[]): Array<T & PhotoPick> {
  return items.map((item) => {
    const product = matchPhotoFilename(item.name, products);
    return { ...item, productId: product?.id ?? null, auto: Boolean(product) };
  });
}

/** Assigns or re-assigns one photo to a product; null clears the assignment. A manual pick is never auto. */
export function assignPhoto<T extends PhotoPick>(items: T[], index: number, productId: string | null): T[] {
  return items.map((item, position) => position === index ? { ...item, productId, auto: false } : item);
}

/** Accent, case, and punctuation-insensitive search over English and Arabic product names. Empty query lists the first matches. */
export function searchProducts(products: readonly CatalogProduct[], query: string, limit = 8): CatalogProduct[] {
  const key = normalized(query);
  const matches = key
    ? products.filter((product) => [product.title.en, product.title.ar].some((name) => normalized(name).includes(key)))
    : products;
  return matches.slice(0, limit);
}

/** Points each uploaded product at its new photo asset. If a product gets several photos, the last one wins. */
export function attachPhotoAssets(products: readonly CatalogProduct[], uploads: ReadonlyArray<{ productId: string; assetId: string }>): CatalogProduct[] {
  const assets = new Map(uploads.map((upload) => [upload.productId, upload.assetId]));
  return products.map((product) => assets.has(product.id) ? { ...product, imageAssetId: assets.get(product.id) ?? null } : product);
}
