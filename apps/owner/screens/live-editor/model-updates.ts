// Owns pure, immutable edits to the profile-view model: section order, visibility, list items, and blank item factories.
// Excludes rendering, network saves, and copy; editors and the screen call these and decide when to persist.
import {
  LIST_SECTION_IDS,
  MOVABLE_SECTION_IDS,
  type ProfileBranch,
  type ProfileFaq,
  type ProfileImage,
  type ProfileLink,
  type ProfileModel,
  type ProfileProduct,
  type ProfileReview,
  type ProfileService,
} from "./profile-model";

type ListKey = "services" | "topPicks" | "testimonials" | "gallery" | "socialLinks" | "branches" | "faqs" | "payments";

const listKeyBySection: Record<string, ListKey> = {
  services: "services",
  "top-picks": "topPicks",
  reviews: "testimonials",
  gallery: "gallery",
  "social-links": "socialLinks",
  branches: "branches",
  faq: "faqs",
  "payment-options": "payments",
};

export function listKeyFor(section: string): ListKey | null {
  return listKeyBySection[section] ?? null;
}

export function isListSection(section: string): boolean {
  return (LIST_SECTION_IDS as readonly string[]).includes(section);
}

export function itemCount(model: ProfileModel, section: string): number {
  const key = listKeyFor(section);
  return key ? model[key].length : 0;
}

function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

export const blankImage = (): ProfileImage => ({ src: "", alt: "" });
export const blankService = (): ProfileService => ({ id: newId("service"), title: "", description: "", image: blankImage() });
export const blankProduct = (): ProfileProduct => ({ id: newId("product"), name: "", description: "", price: "", image: blankImage() });
export const blankReview = (): ProfileReview => ({ quote: "", author: "", rating: "5" });
export const blankLink = (): ProfileLink => ({ label: "", href: "" });
export const blankBranch = (): ProfileBranch => ({ name: "", address: "", directionsHref: "" });
export const blankFaq = (): ProfileFaq => ({ question: "", answer: "" });

const blankBySection: Record<string, () => unknown> = {
  services: blankService,
  "top-picks": blankProduct,
  reviews: blankReview,
  gallery: blankImage,
  "social-links": blankLink,
  branches: blankBranch,
  faq: blankFaq,
};

/** Appends a blank item to a list section and returns the new index, or null when the section is not a list. */
export function appendBlankItem(model: ProfileModel, section: string): { model: ProfileModel; index: number } | null {
  const key = listKeyFor(section);
  const blank = blankBySection[section];
  if (!key || !blank) return null;
  const items = [...model[key], blank()];
  return { model: { ...model, [key]: items }, index: items.length - 1 };
}

/** Replaces the item at index in a list section. Out-of-range indexes return the model unchanged. */
export function replaceItem<T>(model: ProfileModel, section: string, index: number, value: T): ProfileModel {
  const key = listKeyFor(section);
  if (!key || index < 0 || index >= model[key].length) return model;
  return { ...model, [key]: model[key].map((item, position) => (position === index ? value : item)) };
}

export function removeItem(model: ProfileModel, section: string, index: number): ProfileModel {
  const key = listKeyFor(section);
  if (!key || index < 0 || index >= model[key].length) return model;
  return { ...model, [key]: model[key].filter((_, position) => position !== index) };
}

/** Moves a list item one step earlier (-1) or later (+1). */
export function moveItem(model: ProfileModel, section: string, index: number, step: -1 | 1): ProfileModel {
  const key = listKeyFor(section);
  const target = index + step;
  if (!key || index < 0 || target < 0 || index >= model[key].length || target >= model[key].length) return model;
  const items = [...model[key]];
  [items[index], items[target]] = [items[target]!, items[index]!];
  return { ...model, [key]: items };
}

/** Movable section ids in their current order. Ids missing from sectionOrder keep their preset position after the ordered ones. */
export function orderedMovableIds(model: ProfileModel): string[] {
  const movable = new Set<string>(MOVABLE_SECTION_IDS);
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const id of model.sectionOrder ?? []) {
    if (movable.has(id) && !seen.has(id)) {
      seen.add(id);
      ordered.push(id);
    }
  }
  for (const id of MOVABLE_SECTION_IDS) if (!seen.has(id)) ordered.push(id);
  return ordered;
}

export function moveSection(model: ProfileModel, section: string, step: -1 | 1): ProfileModel {
  const ids = orderedMovableIds(model);
  const from = ids.indexOf(section);
  const to = from + step;
  if (from < 0 || to < 0 || to >= ids.length) return model;
  [ids[from], ids[to]] = [ids[to]!, ids[from]!];
  return { ...model, sectionOrder: ids };
}

export function setSectionHidden(model: ProfileModel, section: string, hidden: boolean): ProfileModel {
  const current = (model.hiddenSections ?? []).filter((id) => id !== section);
  return { ...model, hiddenSections: hidden ? [...current, section] : current };
}

export function isSectionHidden(model: ProfileModel, section: string): boolean {
  return (model.hiddenSections ?? []).includes(section);
}
