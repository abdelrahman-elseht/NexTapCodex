// Owns what the AI adds on top of the menu rows once they exist (owner decisions 2026-12-20): suggested add-ons per menu section (up to 3
// multi-select groups of names only: the owner sets every price, the AI never invents one, each marked "suggested, not on your menu"),
// suggested short descriptions for items that print none, and the owner's own picks and wording checked before the owner app applies them.
// The pattern is three AI options plus "write your own": the decision model's guard looks at every text a model reads first (the section
// titles and item names sent for suggestions; a description the owner writes), GLM only words suggestions, and short names the owner types
// go through the page's validators only, never a model. Every group is checked with the catalog's validateOptions and the 8192-byte
// options cap per product. Stateless and saves nothing: the owner app applies the group into each product of the category it picks
// (a fresh id per product) and saves through the catalog draft. A section whose name says its kind gets its add-ons by rule (add-on-rules.ts) with no model call. Excludes reading the menu (menu.ts) and the catalog rules (domain/catalog-validation.ts).
import { z } from "zod";
import type { DecisionModel } from "../bot/models";
import type { CatalogLocalizedText, CatalogOptionGroup, CatalogOptionValue } from "../domain/catalog";
import { CATALOG_PRODUCT_LIMIT } from "../domain/catalog-limits";
import { CATALOG_OPTIONS_MAX_BYTES, catalogOptionsBytes, validateOptions } from "../domain/catalog-validation";
import { DomainError } from "../domain/errors";
import { guarded } from "./brand-finish";
import { localize, plainText, type PageLanguage } from "./menu-options";
import type { VisionTextModel } from "./models";
import { ruleAddOns } from "./add-on-rules";
import { writeOtherLanguage } from "./menu-translate";

export const ADD_ON_NOTE = { en: "Suggested, not on your menu", ar: "مقترح، مش على المنيو بتاعك" } as const;
/** A request names up to the catalog's product limit of items in 30 sections (a read menu can hold more than a catalog's products): the guard is one call, the add-ons are asked in calls of 12 sections (what the writer takes), the descriptions in calls of 40 items. */
const MAX_CATEGORIES = 30, MAX_GROUPS = 3, MAX_NAMES = 8, MAX_DESCRIPTION = 2000;
export { MAX_NAMES as ADD_ON_MAX_NAMES };
const SECTIONS_PER_ADD_ON_CALL = 12, ITEMS_PER_DESCRIPTION_CALL = 40, MAX_DESCRIBED = 300;

const key = z.string().min(1).max(100);
const item = z.object({ key, name: z.string().max(240), hasDescription: z.boolean().default(false),
  /** The byte length of the item's option groups as JSON today (`[]` is 2); the group is checked against the 8192-byte cap with it. */
  optionsBytes: z.number().int().min(2).max(CATALOG_OPTIONS_MAX_BYTES).default(2),
  /** Names of choices the item already has, so a suggestion never repeats them. */ optionLabels: z.array(z.string().max(200)).max(60).default([]) }).strict();
const category = z.object({ key, title: z.string().max(240), items: z.array(item).min(1).max(100) }).strict();
/** Items in one request: a whole full catalog. The product cap applies when the owner saves (assertCatalogProductCount), not to a read menu's rows, which this route only words suggestions for. */
const MAX_ITEMS = CATALOG_PRODUCT_LIMIT;
export const menuSuggestSchema = z.object({ categories: z.array(category).min(1).max(MAX_CATEGORIES).refine((list) => list.reduce((sum, entry) => sum + entry.items.length, 0) <= MAX_ITEMS), languages: z.array(z.enum(["ar", "en"])).min(1).max(2).optional(),
  addOns: z.boolean().default(true), descriptions: z.boolean().default(true), batch: z.boolean().default(true) }).strict();
export type MenuSuggestBody = z.infer<typeof menuSuggestSchema>;

