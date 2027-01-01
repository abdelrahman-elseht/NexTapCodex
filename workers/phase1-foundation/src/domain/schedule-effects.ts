import type { D1Database } from "@cloudflare/workers-types";
import type { CatalogProductDetails, PublicCatalogProduct, PublishedCatalog, PublishedOffer } from "./catalog";
import type { ScheduleKind } from "./schedules";
import type { BusinessProfileViewModel, LiveOffers } from "../profile-ui/profile-view-model";
import { offerStickerTextFor, parseOfferStickerText, type OfferStickerText } from "./offer-stickers";
import { announcementText } from "./schedule-validation";
import { isOneProductOffer } from "./offer-kind";
import { offerChoicesOverLimit, offerOptionGroups } from "./offer-options";

export interface ScheduleSnapshotEffect {
  kind: ScheduleKind;
  generation: number;
  payload: unknown;
  timezone: string;
  endsAtUtc: string;
}

export function applyScheduleEffectsToSnapshot(input: {
  profile: BusinessProfileViewModel;
  catalog: PublishedCatalog | null;
  effects: ScheduleSnapshotEffect[];
}): { profile: BusinessProfileViewModel; catalog: PublishedCatalog | null } {
  let profile = { ...input.profile };
  for (const effect of input.effects) {
    if (!Number.isInteger(effect.generation) || effect.generation < 1) throw new Error("invalid_schedule_generation");
    if (effect.kind === "weekly_hours") {
      const intervals = readWeeklyIntervals(effect.payload);
      profile = { ...profile, openingHours: weeklyOpeningHours(intervals, profile.language), openingWeek: { timezone: effect.timezone, intervals } };
    }
    if (effect.kind === "availability_override") {
      const openStatus = overrideStatus(effect.payload, profile.language);
      profile = { ...profile, openStatus, openOverride: openStatus === "Open" || openStatus === "مفتوح" ? "open" : "closed",
        // When it ends, for the ordering times plan (order-times.ts); null for a stored schedule with no end.
        openOverrideEndsAtUtc: effect.endsAtUtc || null };
    }
    if (effect.kind === "announcement") profile = { ...profile, update: announcementUpdate(effect.payload, profile.language) };
  }
  return { profile, catalog: input.catalog ? applyOfferEffectsToCatalog(input.catalog, input.effects) : null };
}

/** Applies live offer effects to a catalog: a product offer on each listed product, and bundles (with a new price's card) as catalog offers. Other kinds are ignored. */
export function applyOfferEffectsToCatalog(catalog: PublishedCatalog, effects: ScheduleSnapshotEffect[]): PublishedCatalog {
  const offers = new Map<string, ProductOffer>();
  const bundles: BundleOffer[] = [];
  for (const effect of effects) {
    if (effect.kind !== "offer") continue;
    const offer = readOffer(effect.payload);
    const discount = productDiscount(offer, catalog.products);
    if (!discount) bundles.push({ ...offer, endsAtUtc: effect.endsAtUtc });
    else {
      // A new price keeps its deal card too, which opens the item itself; none once the price is already that low. The card
      // crosses out the item's price, which is what makes the page draw the sticker.
      const card = offer.discount.type === "price" && discount.value > 0;
      if (card) bundles.push({ ...offer, item: offer.productIds[0]!, priceMinorBefore: offer.discount.value + discount.value, endsAtUtc: effect.endsAtUtc });
      const stickerText = offerStickerTextFor(offer.badge, offer.stickerText);
      const copy: ProductOffer = { discount, badge: offer.badge, endsAtUtc: effect.endsAtUtc, ...(offer.title ? { title: offer.title } : {}), ...(offer.description ? { description: offer.description } : {}), stickerText };
      for (const id of offer.productIds) offers.set(id, copy);
    }
  }
  let next = catalog;
  if (offers.size) next = { ...next, products: next.products.map((product) => {
    const offer = offers.get(product.id);
    if (!offer) return product;
    if (product.priceMinor === undefined || product.priceMinor === null) return { ...product, offer: { ...offer } };
    const after = offer.discount.type === "percent"
      ? Math.round(product.priceMinor * (100 - offer.discount.value) / 100)
      : Math.max(0, product.priceMinor - offer.discount.value);
    return { ...product, offer: after < product.priceMinor
      ? { ...offer, priceMinorBefore: product.priceMinor, priceMinorAfter: after }
      : { ...offer } };
  }) };
  if (bundles.length) {
    const products = next.products;
    next = { ...next, offers: bundles.flatMap((bundle) => bundleOffer(bundle, products)) };
  }
  return next;
}

