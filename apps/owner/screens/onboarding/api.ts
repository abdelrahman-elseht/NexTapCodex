// Owns the wizard's requests: progress, the owner's name, and the AI reads (profile, brand, menu, photo matching).
// Excludes the draft (live-editor/use-profile-draft.ts), the template choice (apps/owner/api.ts chooseOwnerTemplate) and publishing.
import { OwnerConflictError, ownerBusinessPath, ownerGet, ownerPost, ownerPut, ownerRequest } from "@/apps/owner/api";
import type { MenuRead } from "@/apps/owner/screens/live-editor/editors/catalog-import";
import { makeAiReadingCopy, makeMenuCopies } from "@/workers/phase1-foundation/src/browser-media/ai-reading-copy";
import { AI_MENU_READ_TOTAL_BYTES } from "@/workers/phase1-foundation/src/domain/ai-image-limits";
import { normalizeProgress, STEPS, type BrandSuggestion, type FieldStatuses, type ProfileReading, type Progress, type ReadingImage, type Resume, type Step } from "./types";

export async function getProgress(businessId: string, pageId: string): Promise<Progress> {
  return normalizeProgress(await ownerGet<Partial<Progress>>(businessId, pageId, "/onboarding/progress"));
}

/** What the wizard saves of its progress: the step, each field's status, the skipped steps and the view state kept across a reload. */
export type ProgressSnapshot = { step: Step; fields: FieldStatuses; skipped: string[]; resume: Resume };
/** A partial save (`merge: true`): only the parts that changed, the fields as just the changed keys; the Worker merges it into the stored progress. */
export type ProgressPatch = { merge: true; step?: Step; fields?: Partial<FieldStatuses>; skipped?: string[]; resume?: Resume; seen?: string | null };

export function putProgress(businessId: string, pageId: string, body: ProgressSnapshot | ProgressPatch, init: { keepalive?: boolean } = {}): Promise<unknown> {
  // the Worker refuses more entries than there are steps; a skipped list is a set of steps, so it never has more
  return ownerPut(businessId, pageId, "/onboarding/progress", body.skipped ? { ...body, skipped: [...new Set(body.skipped)].slice(0, STEPS.length) } : body, init);
}

/** The owner's own name (shown in greetings); discovery returns it as `displayName`. */
export function savePersonName(displayName: string, init: { keepalive?: boolean } = {}): Promise<{ displayName: string }> {
  return ownerRequest<{ displayName: string }>("/owner/profile-name", { method: "PUT", body: JSON.stringify({ displayName }), ...(init.keepalive ? { keepalive: true } : {}) });
}

export async function loadPersonName(): Promise<string> {
  const discovery = await ownerRequest<{ displayName?: string | null }>("/owner/discovery");
  return discovery?.displayName ?? "";
}

function base64Of(bytes: Uint8Array): string {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
}

async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The throwaway JPEG the AI reads (at most 1568 px and 600 KB), made in the browser; the original is never sent. */
export async function readingImage(file: File, index: number): Promise<ReadingImage> {
  const copy = await makeAiReadingCopy(file);
  return { id: `img-${index}-${Math.random().toString(36).slice(2, 8)}`, name: file.name.slice(0, 200), mimeType: copy.contentType, dataBase64: base64Of(new Uint8Array(await copy.blob.arrayBuffer())) };
}

/** The menu photos' copies: each as `readingImage` (d1: at most 1568 px and 600 KB) plus, when the photo is bigger than that, a larger copy for the vision model (at most 3 MP and 800 KB),
 * so a tall phone screenshot keeps its width. Past AI_MENU_READ_TOTAL_BYTES of larger copies the rest go with the small copy only. */
export async function menuReadingImages(files: File[], used = 0): Promise<ReadingImage[]> {
  // `used`: bytes of larger copies already made for earlier photos of the same menu
  let budget = AI_MENU_READ_TOTAL_BYTES - used;
  const images: ReadingImage[] = [];
  for (const [index, file] of files.entries()) {
    const { guard, read } = await makeMenuCopies(file);
    const small = await guard.blob.arrayBuffer();
    const image: ReadingImage = { id: `img-${index}-${Math.random().toString(36).slice(2, 8)}`, name: file.name.slice(0, 200), mimeType: guard.contentType, dataBase64: base64Of(new Uint8Array(small)), sha256: await sha256Hex(small) };
    if (read && read.blob.size <= budget) {
      budget -= read.blob.size;
      const large = await read.blob.arrayBuffer();
      image.readDataBase64 = base64Of(new Uint8Array(large));
      image.readSha256 = await sha256Hex(large);
    }
    images.push(image);
  }
  return images;
}

