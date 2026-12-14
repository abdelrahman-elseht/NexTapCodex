// Owns the owner tracking option types: the names of a page's counted buttons and menu items (analytics pack, T3/T4).
// Excludes rendering and transport (analytics.tsx loads them; analytics-report.tsx turns them into names).
import type { Locale } from "../catalog/catalog-model";

export type LocalizedLabel = { en: string; ar: string };
export type TrackingGroupId = "contact" | "location" | "social" | "payments" | "page" | "products";

export type TrackingOption = {
  id: string;
  label: LocalizedLabel;
  kind: "action" | "product";
  title?: LocalizedLabel;
  category?: LocalizedLabel;
  thumbnail?: { mediaAssetId: string; contentType: string } | null;
};

export type TrackingGroup = { id: TrackingGroupId; label: LocalizedLabel; options: TrackingOption[] };
/** `enabled` is false when the business's tier has no analytics pack; `requiredTier` is the tier that has it. */
export type TrackingOptions = { enabled: boolean; requiredTier: number; groups: TrackingGroup[] };

export function labelFor(label: LocalizedLabel | undefined, locale: Locale): string {
  return label ? label[locale] : "";
}
