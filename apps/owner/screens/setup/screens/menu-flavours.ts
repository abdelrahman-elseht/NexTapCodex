// Owns one item with several flavours in the new setup: joining the families the fixed rules find (the Worker's
// flavour-families.ts, no model call) without a press, keeping one apart again, editing a joined item and joining items the
// owner picks. Pure. Excludes the screen (flavours.tsx) and saving (use-menu.ts).
import type { CatalogDraft, CatalogOption, CatalogProduct, Localized, OptionChoice } from "@/apps/owner/screens/catalog/catalog-model";
import { FLAVOUR_GROUP_ID, familyReady, flavourFamilies, mergeFamily, type FlavourFamily } from "@/workers/phase1-foundation/src/onboarding/flavour-families";
import { knownOtherLanguage } from "@/workers/phase1-foundation/src/onboarding/menu-dictionary";
import { GENERIC_FLAVOURS, wordsOf } from "@/workers/phase1-foundation/src/onboarding/menu-words";
import { named, other, say, sectionOf, type Lang } from "./menu-model";

/** The items each joined item was made of, by its id: what "keep apart" brings back. */
export type Joined = Record<string, CatalogProduct[]>;
export type Flavours = { draft: CatalogDraft; joined: Joined; apart: FlavourFamily[] };

export const flavourGroup = (product: CatalogProduct): CatalogOption | undefined => product.options.find((group) => group.id === FLAVOUR_GROUP_ID);

export type Flavour = { name: Localized; priceMinor: number | null; photo: string | null; soldOut: boolean };

/** A joined item's flavours, each with what a guest pays for it. */
export function flavoursOf(product: CatalogProduct): Flavour[] {
  return (flavourGroup(product)?.values ?? []).map((choice) => {
    const priced = typeof choice === "object" && "label" in choice ? choice : null;
    const label = priced ? priced.label : (choice as string | Partial<Localized>);
    const name = typeof label === "string" ? { en: label, ar: label } : { en: label.en ?? "", ar: label.ar ?? "" };
    return { name, priceMinor: product.priceMinor === null ? null : product.priceMinor + (priced?.priceMinorDelta ?? 0), photo: priced?.imageAssetId ?? null, soldOut: Boolean(priced?.soldOut) };
  });
}

/** A dish left over from "Orange juice" reads as a name of its own: "Juice". */
const capital = (text: string) => text.replace(/^[a-z]/, (letter) => letter.toUpperCase());
function merge(draft: CatalogDraft, family: FlavourFamily): CatalogDraft {
  const products = mergeFamily<CatalogProduct>(draft.products, family);
  const id = family.members.find((member) => draft.products.some((product) => product.id === member.id))?.id;
  return { ...draft, products: products.map((product) => (product.id === id ? { ...product, title: { ...product.title, en: capital(product.title.en ?? "") } } : product)) };
}
const membersOf = (draft: CatalogDraft, family: FlavourFamily) => family.members.flatMap((member) => draft.products.filter((product) => product.id === member.id));

/** One family joined, remembering its items. */
export function join({ draft, joined, apart }: Flavours, family: FlavourFamily): Flavours {
  const items = membersOf(draft, family);
  if (items.length < 2) return { draft, joined, apart };
  const ids = new Set(items.map((product) => product.id));
  return { draft: merge(draft, family), joined: { ...joined, [family.members[0]!.id]: items }, apart: apart.filter((entry) => !entry.members.some((member) => ids.has(member.id))) };
}

/** Words for how food is served, not for one dish: names that share only these are different dishes. */
const GENERAL = new Set(wordsOf("plate platter dish dishes meal bowl box combo toast sandwich sandwiches wrap salad soup burger طبق أطباق وجبة بوكس كومبو توست ساندوتش سندوتش ساندويتش سندويتش راب سلطة شوربة برجر برغر").map((word) => word.key));
const general = (text: string | undefined) => { const words = wordsOf(text); return words.length > 0 && words.every((word) => GENERAL.has(word.key)); };
/** "Labneh plate" and "Falafel plate": asked about unticked. Plain flavour words ("Chocolate", "Mango") still join. */
const loose = (family: FlavourFamily, language: Lang) => general(family.base[language])
  && !family.members.every((member) => wordsOf(member.flavour[language]).every((word) => GENERIC_FLAVOURS.has(word.key)));

