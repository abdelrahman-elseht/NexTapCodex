// Owns the product tag choices the owner taps: the suggested keyword list (EN and AR), tap-to-toggle selection kept in tap order, custom tag validation, and the stored details.tags shape.
// Excludes rendering (product-tags-picker.tsx), saving (catalog-api.ts), and the server's own checks (workers/phase1-foundation/src/domain/catalog-validation.ts validateDetails).
import type { CatalogDetails } from "@/apps/owner/screens/catalog/catalog-model";
import type { Locale } from "../copy";

/** Same limits the worker enforces on details.tags: at most 6 tags, each at most 40 characters per language. */
export const PRODUCT_TAG_LIMIT = 6;
export const PRODUCT_TAG_MAX_LENGTH = 40;

/** A stored tag. Both languages are always present; Arabic falls back to English when the owner leaves it empty. */
export type ProductTag = { en: string; ar: string };

/** The one list of suggested tags. Tags are compared by English text, so a suggestion and a saved tag with the same English match. */
export const PRODUCT_TAG_SUGGESTIONS: ReadonlyArray<ProductTag & { id: string }> = [
  { id: "vegan", en: "Vegan", ar: "نباتي صرف" },
  { id: "vegetarian", en: "Vegetarian", ar: "نباتي" },
  { id: "spicy", en: "Spicy", ar: "حار" },
  { id: "gluten-free", en: "Gluten-free", ar: "خالٍ من الغلوتين" },
  { id: "contains-nuts", en: "Contains nuts", ar: "يحتوي على مكسرات" },
  { id: "contains-caffeine", en: "Contains caffeine", ar: "يحتوي على كافيين" },
  { id: "dairy-free", en: "Dairy-free", ar: "خالٍ من الألبان" },
  { id: "new", en: "New", ar: "جديد" },
  { id: "best-seller", en: "Best seller", ar: "الأكثر مبيعًا" },
  { id: "halal", en: "Halal", ar: "حلال" },
];

export type ProductTagProblem = "empty" | "too_long" | "duplicate" | "suggested" | "limit";

const keyOf = (tag: Pick<ProductTag, "en">): string => tag.en.trim().toLowerCase();

/** Reads the saved tags in editor shape. A tag saved in one language only gets the other language from its fallback. */
export function productTagsFrom(details: CatalogDetails | undefined): ProductTag[] {
  return (details?.tags ?? []).flatMap((tag) => {
    const en = tag.en?.trim() || tag.ar?.trim() || "";
    const ar = tag.ar?.trim() || en;
    return en ? [{ en, ar }] : [];
  });
}

export function productTagLabel(tag: ProductTag, locale: Locale): string {
  return tag[locale];
}

export function isProductTagSelected(tags: readonly ProductTag[], tag: Pick<ProductTag, "en">): boolean {
  return tags.some((entry) => keyOf(entry) === keyOf(tag));
}

/** Tap to add or remove. A new tag goes to the end, so the list keeps the order the owner tapped. Adding past the limit returns the list unchanged. */
export function toggleProductTag(tags: readonly ProductTag[], tag: ProductTag): ProductTag[] {
  if (isProductTagSelected(tags, tag)) return tags.filter((entry) => keyOf(entry) !== keyOf(tag));
  return tags.length < PRODUCT_TAG_LIMIT ? [...tags, { en: tag.en, ar: tag.ar }] : [...tags];
}

/** Why a typed custom tag cannot be added, or null when it can. Checks run in the order the owner sees them. */
export function customProductTagProblem(tags: readonly ProductTag[], en: string, ar: string): ProductTagProblem | null {
  const english = en.trim();
  if (!english) return "empty";
  if (english.length > PRODUCT_TAG_MAX_LENGTH || ar.trim().length > PRODUCT_TAG_MAX_LENGTH) return "too_long";
  if (PRODUCT_TAG_SUGGESTIONS.some((suggestion) => keyOf(suggestion) === english.toLowerCase())) return "suggested";
  if (isProductTagSelected(tags, { en: english })) return "duplicate";
  if (tags.length >= PRODUCT_TAG_LIMIT) return "limit";
  return null;
}

/** Appends a typed tag after the validity check; Arabic is the typed text or the English text. Invalid input returns the list unchanged. */
export function addCustomProductTag(tags: readonly ProductTag[], en: string, ar: string): ProductTag[] {
  if (customProductTagProblem(tags, en, ar) !== null) return [...tags];
  const english = en.trim();
  return [...tags, { en: english, ar: ar.trim() || english }];
}

/** Writes the tags into a product's details, keeping facts and includes. Empty details ({}) are valid and stored as they are. */
export function withProductTags(details: CatalogDetails | undefined, tags: readonly ProductTag[]): CatalogDetails {
  const next: CatalogDetails = { ...(details ?? {}) };
  if (tags.length) next.tags = tags.map(({ en, ar }) => ({ en, ar }));
  else delete next.tags;
  return next;
}
