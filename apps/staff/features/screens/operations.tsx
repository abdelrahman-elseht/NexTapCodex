/** Staff operations screen module. */
import { useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import { Download, RefreshCw, Search } from "lucide-react";
import { useLocale } from "@/apps/shared/locale";
import { EmptyState } from "@/apps/shared/data-state";
import { Button } from "@/apps/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/apps/shared/components/ui/card";
import { Input } from "@/apps/shared/components/ui/input";
import { staffApi, type StaffAnalyticsReport,  } from "../staff-api";
import { AsyncRegion as Region, failed, useRequest } from "../staff-state";
import { buildAnalyticsCsv } from "../analytics-export";
import { ScreenHeader, Field, ContractNotice } from "./shared";
import { CardManagement } from "./operations/cards";
import { SlugDecision } from "./operations/slug-review";
import { BusinessSettingsScreen } from "./business-settings";
import { PageSchedules } from "./operations/schedules";
import { MediaManager } from "./operations/media";
import { LeadsManager } from "./operations/leads";
import { InvitationList } from "./operations/invitations";


export function StaffOperationsScreen() {
  const { businessId = "" } = useParams(); const locale = useLocale(); const ar = locale === "ar";
  const leaf = globalThis.location.pathname.split("/").filter(Boolean).at(-1) ?? "overview";
  const [search, setSearch] = useState(""); const [fromDay, setFromDay] = useState(""); const [throughDay, setThroughDay] = useState("");
  const [loadedRange, setLoadedRange] = useState<{ from: string; through: string; request: number } | null>(null);
  const query = useRequest<unknown>(async (signal) => {
    if (leaf === "audit") return staffApi.auditSearch(businessId, search, signal);
    if (leaf === "analytics" && loadedRange) return { data: await staffApi.analytics(businessId, loadedRange.from, loadedRange.through, signal) };
    if (leaf === "analytics") return { data: null };
    if (leaf === "recovery") return staffApi.recovery(businessId, signal);
    return { data: null };
  }, `ops:${businessId}:${leaf}:${search}:${loadedRange?.from ?? ""}:${loadedRange?.through ?? ""}:${loadedRange?.request ?? 0}`);
  const labels: Record<string, [string, string]> = {
    analytics: ["Analytics", "Daily profile actions from the current business analytics provider."],
    grants: ["Owner grants", "Review owner invitation status for this business."],
    media: ["Media library", "Search private media across this business and inspect page ownership and draft references."],
    schedules: ["Schedules", "Review schedule entries for a selected page. Editing requires current revision and generation."],
    cards: ["Card inventory", "Search card inventory, assign, reassign or deactivate cards."],
    manufacturing: ["Manufacturing", "Create batches, monitor generation and download manifests."],
    audit: ["Audit log", "Search a read-only business activity log."],
    recovery: ["Support & recovery", "Inspect recovery status and follow audited recovery paths."],
    "slug-review": ["URL review", "Review owner URL requests and record a staff decision."],
    access: ["Staff access", "Review staff identity status and scoped capabilities."],
    settings: ["Business settings", "Brand colours and images, plan, and the business name and archive status."],
    leads: ["Leads", "Permission-scoped Wi-Fi lead access follows selected page and retention rules."],
  };
  const [title, description] = labels[leaf] ?? ["Business settings", "Available settings are limited to the current service contracts."];
  const contractSupported = ["audit", "recovery", "analytics"].includes(leaf);
  const [quantity, setQuantity] = useState("25"); const [batchMessage, setBatchMessage] = useState(""); const [batchPending, setBatchPending] = useState(false);
  const [batchSearch, setBatchSearch] = useState("");
  const batches = useRequest((signal) => staffApi.manufacturingBatches(businessId, batchSearch, signal), `batches:${businessId}:${batchSearch}`);
  async function createBatch(event: FormEvent) { event.preventDefault(); const count = Number(quantity); if (!Number.isInteger(count) || count < 1 || count > 1000) { setBatchMessage(ar ? "أدخل عدداً صحيحاً بين 1 و1000." : "Enter a whole number from 1 to 1000."); return; } setBatchPending(true); setBatchMessage(""); try { const idempotencyKey = crypto.randomUUID(); const result = await staffApi.createManufacturingBatch(businessId, count, idempotencyKey); const batch = result.data; setBatchMessage(`${batch.batchCode} created with ${batch.quantity} cards.`); batches.reload(); } catch (error) { setBatchMessage(failed(error).message); } finally { setBatchPending(false); } }
  return <div className="grid gap-6"><ScreenHeader title={ar ? localizeTitle(leaf) : title} description={ar ? "الأعمال تظل مقيدة بالفرع والنطاق والصلاحيات التي يؤكدها الخادم." : description} />
    {!contractSupported && !["manufacturing", "cards", "media", "leads", "grants", "schedules", "slug-review", "settings"].includes(leaf) && <ContractNotice title={ar ? "الخدمة غير متاحة" : "Operation not available"} description={unavailableCopy(leaf, ar)} />}
    {leaf === "manufacturing" && <><Card><CardHeader><CardTitle>{ar ? "إنشاء دفعة" : "Create a batch"}</CardTitle><CardDescription>{ar ? "إنشاء دفعة بطاقات مع مفتاح idempotency." : "Create a card batch with an idempotency key."}</CardDescription></CardHeader><CardContent><form className="grid max-w-md gap-3" onSubmit={createBatch}><Field id="manufacturing-quantity" label={ar ? "عدد البطاقات" : "Card quantity"} value={quantity} onChange={setQuantity} required help={ar ? "من 1 إلى 1000 بطاقة." : "From 1 to 1,000 cards."} /><Button type="submit" size="touch" disabled={batchPending}>{batchPending ? (ar ? "جارٍ الإنشاء…" : "Creating…") : (ar ? "إنشاء دفعة" : "Create batch")}</Button>{batchMessage && <p role="status" className="text-sm text-muted-foreground">{batchMessage}</p>}</form></CardContent></Card><Card><CardHeader><CardTitle>{ar ? "سجل الدفعات" : "Batch history"}</CardTitle><CardDescription>{ar ? "الحالة حسب حالة البطاقات، مع تنزيل ملفات الدفعات." : "Card counts by state and downloadable batch files."}</CardDescription></CardHeader><CardContent className="grid gap-4"><label className="grid max-w-lg gap-1.5 text-sm font-medium" htmlFor="batch-search">{ar ? "بحث في الدفعات" : "Search batches"}<Input id="batch-search" type="search" value={batchSearch} onChange={(event) => setBatchSearch(event.target.value)} /></label><Region state={batches.state} retry={batches.reload} empty={<EmptyState title={ar ? "لا توجد دفعات" : "No batches"} description={ar ? "أنشئ الدفعة الأولى للبدء." : "Create the first batch to get started."} />}>{(data) => data.batches.length ? <ul className="grid gap-3">{data.batches.map((batch) => <li key={batch.batchId} className="flex flex-wrap items-center justify-between gap-3 border-b pb-3 last:border-0"><div className="grid min-w-0 gap-1"><p className="text-sm font-medium">{batch.batchCode} · {batch.quantity} {ar ? "بطاقة" : "cards"}</p><p className="text-xs text-muted-foreground">{Object.entries(batch.stateCounts).map(([state, count]) => `${state}: ${count}`).join(" · ")} · {batch.createdAt}</p></div><Button type="button" variant="outline" size="touch" onClick={async () => { try { const blob = await staffApi.exportManufacturingBatch(businessId, batch.batchId); const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = `${batch.batchCode}.zip`; anchor.click(); URL.revokeObjectURL(url); } catch (error) { setBatchMessage(failed(error).message); } }}>{ar ? "تنزيل الدفعة" : "Download batch"}</Button></li>)}</ul> : <EmptyState title={ar ? "لا توجد دفعات مطابقة" : "No matching batches"} description={ar ? "عدّل البحث أو امسحه لعرض الدفعات." : "Adjust or clear the search to see batches."} />}</Region><ContractNotice title={ar ? "إعادة المحاولة" : "Retry"} description={ar ? "لا توجد واجهة لإعادة محاولة دفعة؛ نزّل سجل الدفعة الحالية." : "Batch retry is not exposed by the service. Download the existing batch manifest."} /></CardContent></Card></>}
    {leaf === "cards" && <><Card><CardHeader><CardTitle>{ar ? "مخزون البطاقات" : "Card inventory"}</CardTitle><CardDescription>{ar ? "ابحث وصفّ البطاقات ضمن صلاحية المخزون." : "Search and filter cards within your inventory grant."}</CardDescription></CardHeader><CardContent><CardManagement businessId={businessId} locale={locale} /></CardContent></Card><ContractNotice title={ar ? "مخزون البطاقات" : "Card inventory"} description={ar ? "التصدير وإعادة المحاولة غير مدعومين في واجهة الخدمة الحالية." : "Token export is intentionally handled by batch download; card retry is not exposed."} /></>}
    {leaf === "media" && <Card><CardHeader><CardTitle>{ar ? "مكتبة الوسائط" : "Business media library"}</CardTitle><CardDescription>{ar ? "ابحث في الوسائط الخاصة عبر صفحات النشاط، مع عرض الصفحة المالكة وعدد مراجع المسودات." : "Search private media across this business and see each owning page and its draft reference count."}</CardDescription></CardHeader><CardContent><MediaManager businessId={businessId} locale={locale} /></CardContent></Card>}
    {leaf === "leads" && <Card><CardHeader><CardTitle>{ar ? "العملاء المحتملون" : "Wi-Fi leads"}</CardTitle><CardDescription>{ar ? "تظهر بيانات النموذج الحساسة فقط بعد تفويض الخادم." : "Submitted form values are shown only after server authorization."}</CardDescription></CardHeader><CardContent><LeadsManager businessId={businessId} locale={locale} /></CardContent></Card>}
    {leaf === "grants" && <Card><CardHeader><CardTitle>{ar ? "دعوات المالك" : "Owner invitations"}</CardTitle><CardDescription>{ar ? "عرض حالة الدعوات دون إظهار رموزها." : "Review invitation status. Invitation tokens are never displayed."}</CardDescription></CardHeader><CardContent><InvitationList businessId={businessId} locale={locale} /></CardContent></Card>}
    {leaf === "slug-review" && <Card><CardHeader><CardTitle>{ar ? "قرار طلب الرابط" : "Decide a URL request"}</CardTitle><CardDescription>{ar ? "كل قرار يتطلب سبباً وإصدار الصفحة الحالي." : "Every decision records a reason and the current page revision."}</CardDescription></CardHeader><CardContent><SlugDecision businessId={businessId} locale={locale} onChanged={() => undefined} /></CardContent></Card>}
    {leaf === "settings" && <BusinessSettingsScreen businessId={businessId} locale={locale} />}
    {leaf === "schedules" && <Card><CardHeader><CardTitle>{ar ? "جداول الصفحة" : "Page schedules"}</CardTitle><CardDescription>{ar ? "عرض الجداول يتطلب معرّف صفحة من شجرة الأعمال." : "Schedule reads require a page ID from the business tree."}</CardDescription></CardHeader><CardContent><PageSchedules businessId={businessId} locale={locale} /></CardContent></Card>}
    {contractSupported && <Card><CardHeader><CardTitle>{title}</CardTitle><CardDescription>{ar ? "تُتحقق الصلاحيات في كل طلب بواسطة الخادم." : "The server checks capability and business scope for every request."}</CardDescription></CardHeader><CardContent className="grid gap-4">
      {leaf === "audit" && <label className="relative block max-w-lg" htmlFor="staff-audit-search"><Search className="pointer-events-none absolute start-3 top-2.5 size-4 text-muted-foreground" aria-hidden="true" /><Input id="staff-audit-search" className="ps-9" type="search" placeholder={ar ? "ابحث في سجل التدقيق…" : "Search audit events…"} value={search} onChange={(event) => setSearch(event.target.value)} /></label>}
      {leaf === "analytics" && <form className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]" onSubmit={(event) => { event.preventDefault(); if (fromDay && throughDay && fromDay <= throughDay) setLoadedRange((previous) => ({ from: fromDay, through: throughDay, request: (previous?.request ?? 0) + 1 })); }}><Field id="analytics-from" type="date" label={ar ? "من يوم UTC" : "From UTC day"} value={fromDay} onChange={setFromDay} required /><Field id="analytics-through" type="date" label={ar ? "إلى يوم UTC" : "Through UTC day"} value={throughDay} onChange={setThroughDay} required /><Button type="submit" variant="outline" className="self-end" disabled={!fromDay || !throughDay || fromDay > throughDay}><RefreshCw aria-hidden="true" />{ar ? "تحديث التقرير" : "Load report"}</Button></form>}
      <Region state={query.state} retry={query.reload} empty={leaf === "analytics" ? <EmptyState title={ar ? "اختر نطاقاً زمنياً" : "Choose a date range"} description={ar ? "حدّد يومي UTC بترتيب صحيح ثم حمّل التقرير." : "Choose an inclusive UTC date range in chronological order, then load the report."} action={<Button type="button" size="touch" variant="outline" onClick={() => { if (!fromDay) document.getElementById("analytics-from")?.focus(); else if (!throughDay || fromDay > throughDay) document.getElementById("analytics-through")?.focus(); else setLoadedRange((previous) => ({ from: fromDay, through: throughDay, request: (previous?.request ?? 0) + 1 })); }}>{ar ? "اختيار التواريخ" : "Choose dates"}</Button>} /> : <EmptyState title={ar ? "لا توجد سجلات" : "No records"} description={ar ? "لا توجد عناصر لهذا النشاط." : "There are no entries for this business."} />}>{(data) => {
        if (leaf === "audit") { const events = (data as { events: Array<{ id: string; actorId: string; operation: string; entityType: string; entityId: string; outcome: string; createdAt: string }> }).events; return events.length ? <ul className="grid gap-3">{events.map((event) => <li key={event.id} className="grid gap-1 border-b pb-3 text-sm last:border-0"><span className="font-medium">{event.operation}</span><span>{event.entityType} · {event.entityId} · {event.outcome}</span><span className="text-xs text-muted-foreground">{event.actorId} · {event.createdAt}</span></li>)}</ul> : <EmptyState title={ar ? "لا توجد سجلات مطابقة" : "No matching events"} description={ar ? "عدّل البحث أو امسحه لعرض النشاط." : "Adjust or clear the search to see activity."} />; }
        if (leaf === "analytics") { const { actions: rows, views } = data as StaffAnalyticsReport; return <div className="grid gap-3"><div className="flex flex-wrap items-center justify-between gap-2"><div className="grid gap-1"><p className="text-sm text-muted-foreground">{ar ? "إجراءات الملف المسجلة محلياً ضمن النطاق المحدد، بالأيام بالتوقيت العالمي." : "Locally recorded profile actions in the selected UTC date range."}</p><p className="text-xs text-muted-foreground" role="status">{ar ? "مشاهدات الملف غير متاحة: لم يتم التحقق من مصدر التحليلات المستضاف." : `Profile views unavailable: hosted analytics data is not verified (${views}).`}</p></div>{rows.length > 0 && <Button type="button" size="touch" variant="outline" onClick={() => { const blob = new Blob([buildAnalyticsCsv(rows)], { type: "text/csv;charset=utf-8" }); const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = `profile-actions-${loadedRange?.from}-${loadedRange?.through}.csv`; anchor.click(); URL.revokeObjectURL(url); }}><Download aria-hidden="true" />{ar ? "تصدير CSV" : "Export CSV"}</Button>}</div>{rows.length ? <ul className="grid gap-2">{rows.map((row) => <li key={row.utcDay} className="grid gap-1 border-b pb-2 text-sm sm:grid-cols-4"><span className="font-medium">{row.utcDay} UTC</span><span>WhatsApp: {row.whatsapp}</span><span>Phone: {row.phone}</span><span>Directions: {row.directions}</span></li>)}</ul> : <EmptyState title={ar ? "لا توجد إجراءات" : "No profile actions"} description={ar ? "لم تُسجل إجراءات في النطاق الزمني المختار." : "No profile actions were recorded in this date range."} />}</div>; }
        if (leaf === "recovery") return <RecoveryStatus data={data as RecoverySnapshot} locale={locale} onRefresh={query.reload} />;
        return <pre className="overflow-auto rounded-md bg-muted p-3 text-xs" dir="auto">{JSON.stringify(data, null, 2)}</pre>;
      }}</Region>
    </CardContent></Card>}
  </div>;
}
export function RecoveryStatus({ data, locale, onRefresh }: { data: RecoverySnapshot; locale: "en" | "ar"; onRefresh: () => void }) {
  const ar = locale === "ar";
  // Verified publications are rollback history, not work items; only candidates and repairs need attention.
  const needsAttention = data.publicationCandidates.length > 0 || data.pendingCatalogRepairs.length > 0;
  const details = <div className="grid gap-3"><pre className="overflow-auto rounded-md bg-muted p-3 text-xs" dir="auto">{JSON.stringify(data, null, 2)}</pre><p className="text-sm text-muted-foreground">{ar ? "الاسترداد أو التراجع يتطلب عملية موثقة مستقلة؛ العرض هنا للقراءة فقط." : "Rollback or takedown requires a separately confirmed operation. This endpoint is read-only."}</p></div>;
  if (needsAttention) return details;
  return <div className="grid gap-3"><EmptyState
    title={ar ? "لا توجد عناصر استرداد معلقة" : "No recovery items need attention"}
    description={ar ? "لا توجد مرشحات نشر أو إصلاحات كتالوج معلقة لهذا النشاط. حدّث الحالة للتحقق مرة أخرى." : "There are no publication candidates or pending catalog repairs for this business. Refresh the status to check again."}
    action={<Button type="button" size="touch" variant="outline" onClick={onRefresh}><RefreshCw aria-hidden="true" />{ar ? "تحديث الحالة" : "Refresh recovery status"}</Button>}
  />{data.publications.length > 0 && details}</div>;
}
type RecoverySnapshot = {
  publicationCandidates: unknown[];
  publications: unknown[];
  pendingCatalogRepairs: unknown[];
};
function unavailableCopy(leaf: string, ar: boolean) {
  if (ar) return "لا توجد عملية API لهذا السطح في إصدار الخادم الحالي. لا تعرض هذه الواجهة عناصر أو تغييرات افتراضية. اطلب من مسؤول NexTap تفعيل العقد المطلوب.";
  const copy: Record<string, string> = {
    analytics: "No staff analytics endpoint is currently exposed. Do not infer profile views or branch comparisons from empty data.",
    grants: "Capability administration and owner-grant endpoints are not currently exposed to this staff UI.",
    media: "Media search is business-wide. Uploads and deletes use the owning page's page-scoped media operations; referenced draft assets cannot be deleted.",
    schedules: "Schedule endpoints exist, but require page ID and revision-safe payloads. Page discovery is missing, so this route cannot safely select a schedule target.",
    cards: "Card assignment/state endpoints exist, but the staff card inventory/list endpoint is not exposed.",
    manufacturing: "Batch create/export operations exist, but batch status/list and safe retry operations are not exposed.",
    access: "The capability directory and reason-required audited staff changes are not exposed by the current Worker API.",
    settings: "Business profile editing and full template authoring are not exposed by the current API contracts. Brand and branch timezone have separate controls.",
    leads: "Lead list/export/delete operations require a page ID. The business page tree is not available for safe selection.",
  };
  return copy[leaf] ?? "The current Worker does not expose an operation for this surface.";
}
function localizeTitle(leaf: string) {
  const names: Record<string, string> = { analytics: "التحليلات", grants: "صلاحيات المالكين", media: "مكتبة الوسائط", schedules: "الجداول", cards: "بطاقات الملف", manufacturing: "التصنيع", audit: "سجل التدقيق", recovery: "الدعم والاسترداد", "slug-review": "مراجعة الروابط", access: "صلاحيات الفريق", settings: "إعدادات النشاط", leads: "العملاء المحتملون" };
  return names[leaf] ?? "إدارة النشاط";
}
