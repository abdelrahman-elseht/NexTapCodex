// Owns what the option sheet edits: a group and its choices as typed, the way back to the stored option, the line that
// says whether a group is required, and the two limits an owner must see before saving (8 choices in one order, and the
// room a product's options have). Pure; the screens are option-flow.tsx and product-page.tsx.
import { readHundredths } from "@/apps/owner/number-text";
import { arCount } from "@/apps/shared/plural";
import { choiceLabel, isPricedChoice, type CatalogOption, type CatalogProduct, type Locale, type Localized, type OptionChoice } from "./catalog-model";

const text = (locale: Locale, en: string, ar: string) => locale === "en" ? en : ar;

/** The most choices one item carries in an order (routes/pager.ts; the customer is stopped at Confirm, cart.js). */
export const ORDER_CHOICES_MAX = 8;
/** The database's room for one product's option groups (catalog-validation.ts, CATALOG_OPTIONS_MAX_BYTES). */
export const OPTIONS_BYTES_MAX = 8192;
export const GROUPS_MAX = 100;
export const CHOICES_MAX = 100;
export const PICK_MAX = 20;
const PRICE_MAX = 100_000_000;

/** How a choice that is another menu item is priced: at its own price, free, or at another one. */
export type LinkPrice = "menu" | "free" | "other";
export type ChoiceRow = {
  key: string; en: string; ar: string;
  /** What the price box holds: an add-on for a typed choice, the other price for a menu item. */
  price: string; link: LinkPrice;
  soldOut: boolean;
  productId?: string | undefined; imageAssetId?: string | undefined;
  /** The stored choice, written back as it was while the row is not touched. */
  original?: OptionChoice | undefined; touched: boolean;
};
export type GroupDraft = { id: string; en: string; ar: string; required: boolean; multi: boolean; max: number; rows: ChoiceRow[]; source?: CatalogOption | undefined };

export const newRow = (patch: Partial<ChoiceRow> = {}): ChoiceRow =>
  ({ key: crypto.randomUUID(), en: "", ar: "", price: "", link: "menu", soldOut: false, touched: true, ...patch });

export function rowFrom(choice: OptionChoice): ChoiceRow {
  const priced = isPricedChoice(choice) ? choice : null;
  const delta = priced?.priceMinorDelta;
  const link: LinkPrice = delta === undefined ? "menu" : delta === 0 ? "free" : "other";
  return newRow({
    en: choiceLabel(choice, "en"), ar: choiceLabel(choice, "ar"),
    price: delta ? (delta / 100).toFixed(2) : "",
    link, soldOut: Boolean(priced?.soldOut),
    productId: priced?.productId, imageAssetId: priced?.imageAssetId,
    original: choice, touched: false,
  });
}

/** A menu item as a new choice; its name is the item's, and its price the menu price until the owner says otherwise. */
export function rowFromItem(item: CatalogProduct): ChoiceRow {
  return newRow({ en: item.title.en?.trim() ?? "", ar: item.title.ar?.trim() ?? "", productId: item.id, link: "menu" });
}

export function draftFromOption(option: CatalogOption): GroupDraft {
  // An optional "only one" group is stored as "up to 1", which is the form the customer can take back (see below).
  return { id: option.id, en: option.title.en ?? "", ar: option.title.ar ?? "", required: Boolean(option.required), multi: option.selection === "multi" && !(option.max === 1 && !option.required),
    max: option.max ?? 1, rows: option.values.map(rowFrom), source: option };
}

export type NewKind = "choice" | "extras" | "items";

/** The group each answer to "What are you adding?" starts with. The names the owner is likely to keep are filled in. */
export function newGroup(kind: NewKind): GroupDraft {
  const names = kind === "choice" ? { en: "", ar: "" } : kind === "extras" ? { en: "Extras", ar: "إضافات" } : { en: "Add something with it", ar: "أضف معه شيئًا" };
  return { id: crypto.randomUUID(), ...names, required: kind === "choice", multi: kind !== "choice", max: 2,
    rows: kind === "items" ? [] : kind === "choice" ? [newRow(), newRow()] : [newRow()] };
}

/** A row that holds nothing is left out of the group rather than refused. */
export const emptyRow = (row: ChoiceRow): boolean => !row.productId && !row.imageAssetId && !row.soldOut && !row.en.trim() && !row.ar.trim() && !row.price.trim();

const filled = (en: string, ar: string): Partial<Localized> => ({ ...(en.trim() ? { en: en.trim() } : {}), ...(ar.trim() ? { ar: ar.trim() } : {}) });

