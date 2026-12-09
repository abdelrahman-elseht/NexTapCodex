// Owns pure catalog draft types, normalization, ordering, duplication, and validation.
export type Locale = "en" | "ar";
export type Localized = { en: string; ar: string };
export type CatalogCategory = { id: string; title: Localized; position?: number };
/** A customer choice group such as Milk with Oat, Dairy, and Almond. */
export type CatalogOption = { id: string; title: Partial<Localized>; values: Array<Partial<Localized>> };
export type CatalogProduct = {
  id: string;
  productCode: string;
  title: Localized;
  description?: Partial<Localized>;
  options: CatalogOption[];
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
};
export type CatalogDraft = { categories: CatalogCategory[]; products: CatalogProduct[] };
export type CustomField = { id?: string; fieldKey: string; label: Localized; valueType: "text" | "number" | "boolean" | "select" | "multi_select"; required: boolean; optionGroupId?: string | null };
export type OptionGroup = { id: string; options: Array<{ value: string; label: Localized }> };

export function parseCatalogPriceMinor(input: string): number | null | undefined {
  const value = input.trim();
  if (!value) return null;
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(value)) return undefined;
  const [whole, fraction = ""] = value.split(".");
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(minor) ? minor : undefined;
}

export function reorder<T>(items: T[], index: number, offset: -1 | 1): T[] {
  const target = index + offset;
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return items;
  const result = [...items];
  [result[index], result[target]] = [result[target]!, result[index]!];
  return result;
}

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

export function validateCatalogDraft(draft: CatalogDraft, locale: Locale): Record<string, string> {
  const errors: Record<string, string> = {};
  draft.products.forEach((product) => {
    if (!product.title.en.trim()) errors[`${product.id}:title.en`] = locale === "en" ? "English title is required." : "العنوان بالإنجليزية مطلوب.";
    if (!product.title.ar.trim()) errors[`${product.id}:title.ar`] = locale === "en" ? "Arabic title is required." : "العنوان بالعربية مطلوب.";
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
  return { id: option.id, title: filledText(option.title), values: option.values.map(filledText).filter((value) => Object.keys(value).length > 0) };
}

export function toCatalogPayload(draft: CatalogDraft) {
  return {
    categories: draft.categories.map(({ id, title }) => ({ id, title: filledText(title) })),
    products: draft.products.map(({ id, productCode, title, description, options, priceMinor, visible, priceVisible, statusLabels, imageAssetId, categoryIds, customFields }) => ({
      id, productCode, title: filledText(title), ...(description ? { description: filledText(description) } : {}), options: options.map(storedOption), priceMinor, visible, priceVisible,
      ...(statusLabels ? { statusLabels } : {}),
      ...(imageAssetId !== undefined ? { imageAssetId } : {}),
      ...(categoryIds ? { categoryIds } : {}),
      ...(customFields ? { customFields } : {}),
    })),
  };
}

export async function saveCatalogDraftRequest<T>(put: (path: string, body: unknown) => Promise<T>, revision: number, draft: CatalogDraft): Promise<T> {
  return put("/catalog", { expectedRevision: revision, ...toCatalogPayload(draft) });
}

export async function addSuggestedFieldRequest<T>(put: (path: string, body: unknown) => Promise<T>, suggestion: Pick<CustomField, "fieldKey" | "label" | "valueType">): Promise<CustomField> {
  const field: CustomField = { ...suggestion, id: crypto.randomUUID(), required: false, optionGroupId: null };
  await put(`/catalog/custom-fields/${field.id}`, { id: field.id, fieldKey: field.fieldKey, label: field.label, valueType: field.valueType, required: false });
  return field;
}

export function validateOwnerCatalog(value: { categories?: unknown[]; products: unknown[] }, definitions: { customFields: Array<{ fieldKey: string; valueType: string; required: boolean; optionGroupId?: string | null }>; optionGroups: Array<{ id: string; options: Array<{ value: string }> }> }, locale: Locale): string | null {
  const message = locale === "en" ? "Catalog contains invalid category or product data." : "بيانات الكتالوج أو المنتجات غير صالحة.";
  const categories = value.categories ?? [];
  if (!Array.isArray(categories) || !Array.isArray(value.products)) return message;
  const ids = categories.map((item) => (item as { id?: unknown })?.id);
  if (ids.some((id) => typeof id !== "string") || new Set(ids).size !== ids.length) return locale === "en" ? "Category identifiers must be unique." : "يجب أن تكون معرّفات الفئات فريدة.";
  const known = new Set(ids);
  const groups = new Map(definitions.optionGroups.map((group) => [group.id, new Set(group.options.map((option) => option.value))]));
  for (const item of value.products) {
    const product = item as { categoryIds?: unknown; customFields?: unknown };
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
