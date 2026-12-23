// Owns what the wizard keeps of its view across a reload (the Worker's `resume`, domain/onboarding-progress.ts): building it from the wizard's state (the style being looked at, the open screen of the page step and the ones skipped, the fields found in photos,
// the hours text the AI read that is not a week, and each upload tile's photo names and statuses, never the photos), the same capped lists and short names the Worker accepts, and turning the saved photos back into tile rows.
// Excludes saving (progress-save.ts) and the tiles' reading (use-photo-intake.ts). Pure: no DOM, no network.
import type { PhotoItem } from "./use-photo-intake";
import { PAGE_SCREENS, type PageScreen, type Resume, type ResumePhoto, type ResumePhotos, type TextFieldKey } from "./types";

/** The Worker's caps (domain/onboarding-progress.ts): names 60 characters, 12 screenshots, 20 menu photos. */
export const RESUME_LIMITS = { name: 60, social: 12, menu: 20 } as const;

const FOUND_ORDER: readonly TextFieldKey[] = ["nameAr", "nameEn", "area", "hours", "phone", "whatsapp", "address"];

/** One tile's photo as kept: a photo still being read is kept as added (the reading is not resumed), nothing else of it. */
export function resumePhotoOf(item: PhotoItem): ResumePhoto {
  const state = item.state === "reading" ? "ready" : item.state;
  const reason = item.state !== "reading" ? item.reason : undefined;
  return { name: [...item.name].slice(0, RESUME_LIMITS.name).join(""), state, ...(reason ? { reason } : {}), ...(item.rows ? { rows: Math.min(1000, Math.round(item.rows)) } : {}) };
}

export const resumePhotosOf = (tiles: { logo: PhotoItem | null; cover: PhotoItem | null; social: PhotoItem[]; menu: PhotoItem[] }): ResumePhotos => ({
  ...(tiles.logo ? { logo: resumePhotoOf(tiles.logo) } : {}), ...(tiles.cover ? { cover: resumePhotoOf(tiles.cover) } : {}),
  ...(tiles.social.length ? { social: tiles.social.slice(0, RESUME_LIMITS.social).map(resumePhotoOf) } : {}),
  ...(tiles.menu.length ? { menu: tiles.menu.slice(0, RESUME_LIMITS.menu).map(resumePhotoOf) } : {}),
});

/** The view state to save: only what is set, lists in a fixed order, so equal states are equal text. */
export function buildResume(view: { picked: string | null; found: ReadonlySet<TextFieldKey>; hoursHint: string; photos: ResumePhotos; screen?: PageScreen; unfinished?: readonly PageScreen[] }): Resume {
  const found = FOUND_ORDER.filter((key) => view.found.has(key));
  const hint = [...view.hoursHint].slice(0, 160).join("");
  const unfinished = PAGE_SCREENS.filter((screen) => view.unfinished?.includes(screen));
  return {
    ...(view.screen && view.screen !== "name" ? { screen: view.screen } : {}), ...(unfinished.length ? { unfinished } : {}),
    ...(view.picked ? { template: view.picked } : {}), ...(found.length ? { found } : {}), ...(hint ? { hoursHint: hint } : {}),
    ...(Object.keys(view.photos).length ? { photos: view.photos } : {}),
  };
}

/** A saved photo as a tile row: no file and no thumbnail, its name and the status it had. */
export const restoredItem = (photo: ResumePhoto, id: string): PhotoItem => ({ id, name: photo.name, file: null, url: "", state: photo.state, rows: photo.rows, reason: photo.reason });
