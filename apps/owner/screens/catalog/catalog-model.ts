// Owns pure catalog draft types, normalization, ordering, duplication, and validation.
import { validateSizeChart, type SizeChart } from "@/workers/phase1-foundation/src/domain/size-chart";
import { readHundredths } from "@/apps/owner/number-text";
import { MORE_PRODUCT_PHOTOS } from "@/workers/phase1-foundation/src/domain/catalog-limits";
import type { MenuTime } from "@/workers/phase1-foundation/src/domain/menu-times";

/** The server's own size chart check (domain/size-chart.ts), as a yes or no. */
const sizeChartOk = (chart: unknown): boolean => { try { validateSizeChart(chart); return true; } catch { return false; } };
export type Locale = "en" | "ar";
export type Localized = { en: string; ar: string };
/** The stored type of each extra or choice photo, from the server, so the preview can be drawn. */
export type PhotoTypes = Record<string, "image/avif" | "image/webp">;
/** times: the menu times it follows (workers/.../domain/menu-times.ts), sent back as read; absent is all day. imageAssetId: the guest menu chip's own photo (absent or null: none); imageContentType: its stored type, from the server, for the editor preview. */
export type CatalogCategory = { id: string; title: Localized; position?: number; imageAssetId?: string | null; imageContentType?: "image/avif" | "image/webp" | null; times?: string[] | null };
/** A customer choice group such as Milk with Oat, Dairy, and Almond. A choice with productId is another catalog item (an add-on, or a pick in a combo): the page shows that item's name and photo, and its price unless priceMinorDelta sets one (0 means included). */
export type OptionChoice = string | Partial<Localized> | { label: string | Partial<Localized>; priceMinorDelta?: number; soldOut?: boolean; productId?: string; imageAssetId?: string };
export function choiceLabel(choice: OptionChoice, locale: Locale): string {
  if (typeof choice === "string") return choice;
  const label = "label" in choice ? choice.label : choice;
  return typeof label === "string" ? label : label[locale] ?? "";
}
export function isPricedChoice(choice: OptionChoice): choice is Extract<OptionChoice, { label: string | Partial<Localized> }> {
  return typeof choice === "object" && choice !== null && "label" in choice;
}
// Legacy string and localized choices stay valid alongside priced choices.
export type CatalogOption = { id: string; title: Partial<Localized>; values: OptionChoice[]; defaultValue?: string | undefined; selection?: "single" | "multi"; max?: number | undefined; required?: boolean };
/** sizeChart: a clothing product's size table (workers/.../domain/size-chart.ts), kept as the owner built it. */
/** `photos`: the item's more photos after its own one (the Worker's ProductMorePhoto), shown in the item window's carousel; kept as they are on every save. */
export type CatalogDetails = { tags?: Partial<Localized>[]; facts?: Array<{ label: Partial<Localized>; value: Partial<Localized> }> | undefined; includes?: Partial<Localized>[]; sizeChart?: SizeChart; photos?: Array<{ imageAssetId: string }> };
export type CatalogProduct = {
  id: string;
  productCode: string;
  title: Localized;
  description?: Partial<Localized>;
  options: CatalogOption[];
  details?: CatalogDetails;
  priceMinor: number | null;
  visible: boolean;
  priceVisible: boolean;
  status?: "available" | "unavailable" | "out_of_stock";
  statusLabels?: Record<string, string>;
  imageAssetId?: string | null;
  /** Stored type of the photo, from the server; sets the editor's preview extension. */
  imageContentType?: "image/avif" | "image/webp" | null;
  categoryIds?: string[];
  customFields?: Record<string, unknown>;
  position?: number;
  /** "Sold out today": set by the server while the item is sold out (live state, never sent back in the draft). */
  soldOutUntilUtc?: string | null;
  /** The menu times it follows, sent back as read, so a copy keeps them: [] is all day, absent is the same as its sections. */
  times?: string[] | null;
};
/** menuTimes: the menu's times (domain/menu-times.ts); absent: none. A save sends them only when the Menu times page changed them. */
export type CatalogDraft = { categories: CatalogCategory[]; products: CatalogProduct[]; photoTypes?: PhotoTypes | undefined; menuTimes?: MenuTime[] | undefined };
export type CustomField = { id?: string; fieldKey: string; label: Localized; valueType: "text" | "number" | "boolean" | "select" | "multi_select"; required: boolean; optionGroupId?: string | null };
export type OptionGroup = { id: string; options: Array<{ value: string; label: Localized }> };

