// Owns the wizard's requests: progress, the owner's name, and the AI reads (profile, brand, menu, photo matching).
// Excludes the draft (live-editor/use-profile-draft.ts), the template choice (apps/owner/api.ts chooseOwnerTemplate) and publishing.
import { ownerGet, ownerPost, ownerPut, ownerRequest } from "@/apps/owner/api";
import { makeAiReadingCopy } from "@/workers/phase1-foundation/src/browser-media/ai-reading-copy";
import { normalizeProgress, type BrandSuggestion, type FieldStatuses, type ProfileReading, type Progress, type ReadingImage, type Step } from "./types";

export async function getProgress(businessId: string, pageId: string): Promise<Progress> {
  return normalizeProgress(await ownerGet<Partial<Progress>>(businessId, pageId, "/onboarding/progress"));
}

export function putProgress(businessId: string, pageId: string, body: { step: Step; fields: FieldStatuses; skipped: string[] }): Promise<unknown> {
  return ownerPut(businessId, pageId, "/onboarding/progress", body);
}

/** The owner's own name (shown in greetings); discovery returns it as `displayName`. */
export function savePersonName(displayName: string): Promise<{ displayName: string }> {
  return ownerRequest<{ displayName: string }>("/owner/profile-name", { method: "PUT", body: JSON.stringify({ displayName }) });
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

/** The throwaway JPEG the AI reads (at most 1568 px and 600 KB), made in the browser; the original is never sent. */
export async function readingImage(file: File, index: number): Promise<ReadingImage> {
  const copy = await makeAiReadingCopy(file);
  return { id: `img-${index}-${Math.random().toString(36).slice(2, 8)}`, name: file.name.slice(0, 200), mimeType: copy.contentType, dataBase64: base64Of(new Uint8Array(await copy.blob.arrayBuffer())) };
}

/** The profile route reads at most six screenshots at once. */
export const PROFILE_IMAGES = 6;

export function readProfile(businessId: string, pageId: string, images: ReadingImage[]): Promise<ProfileReading> {
  return ownerPost<ProfileReading>(businessId, pageId, "/onboarding/profile", { images: images.slice(0, PROFILE_IMAGES) });
}

export function suggestTemplates(businessId: string, pageId: string, images: ReadingImage[], logoColors: string[]): Promise<BrandSuggestion> {
  return ownerPost<BrandSuggestion>(businessId, pageId, "/onboarding/brand", { images: images.slice(0, 6), logoColors: logoColors.slice(0, 6) });
}

export type MenuImageFinding = { imageId: string; status: string; rows: number };
export type MenuReading = { csv: string; rows: unknown[]; images: MenuImageFinding[]; reviewed: boolean };

export function readMenuPhotos(businessId: string, pageId: string, images: ReadingImage[]): Promise<MenuReading> {
  return ownerPost<MenuReading>(businessId, pageId, "/onboarding/menu", { images: images.slice(0, 20), batch: true });
}

export type PhotoTarget = { kind: "catalog" } | { kind: "services" | "gallery" };
export type PhotoMatch = { imageId: string; status: "ok" | "refused" | "unsure" | "not_clear" | "too_large"; match: "auto" | "suggested" | "none"; itemId?: string; candidates: Array<{ id: string; title: string }> };

export async function matchPhotos(businessId: string, pageId: string, images: ReadingImage[], target: PhotoTarget): Promise<PhotoMatch[]> {
  const result = await ownerPost<{ photos: PhotoMatch[] }>(businessId, pageId, "/onboarding/photos", { images: images.slice(0, 20), target });
  return result.photos ?? [];
}
