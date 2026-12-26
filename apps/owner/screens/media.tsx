import { ownerRequest, ownerGet, ownerPath } from "../api";
// Owner route screen: the page's photo library. Photos are added from the place they belong (catalog item, cover, logo,
// gallery, offer) through live-editor/editors/photo-picker.tsx, which crops them to that spot's fixed size; this screen
// only shows them, says what each one is for, and deletes photos the page no longer uses.
import { useEffect, useState } from "react";
import { Image, Trash2 } from "lucide-react";
import { EmptyState, LoadingState, ErrorState } from "@/apps/shared/data-state";
import { Button } from "@/apps/shared/components/ui/button";
import { labels, asError, PageHeader, Frame } from "../ui";
import type { ContextProps } from "../types";
import { PHOTO_SLOT_PIXELS } from "@/apps/owner/media-upload";
import { arCount } from "@/apps/shared/plural";

type LibraryAsset = {
  id: string;
  contentType: string;
  byteLength: number;
  referencesCount: number;
  width?: number | null;
  height?: number | null;
  /** The title (JSON by language) of the item or category that uses the photo. */
  itemTitle?: string | null;
  /** The live page shows it, also when the saved draft no longer does. */
  onLivePage?: number;
};

export default function Media({ businessId, pageId, locale }: ContextProps) {
  const en = locale === "en";
  const [assets, setAssets] = useState<LibraryAsset[]>([]);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState("");
  const [notice, setNotice] = useState("");
  async function load() {
    setLoading(true);
    setError(null);
    try {
      setAssets((await ownerGet<{ assets: LibraryAsset[] }>(businessId, pageId, "/media")).assets);
    } catch (e) {
      setError(asError(e));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, [businessId, pageId]);
  const [deleteState, setDeleteState] = useState("idle"); // told to lessons (help/)
  async function remove(asset: LibraryAsset) {
    if (deleting) return;
    if (!window.confirm(en ? "Delete this photo? This can't be undone." : "حذف هذه الصورة؟ لا يمكن التراجع عن ذلك.")) return;
    setDeleting(asset.id);
    setDeleteState("saving");
    setNotice("");
    try {
      await ownerRequest<void>(ownerPath(businessId, pageId, `/media/${encodeURIComponent(asset.id)}`), { method: "DELETE" });
      setAssets((current) => current.filter((item) => item.id !== asset.id));
      setNotice(en ? "Photo deleted." : "تم حذف الصورة.");
      setDeleteState("saved");
    } catch (e) {
      setNotice(asError(e).message);
      setDeleteState("failed");
    } finally {
      setDeleting("");
    }
  }
  return (
    <div data-testid="owner-main" data-page="owner-media" data-help="media.screen">
      <PageHeader
        title={labels[locale].media}
        data-help="tour.media.about"
        description={en
          ? "Add a photo from where it goes (an item, the cover, the logo) so it gets the right crop. Here you delete unused photos. To delete a used one, first change it where it is used."
          : "أضف الصورة من مكانها (صنف، الغلاف، الشعار) لتأخذ القص المناسب. هنا تحذف الصور غير المستخدمة. لحذف صورة مستخدمة، غيّرها أولًا من مكانها."}
      />
      {notice && (
        <p role="status" className="mb-3 text-sm">
          {notice}
        </p>
      )}
      <Frame title={en ? "Photo library" : "مكتبة الصور"} data-help="tour.media.library">
        {loading ? (
          <LoadingState label={en ? "Loading photos" : "جارٍ تحميل الصور"} />
        ) : error ? (
          <ErrorState error={{ code: "media_load_failed", message: error.message }} onRetry={() => void load()} />
        ) : !assets.length ? (
          <EmptyState
            title={en ? "No photos yet" : "لا توجد صور بعد"}
            description={en
              ? "Photos you add to items, the cover, the logo or the gallery show here."
              : "الصور التي تضيفها للأصناف أو الغلاف أو الشعار أو المعرض تظهر هنا."}
          />
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {assets.map((asset) => {
              const thumb = thumbUrl(businessId, pageId, asset);
              return (
                <li key={asset.id} className="grid content-start gap-1.5" data-media-asset={asset.id}>
                  <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-md bg-muted">
                    {thumb
                      ? <img src={thumb} alt="" loading="lazy" decoding="async" className="size-full object-contain" />
                      : <Image aria-hidden="true" className="size-6 text-muted-foreground" />}
                  </div>
                  <span dir="auto" className="truncate text-start text-sm font-medium">{mediaName(asset, locale)}</span>
                  <span className="text-xs text-muted-foreground">{mediaDetails(asset, locale)}</span>
                  {asset.referencesCount === 0 && !asset.onLivePage && (
                    <Button type="button" size="sm" variant="outline" className="justify-self-start" data-help="tour.media.delete" disabled={Boolean(deleting)}
                      onClick={() => void remove(asset)}>
                      <Trash2 aria-hidden="true" />
                      {deleting === asset.id ? (en ? "Deleting…" : "جارٍ الحذف…") : (en ? "Delete" : "حذف")}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Frame>
      {/* For lessons (help/): the pressed button is gone once its photo is deleted, and there may be none to delete. */}
      <span hidden data-help-report="tour.media.delete" data-help-state={deleteState} />
      {!loading && !error && !assets.some((asset) => asset.referencesCount === 0 && !asset.onLivePage) && <span className="sr-only" data-help="media.none">{en ? "No unused photo." : "لا توجد صورة غير مستخدمة."}</span>}
    </div>
  );
}

/** The small picture of a library photo, through the owner preview route (WebP and AVIF only). */
function thumbUrl(businessId: string, pageId: string, asset: LibraryAsset): string {
  const extension = asset.contentType === "image/webp" ? "webp" : asset.contentType === "image/avif" ? "avif" : "";
  return extension ? ownerPath(businessId, pageId, `/preview/media/${encodeURIComponent(asset.id)}.${extension}`) : "";
}

const slotNames: Record<string, { en: string; ar: string }> = {
  logo: { en: "Logo", ar: "الشعار" },
  sticker: { en: "Offer sticker", ar: "ملصق العرض" },
  cover: { en: "Cover photo", ar: "صورة الغلاف" },
  service: { en: "Service or branch photo", ar: "صورة خدمة أو فرع" },
  branch: { en: "Service or branch photo", ar: "صورة خدمة أو فرع" },
  offer: { en: "Offer photo", ar: "صورة العرض" },
  gallery: { en: "Gallery photo", ar: "صورة المعرض" },
  catalog: { en: "Item photo", ar: "صورة صنف" },
  "item-window": { en: "Item window photo", ar: "صورة نافذة الصنف" },
  "logo-view": { en: "Large logo", ar: "الشعار الكبير" },
};

/** What a photo is for, from its fixed size: each spot on the page has its own size, set when the photo was cropped. */
export function mediaUse(asset: { width?: number | null; height?: number | null }, locale: "en" | "ar"): string {
  const slot = Object.entries(PHOTO_SLOT_PIXELS).find(([, size]) => size.width === asset.width && size.height === asset.height)?.[0];
  const name = slot ? slotNames[slot] : undefined;
  if (name) return name[locale];
  return locale === "en" ? "Older upload (no fixed spot)" : "صورة قديمة (بلا مكان محدد)";
}

/** A photo's name in the library: the item or category that uses it, else what it is for. */
export function mediaName(asset: { width?: number | null; height?: number | null; itemTitle?: string | null }, locale: "en" | "ar"): string {
  const title: { en?: string; ar?: string } = asset.itemTitle ? JSON.parse(asset.itemTitle) : {};
  return title[locale] || title.en || title.ar || mediaUse(asset, locale);
}

/** Size and where the photo is used, in plain words. */
export function mediaDetails(asset: { byteLength: number; referencesCount: number; onLivePage?: number }, locale: "en" | "ar"): string {
  const kb = Math.max(1, Math.round(asset.byteLength / 1024));
  const size = locale === "en" ? `${kb} KB` : `${kb} ك.ب`;
  const uses = asset.referencesCount;
  if (uses === 0 && asset.onLivePage) return `${size} · ${locale === "en" ? "on your live page until you publish" : "تظهر في صفحتك المنشورة حتى تنشر"}`;
  const used = locale === "en"
    ? uses === 0 ? "not used on the page" : uses === 1 ? "used in 1 place" : `used in ${uses} places`
    : uses === 0 ? "غير مستخدمة في الصفحة" : `مستخدمة في ${arCount(uses, ["مكان واحد", "مكانين", "أماكن", "مكانًا"])}`;
  return `${size} · ${used}`;
}