/** Live offers of a catalog in the shape the public page embeds (see LiveOffers in profile-view-model.ts). */
export function liveOffersOf(catalog: PublishedCatalog): LiveOffers {
  return {
    products: Object.fromEntries(catalog.products.flatMap((product) => product.offer ? [[product.id, product.offer]] : [])),
    offers: catalog.offers ?? [],
  };
}

/** Live offer schedules of a page as snapshot effects, so the owner preview shows the offers customers see. */
export async function loadLiveOfferEffects(db: D1Database, pageId: string): Promise<ScheduleSnapshotEffect[]> {
  const rows = await db.prepare(`SELECT generation, published_json, timezone, ends_at_utc FROM page_schedules
    WHERE page_id = ? AND schedule_kind = 'offer' AND state = 'active' AND published_json IS NOT NULL`)
    .bind(pageId).all<{ generation: number; published_json: string; timezone: string; ends_at_utc: string }>();
  return (rows.results ?? []).map((row) => ({ kind: "offer", generation: row.generation, payload: JSON.parse(row.published_json) as unknown,
    timezone: row.timezone, endsAtUtc: row.ends_at_utc }));
}

type OfferEffect = OfferPayload;
type BundleOffer = OfferEffect & { endsAtUtc: string; item?: string };
type ProductOffer = { discount: { type: "percent" | "fixed"; value: number }; badge: OfferEffect["badge"]; endsAtUtc: string; title?: string; description?: string; stickerText?: OfferStickerText };

/**
 * What an offer takes off each of its products, or null when it is a bundle with one price of its own. Percent and
 * amount-off offers apply to each product. So does a new price set from one product (offer-kind.ts):
 * it becomes that product's price, shown and charged with its choices however it is added. It is kept as the amount off
 * today's price (none when the price is already as low), worked out again at each publish.
 */
function productDiscount(offer: OfferEffect, products: PublicCatalogProduct[]): ProductOffer["discount"] | null {
  const { type, value } = offer.discount;
  if (type !== "price") return { type, value };
  if (!isOneProductOffer(offer)) return null;
  const price = products.find((product) => product.id === offer.productIds[0])?.priceMinor;
  // a product with no price of its own can only be sold at the bundle's
  return typeof price === "number" ? { type: "fixed", value: Math.max(0, price - value) } : null;
}

/** A fixed-price offer over several products. Its struck-through price is the owner's original price, shown only when one was entered; it is dropped when a product is gone, or when its items now need more required choices than an order can carry. */
function bundleOffer(bundle: BundleOffer, products: PublicCatalogProduct[]): PublishedOffer[] {
  if (bundle.productIds.some((id) => !products.some((product) => product.id === id))) return [];
  if (!bundle.item && offerChoicesOverLimit(bundle, products)) return [];
  const stickerText = offerStickerTextFor(bundle.badge, bundle.stickerText);
  // a new price's card opens the item itself, which asks for its own choices
  const options = bundle.item ? bundle.options : offerOptionGroups(bundle, products);
  return [{
    productIds: bundle.productIds,
    ...(bundle.title ? { title: bundle.title } : {}),
    ...(bundle.description ? { description: bundle.description } : {}),
    ...(bundle.titleAr ? { titleAr: bundle.titleAr } : {}),
    ...(bundle.descriptionAr ? { descriptionAr: bundle.descriptionAr } : {}),
    ...(bundle.imageAssetId ? { imageAssetId: bundle.imageAssetId } : {}),
    ...(bundle.stickerAssetId ? { stickerAssetId: bundle.stickerAssetId } : {}),
    priceMinor: bundle.discount.value,
    ...(bundle.item ? { item: bundle.item } : {}),
    ...(bundle.priceMinorBefore !== undefined ? { priceMinorBefore: bundle.priceMinorBefore } : {}),
    ...(bundle.details ? { details: bundle.details } : {}),
    ...(options ? { options } : {}),
    badge: bundle.badge,
    stickerText,
    endsAtUtc: bundle.endsAtUtc,
  }];
}