export function choiceFromRow(row: ChoiceRow): OptionChoice {
  if (!row.touched && row.original !== undefined) return row.original;
  const label = filled(row.en, row.ar);
  const delta = row.productId
    ? row.link === "menu" ? undefined : row.link === "free" ? 0 : readHundredths(row.price) ?? 0
    : row.price.trim() ? readHundredths(row.price) ?? undefined : undefined;
  if (!delta && !(row.productId && delta === 0) && !row.soldOut && !row.productId && !row.imageAssetId) return label;
  return { label, ...(delta !== undefined && (delta > 0 || row.productId) ? { priceMinorDelta: delta } : {}), ...(row.soldOut ? { soldOut: true } : {}),
    ...(row.productId ? { productId: row.productId } : {}), ...(row.imageAssetId ? { imageAssetId: row.imageAssetId } : {}) };
}

/** The most a customer picks in a group: the owner's number, fitted to the choices there are. */
export const fittedMax = (max: number, choices: number): number => Math.max(1, Math.min(max, choices, PICK_MAX));

export function optionFromDraft(draft: GroupDraft, pageLanguage: Locale): CatalogOption {
  const rows = draft.rows.filter((row) => !emptyRow(row));
  const source = draft.source;
  // A stored default follows its choice through a rename, and goes when the choice does.
  let defaultValue: string | undefined;
  // The customer page cannot unpick a single choice, so an optional one is "up to 1". A stored single group stays as it was.
  const upToOne = !draft.multi && !draft.required && (!source || source.selection === "multi");
  if (!draft.multi && !upToOne && source?.defaultValue !== undefined) {
    const row = rows.find((entry) => entry.original !== undefined && (choiceLabel(entry.original, "en") === source.defaultValue || choiceLabel(entry.original, "ar") === source.defaultValue));
    defaultValue = !row ? undefined : !row.touched ? source.defaultValue : (row[pageLanguage].trim() || row.en.trim() || row.ar.trim());
  }
  return {
    id: draft.id, title: filled(draft.en, draft.ar), values: rows.map(choiceFromRow),
    ...(draft.multi ? { selection: "multi" as const, max: fittedMax(draft.max, rows.length) } : upToOne ? { selection: "multi" as const, max: 1 } : source?.selection ? { selection: "single" as const } : {}),
    ...(draft.required || source?.required !== undefined || !source ? { required: draft.required } : {}),
    ...(defaultValue !== undefined ? { defaultValue } : {}),
  };
}

/** What differs from what the sheet opened with, to ask before closing throws it away. */
export const draftContent = (draft: GroupDraft): string => JSON.stringify([draft.en, draft.ar, draft.required, draft.multi, draft.multi ? draft.max : 0,
  draft.rows.filter((row) => !emptyRow(row)).map((row) => [row.en, row.ar, row.price, row.productId ? row.link : "", row.soldOut, row.productId, row.imageAssetId])]);

/** `unnamed`: the choices whose name is what is missing (a row problem can also be its price). */
export type GroupProblems = { name?: string; rows?: string; row: Record<string, string>; unnamed: string[] };

/** Why a group cannot be saved, as the server would refuse it (the page's language is required, the other optional). */
export function groupProblems(draft: GroupDraft, locale: Locale, pageLanguage: Locale | undefined): GroupProblems {
  const problems: GroupProblems = { row: {}, unnamed: [] };
  const named = (value: { en: string; ar: string }) => pageLanguage ? Boolean(value[pageLanguage].trim()) : Boolean(value.en.trim() || value.ar.trim());
  const inLanguage = !pageLanguage ? text(locale, "", "") : pageLanguage === "en" ? text(locale, " in English", " بالإنجليزية") : text(locale, " in Arabic", " بالعربية");
  if (!named(draft)) problems.name = text(locale, `Name this group${inLanguage}.`, `اكتب اسم المجموعة${inLanguage}.`);
  const rows = draft.rows.filter((row) => !emptyRow(row));
  if (!rows.length) problems.rows = text(locale, "Add at least one choice.", "أضف اختيارًا واحدًا على الأقل.");
  for (const row of rows) {
    const amount = row.price.trim() ? readHundredths(row.price) : null;
    const priceUsed = !row.productId || row.link === "other";
    if (!named(row) && !row.productId) { problems.row[row.key] = text(locale, `Name this choice${inLanguage}.`, `اكتب اسم الاختيار${inLanguage}.`); problems.unnamed.push(row.key); }
    else if (priceUsed && (amount === undefined || (amount !== null && amount > PRICE_MAX))) problems.row[row.key] = text(locale, "Price must be at least 0, with up to two decimal places.", "يجب ألا يقل السعر عن 0 وألا يتجاوز منزلتين عشريتين.");
    else if (row.productId && row.link === "other" && !amount) problems.row[row.key] = text(locale, "Type the other price, or choose Free.", "اكتب السعر الآخر، أو اختر «مجانًا».");
  }
  return problems;
}

export const hasProblems = (problems: GroupProblems): boolean => Boolean(problems.name || problems.rows || Object.keys(problems.row).length);

const choices = (count: number, locale: Locale) => locale === "en" ? `${count} choices` : arCount(count, ["اختيار واحد", "اختيارين", "اختيارات", "اختيار"]);

