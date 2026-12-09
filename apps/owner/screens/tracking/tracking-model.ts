// Owns the owner tracking option model: endpoint response types, selection counts and cap rules, grouping, and the save request shape.
// Excludes rendering (tracking/*.tsx) and transport (the analytics-tracking screen calls the owner API).
import type { Locale } from "../catalog/catalog-model";

export type LocalizedLabel = { en: string; ar: string };
export type TrackingGroupId = "contact" | "location" | "social" | "payments" | "page" | "products";

export type TrackingOption = {
  id: string;
  label: LocalizedLabel;
  selected: boolean;
  kind: "action" | "product";
  title?: LocalizedLabel;
  category?: LocalizedLabel;
  thumbnail?: { mediaAssetId: string; contentType: string } | null;
};

export type TrackingGroup = { id: TrackingGroupId; label: LocalizedLabel; options: TrackingOption[] };
export type TrackingOptions = { revision: number; cap: number; actions: string[]; productIds: string[]; groups: TrackingGroup[] };
export type TrackingSelection = { actions: string[]; productIds: string[] };

/** Display order of the groups; empty groups are hidden by the screen. */
export const GROUP_ORDER: TrackingGroupId[] = ["contact", "location", "social", "payments", "page", "products"];

export function selectionFrom(options: Pick<TrackingOptions, "actions" | "productIds">): TrackingSelection {
  return { actions: [...options.actions], productIds: [...options.productIds] };
}

export function trackingCount(selection: TrackingSelection): number {
  return selection.actions.length + selection.productIds.length;
}

export function trackingOptionDisabled(selected: number, cap: number, checked: boolean): boolean {
  return selected >= cap && !checked;
}

/** Products are saved in productIds; every other option is a profile action in actions. */
export function toggleOption(selection: TrackingSelection, option: TrackingOption, checked: boolean): TrackingSelection {
  const key = option.kind === "product" ? "productIds" : "actions";
  const current = selection[key].filter((id) => id !== option.id);
  return { ...selection, [key]: checked ? [...current, option.id] : current };
}

export function selectionChanged(a: TrackingSelection, b: TrackingSelection): boolean {
  return a.actions.join("|") !== b.actions.join("|") || a.productIds.join("|") !== b.productIds.join("|");
}

export function saveTrackingRequest<T>(put: (path: string, body: unknown) => Promise<T>, revision: number, selection: TrackingSelection) {
  return put("/tracking", { expectedRevision: revision, actions: selection.actions, productIds: selection.productIds });
}

export function labelFor(label: LocalizedLabel | undefined, locale: Locale): string {
  return label ? label[locale] : "";
}

/** Product options grouped under their category, filtered by a case-insensitive query on title or category. */
export function groupProducts(options: TrackingOption[], locale: Locale, query: string): Array<{ category: string; options: TrackingOption[] }> {
  const needle = query.trim().toLocaleLowerCase();
  const buckets = new Map<string, TrackingOption[]>();
  for (const option of options) {
    const title = labelFor(option.title ?? option.label, locale);
    const category = labelFor(option.category, locale);
    if (needle && !`${title} ${category}`.toLocaleLowerCase().includes(needle)) continue;
    const key = category;
    buckets.set(key, [...(buckets.get(key) ?? []), option]);
  }
  return [...buckets].map(([category, items]) => ({ category, options: items }));
}
