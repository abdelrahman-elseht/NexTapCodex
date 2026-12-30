// Owns the work of the "photos" screen that must outlive it: photos being matched and saved, and the ones waiting for the
// owner to say what they are. It is held per page while the app is open, so leaving the screen loses nothing. Every write
// of the menu goes through one line, one after another. How many photos are not saved yet is kept for after a reload (photos-lost.ts); moving, removing and Undo are photos-undo.ts. The matching, its calls and its batches are today's setup's own
// (onboarding/media-placement.ts): no call is added. Excludes drawing.
import { useSyncExternalStore } from "react";
import { warmPhotoEncoder } from "@/apps/owner/media-upload";
import type { CatalogDraft, CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import { loadCatalog, saveCatalog } from "@/apps/owner/screens/live-editor/editors/catalog-api";
import type { EditorContext } from "@/apps/owner/screens/live-editor/editors/photo-picker";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { galleryPhotoCount, MAX_GALLERY_PHOTOS } from "@/apps/owner/screens/live-editor/validation";
import { CATALOG_PRODUCT_LIMIT } from "@/workers/phase1-foundation/src/domain/catalog-limits";
import { addGallery, dropPlaced, placeMatched, tagFlavour, type Candidate } from "../../onboarding/media-placement";
import { attachWithMore } from "../../onboarding/more-photos";
import { uploadSlotPhoto } from "../../onboarding/upload-photo";
import { bySize, isPhotoFile } from "../reading-files";
import { namesOf, newItem, say, sectionOf, type Lang } from "./menu-model";
import { readLost, writeLost, type Lost } from "./photos-lost";
import { flavoursOf, putPhoto, withCover, type Splits } from "./photos-model";
import type { Undo } from "./photos-undo";

/** A photo waiting for the owner. `flavourOnly`: already on its item, only the flavour is not sure. */
export type CheckItem = {
  id: number; file: File; sectionId: string; candidates: Candidate[];
  suggested?: string; extraFor?: string; flavourGuess?: number;
  flavourOnly?: { itemId: string; assetId: string };
  /** "Decide later": not opened by itself again. */
  later?: boolean;
  /** The last try to save the answer failed. */
  unsaved?: boolean;
};
export type Failed = { id: number; file: File } & Into;
/** Where many photos were added: a section, or one part of a big one (`expected`: its items, tried first). */
export type Into = { key: string; sectionId: string; expected?: string[] | undefined };
/** What the last adding left out or did. */
export type Report = { placed: number; unusable: number; tooBig: number; notPhoto: number; /** Picked twice in one go: added once. */ twice: number };

export type JobState = {
  /** The tile whose photos are being sorted onto its items. */
  working: { key: string; sectionId: string; done: number; total: number } | null;
  picks: CheckItem[];
  failed: Failed[];
  report: Report;
  /** Photos the owner answered for since the list of waiting ones was last empty. */
  checked: number;
  saving: number;
  /** Items whose own photo is being saved. */
  busyItems: string[];
  /** Goes up after each write of the menu, so the screen reads it again. */
  written: number;
  /** Sections of the photos being saved one at a time. */
  sending: string[];
  /** Photos a reload let go, by section, until more are added there. */
  lost: Lost;
  /** The last move or removal, to take back. */
  undo: Undo | null;
  problem: "" | "save" | "gallery-full" | "menu-full";
};

const NO_REPORT: Report = { placed: 0, unusable: 0, tooBig: 0, notPhoto: 0, twice: 0 };
const EMPTY: JobState = { working: null, picks: [], failed: [], report: NO_REPORT, checked: 0, saving: 0, busyItems: [], written: 0, sending: [], lost: {}, undo: null, problem: "" };

export type Job = {
  get: () => JobState;
  set: (change: (state: JobState) => Partial<JobState>) => void;
  subscribe: (listener: () => void) => () => void;
  line: Promise<unknown>;
};

const jobs = new Map<string, Job>();
let counter = 0;
const next = () => (counter += 1);

/** The sections of the photos that only this visit holds. */
const unsaved = (state: JobState) => [
  ...state.picks.filter((entry) => !entry.flavourOnly).map((entry) => entry.sectionId),
  ...state.failed.map((entry) => entry.sectionId),
  ...(state.working ? Array.from({ length: state.working.total }, () => state.working!.sectionId) : []),
  ...state.sending,
];
const without = (lost: Lost, sectionId: string): Lost => Object.fromEntries(Object.entries(lost).filter(([id]) => id !== sectionId));
export const forgetLost = (job: Job) => job.set(() => ({ lost: {} }));

/** The browser asks before a reload or close loses a photo that is not saved yet. */
const hold = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
const unsavedWork = () => [...jobs.values()].some((job) => { const state = job.get(); return state.working !== null || state.saving > 0 || state.picks.length > 0 || state.failed.length > 0; });

export function jobFor(businessId: string, pageId: string): Job {
  const key = `${businessId}.${pageId}`;
  const known = jobs.get(key);
  if (known) return known;
  let state: JobState = { ...EMPTY, lost: readLost(businessId, pageId) };
  const listeners = new Set<() => void>();
  const job: Job = {
    get: () => state,
    set: (change) => {
      state = { ...state, ...change(state) };
      writeLost(businessId, pageId, state.lost, unsaved(state));
      if (typeof window !== "undefined") {
        if (unsavedWork()) window.addEventListener("beforeunload", hold);
        else window.removeEventListener("beforeunload", hold);
      }
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    line: Promise.resolve(),
  };
  jobs.set(key, job);
  return job;
}

// for tests
export const forgetJobs = () => jobs.clear();

export function useJob(businessId: string, pageId: string): [JobState, Job] {
  const job = jobFor(businessId, pageId);
  return [useSyncExternalStore(job.subscribe, job.get, job.get), job];
}

/** Runs `work` after the page's earlier writes. */
export function inLine(job: Job, work: () => Promise<void>, failed: () => void = () => undefined): Promise<void> {
  job.set((state) => ({ saving: state.saving + 1 }));
  const done = job.line.then(work).catch(() => { job.set(() => ({ problem: "save" })); failed(); })
    .then(() => { job.set((state) => ({ saving: state.saving - 1, written: state.written + 1 })); });
  job.line = done;
  return done;
}

/** Reads the menu, changes it and saves it; read and changed again once when something else saved in between. */
async function write(ctx: EditorContext, change: (menu: CatalogDraft) => CatalogDraft): Promise<void> {
  for (let again = 0; ; again += 1) {
    const menu = await loadCatalog(ctx);
    const changed = change(menu);
    if (changed === menu) return;
    try { await saveCatalog(ctx, menu, changed); return; } catch (error) { if (again) throw error; }
  }
}

export function writeMenu(job: Job, ctx: EditorContext, change: (menu: CatalogDraft) => CatalogDraft, failed?: () => void) {
  return inLine(job, () => write(ctx, change), failed);
}

const sameBytes = async (one: File, other: File) => {
  if (one.size !== other.size) return false;
  const [a, b] = await Promise.all([one, other].map(async (file) => new Uint8Array(await file.arrayBuffer())));
  return a!.every((byte, at) => byte === b![at]);
};

/** The files that are photos within the size limit, each once, and how many were not. */
export async function sortFiles(files: readonly File[]): Promise<{ photos: File[]; tooBig: number; notPhoto: number; twice: number }> {
  const { fits, tooBig } = bySize(files);
  const real = await Promise.all(fits.map((file) => isPhotoFile(file).catch(() => false)));
  const readable = fits.filter((_, index) => real[index]);
  const photos: File[] = [];
  for (const file of readable) {
    if (!(await Promise.all(photos.map((known) => sameBytes(known, file)))).includes(true)) photos.push(file);
  }
  return { photos, tooBig: tooBig.length, notPhoto: fits.length - readable.length, twice: readable.length - photos.length };
}

type Adding = { ctx: EditorContext; into: Into; files: readonly File[]; model: ProfileModel; menu: CatalogDraft };

/** Many photos for one tile: each is matched to an item of its section, the tile's own items first; the unsure ones wait for the owner. */
export async function addPhotos(job: Job, { ctx, into, files, model, menu }: Adding): Promise<void> {
  const { key, sectionId, expected } = into;
  if (job.get().working || !files.length) return;
  job.set((state) => ({ working: { key, sectionId, done: 0, total: files.length }, report: NO_REPORT, lost: without(state.lost, sectionId), undo: null, problem: "" }));
  const { photos, tooBig, notPhoto, twice } = await sortFiles(files);
  job.set(() => ({ working: photos.length ? { key, sectionId, done: 0, total: photos.length } : null, report: { ...NO_REPORT, tooBig, notPhoto, twice } }));
  if (!photos.length) return;
  warmPhotoEncoder();
  const titles = new Map(menu.products.map((product) => [product.id, say(product.title, ctx.locale)]));
  const flavoured = new Set(menu.products.filter((product) => flavoursOf(product, ctx.locale).length >= 2).map((product) => product.id));
  await inLine(job, async () => {
    const result = await placeMatched(ctx, "catalog", photos, model, {
      titles, ...(sectionId ? { categoryId: sectionId } : {}), ...(sectionId && expected ? { itemIds: expected } : {}),
      onProgress: (done, total) => job.set(() => ({ working: { key, sectionId, done, total } })),
    });
    const picks: CheckItem[] = [];
    const failed: Failed[] = [];
    for (const outcome of result.outcomes) {
      if (outcome.state === "failed") failed.push({ id: next(), file: outcome.file, ...into });
      else if (outcome.state === "pick") {
        picks.push({ id: next(), file: outcome.file, sectionId, candidates: outcome.candidates,
          ...(outcome.suggested ? { suggested: outcome.suggested } : {}), ...(outcome.extraFor ? { extraFor: outcome.extraFor } : {}),
          ...(outcome.flavourGuess !== undefined ? { flavourGuess: outcome.flavourGuess } : {}) });
      } else if (outcome.state === "placed" && outcome.flavourGuess !== undefined && outcome.assetId && flavoured.has(outcome.itemId)) {
        picks.push({ id: next(), file: outcome.file, sectionId, candidates: [], flavourGuess: outcome.flavourGuess, flavourOnly: { itemId: outcome.itemId, assetId: outcome.assetId } });
      }
    }
    job.set((state) => ({
      picks: [...state.picks, ...picks], failed: [...state.failed, ...failed],
      report: { ...state.report, placed: result.placed, unusable: result.unusable },
    }));
  }, () => job.set((state) => ({ failed: [...state.failed, ...photos.map((file) => ({ id: next(), file, ...into }))] })));
  job.set(() => ({ working: null }));
}

/** The photos that did not go through, sent again, tile by tile. */
export async function retryFailed(job: Job, about: Omit<Adding, "into" | "files">): Promise<void> {
  const failed = job.get().failed;
  if (job.get().working || !failed.length) return;
  job.set(() => ({ failed: [] }));
  for (const key of new Set(failed.map((entry) => entry.key))) {
    const group = failed.filter((entry) => entry.key === key);
    const { sectionId, expected } = group[0]!;
    await addPhotos(job, { ...about, into: { key, sectionId, expected }, files: group.map((entry) => entry.file) });
  }
}
export const dropFailed = (job: Job) => job.set(() => ({ failed: [] }));
/** Takes a waiting photo off the list; `back` puts it again when saving its answer failed. */
function answer(job: Job, item: CheckItem): { back: () => void } {
  job.set((state) => {
    const picks = state.picks.filter((entry) => entry.id !== item.id);
    return { picks, checked: picks.length ? state.checked + 1 : 0, problem: "" };
  });
  return { back: () => job.set((state) => ({ picks: [{ ...item, unsaved: true }, ...state.picks] })) };
}

export const decideLater = (job: Job, id: number) => job.set((state) => ({ picks: state.picks.map((entry) => (entry.id === id ? { ...entry, later: true } : entry)) }));

/** Runs a save of one waiting photo, counted until it is done. */
async function sending(job: Job, sectionId: string, work: () => Promise<void>, failed?: () => void): Promise<void> {
  job.set((state) => ({ sending: [...state.sending, sectionId], undo: null }));
  await inLine(job, work, failed);
  job.set((state) => ({ sending: state.sending.filter((_, at) => at !== state.sending.indexOf(sectionId)) }));
}

/** The owner said which item (and flavour). `photoChoice` when the flavour had a photo: "keep" leaves it, and the new one goes nowhere. */
export function confirmPick(job: Job, ctx: EditorContext, item: CheckItem, itemId: string, flavour: number | undefined, photoChoice: "replace" | "keep" | undefined) {
  const { back } = answer(job, item);
  const placed = item.flavourOnly;
  if (placed) {
    if (flavour === undefined) return;
    void inLine(job, () => (photoChoice === "keep" ? dropPlaced(ctx, placed.itemId, placed.assetId) : tagFlavour(ctx, placed.itemId, flavour, placed.assetId, photoChoice === "replace")), back);
    return;
  }
  if (photoChoice === "keep") return;
  let assetId = "";
  void sending(job, item.sectionId, async () => {
    assetId ||= (await uploadSlotPhoto(ctx.businessId, ctx.pageId, item.file, "catalog")).id;
    await write(ctx, (menu) => {
      const attach = { productId: itemId, assetId, ...(flavour !== undefined ? { choice: flavour } : {}), ...(photoChoice === "replace" ? { replace: true } : {}) };
      return withCover({ ...menu, products: attachWithMore(menu.products, [attach], true).products }, itemId, assetId);
    });
  }, back);
}

/** "Not on the menu": the photo goes to the page's gallery. */
export function keepForGallery(job: Job, ctx: EditorContext, item: CheckItem, model: ProfileModel, update: (change: (model: ProfileModel) => ProfileModel) => void) {
  if (galleryPhotoCount(model.gallery) >= MAX_GALLERY_PHOTOS) { answer(job, item); job.set(() => ({ problem: "gallery-full" })); return; }
  const { back } = answer(job, item);
  void sending(job, item.sectionId, async () => {
    const { model: added } = await addGallery(ctx, [item.file], { ...model, gallery: [] });
    if (!added.gallery.length) throw new Error("media_upload_failed");
    update((current) => ({ ...current, gallery: [...current.gallery, ...added.gallery] }));
  }, back);
}

/** "Type what it is": a new item in the section, with this photo. It has no price until the owner types one. */
export function typeItem(job: Job, ctx: EditorContext, item: CheckItem, name: string, sectionId: string, language: Lang) {
  const { back } = answer(job, item);
  let assetId = "";
  void sending(job, item.sectionId, async () => {
    const held = await loadCatalog(ctx, true);
    if (held.products.length >= (held.itemLimit ?? CATALOG_PRODUCT_LIMIT)) { job.set(() => ({ problem: "menu-full" })); back(); return; }
    assetId ||= (await uploadSlotPhoto(ctx.businessId, ctx.pageId, item.file, "catalog")).id;
    await write(ctx, (menu) => {
      const made = { ...newItem(namesOf(name, "item", language), sectionId, null, menu.products), ...(sectionId ? {} : { categoryIds: [] }), imageAssetId: assetId };
      return withCover({ ...menu, products: [...menu.products, made] }, made.id, assetId);
    });
  }, back);
}

/** One photo for one item, picked by hand: it becomes the item's own photo. */
export async function putOnItem(job: Job, ctx: EditorContext, item: Pick<CatalogProduct, "id" | "categoryIds">, file: File): Promise<void> {
  const { photos, tooBig, notPhoto } = await sortFiles([file]);
  job.set(() => ({ report: { ...NO_REPORT, tooBig, notPhoto }, problem: "" }));
  const photo = photos[0];
  if (!photo) return;
  const sectionId = sectionOf(item as CatalogProduct);
  job.set((state) => ({ busyItems: [...state.busyItems, item.id], lost: without(state.lost, sectionId) }));
  warmPhotoEncoder();
  await sending(job, sectionId, async () => {
    const asset = await uploadSlotPhoto(ctx.businessId, ctx.pageId, photo, "catalog");
    await write(ctx, (menu) => putPhoto(menu, item.id, asset.id));
  });
  job.set((state) => ({ busyItems: state.busyItems.filter((id) => id !== item.id) }));
}

// Which groups the owner made real sections, kept in this browser so the switch can put them back.
const splitsKey = (businessId: string, pageId: string) => `nextap.owner.setup.photos.${businessId}.${pageId}`;
export function readSplits(businessId: string, pageId: string): Splits {
  try {
    const kept = (JSON.parse(globalThis.localStorage?.getItem(splitsKey(businessId, pageId)) ?? "null") as Splits | null) ?? {};
    return Object.fromEntries(Object.entries(kept).filter(([, split]) => Array.isArray(split?.made)));
  } catch { return {}; }
}
export function writeSplits(businessId: string, pageId: string, splits: Splits): void {
  try { globalThis.localStorage?.setItem(splitsKey(businessId, pageId), JSON.stringify(splits)); } catch { /* storage full: the sections themselves are saved */ }
}
