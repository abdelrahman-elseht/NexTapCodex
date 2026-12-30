// Owns the rules of the new setup's "choices" screen: what a section's items can be chosen with. A card is one choice group
// (Size, Milk, Extras) as the section holds it: read from the menu, one of the menu's "Extras" with no item of its own,
// suggested, or the owner's. Ticking puts the group on items, unticking takes it off, and a price is only what the owner
// typed or the menu printed. Pure: no screen, no network. The saving is use-menu.ts; what is offered is choice-ideas.ts.
import type { CatalogDraft, CatalogOption, CatalogProduct, Localized, OptionChoice } from "@/apps/owner/screens/catalog/catalog-model";
import type { KeptAddOn } from "@/apps/owner/screens/onboarding/menu-parts";
import { isPricedChoice } from "@/apps/owner/screens/catalog/catalog-model";
import { optionsProblem } from "@/apps/owner/screens/catalog/option-model";
import { FLAVOUR_GROUP_ID } from "@/workers/phase1-foundation/src/onboarding/flavour-families";
import { foldWords } from "@/workers/phase1-foundation/src/onboarding/section-names";
import { itemsIn } from "./menu-model";

/** "menu": printed on the items; "extra": the menu's extras that no item was named for. The last three are the owner's to place. */
export type Origin = "menu" | "extra" | "suggested" | "own";

export type ChoiceCard = {
  /** The same while it is ticked, unticked or renamed by its own window. */
  key: string;
  origin: Origin;
  /** The name in the group's id on each item. */
  slug: string;
  /** What the card and its window show. A choice whose extra price differs between items carries none. */
  group: CatalogOption;
  on: boolean;
  /** The section's items that have it. */
  holders: string[];
  /** Indexes of choices whose extra price is not the same on every item. */
  varies: number[];
  /** A later page printed it on these items only: ticking puts it on them, joined to a group of the same name. */
  only?: string[];
};

/** A group taken off, with what each item had, so ticking it again puts the same prices back. */
export type Shelf = { origin: Origin; slug: string; byItem: Record<string, CatalogOption> };

export type Offered = { slug: string; group: CatalogOption; dishes?: Array<Partial<Localized>> };

const TAGS = { extra: "setup-xtra-", suggested: "setup-sug-", own: "setup-own-" } as const;
const originOfId = (id: string): Origin => (Object.entries(TAGS).find(([, tag]) => id.startsWith(tag))?.[0] as Origin | undefined) ?? "menu";
const slugOfId = (id: string) => (originOfId(id) === "menu" ? "" : id.slice(TAGS[originOfId(id) as keyof typeof TAGS].length).split("-")[0]!);

const fold = (text: string | undefined) => foldWords(text ?? "").join(" ");
/** Whether two names are one name: the same in English or in Arabic. */
export function sameName(a: Partial<Localized>, b: Partial<Localized>): boolean {
  return Boolean((fold(a.en) && fold(a.en) === fold(b.en)) || (fold(a.ar) && fold(a.ar) === fold(b.ar)));
}
export const slugOf = (title: Partial<Localized>) => (fold(title.en) || fold(title.ar)).replace(/[\s-]+/g, "_").slice(0, 30) || "choice";

export function labelOf(choice: OptionChoice): Partial<Localized> {
  const label = isPricedChoice(choice) ? choice.label : choice;
  return typeof label === "string" ? { en: label, ar: label } : label;
}
/** What a choice adds to the price. A menu item as a choice with none set keeps its own menu price (undefined). */
export function extraOf(choice: OptionChoice): number | undefined {
  if (!isPricedChoice(choice)) return 0;
  return choice.productId ? choice.priceMinorDelta : choice.priceMinorDelta ?? 0;
}

/** A choice with this extra price; none (null) leaves the name alone, as the Products screen writes it. */
export function priced(choice: OptionChoice, extra: number | null): OptionChoice {
  const rest = isPricedChoice(choice) ? { ...choice } : { label: choice as string | Partial<Localized> } as Extract<OptionChoice, { label: unknown }>;
  delete rest.priceMinorDelta;
  if (extra !== null && (extra > 0 || rest.productId)) return { ...rest, priceMinorDelta: extra };
  return Object.keys(rest).length === 1 ? rest.label as OptionChoice : rest;
}