export interface AddOnSuggestion {
  categoryKey: string;
  /** The group as the catalog stores it (multi-select, names only, no price); the owner app gives each product a fresh id. */
  group: CatalogOptionGroup;
  suggested: true; note: typeof ADD_ON_NOTE; needsPrice: true;
  /** Item keys of the category whose options plus this group stay within the cap, and those that would not. */
  applyTo: string[]; tooBig: string[];
}
export interface DescriptionSuggestion { itemKey: string; text: CatalogLocalizedText; suggested: true }
export type MenuSuggestions = { refused: false; addOns: AddOnSuggestion[]; descriptions: DescriptionSuggestion[] } | { refused: true; reason: "instructions" | "unrelated" };

type Item = z.infer<typeof item>;

/** The group's bytes plus the array it joins: `[]` is 2 bytes, each later group adds a comma. */
const joinedBytes = (existing: number, group: CatalogOptionGroup) => existing + catalogOptionsBytes([group]) - 2 + (existing > 2 ? 1 : 0);
function placement(items: readonly Item[], group: CatalogOptionGroup): { applyTo: string[]; tooBig: string[] } {
  const applyTo: string[] = [], tooBig: string[] = [];
  for (const entry of items) (joinedBytes(entry.optionsBytes, group) <= CATALOG_OPTIONS_MAX_BYTES ? applyTo : tooBig).push(entry.key);
  return { applyTo, tooBig };
}

/** A multi-select group of names (or names with a printed price, `menu-extras.ts`), checked by the catalog's validators; null when it does not pass (or no name remains). */
export function addOnGroup(id: string, title: CatalogLocalizedText, names: CatalogOptionValue[], language: PageLanguage): CatalogOptionGroup | null {
  const values = names.slice(0, MAX_NAMES);
  if (!title[language] || values.length < 1) return null;
  const group: CatalogOptionGroup = { id, title, values, selection: "multi", max: Math.min(values.length, 20) };
  try { validateOptions([group], language); } catch (error) { if (error instanceof DomainError) return null; throw error; }
  return catalogOptionsBytes([group]) <= CATALOG_OPTIONS_MAX_BYTES ? group : null;
}

const same = (a: CatalogLocalizedText, b: ReadonlySet<string>) => [a.ar, a.en].some((text) => text && b.has(text.toLocaleLowerCase()));

