// Owns placing the owner's photos on the page for the media step: the AI matches each photo to a saved item or service card
// (for items, only the items of the one section the owner is filling: fewer choices for the decision model, better accuracy, lower cost),
// in batches of 20 (the Worker gives each item at most one photo of a batch), then the auto-matched photos are prepared in the browser and uploaded together (upload-photo.ts,
// several a request) and attached with one catalog save for the whole call; gallery photos are uploaded together too.
// Excludes the step layout (steps/media.tsx) and the catalog importer. Reuses the live editor's catalog load/save and photo attach rules.
import { loadCatalog, saveCatalog } from "@/apps/owner/screens/live-editor/editors/catalog-api";
import type { EditorContext } from "@/apps/owner/screens/live-editor/editors/photo-picker";
import type { GalleryImage, ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { matchPhotos, readingImage, SAME_PAIRS, samePhotos, type PhotoMatch, type PhotoTarget } from "./api";
import { prepareAhead, profileImageOf, uploadSlotPhoto, uploadSlotPhotos } from "./upload-photo";
import { attachWithMore, detachPhoto, withChoicePhoto, type PhotoAttach } from "./more-photos";

export type Candidate = { id: string; title: string };
export type PendingPhoto = { file: File; candidates: Candidate[]; group?: string; extraFor?: string };
/** Where a placed photo went, so the owner can change it: the item, the stored asset (catalog) or image (services card), and the look-alike items to offer. */
export type PlacedPhoto = { itemId: string; assetId?: string; image?: GalleryImage; alternatives: Candidate[]; /** Placed on an item with flavours whose flavour the Worker was not sure of: its likeliest one, offered in the flavour card. */ flavourGuess?: number };
/** What became of one photo. `placed`: attached. `pick`: the AI did not decide, the owner taps an item. `unusable`: the AI could not use it (blurry, not food, unsure). `failed`: a step broke for this photo alone
 *  (matching, compression or upload); sending it again is all it needs. Each photo has its own outcome, and one never changes another's. */
export type PhotoOutcome = { file: File; state: "unusable" | "failed" } | ({ file: File; state: "placed" } & PlacedPhoto) | { file: File; state: "pick"; candidates: PendingPhoto["candidates"]; /** The dish group the suggestion points into (the confirm screen lists by it). */ group?: string; /** The item that already has a photo, when this photo is only a suggested extra one for it. */ extraFor?: string; /** The model's pick, pre-selected in the one-tap check (never saved without the owner's Confirm). */ suggested?: string; /** The pick's likeliest flavour, pre-selected the same way. */ flavourGuess?: number };
export type Placement = { placed: number; unusable: number; failed: number; pending: PendingPhoto[]; outcomes: PhotoOutcome[]; model: ProfileModel };

/** The model after attaching one uploaded photo to a services card. */
function withServicePhoto(model: ProfileModel, serviceId: string, image: GalleryImage): ProfileModel {
  return { ...model, services: model.services.map((service) => (service.id === serviceId ? { ...service, image } : service)) };
}

/** Puts the uploads on their items with one save (more-photos.ts: an item that has a photo takes the new one as a more photo) and returns those that found no room. */
async function attachToCatalog(ctx: EditorContext, uploads: readonly PhotoAttach[], replaceLast = false, categoryId?: string): Promise<PhotoAttach[]> {
  if (!uploads.length) return [];
  const catalog = await loadCatalog(ctx);
  const placed = attachWithMore(catalog.products, uploads, replaceLast);
  // A section with no photo of its own takes the first photo that became one of its items' own photo, in the same save (owner request 2026-12-21);
  // the owner can change it on the section's row. The guest menu chip shows it.
  const cover = categoryId ? uploads.find((upload) => placed.products.some((product) => product.id === upload.productId && product.imageAssetId === upload.assetId)) : undefined;
  const categories = catalog.categories.map((category) => category.id === categoryId && !category.imageAssetId && cover ? { ...category, imageAssetId: cover.assetId } : category);
  if (placed.overflow.length < uploads.length) await saveCatalog(ctx, catalog, { categories, products: placed.products });
  return placed.overflow;
}

/** Sets a section's own photo (null: none, the menu then shows one of its items' photos); the owner's choice on the section's row. */
export async function saveSectionPhoto(ctx: EditorContext, categoryId: string, assetId: string | null): Promise<void> {
  const catalog = await loadCatalog(ctx);
  await saveCatalog(ctx, catalog, { categories: catalog.categories.map((category) => category.id === categoryId ? { ...category, imageAssetId: assetId } : category), products: catalog.products });
}

/** Uploads one file to the item or service it was matched with and returns the changed model (catalog items save themselves). */
export async function attachMatched(ctx: EditorContext, target: "catalog" | "services", file: File, itemId: string, model: ProfileModel, choice?: number, replace = false): Promise<ProfileModel> {
  if (target === "catalog") {
    const asset = await uploadSlotPhoto(ctx.businessId, ctx.pageId, file, "catalog");
    // the owner's own add: an item with a photo takes it as a more photo; a full item's last more photo is replaced; a flavour the owner confirmed gets the photo too
    // (over the flavour's own photo only when the owner chose it, `replace`)
    await attachToCatalog(ctx, [{ productId: itemId, assetId: asset.id, ...(choice !== undefined ? { choice } : {}), ...(replace ? { replace } : {}) }], true);
    return model;
  }
  const asset = await uploadSlotPhoto(ctx.businessId, ctx.pageId, file, "service");
  const title = model.services.find((service) => service.id === itemId)?.title ?? "";
  return withServicePhoto(model, itemId, profileImageOf(asset, title));
}

/** The route matches at most this many photos per call (`PHOTOS_PER_BATCH`, onboarding/product-photos.ts). */
const MATCH_BATCH = 20;
export type PlaceOptions = { categoryId?: string | undefined; /** Items of that section these photos are expected to show, tried first. */ itemIds?: string[] | undefined; onProgress?: ((done: number, total: number) => void) | undefined; /** Item names by id, to offer an automatic match as a pick when its upload fails. */ titles?: ReadonlyMap<string, string> | undefined };

/** One call's matches. A call that fails as a whole is asked again photo by photo, so a bad photo (or a flaky moment) fails only itself. */
async function matchBatch(ctx: EditorContext, images: ReadingImageLike[], target: PhotoTarget, earlier: readonly string[]): Promise<Array<PhotoMatch | undefined>> {
  try {
    const matches = await matchPhotos(ctx.businessId, ctx.pageId, images, target, earlier);
    return images.map((image) => matches.find((entry) => entry.imageId === image.id));
  } catch {
    if (images.length === 1) return [undefined];
    return Promise.all(images.map(async (image) => (await matchPhotos(ctx.businessId, ctx.pageId, [image], target, earlier).catch(() => [])).find((entry) => entry.imageId === image.id)));
  }
}

type Confirm = { file: File; image: ReadingImageLike; itemId: string; main: ReadingImageLike; drink: boolean; choice?: number | undefined; alternatives: Candidate[]; candidates: Candidate[] };
/** The more photos for items placed in an earlier batch of this call, each against that item's own photo (one call per SAME_PAIRS); a call that fails confirms none. */
async function confirmMore(ctx: EditorContext, list: Confirm[]): Promise<boolean[]> {
  const answers: boolean[] = [];
  for (let start = 0; start < list.length; start += SAME_PAIRS) {
    const part = list.slice(start, start + SAME_PAIRS);
    answers.push(...await samePhotos(ctx.businessId, ctx.pageId, part.map((entry) => ({ main: entry.main, extra: entry.image, drink: entry.drink }))).catch(() => part.map(() => false)));
  }
  return answers;
}
type ReadingImageLike = Awaited<ReturnType<typeof readingImage>>;

/** Matches `files` to the page's items (of one section when `categoryId` is given) or services, one batch of 20 at a time, and places the automatic matches (uploaded together, attached with one catalog save for the call);
 *  the rest, suggestions included, wait for the owner's pick with the suggested item first. Each photo is prepared and uploaded on its own and every photo gets its own outcome:
 *  a photo that fails (opening, matching, compressing, uploading) is a `failed` outcome and never rejects the call or touches the others. The batch's matched photos are then attached with one catalog save (that save failing fails those photos). */
export async function placeMatched(ctx: EditorContext, target: "catalog" | "services", files: File[], model: ProfileModel, options: PlaceOptions = {}): Promise<Placement> {
  const photoTarget: PhotoTarget = target === "catalog" ? { kind: "catalog", ...(options.categoryId ? { categoryId: options.categoryId } : {}), ...(options.categoryId && options.itemIds ? { itemIds: options.itemIds } : {}) } : { kind: "services" };
  let next = model;
  const outcomes: PhotoOutcome[] = [];
  // every auto-matched catalog photo of this call, attached with one catalog save at the end
  const uploads: Array<{ productId: string; assetId: string; file: File; alternatives: Candidate[]; choice?: number | undefined; guess?: number | undefined }> = [];
  // each item's own photo from an earlier batch of this call (reading copy), and the more photos the Worker asks to check against it
  const mains = new Map<string, ReadingImageLike>();
  const toConfirm: Confirm[] = [];
  for (let start = 0; start < files.length; start += MATCH_BATCH) {
    const chunk = files.slice(start, start + MATCH_BATCH);
    const opened = await Promise.all(chunk.map((file, index) => readingImage(file, start + index).then((image) => ({ file, image }), () => ({ file, image: null }))));
    for (const entry of opened) if (!entry.image) outcomes.push({ file: entry.file, state: "unusable" });
    const readable = opened.flatMap((entry) => entry.image ? [{ file: entry.file, image: entry.image }] : []);
    // every photo is saved through the browser's encoder whatever the AI answers (placed now, or picked in the check): it is prepared, one at a time, while
    // the matching waits on the network, so neither the placement's upload nor the owner's first Confirm waits for it (browser check 2026-12-22: 54 s)
    for (const entry of readable) void prepareAhead(entry.file, target === "catalog" ? "catalog" : "service");
    const matches = readable.length ? await matchBatch(ctx, readable.map((entry) => entry.image), photoTarget, target === "catalog" ? [...mains.keys()] : []) : [];
    const toUpload: Array<{ file: File; productId: string; alternatives: Candidate[]; choice?: number | undefined; guess?: number | undefined }> = [];
    for (const [index, { file, image }] of readable.entries()) {
      const match = matches[index];
      if (!match) { outcomes.push({ file, state: "failed" }); continue; }
      if (match.status !== "ok") { outcomes.push({ file, state: match.status === "unsure" ? "failed" : "unusable" }); continue; }
      const main = match.confirm && match.itemId ? mains.get(match.itemId) : undefined;
      if (main && match.itemId) { toConfirm.push({ file, image, itemId: match.itemId, main, drink: match.kind === "drink", choice: match.choice, alternatives: match.candidates.filter((candidate) => candidate.id !== match.itemId), candidates: choicesOf(match, options.titles) }); continue; }
      if (match.match !== "auto" || !match.itemId) { outcomes.push({ file, state: "pick", candidates: choicesOf(match, options.titles), ...(match.match === "suggested" && match.itemId ? { suggested: match.itemId } : {}), ...(match.flavourGuess !== undefined ? { flavourGuess: match.flavourGuess } : {}), ...(match.group ? { group: match.group } : {}), ...(match.reason === "extra_photo" && match.itemId ? { extraFor: match.itemId } : {}) }); continue; }
      const alternatives = match.candidates.filter((candidate) => candidate.id !== match.itemId);
      if (target === "catalog") { toUpload.push({ file, productId: match.itemId, alternatives, choice: match.choice, guess: match.choice === undefined ? match.flavourGuess : undefined }); if (!mains.has(match.itemId)) mains.set(match.itemId, image); continue; }
      try {
        next = await attachMatched(ctx, target, file, match.itemId, next);
        const image = next.services.find((service) => service.id === match.itemId)?.image;
        outcomes.push({ file, state: "placed", itemId: match.itemId, alternatives, ...(image ? { image } : {}) });
      } catch { outcomes.push({ file, state: "failed" }); }
    }
    // this batch's matched photos go up together (a few per request); a photo whose upload failed fails alone
    const stored = await uploadSlotPhotos(ctx.businessId, ctx.pageId, toUpload.map((item) => ({ file: item.file, slot: "catalog" as const })));
    toUpload.forEach((item, index) => {
      const asset = stored[index];
      if (asset && !(asset instanceof Error)) uploads.push({ productId: item.productId, assetId: asset.id, file: item.file, alternatives: item.alternatives, choice: item.choice, guess: item.guess });
      else outcomes.push({ file: item.file, state: "failed" });
    });
    options.onProgress?.(Math.min(start + chunk.length, files.length), files.length);
  }
  // a more photo the Worker is sure shows the same menu item as its item's own photo goes up with the rest; any other waits for the owner's pick
  if (toConfirm.length) {
    const answers = await confirmMore(ctx, toConfirm);
    const sure = toConfirm.filter((_, index) => answers[index]);
    for (const [index, entry] of toConfirm.entries()) if (!answers[index]) outcomes.push({ file: entry.file, state: "pick", candidates: entry.candidates, extraFor: entry.itemId });
    const stored = sure.length ? await uploadSlotPhotos(ctx.businessId, ctx.pageId, sure.map((entry) => ({ file: entry.file, slot: "catalog" as const }))) : [];
    sure.forEach((entry, index) => {
      const asset = stored[index];
      if (asset && !(asset instanceof Error)) uploads.push({ productId: entry.itemId, assetId: asset.id, file: entry.file, alternatives: entry.alternatives, choice: entry.choice });
      else outcomes.push({ file: entry.file, state: "failed" });
    });
  }
  const placedOf = (upload: (typeof uploads)[number]): PhotoOutcome => ({ file: upload.file, state: "placed", itemId: upload.productId, assetId: upload.assetId, alternatives: upload.alternatives, ...(upload.guess !== undefined ? { flavourGuess: upload.guess } : {}) });
  // a photo for an item whose photos are full (its own and two more) is offered to the owner instead
  const fullOf = (upload: (typeof uploads)[number]): PhotoOutcome => ({ file: upload.file, state: "pick", candidates: choicesOf({ itemId: upload.productId, candidates: upload.alternatives }, options.titles), extraFor: upload.productId });
  const settle = (list: typeof uploads, overflow: readonly PhotoAttach[]) => list.map((upload) => overflow.some((entry) => entry.assetId === upload.assetId) ? fullOf(upload) : placedOf(upload));
  try { outcomes.push(...settle(uploads, await attachToCatalog(ctx, uploads, false, options.categoryId))); }
  catch {
    // the one save failed (a changed catalog, a flaky moment): each photo is attached on its own, so only a photo that still fails is `failed`
    for (const upload of uploads) outcomes.push(...await attachToCatalog(ctx, [upload], false, options.categoryId).then((overflow) => settle([upload], overflow), (): PhotoOutcome[] => [{ file: upload.file, state: "failed" }]));
  }
  const count = (state: PhotoOutcome["state"]) => outcomes.filter((outcome) => outcome.state === state).length;
  return { placed: count("placed"), unusable: count("unusable"), failed: count("failed"), pending: outcomes.flatMap((outcome) => outcome.state === "pick" ? [{ file: outcome.file, candidates: outcome.candidates, ...(outcome.group ? { group: outcome.group } : {}), ...(outcome.extraFor ? { extraFor: outcome.extraFor } : {}) }] : []), outcomes, model: next };
}

/** Puts a placed photo on one flavour of its item too (the owner's Confirm in the flavour card); a flavour that already has a photo keeps it unless the owner chose this one (`replace`). */
export async function tagFlavour(ctx: EditorContext, productId: string, choice: number, assetId: string, replace = false): Promise<void> {
  const catalog = await loadCatalog(ctx);
  await saveCatalog(ctx, catalog, { categories: catalog.categories, products: catalog.products.map((product) => product.id === productId ? withChoicePhoto(product, choice, assetId, replace) : product) });
}

/** Takes a placed photo off its item (the owner kept the flavour's own photo instead, owner decision 2026-12-22); its next photo moves up when it was the item's own. */
export async function dropPlaced(ctx: EditorContext, productId: string, assetId: string): Promise<void> {
  const catalog = await loadCatalog(ctx);
  await saveCatalog(ctx, catalog, { categories: catalog.categories.map((category) => category.imageAssetId === assetId ? { ...category, imageAssetId: null } : category), products: detachPhoto(catalog.products, productId, assetId) });
}

/** Moves a placed photo to another item ("change"): the new item takes the photo, the old one is left without it. A photo the new item already had is replaced. */
export async function movePlaced(ctx: EditorContext, target: "catalog" | "services", placed: PlacedPhoto, toId: string, model: ProfileModel): Promise<ProfileModel> {
  if (target === "catalog") {
    const catalog = await loadCatalog(ctx);
    // the photo leaves its item (a more photo moves up when it was the own photo) and becomes the new item's own photo
    const left = placed.assetId ? detachPhoto(catalog.products, placed.itemId, placed.assetId) : catalog.products;
    await saveCatalog(ctx, catalog, { categories: catalog.categories, products: left.map((product) => product.id === toId ? { ...product, imageAssetId: placed.assetId ?? null } : product) });
    return model;
  }
  return { ...model, services: model.services.map((service) => service.id === placed.itemId ? { ...service, image: { src: "", alt: "" } } : service.id === toId && placed.image ? { ...service, image: placed.image } : service) };
}

/** The picks for a photo the AI did not place: the matched or suggested item first, then the other candidates. */
function choicesOf(match: { itemId?: string | undefined; candidates: PendingPhoto["candidates"] }, titles: ReadonlyMap<string, string> | undefined): PendingPhoto["candidates"] {
  const own = match.itemId && !match.candidates.some((candidate) => candidate.id === match.itemId) && titles?.has(match.itemId) ? [{ id: match.itemId, title: titles.get(match.itemId)! }] : [];
  // the owner's own language only (browser check 2026-12-21: the Worker's titles read "كابتشينو / Cappuccino" on the English screen)
  return [...own, ...match.candidates].map((candidate) => titles?.get(candidate.id) ? { id: candidate.id, title: titles.get(candidate.id)! } : candidate).sort((a, b) => Number(b.id === match.itemId) - Number(a.id === match.itemId));
}

/** Always 3 items to tap (owner decision 2026-12-21): the photo's own candidates first, then the row's other items in menu order. */
export function threeOf(candidates: readonly Candidate[], rowItems: readonly Candidate[]): Candidate[] {
  return candidates.length >= 3 ? [...candidates] : [...candidates, ...rowItems.filter((entry) => !candidates.some((known) => known.id === entry.id))].slice(0, 3);
}

/** The suggestions under the dish group each points into, in the order the groups first appear (a suggestion without a group is listed under ""). */
export function groupByDish<T extends { group?: string | undefined }>(list: readonly T[]): Array<[string, T[]]> {
  const groups = new Map<string, T[]>();
  for (const entry of list) groups.set(entry.group ?? "", [...(groups.get(entry.group ?? "") ?? []), entry]);
  return [...groups];
}

/** Adds each file to the gallery; resolves to the model with the ones that uploaded and how many did. */
export async function addGallery(ctx: EditorContext, files: File[], model: ProfileModel): Promise<{ model: ProfileModel; added: number }> {
  // uploaded together, a few per request; the count shows what landed
  const stored = await uploadSlotPhotos(ctx.businessId, ctx.pageId, files.map((file) => ({ file, slot: "gallery" as const })));
  const added: GalleryImage[] = stored.flatMap((asset) => (asset instanceof Error ? [] : [profileImageOf(asset, "")]));
  return { model: { ...model, gallery: [...model.gallery, ...added] }, added: added.length };
}
