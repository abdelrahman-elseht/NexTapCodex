// Owns placing the owner's photos on the page for the media step: the AI matches each photo to a saved item or service card,
// then each matched photo is prepared and uploaded in the browser (upload-photo.ts) and attached; gallery photos are added as they are.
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

/** Matches `files` to the page's items or services and places the sure matches; the rest wait for the owner's pick. */
export async function placeMatched(ctx: EditorContext, target: "catalog" | "services", files: File[], model: ProfileModel): Promise<Placement> {
  const images = await Promise.all(files.map((file, index) => readingImage(file, index)));
  const matches = await matchPhotos(ctx.businessId, ctx.pageId, images, { kind: target } as PhotoTarget);
  let next = model;
  let placed = 0;
  let unusable = 0;
  const pending: PendingPhoto[] = [];
  for (const [index, image] of images.entries()) {
    const file = files[index]!;
    const match = matches.find((entry) => entry.imageId === image.id);
    if (!match || match.status !== "ok") { unusable += 1; continue; }
    if (match.itemId && match.match !== "none") {
      try { next = await attachMatched(ctx, target, file, match.itemId, next); placed += 1; } catch { pending.push({ file, candidates: match.candidates }); }
    } else pending.push({ file, candidates: match.candidates });
  }
  return { placed, unusable, pending, model: next };
}

/** Adds each file to the gallery; resolves to the model with the ones that uploaded and how many did. */
export async function addGallery(ctx: EditorContext, files: File[], model: ProfileModel): Promise<{ model: ProfileModel; added: number }> {
  const added: GalleryImage[] = [];
  for (const file of files) {
    try { added.push(profileImageOf(await uploadSlotPhoto(ctx.businessId, ctx.pageId, file, "gallery"), "")); } catch { /* the count shows what landed */ }
  }
  return { model: { ...model, gallery: [...model.gallery, ...added] }, added: added.length };
}
