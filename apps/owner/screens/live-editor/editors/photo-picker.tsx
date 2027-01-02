// Owns choosing a private media photo for one profile image field: pick from the page library or upload a new file.
// Excludes card layout and the media screen (screens/media.tsx); uses the owner media endpoints and upload preparation.
import { createContext, useContext, useEffect, useRef, useState, type ChangeEvent, type MouseEvent, type ReactNode } from "react";
import { ImagePlus } from "lucide-react";
import { ownerGet, ownerPath, ownerRequestErrorCode } from "@/apps/owner/api";
import { COMPANION_SLOTS, OwnerMediaUploadError, PHOTO_SLOT_PIXELS, type PhotoSlot } from "@/apps/owner/media-upload";
import { Button, buttonVariants } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { PhotoCropScreen, type CropRect } from "./photo-crop-screen";
import { uploadPhoto } from "./photo-upload";
import { pick, type Locale } from "../copy";
import { arCount } from "@/apps/shared/plural";
import type { ProfileImage } from "../profile-model";
import type { OfferStart } from "./offer-start";
import type { PageCurrency } from "@/workers/phase1-foundation/src/domain/profile-visitor-settings";
import { markFreshUpload, removeFreshUploads, startUpload } from "../fresh-uploads";

/** `currency` is the page currency for price labels (editors/currency.ts); absent means EGP. */
export type EditorContext = { businessId: string; pageId: string; locale: Locale; currency?: PageCurrency;
  /** The page's business type, for the type's default wording in placeholders (domain/business-type-wording.ts). */
  presetId?: string | null;
  /** The café's time zone, for times typed in a window; absent means Cairo. */
  timeZone?: string;
  /** The draft's checkout offers, so deleting a product can say which offers name it. */
  orderDeals?: ReadonlyArray<{ productIds?: string[]; freeIds?: string[] }>;
  /** Sales "What to do" opened an offer form: what to fill it with. */
  offerStart?: OfferStart };

/** A library photo. Each upload is made for one spot, so the library shows only photos of the spot's exact size. */
type LibraryAsset = { id: string; contentType: string; companionAssetId?: string | null; width?: number | null; height?: number | null };

function fitsSlot(asset: LibraryAsset, slot: PhotoSlot): boolean {
  const size = PHOTO_SLOT_PIXELS[slot];
  if (typeof asset.width !== "number" || typeof asset.height !== "number") return false;
  // A product photo needs its item-window file and a logo its larger file, so a library photo without one is left out.
  return asset.width === size.width && asset.height === size.height && (!(slot in COMPANION_SLOTS) || Boolean(asset.companionAssetId));
}

/** One upload in progress: the card crop first, then for a product the item-window crop of the same file. */
type CropStep = { file: File; card?: CropRect };

const ALLOWED_TYPES = ["image/avif", "image/webp"] as const;
const ACCEPTED = "image/png,image/jpeg,image/webp,image/avif,image/gif";
/** Raster formats the browser can decode and compress; SVG and others are refused before processing. */
const UPLOAD_TYPES = ["image/png", "image/jpeg", "image/webp", "image/avif", "image/gif"] as const;

const unreadable = (locale: Locale) => pick(locale, "This photo couldn't be prepared. Try another photo.", "تعذّر تجهيز هذه الصورة. جرّب صورة أخرى.");
const wrongType = (locale: Locale) => pick(locale, "Use a PNG, JPG or WebP photo.", "استخدم صورة بصيغة PNG أو JPG أو WebP.");

/** Why a chosen file cannot be cropped, or null: a wrong type, or a file the browser cannot read as a picture (the crop
 *  screen would open on it with Confirm stuck). */
export async function photoFileProblem(file: File, locale: Locale): Promise<string | null> {
  if (!(UPLOAD_TYPES as readonly string[]).includes(file.type)) return wrongType(locale);
  try {
    (await createImageBitmap(file)).close();
    return null;
  } catch {
    return unreadable(locale);
  }
}

/** A small picture of the owner's crop, drawn at once so the photo shows while the slot files are still being made. */
async function cropPreview(file: File, crop: CropRect): Promise<string> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const width = crop.w * bitmap.width; const height = crop.h * bitmap.height;
    const scale = Math.min(1, 240 / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale)); canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext("2d")?.drawImage(bitmap, crop.x * bitmap.width, crop.y * bitmap.height, width, height, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.8));
    if (!blob) throw new Error("No preview.");
    return URL.createObjectURL(blob);
  } finally { bitmap.close(); }
}

