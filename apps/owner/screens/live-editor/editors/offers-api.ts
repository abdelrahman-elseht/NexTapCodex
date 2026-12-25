// Owns product offers, which are schedules of kind "offer": listing, saving (draft then publish), and ending them.
// Excludes the catalog itself (catalog-api.ts) and offer display on the public page (Worker).
import { ownerGet, ownerPost, ownerPut } from "@/apps/owner/api";
import type { EditorContext } from "./photo-picker";
import { pick } from "../copy";
import type { OfferStickerText } from "@/workers/phase1-foundation/src/domain/offer-stickers";
import { pageLanguageOfDraft, type CatalogDetails, type CatalogOption, type Locale } from "@/apps/owner/screens/catalog/catalog-model";

export type OfferBadge = "hot" | "new" | "limited" | "bestseller" | "discount" | "family" | "combo" | "sticker";
/** "price" is one fixed price (minor units) over all listed products; "fixed" is an amount off one product, kept for existing offers. */
export type OfferDraft = {
  productIds: string[]; discount: { type: "percent" | "fixed" | "price"; value: number }; badge: OfferBadge | null;
  title?: string; description?: string;
  /** Arabic copy of the title and description for the Arabic page; the page's own text shows when empty. */
  titleAr?: string; descriptionAr?: string;
  /** Owner-entered original price (minor units) of a price offer; shown struck through only when present. */
  priceMinorBefore?: number;
  /** Sticker text in both languages for a text sticker kind; the kind's default is used when absent. */
  stickerText?: OfferStickerText;
  imageAssetId?: string; stickerAssetId?: string;
  /** What the bundle's item window shows: tags, facts, its own "Includes" lines, photos (the product details shape). */
  details?: CatalogDetails;
  /** The bundle's own option groups (a choice of items), in the product option shape. */
  options?: CatalogOption[];
};
export type OfferSchedule = {
  id: string; revision: number; generation: number; startsAtUtc?: string | null; endsAtUtc: string | null; draft: OfferDraft;
  /** "scheduled" waits for its start time; "active" runs (guests see it once `onPage`). */
  state?: string;
  /** Guests see this offer, as last published, on the live page. */
  onPage?: boolean;
};
/** When an offer runs, as UTC instants. Leaving it out keeps a future start and the current end, or starts now for 7 days. */
export type OfferWindow = { startsAtUtc: string; endsAtUtc: string };

type ScheduleRecord = {
  id: string; kind: string; revision: number; generation: number; state: string; cancelledAt: string | null;
  startsAtUtc?: string | null; endsAtUtc: string | null; draft: unknown; onPage?: boolean;
};

const DEFAULT_OFFER_DAYS = 7;

function isOfferDraft(value: unknown): value is OfferDraft {
  if (!value || typeof value !== "object") return false;
  const draft = value as Partial<OfferDraft>;
  return Array.isArray(draft.productIds) && typeof draft.discount === "object" && draft.discount !== null;
}

/** Offers that are live or scheduled (not ended or cancelled), newest first. */
export async function listOffers(ctx: EditorContext): Promise<OfferSchedule[]> {
  const { schedules } = await ownerGet<{ schedules: ScheduleRecord[] }>(ctx.businessId, ctx.pageId, "/schedules");
  return schedules
    .filter((item) => item.kind === "offer" && !item.cancelledAt && item.state !== "completed" && item.state !== "cancelled" && isOfferDraft(item.draft))
    .map((item) => ({ id: item.id, revision: item.revision, generation: item.generation, startsAtUtc: item.startsAtUtc ?? null,
      endsAtUtc: item.endsAtUtc, state: item.state, draft: item.draft as OfferDraft, ...(item.onPage === undefined ? {} : { onPage: item.onPage }) }));
}

/** What the offers list says about a later offer: whether the page was ever published, and the clock it runs on. */
export type OfferPage = { neverPublished: boolean; timezone: string; pageLanguage?: Locale | undefined };

type PageDraft = NonNullable<Parameters<typeof pageLanguageOfDraft>[0]>;

export async function readOfferPage(ctx: EditorContext): Promise<OfferPage> {
  const page = await ownerGet<PageDraft & { publishedRevision?: number | null; timezone?: string }>(ctx.businessId, ctx.pageId, "/draft")
    .catch(() => null);
  return { neverPublished: page?.publishedRevision === null, timezone: page?.timezone || "Africa/Cairo", pageLanguage: pageLanguageOfDraft(page) };
}

