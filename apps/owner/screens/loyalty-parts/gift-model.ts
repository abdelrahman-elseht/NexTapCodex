// Owns what the owner picks as the loyalty gift: the gift of a menu item or category, the "A discount" form (money off, free delivery, buy some
// get some, percent off items, items together at one price), the gift that form makes with its name in both languages, and what the
// screens say about how it is given. The Worker checks and saves it (domain/loyalty-gift.ts). Excludes drawing (gift-discount.tsx, free-pages.tsx).
import type { GiftDeal, GiftInput, SavedGift } from "@/workers/phase1-foundation/src/domain/loyalty-gift";
import { orderOffName } from "@/workers/phase1-foundation/src/domain/loyalty-program-limits";
import { readHundredths, readWhole } from "../../number-text";
import type { CatalogProduct } from "../catalog/catalog-model";
import { money, type Menu as OfferMenu } from "../live-editor/checkout-offers/offer-model";
import { boughtSide, dealNumberProblems, dealOf, draftFromShortcut, draftOf, givenSide, sideChosen, type DealDraft, type ItemSide } from "../live-editor/editors/order-deal-builder";
import type { FreeWords, Menu, Picked } from "./free-item";

export type Gift = GiftInput | SavedGift;
/** What a pick saves: the gift's name, and what it does on an order. */
export type GiftPick = FreeWords & { gift: GiftInput };

export const itemGift = (id: string): GiftInput => ({ kind: "deal", deal: { kind: "buy_get", productIds: [id], buy: 0, get: 1 } });
export const categoryGift = (id: string): GiftInput => ({ kind: "deal", deal: { kind: "buy_get", categoryIds: [id], buy: 0, get: 1 } });
export const WORDS_ONLY: GiftInput = { kind: "text" };
/** The gift of what the program's words name on the menu; null for the owner's own words. */
export const giftOfPicked = (on: Picked): GiftInput | null => !on ? null : "product" in on ? itemGift(on.product.id) : categoryGift(on.category.id);
/** Guests can use it on an order by themselves. */
export const onOrders = (gift: Gift | null | undefined): gift is Exclude<Gift, { kind: "text" }> => Boolean(gift && gift.kind !== "text");
/** One item, or any one of a category, free: what the menu picker makes. */
export const isPlain = (gift: Gift): boolean => gift.kind === "deal" && gift.deal.kind === "buy_get" && gift.deal.buy === 0 && !gift.deal.pct && gift.deal.get === 1
  && (gift.deal.productIds?.length === 1 || gift.deal.categoryIds?.length === 1);

export const GIFT_KINDS = ["money", "delivery", "buy", "percent", "combo"] as const;
export type GiftKind = (typeof GIFT_KINDS)[number];
/** The form as typed. `draft` is a checkout offer's (order-deal-builder.ts), so its boxes, limits and reasons are the same. */
export type GiftForm = { kind: GiftKind | null; draft: DealDraft; max: string; alone: boolean; ids: string[]; price: string };

const blank = (kind: GiftKind | null): DealDraft => kind === "money" || kind === null ? { ...draftFromShortcut("order_pct", "gift"), min: "" } : kind === "delivery" ? { ...draftFromShortcut("free_delivery", "gift"), min: "" }
  : kind === "percent" ? { ...draftFromShortcut("items_off", "gift"), get: "1", pct: "50" } : { ...draftFromShortcut("buy_get", "gift"), buy: "1" };
export const formOfKind = (kind: GiftKind | null, form?: GiftForm): GiftForm => ({ kind, draft: blank(kind), max: "", alone: form?.alone ?? false, ids: [], price: "" });
/** The saved gift in the form; empty for a gift the form does not make. */
export function formOf(gift: Gift | null | undefined): GiftForm {
  if (!onOrders(gift) || isPlain(gift)) return formOfKind(null);
  const alone = gift.alone === true;
  if (gift.kind === "combo") return { ...formOfKind("combo"), alone, ids: [...gift.ids], price: String(gift.priceMinor / 100) };
  const kind: GiftKind = gift.deal.kind === "order_off" ? "money" : gift.deal.kind === "free_delivery" ? "delivery" : gift.deal.buy ? "buy" : "percent";
  return { ...formOfKind(kind), draft: draftOf({ ...gift.deal, id: "gift", on: true }), alone, max: gift.maxMinor ? String(gift.maxMinor / 100) : "" };
}

export const offerMenu = (menu: Menu, picture: (product: CatalogProduct) => string | undefined = () => undefined): OfferMenu => ({
  products: menu.products.map((one) => ({ id: one.id, name: { en: one.title.en ?? "", ar: one.title.ar ?? "" }, priceMinor: one.priceMinor ?? null, categoryIds: one.categoryIds, image: picture(one) })),
  categories: menu.categories.map((one) => ({ id: one.id, name: { en: one.title.en ?? "", ar: one.title.ar ?? "" } })) });

