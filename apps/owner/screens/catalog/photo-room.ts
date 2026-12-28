// Owns the Products screen's early word about the plan's photo limit: which of the page's photos count (all of the menu's,
// the page draft's and its offers', but not the logo, cover or footer logo; domain/entitlements.ts), worked out from what
// the screen already holds, so a photo too many is refused as it is added and not at Save. The Worker still decides.
import { UNCOUNTED_IMAGE_KEYS } from "@/workers/phase1-foundation/src/domain/entitlements";
import type { CatalogCategory, CatalogProduct } from "./catalog-model";

/** Every use of a photo in the menu: a photo used twice is listed twice, so taking one use away does not free it. */
export function menuPhotos(categories: readonly CatalogCategory[], products: readonly CatalogProduct[]): string[] {
  return [
    ...categories.map((category) => category.imageAssetId),
    ...products.flatMap((product) => [product.imageAssetId, ...(product.details?.photos ?? []).map((photo) => photo.imageAssetId),
      ...product.options.flatMap((group) => group.values.map((choice) => typeof choice === "object" && "imageAssetId" in choice ? choice.imageAssetId : undefined))]),
  ].filter((id): id is string => Boolean(id));
}

/** The photos named under `keys` anywhere inside a value, with the path to each. */
function named(value: unknown, keys: readonly string[], path = "root"): Array<{ id: string; path: string }> {
  if (Array.isArray(value)) return value.flatMap((entry, index) => named(entry, keys, `${path}.${index}`));
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, entry]) => keys.includes(key) && typeof entry === "string" && entry ? [{ id: entry, path }] : named(entry, keys, `${path}.${key}`));
}

/** The counted photos of the page draft's sections. */
export function sectionPhotos(sections: ReadonlyArray<{ kind?: string | undefined; content?: unknown }>): string[] {
  const uncounted: readonly string[] = UNCOUNTED_IMAGE_KEYS;
  return sections.flatMap((section) => named(section.content, ["mediaAssetId"])
    .filter((photo) => !uncounted.includes(`section:${section.kind}:${photo.path}`)).map((photo) => photo.id));
}

/** The photos of an offer's own window. */
export const offerPhotos = (draft: unknown): string[] => named(draft, ["imageAssetId", "mediaAssetId"]).map((photo) => photo.id);

/**
 * Whether putting `next` (null: a new upload) where `current` is now would be refused at Save. `shown` and `stored` are
 * the page's counted photo uses, on screen and as saved. As in the Worker, a page already over its limit may swap a
 * photo but not gain one.
 */
export function photoOverLimit({ limit, shown, stored }: { limit: number; shown: readonly string[]; stored: readonly string[] }, current: string | null, next: string | null): boolean {
  const uses = new Map<string, number>();
  for (const id of shown) uses.set(id, (uses.get(id) ?? 0) + 1);
  let after = uses.size;
  if (current && current !== next && uses.get(current) === 1) after -= 1;
  if (next === null || !uses.has(next)) after += 1;
  return after > limit && after > new Set(stored).size;
}
