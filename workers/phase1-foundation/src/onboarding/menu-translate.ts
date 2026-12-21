// Owns writing the other language of what a menu printed in one language only (owner decision 2026-12-20): an item read as English "SPANISH LATTE" keeps that
// name and gets the Arabic one an Egyptian café would print (سبانش لاتيه), the same for its description and for each section name ("Cold Drinks" -> "مشروبات باردة"),
// and the other way round for an Arabic-only menu. It runs once on the reviewed rows (menu.ts), after the offline clean-up (menu-clean.ts): the names go to the writer
// model (GLM, `writeOtherLanguage`) in calls of up to 50 entries (items and sections together, each section once). The input is only text the vision model read from
// photos that already passed the guard, so there is no guard call here; the owner's own section names and the rows of a PDF's text (owner text) are never sent, so
// an owner's section keeps its text and joins their existing category in the importer. Every answer is a suggestion: it is checked with the catalog's own title and
// description validators (domain/catalog-validation.ts) and a plain-text rule, must be in the other script only (the source script is never copied into the other field) and
// differ from the source; one that fails is dropped and the cell stays empty. A written cell is listed in the row's `aiWritten` ("translated by AI"), never in `unsure`: unsure is kept for real doubts about what was read. A section's written half is not marked at all
// (it is one heading, not a read cell).
// A whole name or heading on the common café names list (menu-dictionary.ts) takes the list's spelling and is not sent to the writer (cost plan 2026-12-21).
// Option titles and choices (sizes, extras, add-ons read from the menu) printed in one language get the other one the same way (plan item 4, one language per page view).
// A section is one importer cell: the written part joins the printed one as "arabic english", the form a bilingual heading already has (section-names.ts). When the writer
// is down or not configured the rows come back as read. Pure but for the writer call; nothing is saved. Excludes reading the menu (menu.ts) and the prompt (bot/openrouter-parse.ts).
import { CATALOG_OPTIONS_MAX_BYTES, catalogOptionsBytes, validateCatalogDescription, validateCatalogTitle, validateOptions } from "../domain/catalog-validation";
import { DomainError } from "../domain/errors";
import { ModelUnavailableError } from "../bot/models";
import type { ImportColumn, ReviewedRow } from "./import-rows";
import { optionsCell, plainText, type PageLanguage } from "./menu-options";
import type { CatalogOptionGroup } from "../domain/catalog";
import type { ReadAddOn } from "./menu-extras";
import type { MenuLanguageEntry, MenuLanguageStyle, VisionTextModel, WrittenMenuLanguage } from "./models";
import { foldWords } from "./section-names";
import { knownOtherLanguage } from "./menu-dictionary";

/** Entries (item names and section names together) in one writer call: 50, not 100, since the writer runs at medium effort (owner decision 2026-12-21): with 100 a call took 12 to 40 s and some hit the 40 s limit twice, leaving 200 names unwritten. */
export const NAMES_PER_WRITE_CALL = 50;
const MAX_NAME = 200, MAX_SECTION = 80, MAX_DESCRIPTION = 400;

/** What one run did, counts only (no menu text is ever logged): entries asked, cells written by kind, answers dropped, calls made and calls the writer could not answer. */
export interface OtherLanguageCounts { asked: number; names: number; descriptions: number; sections: number; dropped: number; calls: number; unavailable: number; /** Names and headings written from the common-name list (menu-dictionary.ts), not asked of the writer. */ fromList: number; /** Option titles and choices (sizes, extras, add-ons) given their other language. */ options: number }
export const noCounts = (): OtherLanguageCounts => ({ asked: 0, names: 0, descriptions: 0, sections: 0, dropped: 0, calls: 0, unavailable: 0, fromList: 0, options: 0 });

