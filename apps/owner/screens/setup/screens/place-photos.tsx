// The gallery on the "place" screen: every photo small, "+" to pick several at once, and one photo opened in a window.
// Adding, moving, fitting, removing and Undo are the page editor's Photos screen's (live-editor/photos/); the upload is
// its own, so nothing here is read by the photo reader.
import { useRef, useState, type ChangeEvent } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { pick } from "@/apps/owner/screens/live-editor/copy";
import { PhotoCropScreen } from "@/apps/owner/screens/live-editor/editors/photo-crop-screen";
import { imageUrl, photoFileProblem } from "@/apps/owner/screens/live-editor/editors/photo-picker";
import { OpenPhoto } from "@/apps/owner/screens/live-editor/photos/open-photo";
import { roomFor, useGallery, type Spot } from "@/apps/owner/screens/live-editor/photos/use-gallery";
import { galleryPhotoCount } from "@/apps/owner/screens/live-editor/validation";
import { arCount, enCount } from "@/apps/shared/plural";
import { bySize, MAX_PHOTO_BYTES, megabytes } from "../reading-files";
import { useSetup } from "../step";
import { SetupSheet } from "./setup-sheet";

const ACCEPTED = "image/png,image/jpeg,image/webp,image/avif,image/gif";

export function PlacePhotos() {
  const { ctx, locale, model, update } = useSetup();
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const gallery = model.gallery;
  const photos = useGallery(ctx, gallery, async (change) => { update(change); return true; });
  const [open, setOpen] = useState<number | null>(null);
  const [fitting, setFitting] = useState<{ spot: Spot; file: File } | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  /** The photo the picked files go under; none adds new ones. */
  const into = useRef<number | null>(null);
  const shown = open !== null && gallery[open] ? open : null;
  const count = galleryPhotoCount(gallery);
  /** Why each picked file that was not taken was not, all of them at once. */
  const [refused, setRefused] = useState<string[]>([]);
  const [checking, setChecking] = useState(false);
  const busy = checking || Boolean(photos.batch);
  const tooBigLine = (count: number) => t(`${enCount(count, "photo")} over ${megabytes(MAX_PHOTO_BYTES)} MB, so left out.`,
    `لم نستخدم ${arCount(count, ["صورة واحدة", "صورتين", "صور", "صورة"])} لأن حجمها أكبر من ${megabytes(MAX_PHOTO_BYTES)} ميجابايت.`);

  const choose = (card: number | null) => { into.current = card; picker.current?.click(); };
  function picked(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.currentTarget.files ?? [])];
    event.currentTarget.value = "";
    void take(files, into.current);
  }
  /** The setup's size limit and the page editor's file check first, then only the good ones go up. */
  async function take(files: File[], card: number | null) {
    if (!files.length || busy) return;
    setRefused([]); setChecking(true);
    const { fits, tooBig } = bySize(files);
    const good: File[] = [];
    const reasons = tooBig.length ? [tooBigLine(tooBig.length)] : [];
    for (const file of fits) {
      const problem = await photoFileProblem(file, locale);
      if (problem) reasons.push(`${file.name}: ${problem}`); else good.push(file);
    }
    setRefused(reasons); setChecking(false);
    await photos.add(good, card);
  }
  /** "Change" in the photo window takes its file with the page editor's own picker; the size limit is applied before it. */
  function guardSize(event: ChangeEvent<HTMLDivElement>) {
    const input = event.target as unknown as HTMLInputElement;
    if (input.type !== "file" || !input.files?.length) return;
    const { tooBig } = bySize([...input.files]);
    setRefused(tooBig.length ? [tooBigLine(tooBig.length)] : []);
    if (!tooBig.length) return;
    event.stopPropagation();
    input.value = "";
  }
  const undo = photos.last && (
    <div role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
      <span>{photos.last.text}</span>
      <Button type="button" variant="link" className="min-h-11 px-1 font-semibold underline" onClick={() => void photos.undo()}>{t("Undo", "تراجع")}</Button>
    </div>
  );

  const refusals = refused.length > 0 && <div role="status" className="grid gap-1 text-sm text-destructive">{refused.map((line, index) => <p key={index} className="break-words">{line}</p>)}</div>;

  return (
    <section className="grid gap-2" aria-label={t("Photos in your gallery", "صور المعرض")}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="text-sm font-semibold text-muted-foreground">{count ? t(`Photos in your gallery · ${count}`, `صور المعرض · ${count}`) : t("Photos in your gallery", "صور المعرض")}</h2>
        <p className="text-xs text-muted-foreground">{t("Pick several at once", "اختر عدة صور معًا")}</p>
      </div>
      <input ref={picker} type="file" accept={ACCEPTED} multiple className="sr-only" tabIndex={-1} aria-hidden="true" data-testid="setup-gallery-input" onChange={picked} />
      <ul className="grid grid-cols-5 gap-2" data-gallery>
        {gallery.map((card, index) => (
          <li key={index}>
            <button type="button" aria-label={t(`Photo ${index + 1}`, `الصورة ${index + 1}`)} onClick={() => setOpen(index)}
              className="block w-full overflow-hidden rounded-xl outline-none transition-transform active:scale-95 focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none">
              <img src={imageUrl(ctx, card)} alt="" loading="lazy" className="aspect-square w-full object-cover" />
            </button>
          </li>
        ))}
        {/* the photos on their way up, from the phone's own copy */}
        {photos.batch?.thumbs.slice(photos.batch.done).map((url) => (
          <li key={url}><img src={url} alt="" className="aspect-square w-full animate-pulse rounded-xl object-cover opacity-60" /></li>
        ))}
        {roomFor(gallery, null) > 0 && (
          <li>
            <button type="button" data-add-photos data-help="tour.setup.place.photos" aria-label={t("Add photos", "إضافة صور")} disabled={busy} onClick={() => choose(null)}
              className={cn("grid aspect-square w-full place-content-center rounded-xl bg-muted outline-none transition-transform active:scale-95 focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none", busy && "opacity-50")}>
              <Plus aria-hidden="true" className="size-6" />
            </button>
          </li>
        )}
      </ul>
      {photos.batch && <p role="status" className="text-sm font-semibold">{t(`Uploading your photos… ${photos.batch.done} of ${photos.batch.total} done`, `جارٍ رفع صورك… تم ${photos.batch.done} من ${photos.batch.total}`)}</p>}
      {shown === null && refusals}
      {shown === null && photos.message && <p role="status" className="text-sm text-muted-foreground">{photos.message}</p>}
      {shown === null && undo}
      <SetupSheet open={shown !== null && !fitting} locale={locale} title={t("Photo", "الصورة")} onClose={() => setOpen(null)}>
        {shown !== null && (
          <div className="contents" onChangeCapture={guardSize}>
            <OpenPhoto key={shown} ctx={ctx} gallery={gallery} card={shown} photos={photos} busy={busy}
              onAdd={() => choose(shown)} onClose={() => setOpen(null)} onMoved={setOpen}
              onFit={(spot, image) => void photos.fileOf(image).then((file) => file && setFitting({ spot, file }))} />
            {refusals}
            {photos.message && <p role="status" className="text-sm text-muted-foreground">{photos.message}</p>}
            {undo}
            <Button type="button" size="touch" className="h-[52px] rounded-xl text-base font-semibold" onClick={() => setOpen(null)}>{t("Done", "تم")}</Button>
          </div>
        )}
      </SetupSheet>
      {fitting && (
        <PhotoCropScreen file={fitting.file} slot="gallery" locale={locale} onCancel={() => setFitting(null)}
          onConfirm={(crop) => { const { spot, file } = fitting; setFitting(null); void photos.refit(spot, file, crop); }} />
      )}
    </section>
  );
}