/** Why a photo didn't upload, in words the owner can act on (job 7: every refusal said "Try a smaller photo", and over the
 * plan's photo limit the editor then showed only "Choose a photo for the gallery."). */
export function uploadFailureText(error: unknown, locale: Locale): string {
  if (error instanceof OwnerMediaUploadError) {
    return error.reason === "unsupported" ? pick(locale, "This browser cannot prepare the photo. Try another photo.", "لا يستطيع هذا المتصفح تجهيز الصورة. جرّب صورة أخرى.")
      : error.reason === "too_large" ? pick(locale, "This photo is too large to prepare. Try a smaller photo.", "هذه الصورة أكبر من أن تُجهّز. جرّب صورة أصغر.")
      : unreadable(locale);
  }
  const code = ownerRequestErrorCode(error);
  if (code === "image_count_limit_exceeded") return pick(locale, "You've reached the photo limit for your plan, so this photo wasn't added. Remove a photo first, or ask NexTap about a bigger plan.",
    "وصلت إلى حد الصور في باقتك، لذلك لم تُضف هذه الصورة. احذف صورة أولًا أو اسأل NexTap عن باقة أكبر.");
  if (code === "offline") return pick(locale, "The photo did not upload because the connection dropped. Try again.", "لم تُرفع الصورة لأن الاتصال انقطع. حاول مرة أخرى.");
  if (code === "unsupported_or_mismatched_media_type") return pick(locale, "This file type isn't supported. Use a JPEG, PNG or WebP photo.", "نوع الملف غير مدعوم. استخدم صورة JPEG أو PNG أو WebP.");
  if (code === "feature_not_entitled" || code === "forbidden") return pick(locale, "You can't add photos here. Ask the business owner.", "لا يمكنك إضافة صور هنا. اسأل مالك النشاط.");
  return pick(locale, "The photo did not upload. Try again, or try a smaller photo.", "لم تُرفع الصورة. حاول مرة أخرى أو جرّب صورة أصغر.");
}

/** Set by a screen that knows the page's photos (../../catalog/photo-room.ts): whether `next` (null: a new upload) in
 *  place of `current` would go over the plan's limit. Where unset, the Worker's refusal is what says it. */
export const PhotoRoom = createContext<{ limit: number; over: (current: string | null, next: string | null) => boolean } | null>(null);

export const noRoomText = (limit: number, locale: Locale): string => pick(locale,
  `Your plan allows ${limit} photos on a page and they are all used, so this photo wasn't added. Remove a photo first, or ask NexTap about a bigger plan.`,
  `تسمح باقتك بـ ${arCount(limit, ["صورة واحدة", "صورتين", "صور", "صورة"])} في الصفحة وكلها مستخدمة، لذلك لم تُضف هذه الصورة. احذف صورة أولًا أو اسأل NexTap عن باقة أكبر.`);

function isAllowedType(value: string): value is "image/avif" | "image/webp" {
  return (ALLOWED_TYPES as readonly string[]).includes(value);
}

