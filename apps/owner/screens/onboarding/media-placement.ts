// Owns placing the owner's photos on the page for the media step: the AI matches each photo to a saved item or service card
// (for items, only the items of the one section the owner is filling: fewer choices for the decision model, better accuracy, lower cost),
// in batches of 20, then each matched photo is prepared and uploaded in the browser (upload-photo.ts) and attached; gallery photos are added as they are.
// Excludes the step layout (steps/media.tsx) and the catalog importer. Reuses the live editor's catalog load/save and photo attach rules.
import { attachPhotoAssets } from "@/apps/owner/screens/live-editor/editors/catalog-import";
import { loadCatalog, saveCatalog } from "@/apps/owner/screens/live-editor/editors/catalog-api";
import type { EditorContext } from "@/apps/owner/screens/live-editor/editors/photo-picker";
import type { GalleryImage, ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { matchPhotos, readingImage, type PhotoTarget } from "./api";
import { profileImageOf, uploadSlotPhoto } from "./upload-photo";

export type PendingPhoto = { file: File; candidates: Array<{ id: string; title: string }> };
export type Placement = { placed: number; unusable: number; pending: PendingPhoto[]; model: ProfileModel };

/** The model after attaching one uploaded photo to a services card. */
function withServicePhoto(model: ProfileModel, serviceId: string, image: GalleryImage): ProfileModel {
  return { ...model, services: model.services.map((service) => (service.id === serviceId ? { ...service, image } : service)) };
}

async function attachToCatalog(ctx: EditorContext, uploads: Array<{ productId: string; assetId: string }>): Promise<void> {
  if (!uploads.length) return;
  const catalog = await loadCatalog(ctx);
  await saveCatalog(ctx, catalog, { categories: catalog.categories, products: attachPhotoAssets(catalog.products, uploads) });
}

/** Uploads one file to the item or service it was matched with and returns the changed model (catalog items save themselves). */
export async function attachMatched(ctx: EditorContext, target: "catalog" | "services", file: File, itemId: string, model: ProfileModel): Promise<ProfileModel> {
  if (target === "catalog") {
    const asset = await uploadSlotPhoto(ctx.businessId, ctx.pageId, file, "catalog");
    await attachToCatalog(ctx, [{ productId: itemId, assetId: asset.id }]);
    return model;
  }
  const asset = await uploadSlotPhoto(ctx.businessId, ctx.pageId, file, "service");
  const title = model.services.find((service) => service.id === itemId)?.title ?? "";
  return withServicePhoto(model, itemId, profileImageOf(asset, title));
}

/** The route matches at most this many photos per call (`PHOTOS_PER_BATCH`, onboarding/product-photos.ts). */
const MATCH_BATCH = 20;
export type PlaceOptions = { categoryId?: string | undefined; onProgress?: ((done: number, total: number) => void) | undefined; /** Item names by id, to offer an automatic match as a pick when its upload fails. */ titles?: ReadonlyMap<string, string> | undefined };

/** Matches `files` to the page's items (of one section when `categoryId` is given) or services, one batch of 20 at a time, and places the automatic matches;
 *  the rest, suggestions included, wait for the owner's pick with the suggested item first. Each batch's photos are prepared and uploaded, then attached with one catalog save. */
export async function placeMatched(ctx: EditorContext, target: "catalog" | "services", files: File[], model: ProfileModel, options: PlaceOptions = {}): Promise<Placement> {
  const photoTarget: PhotoTarget = target === "catalog" ? { kind: "catalog", ...(options.categoryId ? { categoryId: options.categoryId } : {}) } : { kind: "services" };
  let next = model;
  let placed = 0;
  let unusable = 0;
  const pending: PendingPhoto[] = [];
  for (let start = 0; start < files.length; start += MATCH_BATCH) {
    const chunk = files.slice(start, start + MATCH_BATCH);
    const images = await Promise.all(chunk.map((file, index) => readingImage(file, start + index)));
    const matches = await matchPhotos(ctx.businessId, ctx.pageId, images, photoTarget);
    const uploads: Array<{ productId: string; assetId: string; file: File; candidates: PendingPhoto["candidates"] }> = [];
    for (const [index, image] of images.entries()) {
      const file = chunk[index]!;
      const match = matches.find((entry) => entry.imageId === image.id);
      if (!match || match.status !== "ok") { unusable += 1; continue; }
      if (match.match !== "auto" || !match.itemId) { pending.push({ file, candidates: choicesOf(match, options.titles) }); continue; }
      try {
        if (target === "catalog") uploads.push({ productId: match.itemId, assetId: (await uploadSlotPhoto(ctx.businessId, ctx.pageId, file, "catalog")).id, file, candidates: choicesOf(match, options.titles) });
        else { next = await attachMatched(ctx, target, file, match.itemId, next); placed += 1; }
      } catch { pending.push({ file, candidates: choicesOf(match, options.titles) }); }
    }
    try { await attachToCatalog(ctx, uploads); placed += uploads.length; } catch { pending.push(...uploads.map(({ file, candidates }) => ({ file, candidates }))); }
    options.onProgress?.(Math.min(start + chunk.length, files.length), files.length);
  }
  return { placed, unusable, pending, model: next };
}

/** The picks for a photo the AI did not place: the matched or suggested item first, then the other candidates. */
function choicesOf(match: { itemId?: string | undefined; candidates: PendingPhoto["candidates"] }, titles: ReadonlyMap<string, string> | undefined): PendingPhoto["candidates"] {
  const own = match.itemId && !match.candidates.some((candidate) => candidate.id === match.itemId) && titles?.has(match.itemId) ? [{ id: match.itemId, title: titles.get(match.itemId)! }] : [];
  return [...own, ...match.candidates].sort((a, b) => Number(b.id === match.itemId) - Number(a.id === match.itemId));
}

/** Adds each file to the gallery; resolves to the model with the ones that uploaded and how many did. */
export async function addGallery(ctx: EditorContext, files: File[], model: ProfileModel): Promise<{ model: ProfileModel; added: number }> {
  const added: GalleryImage[] = [];
  for (const file of files) {
    try { added.push(profileImageOf(await uploadSlotPhoto(ctx.businessId, ctx.pageId, file, "gallery"), "")); } catch { /* the count shows what landed */ }
  }
  return { model: { ...model, gallery: [...model.gallery, ...added] }, added: added.length };
}
