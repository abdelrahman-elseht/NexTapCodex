// Owns finding the menu items that differ only by flavour, topping or filling and merging one such family into one item with a flavour choice (owner decision
// 2026-12-21: "Nutella Waffle" and "Strawberry Waffle" are one Waffle with Nutella and Strawberry as its flavours, like the colours of a clothes item).
// A family is two or more items of one section whose names share a dish word or phrase (not a flavour word: menu-words.ts) and differ only by what is left,
// at most three words. Items whose other choices, description, tags or price visibility differ are left out, so a merge never loses what an item held.
// The merged item keeps the first item's id and section, the lowest price, and each flavour as a single choice whose added price keeps what a guest pays;
// a flavour's photo and sold-out mark go on its choice. Pure; the owner taps to merge (catalog-import-editor.tsx), and nothing merges by itself.
import { COLOURS, GENERIC_DISHES, GENERIC_FLAVOURS, gramsOf, NOT_A_DISH, STYLE_WORDS, wordsOf } from "./menu-words";

/** A gram that can't head a family: it holds a flavour word, or it is only a style or origin word ("French" alone; "French Toast" still can). */
const notADish = (gram: { words: string[] }) => gram.words.some((word) => NOT_A_DISH.has(word)) || gram.words.every((word) => STYLE_WORDS.has(word));

type Text = { en?: string | undefined; ar?: string | undefined };
type Choice = string | Text | { label: string | Text; priceMinorDelta?: number; soldOut?: boolean; productId?: string; imageAssetId?: string };
type Group = { id: string; title: Text; values: Choice[]; selection?: "single" | "multi" | undefined; required?: boolean | undefined; max?: number | undefined; defaultValue?: string | undefined };
/** What the merge reads of an item (the owner app's CatalogProduct and the Worker's catalog product both fit). */
export interface FamilyItem {
  id: string; title: Text; priceMinor: number | null; options: Group[]; categoryIds?: string[] | undefined; description?: Text | undefined; details?: unknown;
  visible: boolean; priceVisible: boolean; imageAssetId?: string | null | undefined; status?: string | undefined;
}
export interface FlavourFamily {
  /** The section's id (the items' first category). */ section: string;
  /** The dish, in the page language and the other one when every item's other name holds it too. */ base: Text;
  /** The items, in menu order, and each one's flavour (what is left of its name; "Plain" for an item named only the dish). */ members: Array<{ id: string; flavour: Text }>;
}

export const FLAVOUR_GROUP_ID = "flavour";
const FLAVOUR_TITLE: Required<Text> = { en: "Flavour", ar: "النكهة" };
const COLOUR_TITLE: Required<Text> = { en: "Colour", ar: "اللون" };
/** "Colour" when every choice is a colour word, else "Flavour". */
const titleOf = (flavours: readonly Text[]) => flavours.every((flavour) => Object.values(flavour).some((value) => value && wordsOf(value).every((word) => COLOURS.has(word.key)))) ? COLOUR_TITLE : FLAVOUR_TITLE;
const PLAIN: Required<Text> = { en: "Plain", ar: "سادة" };
const MAX_FLAVOUR_WORDS = 3;
const LEADING_STOP = new Set(["with", "and", "the", "of", "مع", "و", "ب", "بال"]);

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const blank = (text: Text | undefined) => !text || !Object.values(text).some((value) => value?.trim());
/** What is left of `name` once the words of `dish` (keys) are taken out, leading "with" and the like dropped; "" when nothing is left, null when the dish is not in it. */
function rest(name: string | undefined, dish: readonly string[]): string | null {
  const words = wordsOf(name);
  const at = words.findIndex((_, index) => dish.every((key, offset) => words[index + offset]?.key === key));
  if (at < 0) return null;
  const left = [...words.slice(0, at), ...words.slice(at + dish.length)];
  while (left.length && LEADING_STOP.has(left[0]!.key)) left.shift();
  return left.map((word) => word.surface).join(" ");
}
/** The dish words of `members` in one language: the longest word or two-word phrase (not a flavour word) every member's name holds. */
function dishOf(members: readonly FamilyItem[], language: "en" | "ar"): { key: string[]; surface: string } | null {
  const [first, ...others] = members.map((item) => gramsOf(item.title[language]).filter((gram) => !notADish(gram)));
  if (!first) return null;
  const shared = first.filter((gram) => others.every((grams) => grams.some((entry) => entry.key === gram.key))).sort((a, b) => b.words.length - a.words.length);
  return shared[0] ? { key: shared[0].words, surface: shared[0].surface } : null;
}
/** Whether two items can be one: the same other choices, description, tags, visibility and price visibility, and both priced or both not. */
const alike = (a: FamilyItem, b: FamilyItem) => same(a.options, b.options) && same(a.description, b.description) && same(a.details, b.details) && a.visible === b.visible
  && a.priceVisible === b.priceVisible && (a.priceMinor === null) === (b.priceMinor === null) && !a.options.some((group) => group.id === FLAVOUR_GROUP_ID);

