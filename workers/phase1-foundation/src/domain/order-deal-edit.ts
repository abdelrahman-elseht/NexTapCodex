// Owns adding one checkout offer ("buy N get M free", a percent off one item, or a percent off the order), switching one off or back on
// and giving one another last day, without the client sending the page: the change goes into the page's draft and its live content (page-contents.ts). Also lists the live offers and the menu guests see. Ending switches an offer off, as the owner app's
// switch does, and keeps it. Excludes permission and publishing (the caller's), and the scheduled item and meal offers
// (schedules.ts).
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { validateOrderDeals, type OrderDeal } from "./order-deals";
import { PRICING_PATHS, pricingSource, type Product } from "./order-pricing";
import { readContents, writeContents, type PageActor as Actor, type PageContents as Page, type PageScope as Scope } from "./page-contents";

type Content = Record<string, unknown> & { orderDeals?: OrderDeal[] };
/** A new list, or null when this content is left as it is. */
type Change = (deals: OrderDeal[]) => OrderDeal[] | null;

/** The days and hours it runs, as order-deals.ts keeps them; absent: always. */
export interface DealWhen { from?: string | undefined; to?: string | undefined; days?: number[] | undefined; hours?: [number, number] | undefined }
export type NewDeal = { when?: DealWhen | undefined } & (
  /** "Buy `buy` of one item, get `get` of it (or of `getItemId`) free". */
  | { kind: "buy_get"; buy: number; get: number; buyItemId: string; getItemId?: string | undefined }
  /** A percent off every unit of one item in the cart, with nothing to buy: stored as a "buy and get" of buy 0, get 0. */
  | { kind: "item_off"; itemId: string; pct: number }
  | { kind: "order_off"; pct: number; minSubtotalMinor?: number | undefined });
/** Its conditions of time alone, as they are stored. */
export const timesOf = ({ from, to, days, hours }: DealWhen = {}): Pick<OrderDeal, "from" | "to" | "days" | "hours"> =>
  ({ ...(from ? { from } : {}), ...(to ? { to } : {}), ...(days ? { days } : {}), ...(hours ? { hours } : {}) });
/** One offer as the draft and the live content hold it; a side is absent where the offer is not there (or not meant). */
export type DealCopies = { draft?: OrderDeal | undefined; live?: OrderDeal | undefined };

