// Owns picking one menu item by two short closed questions instead of one long list: first which menu section the
// request (or photo) is about, then which item inside that section, each answer gated at the default 0.85 / 0.2. The
// section question rides in the caller's first call; a section that does not decide, or an item that is not in it, falls
// back to today's question over the nearest items so nothing gets worse. Pure: the caller does the model calls
// (text, voice or photo input) through `ask`. Excludes the questions' wording (questions.ts) and what to do with the item.
import { gate, type ClosedAnswer, type ClosedQuestion } from "./models";
import { ITEM_SEVERAL, SECTION_NONE, SECTION_UNCLEAR, sectionOptionId } from "./questions";
import { nearestItems, type MenuMap, type SearchItem, type SearchSection } from "./item-search";

/** Most sections offered in one question. */
export const SECTIONS_PER_QUESTION = 40;
/** Pseudo-section for items listed in no section, so they stay reachable by section. */
export const UNLISTED_SECTION = "_unlisted";
const unlistedSection: SearchSection = { id: UNLISTED_SECTION, title: { ar: "أصناف تانية", en: "other items" } };

/** How the caller words the two questions (a message's or a photo's). */
export interface ItemKit { section: (sections: readonly SearchSection[]) => ClosedQuestion; item: (items: readonly SearchItem[]) => ClosedQuestion }
export type AskModel = (questions: ClosedQuestion[]) => Promise<ClosedAnswer[] | null>;

export interface ItemPlan {
  /** The questions for the caller's first call: the section question (and, when eager, the fallback item question), or just the item question. */
  first: ClosedQuestion[];
  menu: MenuMap; text: string | undefined; kit: ItemKit; limit: number; eager: boolean;
  flat: ClosedQuestion; sectionQ: ClosedQuestion | null;
}

/** Items of one section (or of the unlisted pseudo-section). */
export function itemsOfSection(menu: MenuMap, sectionId: string): SearchItem[] {
  const known = new Set(menu.sections.map((section) => section.id));
  return menu.items.filter((item) => sectionId === UNLISTED_SECTION ? !item.sectionIds?.some((id) => known.has(id)) : Boolean(item.sectionIds?.includes(sectionId)));
}

function listedSections(menu: MenuMap): SearchSection[] {
  const withItems = menu.sections.filter((section) => itemsOfSection(menu, section.id).length > 0);
  return [...withItems, ...(itemsOfSection(menu, UNLISTED_SECTION).length ? [unlistedSection] : [])].slice(0, SECTIONS_PER_QUESTION);
}

/**
 * Two steps only when one list cannot hold the menu (more than `limit` items) and at least two sections have items;
 * otherwise the single question over the nearest items, as before. `limit`: items per question (15 nearest for text, 60 in
 * menu order for a voice note). `eager`: put the fallback item question in the first call too, which is cheaper when the
 * input is a photo or text and a second call would re-send the whole photo; a voice note asks it only when needed.
 */
export function planItemChoice(menu: MenuMap, text: string | undefined, kit: ItemKit, options: { limit: number; eager: boolean }): ItemPlan {
  const flat = kit.item(nearestItems(text ?? "", menu.items, options.limit));
  const sections = menu.items.length > options.limit ? listedSections(menu) : [];
  const sectionQ = sections.length >= 2 ? kit.section(sections) : null;
  return { menu, text, kit, ...options, flat, sectionQ, first: sectionQ ? (options.eager ? [sectionQ, flat] : [sectionQ]) : [flat] };
}

/** best: the most likely option's item and its confidence when that option is an item (not "none"), for callers that suggest rather than decide (photo matching). */
export type ItemChoice =
  | { kind: "item"; id: string }
  | { kind: "several" }
  | { kind: "none" }
  | { kind: "candidates"; ids: string[]; best?: { id: string; confidence: number } };

function interpret(question: ClosedQuestion, answers: readonly ClosedAnswer[]): ItemChoice {
  const answer = answers.find((entry) => entry.questionId === question.id);
  const verdict = gate(question, answer);
  if (verdict.decided) return verdict.optionId.startsWith("item:") ? { kind: "item", id: verdict.optionId.slice(5) } : verdict.optionId === ITEM_SEVERAL ? { kind: "several" } : { kind: "none" };
  const listed = new Set(question.options.map((option) => option.id));
  const ranked = [...(answer?.ranked ?? [])].filter((entry) => listed.has(entry.optionId) && Number.isFinite(entry.confidence)).sort((a, b) => b.confidence - a.confidence);
  const best = ranked[0];
  // "none" or "several" on top leaves one item candidate or none; pad to 3 from the ranked items, then from the question's
  // items (already the nearest first), so the owner always gets 2 or 3 real choices to tap.
  const ids = verdict.candidates.filter((id) => id.startsWith("item:"));
  if (ids.length < 2) {
    for (const id of [...ranked.map((entry) => entry.optionId), ...question.options.map((option) => option.id)]) {
      if (ids.length >= 3) break;
      if (id.startsWith("item:") && !ids.includes(id)) ids.push(id);
    }
  }
  return { kind: "candidates", ids: ids.map((id) => id.slice(5)), ...(best?.optionId.startsWith("item:") ? { best: { id: best.optionId.slice(5), confidence: best.confidence } } : {}) };
}

/** `answers`: the answers to plan.first. Asks at most one more call (item in the chosen section), or two when a lazy fallback is also needed. */
export async function resolveItem(plan: ItemPlan, answers: readonly ClosedAnswer[], ask: AskModel): Promise<ItemChoice> {
  const settleFlat = async (): Promise<ItemChoice> => {
    if (plan.sectionQ && !plan.eager) {
      const lazy = await ask([plan.flat]);
      return lazy ? interpret(plan.flat, lazy) : { kind: "candidates", ids: [] };
    }
    return interpret(plan.flat, answers);
  };
  if (!plan.sectionQ) return settleFlat();
  const section = gate(plan.sectionQ, answers.find((entry) => entry.questionId === plan.sectionQ!.id));
  if (!section.decided || section.optionId === SECTION_UNCLEAR) return settleFlat();
  if (section.optionId === SECTION_NONE) return { kind: "none" };
  const inSection = itemsOfSection(plan.menu, section.optionId.slice(sectionOptionId("").length));
  if (!inSection.length) return settleFlat();
  const question = plan.kit.item(nearestItems(plan.text ?? "", inSection, plan.limit));
  const second = await ask([question]);
  if (!second) return settleFlat();
  const choice = interpret(question, second);
  return choice.kind === "none" ? settleFlat() : choice;
}

