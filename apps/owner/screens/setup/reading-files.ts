// Owns what happens to a picked file before it is a photo to read: the size limit, how many photos each kind takes, and a
// PDF menu turned into one picture per page on the owner's phone (browser-media/ai-pdf-pages.ts). Excludes the reading.
import { makePdfReadingCopies } from "@/workers/phase1-foundation/src/browser-media/ai-pdf-pages";
import { PROFILE_IMAGES } from "../onboarding/api";

export const MAX_PHOTO_BYTES = 20 * 1024 * 1024;
/** What the menu route takes in one reading. */
export const MENU_PHOTOS_MAX = 20;
/** What one reading takes. No more screenshots are added: one past it would never be read. */
export const SOCIAL_PHOTOS_MAX = PROFILE_IMAGES;

export const isPdf = (file: File): boolean => file.type === "application/pdf" || /\.pdf$/i.test(file.name);

/** A size as said to the owner: to one decimal, rounded up so a file just over the limit never reads as the limit. */
export const megabytes = (bytes: number): number => Math.ceil((bytes * 10) / (1024 * 1024)) / 10;

/** Whether a file's first bytes are a picture's: JPEG, PNG, GIF, WebP, BMP, or AVIF and HEIC. A text file named .jpg is not. */
export async function isPhotoFile(file: Blob): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const text = (from: number, to: number) => String.fromCharCode(...head.slice(from, to));
  return (head[0] === 0xff && head[1] === 0xd8) || text(1, 4) === "PNG" || text(0, 4) === "GIF8" || (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") || text(0, 2) === "BM" || text(4, 8) === "ftyp";
}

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
