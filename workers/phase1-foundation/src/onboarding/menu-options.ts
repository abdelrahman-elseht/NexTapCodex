// Owns turning what the menu reader found on one row into the catalog's own shapes: option groups (sizes, extras with a price added,
// plain choices) as `CatalogOptionGroup`, item-window details (tags, includes, facts) as `CatalogProductDetails`, and the importer's
// "option groups" cell for the same groups. The rules stay in the catalog's validators (`validateOptions`, `validateDetails`,
// the 8192-byte options cap in domain/catalog-validation.ts): a group or detail that fails them is dropped and named in the row's
// `notes`, so what is returned saves as given. Excludes reading the menu (menu.ts) and the model call (bot/openrouter.ts).
import type { CatalogLocalizedText, CatalogOptionGroup, CatalogOptionValue, CatalogProductDetails } from "../domain/catalog";
import { CATALOG_OPTIONS_MAX_BYTES, catalogOptionsBytes, validateDetails, validateOptions } from "../domain/catalog-validation";
import { DomainError } from "../domain/errors";
import { isPlainLabel } from "../domain/profile-labels";
import type { RawMenuRow, RawOptionGroup } from "./models";

export type PageLanguage = "ar" | "en";
/** What the row's cells could not hold or the validators dropped; a row carries each at most once. */
export type RowNote = "options_csv_lossy" | "options_dropped" | "options_over_cap" | "sizes_need_price" | "details_dropped";

const arabic = (text: string) => /\p{Script=Arabic}/u.test(text);
/** A text in the script it is written in, copied to the page's language when that one is missing (the importer shares a group title the same way), because the page needs its own language. */
export function localize(text: string, language: PageLanguage): CatalogLocalizedText {
  const own: PageLanguage = arabic(text) ? "ar" : "en";
  return own === language ? { [language]: text } : { [own]: text, [language]: text };
}
/** Keeps what is plain, tidy and within `max`, as the owner app's labels are; undefined otherwise. */
export function plainText(value: string | undefined, max: number): string | undefined {
  const tidy = value?.replace(/\s+/g, " ").trim();
  return tidy && tidy.length <= max && isPlainLabel(tidy) ? tidy : undefined;
}

const SIZE_TITLE = { en: "Size", ar: "الحجم" };
const EXTRAS_TITLE = { en: "Extras", ar: "إضافات" };
const CHOICE_TITLE = { en: "Choice", ar: "اختيار" };
const pounds = (minor: number) => (Number.isInteger(minor / 100) ? String(minor / 100) : (minor / 100).toFixed(2));

function groupOf(index: number, raw: RawOptionGroup, language: PageLanguage): CatalogOptionGroup | null {
  const choices = raw.choices.flatMap((choice) => {
    const label = plainText(choice.label, 60);
    return label ? [{ label, ...(choice.plusMinor ? { plusMinor: choice.plusMinor } : {}) }] : [];
  });
  if (!choices.length) return null;
  const title = plainText(raw.title, 60);
  const fallback = raw.multi ? EXTRAS_TITLE : CHOICE_TITLE;
  const values: CatalogOptionValue[] = choices.map((choice) => choice.plusMinor === undefined ? localize(choice.label, language)
    : { label: localize(choice.label, language), priceMinorDelta: choice.plusMinor });
  return { id: `read-${index}`, title: title ? localize(title, language) : fallback, values,
    ...(raw.multi ? { selection: "multi" as const, max: Math.min(values.length, 20) } : { selection: "single" as const }) };
}

const CHOICE_SPLIT = /\s*(?:\s-\s|–|,|،|\/|\bor\b|\sأو\s|\sاو\s)\s*/iu;
const CHOICES_AR = /(?:ب?اختيار(?:ك|ات)?)\s+(?:من\s+)?((?:ال)?[\p{Script=Arabic}]+(?:\s+(?:ال)?[\p{Script=Arabic}]+)?)?\s*\(([^()]{3,160})\)/u;
const CHOICES_EN = /\bchoice\s+of\s+([a-z][a-z ]{1,30}?)\s*(?:\(([^()]{3,160})\)|:\s*([^.;()]{3,160}))/i;
/**
 * A choice the menu prints inside a description ("واختيارك من البطاطس (ويدجز - هاش براون - فرينش فرايز)", "choice of potatoes (wedges, hash brown, fries)") as a single-choice
 * group, included in the price (plan, 2026-12-21: the guest picks it, so the owner does not have to type it). Only with the words "choice"/"اختيار" and 2 to 6 short choices; anything else
 * is left to the description.
 */
export function descriptionChoices(row: RawMenuRow): RawOptionGroup[] {
  const found: RawOptionGroup[] = [];
  const add = (title: string | undefined, list: string) => {
    const choices = list.split(CHOICE_SPLIT).map((choice) => choice.replace(/^[\s(-]+|[\s)-]+$/g, "").trim()).filter(Boolean);
    if (choices.length < 2 || choices.length > 6 || choices.some((choice) => choice.length > 40 || /^\d+$/.test(choice))) return;
    found.push({ ...(title ? { title } : {}), multi: false, choices: choices.map((label) => ({ label })) });
  };
  const ar = row.descriptionAr ? CHOICES_AR.exec(row.descriptionAr) : null;
  if (ar) add(ar[1]?.trim(), ar[2]!);
  const en = row.descriptionEn ? CHOICES_EN.exec(row.descriptionEn) : null;
  if (en) add(en[1]!.trim().replace(/^./, (first) => first.toUpperCase()), (en[2] ?? en[3])!);
  // the same choice printed in both languages is one group, in the page's reading order (Arabic first when both are found: the importer copies the other language over)
  return found.slice(0, 1);
}