/** A typed price in minor units; null for an empty box, undefined when it is not a price (number-text.ts). */
export const parseCatalogPriceMinor = (input: string): number | null | undefined => readHundredths(input);

const blank = (value: unknown) => value === undefined || value === null || value === "" || (typeof value === "object" && !Object.keys(value).length);
/** Blank values dropped and keys sorted, for comparing what two drafts would store. An empty `times` is not blank: it is
 *  an item's own "all day", and no `times` is "the same as its sections". */
export const tidy = (value: unknown): unknown => Array.isArray(value) ? value.map(tidy)
  : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, tidy(item)] as const)
    .filter(([key, item]) => !blank(item) || (key === "times" && Array.isArray(item))).sort(([a], [b]) => a.localeCompare(b)))
  : value;
export function reorder<T>(items: T[], index: number, offset: -1 | 1): T[] {
  const target = index + offset;
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return items;
  const result = [...items];
  [result[index], result[target]] = [result[target]!, result[index]!];
  return result;
}

/** The items ticked under "From your menu" are now also in this category. An item keeps its others, and the one it was put in first stays first. */
export const putInCategory = (products: CatalogProduct[], ids: ReadonlySet<string>, categoryId: string): CatalogProduct[] => products.map((product) =>
  !ids.has(product.id) || product.categoryIds?.includes(categoryId) ? product : { ...product, categoryIds: [...(product.categoryIds ?? []), categoryId] });
/** Undo of the above. */
export const takeFromCategory = (products: CatalogProduct[], ids: ReadonlySet<string>, categoryId: string): CatalogProduct[] => products.map((product) =>
  !ids.has(product.id) ? product : { ...product, categoryIds: (product.categoryIds ?? []).filter((id) => id !== categoryId) });

export function duplicateProduct(product: CatalogProduct, ids = new Set<string>()): CatalogProduct {
  const copyCode = `${product.productCode}-copy`;
  let productCode = copyCode;
  let suffix = 2;
  while (ids.has(productCode)) productCode = `${copyCode}-${suffix++}`;
  return {
    ...product,
    id: crypto.randomUUID(),
    productCode,
    title: {
      en: `${product.title.en} (copy)`,
      ar: `${product.title.ar} (نسخة)`,
    },
    description: { ...product.description },
    categoryIds: [...(product.categoryIds ?? [])],
    customFields: { ...(product.customFields ?? {}) },
    options: structuredClone(product.options),
  };
}

/** The ids of the products a menu with these products does not show guests: hidden ones, and ones in no category. */
export function notOnGuestMenu(products: CatalogProduct[]): string[] {
  return products.filter((product) => !product.visible || !product.categoryIds?.length || noGuestPrice(product)).map((product) => product.id);
}

/** No price the guest page can show: it leaves such an item off the menu (site/catalog-data.js), sizes or choices with
 *  prices of their own or not. */
export const noGuestPrice = (product: CatalogProduct): boolean => product.priceMinor === null || product.priceVisible === false;
/** No main price, though its sizes or choices add prices to one: the owner is told it is the main price that is missing. */
export const needsMainPrice = (product: CatalogProduct): boolean =>
  product.priceMinor === null && product.options.some((group) => group.values.some((choice) => typeof choice === "object" && "priceMinorDelta" in choice && Boolean(choice.priceMinorDelta)));

/** The page's own language from its draft (the profile-view section's `language`), or undefined when the draft does not say. */
export function pageLanguageOfDraft(draft: { sections?: Array<{ kind?: string; content?: { language?: unknown } }> } | null | undefined): Locale | undefined {
  const language = draft?.sections?.find((section) => section.kind === "profile-view")?.content?.language;
  return language === "ar" || language === "en" ? language : undefined;
}

/**
 * The server's rule (domain/catalog-validation.ts): the page's language title is required, the other language is optional. `pageLanguage` is the page's language;
 * when the screen does not know it, at least one title is required (an item with none is refused whichever language the page has).
 */
/** The server's limits on "What's included" (domain/catalog-validation.ts validateDetails). Blank lines are not sent. */
export const INCLUDES_MAX = 12, INCLUDE_LINE_MAX = 80;

