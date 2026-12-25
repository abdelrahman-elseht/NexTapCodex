/** Staff profile factory screen module. */
import { useEffect, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import { AlertCircle, CheckCircle2, ExternalLink, RefreshCw, Search, ShieldCheck } from "lucide-react";
import { useLocale } from "@/apps/shared/locale";
import { EmptyState } from "@/apps/shared/data-state";
import { Alert, AlertDescription, AlertTitle } from "@/apps/shared/components/ui/alert";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/apps/shared/components/ui/card";
import { staffApi, type StaffPage } from "../staff-api";
import { AsyncRegion as Region, failed, useRequest } from "../staff-state";
import { NoRight, useAllowed } from "../staff-rights";
import { BusinessTypeControl, QuickActionsControl } from "../presentation";
import { ScreenHeader, PageSelector } from "./shared";
import { AvailabilityControl } from "./page-availability";
import { StaffOrderChargesControl } from "../order-charges-control";
import { pageFacts } from "../staff-wording";

export function ProfileFactoryScreen() {
  const { businessId = "" } = useParams(); const locale = useLocale(); const ar = locale === "ar";
  const canPublish = useAllowed("publish");
  const params = new URLSearchParams(globalThis.location.search); const pageId = params.get("pageId") ?? "";
  const [idInput, setIdInput] = useState(pageId); const [error, setError] = useState(""); const [publishMessage, setPublishMessage] = useState(""); const [presetStatus, setPresetStatus] = useState(""); const [pending, setPending] = useState(false);
  const [availabilityStatus, setAvailabilityStatus] = useState(""); const [walletSaved, setWalletSaved] = useState(false); const [chargesSaved, setChargesSaved] = useState(false);
  const page = useRequest((signal) => pageId ? staffApi.page(businessId, pageId, signal) : Promise.resolve({ data: null as unknown as StaffPage }), `page:${businessId}:${pageId}`);
  async function publish() { if (page.state.status !== "success" || !page.state.data) return; setPending(true); setPublishMessage(""); setError(""); const hidden = page.state.data.availabilityState !== "available"; try { const nonce = crypto.randomUUID(); const result = await staffApi.publish(businessId, pageId, page.state.data.draftRevision, nonce, nonce); setPublishMessage(publishedText(hidden, (result as { data?: { staticSynced?: boolean } }).data?.staticSynced === false, ar)); page.reload(); } catch (cause) {
    const { code, message } = failed(cause); setError(message);
    // The page changed since it was read: read it again, so Try again sends what is there now.
    if (code === "revision_conflict") page.reload();
  } finally { setPending(false); } }
  return <div className="grid gap-6"><ScreenHeader title={ar ? "مصنع الملفات" : "Profile factory"} description={ar ? "افحص صفحة مسجلة، وعاينها، وانشر مسودتها المحفوظة." : "Inspect a registered page, preview it, and publish its saved draft."} />
    <Card><CardHeader><CardTitle>{ar ? "اختيار صفحة" : "Select a page"}</CardTitle><CardDescription>{ar ? "اختر من شجرة صفحات النشاط التي أكدها الخادم." : "Choose from the server-confirmed business page tree."}</CardDescription></CardHeader><CardContent><form className="flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); globalThis.location.assign(`?pageId=${encodeURIComponent(idInput.trim())}`); }}><div className="min-w-56 flex-1"><PageSelector businessId={businessId} label={ar ? "الصفحة" : "Page"} locale={locale} value={idInput} onChange={setIdInput} /></div><Button type="submit" size="touch" variant="outline" disabled={!idInput}><Search aria-hidden="true" />{ar ? "فتح الصفحة" : "Open page"}</Button></form></CardContent></Card>
    {pageId && <Card><CardHeader><CardTitle>{ar ? "تفاصيل الصفحة" : "Page details"}</CardTitle><CardDescription>{ar ? "الهوية وإصدار المسودة وحالة النشر كما يعرضها الخادم." : "Identity, draft revision and publication state from the Worker."}</CardDescription></CardHeader><CardContent><Region state={page.state} retry={page.reload} empty={<EmptyState title={ar ? "لم يُعثر على الصفحة" : "Page not found"} description={ar ? "تحقّق من سياق النشاط ومعرّف الصفحة." : "Check the business context and page ID."} />}>{(record) => record ? <div className="grid gap-4">
      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{pageFacts(record, locale).map(([term, value]) => <div key={term} className="grid gap-0.5 border-b pb-2"><dt className="text-xs text-muted-foreground">{term}</dt><dd className="break-words text-sm font-medium">{String(value)}</dd></div>)}</dl>
      <div className="grid gap-2 sm:flex sm:flex-wrap"><Button variant="outline" size="touch-lg" nativeButton={false} render={<a href={staffApi.previewUrl(pageId)} target="_blank" rel="noopener noreferrer" />}><ExternalLink aria-hidden="true" />{ar ? "معاينة الصفحة" : "Open preview"}</Button><Button type="button" size="touch-lg" onClick={publish} disabled={!canPublish || pending || record.availabilityState === "takedown"}><ShieldCheck aria-hidden="true" />{pending ? (ar ? "جارٍ النشر…" : "Publishing…") : (ar ? "نشر المسودة المحفوظة" : "Publish saved draft")}</Button></div>
      <NoRight right="publish" does={["publish", "بالنشر"]} locale={locale} />
      {canPublish && record.availabilityState === "takedown" && <p className="text-xs text-muted-foreground">{ar ? "الصفحة متوقفة. افتحها أولًا حتى تنشر." : "This page is turned off. Open it first to publish."}</p>}
      {error && <div role="alert" className="grid gap-2 rounded-lg border border-destructive p-3">
        <p className="flex items-center gap-2 text-sm font-semibold text-destructive"><AlertCircle aria-hidden="true" className="size-4 shrink-0" />{ar ? "تعذر النشر" : "Couldn't publish"}</p>
        <p className="text-sm">{error}</p>
        <Button type="button" size="touch-lg" onClick={publish} disabled={pending || record.availabilityState === "takedown"}><RefreshCw aria-hidden="true" />{ar ? "إعادة المحاولة" : "Try again"}</Button>
      </div>}
      {publishMessage && <Alert role="status"><CheckCircle2 aria-hidden="true" /><AlertTitle>{ar ? "تم النشر" : "Published"}</AlertTitle><AlertDescription>{publishMessage}</AlertDescription></Alert>}
      <AvailabilityControl businessId={businessId} page={record} locale={locale} status={availabilityStatus} onStatus={setAvailabilityStatus} onSaved={page.reload} />
      <BusinessTypeControl businessId={businessId} page={record} locale={locale} status={presetStatus} onStatus={setPresetStatus} onSaved={page.reload} />
      {record.quickActionsPerRow != null && <QuickActionsControl key={record.draftRevision} businessId={businessId}
        page={{ ...record, quickActionsPerRow: record.quickActionsPerRow }} locale={locale}
        onSaved={() => { setPresetStatus(ar ? "تم حفظ التخطيط. أعد نشر الصفحة لإظهاره للزوار." : "Layout saved. Republish the page to apply it publicly."); page.reload(); }} />}
      <VodafoneCashControl key={`${businessId}:${pageId}`} businessId={businessId} pageId={pageId} locale={locale} saved={walletSaved} onSaved={() => { setWalletSaved(true); page.reload(); }} />
      <StaffOrderChargesControl key={`charges:${businessId}:${pageId}`} businessId={businessId} pageId={pageId} locale={locale} saved={chargesSaved} onSaved={() => { setChargesSaved(true); page.reload(); }} />
    </div> : <EmptyState title={ar ? "الصفحة غير متاحة" : "Page unavailable"} />}</Region></CardContent></Card>}
  </div>;
}
/** What staff read after Publish: the page is live by the time the answer comes back. */
function publishedText(hidden: boolean, delayed: boolean, ar: boolean) {
  if (hidden) return ar ? "الصفحة مخفية، فلا يراها العملاء الآن." : "The page is hidden, so customers don't see it now.";
  if (delayed) return ar ? "قد يرى العملاء النسخة السابقة لبضع دقائق." : "Customers may see the old version for a few minutes.";
  return ar ? "يرى العملاء النسخة الجديدة الآن." : "Customers see the new version now.";
}
function VodafoneCashControl({ businessId, pageId, locale, saved, onSaved }: { businessId: string; pageId: string; locale: "en" | "ar"; saved: boolean; onSaved: () => void }) {
  const ar = locale === "ar"; const [number, setNumber] = useState(""); const [revision, setRevision] = useState(0); const [enabled, setEnabled] = useState(false); const [pending, setPending] = useState(false); const [message, setMessage] = useState(saved ? (locale === "ar" ? "تم حفظ رقم فودافون كاش في المسودة." : "Vodafone Cash number saved to the draft.") : "");
  const canEdit = useAllowed("edit");
  const data = useRequest((signal) => staffApi.vodafoneCash(businessId, pageId, signal), `vodafone-cash:${businessId}:${pageId}`);
  useEffect(() => { if (data.state.status === "success") { setRevision(data.state.data.draftRevision); setEnabled(data.state.data.enabled); setNumber(data.state.data.number); } }, [data.state]);
  if (!pageId || data.state.status !== "success" || !enabled) return null;
  async function save(event: FormEvent) { event.preventDefault(); setPending(true); setMessage(""); try { const result = await staffApi.saveVodafoneCash(businessId, pageId, { expectedRevision: revision, number }); setRevision(result.data.draftRevision); setMessage(ar ? "تم حفظ رقم فودافون كاش في المسودة." : "Vodafone Cash number saved to the draft."); onSaved(); } catch (cause) { setMessage(failed(cause).message); } finally { setPending(false); } }
  return <Card><CardHeader><CardTitle>{ar ? "إعدادات فودافون كاش" : "Vodafone Cash settings"}</CardTitle><CardDescription>{ar ? "أدخل رقم المحفظة المصرية المكون من 11 رقماً." : "Enter the 11-digit Egyptian wallet number."}</CardDescription></CardHeader><CardContent><form className="grid max-w-xl gap-3" onSubmit={save}><label htmlFor="staff-vodafone-cash" className="grid gap-1.5 text-sm font-medium">{ar ? "رقم محفظة فودافون كاش" : "Vodafone Cash wallet number"}<Input id="staff-vodafone-cash" type="tel" inputMode="numeric" maxLength={11} placeholder="01012345678" value={number} onChange={(event) => setNumber(event.target.value)} pattern="01[0125][0-9]{8}" required /><span className="text-xs text-muted-foreground">{ar ? "يبدأ الرقم بـ 010 أو 011 أو 012 أو 015." : "Starts with 010, 011, 012 or 015."}</span></label><Button type="submit" size="touch" disabled={!canEdit || pending || !/^01[0125][0-9]{8}$/.test(number)}>{pending ? (ar ? "جارٍ الحفظ…" : "Saving…") : (ar ? "حفظ الرقم" : "Save number")}</Button><NoRight right="edit" does={["change the wallet number", "بتغيير رقم المحفظة"]} locale={locale} />{message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}</form></CardContent></Card>;
}