export async function addOrderDeal(db: D1Database, input: Actor & { offer: NewDeal }): Promise<OrderDeal> {
  const id = `offer-${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const { offer } = input;
  let deal: OrderDeal;
  if (offer.kind === "order_off") {
    deal = { id, kind: "order_off", on: true, pct: offer.pct, ...(offer.minSubtotalMinor === undefined ? {} : { minSubtotalMinor: offer.minSubtotalMinor }), ...timesOf(offer.when) };
  } else if (offer.kind === "item_off") {
    if (!(await shownItems(db, input)).some((item) => item.id === offer.itemId)) throw new DomainError("invalid_offer_items", 400);
    deal = { id, kind: "buy_get", on: true, buy: 0, get: 0, pct: offer.pct, productIds: [offer.itemId], ...timesOf(offer.when) };
  } else {
    // the stored kind also takes buy 0 (a discount with nothing bought), which this offer is not
    if (!(offer.buy >= 1)) throw new DomainError("invalid_order_deals", 422);
    const freeId = offer.getItemId && offer.getItemId !== offer.buyItemId ? offer.getItemId : undefined;
    const shown = new Set((await shownItems(db, input)).map((item) => item.id));
    // an offer on an item guests do not see never applies
    if (!shown.has(offer.buyItemId) || (freeId && !shown.has(freeId))) throw new DomainError("invalid_offer_items", 400);
    deal = { id, kind: "buy_get", on: true, buy: offer.buy, get: offer.get, productIds: [offer.buyItemId], ...(freeId ? { freeIds: [freeId] } : {}), ...timesOf(offer.when) };
  }
  const append: Change = (deals) => [...deals, deal];
  await writeDeals(db, input, await readContents(db, input), { draft: append, live: append });
  return deal;
}

/**
 * Switches an offer off (new orders are priced without it; orders already placed keep their stored prices) or back on, and
 * returns the copies it switched as they were. Undo passes them back as `only`: then just those copies are switched, and
 * only while they still say the same, on or off aside. Undo of an add is `only: { draft: deal, live: deal }`.
 */
export async function switchOrderDeal(db: D1Database, input: Actor & { offerId: string; on: boolean; only?: DealCopies }): Promise<DealCopies> {
  const page = await readContents(db, input);
  const find = (json: string | null) => json === null ? undefined : dealsOf(json).find((deal) => deal.id === input.offerId);
  const rest = (deal: OrderDeal) => JSON.stringify({ ...deal, on: undefined });
  const due = (deal: OrderDeal | undefined, side: keyof DealCopies): OrderDeal | undefined => {
    const wanted = input.only ? input.only[side] : deal;
    return deal && wanted && deal.on !== input.on && rest(deal) === rest(wanted) ? deal : undefined;
  };
  // an offer the owner removed from the draft but has not published still runs, and one not yet published can be switched
  const draft = find(page.draft), live = find(page.live);
  if (!draft && !live) throw new DomainError("offer_not_found", 404);
  const switched: DealCopies = { draft: due(draft, "draft"), live: due(live, "live") };
  if (!switched.draft && !switched.live) throw new DomainError("offer_unchanged", 409);
  const flip: Change = (deals) => deals.map((entry) => entry.id === input.offerId ? { ...entry, on: input.on } : entry);
  await writeDeals(db, input, page, { ...(switched.draft ? { draft: flip } : {}), ...(switched.live ? { live: flip } : {}) });
  return switched;
}

/**
 * Gives an offer another last day (null: none) and returns its copies as they were and as they are now. Only the copies given in `only` are
 * changed, and only while each still says the same, so an end set meanwhile is never written over. Undo passes back what the change left.
 */
export async function setDealEnd(db: D1Database, input: Actor & { offerId: string; to: string | null; only: DealCopies }): Promise<{ before: DealCopies; after: DealCopies }> {
  const page = await readContents(db, input), before: DealCopies = {}, after: DealCopies = {};
  const change = (side: keyof DealCopies): Change => (deals) => deals.map((deal) => {
    if (deal.id !== input.offerId) return deal;
    const { to, ...rest } = deal;
    before[side] = deal;
    return after[side] = input.to ? to ? { ...deal, to: input.to } : { ...rest, to: input.to } : rest;
  });
  const sides = (["draft", "live"] as const).filter((side) => input.only[side]);
  for (const side of sides) {
    const json = page[side], now = json === null ? undefined : dealsOf(json).find((deal) => deal.id === input.offerId);
    if (JSON.stringify(now) !== JSON.stringify(input.only[side])) throw new DomainError(now ? "offer_unchanged" : "offer_not_found", 409);
  }
  if (!sides.length) throw new DomainError("offer_not_found", 404);
  await writeDeals(db, input, page, Object.fromEntries(sides.map((side) => [side, change(side)])));
  return { before, after };
}

/** The offers of the live content, switched off ones included. */
export async function listLiveDeals(db: D1Database, scope: Scope): Promise<OrderDeal[]> {
  const page = await readContents(db, scope);
  return dealsOf(page.live ?? page.draft);
}

/** One offer as the draft and the live content hold it now. */
export async function readDealCopies(db: D1Database, scope: Scope, offerId: string): Promise<DealCopies> {
  const page = await readContents(db, scope);
  const find = (json: string | null) => json === null ? undefined : dealsOf(json).find((deal) => deal.id === offerId);
  return { draft: find(page.draft), live: find(page.live) };
}

/** The items on the menu guests see now (visible, priced, in a section, as order pricing asks); none before a first publish. */
export async function shownItems(db: D1Database, scope: Scope): Promise<Product[]> {
  const page = await db.prepare(`SELECT (SELECT json_extract(pp.snapshot_json,${PRICING_PATHS.map((path) => `'${path}'`).join(",")})
      FROM page_publications pp WHERE pp.id=p.published_publication_id) AS pricing
    FROM business_pages p WHERE p.id=? AND p.business_id=? AND p.deleted_at IS NULL`).bind(scope.pageId, scope.businessId).first<{ pricing: string | null }>();
  const menu = pricingSource(page?.pricing);
  const sections = new Set(menu?.categories.map((category) => category.id));
  return (menu?.products ?? []).filter((product) => product.visible !== false && product.priceVisible !== false && Number.isSafeInteger(product.priceMinor)
    && (product.categoryIds ?? []).some((id) => sections.has(id)));
}

const dealsOf = (json: string): OrderDeal[] => (JSON.parse(json) as Content).orderDeals ?? [];

async function writeDeals(db: D1Database, input: Actor, page: Page, change: { draft?: Change; live?: Change }): Promise<void> {
  const changed = (json: string | null, apply: Change | undefined): Content | null => {
    const deals = json === null || !apply ? null : apply(dealsOf(json));
    if (!deals) return null;
    validateOrderDeals(deals);
    return { ...JSON.parse(json!) as Content, orderDeals: deals };
  };
  // both are checked before either is written
  const draft = changed(page.draft, change.draft), live = changed(page.live, change.live);
  await writeContents(db, input, page, { draft, live });
}
