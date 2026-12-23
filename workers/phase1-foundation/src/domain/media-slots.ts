// Owns the customer-visible photo slot dimensions shared by owner preprocessing and server validation.
// Each slot keeps one stored file, sized at twice the slot's box on the 390px page design: phones (2.6x to 3.3x screens)
// get a sharp photo from it and desktops scale it down. A product photo and a logo also store a companion file cut from
// the same upload (see COMPANION_SLOTS).
/** Longest stored photo id. An id carries its business, page and content hashes (domain/media.ts), so with uuid ids it
 *  passes 290 characters; 512 leaves room. Every route and validator that takes a photo id uses this limit. */
export const MEDIA_ASSET_ID_MAX_LENGTH = 512;

export const PHOTO_SLOT_PIXELS = {
  logo: { width: 222, height: 222 }, sticker: { width: 112, height: 112 }, cover: { width: 780, height: 378 },
  service: { width: 646, height: 452 }, offer: { width: 688, height: 430 },
  gallery: { width: 460, height: 264 }, branch: { width: 646, height: 452 },
  catalog: { width: 350, height: 440 }, "item-window": { width: 604, height: 302 },
  "logo-view": { width: 480, height: 480 },
};
export type PhotoSlot = keyof typeof PHOTO_SLOT_PIXELS;

/** The companion file an upload adds next to its slot file: a product's item-window crop, and the logo's larger file
 * for the tap-to-enlarge view. The companion slot is also the link role in media_asset_renditions. */
export const COMPANION_SLOTS = { catalog: "item-window", logo: "logo-view" } as const satisfies Partial<Record<PhotoSlot, PhotoSlot>>;
export type CompanionSlot = (typeof COMPANION_SLOTS)[keyof typeof COMPANION_SLOTS];

export function companionSlotOf(slot: PhotoSlot): CompanionSlot | undefined {
  return (COMPANION_SLOTS as Partial<Record<PhotoSlot, CompanionSlot>>)[slot];
}

export function isCompanionSlot(slot: string): slot is CompanionSlot {
  return (Object.values(COMPANION_SLOTS) as string[]).includes(slot);
}

// capKiB is the hard limit for the stored file; softKiB is the size the encoder prefers when the photo allows it.
export const PHOTO_SLOT_POLICY = {
  logo: { softKiB: 8, capKiB: 12, kind: "logo" },
  sticker: { softKiB: 5, capKiB: 8, kind: "logo" },
  cover: { softKiB: 14, capKiB: 22, kind: "photo" },
  service: { softKiB: 14, capKiB: 20, kind: "photo" },
  offer: { softKiB: 16, capKiB: 25, kind: "photo" },
  gallery: { softKiB: 8, capKiB: 12, kind: "photo" },
  branch: { softKiB: 14, capKiB: 20, kind: "photo" },
  catalog: { softKiB: 10, capKiB: 16, kind: "photo" },
  "item-window": { softKiB: 10, capKiB: 16, kind: "photo" },
  "logo-view": { softKiB: 16, capKiB: 25, kind: "photo" },
} as const satisfies Record<PhotoSlot, { softKiB: number; capKiB: number; kind: "photo" | "logo" }>;

/** The largest file any slot accepts; the server's request body limit is sized from it. */
export const OWNER_PHOTO_MAX_BYTES = Math.max(...Object.values(PHOTO_SLOT_POLICY).map((policy) => policy.capKiB)) * 1024;

/** Byte cap for one stored owner photo of a slot. */
export function photoSlotByteCap(slot: PhotoSlot): number {
  return PHOTO_SLOT_POLICY[slot].capKiB * 1024;
}

/** A photo that cannot reach the quality floor (SSIM 0.95) within its slot's cap may be stored up to this size instead of
 * losing quality. Photos that reach the floor within the cap never use it. */
export const OWNER_PHOTO_RESCUE_BYTES = 25 * 1024;

/** The largest stored file a slot accepts: its cap, or the rescue size when that is larger. */
export function photoSlotRescueCap(slot: PhotoSlot): number {
  return Math.max(photoSlotByteCap(slot), OWNER_PHOTO_RESCUE_BYTES);
}

/** The JPEG share copy a cover or logo upload may bring for link previews (og:image): WhatsApp shows no AVIF or WebP
 * preview. The owner's browser makes it; the server checks the exact size and SHARE_IMAGE_MAX_BYTES only
 * (media_asset_share_images). Other slots have none. */
export const SHARE_IMAGE_PIXELS = { cover: { width: 1200, height: 630 }, logo: { width: 600, height: 600 } } as const satisfies Partial<Record<PhotoSlot, { width: number; height: number }>>;
export type ShareImageSlot = keyof typeof SHARE_IMAGE_PIXELS;
export const SHARE_IMAGE_MAX_BYTES = 150 * 1024;

export function shareImageSizeOf(slot: PhotoSlot): { width: number; height: number } | undefined {
  return (SHARE_IMAGE_PIXELS as Partial<Record<PhotoSlot, { width: number; height: number }>>)[slot];
}

export function isPhotoSlot(slot: string): slot is PhotoSlot {
  return Object.hasOwn(PHOTO_SLOT_PIXELS, slot);
}