type Lang = "ar" | "en";
const other = (lang: Lang): Lang => (lang === "ar" ? "en" : "ar");
const LETTERS: Record<Lang, RegExp> = { ar: /\p{Script=Arabic}/u, en: /\p{Script=Latin}/u };
const column = (kind: "name" | "description", lang: Lang): ImportColumn => `${kind} ${lang.toUpperCase()}` as ImportColumn;
const fold = (text: string) => foldWords(text).join(" ");

/** The one language a cell is written in, or null when it has both scripts or neither (a "SPANISH LATTE" is en; "Latte لاتيه" is not one-language). */
function onlyLang(text: string): Lang | null {
  const ar = LETTERS.ar.test(text), en = LETTERS.en.test(text);
  return ar === en ? null : ar ? "ar" : "en";
}

/** The written text when it is plain, in the other script only, and not the source again; undefined otherwise. */
function acceptable(written: string | undefined, source: string, target: Lang, max: number): string | undefined {
  const text = plainText(written, max);
  if (!text || !LETTERS[target].test(text) || LETTERS[other(target)].test(text) || fold(text) === fold(source)) return undefined;
  return text;
}

const passes = (check: () => void): boolean => { try { check(); return true; } catch (error) { if (error instanceof DomainError) return false; throw error; } };

/** An option title or choice label as menu-options.ts stores it: one language's text, copied into the page's language when that one was missing. */
type Localized = Partial<Record<Lang, string>>;
const isLocalized = (value: unknown): value is Localized => Boolean(value) && typeof value === "object" && !Array.isArray(value) && ("en" in (value as object) || "ar" in (value as object));
/** The text of `value` in its own script and the language it lacks, when only one language is really there (the other missing or a copy); null otherwise. */
function loneOption(value: Localized): { lang: Lang; text: string } | null {
  const en = value.en?.trim(), ar = value.ar?.trim();
  const realEn = en && onlyLang(en) === "en" ? en : undefined, realAr = ar && onlyLang(ar) === "ar" ? ar : undefined;
  if (realEn && !realAr) return { lang: "en", text: realEn };
  if (realAr && !realEn) return { lang: "ar", text: realAr };
  return null;
}
/** Every localized title and label in the groups, for reading and filling in place. */
function optionTexts(groups: readonly CatalogOptionGroup[]): Localized[] {
  const out: Localized[] = [];
  for (const group of groups) {
    if (isLocalized(group.title)) out.push(group.title);
    for (const value of group.values) {
      if (isLocalized(value)) out.push(value);
      else if (value && typeof value === "object" && "label" in value && isLocalized(value.label)) out.push(value.label);
    }
  }
  return out;
}
const cloneGroups = (groups: readonly CatalogOptionGroup[]): CatalogOptionGroup[] => JSON.parse(JSON.stringify(groups)) as CatalogOptionGroup[];
const MAX_OPTION = 60;

interface Item { index: number; key: string; name?: { lang: Lang; text: string }; description?: { lang: Lang; text: string }; /** The name's other language from the common-name list (menu-dictionary.ts). */ listed?: string }

/**
 * Writes the other language of the one-language names, descriptions and sections of `rows` (photo rows only) and returns the rows with those cells filled (names and descriptions listed in `aiWritten`, the section heading not marked),
 * and the add-ons with their section names followed. `known` are the owner's own section names (kept as they are).
 */
