// Owns what happens to a picked file before it is a photo to read: the size limit, how many photos each kind takes, and a
// PDF menu turned into one picture per page on the owner's phone (browser-media/ai-pdf-pages.ts). Excludes the reading.
import { makePdfReadingCopies } from "@/workers/phase1-foundation/src/browser-media/ai-pdf-pages";

export const MAX_PHOTO_BYTES = 20 * 1024 * 1024;
/** What the menu route takes in one reading. */
export const MENU_PHOTOS_MAX = 20;
/** What the saved progress keeps (onboarding/resume.ts); the reader reads the first six. */
export const SOCIAL_PHOTOS_MAX = 12;

export const isPdf = (file: File): boolean => file.type === "application/pdf" || /\.pdf$/i.test(file.name);

export const megabytes = (bytes: number): number => Math.ceil(bytes / (1024 * 1024));

/** The files under the size limit, and the ones over it. */
export function bySize(files: readonly File[]): { fits: File[]; tooBig: File[] } {
  return { fits: files.filter((file) => file.size <= MAX_PHOTO_BYTES), tooBig: files.filter((file) => file.size > MAX_PHOTO_BYTES) };
}

/** A PDF's first `room` pages as photos, and how many pages it has. Throws when it cannot be opened or drawn. */
export async function pdfPhotos(file: File, room: number): Promise<{ photos: File[]; totalPages: number }> {
  const { pages, totalPages } = await makePdfReadingCopies(file, { maxPages: room });
  const name = file.name.replace(/\.pdf$/i, "");
  return { totalPages, photos: pages.map((page, index) => new File([page.blob], `${name} ${index + 1}.jpg`, { type: page.contentType })) };
}