type WeeklyInterval = NonNullable<BusinessProfileViewModel["openingWeek"]>["intervals"][number];

function readWeeklyIntervals(payload: unknown): WeeklyInterval[] {
  if (!Array.isArray(payload)) throw new Error("invalid_weekly_hours");
  return payload.map((interval) => {
    if (!interval || typeof interval !== "object" || Array.isArray(interval)) throw new Error("invalid_weekly_hours");
    const record = interval as Record<string, unknown>;
    const weekday = record.weekday;
    if (!Number.isInteger(weekday) || Number(weekday) < 0 || Number(weekday) > 6 || typeof record.allDay !== "boolean") {
      throw new Error("invalid_weekly_hours");
    }
    if (record.allDay) return { weekday: Number(weekday), startMinute: 0, endMinute: 1440, allDay: true };
    return { weekday: Number(weekday), startMinute: minuteOf(record.startMinute), endMinute: minuteOf(record.endMinute), allDay: false };
  });
}

function weeklyOpeningHours(intervals: WeeklyInterval[], language: BusinessProfileViewModel["language"]): BusinessProfileViewModel["openingHours"] {
  const days = language === "ar"
    ? ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"]
    : ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  // One row per day in the schedule's own order; a day with two intervals (a split shift) reads "09:00–13:00, 17:00–23:00".
  const byDay = new Map<number, WeeklyInterval[]>();
  for (const interval of intervals) byDay.set(interval.weekday, [...(byDay.get(interval.weekday) ?? []), interval]);
  return [...byDay].map(([weekday, dayIntervals]) => {
    const hours = [...dayIntervals].sort((a, b) => a.startMinute - b.startMinute).map((interval) => interval.allDay ? (language === "ar" ? "طوال اليوم" : "All day")
      : `${formatMinute(interval.startMinute)}–${formatMinute(interval.endMinute)}${interval.endMinute < interval.startMinute ? (language === "ar" ? " (+١)" : " (+1 day)") : ""}`).join(", ");
    return { day: days[weekday]!, hours };
  });
}

function minuteOf(value: unknown): number {
  if (!Number.isInteger(value) || Number(value) < 0 || Number(value) >= 1440) throw new Error("invalid_weekly_hours");
  return Number(value);
}

