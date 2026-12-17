// Owns owner reads and writes of order types (on-site, pickup, delivery) on the profile-view draft; pure preset rules live in profile-presentation.ts.
// Excludes charges and cart markup. Draft writes go through updateSection.
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { getEntitlements } from "./entitlements";
import { updateSection } from "./drafts";
import { effectiveOrderModes, getBusinessTypePreset, presetOrderModes, takesTableOrders, validateOrderModes, type OrderModeId } from "./profile-presentation";

export async function getOwnerOrderModes(db: D1Database, input: { businessId: string; pageId: string }): Promise<{
  draftRevision: number; presetOrderModes: OrderModeId[]; orderModes: OrderModeId[]; tableOrders: boolean;
}> {
  const row = await db.prepare(`SELECT p.draft_revision AS draftRevision, p.business_type_preset_id AS presetId, s.content_json AS content
    FROM business_pages p JOIN page_sections s ON s.page_id=p.id AND s.section_kind='profile-view'
    WHERE p.id=? AND p.business_id=? AND p.deleted_at IS NULL`).bind(input.pageId, input.businessId)
    .first<{ draftRevision: number; presetId: string | null; content: string }>();
  if (!row) throw new DomainError("page_not_found", 404);
  const preset = getBusinessTypePreset(row.presetId);
  const profile = JSON.parse(row.content) as { orderModes?: unknown };
  const orderModes = effectiveOrderModes(preset, profile.orderModes);
  // tableOrders: the owner app shows the table count and waiter tables only then (same rule as the guest waiter page).
  return { draftRevision: row.draftRevision, presetOrderModes: presetOrderModes(preset), orderModes,
    tableOrders: takesTableOrders(preset.id, orderModes.includes("onsite")) };
}

export async function saveOwnerOrderModes(db: D1Database, input: {
  businessId: string; pageId: string; actorId: string; expectedRevision: number; orderModes: unknown;
}): Promise<{ draftRevision: number; orderModes: OrderModeId[] }> {
  const page = await db.prepare(`SELECT p.business_type_preset_id AS presetId, b.plan_tier AS planTier, s.content_json AS content
    FROM business_pages p JOIN businesses b ON b.id=p.business_id JOIN page_sections s ON s.page_id=p.id AND s.section_kind='profile-view'
    WHERE p.id=? AND p.business_id=? AND p.deleted_at IS NULL`).bind(input.pageId, input.businessId)
    .first<{ presetId: string | null; planTier: string | null; content: string }>();
  if (!page) throw new DomainError("page_not_found", 404);
  if (!getEntitlements(page.planTier).cart) throw new DomainError("cart_not_entitled", 403);
  const preset = getBusinessTypePreset(page.presetId);
  const orderModes = validateOrderModes(input.orderModes, preset);
  const profile = JSON.parse(page.content) as Record<string, unknown>;
  const draftRevision = await updateSection(db, { businessId: input.businessId, pageId: input.pageId, sectionKind: "profile-view",
    content: { ...profile, orderModes }, expectedRevision: input.expectedRevision, actorId: input.actorId });
  return { draftRevision, orderModes };
}