/** Every family the rules find, joined (a loose one only offered), except those the owner keeps apart and those of items this screen has already
 *  seen (`seen`): what the owner left or made separate is not joined behind their back. */
export function joinAll(state: Flavours, language: Lang, seen: ReadonlySet<string> = new Set()): Flavours {
  const kept = new Set(state.apart.flatMap((family) => family.members.map((member) => member.id)));
  return flavourFamilies(state.draft.products, language)
    .filter((family) => familyReady(family, language) && !family.members.some((member) => kept.has(member.id) || seen.has(member.id)))
    .reduce((next, family) => (loose(family, language) ? { ...next, apart: [...next.apart, family] } : join(next, family)), state);
}

/** The item a flavour was, where this browser does not remember it: a whole common name ("Espresso" joined as "Coffee")
 *  stands alone, anything else goes with the dish ("Vanilla Latte", "Falafel plate"). */
const flavouredName = (flavour: Localized, base: Localized, language: Lang): Localized => {
  const alone = !general(base[language]) && Boolean(knownOtherLanguage("item", flavour[language], language));
  const en = flavour.en === "Plain" ? base.en : [flavour.en, alone ? "" : base.en].filter(Boolean).join(" ");
  const ar = flavour.ar === "سادة" ? base.ar : [alone ? "" : base.ar, flavour.ar].filter(Boolean).join(" ");
  return named(en, ar, language);
};

/** An id no item has yet, the same every time for the same menu, so a change made again on a newer menu makes the same items. */
function freeId(products: readonly CatalogProduct[], from: string, index: number): string {
  let next = index;
  while (products.some((product) => product.id === `${from}-f${next}`)) next += 1;
  return `${from}-f${next}`;
}

/** One flavour as its own item again. */
function itemFor(products: readonly CatalogProduct[], merged: CatalogProduct, flavour: Flavour, was: CatalogProduct | undefined, index: number, language: Lang): CatalogProduct {
  const own = merged.options.filter((group) => group.id !== FLAVOUR_GROUP_ID);
  const item: CatalogProduct = {
    ...merged,
    ...(was ? { title: was.title } : { title: flavouredName(flavour.name, merged.title, language) }),
    id: was?.id ?? (index ? freeId(products, merged.id, index) : merged.id),
    productCode: was?.productCode ?? (index ? `${merged.productCode}-${freeId(products, merged.id, index).slice(merged.id.length + 1)}` : merged.productCode),
    priceMinor: flavour.priceMinor, options: own, imageAssetId: flavour.photo,
    status: flavour.soldOut ? "out_of_stock" : "available",
  };
  if (!flavour.photo) delete item.imageAssetId;
  return item;
}

/** A joined item kept apart: its flavours are items again, where it stood, at what each costs now. */
export function split({ draft, joined, apart }: Flavours, id: string, language: Lang): Flavours {
  const at = draft.products.findIndex((product) => product.id === id);
  const merged = draft.products[at];
  if (!merged || !flavourGroup(merged)) return { draft, joined, apart };
  const flavours = flavoursOf(merged);
  const was = joined[id]?.length === flavours.length ? joined[id] : undefined;
  const items = flavours.map((flavour, index) => itemFor(draft.products, merged, flavour, was?.[index], index, language));
  const products = [...draft.products];
  products.splice(at, 1, ...items);
  const rest = { ...joined };
  delete rest[id];
  const family: FlavourFamily = { section: sectionOf(merged), base: merged.title, members: items.map((item, index) => ({ id: item.id, flavour: flavours[index]!.name })) };
  return { draft: { ...draft, products }, joined: rest, apart: [...apart, family] };
}

export type Edit = { title: Localized; flavours: Flavour[]; /** Flavours taken out: each becomes its own item. */ out: Flavour[] };