/** Option groups of one row: its sizes (a choice; the item's own price is the smallest size, each choice adds the difference) then the printed options. */
export function readOptionGroups(row: RawMenuRow, language: PageLanguage): { groups: CatalogOptionGroup[]; notes: RowNote[] } {
  const notes = new Set<RowNote>();
  const candidates: CatalogOptionGroup[] = [];
  if (row.sizes?.length) {
    if (row.priceMinor === undefined) notes.add("sizes_need_price");
    else {
      const base = row.priceMinor;
      const sizes = row.sizes.flatMap((size) => { const label = plainText(size.label, 60); return label ? [{ label, delta: Math.max(0, size.priceMinor - base) }] : []; });
      if (sizes.length) candidates.push({ id: "read-size", title: SIZE_TITLE, selection: "single",
        values: sizes.map((size) => ({ label: localize(size.label, language), priceMinorDelta: size.delta })) });
    }
  }
  // a choice printed only in the description joins the printed options unless they already hold it
  const printed = row.options ?? [];
  const known = new Set(printed.flatMap((group) => group.choices.map((choice) => choice.label.trim().toLowerCase())));
  const fromText = descriptionChoices(row).filter((group) => !group.choices.some((choice) => known.has(choice.label.trim().toLowerCase())));
  [...printed, ...fromText].forEach((raw, index) => { const group = groupOf(index, raw, language); if (group) candidates.push(group); else notes.add("options_dropped"); });
  const groups: CatalogOptionGroup[] = [];
  for (const group of candidates) {
    try { validateOptions([group], language); } catch (error) { if (!(error instanceof DomainError)) throw error; notes.add("options_dropped"); continue; }
    if (catalogOptionsBytes([...groups, group]) > CATALOG_OPTIONS_MAX_BYTES) { notes.add("options_over_cap"); continue; }
    groups.push(group);
  }
  return { groups, notes: [...notes] };
}

/** Details printed on the menu for the item, as the item window stores them; all of them are dropped (and noted) when the catalog's validator refuses the set. */
export function readDetails(row: RawMenuRow, language: PageLanguage): { details?: CatalogProductDetails; notes: RowNote[] } {
  const list = (items: string[] | undefined, max: number) => (items ?? []).flatMap((item) => { const text = plainText(item, max); return text ? [localize(text, language)] : []; });
  const tags = list(row.tags, 40), includes = list(row.includes, 80);
  const facts = (row.facts ?? []).flatMap((fact) => { const label = plainText(fact.label, 40), value = plainText(fact.value, 40); return label && value ? [{ label: localize(label, language), value: localize(value, language) }] : []; });
  if (!tags.length && !includes.length && !facts.length) return { notes: [] };
  const details: CatalogProductDetails = { ...(tags.length ? { tags } : {}), ...(facts.length ? { facts } : {}), ...(includes.length ? { includes } : {}) };
  try { validateDetails(details, language); } catch (error) { if (!(error instanceof DomainError)) throw error; return { notes: ["details_dropped"] }; }
  return { details, notes: [] };
}

const cellText = (text: CatalogLocalizedText, language: PageLanguage) => (text[language] ?? text.en ?? text.ar ?? "").replace(/[|=:;,]/g, " ").replace(/\s+/g, " ").trim();
const valueLabel = (value: CatalogOptionValue): CatalogLocalizedText => typeof value === "string" ? { en: value } : "label" in value ? (typeof value.label === "string" ? { en: value.label } : value.label) : value;

/**
 * The importer's "option groups" cell, "Group:Choice=10|Choice;Group2:X". The cell is lossy: every group becomes single-select with no
 * "required", the title is shared by both languages, a separator inside a name is replaced by a space, and the importer reads "=10" as 10 more, so an extra to tick is a choice there.
 * `lossy` is true when the structured groups hold more than the cell can say; the structured groups are what the owner app should use.
 */
export function optionsCell(groups: readonly CatalogOptionGroup[], language: PageLanguage): { cell: string; lossy: boolean } {
  let lossy = false;
  const cell = groups.map((group) => {
    const title = cellText(group.title, language);
    if (group.selection === "multi" || group.required || title !== (group.title[language] ?? "")) lossy = true;
    return `${title}:${group.values.map((value) => {
      const label = cellText(valueLabel(value), language);
      if (label !== (valueLabel(value)[language] ?? "")) lossy = true;
      const delta = typeof value === "object" && "priceMinorDelta" in value && value.priceMinorDelta !== undefined ? `=${pounds(value.priceMinorDelta)}` : "";
      return `${label}${delta}`;
    }).join("|")}`;
  }).join(";");
  return { cell, lossy };
}
