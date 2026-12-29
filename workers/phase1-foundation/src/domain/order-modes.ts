// Owns owner reads and writes of order types (on-site, pickup, delivery), their ordering times and the delivery and pickup settings
// (order-later.ts OrderRemote) on the profile-view draft;
// pure preset rules live in profile-presentation.ts, the times' check and compile in order-times.ts. All are saved in one
// draft write. The read also carries what the owner's screens need to work the times out: the draft's hours, the café's time
// zone and whether the live page follows order times yet. Excludes charges and cart markup. Draft writes go through updateSection.
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { orderModesPart } from "./content-print";
import { getEntitlements, tierHasFeature } from "./entitlements";
import { updateSection } from "./drafts";
import { isBookingType } from "./business-type-wording";
import type { BusinessProfileViewModel } from "../profile-ui/profile-view-model";
import { orderRemoteOr, parseOrderRemote, type OrderRemote } from "./order-later";
import { parseOrderTimes, type OrderTimes } from "./order-times";
import { effectiveOrderModes, getBusinessTypePreset, presetOrderModes, takesTableOrders, validateOrderModes, type OrderModeId } from "./profile-presentation";

export interface OwnerOrderModes {
  draftRevision: number; presetOrderModes: OrderModeId[]; orderModes: OrderModeId[]; tableOrders: boolean;
  /** The draft's ordering times; a type left out follows the opening hours. */
  orderTimes: OrderTimes;
  /** Who confirms delivery and pickup orders, how far ahead they can be booked and how long a delivery takes. */
  orderRemote?: OrderRemote;
  /** The draft's opening hours and special dates, and the café's time zone, as publishing reads them. */
  hours: Pick<BusinessProfileViewModel, "openingHours" | "openingWeek" | "openingExceptions">; timezone: string;
  /** Whether the live page follows order times already (the owner has published since the rule exists). */
  followsTimes: boolean;
  /** ordering: the plan has the cart. liveOrders: table orders ring the cashier (below that they show a code and no time blocks them). */
  ordering: boolean; liveOrders: boolean; booking: boolean;
}

/** A stored value that is not valid follows the hours, as publishing treats it. */
function storedTimes(value: unknown): OrderTimes {
  try { return parseOrderTimes(value); } catch { return {}; }
}

/** The order types and times a stored profile holds, spelled as the phone prints them (content-print.ts). */
export const storedOrderModesPart = (stored: Record<string, unknown>) => orderModesPart(stored.orderModes, storedTimes(stored.orderTimes), stored.orderRemote);

export async function getOwnerOrderModes(db: D1Database, input: { businessId: string; pageId: string }): Promise<OwnerOrderModes> {
  const row = await db.prepare(`SELECT p.draft_revision AS draftRevision, p.business_type_preset_id AS presetId, p.timezone, b.plan_tier AS planTier,
    s.content_json AS content, json_extract(live.snapshot_json,'$.orderHoursOn') AS followsTimes
    FROM business_pages p JOIN businesses b ON b.id=p.business_id JOIN page_sections s ON s.page_id=p.id AND s.section_kind='profile-view'
    LEFT JOIN page_publications live ON live.id=p.published_publication_id
    WHERE p.id=? AND p.business_id=? AND p.deleted_at IS NULL`).bind(input.pageId, input.businessId)
    .first<{ draftRevision: number; presetId: string | null; timezone: string | null; planTier: string | null; content: string; followsTimes: number | null }>();
  if (!row) throw new DomainError("page_not_found", 404);
  const preset = getBusinessTypePreset(row.presetId);
  const profile = JSON.parse(row.content) as BusinessProfileViewModel & { orderModes?: unknown };
  const orderModes = effectiveOrderModes(preset, profile.orderModes);
  // tableOrders: the owner app shows the table count and waiter tables only then (same rule as the guest waiter page).
  return { draftRevision: row.draftRevision, presetOrderModes: presetOrderModes(preset), orderModes,
    tableOrders: takesTableOrders(preset.id, orderModes.includes("onsite")),
    orderTimes: storedTimes(profile.orderTimes), orderRemote: orderRemoteOr(profile.orderRemote),
    hours: { openingHours: profile.openingHours ?? [], ...(profile.openingWeek ? { openingWeek: profile.openingWeek } : {}),
      ...(profile.openingExceptions ? { openingExceptions: profile.openingExceptions } : {}) },
    timezone: row.timezone ?? "Africa/Cairo", followsTimes: row.followsTimes === 1,
    ordering: getEntitlements(row.planTier).cart, liveOrders: tierHasFeature(row.planTier, "cashierRing"), booking: isBookingType(preset.id) };
}

/** Saves the order types, and the times and the delivery and pickup settings when sent, in one draft write. A page of an older app version sends neither and
 *  keeps the stored ones. */
export async function saveOwnerOrderModes(db: D1Database, input: {
  businessId: string; pageId: string; actorId: string; expectedRevision: number; orderModes: unknown; orderTimes?: unknown; orderRemote?: unknown; after?: string[] | undefined;
}): Promise<{ draftRevision: number; orderModes: OrderModeId[]; orderTimes: OrderTimes; orderRemote: OrderRemote }> {
  const page = await db.prepare(`SELECT p.business_type_preset_id AS presetId, b.plan_tier AS planTier, s.content_json AS content
    FROM business_pages p JOIN businesses b ON b.id=p.business_id JOIN page_sections s ON s.page_id=p.id AND s.section_kind='profile-view'
    WHERE p.id=? AND p.business_id=? AND p.deleted_at IS NULL`).bind(input.pageId, input.businessId)
    .first<{ presetId: string | null; planTier: string | null; content: string }>();
  if (!page) throw new DomainError("page_not_found", 404);
  if (!getEntitlements(page.planTier).cart) throw new DomainError("cart_not_entitled", 403);
  const preset = getBusinessTypePreset(page.presetId);
  const orderModes = validateOrderModes(input.orderModes, preset);
  const times = input.orderTimes === undefined ? undefined : parseOrderTimes(input.orderTimes);
  const remote = input.orderRemote === undefined ? undefined : parseOrderRemote(input.orderRemote);
  const profile = JSON.parse(page.content) as Record<string, unknown>;
  const draftRevision = await updateSection(db, { businessId: input.businessId, pageId: input.pageId, sectionKind: "profile-view",
    content: { ...profile, orderModes, ...(times ? { orderTimes: times } : {}), ...(remote ? { orderRemote: remote } : {}) }, expectedRevision: input.expectedRevision, actorId: input.actorId,
    after: input.after, printed: storedOrderModesPart });
  return { draftRevision, orderModes, orderTimes: times ?? storedTimes(profile.orderTimes), orderRemote: remote ?? orderRemoteOr(profile.orderRemote) };
}
