// Owns the code-defined business-type registry and resolves page labels plus business palette colors.
// The default page wording of each type (titles, buttons, search hint, Book now message) is in business-type-wording.ts.
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { featureMinimumTier, type PlanTier } from "./entitlements";
import { resolvePaletteColors } from "./palettes";
import { siteTemplate } from "./site-templates";

export type BusinessTypePresetId = "general" | "restaurant" | "clothing" | "pharmacy" | "supermarket" | "salon" | "clinic" | "office";
export interface SuggestedCatalogField {
  fieldKey: string; label: { en: string; ar: string }; valueType: "text" | "number" | "boolean"; optionGroupId: null; required: boolean;
}
export interface BusinessTypePreset {
  id: BusinessTypePresetId;
  version: 1;
  vocabulary: { catalog: { en: string; ar: string }; item: { en: string; ar: string }; cart: { en: string; ar: string } };
  sections: { profile: true; catalog: boolean; cart: boolean };
  components?: Partial<Record<"profile" | "catalog" | "cart", string[]>>;
  fulfilmentModes: Array<"dine_in" | "pickup" | "delivery">;
  fieldSuggestions: SuggestedCatalogField[];
}

const presetRegistry: Readonly<Record<BusinessTypePresetId, BusinessTypePreset>> = {
  general: { id: "general", version: 1, vocabulary: { catalog: { en: "Catalog", ar: "الكتالوج" }, item: { en: "Item", ar: "عنصر" }, cart: { en: "Cart", ar: "السلة" } },
    sections: { profile: true, catalog: true, cart: true }, fulfilmentModes: ["pickup", "delivery"], fieldSuggestions: [] },
  restaurant: { id: "restaurant", version: 1, vocabulary: { catalog: { en: "Menu", ar: "القائمة" }, item: { en: "Dish", ar: "طبق" }, cart: { en: "Order", ar: "الطلب" } },
    sections: { profile: true, catalog: true, cart: true }, fulfilmentModes: ["dine_in", "pickup", "delivery"], fieldSuggestions: [] },
  clothing: { id: "clothing", version: 1, vocabulary: { catalog: { en: "Products", ar: "المنتجات" }, item: { en: "Product", ar: "منتج" }, cart: { en: "Cart", ar: "السلة" } },
    sections: { profile: true, catalog: true, cart: true }, fulfilmentModes: ["pickup", "delivery"], fieldSuggestions: [
      { fieldKey: "size", label: { en: "Size", ar: "المقاس" }, valueType: "text", optionGroupId: null, required: false },
      { fieldKey: "color", label: { en: "Color", ar: "اللون" }, valueType: "text", optionGroupId: null, required: false },
    ] },
  // Pharmacies and supermarkets order by delivery only (owner, Dec 17 2026): no on-site or pickup choice at checkout.
  pharmacy: { id: "pharmacy", version: 1, vocabulary: { catalog: { en: "Products", ar: "المنتجات" }, item: { en: "Product", ar: "منتج" }, cart: { en: "Cart", ar: "السلة" } },
    sections: { profile: true, catalog: true, cart: true }, fulfilmentModes: ["delivery"], fieldSuggestions: [
      { fieldKey: "dosage", label: { en: "Dosage", ar: "الجرعة" }, valueType: "text", optionGroupId: null, required: false },
      { fieldKey: "prescription_required", label: { en: "Prescription required", ar: "يتطلب وصفة طبية" }, valueType: "boolean", optionGroupId: null, required: false },
    ] },
  supermarket: { id: "supermarket", version: 1, vocabulary: { catalog: { en: "Products", ar: "المنتجات" }, item: { en: "Product", ar: "منتج" }, cart: { en: "Cart", ar: "السلة" } },
    sections: { profile: true, catalog: true, cart: true }, fulfilmentModes: ["delivery"], fieldSuggestions: [
      { fieldKey: "unit", label: { en: "Unit (kg, piece, pack)", ar: "الوحدة (كجم، قطعة، عبوة)" }, valueType: "text", optionGroupId: null, required: false },
    ] },
  salon: { id: "salon", version: 1, vocabulary: { catalog: { en: "Services", ar: "الخدمات" }, item: { en: "Service", ar: "خدمة" }, cart: { en: "Booking inquiry", ar: "طلب حجز" } },
    // A salon books, it does not ship: its cart sends a booking request on WhatsApp through pickup, which reads as one
    // there (business-type-wording.ts booking), and the salon replies with its free times (owner, Dec 17).
    sections: { profile: true, catalog: true, cart: true }, fulfilmentModes: ["pickup"], fieldSuggestions: [
      { fieldKey: "duration", label: { en: "Duration (minutes)", ar: "المدة (دقيقة)" }, valueType: "number", optionGroupId: null, required: false },
    ] },
  // Profile-only types (no catalog, no cart): their page is the home page alone, so they start on tier 1.
  clinic: { id: "clinic", version: 1, vocabulary: { catalog: { en: "Services", ar: "الخدمات" }, item: { en: "Service", ar: "خدمة" }, cart: { en: "Booking", ar: "الحجز" } },
    sections: { profile: true, catalog: false, cart: false }, fulfilmentModes: [], fieldSuggestions: [] },
  office: { id: "office", version: 1, vocabulary: { catalog: { en: "Services", ar: "الخدمات" }, item: { en: "Service", ar: "خدمة" }, cart: { en: "Inquiry", ar: "استفسار" } },
    sections: { profile: true, catalog: false, cart: false }, fulfilmentModes: [], fieldSuggestions: [] },
};