const groupsOf = (product: CatalogProduct) => product.options.filter((group) => group.id !== FLAVOUR_GROUP_ID);
const groupOn = (product: CatalogProduct, title: Partial<Localized>) => groupsOf(product).find((group) => sameName(group.title, title));
const clampMax = (group: CatalogOption): CatalogOption =>
  (group.selection === "multi" ? { ...group, max: Math.max(1, Math.min(group.max ?? group.values.length, group.values.length, 20)) } : group);

export function choiceSections(menu: CatalogDraft) {
  return menu.categories.flatMap((section) => { const items = itemsIn(menu.products, section.id); return items.length ? [{ section, items }] : []; });
}

/** Several items' copies of one group as one: every choice any of them has, and the price where they agree. */
function together(copies: readonly CatalogOption[]): { group: CatalogOption; varies: number[] } {
  const found: OptionChoice[][] = [];
  for (const copy of copies) for (const choice of copy.values) {
    const at = found.find((list) => sameName(labelOf(list[0]!), labelOf(choice)));
    if (at) at.push(choice); else found.push([choice]);
  }
  const varies: number[] = [];
  const values = found.map((list, index) => {
    if (list.every((choice) => extraOf(choice) === extraOf(list[0]!))) return list[0]!;
    varies.push(index);
    return priced(list[0]!, null);
  });
  const first = copies[0]!;
  return { group: clampMax({ ...first, values, ...(first.selection === "multi" ? { max: Math.max(...copies.map((copy) => copy.max ?? 1)) } : {}) }), varies };
}

const RANK: Record<Origin, number> = { menu: 0, extra: 1, suggested: 2, own: 3 };

/**
 * The cards of one section, in an order that ticking does not change. `extras` are the menu's extras with no item, `ideas`
 * the suggestions, `shelf` what was unticked and `gone` the keys the owner removed.
 */
export function cardsFor(menu: CatalogDraft, sectionId: string, offered: { extras?: readonly Offered[]; ideas?: readonly Offered[]; shelf?: readonly Shelf[]; gone?: readonly string[] }): ChoiceCard[] {
  const { extras = [], ideas = [], shelf = [], gone = [] } = offered;
  const items = itemsIn(menu.products, sectionId);
  const held: Array<{ title: Partial<Localized>; copies: CatalogOption[]; holders: string[] }> = [];
  for (const item of items) for (const group of groupsOf(item)) {
    const entry = held.find((each) => sameName(each.title, group.title));
    if (!entry) held.push({ title: group.title, copies: [group], holders: [item.id] });
    else if (!entry.holders.includes(item.id)) { entry.copies.push(group); entry.holders.push(item.id); }
  }
  const cards: ChoiceCard[] = held.map(({ copies, holders }) => {
    // a group printed on any item counts as printed: its price differs by item and only the menu knows it
    const from = copies.find((copy) => originOfId(copy.id) === "menu") ?? copies[0]!;
    const origin = originOfId(from.id);
    const slug = slugOfId(from.id) || slugOf(from.title);
    return { key: `${origin}:${slug}`, origin, slug, on: true, holders, ...together([from, ...copies.filter((copy) => copy !== from)]) };
  });
  const there = (origin: Origin, slug: string, title: Partial<Localized>) =>
    cards.some((card) => (card.origin === origin && card.slug === slug) || sameName(card.group.title, title));
  for (const entry of shelf) {
    const copies = Object.values(entry.byItem);
    if (!copies.length || there(entry.origin, entry.slug, copies[0]!.title)) continue;
    cards.push({ key: `${entry.origin}:${entry.slug}`, origin: entry.origin, slug: entry.slug, on: false, holders: [], ...together(copies) });
  }
  const names = cards.filter((card) => card.on).flatMap((card) => card.group.values.map(labelOf));
  for (const [origin, list] of [["extra", extras], ["suggested", ideas]] as const) {
    for (const { slug, group, dishes } of list) {
      if (dishes) {
        const on = items.filter((item) => dishes.some((dish) => sameName(item.title, dish)));
        const values = group.values.filter((choice) => on.some((item) => !groupsOf(item).some((own) => own.values.some((each) => sameName(labelOf(each), labelOf(choice))))));
        if (values.length) cards.push({ key: `${origin}:${slug}`, origin, slug, on: false, holders: [], varies: [], only: on.map((item) => item.id), group: clampMax({ ...group, values }) });
        continue;
      }
      // a choice the items already have is not offered again
      const values = group.values.filter((choice) => !names.some((name) => sameName(name, labelOf(choice))));
      if (!values.length || there(origin, slug, group.title)) continue;
      cards.push({ key: `${origin}:${slug}`, origin, slug, on: false, holders: [], varies: [], group: clampMax({ ...group, values }) });
    }
  }
  const place = (card: ChoiceCard) => {
    const list = card.origin === "extra" ? extras : card.origin === "suggested" ? ideas : [];
    const at = list.findIndex((entry) => entry.slug === card.slug);
    return at < 0 ? list.length : at;
  };
  return cards.filter((card) => !gone.includes(card.key)).sort((a, b) => RANK[a.origin] - RANK[b.origin] || place(a) - place(b)
    || Number(Boolean(b.group.required)) - Number(Boolean(a.group.required)) || slugOf(a.group.title).localeCompare(slugOf(b.group.title)));
}

