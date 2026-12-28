// Owns what a loyalty gift is: its saved shape, the check on what the owner app sends, the items it names on a page's menu and the
// row it is kept in. A gift an owner picked works on an order (domain/gift-pricing.ts); kind "text" is only words, which staff give at the
// counter. A row never changes: an edit adds one, so a guest keeps the gift they earned (loyalty-gift-list.ts). Excludes
// who may use it and when (loyalty-gift-hold.ts) and the program's other settings (loyalty.ts).
import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { resolveDealItems, validateOrderDeals, type OrderDeal } from "./order-deals";

/** An item or category as it was named when the gift was saved. Item ids belong to one page, so another branch's menu is matched by code and name, or by a name only one item there has. */
export type GiftName = { id: string; code?: string; en: string; ar: string };
/** The parts of a checkout offer a gift has. No dates, days or hours: a gift that was earned does not run out on a Tuesday. */
export type GiftDeal = Pick<OrderDeal, "kind" | "productIds" | "freeIds" | "allItems" | "categoryIds" | "freeAllItems" | "freeCategoryIds" | "buy" | "get" | "pct" | "amountMinor"
  | "minSubtotalMinor" | "modes">;
/** `alone`: the gift does not add up with the page's checkout offers. `maxMinor`: the most it takes off, when the owner set one. */
type Extra = { alone?: true; maxMinor?: number };
export type GiftInput = { kind: "text" } | ({ kind: "deal"; deal: GiftDeal } & Extra) | ({ kind: "combo"; ids: string[]; priceMinor: number } & Extra);
export type SavedGift = { v: 1; kind: "text" } | ({ v: 1; kind: "deal"; deal: GiftDeal; items: GiftName[] } & Extra) | ({ v: 1; kind: "combo"; ids: string[]; priceMinor: number; items: GiftName[] } & Extra);
export type GiftRow = { id: string; en: string; ar: string; gift: SavedGift };
/** A gift with its items as ids on one menu: what pricing and the guest's page work with. */
export type MenuGift = { deal: OrderDeal; alone?: true; maxMinor?: number } | { ids: string[]; priceMinor: number; alone?: true };

const DEAL_KEYS = ["kind", "productIds", "freeIds", "allItems", "categoryIds", "freeAllItems", "freeCategoryIds", "buy", "get", "pct", "amountMinor", "minSubtotalMinor", "modes"];
const MAX_MINOR = 100_000_000;
const isInt = (value: unknown, min: number, max: number) => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const asOffer = (deal: GiftDeal): OrderDeal => ({ ...deal, id: "gift", on: true });

/** Throws invalid_gift (422) unless `value` is a gift the owner app may save. */
export function validateGift(value: unknown): GiftInput {
  const fail = (): never => { throw new DomainError("invalid_gift", 422); };
  if (!isObject(value)) return fail();
  // a saved gift sent back (Undo) is checked again, with its names read again
  return checked(Object.fromEntries(Object.entries(value).filter(([key]) => key !== "v" && key !== "items")), fail);
}

function checked(value: Record<string, unknown>, fail: () => never): GiftInput {
  const { kind } = value, only = (keys: string[]) => { if (Object.keys(value).some((key) => !keys.includes(key))) fail(); };
  if (kind === "text") { only(["kind"]); return { kind }; }
  if (value.alone !== undefined && value.alone !== true) fail();
  const alone = value.alone ? { alone: true as const } : {};
  if (kind === "combo") {
    only(["kind", "ids", "priceMinor", "alone"]);
    const { ids, priceMinor } = value;
    if (!Array.isArray(ids) || ids.length < 2 || ids.length > 6 || new Set(ids).size !== ids.length || !ids.every((id) => typeof id === "string" && id.trim() !== "" && id.length <= 64)) fail();
    if (!isInt(priceMinor, 1, MAX_MINOR)) fail();
    return { kind, ids: ids as string[], priceMinor: priceMinor as number, ...alone };
  }
  if (kind !== "deal" || !isObject(value.deal)) return fail();
  only(["kind", "deal", "maxMinor", "alone"]);
  const deal = value.deal as unknown as GiftDeal;
  if (Object.keys(deal).some((key) => !DEAL_KEYS.includes(key))) fail();
  try { validateOrderDeals([asOffer(deal)]); } catch { fail(); }
  // a gift is used once, so it says how many units it gives; "every one of them" is an offer, not a gift
  if (deal.kind === "buy_get" && !deal.get) fail();
  if (value.maxMinor !== undefined && (deal.kind === "free_delivery" || !isInt(value.maxMinor, 1, MAX_MINOR))) fail();
  return { kind, deal, ...(value.maxMinor !== undefined ? { maxMinor: value.maxMinor as number } : {}), ...alone };
}

const namesOf = (json: string): { en: string; ar: string } => {
  const title = JSON.parse(json) as string | { en?: string; ar?: string };
  const [en, ar] = typeof title === "string" ? [title, title] : [title.en, title.ar];
  return { en: (en || ar || "").trim(), ar: (ar || en || "").trim() };
};