/** The profile route reads at most six screenshots at once. */
export const PROFILE_IMAGES = 6;

export function readProfile(businessId: string, pageId: string, images: ReadingImage[]): Promise<ProfileReading> {
  return ownerPost<ProfileReading>(businessId, pageId, "/onboarding/profile", { images: images.slice(0, PROFILE_IMAGES) });
}

export function suggestTemplates(businessId: string, pageId: string, images: ReadingImage[], logoColors: string[], arabicFirst = false): Promise<BrandSuggestion> {
  return ownerPost<BrandSuggestion>(businessId, pageId, "/onboarding/brand", { images: images.slice(0, 6), logoColors: logoColors.slice(0, 6), ...(arabicFirst ? { arabicFirst: true } : {}) });
}

export type MenuImageFinding = { imageId: string; status: string; rows: number };
/** The Worker's menu reading: the rows (cells, structured options and details, unsure columns), the same rows as the importer's CSV, the menu's Extras as add-on groups, and what each photo gave. */
export type MenuReading = MenuRead & { csv: string; images: MenuImageFinding[]; reviewed: boolean };

/** A photo the Worker already has (`sent`: hashes it was sent in an earlier reading) goes as its hashes only, so a new page added to the menu uploads only itself
 * (plan item 1: 10 pages are about 14 MB, minutes on 3G). When the Worker no longer has one (`photos_needed`) every photo goes again with its bytes. */
export async function readMenuPhotos(businessId: string, pageId: string, images: ReadingImage[], sent: ReadonlySet<string> = new Set()): Promise<MenuReading> {
  const send = (light: boolean) => ownerPost<MenuReading>(businessId, pageId, "/onboarding/menu", { batch: true, images: images.slice(0, 20).map((image) => {
    const known = light && image.sha256 && sent.has(image.sha256) && (!image.readSha256 || sent.has(image.readSha256));
    if (!known) return image;
    return { id: image.id, name: image.name, mimeType: image.mimeType, sha256: image.sha256, ...(image.readSha256 ? { readSha256: image.readSha256 } : {}) };
  }) });
  try { return await send(true); } catch (error) {
    if (error instanceof OwnerConflictError && error.code === "photos_needed") return send(false);
    throw error;
  }
}

export type PhotoTarget = { kind: "catalog"; categoryId?: string; /** Items of the section to try first. */ itemIds?: string[] } | { kind: "services" | "gallery" };
export type PhotoMatch = { imageId: string; status: "ok" | "refused" | "unsure" | "not_clear" | "too_large"; match: "auto" | "suggested" | "none"; itemId?: string; candidates: Array<{ id: string; title: string }>; /** `extra_photo`: the suggested item already has a photo. */ reason?: "extra_photo"; /** The dish group a suggestion points into. */ group?: string; /** What the photo shows ("drink" puts a more photo to a higher bar). */ kind?: string; /** A more photo for an item placed in an earlier batch of the same call: check it with `samePhotos`. */ confirm?: true;
  /** For an item with a flavour or colour choice: the choice the photo shows, when the Worker is sure. */ choice?: number;
  /** One-category uploads: the likeliest flavour of the photo's item, only pre-selected for the owner to confirm. */ flavourGuess?: number };

/** `earlier`: catalog items this call placed in its earlier batches (saved only after the last one), so the Worker treats them as having a photo. */
export async function matchPhotos(businessId: string, pageId: string, images: ReadingImage[], target: PhotoTarget, earlier: readonly string[] = []): Promise<PhotoMatch[]> {
  const result = await ownerPost<{ photos: PhotoMatch[] }>(businessId, pageId, "/onboarding/photos", { images: images.slice(0, 20), target, ...(earlier.length ? { earlier: earlier.slice(0, 200) } : {}) });
  return result.photos ?? [];
}
/** The route checks at most this many pairs per call (`SAME_PAIRS_MAX`, onboarding/photo-key-round.ts). */
export const SAME_PAIRS = 8;
/** Each more photo against its item's own photo: true where the Worker is sure they show the same menu item. */
export async function samePhotos(businessId: string, pageId: string, pairs: ReadonlyArray<{ main: ReadingImage; extra: ReadingImage; drink?: boolean }>): Promise<boolean[]> {
  const strip = (image: ReadingImage) => ({ id: image.id, name: image.name, mimeType: image.mimeType, dataBase64: image.dataBase64 });
  const result = await ownerPost<{ same?: boolean[] }>(businessId, pageId, "/onboarding/photos/same", { pairs: pairs.slice(0, SAME_PAIRS).map((pair) => ({ main: strip(pair.main), extra: strip(pair.extra), ...(pair.drink ? { drink: true } : {}) })) });
  return pairs.slice(0, SAME_PAIRS).map((_, index) => result.same?.[index] === true);
}