/**
 * The tier a new business of this type starts on in the staff form: the lowest tier with everything its page shows
 * (tier 1 for a type with no catalog and no cart, else the tier the catalog and cart come with). Staff can still pick another.
 */
export function suggestedPlanTier(preset: Pick<BusinessTypePreset, "sections">): PlanTier {
  const tier = preset.sections.catalog || preset.sections.cart ? Math.max(featureMinimumTier("catalog"), featureMinimumTier("cart")) : 1;
  return `T${tier}` as PlanTier;
}

export function listBusinessTypePresets(): Array<BusinessTypePreset & { suggestedPlanTier: PlanTier }> {
  return Object.values(presetRegistry).map((preset) => ({ ...structuredClone(preset), suggestedPlanTier: suggestedPlanTier(preset) }));
}

/** A page with no business type (created before the type existed, or without one) offers every order type. */
export function getBusinessTypePreset(id: string | null | undefined): BusinessTypePreset {
  if (id === null || id === undefined) return { ...structuredClone(presetRegistry.general), fulfilmentModes: ["dine_in", "pickup", "delivery"] };
  return structuredClone(presetRegistry[isPresetId(id) ? id : "general"]);
}

/**
 * Whether a page takes table orders (the waiter scan page, waiter tables, waiter sections, the table count). A "general"
 * page (every page made before business types, and any made without one) keeps them as it always had, whatever its order
 * types; any other type has them only while on-site is one of its order types, so a pharmacy, supermarket, clothing shop,
 * salon or a restaurant that switched on-site off has none (owner, Dec 17 2026). No type (the demo fixture) keeps them.
 */
export function takesTableOrders(presetId: string | null | undefined, offersOnsite: boolean): boolean {
  return presetId === null || presetId === undefined || presetId === "general" || offersOnsite;
}

/** Validates a business type chosen at page creation; null or undefined stays unset (all order types). */
export function parseBusinessTypePresetId(value: unknown): BusinessTypePresetId | null {
  if (value === undefined || value === null) return null;
  if (!isPresetId(value)) throw new DomainError("invalid_business_type_preset", 400);
  return value;
}

/**
 * The page's business type and colours. On a non-classic guest page template (brand.siteTemplateId) the template's main and
 * accent colours are the palette, so the loyalty card and the Wi-Fi QR follow it, and `siteTemplate` names it; the stored
 * palette is not applied then. Classic (null) leaves the presentation exactly as before templates.
 */
export async function resolveProfilePresentation(db: D1Database, page: { businessTypePresetId?: string | null; orderModes?: unknown },
  brand: { paletteId?: string | null; siteTemplateId?: string | null }) {
  return presentationOf(page, brand, await classicPaletteColors(db, brand));
}

/** The palette's colours for the classic style; null for another style, whose own colours are used (no read). */
export async function classicPaletteColors(db: D1Database, brand: { paletteId?: string | null; siteTemplateId?: string | null }) {
  return siteTemplate(brand.siteTemplateId).id !== "classic" ? null : resolvePaletteColors(db, brand.paletteId);
}

/** The page's presentation from what is already known: the business type, its order types, the brand's style and, for the classic style, the
 *  palette's colours (null for another style, whose own colours are used). Pure, so the owner app's in-browser preview shares it. */
export function presentationOf(page: { businessTypePresetId?: string | null; orderModes?: unknown }, brand: { siteTemplateId?: string | null },
  classicPalette: { primary: string; secondary: string } | null) {
  const template = siteTemplate(brand.siteTemplateId);
  const palette = template.id !== "classic" || !classicPalette ? { primary: template.colors.main, secondary: template.colors.accent } : classicPalette;
  const preset = getBusinessTypePreset(page.businessTypePresetId);
  const offered = effectiveOrderModes(preset, page.orderModes);
  return { preset: { ...preset, fulfilmentModes: preset.fulfilmentModes.filter((mode) => offered.includes(orderModeByFulfilment[mode])) },
    palette: { primary: palette.primary, secondary: palette.secondary },
    ...(template.id !== "classic" ? { siteTemplate: template.id } : {}) };
}