/** The start and end to save. A chosen window wins; otherwise a future start is kept (so an edit does not start a scheduled offer early) and the end is kept or set 7 days out. */
export function offerWindowFor(existing: OfferSchedule | null, chosen: Partial<OfferWindow> | undefined, now: Date): OfferWindow {
  const keptStart = existing?.startsAtUtc && Date.parse(existing.startsAtUtc) > now.getTime() ? existing.startsAtUtc : now.toISOString();
  const startsAtUtc = chosen?.startsAtUtc ?? keptStart;
  const endsAtUtc = chosen?.endsAtUtc ?? existing?.endsAtUtc ?? new Date(Date.parse(startsAtUtc) + DEFAULT_OFFER_DAYS * 86_400_000).toISOString();
  return { startsAtUtc, endsAtUtc };
}

/** Creates or updates one offer: saves its draft, then publishes it. A running offer reaches guests with the page's next
 *  Publish (`withPagePublish`); only Publish schedule in Planned changes puts one on the page at once. */
export async function saveOffer(ctx: EditorContext, existing: OfferSchedule | null, draft: OfferDraft, timing?: Partial<OfferWindow>): Promise<void> {
  const id = existing?.id ?? crypto.randomUUID();
  const { startsAtUtc, endsAtUtc } = offerWindowFor(existing, timing, new Date());
  const saved = await ownerPut<ScheduleRecord>(ctx.businessId, ctx.pageId, `/schedules/${id}`, {
    kind: "offer",
    expectedRevision: existing?.revision ?? 0,
    expectedGeneration: existing?.generation ?? 0,
    // the café's clock, whatever zone this phone is in
    timezone: ctx.timeZone || "Africa/Cairo",
    allDay: false,
    startsAtUtc,
    endsAtUtc,
    draft,
    idempotencyKey: crypto.randomUUID(),
  });
  await ownerPost(ctx.businessId, ctx.pageId, `/schedules/${id}/publish`, {
    expectedRevision: saved.revision,
    expectedGeneration: saved.generation,
    operationId: crypto.randomUUID(),
    idempotencyKey: crypto.randomUUID(),
    withPagePublish: true,
  });
}

export async function endOffer(ctx: EditorContext, offer: OfferSchedule): Promise<void> {
  await ownerPost(ctx.businessId, ctx.pageId, `/schedules/${offer.id}/cancel`, {
    expectedRevision: offer.revision,
    expectedGeneration: offer.generation,
    idempotencyKey: crypto.randomUUID(),
  });
}

/**
 * The message for products the draft shares with another running offer, or null. The owner removes them there (or ends
 * that offer) first, so no offer is ever left with text and a price that no longer match its items.
 */
export function offerConflict(productIds: readonly string[], window: { startsAtUtc: string; endsAtUtc: string }, offers: readonly Pick<OfferSchedule, "id" | "draft" | "startsAtUtc" | "endsAtUtc">[], editingId: string | null, productName: (id: string) => string, locale: "en" | "ar"): string | null {
  const start = Date.parse(window.startsAtUtc);
  const end = Date.parse(window.endsAtUtc);
  for (const other of offers) {
    if (other.id === editingId) continue;
    // as the server checks it (schedules.ts hasScheduleOverlap): only offers whose times overlap share products
    const otherStart = other.startsAtUtc ? Date.parse(other.startsAtUtc) : -Infinity;
    const otherEnd = other.endsAtUtc ? Date.parse(other.endsAtUtc) : Infinity;
    if (!(otherStart < end && otherEnd > start)) continue;
    const shared = other.draft.productIds.filter((id) => productIds.includes(id));
    if (shared.length === 0) continue;
    const names = shared.map(productName).join(pick(locale, ", ", "، "));
    const offerName = (locale === "ar" && other.draft.titleAr) || other.draft.title || other.draft.productIds.map(productName).join(pick(locale, " + ", " + "));
    return pick(locale,
      `${names} is already in the offer "${offerName}". Remove it there or end that offer first, so its text and price still match.`,
      `${names} موجود بالفعل في عرض "${offerName}". أزله من هناك أو أنهِ ذلك العرض أولًا، حتى يبقى نصه وسعره مطابقين.`);
  }
  return null;
}