export type Change = { draft: CatalogDraft; /** Items with no room for one more group or choice. */ full: number };

/** `copy` put on an item that lacks it, unless the item has no room (the catalog's own limits). */
function withGroup(product: CatalogProduct, origin: Origin, slug: string, copy: CatalogOption): CatalogProduct | "full" | null {
  if (groupOn(product, copy.title)) return null;
  // an item is never a choice of itself
  const values = copy.values.filter((choice) => !(isPricedChoice(choice) && choice.productId === product.id));
  if (!values.length) return null;
  const id = origin === "menu" ? copy.id : `${TAGS[origin]}${slug}-${product.id}`.slice(0, 100);
  // what the menu printed goes back before what the owner placed, where it stood
  const after = origin === "menu" ? product.options.findIndex((group) => originOfId(group.id) !== "menu") : -1;
  const next = [...product.options];
  next.splice(after < 0 ? next.length : after, 0, clampMax({ ...copy, id, values }));
  return optionsProblem(next, product.options, "en") ? "full" : { ...product, options: next };
}

/** The plan's limits (catalog-api.ts loadCatalog puts them on the menu): a change that grows past one is left off the item,
 *  so the menu never holds what the server would refuse to save. */
function pastPlan(menu: CatalogDraft & { choiceLimit?: number; answerLimit?: number }, before: CatalogProduct, after: CatalogProduct): boolean {
  const { choiceLimit = Infinity, answerLimit = Infinity } = menu;
  return (after.options.length > choiceLimit && after.options.length > before.options.length)
    || after.options.some((group) => group.values.length > answerLimit && group.values.length > (before.options.find((each) => each.id === group.id)?.values.length ?? 0));
}

function onItems(menu: CatalogDraft, put: (product: CatalogProduct) => CatalogProduct | "full" | null): Change {
  let full = 0, changed = false;
  const products = menu.products.map((product) => {
    let next = put(product);
    if (next && next !== "full" && pastPlan(menu, product, next)) next = "full";
    if (next === "full") full += 1;
    if (!next || next === "full" || next === product) return product;
    changed = true;
    return next;
  });
  return { draft: changed ? { ...menu, products } : menu, full };
}

/** `copy`'s choices on an item that prints them: joined to its group of the same name, else a group of its own. */
function withChoices(product: CatalogProduct, copy: CatalogOption): CatalogProduct | "full" | null {
  const own = groupOn(product, copy.title);
  if (!own) return withGroup(product, "menu", "", copy);
  const more = copy.values.filter((choice) => !own.values.some((each) => sameName(labelOf(each), labelOf(choice))));
  if (!more.length) return null;
  const values = [...own.values, ...more];
  const group = clampMax({ ...own, values, ...(own.selection === "multi" && own.max === own.values.length ? { max: values.length } : {}) });
  const next = product.options.map((each) => (each === own ? group : each));
  return optionsProblem(next, product.options, "en") ? "full" : { ...product, options: next };
}

/**
 * Ticks a card. One taken off before goes back as each item had it. A group the owner places goes on every item of the
 * section that is not in `without`.
 */