function formatMinute(value: number): string {
  const minutes = value;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function overrideStatus(payload: unknown, language: BusinessProfileViewModel["language"]): string {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("invalid_availability_override");
  const state = (payload as Record<string, unknown>).state;
  if (state !== "open" && state !== "closed") throw new Error("invalid_availability_override");
  return language === "ar" ? (state === "open" ? "مفتوح" : "مغلق") : state === "open" ? "Open" : "Closed";
}

/** The page-language text, or the other language when only that one was written; both editor payload shapes are read. With both, the other
 *  one goes where the page's own announcement keeps it, for the page in that language. */
function announcementUpdate(payload: unknown, language: BusinessProfileViewModel["language"]): NonNullable<BusinessProfileViewModel["update"]> {
  const text = announcementText(payload);
  const message = (language === "ar" ? text.ar || text.en : text.en || text.ar);
  if (!message) throw new Error("invalid_announcement");
  const other = language === "ar" ? "en" : "ar";
  return { label: "UPDATE", age: "Scheduled", message, ...(text.ar && text.en ? { i18n: { [other]: { message: text[other] } } } : {}) };
}

type OfferPayload = { productIds: string[]; discount: { type: "percent" | "fixed" | "price"; value: number }; badge: "hot" | "new" | "limited" | "bestseller" | "discount" | "family" | "combo" | "sticker" | null; title?: string; description?: string; titleAr?: string; descriptionAr?: string; imageAssetId?: string; stickerAssetId?: string; priceMinorBefore?: number; stickerText?: OfferStickerText; details?: CatalogProductDetails; options?: unknown[] };

function readOffer(payload: unknown): OfferPayload {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("invalid_offer");
  const record = payload as Record<string, unknown>;
  const productIds = record.productIds;
  const discount = record.discount;
  if (!Array.isArray(productIds) || productIds.some((id) => typeof id !== "string") || !discount || typeof discount !== "object" || Array.isArray(discount)) throw new Error("invalid_offer");
  const value = discount as Record<string, unknown>;
  if ((value.type !== "percent" || !Number.isInteger(value.value) || Number(value.value) < 1 || Number(value.value) > 90) &&
      (value.type !== "fixed" || !Number.isInteger(value.value) || Number(value.value) <= 0) &&
      (value.type !== "price" || !Number.isInteger(value.value) || Number(value.value) <= 0)) throw new Error("invalid_offer");
  const title = typeof record.title === "string" && record.title.trim() ? record.title.trim() : undefined;
  const description = typeof record.description === "string" && record.description.trim() ? record.description.trim() : undefined;
  const titleAr = typeof record.titleAr === "string" && record.titleAr.trim() ? record.titleAr.trim() : undefined;
  const descriptionAr = typeof record.descriptionAr === "string" && record.descriptionAr.trim() ? record.descriptionAr.trim() : undefined;
  const badge = record.badge;
  if (badge !== undefined && badge !== null && !["hot", "new", "limited", "bestseller", "discount", "family", "combo", "sticker"].includes(String(badge))) throw new Error("invalid_offer");
  const imageAssetId = typeof record.imageAssetId === "string" && record.imageAssetId.trim() ? record.imageAssetId.trim() : undefined;
  const stickerAssetId = typeof record.stickerAssetId === "string" && record.stickerAssetId.trim() ? record.stickerAssetId.trim() : undefined;
  const priceMinorBefore = record.priceMinorBefore;
  if (priceMinorBefore !== undefined && (value.type !== "price" || !Number.isInteger(priceMinorBefore) || Number(priceMinorBefore) <= Number(value.value))) throw new Error("invalid_offer");
  const stickerText = record.stickerText === undefined ? undefined : parseOfferStickerText(record.stickerText);
  if (record.stickerText !== undefined && !stickerText) throw new Error("invalid_offer");
  // tags, facts and option groups were validated when the offer was saved (schedule-offers.ts)
  if (record.options !== undefined && !Array.isArray(record.options)) throw new Error("invalid_offer");
  const details = record.details === undefined ? undefined : record.details as CatalogProductDetails;
  const options = record.options === undefined ? undefined : record.options as unknown[];
  return { productIds: productIds as string[], discount: { type: value.type as "percent" | "fixed" | "price", value: Number(value.value) }, badge: badge as "hot" | "new" | "limited" | "bestseller" | "discount" | "family" | "combo" | "sticker" | undefined ?? null, ...(title ? { title } : {}), ...(description ? { description } : {}), ...(titleAr ? { titleAr } : {}), ...(descriptionAr ? { descriptionAr } : {}), ...(imageAssetId ? { imageAssetId } : {}), ...(stickerAssetId ? { stickerAssetId } : {}), ...(priceMinorBefore !== undefined ? { priceMinorBefore: Number(priceMinorBefore) } : {}), ...(stickerText ? { stickerText } : {}), ...(details ? { details } : {}), ...(options ? { options } : {}) };
}

/** Applies the effect for a claimed schedule transition.
 *
 * Effects are fenced by the schedule generation and are safe to replay after a
 * storage boundary retry. At present only page availability has a canonical
 * persisted/publication contract. Other schedule kinds fail explicitly so the
 * caller keeps their work retryable.
 */
export async function applyScheduleTransition(
  db: D1Database,
  input: { scheduleId: string; generation: number; transition: string; completedAt: string },
): Promise<void> {
  const row = await db.prepare(`SELECT s.page_id, s.schedule_kind, s.published_json
    FROM page_schedules s JOIN page_schedule_work w ON w.schedule_id = s.id AND w.page_id = s.page_id
      AND w.generation = s.generation
    WHERE s.id = ? AND s.generation = ? AND s.state = 'scheduled'
      AND w.generation = ? AND w.transition = ? AND w.state = 'claimed'`)
    .bind(input.scheduleId, input.generation, input.generation, input.transition)
    .first<{ page_id: string; schedule_kind: string; published_json: string | null }>();
  if (!row) throw new Error("stale_schedule_generation");
  if (row.schedule_kind !== "availability_override") throw new Error("unsupported_schedule_effect");

  if (!row.published_json || !["start", "end"].includes(input.transition)) throw new Error("unsupported_schedule_transition");
  let published: unknown;
  try {
    published = JSON.parse(row.published_json);
  } catch {
    throw new Error("invalid_published_schedule");
  }
  if (!published || typeof published !== "object" || Array.isArray(published) ||
      !["open", "closed"].includes(String((published as Record<string, unknown>).state))) {
    throw new Error("invalid_published_schedule");
  }
  const nextAvailability = input.transition === "end" ? "available"
    : (published as Record<string, unknown>).state === "open" ? "available" : "unavailable";

  const update = await db.prepare(`UPDATE business_pages SET availability_state = ?, updated_at = ?
    WHERE id = ? AND availability_state != 'takedown' AND availability_state != ? AND EXISTS
      (SELECT 1 FROM page_schedules WHERE id = ? AND generation = ? AND state = 'scheduled' AND published_json IS NOT NULL)
      AND EXISTS (SELECT 1 FROM page_schedule_work WHERE schedule_id = ? AND generation = ? AND transition = ? AND state = 'claimed')`)
    .bind(nextAvailability, input.completedAt, row.page_id, nextAvailability, input.scheduleId, input.generation,
      input.scheduleId, input.generation, input.transition)
    .run();
  if (update.meta.changes === 1) {
    const audit = await db.prepare(`INSERT INTO audit_events
      (id, actor_id, operation, business_id, entity_type, entity_id, outcome, metadata_json, created_at)
      SELECT ?, 'system:scheduler', 'schedule.transition', bp.business_id, 'page', bp.id, 'succeeded', ?, ?
      FROM business_pages bp WHERE bp.id = ? AND bp.availability_state = ? AND EXISTS
        (SELECT 1 FROM page_schedules WHERE id = ? AND generation = ? AND state = 'scheduled')`)
      .bind(crypto.randomUUID(), JSON.stringify({ scheduleId: input.scheduleId, generation: input.generation,
        transition: input.transition }), input.completedAt, row.page_id, nextAvailability,
        input.scheduleId, input.generation).run();
    if (audit.meta.changes !== 1) throw new Error("schedule_effect_conflict");
    return;
  }

  const replay = await db.prepare(`SELECT 1 AS applied FROM business_pages bp WHERE bp.id = ?
    AND bp.availability_state = ? AND EXISTS (SELECT 1 FROM page_schedules WHERE id = ? AND generation = ? AND state = 'scheduled')
    AND EXISTS (SELECT 1 FROM page_schedule_work WHERE schedule_id = ? AND generation = ? AND transition = ? AND state = 'claimed')`)
    .bind(row.page_id, nextAvailability, input.scheduleId, input.generation,
      input.scheduleId, input.generation, input.transition)
    .first<{ applied: number }>();
  if (!replay) throw new Error("schedule_effect_conflict");
}
