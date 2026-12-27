// Owns what the Photos screen does to the gallery: add several photos at once (each centred by itself), move, change,
// remove, the extra photos under one, and Undo for the last of these. Every step saves by itself through `update`.
// Excludes drawing the screen (photos-screen.tsx) and the upload itself (../editors/photo-upload.ts).
import { useRef, useState } from "react";
import { ownerRequestErrorCode } from "@/apps/owner/api";
import { PHOTO_SLOT_PIXELS } from "@/apps/owner/media-upload";
import { pick } from "../copy";
import { cropRectangle, type CropRect } from "../editors/photo-crop-screen";
import { imageUrl, photoFileProblem, uploadFailureText, type EditorContext } from "../editors/photo-picker";
import { uploadPhoto, type UploadedPhoto } from "../editors/photo-upload";
import { markFreshUpload, startUpload } from "../fresh-uploads";
import { photoCount } from "../home/part-values";
import type { GalleryImage, ProfileImage, ProfileModel } from "../profile-model";
import { galleryPhotoCount, MAX_GALLERY_EXTRAS, MAX_GALLERY_PHOTOS } from "../validation";

/** Which photo: a card, or one of the extra photos under it. */
export type Spot = { card: number; extra: number | null };
export type Batch = { total: number; done: number; thumbs: string[] };
type Change = (gallery: GalleryImage[]) => GalleryImage[];

/** The photo's own identity: the library photo, or the bundled file of a sample. */
const keyOf = (image: ProfileImage) => image.mediaAssetId ?? image.src;

export function photoAt(gallery: GalleryImage[], spot: Spot): ProfileImage | undefined {
  const card = gallery[spot.card];
  return spot.extra === null ? card : card?.extras?.[spot.extra];
}

/** The gallery with the photo at `spot` replaced; a card keeps its extra photos. */
export function withPhoto(gallery: GalleryImage[], spot: Spot, next: ProfileImage): GalleryImage[] {
  return gallery.map((card, i) => {
    if (i !== spot.card) return card;
    if (spot.extra === null) return { ...next, ...(card.extras ? { extras: card.extras } : {}) };
    return { ...card, extras: (card.extras ?? []).map((extra, j) => (j === spot.extra ? next : extra)) };
  });
}

export function withoutPhoto(gallery: GalleryImage[], spot: Spot): GalleryImage[] {
  if (spot.extra === null) return gallery.filter((_, i) => i !== spot.card);
  return gallery.map((card, i) => (i === spot.card ? { ...card, extras: (card.extras ?? []).filter((_, j) => j !== spot.extra) } : card));
}

export function movedCard(gallery: GalleryImage[], card: number, step: -1 | 1): GalleryImage[] {
  const to = card + step;
  if (!gallery[card] || !gallery[to]) return gallery;
  const next = [...gallery];
  [next[card], next[to]] = [next[to]!, next[card]!];
  return next;
}

/** The photos a new one must differ from: every card, or one card's own photo and those under it. */
export function alreadyThere(gallery: GalleryImage[], under: string | null, photo: ProfileImage): boolean {
  const card = under === null ? undefined : gallery.find((one) => keyOf(one) === under);
  const beside: ProfileImage[] = under === null ? gallery : card ? [card, ...(card.extras ?? [])] : [];
  return beside.some((one) => keyOf(one) === keyOf(photo));
}

/** How many of the chosen files still fit: the gallery's different photos, and under one card its extra photos. */
export function roomFor(gallery: GalleryImage[], card: number | null): number {
  const inGallery = MAX_GALLERY_PHOTOS - galleryPhotoCount(gallery);
  const underCard = card === null ? inGallery : MAX_GALLERY_EXTRAS - (gallery[card]?.extras?.length ?? 0);
  return Math.max(0, Math.min(inGallery, underCard));
}

/** The middle of the photo, in the gallery's shape. */
async function centred(file: File): Promise<CropRect> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const size = PHOTO_SLOT_PIXELS.gallery;
  try { return cropRectangle(bitmap.width, bitmap.height, size.width / size.height, 1, 0, 0); }
  finally { bitmap.close(); }
}