/** The flavour families of `items`, section by section, in the page `language`: a two-word dish first, then the dish shared by most items, then the same again on the items left. */
export function flavourFamilies(items: readonly FamilyItem[], language: "en" | "ar"): FlavourFamily[] {
  const other: "en" | "ar" = language === "en" ? "ar" : "en";
  const bySection = new Map<string, FamilyItem[]>();
  for (const item of items) { const section = item.categoryIds?.[0] ?? ""; bySection.set(section, [...(bySection.get(section) ?? []), item]); }
  const families: FlavourFamily[] = [];
  for (const [section, list] of bySection) {
    let left = [...list];
    for (;;) {
      const counts = new Map<string, { words: string[]; surface: string; ids: string[] }>();
      for (const item of left) for (const gram of gramsOf(item.title[language])) {
        if (notADish(gram)) continue;
        const entry = counts.get(gram.key) ?? { words: gram.words, surface: gram.surface, ids: [] };
        if (!entry.ids.includes(item.id)) entry.ids.push(item.id);
        counts.set(gram.key, entry);
      }
      // a two-word dish first ("Croissant Roll" before "Croissant"), then the dish most items share
      const ranked = [...counts.values()].filter((entry) => entry.ids.length >= 2).sort((a, b) => b.words.length - a.words.length || b.ids.length - a.ids.length || (a.surface < b.surface ? -1 : 1));
      let found: FlavourFamily | null = null;
      for (const dish of ranked) {
        const holders = left.filter((item) => dish.ids.includes(item.id));
        // the items like the first holder, each with a short flavour (or none: "Plain")
        const members = holders.filter((item) => alike(item, holders[0]!)).flatMap((item) => {
          const flavour = rest(item.title[language], dish.words);
          // under a kind-of-dish word only a plain flavour counts ("Chocolate Cake" yes, "Cheese Cake" or "Honey Cake" no: other cakes)
          const plainFlavour = dish.words.length > 1 || !GENERIC_DISHES.has(dish.words[0]!) || (flavour !== null && flavour !== "" && wordsOf(flavour).every((word) => GENERIC_FLAVOURS.has(word.key)));
          // a style or origin is another dish, never a flavour ("Spanish Latte" is not a Latte flavour; "French Toast" and "French Coffee" never share a family)
          const styled = flavour !== null && wordsOf(flavour).some((word) => STYLE_WORDS.has(word.key));
          return flavour !== null && plainFlavour && !styled && wordsOf(flavour).length <= MAX_FLAVOUR_WORDS ? [{ item, flavour }] : [];
        });
        const flavours = new Set(members.map((member) => member.flavour.toLowerCase()));
        if (members.length < 2 || flavours.size < members.length || members.filter((member) => member.flavour).length < 2) continue;
        const otherDish = dishOf(members.map((member) => member.item), other);
        const otherRests = otherDish ? members.map((member) => rest(member.item.title[other], otherDish.key)) : [];
        const withOther = Boolean(otherDish) && otherRests.every((value) => value !== null) && new Set(otherRests).size === members.length;
        found = { section, base: { [language]: dish.surface, ...(withOther ? { [other]: otherDish!.surface } : {}) },
          members: members.map((member, index) => ({ id: member.item.id, flavour: member.flavour
            ? { [language]: member.flavour, ...(withOther && otherRests[index] ? { [other]: otherRests[index]! } : withOther ? { [other]: PLAIN[other] } : {}) }
            : { [language]: PLAIN[language], ...(withOther ? { [other]: otherRests[index] || PLAIN[other] } : {}) } })) };
        break;
      }
      if (!found) break;
      families.push(found);
      const taken = new Set(found.members.map((member) => member.id));
      left = left.filter((item) => !taken.has(item.id));
    }
  }
  return families;
}

/** One family as one item: the first member's id, section and photo, the dish as its name, the lowest price, and a single required flavour choice (each flavour's
 *  price above the lowest as its added price, its photo and sold-out mark on its choice). The other items are dropped; every other field is the first member's. */
export function mergeFamily<T extends FamilyItem>(items: readonly T[], family: FlavourFamily): T[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const members = family.members.flatMap((member) => byId.get(member.id) ? [{ item: byId.get(member.id)!, flavour: member.flavour }] : []);
  if (members.length < 2) return [...items];
  const first = members[0]!.item;
  const prices = members.map((member) => member.item.priceMinor).filter((price): price is number => price !== null);
  const lowest = prices.length ? Math.min(...prices) : null;
  const values: Choice[] = members.map(({ item, flavour }) => {
    const added = lowest !== null && item.priceMinor !== null ? item.priceMinor - lowest : 0;
    const soldOut = item.status === "out_of_stock" || item.status === "unavailable";
    return { label: flavour, ...(added > 0 ? { priceMinorDelta: added } : {}), ...(soldOut ? { soldOut: true } : {}), ...(item.imageAssetId ? { imageAssetId: item.imageAssetId } : {}) };
  });
  const group: Group = { id: FLAVOUR_GROUP_ID, title: { ...titleOf(members.map((member) => member.flavour)) }, values, selection: "single", required: true };
  const photo = members.find((member) => member.item.imageAssetId)?.item.imageAssetId ?? null;
  const merged: T = { ...first, title: { ...first.title, ...family.base, ...(family.base.en ? {} : { en: "" }), ...(family.base.ar ? {} : { ar: "" }) }, priceMinor: lowest,
    options: [group, ...first.options], imageAssetId: photo, ...(first.status === "out_of_stock" || first.status === "unavailable" ? { status: "available" } : {}) };
  const dropped = new Set(members.slice(1).map((member) => member.item.id));
  return items.flatMap((item) => item.id === first.id ? [merged] : dropped.has(item.id) ? [] : [item]);
}

/** Whether a family's merge leaves no flavour blank in the page language (a choice must have it). */
export const familyReady = (family: FlavourFamily, language: "en" | "ar") => !blank(family.base) && family.members.every((member) => Boolean(member.flavour[language]?.trim()));