/**
 * Whether the groups of one item can be ordered. `blocked`: the required groups alone need more than an order holds, so
 * no customer could confirm it. `warning`: a customer who picks everything allowed is stopped at Confirm.
 */
export function orderLimit(options: readonly CatalogOption[], locale: Locale): { blocked: string | null; warning: string | null } {
  const required = options.filter((option) => option.required).length;
  if (required > ORDER_CHOICES_MAX) {
    return { blocked: text(locale, `${required} groups are required, but an order holds ${ORDER_CHOICES_MAX} choices for one item, so nobody could order it. Make some optional.`,
      `${required} مجموعات مطلوبة، لكن الطلب يحمل ${ORDER_CHOICES_MAX} اختيارات للصنف الواحد، فلن يستطيع أحد طلبه. اجعل بعضها اختياريًا.`), warning: null };
  }
  const possible = options.reduce((sum, option) => sum + (option.selection === "multi" ? Math.min(option.max ?? 1, option.values.length) : 1), 0);
  return { blocked: null, warning: possible > ORDER_CHOICES_MAX
    ? text(locale, `A customer can pick up to ${choices(possible, locale)} here, but an order holds ${ORDER_CHOICES_MAX} for one item. Past ${ORDER_CHOICES_MAX} they can't confirm.`,
      `يستطيع العميل اختيار حتى ${choices(possible, locale)} هنا، لكن الطلب يحمل ${ORDER_CHOICES_MAX} للصنف الواحد. بعد ${ORDER_CHOICES_MAX} لا يستطيع التأكيد.`)
    : null };
}

const optionBytes = (options: readonly CatalogOption[]) => new TextEncoder().encode(JSON.stringify(options)).byteLength;
const requiredCount = (options: readonly CatalogOption[]) => options.filter((option) => option.required).length;

/** Why this change to an item's groups cannot be kept, or null. A change that makes things better is never refused, so
 *  an item already past a limit can be brought back under it one group at a time. */
export function optionsProblem(next: readonly CatalogOption[], before: readonly CatalogOption[], locale: Locale): string | null {
  if (next.length > GROUPS_MAX && next.length > before.length) return text(locale, "An item holds 100 groups at most.", "الصنف يحمل ١٠٠ مجموعة بالكثير.");
  if (optionBytes(next) > OPTIONS_BYTES_MAX && optionBytes(next) > optionBytes(before)) {
    return text(locale, "This is more than one item can hold. Remove some choices or use shorter names.", "هذا أكثر مما يحمله صنف واحد. احذف بعض الاختيارات أو استخدم أسماء أقصر.");
  }
  return requiredCount(next) > requiredCount(before) ? orderLimit(next, locale).blocked : null;
}

/** "Required" or "Optional", with how many a customer picks: what the card and the add window say under a group's name. */
export function groupRule(option: CatalogOption, locale: Locale): { required: boolean; word: string; pick: string } {
  const required = option.required === true;
  return {
    required,
    word: required ? text(locale, "Required", "مطلوب") : text(locale, "Optional", "اختياري"),
    pick: option.selection === "multi" ? text(locale, `Choose up to ${option.max ?? 1}`, `اختر حتى ${option.max ?? 1}`) : text(locale, "Choose 1", "اختر واحدًا"),
  };
}

export type ShownChoice = { name: string; price: number | null; soldOut: boolean; item: CatalogProduct | null };

/** One choice as the customer sees it: a menu item shows its own name and, unless set, its own price. */
export function shownChoice(choice: OptionChoice, products: readonly CatalogProduct[], locale: Locale): ShownChoice {
  const priced = isPricedChoice(choice) ? choice : null;
  const item = priced?.productId ? products.find((product) => product.id === priced.productId) ?? null : null;
  const other = locale === "en" ? "ar" : "en";
  const name = (item && (item.title[locale] || item.title[other])) || choiceLabel(choice, locale) || choiceLabel(choice, other);
  const price = priced?.priceMinorDelta ?? (item ? item.priceMinor : null);
  return { name, price: price || null, soldOut: Boolean(priced?.soldOut), item };
}

/** The one-line summary of a group in the add window: "Required · Small, Large +20". */
export function groupSummary(option: CatalogOption, products: readonly CatalogProduct[], locale: Locale): string {
  const rule = groupRule(option, locale);
  const comma = text(locale, ", ", "، ");
  const named = option.values.map((value) => shownChoice(value, products, locale))
    .map((choice) => choice.price ? `${choice.name} +${(choice.price / 100).toString()}` : choice.name);
  const shown = named.length > 3 ? `${named.slice(0, 3).join(comma)} ${text(locale, `and ${named.length - 3} more`, `و${named.length - 3} غيرها`)}` : named.join(comma);
  const up = option.selection === "multi" ? ` · ${text(locale, `up to ${option.max ?? 1}`, `حتى ${option.max ?? 1}`)}` : "";
  return `${rule.word}${up} · ${shown}`;
}
