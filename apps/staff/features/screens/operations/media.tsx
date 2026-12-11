/** Staff media operation panel. */
import { useState, type FormEvent } from "react";
import { Search, Trash2, Upload } from "lucide-react";
import { EmptyState } from "@/apps/shared/data-state";
import { Badge } from "@/apps/shared/components/ui/badge";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/apps/shared/components/ui/alert-dialog";
import { staffApi } from "../../staff-api";
import { MediaUploadError, prepareMediaUpload } from "@/apps/shared/media/upload-compression";
import { AsyncRegion as Region, failed, useRequest } from "../../staff-state";
import { PageSelector, ContractNotice } from "../shared";
import { photoSlotByteCap } from "@/workers/phase1-foundation/src/domain/media-slots";

// Staff uploads are compressed to the gallery slot cap, which is the limit the error text reports.
const photoLimit = `${Math.round(photoSlotByteCap("gallery") / 1024)} KB`;

export function MediaManager({ businessId, locale }: { businessId: string; locale: "en" | "ar" }) {
  const [pageId, setPageId] = useState(""); const [uploadPageId, setUploadPageId] = useState(""); const [search, setSearch] = useState(""); const [file, setFile] = useState<File | null>(null); const [status, setStatus] = useState(""); const [pending, setPending] = useState(false); const [compressing, setCompressing] = useState(false); const [deleteTarget, setDeleteTarget] = useState<{ id: string; pageId: string } | null>(null); const ar = locale === "ar";
  const assets = useRequest((signal) => staffApi.businessMedia(businessId, search, signal), `business-media:${businessId}:${search}`);
  async function upload(event: FormEvent) {
    event.preventDefault();
    if (!uploadPageId || !file) return;
    setPending(true);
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
      setCompressing(false);
      if (error instanceof MediaUploadError) {
        setStatus(error.reason === "too_large"
          ? (ar ? `\u062a\u0639\u0630\u0631 \u062a\u0642\u0644\u064a\u0644 \u062d\u062c\u0645 \u0647\u0630\u0647 \u0627\u0644\u0635\u0648\u0631\u0629 \u0625\u0644\u0649 \u0623\u0642\u0644 \u0645\u0646 ${photoLimit}. \u062c\u0631\u0651\u0628 \u0635\u0648\u0631\u0629 \u0623\u0628\u0633\u0637 \u0623\u0648 \u0623\u0635\u063a\u0631.` : `This image cannot be reduced below ${photoLimit}. Try a simpler or smaller image.`)
          : error.reason === "unsupported"
            ? (ar ? "\u0647\u0630\u0627 \u0627\u0644\u0645\u062a\u0635\u0641\u062d \u0644\u0627 \u064a\u062f\u0639\u0645 \u0645\u0639\u0627\u0644\u062c\u0629 \u0627\u0644\u0635\u0648\u0631\u0629. \u062c\u0631\u0651\u0628 \u0645\u062a\u0635\u0641\u062d\u064b\u0627 \u0645\u062f\u0639\u0648\u0645\u064b\u0627 \u0623\u0648 \u0635\u0648\u0631\u0629 \u0623\u062e\u0631\u0649." : "This browser cannot process the image. Try a supported browser or another image.")
            : (ar ? "\u062a\u0639\u0630\u0631\u062a \u0645\u0639\u0627\u0644\u062c\u0629 \u0627\u0644\u0635\u0648\u0631\u0629. \u0644\u0645 \u064a\u062a\u0645 \u0631\u0641\u0639\u0647\u0627\u061b \u062c\u0631\u0651\u0628 \u0635\u0648\u0631\u0629 \u0623\u062e\u0631\u0649." : "Image processing failed. Your image was not uploaded; try another image."));
      } else {
        setStatus(failed(error).message);
      }
    } finally {
      setPending(false);
    }
  }
  async function remove(target: { id: string; pageId: string }) { setPending(true); setStatus(""); try { await staffApi.deleteMedia(businessId, target.pageId, target.id); setStatus(ar ? "تم حذف الأصل الخاص." : "Private asset deleted."); assets.reload(); setDeleteTarget(null); } catch (error) { setStatus(failed(error).message); } finally { setPending(false); } }
  return <div className="grid gap-4"><form className="flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); setUploadPageId(pageId); setFile(null); }}><div className="min-w-56 flex-1"><PageSelector businessId={businessId} label={ar ? "صفحة الرفع" : "Upload target page"} locale={locale} value={pageId} onChange={setPageId} /></div><Button type="submit" size="touch" variant="outline" disabled={!pageId}><Search aria-hidden="true" />{ar ? "اختيار صفحة الرفع" : "Set upload page"}</Button></form>{uploadPageId && <form className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]" onSubmit={upload}><p className="text-sm text-muted-foreground sm:col-span-2">{ar ? "سيُرفع الملف إلى الصفحة المختارة أعلاه." : "Uploads are saved to the page chosen above."}</p><label className="grid gap-1.5 text-sm font-medium" htmlFor="media-file">{ar ? "ملف الصورة" : "Image file"}<Input id="media-file" type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => setFile(event.target.files?.[0] ?? null)} required /></label><div className="flex items-end"><Button type="submit" size="touch" disabled={pending || !file}>{pending ? (compressing ? (ar ? "\u062c\u0627\u0631\u064d \u0636\u063a\u0637 \u0627\u0644\u0635\u0648\u0631\u0629\u2026" : "Compressing image\u2026") : (ar ? "\u062c\u0627\u0631\u064d \u0631\u0641\u0639 \u0627\u0644\u0635\u0648\u0631\u0629\u2026" : "Uploading\u2026")) : <><Upload aria-hidden="true" />{ar ? "\u0631\u0641\u0639 \u0645\u0644\u0641 \u0648\u0633\u0627\u0626\u0637 \u062e\u0627\u0635" : "Upload private asset"}</>}</Button></div></form>}<label className="grid max-w-lg gap-1.5 text-sm font-medium" htmlFor="media-search">{ar ? "بحث في وسائط النشاط" : "Search this business's media"}<Input id="media-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></label><Region state={assets.state} retry={assets.reload} empty={<EmptyState title={ar ? "لا توجد وسائط" : "No media"} description={ar ? "لم تُرفع وسائط خاصة لهذا النشاط." : "No private media has been uploaded for this business."} />}>{(result) => result.assets.length ? <ul className="grid gap-3">{result.assets.map((asset) => <li key={asset.id} className="flex flex-wrap items-center justify-between gap-3 border-b pb-3 last:border-0"><div className="grid min-w-0 gap-1"><span className="break-all text-sm font-medium">{asset.id} · {asset.contentType}</span><span className="text-xs text-muted-foreground">{asset.pageTitle} <Badge variant="outline">{asset.pageKind}</Badge> · /{asset.pageSlug} · {asset.pageId}</span><span className="text-xs text-muted-foreground">{asset.byteLength} bytes · {asset.width ?? "—"}×{asset.height ?? "—"} · {asset.referencesCount} {ar ? "مواضع استخدام" : "draft references"} · {asset.createdAt}</span></div><Button type="button" size="touch" variant="destructive" disabled={pending || asset.referencesCount > 0} onClick={() => setDeleteTarget({ id: asset.id, pageId: asset.pageId })}><Trash2 aria-hidden="true" />{ar ? "حذف" : "Delete"}</Button></li>)}</ul> : <EmptyState title={ar ? "لا توجد وسائط مطابقة" : "No matching media"} description={ar ? "امسح البحث أو جرّب معرّفاً آخر." : "Clear the search or try another asset ID."} />}</Region><ContractNotice title={ar ? "مواضع الصور" : "Placement"} description={ar ? "يمكن رؤية مراجع المسودات لكن تغيير موضع الصورة غير متاح عبر واجهة الفريق الحالية." : "The staff API exposes draft usage counts, but no operation for changing a media placement."} /><p className="text-xs text-muted-foreground">{ar ? "تعطل الوسائط المشار إليها في المسودات مؤقتاً لحماية الصفحات." : "Assets referenced by drafts cannot be deleted to protect those pages."}</p>{status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}<AlertDialog open={Boolean(deleteTarget)} onOpenChange={(open) => { if (!open && !pending) setDeleteTarget(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{ar ? "حذف الأصل؟" : "Delete this asset?"}</AlertDialogTitle><AlertDialogDescription>{ar ? "سيُحذف الأصل الخاص نهائياً. لا يمكن حذف أصل له مراجع في المسودات." : "This permanently deletes the private asset. Assets referenced by drafts cannot be deleted."}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={pending}>{ar ? "العودة" : "Keep asset"}</AlertDialogCancel><AlertDialogAction disabled={pending || !deleteTarget} onClick={(event) => { event.preventDefault(); if (deleteTarget) void remove(deleteTarget); }}>{pending ? (ar ? "جارٍ الحذف…" : "Deleting…") : ar ? "حذف الأصل" : "Delete asset"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog></div>;
}