export function validateCatalogDraft(draft: CatalogDraft, locale: Locale, pageLanguage?: Locale): Record<string, string> {
  const errors: Record<string, string> = {};
  // The server refuses a save with a missing or repeated code (domain/catalog-validation.ts).
  const codes = new Map<string, number>();
  draft.products.forEach((product) => codes.set(product.productCode, (codes.get(product.productCode) ?? 0) + 1));
  draft.products.forEach((product) => {
    if (!product.productCode.trim()) errors[`${product.id}:productCode`] = locale === "en" ? "Type a code for this item." : "اكتب رمزًا لهذا الصنف.";
    else if (codes.get(product.productCode)! > 1) errors[`${product.id}:productCode`] = locale === "en" ? "Another item has this code." : "صنف آخر له هذا الرمز.";
    // Items made in the page editor may have no title in the other language (filledText drops a blank one): read it as
    // empty so a missing one is not an error unless the page needs it (e2e Dec 15: .trim() of a missing Arabic title blanked the Products screen).
    const filled = { en: Boolean(product.title.en?.trim()), ar: Boolean(product.title.ar?.trim()) };
    if (pageLanguage) {
      if (!filled[pageLanguage]) errors[`${product.id}:title.${pageLanguage}`] = pageLanguage === "en" ? (locale === "en" ? "English title is required." : "العنوان بالإنجليزية مطلوب.") : (locale === "en" ? "Arabic title is required." : "العنوان بالعربية مطلوب.");
    } else if (!filled.en && !filled.ar) {
      const message = locale === "en" ? "Enter a title in English or Arabic." : "أدخل عنوانًا بالإنجليزية أو بالعربية.";
      errors[`${product.id}:title.en`] = message; errors[`${product.id}:title.ar`] = message;
    }
    const lines = (product.details?.includes ?? []).filter((line) => line.en?.trim() || line.ar?.trim());
    if (lines.length > INCLUDES_MAX) errors[`${product.id}:includes`] = locale === "en" ? `Up to ${INCLUDES_MAX} lines. Remove ${lines.length - INCLUDES_MAX} to save.` : `حتى ${INCLUDES_MAX} سطرًا. احذف الزائد (${lines.length - INCLUDES_MAX}) للحفظ.`;
    else if (lines.some((line) => (line.en?.trim().length ?? 0) > INCLUDE_LINE_MAX || (line.ar?.trim().length ?? 0) > INCLUDE_LINE_MAX)) errors[`${product.id}:includes`] = locale === "en" ? `Each line can be up to ${INCLUDE_LINE_MAX} letters.` : `كل سطر حتى ${INCLUDE_LINE_MAX} حرفًا.`;
    if (product.priceMinor !== null && (!Number.isInteger(product.priceMinor) || product.priceMinor < 0)) {
      errors[`${product.id}:priceMinor`] = locale === "en" ? "Price must be at least 0." : "يجب ألا يقل السعر عن 0.";
    }
  });
  return errors;
}

// Drops blank language entries: the page language is required, the other one is optional and must not be sent empty.
function filledText(value: Partial<Localized>): Partial<Localized> {
  return Object.fromEntries(Object.entries(value).filter(([, text]) => typeof text === "string" && text.trim()));
}

// Option titles and choices follow the product rule: the page language is required, the other language is optional and never sent empty.
function storedOption(option: CatalogOption) {
  return { ...option, title: filledText(option.title), values: option.values.map((choice) => typeof choice === "string" ? choice : "label" in choice ? { ...choice, label: typeof choice.label === "string" ? choice.label : filledText(choice.label) } : filledText(choice)).filter((choice) => typeof choice === "string" || "label" in choice || Object.keys(choice).length > 0) };
}