export async function suggestMenuExtras(models: { decision: DecisionModel; vision: VisionTextModel }, body: MenuSuggestBody, language: PageLanguage): Promise<MenuSuggestions> {
  // Rules first (cost plan 2026-12-21, add-on-rules.ts): a section whose name says its kind gets its fixed group with no model call; only the rest are asked.
  const ruled = body.addOns ? body.categories.flatMap((entry) => { const groups = ruleAddOns(entry.title); return groups ? [{ key: entry.key, groups }] : []; }) : [];
  const ruledKeys = new Set(ruled.map((entry) => entry.key));
  const unruled = body.categories.filter((entry) => !ruledKeys.has(entry.key));
  // The titles and names go to a model as quoted data: they come back from the owner's browser, so the guard looks first (only at what a model will read).
  const read = body.descriptions ? body.categories : body.addOns ? unruled : [];
  const reason = read.length ? await guarded(models.decision, read.flatMap((entry) => [entry.title, ...entry.items.map((product) => product.name)]).filter(Boolean)) : null;
  if (reason) return { refused: true, reason: reason === "instructions" ? "instructions" : "unrelated" };
  const languages = body.languages ?? [language];
  if (!languages.includes(language)) languages.unshift(language);
  const batch = { batch: body.batch };
  const addOns: AddOnSuggestion[] = [], descriptions: DescriptionSuggestion[] = [];
  if (body.addOns) {
    const asked = unruled.map((entry) => ({ key: entry.key, title: entry.title, items: entry.items.map((product) => product.name).slice(0, 12) }));
    const calls = Array.from({ length: Math.ceil(asked.length / SECTIONS_PER_ADD_ON_CALL) }, (_, index) => asked.slice(index * SECTIONS_PER_ADD_ON_CALL, (index + 1) * SECTIONS_PER_ADD_ON_CALL));
    const proposed = [...ruled, ...(await Promise.all(calls.map((part) => models.vision.suggestAddOns(part, languages, batch)))).flat()];
    for (const entry of proposed) {
      const owned = body.categories.find((candidate) => candidate.key === entry.key);
      if (!owned) continue;
      const have = new Set(owned.items.flatMap((product) => product.optionLabels.map((label) => label.toLocaleLowerCase())));
      let index = 0;
      for (const raw of entry.groups.slice(0, MAX_GROUPS)) {
        const names: CatalogLocalizedText[] = [];
        for (const name of raw.names) {
          const text: CatalogLocalizedText = { ...(plainText(name.ar, 60) ? { ar: plainText(name.ar, 60)! } : {}), ...(plainText(name.en, 60) ? { en: plainText(name.en, 60)! } : {}) };
          // A name carrying a digit is a price or a quantity in disguise ("بطاطس +10"): the AI names, the owner prices.
          if ((!text.ar && !text.en) || /[\d٠-٩]/.test(`${text.ar ?? ""}${text.en ?? ""}`)) continue;
          if (!text[language]) text[language] = (language === "ar" ? text.en : text.ar)!;
          if (!same(text, have) && !names.some((done) => done[language] === text[language])) names.push(text);
        }
        const title = raw.titleAr || raw.titleEn ? { ...(raw.titleAr ? { ar: raw.titleAr } : {}), ...(raw.titleEn ? { en: raw.titleEn } : {}) } : { en: "Extras", ar: "إضافات" };
        const group = names.length >= 2 ? addOnGroup(`suggest-${entry.key}-${index}`, title[language] ? title : localize((title.ar ?? title.en)!, language), names, language) : null;
        if (!group) continue;
        index += 1;
        addOns.push({ categoryKey: owned.key, group, suggested: true, note: ADD_ON_NOTE, needsPrice: true, ...placement(owned.items, group) });
      }
    }
  }
  if (body.descriptions) {
    const bare = body.categories.flatMap((entry) => entry.items.filter((product) => !product.hasDescription).map((product) => ({ key: product.key, name: product.name, section: entry.title })));
    const wanted = new Set(bare.map((product) => product.key));
    const parts = Array.from({ length: Math.ceil(Math.min(bare.length, MAX_DESCRIBED) / ITEMS_PER_DESCRIPTION_CALL) }, (_, index) => bare.slice(index * ITEMS_PER_DESCRIPTION_CALL, (index + 1) * ITEMS_PER_DESCRIPTION_CALL));
    for (const written of (await Promise.all(parts.map((part) => models.vision.suggestDescriptions(part, languages, batch)))).flat()) {
      const text: CatalogLocalizedText = { ...(plainText(written.ar, 160) ? { ar: plainText(written.ar, 160)! } : {}), ...(plainText(written.en, 160) ? { en: plainText(written.en, 160)! } : {}) };
      if (wanted.has(written.key) && text[language]) { wanted.delete(written.key); descriptions.push({ itemKey: written.key, text, suggested: true }); }
    }
  }
  return { refused: false, addOns, descriptions };
}

// ---- the owner's picks: their own add-on names and description wording ----
const shortName = z.string().max(60);
export const menuFinishSchema = z.object({
  addOns: z.array(z.object({ categoryKey: key, title: z.string().max(60).optional(), names: z.array(shortName).min(1).max(MAX_NAMES),
    items: z.array(z.object({ key, optionsBytes: z.number().int().min(2).max(CATALOG_OPTIONS_MAX_BYTES).default(2) }).strict()).max(100).default([]) }).strict()).max(MAX_CATEGORIES).default([]),
  descriptions: z.array(z.object({ itemKey: key, text: z.string().max(MAX_DESCRIPTION) }).strict()).max(MAX_ITEMS).default([]),
}).strict();
export type MenuFinishBody = z.infer<typeof menuFinishSchema>;
export type MenuRejection = { part: "addOn" | "description"; ref: string; reason: "instructions" | "unrelated" | "not_plain_text" | "too_long" | "empty" | "invalid" };
export interface MenuFinish { addOns: Array<{ categoryKey: string; group: CatalogOptionGroup; applyTo: string[]; tooBig: string[] }>; descriptions: Array<{ itemKey: string; text: CatalogLocalizedText }>; rejected: MenuRejection[] }