export async function writeOtherLanguage(vision: VisionTextModel, rows: readonly ReviewedRow[], addOns: readonly ReadAddOn[], options: {
  language: PageLanguage; known: readonly string[]; style: MenuLanguageStyle; batch: boolean;
}): Promise<{ rows: ReviewedRow[]; addOns: ReadAddOn[]; counts: OtherLanguageCounts }> {
  const counts = noCounts();
  const items: Item[] = [];
  rows.forEach((row, index) => {
    if (row.source !== "photo") return;
    const lone = (kind: "name" | "description") => {
      const en = row.values[column(kind, "en")].trim(), ar = row.values[column(kind, "ar")].trim();
      return en && !ar ? { lang: "en" as const, text: en } : ar && !en ? { lang: "ar" as const, text: ar } : undefined;
    };
    const name = lone("name"), description = lone("description");
    const listed = name ? knownOtherLanguage("item", name.text, name.lang) : undefined;
    if (name || description) items.push({ index, key: `i${index}`, ...(name ? { name } : {}), ...(description ? { description } : {}), ...(listed ? { listed } : {}) });
  });
  const owned = new Set(options.known.map(fold));
  const sections = new Map<string, { key: string; lang: Lang; text: string; listed?: string }>();
  for (const row of rows) {
    const section = row.values.section.trim();
    if (row.source !== "photo" || !section || sections.has(section) || owned.has(fold(section))) continue;
    const lang = onlyLang(section);
    if (lang) sections.set(section, { key: `s${sections.size}`, lang, text: section, ...(knownOtherLanguage("section", section, lang) ? { listed: knownOtherLanguage("section", section, lang)! } : {}) });
  }

  // Option titles and choices (sizes, extras, read add-ons) written in one language only (plan item 4: one language per page view): each text once, from the
  // common list when it holds it, else from the writer with the other names.
  const optionSources = new Map<string, { key: string; lang: Lang; text: string; listed?: string }>();
  const optionKey = (lone: { lang: Lang; text: string }) => `${lone.lang}:${fold(lone.text)}`;
  const photoGroups = [...rows.filter((row) => row.source === "photo").map((row) => row.options), ...addOns.map((addOn) => [addOn.group])];
  for (const groups of photoGroups) for (const text of optionTexts(groups)) {
    const lone = loneOption(text);
    if (!lone || optionSources.has(optionKey(lone))) continue;
    const listed = knownOtherLanguage("choice", lone.text, lone.lang);
    optionSources.set(optionKey(lone), { key: `o${optionSources.size}`, ...lone, ...(listed ? { listed } : {}) });
  }

  // A name or heading on the common-name list is not sent: the writer gets only what the list does not hold (an item with a listed name still sends its description).
  const entries: MenuLanguageEntry[] = [
    ...items.flatMap((item): MenuLanguageEntry[] => {
      const row = rows[item.index]!;
      const name = item.listed ? undefined : item.name;
      if (!name && !item.description) return [];
      const context = name ? row.values.section.trim() : [row.values["name EN"], row.values["name AR"]].filter(Boolean).join(" / ");
      return [{ key: item.key, kind: "item", ...(name ? { name } : {}), ...(item.description ? { description: item.description } : {}), ...(context ? { context } : {}) }];
    }),
    ...[...sections.values()].filter((section) => !section.listed).map((section): MenuLanguageEntry => ({ key: section.key, kind: "section", name: { lang: section.lang, text: section.text } })),
    ...[...optionSources.values()].filter((option) => !option.listed).map((option): MenuLanguageEntry => ({ key: option.key, kind: "item", name: { lang: option.lang, text: option.text }, context: "a menu option or add-on choice" })),
  ];
  const listedCount = items.filter((item) => item.listed).length + [...sections.values()].filter((section) => section.listed).length + [...optionSources.values()].filter((option) => option.listed).length;
  counts.asked = entries.length;
  if (!entries.length && !listedCount) return { rows: [...rows], addOns: [...addOns], counts };

  const parts = Array.from({ length: Math.ceil(entries.length / NAMES_PER_WRITE_CALL) }, (_, index) => entries.slice(index * NAMES_PER_WRITE_CALL, (index + 1) * NAMES_PER_WRITE_CALL));
  counts.calls = parts.length;
  const answers = new Map<string, WrittenMenuLanguage>();
  await Promise.all(parts.map(async (part) => {
    try { for (const written of await vision.writeOtherLanguage(part, options.style, { batch: options.batch })) answers.set(written.key, written); } catch (error) {
      if (!(error instanceof ModelUnavailableError)) throw error;
      counts.unavailable += 1;
    }
  }));

  const result = rows.map((row): ReviewedRow => ({ ...row, values: { ...row.values }, unsure: [...row.unsure] }));
  const mark = (row: ReviewedRow, columnName: ImportColumn) => { const list = row.aiWritten ??= []; if (!list.includes(columnName)) list.push(columnName); };
  for (const item of items) {
    const row = result[item.index]!, written = answers.get(item.key);
    for (const kind of ["name", "description"] as const) {
      const source = item[kind];
      if (!source) continue;
      const target = other(source.lang);
      const fromList = kind === "name" ? item.listed : undefined;
      const text = acceptable(fromList ?? written?.[kind], source.text, target, kind === "name" ? MAX_NAME : MAX_DESCRIPTION);
      const joined = { [source.lang]: source.text, ...(text ? { [target]: text } : {}) };
      const valid = text !== undefined && passes(() => (kind === "name" ? validateCatalogTitle(joined, options.language) : validateCatalogDescription(joined, options.language)));
      if (!valid) { if (written?.[kind] !== undefined) counts.dropped += 1; continue; }
      row.values[column(kind, target)] = text!;
      mark(row, column(kind, target));
      counts[kind === "name" ? "names" : "descriptions"] += 1;
      if (fromList) counts.fromList += 1;
    }
  }

  const renamed = new Map<string, string>();
  for (const [section, entry] of sections) {
    const written = entry.listed ?? answers.get(entry.key)?.name;
    const text = acceptable(written, entry.text, other(entry.lang), MAX_SECTION);
    if (entry.listed && text) counts.fromList += 1;
    // One importer cell: the Arabic part first, as a bilingual heading is printed and merged (section-names.ts).
    const combined = text ? (entry.lang === "ar" ? `${entry.text} ${text}` : `${text} ${entry.text}`) : undefined;
    if (!combined || !passes(() => validateCatalogTitle({ en: combined, ar: combined }, options.language))) { if (written !== undefined) counts.dropped += 1; continue; }
    renamed.set(section, combined);
    counts.sections += 1;
  }
  for (const row of result) {
    const next = renamed.get(row.values.section.trim());
    if (next) row.values.section = next;
  }
  // Fills the option texts on a copy of each row's groups; a row keeps its old groups when the filled ones fail the catalog's checks (validators, the options cap).
  const optionWritten = new Map<string, string>();
  for (const [id, option] of optionSources) {
    const text = acceptable(option.listed ?? answers.get(option.key)?.name, option.text, other(option.lang), MAX_OPTION);
    if (text) optionWritten.set(id, text); else if (answers.get(option.key)?.name !== undefined) counts.dropped += 1;
  }
  const filled = (groups: readonly CatalogOptionGroup[]): CatalogOptionGroup[] | null => {
    if (!optionWritten.size) return null;
    const copy = cloneGroups(groups);
    let changed = 0;
    for (const text of optionTexts(copy)) {
      const lone = loneOption(text), written = lone && optionWritten.get(optionKey(lone));
      if (!lone || !written) continue;
      text[other(lone.lang)] = written;
      changed += 1;
    }
    if (!changed || !passes(() => validateOptions(copy, options.language)) || catalogOptionsBytes(copy) > CATALOG_OPTIONS_MAX_BYTES) return null;
    counts.options += changed;
    return copy;
  };
  for (const row of result) {
    if (row.source !== "photo" || !row.options.length) continue;
    const groups = filled(row.options);
    if (!groups) continue;
    row.options = groups;
    row.values["option groups"] = optionsCell(groups, options.language).cell;
  }
  const keptAddOns = addOns.map((addOn) => {
    const groups = filled([addOn.group]);
    return { ...addOn, ...(groups ? { group: groups[0]! } : {}), sections: addOn.sections.map((section) => renamed.get(section) ?? section) };
  });
  return { rows: result, addOns: keptAddOns, counts };
}