/** A joined item saved from its window. Fewer than two flavours left: they are all items again. */
export function editJoined(state: Flavours, id: string, edit: Edit, language: Lang): Flavours {
  const at = state.draft.products.findIndex((product) => product.id === id);
  const merged = state.draft.products[at];
  const group = merged && flavourGroup(merged);
  if (!merged || !group) return state;
  const before = flavoursOf(merged);
  const was = state.joined[id]?.length === before.length ? state.joined[id]! : [];
  const prices = edit.flavours.flatMap((flavour) => (flavour.priceMinor === null ? [] : [flavour.priceMinor]));
  const lowest = prices.length ? Math.min(...prices) : null;
  const values: OptionChoice[] = edit.flavours.map((flavour) => ({
    label: named(flavour.name.en, flavour.name.ar, language),
    ...(lowest !== null && flavour.priceMinor !== null && flavour.priceMinor > lowest ? { priceMinorDelta: flavour.priceMinor - lowest } : {}),
    ...(flavour.soldOut ? { soldOut: true } : {}), ...(flavour.photo ? { imageAssetId: flavour.photo } : {}),
  }));
  const next: CatalogProduct = { ...merged, title: named(edit.title.en, edit.title.ar, language), priceMinor: lowest, options: merged.options.map((each) => (each.id === FLAVOUR_GROUP_ID ? { ...each, values } : each)) };
  const removed = edit.out.map((flavour, index) => {
    const item = itemFor(state.draft.products, next, flavour, undefined, edit.flavours.length + index, language);
    const old = was[before.findIndex((each) => say(each.name, language) === say(flavour.name, language))];
    return old ? { ...item, title: old.title } : item;
  });
  const products = [...state.draft.products];
  products.splice(at, 1, next, ...removed);
  // the items remembered follow the flavours that stayed, by the name they had
  const kept = edit.flavours.map((flavour) => was[before.findIndex((old) => say(old.name, language) === say(flavour.name, language))]);
  const joined = { ...state.joined };
  if (kept.every(Boolean)) joined[id] = kept as CatalogProduct[]; else delete joined[id];
  const result = { draft: { ...state.draft, products }, joined, apart: state.apart };
  return values.length < 2 ? split(result, id, language) : result;
}

/** What is left of an item's name once the joined item's words are taken out: its flavour. */
export function flavourIn(title: Localized, base: Localized): Localized {
  const rest = (language: Lang) => {
    const dish = new Set(wordsOf(base[language]).map((word) => word.key));
    const left = wordsOf(title[language]).filter((word) => !dish.has(word.key)).map((word) => word.surface).join(" ");
    return left || (title[language] && base[language] ? (language === "en" ? "Plain" : "سادة") : title[language]);
  };
  return { en: rest("en"), ar: rest("ar") };
}

/** Whether two items' other choices are the same, so joining them loses nothing a guest is charged for. */
export const sameChoices = (a: CatalogProduct, b: CatalogProduct) => JSON.stringify(a.options.map((group) => [group.title, group.values, group.selection, group.required])) === JSON.stringify(b.options.map((group) => [group.title, group.values, group.selection, group.required]));

/** The words every picked name holds, as the joined item's likely name. */
export function sharedName(items: readonly CatalogProduct[], language: Lang): string {
  const [first, ...rest] = items;
  if (!first) return "";
  const others = rest.map((item) => new Set(wordsOf(item.title[language]).map((word) => word.key)));
  return wordsOf(first.title[language]).filter((word) => others.every((keys) => keys.has(word.key))).map((word) => word.surface).join(" ");
}

/** Items the owner picked, as one. */
export function joinPicked(state: Flavours, ids: readonly string[], title: Localized, language: Lang): Flavours {
  const items = state.draft.products.filter((product) => ids.includes(product.id));
  if (items.length < 2) return state;
  const base = named(title.en, title.ar, language);
  const members = items.map((item) => {
    const flavour = flavourIn(item.title, base);
    return { id: item.id, flavour: { [language]: flavour[language] || item.title[language], ...(flavour[other(language)] ? { [other(language)]: flavour[other(language)] } : {}) } };
  });
  const typed = { [language]: base[language], ...(base[other(language)] ? { [other(language)]: base[other(language)] } : {}) };
  return join(state, { section: sectionOf(items[0]!), base: typed, members });
}
