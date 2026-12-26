// Owns the photos of one product besides its own: the more photos of its item window (details.photos) and its choices'
// photos. Both count toward the plan's photo limit, so both can be removed here, with the same picker as the main photo.
import { arCount } from "@/apps/shared/plural";
import { PhotoPicker } from "../live-editor/editors/photo-picker";
import type { ProfileImage } from "../live-editor/profile-model";
import { choiceLabel, type CatalogProduct, type Locale, type OptionChoice, type PhotoTypes } from "./catalog-model";
import { nameOf } from "./product-row";

const text = (locale: Locale, en: string, ar: string) => locale === "en" ? en : ar;

/** `at`: its place in details.photos, or `group` and `at` for a choice's photo. */
export type MorePhoto = { id: string; group?: number; at: number; label: string };

export function morePhotos(product: CatalogProduct, products: CatalogProduct[], locale: Locale): MorePhoto[] {
  const extras = (product.details?.photos ?? []).map((photo, at): MorePhoto => (
    { id: photo.imageAssetId, at, label: text(locale, `Extra photo ${at + 1}`, `صورة إضافية ${at + 1}`) }));
  const choices = product.options.flatMap((option, group) => option.values.flatMap((choice, at): MorePhoto[] => {
    if (typeof choice !== "object" || !("imageAssetId" in choice) || !choice.imageAssetId) return [];
    const item = "productId" in choice ? products.find((entry) => entry.id === choice.productId) : undefined;
    const name = (item && nameOf(item, locale)) || choiceLabel(choice, locale);
    return [{ id: choice.imageAssetId, group, at, label: text(locale, `Photo of “${name}”`, `صورة «${name}»`) }];
  }));
  return [...extras, ...choices];
}

export const morePhotosCount = (locale: Locale, count: number) =>
  locale === "en" ? `${count} ${count === 1 ? "photo" : "photos"}` : arCount(count, ["صورة واحدة", "صورتين", "صور", "صورة"]);

/** The choice without its photo; one with nothing but its words is stored as the words. */
function withoutPhoto(choice: OptionChoice): OptionChoice {
  if (typeof choice !== "object" || !("label" in choice)) return choice;
  const rest = { ...choice };
  delete rest.imageAssetId;
  return Object.keys(rest).length === 1 ? rest.label : rest;
}

/** The product with `photo` taken off (`next` null) or replaced. A more photo already there is not added twice. */
export function withMorePhoto(product: CatalogProduct, photo: MorePhoto, next: ProfileImage | null): CatalogProduct {
  const id = next?.mediaAssetId;
  if (photo.group === undefined) {
    const photos = product.details?.photos ?? [];
    if (id && (id === product.imageAssetId || photos.some((entry) => entry.imageAssetId === id))) return product;
    const changed = photos.flatMap((entry, at) => at !== photo.at ? [entry]
      : id ? [{ imageAssetId: id }] : []);
    const details = { ...product.details };
    if (changed.length) details.photos = changed; else delete details.photos;
    return { ...product, details };
  }
  return { ...product, options: product.options.map((option, group) => group !== photo.group ? option : {
    ...option, values: option.values.map((choice, at) => at !== photo.at || typeof choice !== "object" || !("label" in choice) ? choice
      : id ? { ...choice, imageAssetId: id } : withoutPhoto(choice)),
  }) };
}

export function MorePhotos({ businessId, pageId, locale, product, photos, types, onChange }: {
  businessId: string; pageId: string; locale: Locale; product: CatalogProduct; photos: MorePhoto[]; types: PhotoTypes | undefined;
  onChange: (product: CatalogProduct) => void;
}) {
  return <div className="grid gap-3">
    <p className="text-xs text-muted-foreground">{text(locale, "Customers see these when they open the item.", "يراها العميل عندما يفتح المنتج.")}</p>
    {photos.map((photo) => {
      const type = types?.[photo.id];
      return <PhotoPicker key={`${photo.group ?? "more"}-${photo.at}`} ctx={{ businessId, pageId, locale }} slot="catalog" removable
        label={photo.label} alt={photo.label}
        image={{ src: "", alt: photo.label, mediaAssetId: photo.id, ...(type ? { mediaContentType: type } : {}) }}
        onChange={(next) => onChange(withMorePhoto(product, photo, next.mediaAssetId ? next : null))} />;
    })}
  </div>;
}