export async function assignPageBusinessTypePreset(db: D1Database, input: {
  businessId: string; pageId: string; presetId: string; expectedRevision: number; actorId: string;
}): Promise<{ pageId: string; businessId: string; businessTypePresetId: BusinessTypePresetId; draftRevision: number }> {
  if (!isPresetId(input.presetId)) throw new DomainError("invalid_business_type_preset", 400);
  if (!Number.isInteger(input.expectedRevision) || input.expectedRevision < 1) throw new DomainError("invalid_revision", 400);
  const nextRevision = input.expectedRevision + 1;
  const now = new Date().toISOString();
  const writes = await db.batch([
    db.prepare(`UPDATE business_pages SET business_type_preset_id=?,draft_revision=draft_revision+1,updated_at=?
      WHERE id=? AND business_id=? AND draft_revision=? AND deleted_at IS NULL`)
      .bind(input.presetId, now, input.pageId, input.businessId, input.expectedRevision),
    db.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      SELECT ?,?,'staff.page_preset.assign',?,'business_page',?,'succeeded',?,? WHERE changes()=1`)
      .bind(crypto.randomUUID(), input.actorId, input.businessId, input.pageId,
        JSON.stringify({ presetId: input.presetId, draftRevision: nextRevision }), now),
  ]);
  if (writes.some((write) => !write.success)) throw new DomainError("page_preset_assignment_failed", 503);
  if (writes[0]?.meta.changes !== 1) {
    const page = await db.prepare("SELECT draft_revision FROM business_pages WHERE id=? AND business_id=? AND deleted_at IS NULL")
      .bind(input.pageId, input.businessId).first<{ draft_revision: number }>();
    if (!page) throw new DomainError("page_not_found", 404);
    throw new DomainError("revision_conflict", 409);
  }
  if (writes[1]?.meta.changes !== 1) throw new DomainError("page_preset_audit_failed", 503);
  return { pageId: input.pageId, businessId: input.businessId, businessTypePresetId: input.presetId as BusinessTypePresetId,
    draftRevision: nextRevision };
}

function isPresetId(value: unknown): value is BusinessTypePresetId {
  return typeof value === "string" && Object.hasOwn(presetRegistry, value);
}

// Owner-selected order types (on-site, pickup, delivery) stored as `orderModes` on the profile-view draft.
export const orderModeIds = ["onsite", "pickup", "delivery"] as const;
export type OrderModeId = (typeof orderModeIds)[number];

// Preset fulfilment names differ from the order-charge keys the owner UI uses; onsite is the preset dine_in.
const orderModeByFulfilment: Readonly<Record<BusinessTypePreset["fulfilmentModes"][number], OrderModeId>> = {
  dine_in: "onsite", pickup: "pickup", delivery: "delivery",
};

export function presetOrderModes(preset: Pick<BusinessTypePreset, "fulfilmentModes">): OrderModeId[] {
  return preset.fulfilmentModes.map((mode) => orderModeByFulfilment[mode]);
}

/** Validates an owner selection: a non-empty, duplicate-free subset of the preset. Returns it in preset order. */
export function validateOrderModes(value: unknown, preset: Pick<BusinessTypePreset, "fulfilmentModes">): OrderModeId[] {
  const allowed = presetOrderModes(preset);
  if (allowed.length === 0) throw new DomainError("order_modes_unavailable", 422);
  if (!Array.isArray(value) || value.length < 1) throw new DomainError("invalid_order_modes", 422);
  const selected = new Set(value);
  if (selected.size !== value.length || value.some((mode) => !allowed.includes(mode as OrderModeId))) {
    throw new DomainError("invalid_order_modes", 422);
  }
  return allowed.filter((mode) => selected.has(mode));
}

/**
 * Order modes a page offers: the stored selection intersected with the preset, or the full preset when none is stored.
 * A selection left with nothing in common with its preset (the type changed, or a preset narrowed, such as pharmacy to
 * delivery only) offers the full preset, so the cart never opens with no way to receive the order.
 */
export function effectiveOrderModes(preset: Pick<BusinessTypePreset, "fulfilmentModes">, stored: unknown): OrderModeId[] {
  const allowed = presetOrderModes(preset);
  if (!Array.isArray(stored)) return allowed;
  const kept = allowed.filter((mode) => stored.includes(mode));
  return kept.length ? kept : allowed;
}