export function tick(menu: CatalogDraft, sectionId: string, card: Pick<ChoiceCard, "origin" | "slug" | "group" | "only">, without: readonly string[] = [], shelf?: Shelf): Change {
  const { only } = card;
  if (only) return onItems(menu, (product) => (only.includes(product.id) ? withChoices(product, card.group) : null));
  return onItems(menu, (product) => {
    if (!product.categoryIds?.includes(sectionId)) return null;
    const had = shelf?.byItem[product.id];
    // a later page's choice may have made the group since: what was taken off joins it
    if (had) return groupOn(product, had.title) ? withChoices(product, had) : withGroup(product, card.origin, card.slug, had);
    if (card.origin === "menu" || without.includes(product.id)) return null;
    return withGroup(product, card.origin, card.slug, card.group);
  });
}

/** Puts a removed group back on the items that had it, and on no others. */
export function putBack(menu: CatalogDraft, shelf: Shelf): CatalogDraft {
  return onItems(menu, (product) => (shelf.byItem[product.id] ? withGroup(product, shelf.origin, shelf.slug, shelf.byItem[product.id]!) : null)).draft;
}

/** Unticks a card: off every item of the section, remembering what each had. */
export function untick(menu: CatalogDraft, sectionId: string, card: ChoiceCard): { draft: CatalogDraft; shelf: Shelf } {
  const byItem: Record<string, CatalogOption> = {};
  const { draft } = onItems(menu, (product) => {
    const group = product.categoryIds?.includes(sectionId) ? groupOn(product, card.group.title) : undefined;
    if (!group) return null;
    byItem[product.id] = group;
    return { ...product, options: product.options.filter((each) => each !== group) };
  });
  return { draft, shelf: { origin: card.origin, slug: card.slug, byItem } };
}

/** One choice's extra price, typed by the owner: the same on every item of the section that has the choice. */
export function setExtra(menu: CatalogDraft, sectionId: string, title: Partial<Localized>, choice: OptionChoice, extra: number | null): CatalogDraft {
  return onItems(menu, (product) => {
    const group = product.categoryIds?.includes(sectionId) ? groupOn(product, title) : undefined;
    if (!group?.values.some((each) => sameName(labelOf(each), labelOf(choice)))) return null;
    const values = group.values.map((each) => (sameName(labelOf(each), labelOf(choice)) ? priced(each, extra) : each));
    return { ...product, options: product.options.map((each) => (each === group ? { ...group, values } : each)) };
  }).draft;
}

/** Each choice of `after` with the choice of `before` it was: unchanged, renamed, or (null) new. */
function pairs(before: readonly OptionChoice[], after: readonly OptionChoice[]): Array<[OptionChoice, OptionChoice | null]> {
  const left = new Set(before.keys());
  const was: Array<number | null> = after.map(() => null);
  const claim = (match: (old: OptionChoice, next: OptionChoice, i: number, j: number) => boolean) => after.forEach((next, j) => {
    if (was[j] !== null) return;
    const found = [...left].find((i) => match(before[i]!, next, i, j));
    if (found !== undefined) { was[j] = found; left.delete(found); }
  });
  claim((old, next) => JSON.stringify(old) === JSON.stringify(next));
  claim((old, next) => sameName(labelOf(old), labelOf(next)));
  claim((_old, _next, i, j) => i === j);
  return after.map((next, j) => [next, was[j] === null ? null : before[was[j]!]!]);
}

/**
 * What the group's window saved, made on every item of the section that has it. Only what changed is changed: an item
 * keeps its own prices and the choices it never had stay off it. `after` null takes the group away.
 */