/** The services step's one card, worded by the brand assistant's second step (`profilePatch.services`); the route answers 422 when it refuses. */
export type WrittenService = { id: string; title: string; description: string; actionLabel?: string; cta?: { to?: string }; i18n?: unknown; image: { src: ""; alt: string } };
export async function finishBrandCard(businessId: string, pageId: string, body: unknown): Promise<WrittenService | null> {
  const result = await ownerPost<{ ok: boolean; profilePatch?: { services?: WrittenService[] } }>(businessId, pageId, "/onboarding/brand/finish", body);
  return result.ok ? result.profilePatch?.services?.[0] ?? null : null;
}

/** The menu's suggested add-on groups per section (POST .../menu/suggest); descriptions are not asked for here. */
export type AddOnGroup = { id: string; title: { ar?: string; en?: string }; values: Array<{ ar?: string; en?: string }>; selection: "multi"; max: number };
export type AddOnSuggestion = { categoryKey: string; group: AddOnGroup; applyTo: string[]; tooBig: string[]; needsPrice: true };
export type MenuSuggestInput = { categories: Array<{ key: string; title: string; items: Array<{ key: string; name: string; hasDescription: boolean; optionsBytes: number; optionLabels: string[] }> }>; languages: Array<"ar" | "en"> };
export async function suggestAddOns(businessId: string, pageId: string, body: MenuSuggestInput): Promise<AddOnSuggestion[]> {
  const result = await ownerPost<{ refused: boolean; addOns?: AddOnSuggestion[] }>(businessId, pageId, "/onboarding/menu/suggest", { ...body, addOns: true, descriptions: false });
  return result.refused ? [] : result.addOns ?? [];
}

/** A suggested "ready in" time per menu section (POST .../menu/prep-times): one of 10, 15, 20, 25, 30 or 45, always unsure; `default` when the model could not answer. */
export type PrepSuggestion = { key: string; minutes: number; source: "model" | "default"; unsure: true };
export async function suggestPrepTimes(businessId: string, pageId: string, sections: Array<{ key: string; title: string; items: string[] }>): Promise<PrepSuggestion[]> {
  const result = await ownerPost<{ sections: PrepSuggestion[]; refused?: string }>(businessId, pageId, "/onboarding/menu/prep-times", { sections: sections.slice(0, 40) });
  return result.refused ? [] : result.sections;
}

/** The owner's own add-on names, checked by the menu finish route (names through the validators, never a model). */
export type OwnAddOn = { categoryKey: string; title: string; names: string[]; items: Array<{ key: string; optionsBytes: number }> };
export async function finishAddOns(businessId: string, pageId: string, addOns: OwnAddOn[]): Promise<Array<{ categoryKey: string; group: AddOnGroup; applyTo: string[]; tooBig: string[] }>> {
  const result = await ownerPost<{ addOns?: Array<{ categoryKey: string; group: AddOnGroup; applyTo: string[]; tooBig: string[] }> }>(businessId, pageId, "/onboarding/menu/finish", { addOns, descriptions: [] });
  return result.addOns ?? [];
}

/** Whether the plan includes ordering (the cart): the cart step exists only then. */
export async function loadCartAccess(businessId: string): Promise<boolean> {
  const plan = await ownerRequest<{ entitlements: { cart?: boolean } | null }>(ownerBusinessPath(businessId, "/plan-usage")).catch(() => null);
  return plan?.entitlements?.cart === true;
}

/** Whether the plan includes visitor Wi-Fi: the Wi-Fi quick action is offered only then (the Worker's own Wi-Fi save refuses a plan without it). */
export async function loadWifiEntitled(businessId: string, pageId: string): Promise<boolean> {
  const network = await ownerGet<{ entitled?: boolean }>(businessId, pageId, "/wifi-network").catch(() => null);
  return network?.entitled === true;
}

export type OrderMode = "onsite" | "delivery" | "pickup";
export async function loadOrderModes(businessId: string, pageId: string): Promise<OrderMode[]> {
  const result = await ownerGet<{ orderModes: OrderMode[] }>(businessId, pageId, "/order-modes").catch(() => null);
  return result?.orderModes ?? ["onsite", "delivery", "pickup"];
}
