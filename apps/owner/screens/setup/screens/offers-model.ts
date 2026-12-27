// Owns the rules of the new setup's "offers" screen: the few offers proposed by fixed patterns from the saved menu (no
// reader, no request), the name of each, what this browser keeps of the screen, and how the ticked ones go on the page. An offer is the guest checkout offer the Offers
// screen makes (profile-view `orderDeals`); those made here have ids starting "setup-", and no other is ever touched.
// Pure: no screen, no network. Excludes the money examples (offers-bill.ts), drawing (offers.tsx, offers-sheets.tsx) and
// the menu's saving (use-menu.ts).
import type { CatalogCategory, CatalogDraft, CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import { dealLabel, MAX_DEAL_NAME, MAX_ORDER_DEALS, type OrderDeal } from "@/workers/phase1-foundation/src/domain/order-deals";
import type { OrderCharges } from "@/workers/phase1-foundation/src/domain/order-charges";
import { stableJson } from "@/apps/owner/autosave";
import { readHundredths, readWhole } from "@/apps/owner/number-text";
import { boughtSide, dealOf, draftFromShortcut, draftOf, givenSide, type DealDraft, type ItemSide } from "../../live-editor/editors/order-deal-builder";
import type { Answers, Condition, Reward } from "../../live-editor/checkout-offers/make-your-own";
import { autoName, canMeet, type Menu } from "../../live-editor/checkout-offers/offer-model";
import type { ProfileModel } from "../../live-editor/profile-model";
import { say, sectionOf, type Lang } from "./menu-model";
import { kindOf } from "./times-model";

/** Offers made here: the screen changes only these. */
export const PREFIX = "setup-";
export const OWN_PREFIX = "setup-own-";
/** The ideas that come already ticked, as the drawing shows. */
const TICKED = new Set(["setup-buy", "setup-percent"]);

export type Sheet = { id: string; draft: DealDraft; isNew: boolean; answers: Answers };
/** What this browser keeps: ticks, ideas the owner changed, offers of their own, the window left open with what was typed. */
export type OffersMemory = {
  ticked: Record<string, boolean>;
  edits: Record<string, DealDraft>;
  own: DealDraft[];
  open: Sheet | null;
  best: boolean | null;
};
export const NO_MEMORY: OffersMemory = { ticked: {}, edits: {}, own: [], open: null, best: null };

const memoryKey = (businessId: string, pageId: string) => `nextap.owner.setup.offers.${businessId}.${pageId}`;
export function readOffersMemory(businessId: string, pageId: string): OffersMemory {
  try {
    const saved = JSON.parse(localStorage.getItem(memoryKey(businessId, pageId)) ?? "null") as Partial<OffersMemory> | null;
    return { ...NO_MEMORY, ...saved };
  } catch { return NO_MEMORY; }
}
export function writeOffersMemory(businessId: string, pageId: string, memory: OffersMemory): void {
  try { localStorage.setItem(memoryKey(businessId, pageId), JSON.stringify(memory)); } catch { /* storage full: the page keeps what was added */ }
}

/** The menu as the offer screens read it. */
export const offerMenu = (catalog: CatalogDraft): Menu => ({
  products: catalog.products.filter((product) => product.visible !== false).map((product) => ({ id: product.id, name: { en: product.title.en ?? "", ar: product.title.ar ?? "" }, priceMinor: product.priceMinor, categoryIds: product.categoryIds })),
  categories: catalog.categories.map((category) => ({ id: category.id, name: { en: category.title.en ?? "", ar: category.title.ar ?? "" } })),
});

export const priced = (menu: Menu) => menu.products.filter((item) => (item.priceMinor ?? 0) > 0);
export const nameIn = (name: { en: string; ar: string }, lang: Lang) => name[lang] || name.en || name.ar;

export type SectionKind = "coffee" | "drinks" | "other";
const COFFEE = /coffee|espresso|قهوة|قهوه/i;

function kindOfSection(category: CatalogCategory, items: readonly CatalogProduct[]): SectionKind | "bakery" {
  if (COFFEE.test(`${category.title.en ?? ""} ${category.title.ar ?? ""}`)) return "coffee";
  const kind = kindOf(category, items);
  return kind === "drinks" ? "drinks" : kind === "ready" ? "bakery" : "other";
}

export type Sections = {
  /** How each section reads in an offer's name. */
  kinds: Record<string, SectionKind>;
  /** The section the first offer is on: coffee, else drinks, else the biggest. */
  main: string | null;
  drink: string | null;
  bakery: string | null;
};

export function sectionsOf(catalog: CatalogDraft): Sections {
  const found = catalog.categories.map((category) => {
    const items = catalog.products.filter((product) => product.visible !== false && sectionOf(product) === category.id);
    return { id: category.id, items: items.filter((product) => (product.priceMinor ?? 0) > 0).length, kind: kindOfSection(category, items) };
  }).filter((section) => section.items > 0).sort((a, b) => b.items - a.items);
  const drink = found.find((section) => section.kind === "coffee") ?? found.find((section) => section.kind === "drinks");
  return {
    kinds: Object.fromEntries(found.map((section) => [section.id, section.kind === "bakery" ? "other" : section.kind])),
    main: (drink ?? found[0])?.id ?? null,
    drink: drink?.id ?? null,
    bakery: found.find((section) => section.kind === "bakery")?.id ?? null,
  };
}

/** "95", "1,250", "12.50". */
export const amount = (minor: number) => (minor / 100).toLocaleString("en-US", { minimumFractionDigits: minor % 100 ? 2 : 0, maximumFractionDigits: 2 });

export type Delivery = { offered: boolean; feeMinor: number };
export function deliveryOf(model: ProfileModel): Delivery {
  const charges = model.orderCharges as OrderCharges | undefined;
  const offered = model.orderModes ? model.orderModes.includes("delivery") : Boolean(charges?.delivery);
  return { offered, feeMinor: charges?.delivery?.deliveryFeeMinor ?? 0 };
}

/** A round order a little above two typical items, so "10% off" is worth reaching. */
export function typicalSpend(menu: Menu): number {
  const prices = priced(menu).map((item) => item.priceMinor!).sort((a, b) => a - b);
  const middle = prices[Math.floor(prices.length / 2)] ?? 10000;
  return Math.max(5000, Math.ceil((middle * 2) / 5000) * 5000);
}

/** The offers proposed for this café, in the order shown. */
export function offerIdeas(catalog: CatalogDraft, menu: Menu, delivery: Delivery): DealDraft[] {
  const sections = sectionsOf(catalog);
  const spend = typicalSpend(menu);
  const ideas: DealDraft[] = [];
  if (sections.main) ideas.push({ ...draftFromShortcut("buy_get", "setup-buy"), scope: "categories", categoryIds: [sections.main] });
  ideas.push({ ...draftFromShortcut("order_pct", "setup-percent"), off: "10", min: String(spend / 100) });
  if (delivery.offered && delivery.feeMinor > 0) {
    ideas.push({ ...draftFromShortcut("free_delivery", "setup-delivery"), min: String((spend + 10000) / 100) });
  } else if (sections.drink && sections.bakery) {
    const item = priced(menu).find((product) => product.categoryIds?.[0] === sections.bakery);
    if (item) ideas.push({ ...draftFromShortcut("buy_other", "setup-together"), buy: "1", get: "1", free: false, pct: "50", scope: "categories", categoryIds: [sections.drink], freeIds: [item.id] });
  }
  return ideas;
}

/** `otherUnit`: the currency word in the page's other language, given where a saved offer is named in both. */
export type Words = { menu: Menu; sections: Sections; unit: string; otherUnit?: string };

/** What a side of an item offer is called: "coffees", "drinks", "from Bakery", an item's name. */
function sideName(side: ItemSide, { menu, sections }: Words, lang: Lang): { count: (n: number) => string; with: string; one: string } {
  const section = side.scope === "categories" && side.categoryIds.length === 1 ? side.categoryIds[0]! : null;
  const kind = section ? sections.kinds[section] : undefined;
  if (kind === "coffee") return { count: (n) => say({ en: `${n} coffees`, ar: `${n} قهوة` }, lang), with: say({ en: "with a coffee", ar: "مع القهوة" }, lang), one: say({ en: "coffee", ar: "قهوة" }, lang) };
  if (kind === "drinks") return { count: (n) => say({ en: `${n} drinks`, ar: `${n} مشروبات` }, lang), with: say({ en: "with a drink", ar: "مع المشروب" }, lang), one: say({ en: "drink", ar: "مشروب" }, lang) };
  if (section) {
    const category = menu.categories.find((entry) => entry.id === section);
    const name = category ? nameIn(category.name, lang) : "";
    return { count: (n) => say({ en: `${n} from ${name}`, ar: `${n} من ${name}` }, lang), with: say({ en: `with any ${name} item`, ar: `مع أي صنف من ${name}` }, lang), one: name };
  }
  const only = side.scope === "items" && side.ids.length === 1 ? menu.products.find((item) => item.id === side.ids[0]) : undefined;
  if (only) {
    const name = nameIn(only.name, lang);
    return { count: (n) => `${n} × ${name}`, with: say({ en: `with ${name}`, ar: `مع ${name}` }, lang), one: name };
  }
  return { count: (n) => say({ en: `${n} items`, ar: `${n} أصناف` }, lang), with: say({ en: "with another item", ar: "مع صنف آخر" }, lang), one: say({ en: "item", ar: "صنف" }, lang) };
}

/** The offer's own name from what it does, such as "3 coffees, pay for 2". */
export function offerTitle(draft: DealDraft, words: Words, lang: Lang): string {
  const from = readHundredths(draft.min);
  const min = draft.min.trim() && from ? amount(from) : "";
  if (draft.kind === "free_delivery") return min ? say({ en: `Free delivery from ${min}`, ar: `توصيل مجاني من ${min}` }, lang) : say({ en: "Free delivery", ar: "توصيل مجاني" }, lang);
  if (draft.kind === "order_off") {
    const off = readHundredths(draft.off);
    const what = draft.offBy === "pct" ? `${draft.off || "…"}%` : `${off ? amount(off) : "…"} ${words.unit}`;
    return min ? say({ en: `${what} off orders from ${min}`, ar: `خصم ${what} على الطلبات من ${min}` }, lang)
      : say({ en: `${what} off every order`, ar: `خصم ${what} على كل طلب` }, lang);
  }
  const buy = readWhole(draft.buy) || 0, get = readWhole(draft.get) || 0;
  const bought = sideName(boughtSide(draft), words, lang);
  if (buy && get && !draft.other && draft.free) return say({ en: `${bought.count(buy + get)}, pay for ${buy}`, ar: `${bought.count(buy + get)} وادفع ثمن ${buy}` }, lang);
  if (buy === 1 && get === 1 && draft.other) {
    const given = sideName(givenSide(draft), words, lang).one;
    if (draft.free) return say({ en: `Free ${given} ${bought.with}`, ar: `${given} مجانًا ${bought.with}` }, lang);
    return draft.pct === "50" ? say({ en: `${given} at half price ${bought.with}`, ar: `${given} بنصف السعر ${bought.with}` }, lang)
      : say({ en: `${draft.pct}% off ${given} ${bought.with}`, ar: `خصم ${draft.pct}% على ${given} ${bought.with}` }, lang);
  }
  return autoName({ ...draft, name: "" }, lang, words.menu, words.unit);
}

const clip = (text: string) => Array.from(text).slice(0, MAX_DEAL_NAME).join("").trim();

/** The offer as it goes on the page, on, named as typed or with its own name (in both languages, as a typed name has only
 *  the one); else why it is not complete. */
export function toDeal(draft: DealDraft, words: Words, pageLanguage: Lang, viewer: Lang): OrderDeal | string {
  const made = dealOf({ ...draft, on: true }, viewer);
  if (typeof made === "string") return made;
  const typed = draft.name.trim();
  const name = clip(typed || offerTitle(draft, words, pageLanguage));
  if (typed || words.otherUnit === undefined) return { ...made, name };
  const other: Lang = pageLanguage === "ar" ? "en" : "ar";
  return { ...made, name, i18n: { [other]: { name: clip(offerTitle(draft, { ...words, unit: words.otherUnit }, other)) } } };
}

/** True when a guest would see this offer twice: another one reads the same, or does the same under another name. */
export function repeats(deal: OrderDeal, others: readonly OrderDeal[], pageLang: Lang): boolean {
  const does = (one: OrderDeal) => stableJson({ ...one, id: undefined, name: undefined, i18n: undefined, on: undefined });
  return others.some((other) => other.id !== deal.id && (dealLabel(other, pageLang) === dealLabel(deal, pageLang) || does(other) === does(deal)));
}

/** True when two of these money-off offers can fall on one order: only then does "Only the bigger one" change anything. */
export const canStack = (deals: readonly OrderDeal[]): boolean => deals.some((deal, index) => deals.slice(0, index).some((other) => canMeet(other, deal)));

const pageDeals = (model: ProfileModel) => (model.orderDeals ?? []) as OrderDeal[];

/** A page offer as a draft; a name this screen gave is left to be made again, so it follows later changes. */
function fromPage(deal: OrderDeal, words: Words): DealDraft {
  const draft = draftOf(deal);
  const ours = (["en", "ar"] as const).some((lang) => clip(offerTitle(draft, words, lang)) === deal.name);
  return ours ? { ...draft, name: "" } : draft;
}

export type OfferItem = { id: string; draft: DealDraft; own: boolean; ticked: boolean };

/** Every offer of the screen with its tick: the ideas, then those made here that are no longer (or never were) ideas.
 *  An offer on the page is read from the page; before anything was added, the first two ideas come ticked. */
export function offerItems(ideas: readonly DealDraft[], model: ProfileModel, memory: OffersMemory, words: Words): OfferItem[] {
  const onPage = new Map(pageDeals(model).filter((deal) => deal.id.startsWith(PREFIX)).map((deal) => [deal.id, deal]));
  const added = onPage.size > 0;
  const item = (id: string, base: DealDraft): OfferItem => {
    const deal = onPage.get(id);
    const draft = memory.edits[id] ?? (deal ? fromPage(deal, words) : base);
    return { id, draft, own: id.startsWith(OWN_PREFIX), ticked: memory.ticked[id] ?? (added ? onPage.has(id) : TICKED.has(id)) };
  };
  const list = ideas.map((idea) => item(idea.id, idea));
  const seen = new Set(list.map((entry) => entry.id));
  for (const draft of memory.own) if (!seen.has(draft.id)) { seen.add(draft.id); list.push(item(draft.id, draft)); }
  for (const deal of onPage.values()) if (!seen.has(deal.id)) { seen.add(deal.id); list.push(item(deal.id, fromPage(deal, words))); }
  return list;
}

/** What "make your own" was answered, read back from an offer already made. */
export function answersOf(draft: DealDraft): Answers {
  const bought = draft.kind === "buy_get" && (readWhole(draft.buy) || 0) > 0;
  const condition: Condition = draft.min.trim() ? "spend" : bought ? "buy" : "nothing";
  const reward: Reward = draft.kind === "order_off" ? "money" : draft.kind === "free_delivery" ? "delivery"
    : !bought ? "item" : draft.other ? "other_free" : draft.free ? "next_free" : "next_cheaper";
  return { condition, reward };
}

/** A new offer of the owner's own: money off from the café's typical order, as the window opens. */
export function newOwn(menu: Menu, taken: readonly string[], now: number): Sheet {
  let id = `${OWN_PREFIX}${now.toString(36).slice(-6)}`;
  while (taken.includes(id)) id = `${id}x`.slice(0, 24);
  const draft: DealDraft = { ...draftFromShortcut("blank", id), kind: "order_off", min: String(typicalSpend(menu) / 100), off: "10", buy: "2", get: "1" };
  return { id, draft, isNew: true, answers: { condition: "spend", reward: "money" } };
}

/** How many offers the page can still take from this screen. */
export const roomFor = (model: ProfileModel) => MAX_ORDER_DEALS - pageDeals(model).filter((deal) => !deal.id.startsWith(PREFIX)).length;

/** The page with these as the offers made here; the rest of its offers stay. `best` is left as it was when it cannot matter. */
export function withOffers(model: ProfileModel, deals: readonly OrderDeal[], best: boolean | null): ProfileModel {
  const next = [...pageDeals(model).filter((deal) => !deal.id.startsWith(PREFIX)), ...deals].slice(0, MAX_ORDER_DEALS);
  const stacks = best !== null && canStack(next);
  return { ...model, orderDeals: next.length ? next : undefined, ...(stacks ? { orderDealsBestOnly: best || undefined } : {}) } as ProfileModel;
}