/** Preview URL for an image: private media goes through the owner preview route, bundled assets through /profile-assets. */
export function imageUrl(ctx: EditorContext, image: ProfileImage | null): string {
  if (!image) return "";
  if (image.mediaAssetId && image.mediaContentType) {
    const extension = image.mediaContentType === "image/webp" ? "webp" : "avif";
    return ownerPath(ctx.businessId, ctx.pageId, `/preview/media/${encodeURIComponent(image.mediaAssetId)}.${extension}`);
  }
  if (!image.src) return "";
  if (/^https:\/\//.test(image.src)) return image.src;
  return `/profile-assets/${image.src.replace(/^\/+/, "").replace(/^profile-assets\//, "")}`;
}

/** libraryLabel: a heading over the library photos (absent: none). windowCrop false: a catalog-slot photo skips the second,
 * item-window crop (its window file is centred on the card crop), for a photo no item window shows, such as a category's.
 * look: how the chosen photo and its button sit (absent: a thumbnail beside the button). "wide" is a banner with the button
 * on it, as on a product's page; "tile" is one square to press, as in the new product window, with `beside` next to it. */
export function PhotoPicker({ ctx, label, image, alt, slot, onChange, libraryLabel, windowCrop = true, removable = false, look, beside, caption = false, active = false, onShown, onFailed }: {
  ctx: EditorContext;
  label: string;
  image: ProfileImage | null;
  alt: string;
  slot: PhotoSlot;
  onChange: (next: ProfileImage) => void;
  libraryLabel?: string;
  windowCrop?: boolean;
  /** "Remove photo" in the panel, for a place that can stand without one. It only takes the photo off this place. */
  removable?: boolean;
  /** inline: no thumbnail and no panel to open; an upload button over the owner's photos, for a row that is open (`active`). */
  look?: "wide" | "tile" | "inline" | undefined;
  beside?: ReactNode;
  /** tile: "Choose photo" or "Change photo" written under the square. */
  caption?: boolean;
  active?: boolean;
  /** What the field shows now, for a caller that draws it: the new photo while it uploads (`sending`), else the saved one. */
  onShown?: (url: string, sending: boolean) => void;
  /** Told when an upload did not go through; the reason is shown by the picker itself. */
  onFailed?: () => void;
}) {
  const { locale } = ctx;
  const [open, setOpen] = useState(false);
  const [assets, setAssets] = useState<LibraryAsset[] | null>(null);
  const [busy, setBusy] = useState(false);
  // A refusal is kept as words still to be said, so it follows the app's language when that is switched.
  const [message, setMessage] = useState<string | ((locale: Locale) => string)>("");
  const said = typeof message === "function" ? message(locale) : message;
  const [cropStep, setCropStep] = useState<CropStep | null>(null);
  // The owner's crop, shown in the thumbnail while the photo is prepared and uploaded in the background.
  const [pendingUrl, setPendingUrl] = useState("");
  const uploadRun = useRef(0);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => () => { if (pendingUrl) URL.revokeObjectURL(pendingUrl); }, [pendingUrl]);
  const cropFile = cropStep?.file ?? null;
  const chooseButton = useRef<HTMLButtonElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const room = useContext(PhotoRoom);
  const wasCropping = useRef(false);
  // A saved photo id carries no content type, which sets the preview extension; the library supplies it.
  const needsType = Boolean(image?.mediaAssetId && !image.mediaContentType);
  const knownType = needsType ? assets?.find((asset) => asset.id === image?.mediaAssetId)?.contentType : undefined;
  const url = imageUrl(ctx, image && knownType && isAllowedType(knownType) ? { ...image, mediaContentType: knownType } : image);

  useEffect(() => {
    if ((!open && !active && !needsType) || assets) return;
    let cancelled = false;
    ownerGet<{ assets: LibraryAsset[] }>(ctx.businessId, ctx.pageId, "/media")
      .then((result) => { if (!cancelled) setAssets(result.assets); })
      .catch(() => { if (!cancelled) setAssets([]); if (!cancelled) setMessage(pick(locale, "Your photo library could not load. Try again or upload a photo.", "تعذر تحميل مكتبة الصور. حاول مرة أخرى أو ارفع صورة.")); });
    return () => { cancelled = true; };
  }, [open, active, needsType, assets, ctx.businessId, ctx.pageId, locale]);
  const shownRef = useRef(onShown);
  shownRef.current = onShown;
  useEffect(() => shownRef.current?.(pendingUrl || url, Boolean(pendingUrl)), [pendingUrl, url]);

  useEffect(() => {
    if (cropFile) wasCropping.current = true;
    else if (wasCropping.current) {
      wasCropping.current = false;
      chooseButton.current?.focus();
    }
  }, [cropFile]);

  /** A photo that would not fit is refused here, with the reason, so it never joins what Save sends. */
  function refused(next: string | null): boolean {
    if (!room?.over(image?.mediaAssetId ?? null, next)) return false;
    setMessage(() => (now: Locale) => noRoomText(room.limit, now));
    return true;
  }
  /** On the file box: its chooser does not open when a new photo would not fit. */
  const beforeChoosing = (event: MouseEvent<HTMLInputElement>) => { if (refused(null)) event.preventDefault(); };

  function choose(asset: LibraryAsset) {
    if (!isAllowedType(asset.contentType)) {
      setMessage(pick(locale, "This photo format cannot be shown. Choose another photo.", "لا يمكن عرض صيغة هذه الصورة. اختر صورة أخرى."));
      return;
    }
    onChange({ src: "", alt, mediaAssetId: asset.id, mediaContentType: asset.contentType });
    setMessage("");
    setOpen(false);
  }

  async function upload(file: File, crop: CropRect, windowCrop?: CropRect) {
    if (!(UPLOAD_TYPES as readonly string[]).includes(file.type)) {
      setMessage(wrongType(locale));
      return;
    }
    setBusy(true);
    setMessage(pick(locale, "Preparing photo…", "جارٍ تجهيز الصورة…"));
    // Show the new photo at once and close the panel; preparing and uploading go on in the background.
    const run = ++uploadRun.current;
    void cropPreview(file, crop).then((preview) => {
      if (uploadRun.current !== run) { URL.revokeObjectURL(preview); return; }
      setPendingUrl(preview); setOpen(false);
    }).catch(() => undefined);
    const uploaded = startUpload();
    try {
      const created = await uploadPhoto(ctx, file, slot, crop, windowCrop, () => setMessage(pick(locale, "Uploading photo…", "جارٍ رفع الصورة…")));
      markFreshUpload(created.id);
      // The editor was closed while this uploaded: nothing will use the photo, so don't keep it.
      if (!mounted.current) { void removeFreshUploads(ctx.businessId, ctx.pageId, [created.id]); return; }
      setAssets(null);
      choose(created);
    } catch (error) {
      setMessage(() => (now: Locale) => uploadFailureText(error, now));
      onFailed?.();
    } finally {
      uploaded();
      if (uploadRun.current === run) uploadRun.current += 1;
      setBusy(false);
      setPendingUrl("");
    }
  }

  function pickFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    void photoFileProblem(file, locale).then((problem) => {
      setMessage(problem ?? "");
      if (!problem && mounted.current) setCropStep({ file });
    });
  }

  /** The owner's photos that fit this spot; pressing one uses it. */
  const library = (columns: string) => {
      const fitting = assets?.filter((asset) => fitsSlot(asset, slot)) ?? null;
      return fitting === null ? (
      <p className="text-sm text-muted-foreground">{pick(locale, "Loading your photos…", "جارٍ تحميل صورك…")}</p>
    ) : fitting.length === 0 ? (
      <p className="text-sm text-muted-foreground">{pick(locale, "No photos yet. Upload one above.", "لا توجد صور بعد. ارفع صورة من الأعلى.")}</p>
    ) : (
      <ul className={cn("grid gap-2", columns)}>
        {fitting.map((asset) => {
          const selected = image?.mediaAssetId === asset.id;
          return (
            <li key={asset.id}>
              <button
                type="button"
                aria-label={pick(locale, "Use this photo", "استخدام هذه الصورة")}
                aria-pressed={selected}
                onClick={() => { if (!refused(asset.id)) choose(asset); }}
                className={cn("block aspect-square w-full overflow-hidden rounded-lg border-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50", selected ? "border-primary" : "border-transparent")}
              >
                <img
                  src={imageUrl(ctx, { src: "", alt, mediaAssetId: asset.id, mediaContentType: isAllowedType(asset.contentType) ? asset.contentType : undefined })}
                  alt=""
                  className="size-full object-cover"
                />
              </button>
            </li>
          );
        })}
      </ul>
    );
  };

  const picture = pendingUrl ? <img src={pendingUrl} alt="" aria-busy="true" className="size-full animate-pulse object-cover" />
    : url ? <img src={url} alt="" className="size-full object-cover" /> : <ImagePlus aria-hidden="true" className="size-6 text-muted-foreground" />;
  const press = () => setOpen((value) => !value);
  const chooseWords = url ? pick(locale, "Change photo", "تغيير الصورة") : pick(locale, "Choose photo", "اختيار صورة");

  return (
    <div className={cn("grid gap-2", look === "tile" && "content-start")} data-help={`photo.${slot}`}>
      <span className={cn("text-sm font-medium", look && "sr-only")}>{label}</span>
      {look === "inline" ? <div className="grid gap-3">
        <input ref={fileInput} type="file" accept={ACCEPTED} disabled={busy} className="sr-only" tabIndex={-1} aria-hidden="true" onClick={beforeChoosing} onChange={pickFile} />
        <Button ref={chooseButton} type="button" size="touch-lg" className="w-full font-semibold" disabled={busy} onClick={() => fileInput.current?.click()}>
          {pick(locale, "Take or upload a photo", "التقط أو ارفع صورة")}
        </Button>
        {said && <p role="status" className="text-sm text-muted-foreground">{said}</p>}
        <span className="text-sm text-muted-foreground">{pick(locale, "Your photos", "صورك")}</span>
        {library("grid-cols-4")}
      </div> : look === "tile" ? <div className="flex items-start gap-3"><div data-help="tour.photo.tile" className="grid shrink-0 justify-items-center"><button ref={chooseButton} type="button" aria-expanded={open} aria-label={chooseWords} onClick={press}
        className={cn("flex size-24 shrink-0 flex-col items-center justify-center gap-1 overflow-hidden rounded-xl bg-muted text-xs font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50", !url && !pendingUrl && "border border-dashed border-input bg-transparent")}>
        {url || pendingUrl ? picture : <>{picture}<span>{pick(locale, "Add photo", "أضف صورة")}</span></>}
      </button>{caption && <Button type="button" variant="link" className="min-h-11 px-0 font-semibold text-foreground underline" tabIndex={-1} aria-hidden="true" onClick={press}>{chooseWords}</Button>}</div><div className="grid min-w-0 flex-1 gap-2">{beside}</div></div>
      : look === "wide" ? <div className="relative">
        <div className="flex h-40 w-full items-center justify-center overflow-hidden rounded-2xl bg-muted">{picture}</div>
        <Button ref={chooseButton} type="button" variant="secondary" size="touch" className="absolute end-3 bottom-3 bg-background shadow-sm" aria-expanded={open} onClick={press}>{chooseWords}</Button>
      </div>
      : <div className="flex items-center gap-3">
        <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-muted">{picture}</div>
        <Button ref={chooseButton} type="button" variant="outline" className="min-h-11" aria-expanded={open} onClick={press}>{chooseWords}</Button>
      </div>}
      {open && (
        <div className="grid gap-3 rounded-xl border p-3">
          {/* The browser's own file box is never shown: the button is its label. */}
          <label className={cn(buttonVariants({ variant: "outline", size: "touch" }), "w-full cursor-pointer font-semibold focus-within:ring-3 focus-within:ring-ring/50", busy && "pointer-events-none opacity-50")}>
            {pick(locale, "Upload a new photo", "رفع صورة جديدة")}
            <input type="file" accept={ACCEPTED} disabled={busy} className="sr-only" onClick={beforeChoosing} onChange={pickFile} />
          </label>
          {removable && image?.mediaAssetId && !busy && <Button type="button" variant="ghost" size="touch" className="w-full text-destructive hover:text-destructive"
            onClick={() => { onChange({ src: "", alt }); setMessage(""); setOpen(false); chooseButton.current?.focus(); }}>{pick(locale, "Remove photo", "إزالة الصورة")}</Button>}
          {said && <p role="status" className="text-sm text-muted-foreground">{said}</p>}
          {libraryLabel && <span className="text-sm">{libraryLabel}</span>}
          {library("grid-cols-3")}
        </div>
      )}
      {!open && look !== "inline" && said && <p role="status" className="text-sm text-muted-foreground">{said}</p>}
      {cropStep && !cropStep.card && <PhotoCropScreen key="card" file={cropStep.file} slot={slot} locale={locale} onCancel={() => setCropStep(null)} onConfirm={(crop) => {
        if (slot === "catalog" && windowCrop) { setCropStep({ file: cropStep.file, card: crop }); return; }
        setCropStep(null);
        void upload(cropStep.file, crop);
      }} />}
      {cropStep?.card && <PhotoCropScreen
        key="window"
        file={cropStep.file}
        slot={COMPANION_SLOTS.catalog}
        locale={locale}
        title={pick(locale, "Crop for the item window", "اقتصاص نافذة المنتج")}
        hint={pick(locale, "This wide crop shows when a customer opens the product.", "يظهر هذا الاقتصاص العريض عندما يفتح العميل المنتج.")}
        initialCenter={{ x: cropStep.card.x + cropStep.card.w / 2, y: cropStep.card.y + cropStep.card.h / 2 }}
        onCancel={() => setCropStep(null)}
        onConfirm={(windowCrop) => {
          const { file, card } = cropStep;
          setCropStep(null);
          void upload(file, card!, windowCrop);
        }}
      />}
    </div>
  );
}
