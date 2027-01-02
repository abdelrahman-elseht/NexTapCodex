// Owns the Photos screen (docs/specs/ui-refactor/PAGE_EDITOR_SCREEN.md): the gallery as customers see it, the cover's
// row, and every gallery photo in view with the photos a customer sees after pressing it. A pressed photo opens in place.
// Excludes what each step does to the gallery (use-gallery.ts), the live picture (../picture/) and the Publish bar.
import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { TourButton } from "@/apps/owner/ui";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { pick } from "../copy";
import { PhotoCropScreen } from "../editors/photo-crop-screen";
import { imageUrl, PhotoPicker, type EditorContext } from "../editors/photo-picker";
import { PagePicture } from "../picture/page-picture";
import { GALLERY_CUT } from "../picture/picture-html";
import type { ProfileImage, ProfileModel } from "../profile-model";
import { galleryPhotoCount, MAX_GALLERY_PHOTOS } from "../validation";
import { OpenPhoto } from "./open-photo";
import { roomFor, useGallery, type Spot } from "./use-gallery";

const ACCEPTED = "image/png,image/jpeg,image/webp,image/avif,image/gif";

export type PhotosScreenProps = {
  ctx: EditorContext;
  model: ProfileModel;
  /** Saves a change made to the page as it is now; true when the server took it. */
  update: (change: (model: ProfileModel) => ProfileModel) => Promise<boolean>;
  onBack: () => void;
  onCover: () => void;
  /** The bar's Publish button is there, so it is the one main button and adding photos is the quieter one. */
  publishShown: boolean;
  /** A save failed or clashed: the bar says so, even while a photo is open. */
  troubled: boolean;
  bar: (saved: { onUndo?: (() => void) | undefined; savedText?: string | undefined }) => ReactNode;
};

