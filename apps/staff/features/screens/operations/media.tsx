/** Staff media operation panel. */
import { useState, type FormEvent } from "react";
import { Search, Trash2, Upload } from "lucide-react";
import { EmptyState } from "@/apps/shared/data-state";
import { Badge } from "@/apps/shared/components/ui/badge";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { staffApi } from "../../staff-api";
import { MediaUploadError, prepareMediaUpload } from "@/apps/shared/media/upload-compression";
import { AsyncRegion as Region, failed, useDebouncedValue, useRequest } from "../../staff-state";
import { PageSelector, ContractNotice, ConfirmDeleteDialog } from "../shared";
import { mediaEmptyState, pageKindLabel } from "../../staff-wording";
import { formatStaffDate } from "../../staff-labels";
import { photoSlotByteCap } from "@/workers/phase1-foundation/src/domain/media-slots";
import { arCount, enCount } from "@/apps/shared/plural";
import { NoRight, useAllowed } from "../../staff-rights";

// Staff uploads are compressed to the gallery slot cap, which is the limit the error text reports.
const photoLimit = `${Math.round(photoSlotByteCap("gallery") / 1024)} KB`;

export function MediaManager({ businessId, locale }: { businessId: string; locale: "en" | "ar" }) {
  const canMedia = useAllowed("media");
  const [pageId, setPageId] = useState(""); const [uploadPageId, setUploadPageId] = useState(""); const [search, setSearch] = useState(""); const [file, setFile] = useState<File | null>(null); const [status, setStatus] = useState(""); const [statusError, setStatusError] = useState(false); const [deleteError, setDeleteError] = useState(""); const [pending, setPending] = useState(false); const [compressing, setCompressing] = useState(false); const [deleteTarget, setDeleteTarget] = useState<{ id: string; pageId: string } | null>(null); const ar = locale === "ar";
  const query = useDebouncedValue(search.trim());
  const assets = useRequest((signal) => staffApi.businessMedia(businessId, query, signal), `business-media:${businessId}:${query}`);
  async function upload(event: FormEvent) {
    event.preventDefault();
    if (!uploadPageId || !file) return;
    setPending(true); setStatusError(false);
    setCompressing(true);
    setStatus(ar ? "\u062c\u0627\u0631\u064d \u0636\u063a\u0637 \u0627\u0644\u0635\u0648\u0631\u0629\u2026" : "Compressing image\u2026");
    try {
      const uploadFile = await prepareMediaUpload(file);
      setCompressing(false);
      setStatus(ar ? "\u062c\u0627\u0631\u064d \u0631\u0641\u0639 \u0627\u0644\u0635\u0648\u0631\u0629\u2026" : "Uploading\u2026");
      const asset = await staffApi.uploadMedia(businessId, uploadPageId, uploadFile);
      setStatus(ar ? `تم رفع الصورة (${Math.round(asset.byteLength / 1024)} كيلوبايت).` : `Photo uploaded (${Math.round(asset.byteLength / 1024)} KB).`);
      setFile(null);
      assets.reload();
    } catch (error) {
      setCompressing(false); setStatusError(true);
      if (error instanceof MediaUploadError) {
        setStatus(error.reason === "too_large"
          ? (ar ? `\u062a\u0639\u0630\u0631 \u062a\u0642\u0644\u064a\u0644 \u062d\u062c\u0645 \u0647\u0630\u0647 \u0627\u0644\u0635\u0648\u0631\u0629 \u0625\u0644\u0649 \u0623\u0642\u0644 \u0645\u0646 ${photoLimit}. \u062c\u0631\u0651\u0628 \u0635\u0648\u0631\u0629 \u0623\u0628\u0633\u0637 \u0623\u0648 \u0623\u0635\u063a\u0631.` : `This image cannot be reduced below ${photoLimit}. Try a simpler or smaller image.`)
          : error.reason === "unsupported"
            ? (ar ? "\u0647\u0630\u0627 \u0627\u0644\u0645\u062a\u0635\u0641\u062d \u0644\u0627 \u064a\u062f\u0639\u0645 \u0645\u0639\u0627\u0644\u062c\u0629 \u0627\u0644\u0635\u0648\u0631\u0629. \u062c\u0631\u0651\u0628 \u0645\u062a\u0635\u0641\u062d\u064b\u0627 \u0645\u062f\u0639\u0648\u0645\u064b\u0627 \u0623\u0648 \u0635\u0648\u0631\u0629 \u0623\u062e\u0631\u0649." : "This browser cannot process the image. Try a supported browser or another image.")
            : (ar ? "\u062a\u0639\u0630\u0631\u062a \u0645\u0639\u0627\u0644\u062c\u0629 \u0627\u0644\u0635\u0648\u0631\u0629. \u0644\u0645 \u064a\u062a\u0645 \u0631\u0641\u0639\u0647\u0627\u061b \u062c\u0631\u0651\u0628 \u0635\u0648\u0631\u0629 \u0623\u062e\u0631\u0649." : "Image processing failed. Your image was not uploaded; try another image."));
      } else {
        setStatus(failed(error, locale).message);
      }
    } finally {
      setPending(false);
    }
  }
  async function remove(target: { id: string; pageId: string }) { setPending(true); setStatus(""); setDeleteError(""); try { await staffApi.deleteMedia(businessId, target.pageId, target.id); setStatusError(false); setStatus(ar ? "تم حذف الصورة." : "Photo deleted."); assets.reload(); setDeleteTarget(null); } catch (error) { setDeleteError(failed(error, locale).message); assets.reload(); } finally { setPending(false); } }
  return <div className="grid gap-4"><NoRight right="media" does={["upload or delete photos", "برفع الصور أو حذفها"]} locale={locale} /><form className="flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); setUploadPageId(pageId); setFile(null); }}><div className="min-w-56 flex-1"><PageSelector businessId={businessId} label={ar ? "صفحة الرفع" : "Upload target page"} locale={locale} value={pageId} onChange={setPageId} /></div><Button type="submit" size="touch" variant="outline" disabled={!pageId}><Search aria-hidden="true" />{ar ? "اختيار صفحة الرفع" : "Set upload page"}</Button></form>{uploadPageId && <form className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]" onSubmit={upload}><p className="text-sm text-muted-foreground sm:col-span-2">{ar ? "سيُرفع الملف إلى الصفحة المختارة أعلاه." : "Uploads are saved to the page chosen above."}</p><label className="grid gap-1.5 text-sm font-medium" htmlFor="media-file">{ar ? "ملف الصورة" : "Image file"}<Input id="media-file" type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => setFile(event.target.files?.[0] ?? null)} required /></label><div className="flex items-end"><Button type="submit" size="touch" disabled={!canMedia || pending || !file}>{pending ? (compressing ? (ar ? "\u062c\u0627\u0631\u064d \u0636\u063a\u0637 \u0627\u0644\u0635\u0648\u0631\u0629\u2026" : "Compressing image\u2026") : (ar ? "\u062c\u0627\u0631\u064d \u0631\u0641\u0639 \u0627\u0644\u0635\u0648\u0631\u0629\u2026" : "Uploading\u2026")) : <><Upload aria-hidden="true" />{ar ? "\u0631\u0641\u0639 \u0645\u0644\u0641 \u0648\u0633\u0627\u0626\u0637 \u062e\u0627\u0635" : "Upload private asset"}</>}</Button></div></form>}<label className="grid max-w-lg gap-1.5 text-sm font-medium" htmlFor="media-search">{ar ? "بحث في وسائط النشاط" : "Search this business's media"}<Input id="media-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></label><Region state={assets.state} retry={assets.reload} empty={<EmptyState {...mediaEmptyState(search, locale)} action={search ? <Button type="button" variant="outline" onClick={() => setSearch("")}>{ar ? "مسح البحث" : "Clear search"}</Button> : undefined} />}>{(result) => result.assets.length ? <ul className="grid gap-3">{result.assets.map((asset) => <li key={asset.id} data-asset-id={asset.id} className="flex flex-wrap items-center justify-between gap-3 border-b pb-3 last:border-0"><div className="grid min-w-0 gap-1"><span className="break-all text-sm font-medium" title={asset.id}>{asset.pageTitle} <Badge variant="outline">{pageKindLabel(asset.pageKind, locale)}</Badge></span><span className="text-xs text-muted-foreground" title={asset.pageId}><bdi>/{asset.pageSlug}</bdi> · {asset.contentType.replace("image/", "").toUpperCase()}</span><span className="text-xs text-muted-foreground">{Math.max(1, Math.round(asset.byteLength / 1024))} KB · {asset.width ?? "—"}×{asset.height ?? "—"} · {ar ? arCount(asset.referencesCount, ["موضع استخدام واحد", "موضعا استخدام", "مواضع استخدام", "موضع استخدام"]) : `${enCount(asset.referencesCount, "place")} used`} · <bdi>{formatStaffDate(asset.createdAt, locale)}</bdi></span></div><Button type="button" size="touch" variant="destructive" disabled={!canMedia || pending || asset.referencesCount > 0} title={asset.referencesCount > 0 ? (ar ? "الصورة مستخدمة في صفحة ولا يمكن حذفها." : "A page uses this photo, so it can't be deleted.") : undefined} onClick={() => { setDeleteError(""); setDeleteTarget({ id: asset.id, pageId: asset.pageId }); }}><Trash2 aria-hidden="true" />{ar ? "حذف" : "Delete"}</Button></li>)}</ul> : <EmptyState {...mediaEmptyState(search, locale)} action={search ? <Button type="button" variant="outline" onClick={() => setSearch("")}>{ar ? "مسح البحث" : "Clear search"}</Button> : undefined} />}</Region><ContractNotice title={ar ? "مواضع الصور" : "Placement"} description={ar ? "لتغيير مكان ظهور صورة، عدّل الصفحة من تطبيق المالك. لا يمكن حذف صورة مستخدمة في الصفحة." : "To change where a photo shows, edit the page in the owner app. A photo that a page uses can't be deleted."} /><p className="text-xs text-muted-foreground">{ar ? "تعطل الوسائط المشار إليها في المسودات مؤقتاً لحماية الصفحات." : "Assets referenced by drafts cannot be deleted to protect those pages."}</p>{status && <p role={statusError ? "alert" : "status"} className={statusError ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{status}</p>}<ConfirmDeleteDialog open={Boolean(deleteTarget)} locale={locale} pending={pending} error={deleteError} title={ar ? "حذف الصورة؟" : "Delete this photo?"} description={ar ? "ستُحذف الصورة نهائياً. لا يمكن حذف صورة تستخدمها مسودة أو صفحة منشورة." : "This permanently deletes the photo. A photo that a draft or published page uses can't be deleted."} confirmLabel={ar ? "حذف الصورة" : "Delete photo"} cancelLabel={ar ? "الإبقاء عليها" : "Keep photo"} onCancel={() => { setDeleteTarget(null); setDeleteError(""); }} onConfirm={() => { if (deleteTarget) void remove(deleteTarget); }} /></div>;
}