export function useGallery(ctx: EditorContext, gallery: GalleryImage[], update: (change: (model: ProfileModel) => ProfileModel) => Promise<boolean>) {
  const { locale } = ctx;
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const [last, setLast] = useState<{ text: string; revert: Change } | null>(null);
  const [batch, setBatch] = useState<Batch | null>(null);
  const [message, setMessage] = useState("");
  // Files picked on this visit, so "Fit the picture" can start from the whole photo again.
  const originals = useRef(new Map<string, File>());
  const latest = useRef(gallery);
  latest.current = gallery;

  async function apply(change: Change): Promise<boolean> {
    return update((model) => ({ ...model, gallery: latest.current = change(model.gallery) }));
  }
  /** One step the owner took, with how to take it back. */
  async function step(text: string, change: Change, revert: Change) {
    setLast(null); setMessage("");
    if (await apply(change)) setLast({ text, revert });
  }
  async function undo() {
    if (!last) return;
    setLast(null);
    if (await apply(last.revert)) setMessage(t("Undone.", "تم التراجع."));
  }

  /** Sends one photo; `file` is remembered for "Fit the picture". */
  async function send(file: File, crop: CropRect): Promise<ProfileImage> {
    const uploaded = startUpload();
    try {
      const created: UploadedPhoto = await uploadPhoto(ctx, file, "gallery", crop);
      markFreshUpload(created.id);
      originals.current.set(created.id, file);
      return { src: "", alt: "", mediaAssetId: created.id, mediaContentType: created.contentType === "image/webp" ? "image/webp" : "image/avif" };
    } finally { uploaded(); }
  }

  /** Adds the chosen files as new cards, or under the card at `card`. Each is saved as it arrives. */
  async function add(files: File[], card: number | null) {
    if (!files.length || batch) return;
    setLast(null); setMessage("");
    const chosen = files.slice(0, roomFor(latest.current, card));
    if (chosen.length < files.length) {
      setMessage(t(`Only ${chosen.length} of ${files.length} fit. The gallery holds ${MAX_GALLERY_PHOTOS} photos, with ${MAX_GALLERY_EXTRAS} under one.`,
        `يتسع لـ ${chosen.length} من ${files.length} فقط. المعرض يتسع لـ ${MAX_GALLERY_PHOTOS} صورة، و${MAX_GALLERY_EXTRAS} تحت الصورة الواحدة.`));
    }
    if (!chosen.length) return;
    const under = card === null ? null : keyOf(latest.current[card]!);
    const thumbs = chosen.map((file) => URL.createObjectURL(file));
    const added: string[] = [];
    setBatch({ total: chosen.length, done: 0, thumbs });
    let repeats = 0;
    for (const file of chosen) {
      try {
        const problem = await photoFileProblem(file, locale);
        if (problem) { setMessage(`${file.name}: ${problem}`); continue; }
        const photo = await send(file, await centred(file));
        // The same file again is the same stored photo, so a second place for it would only repeat it.
        if (alreadyThere(latest.current, under, photo)) { repeats += 1; continue; }
        // In the page from here on, saved or not: the bar says a failed save, and Undo must still take it out.
        added.push(photo.mediaAssetId!);
        await apply((now) => {
          const at = under === null ? -1 : now.findIndex((one) => keyOf(one) === under);
          const alt = under === null ? t(`Gallery photo ${now.length + 1}`, `صورة ${now.length + 1} من المعرض`) : t("Gallery photo", "صورة من المعرض");
          if (under === null) return [...now, { ...photo, alt }];
          return now.map((one, i) => (i === at ? { ...one, extras: [...(one.extras ?? []), { ...photo, alt }] } : one));
        });
      } catch (error) {
        setMessage(uploadFailureText(error, locale));
        if (ownerRequestErrorCode(error) === "image_count_limit_exceeded" || ownerRequestErrorCode(error) === "offline") break;
      } finally {
        setBatch((now) => now && { ...now, done: now.done + 1 });
      }
    }
    setBatch(null);
    thumbs.forEach((url) => URL.revokeObjectURL(url));
    if (repeats) setMessage(t(`Already there, not added again: ${repeats}.`, `موجودة من قبل ولم تُضف مرة أخرى: ${repeats}.`));
    if (added.length) {
      const isAdded = (image: ProfileImage) => added.includes(image.mediaAssetId ?? "");
      setLast({
        text: added.length === 1 ? t("Photo added.", "أُضيفت الصورة.") : t(`${added.length} photos added.`, `أُضيفت ${photoCount(added.length, "ar")}.`),
        revert: (now) => (under === null ? now.filter((one) => !isAdded(one))
          : now.map((one) => (keyOf(one) === under ? { ...one, extras: (one.extras ?? []).filter((extra) => !isAdded(extra)) } : one))),
      });
    }
  }

  /** One photo the owner uploaded before (or just fitted by hand), as a new card. */
  function addOne(photo: ProfileImage) {
    if (roomFor(latest.current, null) === 0) return;
    const alt = t(`Gallery photo ${latest.current.length + 1}`, `صورة ${latest.current.length + 1} من المعرض`);
    const same = (image: ProfileImage) => keyOf(image) === keyOf(photo);
    if (latest.current.some(same)) { setMessage(t("This photo is already in your gallery.", "هذه الصورة موجودة في معرضك.")); return; }
    void step(t("Photo added.", "أُضيفت الصورة."), (now) => [...now, { ...photo, alt }], (now) => now.filter((one) => !same(one)));
  }

  /** A new photo, from the library or the crop screen, in place of the one at `spot`. */
  function change(spot: Spot, next: ProfileImage) {
    const before = photoAt(latest.current, spot);
    if (!before || keyOf(before) === keyOf(next)) return;
    const old: GalleryImage = { ...before };
    delete old.extras;
    void step(t("Photo changed.", "تغيّرت الصورة."), (now) => withPhoto(now, spot, { ...next, alt: old.alt }), (now) => withPhoto(now, spot, old));
  }

  async function refit(spot: Spot, file: File, crop: CropRect) {
    setMessage(t("Uploading your photo…", "جارٍ رفع صورتك…"));
    try {
      const next = await send(file, crop);
      setMessage("");
      change(spot, next);
    } catch (error) { setMessage(uploadFailureText(error, locale)); }
  }

  /** The file to crop again: the one picked on this visit, or else the stored photo, which can only be cropped tighter. */
  async function fileOf(image: ProfileImage): Promise<File | null> {
    const original = originals.current.get(image.mediaAssetId ?? "");
    if (original) return original;
    try {
      const response = await fetch(imageUrl(ctx, image), { credentials: "same-origin" });
      if (!response.ok) throw new Error("No photo.");
      const blob = await response.blob();
      return new File([blob], "photo", { type: blob.type });
    } catch {
      setMessage(t("This photo could not be opened. Try again.", "تعذر فتح هذه الصورة. حاول مرة أخرى."));
      return null;
    }
  }

  function remove(spot: Spot) {
    const removed = photoAt(latest.current, spot);
    if (!removed) return;
    void step(t("Removed.", "تم الحذف."), (now) => withoutPhoto(now, spot), (now) => {
      if (spot.extra === null) return [...now.slice(0, spot.card), removed, ...now.slice(spot.card)];
      return now.map((card, i) => (i === spot.card
        ? { ...card, extras: [...(card.extras ?? []).slice(0, spot.extra!), removed, ...(card.extras ?? []).slice(spot.extra!)] } : card));
    });
  }

  function move(card: number, direction: -1 | 1) {
    void step(t("Moved.", "تم النقل."), (now) => movedCard(now, card, direction), (now) => movedCard(now, card + direction, direction === 1 ? -1 : 1));
  }

  return { last, batch, message, undo, add, addOne, change, refit, fileOf, remove, move };
}
