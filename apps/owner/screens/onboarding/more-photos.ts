// Owns putting a matched photo on a menu item (owner request 2026-12-21): an item with no photo takes it as its own photo; an item that already has one keeps it and takes
// the new one as a more photo (`details.photos`, no cap of two: at most the safety ceiling MORE_PHOTOS), shown in the guest item window's swipe carousel. Automatic matches that find no room are handed back
// (`overflow`) for the owner to pick; an owner's own "add" on a full item replaces its last more photo. Pure. Excludes matching (the Worker) and uploading (upload-photo.ts).
import type { CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";

/** The catalog's safety ceiling of more photos per item (the Worker's MORE_PRODUCT_PHOTOS); in practice an item takes every photo matched to it. */
import { MORE_PRODUCT_PHOTOS } from "@/workers/phase1-foundation/src/domain/catalog-limits";
export const MORE_PHOTOS = MORE_PRODUCT_PHOTOS;

/** `choice`: for an item with a flavour or colour choice, the choice the photo shows (the Worker's decided flavour): the photo goes on that choice too, when it has none. */
export type PhotoAttach = { productId: string; assetId: string; choice?: number | undefined; /** The owner chose this photo over the one the choice already had (the one-tap check). */ replace?: boolean | undefined };

/** The product with the photo on its flavour choice `choice` (the group a merged family's flavours are in), unless that choice already has one and the
 *  owner did not choose this photo over it (`replace`); the old photo stays on the item either way. */
export function withChoicePhoto(product: CatalogProduct, choice: number | undefined, assetId: string, replace = false): CatalogProduct {
  // a product read without its options (an older draft) has no flavour to tag
  if (choice === undefined || !Array.isArray(product.options)) return product;
  return { ...product, options: product.options.map((group) => {
    if (group.id !== "flavour" || !group.values[choice]) return group;
    const value = group.values[choice]!;
    if (typeof value === "object" && "label" in value && value.imageAssetId && !replace) return group;
    const label = typeof value === "object" && "label" in value ? value : { label: value };
    return { ...group, values: group.values.map((entry, index) => index === choice ? { ...label, imageAssetId: assetId } : entry) };
  }) };
}

const photosOf = (product: CatalogProduct) => product.details?.photos ?? [];
const has = (product: CatalogProduct, assetId: string) => product.imageAssetId === assetId || photosOf(product).some((photo) => photo.imageAssetId === assetId);

/** The products with each upload placed in order (own photo first, then more photos); `overflow`: the uploads that found no room. `replaceLast`: an owner's explicit add, which never overflows. */
export function attachWithMore(products: readonly CatalogProduct[], uploads: readonly PhotoAttach[], replaceLast = false): { products: CatalogProduct[]; overflow: PhotoAttach[] } {
  const next = new Map(products.map((product) => [product.id, product]));
  const overflow: PhotoAttach[] = [];
  for (const upload of uploads) {
    const product = next.get(upload.productId);
    if (!product) { overflow.push(upload); continue; }
    if (has(product, upload.assetId)) continue;
    const tagged = withChoicePhoto(product, upload.choice, upload.assetId, upload.replace);
    if (!tagged.imageAssetId) { next.set(product.id, { ...tagged, imageAssetId: upload.assetId }); continue; }
    const photos = photosOf(product);
    if (photos.length >= MORE_PHOTOS && !replaceLast) { overflow.push(upload); continue; }
    const kept = photos.length >= MORE_PHOTOS ? photos.slice(0, MORE_PHOTOS - 1) : photos;
    next.set(product.id, { ...tagged, details: { ...tagged.details, photos: [...kept, { imageAssetId: upload.assetId }] } });
  }
  return { products: products.map((product) => next.get(product.id)!), overflow };
}

/** The products with `assetId` taken off `productId` (its own photo, or one of its more photos; a more photo then moves up to be its own photo). */
export function detachPhoto(products: readonly CatalogProduct[], productId: string, assetId: string): CatalogProduct[] {
  return products.map((product) => {
    if (product.id !== productId) return product;
    const photos = photosOf(product).filter((photo) => photo.imageAssetId !== assetId);
    const own = product.imageAssetId === assetId ? photos.shift()?.imageAssetId ?? null : product.imageAssetId ?? null;
    const details = { ...product.details };
    if (photos.length) details.photos = photos; else delete details.photos;
    return { ...product, imageAssetId: own, details };
  });
}
