/** Staff workspace overview screen module. */
import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { ExternalLink, RefreshCw } from "lucide-react";
import { useLocale } from "@/apps/shared/locale";
import { EmptyState } from "@/apps/shared/data-state";
import { Badge } from "@/apps/shared/components/ui/badge";
import { Button } from "@/apps/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/apps/shared/components/ui/card";
import { staffApi } from "../staff-api";
import { AsyncRegion as Region, failed, useRequest } from "../staff-state";
import { PlanTierCard } from "../plan-tier";
import { PalettePicker } from "../presentation";
import { ScreenHeader, Field } from "./shared";
import { BusinessLifecycle } from "./business-lifecycle";
import { formatStaffDate, staffLabels } from "../staff-labels";

export function BusinessWorkspace() {
  const { businessId = "" } = useParams();
  const locale = useLocale(); const ar = locale === "ar";
  const labels = staffLabels[locale].overview;
  const [showArchived, setShowArchived] = useState(false);
  const overview = useRequest((signal) => staffApi.overview(businessId, signal, showArchived), `overview:${businessId}:${showArchived}`);
  const brand = useRequest((signal) => staffApi.brand(businessId, signal), `brand:${businessId}`);
  return <div className="grid gap-6" data-testid="staff-business-context" data-business-id={businessId}>
    <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />{ar ? "عرض الصفحات المؤرشفة" : "Show archived pages"}</label>
    <ScreenHeader title={labels.title} description={`${labels.context}: ${businessId}`} action={<Button type="button" variant="outline" onClick={() => { overview.reload(); brand.reload(); }}><RefreshCw aria-hidden="true" />{labels.refresh}</Button>} />
    <div className="grid gap-4 xl:grid-cols-2">
      <Card><CardHeader><CardTitle>{labels.status}</CardTitle><CardDescription>{ar ? "حالة النشر والجدولة والنشاط المتاح." : "Publication, schedule and available activity."}</CardDescription></CardHeader><CardContent><Region state={overview.state} retry={overview.reload} empty={<EmptyState title={ar ? "لا توجد بيانات للنظرة العامة" : "Overview unavailable"} description={ar ? "لا يقدم الخادم ملخصاً لهذا النشاط حالياً." : "The service returned no overview for this business."} />}>{(data) => <div className="grid gap-4"><dl className="grid gap-3 sm:grid-cols-2">{[["Business", data.business.name], ["Status", data.business.status], ["Plan", data.business.planTier ?? "Not set"], ["Pages", data.pages.length]].map(([term, value]) => <div key={term} className="grid gap-0.5 border-b pb-2"><dt className="text-xs text-muted-foreground">{term}</dt><dd className="text-sm font-medium">{String(value)}</dd></div>)}</dl><div className="grid gap-2"><h2 className="text-sm font-semibold">{labels.activity}</h2>{data.recentActivity.length ? <ul className="grid gap-2">{data.recentActivity.slice(0, 5).map((item) => <li className="grid gap-0.5 border-b pb-2 text-sm last:border-0" key={item.id}><span>{item.operation} · {item.entityType} {item.entityId}</span><span className="text-xs text-muted-foreground">{item.outcome} · {formatStaffDate(item.createdAt, locale)}</span></li>)}</ul> : <p className="text-sm text-muted-foreground">{ar ? "لا توجد إجراءات بعد." : "No recent actions."}</p>}</div></div>}</Region></CardContent></Card>
      <Card><CardHeader><CardTitle>{labels.branches}</CardTitle><CardDescription>{ar ? "شجرة الصفحات التي أكدها الخادم مع حالة النشر والجدولة." : "The server-confirmed page tree with publication and schedule status."}</CardDescription></CardHeader><CardContent><Region state={overview.state} retry={overview.reload} empty={<EmptyState title={ar ? "لا توجد صفحات" : "No pages yet"} description={ar ? "ابدأ بإنشاء صفحة رئيسية." : "Start by creating a main page."} />}>{(data) => data.pages.length === 0 ? <EmptyState title={ar ? "لا توجد صفحات" : "No pages yet"} description={ar ? "ابدأ بإنشاء صفحة رئيسية." : "Start by creating a main page."} /> : <ul className="grid gap-2">{data.pages.map((page) => <li key={page.pageId} className="flex flex-wrap items-center justify-between gap-3 border-b py-2 last:border-0"><div className="min-w-0"><p className="truncate text-sm font-medium">{page.title} <Badge variant="outline">{page.pageKind}</Badge></p><p className="truncate text-xs text-muted-foreground">/{page.slug} · {page.availabilityState} · {page.activeScheduleCount} schedules</p></div><Button type="button" variant="outline" size="sm" render={<Link to={`/business/${encodeURIComponent(businessId)}/profile?pageId=${encodeURIComponent(page.pageId)}`} />}><ExternalLink aria-hidden="true" />{ar ? "فتح الملف" : "Open profile"}</Button></li>)}</ul>}</Region></CardContent></Card>
    </div>
      <Card><CardHeader><CardTitle>{labels.brand}</CardTitle><CardDescription>{ar ? "إعدادات العمل المشتركة لكل الصفحات." : "Shared identity settings used by all pages in this business."}</CardDescription></CardHeader><CardContent><Region state={brand.state} retry={brand.reload} empty={<EmptyState title={ar ? "تعذر تحميل إعدادات العلامة" : "Brand settings unavailable"} description={ar ? "تعذر العثور على إعدادات العلامة الحالية." : "No current brand settings were returned."} />}>{(settings) => <BrandSettingsEditor key={settings.revision} value={settings} businessId={businessId} locale={locale} onSaved={brand.reload} />}</Region></CardContent></Card>
      <PlanTierCard businessId={businessId} locale={locale} />
      <Region state={overview.state} retry={overview.reload} empty={null}>{(data) => <BusinessLifecycle business={data.business} businessId={businessId} locale={locale} onSaved={overview.reload} />}</Region>
  </div>;
}
function BrandSettingsEditor({ value, businessId, locale, onSaved }: { value: { revision: number; paletteId: string; logoAssetId: string | null; coverAssetId: string | null }; businessId: string; locale: "en" | "ar"; onSaved: () => void }) {
  const [paletteId, setPaletteId] = useState<string>(value.paletteId); const [logoAssetId, setLogoAssetId] = useState(value.logoAssetId ?? ""); const [coverAssetId, setCoverAssetId] = useState(value.coverAssetId ?? ""); const [status, setStatus] = useState(""); const [pending, setPending] = useState(false); const ar = locale === "ar";
  async function save(event: FormEvent) { event.preventDefault(); setPending(true); setStatus(""); try { await staffApi.saveBrand(businessId, { expectedRevision: value.revision, paletteId, logoAssetId: logoAssetId.trim() || null, coverAssetId: coverAssetId.trim() || null }); setStatus(ar ? "تم حفظ إعدادات العلامة." : "Business brand settings saved."); onSaved(); } catch (error) { setStatus(failed(error).message); } finally { setPending(false); } }
  return <form className="grid gap-4" onSubmit={save}><PalettePicker value={paletteId} onChange={setPaletteId} locale={locale} />
    <Field id="business-logo-asset" label={ar ? "معرّف أصل الشعار" : "Logo asset ID"} value={logoAssetId} onChange={setLogoAssetId} help={ar ? "استخدم مكتبة الوسائط للبحث عن أصل في صفحات هذا النشاط." : "Use the media library to find an asset on any page in this business."} />
    <Field id="business-cover-asset" label={ar ? "معرّف أصل الغلاف" : "Cover asset ID"} value={coverAssetId} onChange={setCoverAssetId} help={ar ? "استخدم مكتبة الوسائط للبحث عن أصل في صفحات هذا النشاط." : "Use the media library to find an asset on any page in this business."} />
    <div className="flex flex-wrap items-center gap-3"><Button type="submit" disabled={pending || (paletteId === value.paletteId && logoAssetId === (value.logoAssetId ?? "") && coverAssetId === (value.coverAssetId ?? ""))}>{pending ? (ar ? "جارٍ الحفظ…" : "Saving…") : ar ? "حفظ العلامة" : "Save brand settings"}</Button>{status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}</div>
  </form>;
}
