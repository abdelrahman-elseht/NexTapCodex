// Owns one gallery photo opened in place: move, change, fit and remove it, and the photos under it, where a pressed one
// offers the same. Excludes what each does to the gallery (use-gallery.ts) and the list it opens from.
import { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { pick } from "../copy";
import { imageUrl, PhotoPicker, type EditorContext } from "../editors/photo-picker";
import type { GalleryImage, ProfileImage } from "../profile-model";
import { MAX_GALLERY_EXTRAS } from "../validation";
import { roomFor, type Spot, type useGallery } from "./use-gallery";

export function OpenPhoto({ ctx, gallery, card, photos, busy, onAdd, onClose, onMoved, onFit }: {
  ctx: EditorContext;
  gallery: GalleryImage[];
  card: number;
  photos: ReturnType<typeof useGallery>;
  busy: boolean;
  onAdd: () => void;
  onClose: () => void;
  /** The photo now sits at another place. */
  onMoved: (card: number) => void;
  onFit: (spot: Spot, image: ProfileImage) => void;
}) {
  const { locale } = ctx;
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const [extra, setExtra] = useState<number | null>(null);
  const [changing, setChanging] = useState<Spot | null>(null);
  const main = gallery[card]!;
  const extras = main.extras ?? [];
  const chosen = extra !== null ? extras[extra] : undefined;
  // The pressed photo's buttons sit under the grid, often below the fold.
  const chosenActions = useRef<HTMLDivElement>(null);
  useEffect(() => { if (extra !== null) chosenActions.current?.scrollIntoView({ block: "nearest" }); }, [extra]);
  const move = (direction: -1 | 1) => { photos.move(card, direction); onMoved(card + direction); };
  const action = "h-12 font-semibold";

  /** Change (from the phone or the library), Fit the picture and Remove, for the card or one photo under it. */
  const actions = (spot: Spot, image: ProfileImage, removed: () => void) => (
    <>
      <Button type="button" variant="secondary" data-help="tour.photo.change" className={action} aria-expanded={changing?.extra === spot.extra} onClick={() => setChanging(changing?.extra === spot.extra ? null : spot)}>{t("Change", "تغيير")}</Button>
      <Button type="button" variant="secondary" data-help="tour.photo.fit" className={action} onClick={() => onFit(spot, image)}>{t("Fit the picture", "ضبط الصورة")}</Button>
      <Button type="button" variant="secondary" data-help="tour.photo.remove" className={cn(action, "text-destructive")} onClick={() => { setChanging(null); photos.remove(spot); removed(); }}>{t("Remove", "حذف")}</Button>
    </>
  );
  const picker = (spot: Spot, image: ProfileImage) => changing?.extra === spot.extra && (
    <PhotoPicker ctx={ctx} slot="gallery" look="inline" active label={t("Photo", "الصورة")} image={image} alt={image.alt}
      onChange={(next) => { setChanging(null); photos.change(spot, next); }} />
  );

  return (
    <div className="grid grid-cols-1 gap-3" data-testid="open-photo">
      <img src={imageUrl(ctx, main)} alt={main.alt} className="aspect-[460/264] w-full rounded-2xl object-cover" />
      <div className="grid grid-cols-2 gap-2">
        {card > 0 && <Button type="button" variant="secondary" data-help="tour.photo.move" className={action} onClick={() => move(-1)}>{t("Move earlier", "تقديم")}</Button>}
        {card < gallery.length - 1 && <Button type="button" variant="secondary" data-help="tour.photo.move" className={action} onClick={() => move(1)}>{t("Move later", "تأخير")}</Button>}
        {actions({ card, extra: null }, main, onClose)}
      </div>
      {picker({ card, extra: null }, main)}
      <p className="text-sm text-muted-foreground">
        {t(`Also shown when pressed (${extras.length} of ${MAX_GALLERY_EXTRAS}). Press one to change or remove it.`, `تظهر أيضًا عند الضغط (${extras.length} من ${MAX_GALLERY_EXTRAS}). اضغط على واحدة لتغييرها أو حذفها.`)}
      </p>
      <ul className="grid grid-cols-3 gap-2">
        {extras.map((image, position) => (
          <li key={position}>
            <button type="button" data-help="tour.photo.extra" aria-label={t(`Photo ${position + 1} under it`, `الصورة ${position + 1} تحتها`)} aria-pressed={extra === position}
              onClick={() => { setChanging(null); setExtra(extra === position ? null : position); }}
              className={cn("block w-full overflow-hidden rounded-lg border-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50", extra === position ? "border-primary" : "border-transparent")}>
              <img src={imageUrl(ctx, image)} alt="" loading="lazy" className="aspect-[460/264] w-full object-cover" />
            </button>
          </li>
        ))}
        {roomFor(gallery, card) > 0 && (
          <li>
            <button type="button" aria-label={t("Add photos under this one", "أضف صورًا تحت هذه الصورة")} disabled={busy} data-help="tour.photo.add" onClick={onAdd}
              className="grid aspect-[460/264] w-full place-content-center rounded-lg border border-dashed border-input outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
              <Plus aria-hidden="true" className="size-5" />
            </button>
          </li>
        )}
      </ul>
      {chosen && extra !== null && (
        <>
          <div ref={chosenActions} className="grid grid-cols-3 gap-2">{actions({ card, extra }, chosen, () => setExtra(null))}</div>
          {picker({ card, extra }, chosen)}
        </>
      )}
    </div>
  );
}