export function toCatalogPayload(draft: CatalogDraft) {
  return {
    categories: draft.categories.map(({ id, title, imageAssetId, times }) => ({ id, title: filledText(title), ...(imageAssetId ? { imageAssetId } : {}), ...(times === undefined ? {} : { times }) })),
    products: draft.products.map(({ id, productCode, title, description, options, details, priceMinor, visible, priceVisible, statusLabels, imageAssetId, categoryIds, customFields, times }) => ({
      id, productCode, title: filledText(title), ...(description ? { description: filledText(description) } : {}), options: options.map(storedOption), priceMinor, visible, priceVisible,
      ...(details ? { details: { ...(details.tags ? { tags: details.tags.map(filledText) } : {}), ...(details.facts ? { facts: details.facts.map((fact) => ({ label: filledText(fact.label), value: filledText(fact.value) })).filter((fact) => Object.keys(fact.label).length || Object.keys(fact.value).length) } : {}), ...(details.includes ? { includes: details.includes.map(filledText).filter((line) => Object.keys(line).length) } : {}), ...(details.sizeChart ? { sizeChart: details.sizeChart } : {}), ...(details.photos?.length ? { photos: details.photos.map(({ imageAssetId }) => ({ imageAssetId })) } : {}) } } : {}),
      ...(statusLabels ? { statusLabels } : {}),
      ...(imageAssetId !== undefined ? { imageAssetId } : {}),
      ...(categoryIds ? { categoryIds } : {}),
      ...(customFields ? { customFields } : {}),
      ...(times === undefined ? {} : { times }),
    })),
  };
}

/** `menuTimes`: the times, when they changed; left out, the server keeps what it has. */
export async function saveCatalogDraftRequest<T>(put: (path: string, body: unknown) => Promise<T>, revision: number, draft: CatalogDraft, menuTimes?: MenuTime[]): Promise<T> {
  return put("/catalog", { expectedRevision: revision, ...toCatalogPayload(draft), ...(menuTimes ? { menuTimes } : {}) });
}

export async function addSuggestedFieldRequest<T>(put: (path: string, body: unknown) => Promise<T>, suggestion: Pick<CustomField, "fieldKey" | "label" | "valueType">): Promise<CustomField> {
  const field: CustomField = { ...suggestion, id: crypto.randomUUID(), required: false, optionGroupId: null };
  // The field id travels in the path only: the route's strict body rejects an `id` key (400 invalid_request).
  await put(`/catalog/custom-fields/${field.id}`, { fieldKey: field.fieldKey, label: field.label, valueType: field.valueType, required: false });
  return field;
}

export function validateOwnerCatalog(value: { categories?: unknown[]; products: unknown[] }, definitions: { customFields: Array<{ fieldKey: string; valueType: string; required: boolean; optionGroupId?: string | null }>; optionGroups: Array<{ id: string; options: Array<{ value: string }> }> }, locale: Locale, pageLanguage?: Locale): string | null {
  const message = locale === "en" ? "Catalog contains invalid category or product data." : "بيانات الكتالوج أو المنتجات غير صالحة.";
  const categories = value.categories ?? [];
  if (!Array.isArray(categories) || !Array.isArray(value.products)) return message;
  const ids = categories.map((item) => (item as { id?: unknown })?.id);
  if (ids.some((id) => typeof id !== "string") || new Set(ids).size !== ids.length) return locale === "en" ? "Category identifiers must be unique." : "يجب أن تكون معرّفات الفئات فريدة.";
  const known = new Set(ids);
  const groups = new Map(definitions.optionGroups.map((group) => [group.id, new Set(group.options.map((option) => option.value))]));
  for (const item of value.products) {
    const product = item as { categoryIds?: unknown; customFields?: unknown };
    const record = item as Record<string, unknown>;
    if (Array.isArray(record.options) && (record.options.length > 100 || record.options.some((option) => {
      if (!option || typeof option !== "object" || Array.isArray(option)) return true;
      const group = option as Record<string, unknown>, values = group.values;
      if (typeof group.id !== "string" || !group.id.trim() || !validLocalized(group.title, pageLanguage, 200) || !Array.isArray(values) || !values.length || values.length > 100) return true;
      const selection = group.selection ?? "single";
      if (selection !== "single" && selection !== "multi" || selection === "multi" && (group.defaultValue !== undefined || !Number.isInteger(group.max) || Number(group.max) < 1 || Number(group.max) > 20 || Number(group.max) > values.length) || selection === "single" && group.max !== undefined) return true;
      if (group.defaultValue !== undefined && (typeof group.defaultValue !== "string" || !values.some((choice) => (pageLanguage ? [pageLanguage] : ["en", "ar"] as const).some((language) => choiceText(choice, language) === group.defaultValue)))) return true;
      if (group.required !== undefined && typeof group.required !== "boolean") return true;
      return values.some((choice) => {
        if (typeof choice === "string") return !choice.trim() || choice.length > 200;
        const item = choice && typeof choice === "object" && !Array.isArray(choice) ? choice as Record<string, unknown> : null;
        if (!item) return true;
        if (Object.hasOwn(item, "label")) return Object.keys(item).some((key) => !["label", "priceMinorDelta", "soldOut", "productId", "imageAssetId"].includes(key)) || (item.productId !== undefined && typeof item.productId !== "string") || (item.imageAssetId !== undefined && typeof item.imageAssetId !== "string") || (item.priceMinorDelta !== undefined && (!Number.isInteger(item.priceMinorDelta) || Number(item.priceMinorDelta) < 0 || Number(item.priceMinorDelta) > 100000000)) || (item.soldOut !== undefined && typeof item.soldOut !== "boolean") || !(typeof item.label === "string" ? Boolean(item.label.trim()) && item.label.length <= 200 : validLocalized(item.label, pageLanguage, 200));
        return !validLocalized(item, pageLanguage, 200);
      });
    }))) return message;
    if (!validDetails(record.details, pageLanguage)) return message;
    if (Array.isArray(product.categoryIds) && product.categoryIds.some((id) => !known.has(id))) return locale === "en" ? "Products must reference existing categories." : "يجب أن تشير المنتجات إلى فئات موجودة.";
    const fields = product.customFields && typeof product.customFields === "object" ? product.customFields as Record<string, unknown> : {};
    if (Object.keys(fields).some((key) => !definitions.customFields.some((field) => field.fieldKey === key))) return message;
    for (const field of definitions.customFields) {
      const entry = fields[field.fieldKey];
      if (field.required && (entry == null || entry === "" || Array.isArray(entry) && !entry.length)) return message;
      const options = field.optionGroupId ? groups.get(field.optionGroupId) : undefined;
      if (options && entry != null && (Array.isArray(entry) ? new Set(entry).size !== entry.length || entry.some((itemValue) => !options.has(String(itemValue))) : !options.has(String(entry)))) return message;
    }
  }
  return null;
}

