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
  id: string; revision: number; generation: number; endsAtUtc: string | null; draft: OfferDraft;
};

type ScheduleRecord = {
  id: string; kind: string; revision: number; generation: number; state: string; cancelledAt: string | null;
  endsAtUtc: string | null; draft: unknown;
};

const DEFAULT_OFFER_DAYS = 7;

function isOfferDraft(value: unknown): value is OfferDraft {
  if (!value || typeof value !== "object") return false;
  const draft = value as Partial<OfferDraft>;
  return Array.isArray(draft.productIds) && typeof draft.discount === "object" && draft.discount !== null;
}

/** Offers that are live or scheduled (not ended), newest first. */
export async function listOffers(ctx: EditorContext): Promise<OfferSchedule[]> {
  const { schedules } = await ownerGet<{ schedules: ScheduleRecord[] }>(ctx.businessId, ctx.pageId, "/schedules");
  return schedules
    .filter((item) => item.kind === "offer" && !item.cancelledAt && isOfferDraft(item.draft))
    .map((item) => ({ id: item.id, revision: item.revision, generation: item.generation, endsAtUtc: item.endsAtUtc, draft: item.draft as OfferDraft }));
}

/** Creates or updates one offer: saves its draft, then publishes it. Returns the published record's revision and generation. */
export async function saveOffer(ctx: EditorContext, existing: OfferSchedule | null, draft: OfferDraft): Promise<void> {
  const id = existing?.id ?? crypto.randomUUID();
  const now = new Date();
  const endsAt = existing?.endsAtUtc ?? new Date(now.getTime() + DEFAULT_OFFER_DAYS * 86_400_000).toISOString();
  const saved = await ownerPut<ScheduleRecord>(ctx.businessId, ctx.pageId, `/schedules/${id}`, {
    kind: "offer",
    expectedRevision: existing?.revision ?? 0,
    expectedGeneration: existing?.generation ?? 0,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    allDay: false,
    startsAtUtc: now.toISOString(),
    endsAtUtc: endsAt,
    draft,
    idempotencyKey: crypto.randomUUID(),
  });
  await ownerPost(ctx.businessId, ctx.pageId, `/schedules/${id}/publish`, {
    expectedRevision: saved.revision,
    expectedGeneration: saved.generation,
    operationId: crypto.randomUUID(),
    idempotencyKey: crypto.randomUUID(),
  });
}

export async function endOffer(ctx: EditorContext, offer: OfferSchedule): Promise<void> {
  await ownerPost(ctx.businessId, ctx.pageId, `/schedules/${offer.id}/cancel`, {
    expectedRevision: offer.revision,
    expectedGeneration: offer.generation,
    idempotencyKey: crypto.randomUUID(),
  });
}
