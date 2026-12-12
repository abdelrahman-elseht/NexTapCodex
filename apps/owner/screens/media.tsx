import { ownerRequest, ownerGet, ownerPath } from "../api";
// Owner route screen; route behavior and markup are kept local to this module.
// Owns owner workspace navigation and route composition; feature APIs and screens live in this module.
import { useEffect, useState, useRef } from "react";
import { Image, Upload } from "lucide-react";
import { EmptyState, LoadingState, ErrorState } from "@/apps/shared/data-state";


import { labels, asError, PageHeader, Frame } from "../ui";
import type { ContextProps } from "../types";
import { buttonVariants } from "@/apps/shared/components/ui/button";
import { OwnerMediaUploadError, prepareOwnerMediaUpload } from "@/apps/owner/media-upload";

export default function Media({ businessId, pageId, locale }: ContextProps) {
  const [assets, setAssets] = useState<
    Array<{
      id: string;
      contentType: string;
      byteLength: number;
      referencesCount: number;
    }>
  >([]);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const uploadInProgress = useRef(false);
  const [notice, setNotice] = useState("");
  const [selectedFileName, setSelectedFileName] = useState("");
  async function load() {
    setLoading(true);
    setError(null);
    try {
      setAssets(
        (
          await ownerGet<{ assets: typeof assets }>(
            businessId,
            pageId,
            "/media",
          )
        ).assets,
      );
    } catch (e) {
      setError(asError(e));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, [businessId, pageId]);
  async function upload(file?: File) {
    if (!file || uploadInProgress.current) return;
    uploadInProgress.current = true;
    setBusy(true);
    setNotice(locale === "en" ? "Preparing image…" : "جارٍ تجهيز الصورة…");
    try {
      const uploadFile = await prepareOwnerMediaUpload(file);
      setNotice(locale === "en" ? "Uploading image…" : "جارٍ رفع الصورة…");
      await ownerRequest(ownerPath(businessId, pageId, "/media"), {
        method: "POST",
        headers: { "Content-Type": uploadFile.type },
        body: uploadFile,
      });
      setNotice(locale === "en" ? "Upload complete." : "اكتمل الرفع.");
      await load();
    } catch (e) {
      if (e instanceof OwnerMediaUploadError) {
        setNotice(e.reason === "too_large"
          ? locale === "en" ? "This photo couldn't be used. Choose another photo." : "تعذّر استخدام هذه الصورة. اختر صورة أخرى."
          : e.reason === "unsupported"
            ? locale === "en" ? "This browser cannot process the image. Try a supported browser or another image." : "هذا المتصفح لا يدعم معالجة الصورة. جرّب متصفحًا مدعومًا أو صورة أخرى."
            : locale === "en" ? "Image processing failed. Your image was not uploaded; try another image." : "تعذّرت معالجة الصورة. لم يتم رفعها؛ جرّب صورة أخرى.");
      } else {
        setNotice(locale === "en" ? "Upload failed. Please try again." : "فشل رفع الصورة. حاول مرة أخرى.");
      }
    } finally {
      uploadInProgress.current = false;
      setBusy(false);
    }
  }
  return (
    <div data-testid="owner-main" data-page="owner-media">
      <PageHeader
        title={labels[locale].media}
        description={
          locale === "en"
            ? "Private page media and where each asset is used."
            : "وسائط الصفحة الخاصة ومواضع استخدام كل ملف."
        }
        actions={
          <div className="grid max-w-64 gap-1">
            {/* The real file input is hidden; the label looks like the app's other buttons instead of the browser's "Choose File". */}
            <label className={buttonVariants({ size: "touch", className: busy ? "pointer-events-none opacity-50" : "cursor-pointer" })} aria-busy={busy}>
              <Upload aria-hidden="true" />
              {busy ? (locale === "en" ? "Uploading…" : "جارٍ الرفع…") : (locale === "en" ? "Upload photo" : "رفع صورة")}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={busy}
                onChange={(e) => {
                  const file = e.currentTarget.files?.[0];
                  if (file) setSelectedFileName(file.name);
                  // Clearing after capturing the File permits selecting the same
                  // image again after preprocessing or upload fails.
                  e.currentTarget.value = "";
                  void upload(file);
                }}
              />
            </label>
            {selectedFileName && (
              <span className="truncate text-xs text-muted-foreground">
                {selectedFileName}
              </span>
            )}
          </div>
        }
      />
      {notice && (
        <p role="status" className="mb-3 text-sm">
          {notice}
        </p>
      )}
      <Frame title={locale === "en" ? "Private library" : "المكتبة الخاصة"}>
        {loading ? (
          <LoadingState label={locale === "en" ? "Loading media library" : "جارٍ تحميل مكتبة الوسائط"} />
        ) : error ? (
          <ErrorState
            error={{ code: "media_load_failed", message: error.message }}
            onRetry={() => void load()}
          />
        ) : !assets.length ? (
          <EmptyState
            title={locale === "en" ? "No media yet" : "لا توجد وسائط بعد"}
            description={
              locale === "en"
                ? "Upload an image to use it on this page."
                : "ارفع صورة لاستخدامها في هذه الصفحة."
            }
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {assets.map((asset, index) => (
              <div key={asset.id} className="grid gap-2 border-b p-3">
                <div className="flex items-center gap-2">
                  <Image
                    aria-hidden="true"
                    className="size-4 text-muted-foreground"
                  />
                  <span className="truncate text-sm font-medium">
                    {mediaTitle(asset.contentType, index, locale)}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {mediaDetails(asset, locale)}
                </p>
              </div>
            ))}
          </div>
        )}
      </Frame>
    </div>
  );
}


const formats: Record<string, string> = { "image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WebP", "image/avif": "AVIF", "image/gif": "GIF" };

/** A photo's name in the library: "Photo 3 (WebP)", never its storage id. */
export function mediaTitle(contentType: string, index: number, locale: "en" | "ar"): string {
  const format = formats[contentType];
  const name = locale === "en" ? `Photo ${index + 1}` : `صورة ${index + 1}`;
  return format ? `${name} (${format})` : name;
}

/** Size and where the photo is used, in plain words. */
export function mediaDetails(asset: { byteLength: number; referencesCount: number }, locale: "en" | "ar"): string {
  const kb = Math.max(1, Math.round(asset.byteLength / 1024));
  const size = locale === "en" ? `${kb} KB` : `${kb} ك.ب`;
  const uses = asset.referencesCount;
  const used = locale === "en"
    ? uses === 0 ? "not used on the page" : uses === 1 ? "used in 1 place" : `used in ${uses} places`
    : uses === 0 ? "غير مستخدمة في الصفحة" : uses === 1 ? "مستخدمة في مكان واحد" : `مستخدمة في ${uses} أماكن`;
  return `${size} · ${used}`;
}
