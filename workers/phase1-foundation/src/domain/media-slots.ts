// Owns the customer-visible photo slot dimensions shared by owner preprocessing and server validation.
export const OWNER_PHOTO_MAX_BYTES = 20_480;
export const PHOTO_SLOT_PIXELS = {
  logo: { width: 99, height: 99 }, sticker: { width: 96, height: 96 }, cover: { width: 390, height: 189 },
  service: { width: 323, height: 226 }, "top-pick": { width: 251, height: 212 }, offer: { width: 251, height: 212 },
  gallery: { width: 230, height: 132 }, branch: { width: 323, height: 226 },
  catalog: { width: 175, height: 220 }, cart: { width: 122, height: 101 },
  "item-window": { width: 326, height: 163 },
};
export type PhotoSlot = keyof typeof PHOTO_SLOT_PIXELS;

export const PHOTO_SLOT_POLICY = {
  logo: { softKiB: [8, 16], capKiB: [8, 16], densities: [1, 2], kind: "logo" },
  sticker: { softKiB: [8, 16], capKiB: [16, 20], densities: [1], kind: "logo" },
  cover: { softKiB: [8, 16], capKiB: [16, 20], densities: [1], kind: "photo" },
  service: { softKiB: [8, 16], capKiB: [16, 16], densities: [1], kind: "photo" },
  "top-pick": { softKiB: [8, 8], capKiB: [16, 16], densities: [1], kind: "photo" },
  offer: { softKiB: [8, 8], capKiB: [16, 16], densities: [1], kind: "photo" },
  gallery: { softKiB: [8, 8], capKiB: [16, 16], densities: [1, 2], kind: "photo" },
  branch: { softKiB: [8, 16], capKiB: [16, 16], densities: [1], kind: "photo" },
  catalog: { softKiB: [8, 8], capKiB: [16, 16], densities: [1, 2], kind: "photo" },
  cart: { softKiB: [8, 8], capKiB: [8, 16], densities: [1], kind: "photo" },
  "item-window": { softKiB: [8, 16], capKiB: [16, 16], densities: [1], kind: "photo" },
} as const;

// Byte cap for one owner photo rendition: the slot's per-density cap, never above the server's OWNER_PHOTO_MAX_BYTES.
export function photoSlotByteCap(slot: PhotoSlot, density: "1x" | "2x"): number {
  return Math.min(OWNER_PHOTO_MAX_BYTES, PHOTO_SLOT_POLICY[slot].capKiB[density === "2x" ? 1 : 0] * 1024);
}

export function isPhotoSlot(slot: string): slot is PhotoSlot {
  return Object.hasOwn(PHOTO_SLOT_PIXELS, slot);
}