export function PhotosScreen({ ctx, model, update, onBack, onCover, publishShown, troubled, bar }: PhotosScreenProps) {
  const { locale } = ctx;
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const gallery = model.gallery;
  const photos = useGallery(ctx, gallery, update);
  const [open, setOpen] = useState<number | null>(null);
  const [fitting, setFitting] = useState<{ spot: Spot; file: File } | null>(null);
  const [fromBefore, setFromBefore] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const into = useRef<number | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const shown = open !== null && gallery[open] ? open : null;
  const count = galleryPhotoCount(gallery);
  // An opened photo starts at the top; closing it returns to where the list was.
  const scroller = useRef<HTMLDivElement>(null);
  const listAt = useRef(0);
  const openPhoto = (index: number) => { listAt.current = scroller.current?.scrollTop ?? 0; setOpen(index); };
  useLayoutEffect(() => { if (scroller.current) scroller.current.scrollTop = shown === null ? listAt.current : 0; }, [shown === null]);
  const cover = model.cover;

  /** Opens the phone's own picker; the files go in as new cards, or under the card given. */
  const choose = (card: number | null) => { into.current = card; picker.current?.click(); };
  function picked(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.currentTarget.files ?? [])];
    event.currentTarget.value = "";
    void photos.add(files, into.current);
  }
  const thumb = (image: ProfileImage, className: string) => <img src={imageUrl(ctx, image)} alt="" loading="lazy" className={cn("object-cover", className)} />;
  const addWords = <><Plus aria-hidden="true" />{t("Add photos", "إضافة صور")}</>;
  const full = roomFor(gallery, null) === 0;

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="page-photos">
      <header className="flex shrink-0 items-center gap-1 px-3 pt-2">
        <Button type="button" variant="ghost" size="touch-icon" data-help="part.back" aria-label={t("Back", "رجوع")}
          onClick={() => (shown === null ? onBack() : setOpen(null))}>
          <ChevronLeft aria-hidden="true" className="rtl:-scale-x-100" />
        </Button>
        <h1 ref={heading} tabIndex={-1} className="min-w-0 flex-1 text-lg font-semibold tracking-tight outline-none">{t("Photos", "الصور")}</h1>
        {shown === null ? <TourButton sub="page-photos" /> : <TourButton sub="page-photo" />}
      </header>
      <input ref={picker} type="file" accept={ACCEPTED} multiple className="sr-only" tabIndex={-1} aria-hidden="true" data-testid="photos-input" onChange={picked} />
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto" data-help="photos.fields">
        <div className="mx-auto grid w-full max-w-[430px] grid-cols-1 gap-3 px-4 py-3">
          {gallery.length ? (
            <PagePicture businessId={ctx.businessId} pageId={ctx.pageId} locale={locale} model={model} cut={GALLERY_CUT} testId="photos-picture" help="photos.picture"
              title={t("Your gallery", "معرض صورك")} maxHeight={shown === null ? "30dvh" : "22dvh"} />
          ) : (
            <p data-help="tour.photos.empty" className="rounded-2xl bg-muted p-4 text-center text-sm text-muted-foreground">
              {t("No photos yet. Customers see no gallery until you add one.", "لا توجد صور بعد. لا يظهر معرض للعملاء حتى تضيف صورة.")}
            </p>
          )}
          {shown !== null && photos.message && <p role="status" className="text-sm text-muted-foreground">{photos.message}</p>}
          {shown !== null ? (
            <OpenPhoto key={shown} ctx={ctx} gallery={gallery} card={shown} photos={photos} busy={Boolean(photos.batch)}
              onAdd={() => choose(shown)} onClose={() => setOpen(null)} onMoved={setOpen}
              onFit={(spot, image) => void photos.fileOf(image).then((file) => file && setFitting({ spot, file }))} />
          ) : (
            <>
              <button type="button" data-help="photos.cover" onClick={onCover}
                className="flex min-h-14 w-full items-center gap-2 border-b py-2 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                <span className="font-semibold">{t("Cover photo", "صورة الغلاف")}</span>
                <span className="ms-auto">{cover.src || cover.mediaAssetId ? thumb(cover, "h-11 w-16 rounded-md") : null}</span>
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:-scale-x-100" />
              </button>
              <div className="flex min-h-11 items-center justify-between gap-2">
                <p className="text-sm text-muted-foreground">{t(`${count} of ${MAX_GALLERY_PHOTOS} photos`, `${count} من ${MAX_GALLERY_PHOTOS} صورة`)}</p>
                {publishShown && (
                  <Button type="button" variant="outline" className="min-h-11" data-help="photos.add" disabled={full || Boolean(photos.batch)} onClick={() => choose(null)}>{addWords}</Button>
                )}
              </div>
              {photos.batch && <Uploading batch={photos.batch} locale={locale} />}
              {photos.message && <p role="status" className="text-sm text-muted-foreground">{photos.message}</p>}
              <ul className="grid grid-cols-1 divide-y">
                {gallery.map((card, index) => {
                  const extras = card.extras ?? [];
                  const name = t(`Photo ${index + 1}`, `الصورة ${index + 1}`);
                  return (
                    <li key={index} className="flex gap-3 py-3">
                      <button type="button" aria-label={name} data-help="photos.photo" onClick={() => openPhoto(index)}
                        className="shrink-0 overflow-hidden rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                        {thumb(card, "h-24 w-24 min-[360px]:w-28")}
                      </button>
                      <div className="grid min-w-0 flex-1 content-between gap-1">
                        <p className="text-sm text-muted-foreground">{t("Also shown when pressed", "تظهر أيضًا عند الضغط")}</p>
                        <div className="flex items-center gap-1">
                          {/* A narrow phone (under 360 px) has room for two of them beside the photo, not three. */}
                          {extras.slice(0, 3).map((extra, position) => (
                            <button key={position} type="button" aria-label={name} tabIndex={-1} onClick={() => openPhoto(index)} className={cn("shrink-0 overflow-hidden rounded-lg", position === 2 && "max-[359px]:hidden")}>
                              {thumb(extra, "h-12 w-10 sm:w-11")}
                            </button>
                          ))}
                          {([[3, "max-[359px]:hidden"], [2, "min-[360px]:hidden"]] as const).map(([shownThumbs, hide]) => extras.length > shownThumbs && (
                            <button key={shownThumbs} type="button" aria-label={name} onClick={() => openPhoto(index)} dir="ltr" className={cn("grid h-12 min-w-10 shrink-0 place-content-center rounded-lg bg-muted text-sm font-semibold", hide)}>
                              +{extras.length - shownThumbs}
                            </button>
                          ))}
                          {roomFor(gallery, index) > 0 && (
                            <button type="button" aria-label={t(`Add photos under photo ${index + 1}`, `أضف صورًا تحت الصورة ${index + 1}`)} disabled={Boolean(photos.batch)} data-help="tour.photos.under" onClick={() => choose(index)}
                              className="grid size-12 shrink-0 place-content-center rounded-lg border border-dashed border-input outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                              <Plus aria-hidden="true" className="size-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {full && <span className="sr-only" data-help="photos.full">{t("The gallery is full.", "المعرض ممتلئ.")}</span>}
              {!full && (
                <>
                  <Button type="button" variant="link" className="min-h-11 justify-self-start px-0 underline" aria-expanded={fromBefore} data-help="photos.before" onClick={() => setFromBefore(!fromBefore)}>
                    {t("Use a photo you added before", "استخدم صورة أضفتها من قبل")}
                  </Button>
                  {fromBefore && (
                    <PhotoPicker ctx={ctx} slot="gallery" look="inline" active label={t("Photo", "الصورة")} image={null} alt=""
                      onChange={(next) => { setFromBefore(false); photos.addOne(next); }} />
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>
      {shown !== null ? (
        <div className="shrink-0 border-t bg-background px-4 py-3">
          <div className="mx-auto grid w-full max-w-[430px] gap-2">
            {troubled && bar({})}
            {photos.last && (
              <div role="status" className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
                <span>{photos.last.text}</span>
                <Button type="button" variant="link" className="min-h-11 px-1 font-semibold underline" onClick={() => void photos.undo()}>{t("Undo", "تراجع")}</Button>
              </div>
            )}
            <Button type="button" size="touch-lg" className="w-full text-base font-semibold" data-help="tour.photo.done" onClick={() => setOpen(null)}>{t("Done", "تم")}</Button>
          </div>
        </div>
      ) : (
        <>
          {!publishShown && (
            <div className="shrink-0 px-4 py-3">
              <Button type="button" size="touch-lg" className="mx-auto flex w-full max-w-[430px] text-base font-semibold" data-help="photos.add" disabled={full || Boolean(photos.batch)} onClick={() => choose(null)}>{addWords}</Button>
            </div>
          )}
          {bar(photos.last ? { onUndo: () => void photos.undo(), savedText: `${photos.last.text} ${t("Customers don't see it yet.", "العملاء لا يرونه بعد.")}` } : {})}
        </>
      )}
      {fitting && (
        <PhotoCropScreen file={fitting.file} slot="gallery" locale={locale} onCancel={() => setFitting(null)}
          onConfirm={(crop) => { const { spot, file } = fitting; setFitting(null); void photos.refit(spot, file, crop); }} />
      )}
    </div>
  );
}

function Uploading({ batch, locale }: { batch: NonNullable<ReturnType<typeof useGallery>["batch"]>; locale: EditorContext["locale"] }) {
  const text = pick(locale, `Uploading ${batch.total} ${batch.total === 1 ? "photo" : "photos"}… ${batch.done} done`, `جارٍ رفع الصور… تم ${batch.done} من ${batch.total}`);
  return (
    <div className="grid gap-2">
      <p role="status" className="text-sm font-semibold">{text}</p>
      <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-full bg-muted">
        <span className="block h-full rounded-full bg-primary transition-[width]" style={{ width: `${Math.max(8, (batch.done / batch.total) * 100)}%` }} />
      </span>
      <ul className="grid grid-cols-3 gap-2">
        {batch.thumbs.map((url, index) => (
          <li key={url}><img src={url} alt="" className={cn("aspect-[4/3] w-full rounded-lg object-cover", index >= batch.done && "animate-pulse opacity-60")} /></li>
        ))}
      </ul>
    </div>
  );
}