/** The gift as it is saved, with the names of the items and categories it uses, read from the page's menu. Refuses invalid_gift when one is not there. */
export async function giftForSaving(db: D1Database, pageId: string, input: GiftInput): Promise<SavedGift> {
  if (input.kind === "text") return { v: 1, kind: "text" };
  const products = input.kind === "combo" ? input.ids : [...input.deal.productIds ?? [], ...input.deal.freeIds ?? []];
  const categories = input.kind === "combo" ? [] : [...input.deal.categoryIds ?? [], ...input.deal.freeCategoryIds ?? []];
  // at most 50 ids a statement: D1 takes 100 values, and a gift can name 50 items to buy and 50 to give
  const read = async (query: string, ids: string[]): Promise<GiftName[]> => {
    const parts = Array.from({ length: Math.ceil(ids.length / 50) }, (_, at) => ids.slice(at * 50, at * 50 + 50));
    if (!parts.length) return [];
    const results = await db.batch<{ id: string; code: string | null; title: string }>(parts.map((part) => db.prepare(`${query} IN (${part.map(() => "?").join(",")})`).bind(pageId, ...part)));
    return results.flatMap((result) => result.results ?? []).map((row) => ({ id: row.id, ...(row.code ? { code: row.code } : {}), ...namesOf(row.title) }));
  };
  const items = [...await read("SELECT id,product_code AS code,title_json AS title FROM catalog_products WHERE page_id=? AND id", products),
    ...await read("SELECT id,NULL AS code,title_json AS title FROM catalog_categories WHERE page_id=? AND id", categories)];
  const wanted = new Set([...products, ...categories]);
  if (items.length !== wanted.size) throw new DomainError("invalid_gift", 422);
  return { v: 1, ...input, items };
}

const GIFT_ID = /^[a-z0-9]{8}$/;
/** 8 characters: a row id short enough to stand on every card that has the gift ready. */
export const newGiftId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => (byte % 36).toString(36)).join("");
export const insertGift = (db: D1Database, businessId: string, row: GiftRow, now: string): D1PreparedStatement =>
  db.prepare("INSERT INTO loyalty_gifts (id,business_id,name_en,name_ar,gift_json,created_at) VALUES (?,?,?,?,?,?)").bind(row.id, businessId, row.en, row.ar, JSON.stringify(row.gift), now);

export type GiftDbRow = { id: string | null; name_en: string | null; name_ar: string | null; gift_json: string | null };
export function giftOfRow(row: GiftDbRow | null | undefined): GiftRow | null {
  if (!row?.id || !row.gift_json) return null;
  try {
    const gift = JSON.parse(row.gift_json) as SavedGift;
    return gift.v === 1 ? { id: row.id, en: row.name_en ?? "", ar: row.name_ar ?? "", gift } : null;
  } catch { return null; }
}
export async function readGift(db: D1Database, businessId: string, id: string | null | undefined): Promise<GiftRow | null> {
  if (!id || !GIFT_ID.test(id)) return null;
  return giftOfRow(await db.prepare("SELECT id,name_en,name_ar,gift_json FROM loyalty_gifts WHERE id=? AND business_id=?").bind(id, businessId).first<GiftDbRow>());
}

type Text = string | { en?: string; ar?: string } | undefined;
export type GiftMenu = { products: ReadonlyArray<{ id: string; title?: Text; productCode?: string; categoryIds?: string[] }>; categories: ReadonlyArray<{ id: string; title?: Text }> };
const sameName = (title: Text, name: GiftName) => {
  const [en, ar] = typeof title === "string" ? [title, title] : [title?.en, title?.ar];
  return Boolean((en?.trim() && en.trim() === name.en) || (ar?.trim() && ar.trim() === name.ar));
};

/** The gift with its items found on this menu, or null when it is only words or the menu has nothing it can work on. */
export function giftOnMenu(gift: SavedGift, menu: GiftMenu): MenuGift | null {
  if (gift.kind === "text") return null;
  const named = new Map(gift.items.map((item) => [item.id, item]));
  const productOf = (id: string): string | undefined => {
    if (menu.products.some((product) => product.id === id)) return id;
    const name = named.get(id);
    if (!name) return undefined;
    const same = menu.products.filter((product) => sameName(product.title, name));
    return (same.find((product) => name.code !== undefined && product.productCode === name.code) ?? (same.length === 1 ? same[0] : undefined))?.id;
  };
  const categoryOf = (id: string): string | undefined => {
    if (menu.categories.some((category) => category.id === id)) return id;
    const name = named.get(id);
    return name && menu.categories.find((category) => sameName(category.title, name))?.id;
  };
  const found = (ids: readonly string[], find: (id: string) => string | undefined) => [...new Set(ids.map(find).filter((id): id is string => Boolean(id)))];
  if (gift.kind === "combo") {
    const ids = found(gift.ids, productOf);
    return ids.length === gift.ids.length ? { ids, priceMinor: gift.priceMinor, ...(gift.alone ? { alone: true } : {}) } : null;
  }
  const deal = asOffer(gift.deal);
  for (const key of ["productIds", "freeIds"] as const) if (deal[key]) deal[key] = found(deal[key], productOf);
  for (const key of ["categoryIds", "freeCategoryIds"] as const) if (deal[key]) deal[key] = found(deal[key], categoryOf);
  const [ready] = resolveDealItems([deal], menu.products);
  if (!ready || (ready.kind === "buy_get" && (!ready.productIds?.length || (ready.freeIds && !ready.freeIds.length)))) return null;
  return { deal: ready, ...(gift.alone ? { alone: true } : {}), ...(gift.maxMinor !== undefined ? { maxMinor: gift.maxMinor } : {}) };
}