/** The server's rule: the page's language is required when known, and no entry may be blank. */
function validLocalized(value: unknown, language: Locale | undefined, max: number): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const entries = Object.entries(value as Record<string, unknown>);
  return entries.length > 0 && entries.every(([key, text]) => (key === "en" || key === "ar") && typeof text === "string" && Boolean(text.trim()) && text.length <= max) && (!language || Boolean((value as Record<string, string>)[language]?.trim()));
}
function choiceText(value: unknown, locale: Locale): string | undefined {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object") return undefined;
  const item = value as Record<string, unknown>;
  if (typeof item.label === "string") return item.label;
  const label = item.label && typeof item.label === "object" ? item.label as Record<string, unknown> : item;
  return typeof label[locale] === "string" ? label[locale] as string : undefined;
}
function validDetails(value: unknown, language: Locale | undefined): boolean {
  if (value === undefined) return true;
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const details = value as Record<string, unknown>;
  return Object.keys(details).every((key) => ["tags", "facts", "includes", "sizeChart", "photos"].includes(key)) &&
    (details.photos === undefined || Array.isArray(details.photos) && details.photos.length <= MORE_PRODUCT_PHOTOS && details.photos.every((photo) => Boolean(photo && typeof photo === "object" && typeof (photo as { imageAssetId?: unknown }).imageAssetId === "string"))) &&
    (details.sizeChart === undefined || sizeChartOk(details.sizeChart)) &&
    (details.tags === undefined || Array.isArray(details.tags) && details.tags.length <= 6 && details.tags.every((tag) => validLocalized(tag, language, 40))) &&
    (details.facts === undefined || Array.isArray(details.facts) && details.facts.length <= 6 && details.facts.every((fact) => Boolean(fact && typeof fact === "object" && !Array.isArray(fact) && Object.keys(fact).every((key) => key === "label" || key === "value") && validLocalized((fact as {label?: unknown}).label, language, 40) && validLocalized((fact as {value?: unknown}).value, language, 40)))) &&
    (details.includes === undefined || Array.isArray(details.includes) && details.includes.length <= 12 && details.includes.every((line) => validLocalized(line, language, 80))) && new TextEncoder().encode(JSON.stringify(value)).byteLength <= 16384;
}