export function editGroup(menu: CatalogDraft, sectionId: string, before: CatalogOption, after: CatalogOption | null): CatalogDraft {
  return onItems(menu, (product) => {
    const own = product.categoryIds?.includes(sectionId) ? groupOn(product, before.title) : undefined;
    if (!own) return null;
    if (!after) return { ...product, options: product.options.filter((each) => each !== own) };
    const values = pairs(before.values, after.values).flatMap(([next, old]): OptionChoice[] => {
      if (!old) return [next];
      const mine = own.values.find((each) => sameName(labelOf(each), labelOf(old)));
      if (!mine) return [];
      if (JSON.stringify(old) === JSON.stringify(next)) return [mine];
      const extra = extraOf(next) !== extraOf(old) ? extraOf(next) : extraOf(mine);
      return [priced(next, extra ?? null)];
    }).filter((choice) => !(isPricedChoice(choice) && choice.productId === product.id));
    if (!values.length) return { ...product, options: product.options.filter((each) => each !== own) };
    // the window's answer to "must pick" and "how many" replaces the item's; its own id stays
    const kept = { ...own };
    delete kept.selection; delete kept.max; delete kept.required; delete kept.defaultValue;
    const group = clampMax({ ...kept, ...after, id: own.id, values });
    return { ...product, options: product.options.map((each) => (each === own ? group : each)) };
  }).draft;
}

/** The items chosen for the groups the owner places: put on those, taken off the others of the section. */
export function setItems(menu: CatalogDraft, sectionId: string, cards: readonly ChoiceCard[], chosen: readonly string[]): Change {
  const placed = cards.filter((card) => card.on && card.origin !== "menu");
  let draft = menu, full = 0;
  for (const card of placed) {
    const copy = draft.products.filter((product) => card.holders.includes(product.id)).map((product) => groupOn(product, card.group.title)).find(Boolean) ?? card.group;
    const next = onItems(draft, (product) => {
      if (!product.categoryIds?.includes(sectionId)) return null;
      if (chosen.includes(product.id)) return withGroup(product, card.origin, card.slug, copy);
      const group = groupOn(product, card.group.title);
      return group ? { ...product, options: product.options.filter((each) => each !== group) } : null;
    });
    draft = next.draft;
    full = Math.max(full, next.full);
  }
  return { draft, full };
}

/** Which items the placed groups are on: the ticked ones' own, else all but those taken out before. */
export function itemsOf(items: readonly CatalogProduct[], cards: readonly ChoiceCard[], without: readonly string[]): string[] {
  const holders = new Set(cards.filter((card) => card.on && card.origin !== "menu").flatMap((card) => card.holders));
  return items.map((item) => item.id).filter((id) => (holders.size ? holders.has(id) : !without.includes(id)));
}

/**
 * The add-on groups read off the menu photos that no item has as the menu printed them: their page was read by itself, or
 * named no section. Nothing holds them until the owner places them. Same-named ones are one group. A printed group the
 * owner unticked (`off`) or removed (`gone`) is not one of these.
 */
export function looseExtras(menu: CatalogDraft, read: readonly KeptAddOn[], off: readonly Shelf[], gone: readonly string[]): Offered[] {
  const printed = [...menu.products.flatMap(groupsOf), ...off.filter((entry) => entry.origin === "menu").flatMap((entry) => Object.values(entry.byItem))]
    .filter((group) => originOfId(group.id) === "menu");
  const has = (values: readonly OptionChoice[], choice: OptionChoice) => values.some((each) => sameName(labelOf(each), labelOf(choice)));
  const found: Offered[] = [];
  for (const addOn of read) {
    const group = addOn.group as CatalogOption;
    const slug = slugOf(group.title);
    const { dishes } = addOn;
    if (dishes) {
      // a later page's choice for a dish: its own card, by group and dish; an id no first reading uses
      const key = `${slug}_${slugOf(dishes[0]!)}`.slice(0, 40);
      const same = found.find((entry) => entry.slug === key);
      if (!same) found.push({ slug: key, dishes, group: { ...group, id: `read-more-${key}` } });
      else same.group = { ...same.group, values: [...same.group.values, ...group.values.filter((choice) => !has(same.group.values, choice))] };
      continue;
    }
    if (printed.some((each) => group.values.every((choice) => has(each.values, choice))) || gone.includes(`menu:${slug}`)) continue;
    const same = found.find((entry) => !entry.dishes && sameName(entry.group.title, group.title));
    if (!same) { found.push({ slug, group: { ...group, id: `${TAGS.extra}${slug}` } }); continue; }
    const values = [...same.group.values, ...group.values.filter((choice) => !has(same.group.values, choice))];
    same.group = { ...same.group, values, ...(same.group.selection === "multi" ? { max: Math.max(same.group.max ?? 1, group.max ?? 1) } : {}) };
  }
  return found;
}