/**
 * Add-on names are short labels: only the catalog's validators and the plain-text rule look at them, never a model, and a name over its limit
 * is refused, never cut; the names then get their other language (writeOtherLanguage). A description is long text: the guard reads all of them in one call first and a confident bad answer refuses every one
 * (the text is never echoed). Nothing here prices anything.
 */
export async function finishMenuPicks(models: { decision: DecisionModel; vision?: VisionTextModel }, body: MenuFinishBody, language: PageLanguage): Promise<MenuFinish> {
  const result: MenuFinish = { addOns: [], descriptions: [], rejected: [] };
  const own: Array<{ pick: MenuFinishBody["addOns"][number]; group: CatalogOptionGroup }> = [];
  for (const pick of body.addOns) {
    const names: CatalogLocalizedText[] = [];
    let bad: MenuRejection["reason"] | null = null;
    for (const name of pick.names) {
      const tidy = name.replace(/\s+/g, " ").trim();
      if (!tidy) continue;
      const text = plainText(tidy, 40);
      if (!text) { bad = tidy.length > 40 ? "too_long" : "not_plain_text"; break; }
      if (!names.some((done) => done[language] === localize(text, language)[language])) names.push(localize(text, language));
    }
    const titleText = pick.title?.trim() ? plainText(pick.title, 40) : "Extras";
    if (!bad && !titleText) bad = "not_plain_text";
    if (!bad && names.length < 1) bad = "empty";
    const title = bad || !titleText ? null : titleText === "Extras" && !pick.title?.trim() ? { en: "Extras", ar: "إضافات" } : localize(titleText, language);
    const group = !bad && title ? addOnGroup(`own-${pick.categoryKey}`, title, names, language) : null;
    if (!group) { result.rejected.push({ part: "addOn", ref: pick.categoryKey, reason: bad ?? "invalid" }); continue; }
    own.push({ pick, group });
  }
  // One language per page view: the owner's own words get their other language (the common list first, then the writer), so the other view
  // shows no copy of them; a group the writer can't fill keeps the words as typed. Placed after, as the filled group is larger.
  const filled = own.length && models.vision ? (await writeOtherLanguage(models.vision, [], own.map((entry) => ({ group: entry.group, sections: [], suggested: true as const, needsPrice: false })), { language, known: [], style: {}, batch: false })).addOns : [];
  own.forEach(({ pick }, index) => {
    const group = filled[index]?.group ?? own[index]!.group;
    result.addOns.push({ categoryKey: pick.categoryKey, group, ...placement(pick.items.map((entry) => ({ ...entry, name: "", hasDescription: false, optionLabels: [] })), group) });
  });
  const texts = body.descriptions.map((entry) => ({ ...entry, text: entry.text.replace(/\s+/g, " ").trim() })).filter((entry) => entry.text);
  const guard = await guarded(models.decision, texts.map((entry) => entry.text));
  const reason = guard ? (guard === "instructions" ? "instructions" as const : "unrelated" as const) : null;
  for (const entry of texts) {
    const text = reason ? null : plainText(entry.text, MAX_DESCRIPTION);
    if (reason || !text) { result.rejected.push({ part: "description", ref: entry.itemKey, reason: reason ?? (entry.text.length > MAX_DESCRIPTION ? "too_long" : "not_plain_text") }); continue; }
    result.descriptions.push({ itemKey: entry.itemKey, text: { [language]: text } });
  }
  for (const entry of body.descriptions) if (!entry.text.trim()) result.rejected.push({ part: "description", ref: entry.itemKey, reason: "empty" });
  return result;
}