const LONGEST = 60;
type Both = { en: string; ar: string };
const bothOf = (name: Both): Both => ({ en: name.en || name.ar, ar: name.ar || name.en });
/** The side's one item or category by name; null for more than one, which a short name cannot say. */
function sideName(side: ItemSide, menu: OfferMenu): Both | null {
  if (side.scope === "all") return { en: "any item", ar: "أي صنف" };
  const [ids, list] = side.scope === "items" ? [side.ids, menu.products] : [side.categoryIds, menu.categories];
  const one = ids.length === 1 ? list.find((entry) => entry.id === ids[0]) : undefined;
  return one ? bothOf(one.name) : null;
}

/** The gift's name, as guests and staff read it. */
export function giftWords(form: GiftForm, menu: OfferMenu, unit: Both): FreeWords {
  const { draft, kind } = form;
  const min = readHundredths(draft.min) || 0, off = readHundredths(draft.off) ?? 0;
  const from = min ? { en: ` from ${money(min, unit.en)}`, ar: ` من ${money(min, unit.ar)}` } : { en: "", ar: "" };
  const say = (long: Both, short: Both = long): FreeWords => ({ rewardEn: (long.en.length <= LONGEST ? long.en : short.en).slice(0, LONGEST).trim(), rewardAr: (long.ar.length <= LONGEST ? long.ar : short.ar).slice(0, LONGEST).trim() });
  if (kind === "delivery") return say({ en: `Free delivery${from.en}`, ar: `توصيل مجاني${from.ar}` });
  if (kind === "money") {
    const amount = draft.offBy === "pct" ? { en: `${draft.off}%`, ar: `${draft.off}%` } : { en: money(off, unit.en), ar: money(off, unit.ar) };
    return say(orderOffName(amount, from));
  }
  if (kind === "combo") {
    const price = { en: money(readHundredths(form.price) ?? 0, unit.en), ar: money(readHundredths(form.price) ?? 0, unit.ar) };
    const names = form.ids.flatMap((id) => { const one = menu.products.find((entry) => entry.id === id); return one ? [bothOf(one.name)] : []; });
    return say({ en: `${names.map((one) => one.en).join(" + ")} for ${price.en}`, ar: `${names.map((one) => one.ar).join(" + ")} بسعر ${price.ar}` },
      { en: `${names.length} items together for ${price.en}`, ar: `${names.length} أصناف معًا بسعر ${price.ar}` });
  }
  const bought = sideName(boughtSide(draft), menu);
  if (kind === "percent") return say({ en: `${draft.pct}% off ${bought?.en ?? "an item"}`, ar: `خصم ${draft.pct}% على ${bought?.ar ?? "صنف"}` }, { en: `${draft.pct}% off an item`, ar: `خصم ${draft.pct}% على صنف` });
  const given = draft.other ? sideName(givenSide(draft), menu) : null;
  const short = { en: `Buy ${draft.buy}, get ${draft.get} free`, ar: `اشترِ ${draft.buy} واحصل على ${draft.get} مجانًا` };
  return say({ en: `Buy ${draft.buy}${bought ? ` ${bought.en}` : ""}, get ${draft.get}${given ? ` ${given.en}` : ""} free`,
    ar: `اشترِ ${draft.buy}${bought ? ` ${bought.ar}` : ""} واحصل على ${draft.get}${given ? ` ${given.ar}` : ""} مجانًا` }, short);
}

/** Where the most it takes off makes sense: money by percent, and items that differ in price. */
export const asksMost = (form: GiftForm): boolean => form.kind === "percent" || (form.kind === "money" && form.draft.offBy === "pct") || (form.kind === "buy");

/** What the form saves, or the reason it is not complete yet. */
export function giftOf(form: GiftForm, menu: OfferMenu, unit: Both, locale: "en" | "ar"): GiftPick | string {
  const say = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const alone = form.alone ? { alone: true as const } : {};
  const { kind, draft } = form;
  if (!kind) return say("Pick one.", "اختر نوعًا.");
  if (kind === "combo") {
    const priceMinor = readHundredths(form.price);
    if (form.ids.length < 2 || form.ids.length > 6) return say("Pick 2 to 6 items.", "اختر من صنفين إلى 6 أصناف.");
    if (!priceMinor || priceMinor <= 0) return say("Enter a price above 0.", "أدخل سعرًا أكبر من 0.");
    return { ...giftWords(form, menu, unit), gift: { kind: "combo", ids: form.ids, priceMinor, ...alone } };
  }
  if (kind === "percent" && readWhole(draft.get) === 0) return say("Say how many items.", "حدد عدد الأصناف.");
  const made = dealOf(draft, locale);
  if (typeof made === "string") return made;
  const deal = Object.fromEntries(Object.entries(made).filter(([key]) => key !== "id" && key !== "on" && key !== "name"));
  const max = asksMost(form) && form.max.trim() ? readHundredths(form.max) : undefined;
  if (max !== undefined && (!max || max <= 0)) return say("Enter an amount above 0, or leave it empty.", "أدخل مبلغًا أكبر من 0، أو اتركه فارغًا.");
  return { ...giftWords(form, menu, unit), gift: { kind: "deal", deal: deal as unknown as GiftDeal, ...(max ? { maxMinor: max } : {}), ...alone } };
}
export { dealNumberProblems, sideChosen };
