// Owns product offers, which are schedules of kind "offer": listing, saving (draft then publish), and ending them.
// Excludes the catalog itself (catalog-api.ts) and offer display on the public page (Worker).
import { ownerGet, ownerPost, ownerPut } from "@/apps/owner/api";
import type { EditorContext } from "./photo-picker";
import type { OfferStickerText } from "@/workers/phase1-foundation/src/domain/offer-stickers";
import type { CatalogDetails, CatalogOption } from "@/apps/owner/screens/catalog/catalog-model";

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
  /** Tags and facts shown in the bundle's item window (the product details shape). */
  details?: Pick<CatalogDetails, "tags" | "facts">;
  /** The bundle's own option groups (a choice of items), in the product option shape. */
  options?: CatalogOption[];
};
export type OfferSchedule = {
  id: string; revision: number; generation: number; startsAtUtc?: string | null; endsAtUtc: string | null; draft: OfferDraft;
  /** "scheduled" waits for its start time; "active" is on the page now. */
  state?: string;
};
/** When an offer runs, as UTC instants. Leaving it out keeps a future start and the current end, or starts now for 7 days. */
export type OfferWindow = { startsAtUtc: string; endsAtUtc: string };

type ScheduleRecord = {
  id: string; kind: string; revision: number; generation: number; state: string; cancelledAt: string | null;
  startsAtUtc?: string | null; endsAtUtc: string | null; draft: unknown;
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
      endsAtUtc: item.endsAtUtc, state: item.state, draft: item.draft as OfferDraft }));
}

/** What the offers list says about a later offer: whether the page was ever published, and the clock it runs on. */
export type OfferPage = { neverPublished: boolean; timezone: string };

export async function readOfferPage(ctx: EditorContext): Promise<OfferPage> {
  const page = await ownerGet<{ publishedRevision?: number | null; timezone?: string }>(ctx.businessId, ctx.pageId, "/draft")
    .catch(() => null);
  return { neverPublished: page?.publishedRevision === null, timezone: page?.timezone || "Africa/Cairo" };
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
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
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
