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
import { AsyncRegion as Region, failed, useDebouncedValue, useRequest } from "../staff-state";
import { buildAnalyticsCsv } from "../analytics-export";
import { ScreenHeader, Field, ContractNotice } from "./shared";
import { CardManagement } from "./operations/cards";
import { SlugDecision } from "./operations/slug-review";
import { BusinessSettingsScreen } from "./business-settings";
import { PageSchedules } from "./operations/schedules";
import { MediaManager } from "./operations/media";
import { LeadsManager } from "./operations/leads";
import { InvitationList } from "./operations/invitations";
import { activityLine, auditActionLabel, auditActorLabel, humanizeCode } from "../staff-wording";
import { formatStaffDate } from "../staff-labels";
import { formatUtcDay, lastDaysRange } from "../analytics-export";


export function StaffOperationsScreen() {
  const { businessId = "" } = useParams(); const locale = useLocale(); const ar = locale === "ar";
  const leaf = globalThis.location.pathname.split("/").filter(Boolean).at(-1) ?? "overview";
  const [search, setSearch] = useState(""); const [fromDay, setFromDay] = useState(() => lastDaysRange(new Date()).from); const [throughDay, setThroughDay] = useState(() => lastDaysRange(new Date()).through);
  const [loadedRange, setLoadedRange] = useState<{ from: string; through: string; request: number } | null>(null);
  const auditSearch = useDebouncedValue(search.trim());
  const query = useRequest<unknown>(async (signal) => {
    if (leaf === "audit") return staffApi.auditSearch(businessId, auditSearch, signal);
    if (leaf === "analytics" && loadedRange) return { data: await staffApi.analytics(businessId, loadedRange.from, loadedRange.through, signal) };
    if (leaf === "analytics") return { data: null };
    if (leaf === "recovery") return staffApi.recovery(businessId, signal);
    return { data: null };
  }, `ops:${businessId}:${leaf}:${auditSearch}:${loadedRange?.from ?? ""}:${loadedRange?.through ?? ""}:${loadedRange?.request ?? 0}`);
  const labels: Record<string, [string, string]> = {
    analytics: ["Analytics", "Daily taps on the page buttons."],
    grants: ["Owner grants", "Review owner invitation status for this business."],
    media: ["Media library", "Search this business's photos and see which page each one belongs to."],
    schedules: ["Schedules", "Opening hours, offers and announcements for a page."],
    cards: ["Card inventory", "Search card inventory, assign, reassign or deactivate cards."],
    manufacturing: ["Manufacturing", "Create card batches and download their files."],
    audit: ["Audit log", "Search a read-only business activity log."],
    recovery: ["Support & recovery", "Unfinished publishes and catalog repairs."],
    "slug-review": ["URL review", "Review owner URL requests and record a staff decision."],
    access: ["Staff access", "Staff members and what each one can do."],
    settings: ["Business settings", "Brand colours and images, plan, and the business name and archive status."],
    leads: ["Leads", "Wi-Fi sign-ups for a page."],
  };
  const [title, description] = labels[leaf] ?? ["Business settings", "Brand, plan and business name."];
  const contractSupported = ["audit", "recovery", "analytics"].includes(leaf);
  const [quantity, setQuantity] = useState("25"); const [batchMessage, setBatchMessage] = useState(""); const [batchPending, setBatchPending] = useState(false);
  const [batchSearch, setBatchSearch] = useState("");
  const batches = useRequest((signal) => staffApi.manufacturingBatches(businessId, batchSearch, signal), `batches:${businessId}:${batchSearch}`);
  async function createBatch(event: FormEvent) { event.preventDefault(); const count = Number(quantity); if (!Number.isInteger(count) || count < 1 || count > 1000) { setBatchMessage(ar ? "أدخل عدداً صحيحاً بين 1 و1000." : "Enter a whole number from 1 to 1000."); return; } setBatchPending(true); setBatchMessage(""); try { const idempotencyKey = crypto.randomUUID(); const result = await staffApi.createManufacturingBatch(businessId, count, idempotencyKey); const batch = result.data; setBatchMessage(`${batch.batchCode} created with ${batch.quantity} cards.`); batches.reload(); } catch (error) { setBatchMessage(failed(error).message); } finally { setBatchPending(false); } }
  return <div className="grid gap-6"><ScreenHeader title={ar ? localizeTitle(leaf) : title} description={ar ? "الأعمال تظل مقيدة بالفرع والنطاق والصلاحيات التي يؤكدها الخادم." : description} />
    {!contractSupported && !["manufacturing", "cards", "media", "leads", "grants", "schedules", "slug-review", "settings"].includes(leaf) && <ContractNotice title={ar ? "الخدمة غير متاحة" : "Operation not available"} description={unavailableCopy(leaf, ar)} />}
    {leaf === "manufacturing" && <><Card><CardHeader><CardTitle>{ar ? "إنشاء دفعة" : "Create a batch"}</CardTitle><CardDescription>{ar ? "أنشئ دفعة بطاقات جديدة." : "Create a new batch of cards."}</CardDescription></CardHeader><CardContent><form className="grid max-w-md gap-3" onSubmit={createBatch}><Field id="manufacturing-quantity" label={ar ? "عدد البطاقات" : "Card quantity"} value={quantity} onChange={setQuantity} required help={ar ? "من 1 إلى 1000 بطاقة." : "From 1 to 1,000 cards."} /><Button type="submit" size="touch" disabled={batchPending}>{batchPending ? (ar ? "جارٍ الإنشاء…" : "Creating…") : (ar ? "إنشاء دفعة" : "Create batch")}</Button>{batchMessage && <p role="status" className="text-sm text-muted-foreground">{batchMessage}</p>}</form></CardContent></Card><Card><CardHeader><CardTitle>{ar ? "سجل الدفعات" : "Batch history"}</CardTitle><CardDescription>{ar ? "الحالة حسب حالة البطاقات، مع تنزيل ملفات الدفعات." : "Card counts by state and downloadable batch files."}</CardDescription></CardHeader><CardContent className="grid gap-4"><label className="grid max-w-lg gap-1.5 text-sm font-medium" htmlFor="batch-search">{ar ? "بحث في الدفعات" : "Search batches"}<Input id="batch-search" type="search" value={batchSearch} onChange={(event) => setBatchSearch(event.target.value)} /></label><Region state={batches.state} retry={batches.reload} empty={<EmptyState title={ar ? "لا توجد دفعات" : "No batches"} description={ar ? "أنشئ الدفعة الأولى للبدء." : "Create the first batch to get started."} />}>{(data) => data.batches.length ? <ul className="grid gap-3">{data.batches.map((batch) => <li key={batch.batchId} className="flex flex-wrap items-center justify-between gap-3 border-b pb-3 last:border-0"><div className="grid min-w-0 gap-1"><p className="text-sm font-medium">{batch.batchCode} · {batch.quantity} {ar ? "بطاقة" : "cards"}</p><p className="text-xs text-muted-foreground">{Object.entries(batch.stateCounts).map(([state, count]) => `${state}: ${count}`).join(" · ")} · {batch.createdAt}</p></div><Button type="button" variant="outline" size="touch" onClick={async () => { try { const blob = await staffApi.exportManufacturingBatch(businessId, batch.batchId); const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = `${batch.batchCode}.zip`; anchor.click(); URL.revokeObjectURL(url); } catch (error) { setBatchMessage(failed(error).message); } }}>{ar ? "تنزيل الدفعة" : "Download batch"}</Button></li>)}</ul> : <EmptyState title={ar ? "لا توجد دفعات مطابقة" : "No matching batches"} description={ar ? "عدّل البحث أو امسحه لعرض الدفعات." : "Adjust or clear the search to see batches."} />}</Region><ContractNotice title={ar ? "إعادة المحاولة" : "Retry"} description={ar ? "لا يمكن إعادة إنشاء دفعة؛ نزّل ملفها مرة أخرى بدلاً من ذلك." : "A batch can't be made again. Download its file again instead."} /></CardContent></Card></>}
    {leaf === "cards" && <><Card><CardHeader><CardTitle>{ar ? "مخزون البطاقات" : "Card inventory"}</CardTitle><CardDescription>{ar ? "ابحث في البطاقات وصفّها." : "Search and filter cards."}</CardDescription></CardHeader><CardContent><CardManagement businessId={businessId} locale={locale} /></CardContent></Card><ContractNotice title={ar ? "روابط البطاقات" : "Card links"} description={ar ? "لتنزيل روابط البطاقات استخدم ملف الدفعة في قسم التصنيع." : "To get card links, download the batch file under Manufacturing."} /></>}
    {leaf === "media" && <Card><CardHeader><CardTitle>{ar ? "مكتبة الوسائط" : "Business media library"}</CardTitle><CardDescription>{ar ? "ابحث في صور النشاط واعرف الصفحة التي تتبعها كل صورة ومواضع استخدامها." : "Search this business's photos and see which page each one belongs to and where it is used."}</CardDescription></CardHeader><CardContent><MediaManager businessId={businessId} locale={locale} /></CardContent></Card>}
    {leaf === "leads" && <Card><CardHeader><CardTitle>{ar ? "العملاء المحتملون" : "Wi-Fi leads"}</CardTitle><CardDescription>{ar ? "تظهر بيانات النموذج فقط لمن لديه صلاحية." : "Form answers show only to staff allowed to see them."}</CardDescription></CardHeader><CardContent><LeadsManager businessId={businessId} locale={locale} /></CardContent></Card>}
    {leaf === "grants" && <Card><CardHeader><CardTitle>{ar ? "دعوات المالك" : "Owner invitations"}</CardTitle><CardDescription>{ar ? "حالة الدعوات المرسلة للمالكين." : "Status of the invitations sent to owners."}</CardDescription></CardHeader><CardContent><InvitationList businessId={businessId} locale={locale} /></CardContent></Card>}
    {leaf === "slug-review" && <Card><CardHeader><CardTitle>{ar ? "قرار طلب الرابط" : "Decide a URL request"}</CardTitle><CardDescription>{ar ? "اكتب سبباً لكل قرار." : "Each decision needs a reason."}</CardDescription></CardHeader><CardContent><SlugDecision businessId={businessId} locale={locale} onChanged={() => undefined} /></CardContent></Card>}
    {leaf === "settings" && <BusinessSettingsScreen businessId={businessId} locale={locale} />}
    {leaf === "schedules" && <Card><CardHeader><CardTitle>{ar ? "جداول الصفحة" : "Page schedules"}</CardTitle><CardDescription>{ar ? "اختر صفحة لعرض جداولها." : "Pick a page to see its schedules."}</CardDescription></CardHeader><CardContent><PageSchedules businessId={businessId} locale={locale} /></CardContent></Card>}
    {contractSupported && <Card><CardHeader><CardTitle>{title}</CardTitle><CardDescription>{ar ? "تظهر هنا فقط البيانات المسموح لك برؤيتها." : "You only see what your access allows."}</CardDescription></CardHeader><CardContent className="grid gap-4">
      {leaf === "audit" && <label className="relative block max-w-lg" htmlFor="staff-audit-search"><Search className="pointer-events-none absolute start-3 top-2.5 size-4 text-muted-foreground" aria-hidden="true" /><Input id="staff-audit-search" className="ps-9" type="search" placeholder={ar ? "ابحث في سجل التدقيق…" : "Search audit events…"} value={search} onChange={(event) => setSearch(event.target.value)} /></label>}
      {leaf === "analytics" && <form className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]" onSubmit={(event) => { event.preventDefault(); if (fromDay && throughDay && fromDay <= throughDay) setLoadedRange((previous) => ({ from: fromDay, through: throughDay, request: (previous?.request ?? 0) + 1 })); }}><Field id="analytics-from" type="date" label={ar ? "من" : "From"} value={fromDay} onChange={setFromDay} required help={ar ? "تُحسب الأيام بتوقيت UTC." : "Days are counted in UTC."} /><Field id="analytics-through" type="date" label={ar ? "إلى" : "To"} value={throughDay} onChange={setThroughDay} required help={ar ? "يشمل هذا اليوم." : "This day is included."} /><Button type="submit" variant="outline" className="self-end" disabled={!fromDay || !throughDay || fromDay > throughDay}><RefreshCw aria-hidden="true" />{ar ? "تحديث التقرير" : "Load report"}</Button></form>}
      <Region state={query.state} retry={query.reload} empty={leaf === "analytics" ? <EmptyState title={ar ? "اختر الأيام" : "Choose the days"} description={ar ? "اختر الأيام التي تريد عرضها (آخر 7 أيام محددة مسبقاً)، ثم حمّل التقرير." : "Pick the days to show (the last 7 days are filled in), then load the report."} action={<Button type="button" size="touch" variant="outline" onClick={() => { if (!fromDay) document.getElementById("analytics-from")?.focus(); else if (!throughDay || fromDay > throughDay) document.getElementById("analytics-through")?.focus(); else setLoadedRange((previous) => ({ from: fromDay, through: throughDay, request: (previous?.request ?? 0) + 1 })); }}>{ar ? "اختيار التواريخ" : "Choose dates"}</Button>} /> : <EmptyState title={ar ? "لا توجد سجلات" : "No records"} description={ar ? "لا توجد عناصر لهذا النشاط." : "There are no entries for this business."} />}>{(data) => {
        if (leaf === "audit") { const events = (data as { events: Array<{ id: string; actorId: string; operation: string; entityType: string; entityId: string; outcome: string; createdAt: string }> }).events; return events.length ? <ul className="grid gap-3">{events.map((event) => <li key={event.id} className="grid gap-1 border-b pb-3 text-sm last:border-0"><span className="font-medium">{auditActionLabel(event.operation, locale)}</span><span><bdi>{activityLine(event, locale).detail}</bdi></span><span className="text-xs text-muted-foreground"><bdi>{auditActorLabel(event.actorId, locale)}</bdi> · <bdi>{formatStaffDate(event.createdAt, locale)}</bdi></span></li>)}</ul> : auditSearch ? <EmptyState title={ar ? "لا توجد سجلات مطابقة" : "No matching events"} description={ar ? "عدّل البحث أو امسحه لعرض النشاط." : "Adjust or clear the search to see activity."} action={<Button type="button" variant="outline" onClick={() => setSearch("")}>{ar ? "مسح البحث" : "Clear search"}</Button>} /> : <EmptyState title={ar ? "لا يوجد نشاط بعد" : "No activity yet"} description={ar ? "لم تُسجل أي تغييرات لهذا النشاط بعد." : "No changes have been recorded for this business yet."} />; }
        if (leaf === "analytics") { const { actions: rows } = data as StaffAnalyticsReport; return <div className="grid gap-3"><div className="flex flex-wrap items-center justify-between gap-2"><div className="grid gap-1"><p className="text-sm text-muted-foreground">{ar ? "ضغطات الزوار على أزرار الصفحة في الأيام المختارة." : "Visitor taps on the page buttons in the chosen days."}</p><p className="text-xs text-muted-foreground" role="status">{ar ? "عدد مشاهدات الصفحة غير متاح هنا بعد." : "Page view counts are not available here yet."}</p></div>{rows.length > 0 && <Button type="button" size="touch" variant="outline" onClick={() => { const blob = new Blob([buildAnalyticsCsv(rows)], { type: "text/csv;charset=utf-8" }); const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = `profile-actions-${loadedRange?.from}-${loadedRange?.through}.csv`; anchor.click(); URL.revokeObjectURL(url); }}><Download aria-hidden="true" />{ar ? "تصدير CSV" : "Export CSV"}</Button>}</div>{rows.length ? <ul className="grid gap-2">{rows.map((row) => <li key={row.utcDay} className="grid gap-1 border-b pb-2 text-sm sm:grid-cols-4"><span className="font-medium"><bdi>{formatUtcDay(row.utcDay, locale)}</bdi></span><span>{ar ? "واتساب" : "WhatsApp"}: {row.whatsapp}</span><span>{ar ? "اتصال" : "Phone"}: {row.phone}</span><span>{ar ? "الاتجاهات" : "Directions"}: {row.directions}</span></li>)}</ul> : <EmptyState title={ar ? "لا توجد إجراءات" : "No profile actions"} description={ar ? "لم تُسجل إجراءات في النطاق الزمني المختار." : "No profile actions were recorded in this date range."} />}</div>; }
        if (leaf === "recovery") return <RecoveryStatus data={data as RecoverySnapshot} locale={locale} onRefresh={query.reload} />;
        return null;
      }}</Region>
    </CardContent></Card>}
  </div>;
}
export function RecoveryStatus({ data, locale, onRefresh }: { data: RecoverySnapshot; locale: "en" | "ar"; onRefresh: () => void }) {
  const ar = locale === "ar";
  // Verified publications are rollback history, not work items; only candidates and repairs need attention.
  const needsAttention = data.publicationCandidates.length > 0 || data.pendingCatalogRepairs.length > 0;
  const details = <RecoveryDetails data={data} locale={locale} />;
  if (needsAttention) return details;
  return <div className="grid gap-3"><EmptyState
    title={ar ? "لا توجد عناصر استرداد معلقة" : "No recovery items need attention"}
    description={ar ? "لا توجد عمليات نشر أو إصلاحات كتالوج معلقة لهذا النشاط. حدّث الحالة للتحقق مرة أخرى." : "There are no unfinished publishes or pending catalog repairs for this business. Refresh the status to check again."}
    action={<Button type="button" size="touch" variant="outline" onClick={onRefresh}><RefreshCw aria-hidden="true" />{ar ? "تحديث الحالة" : "Refresh recovery status"}</Button>}
  />{data.publications.length > 0 && details}</div>;
}
const CANDIDATE_STATUS: Record<string, [string, string]> = { prepared: ["Being prepared", "قيد التجهيز"], verified: ["Checked, not live yet", "تم التحقق، لم تُنشر بعد"], activated: ["Live", "منشورة"], failed: ["Failed", "فشلت"], cancelled: ["Cancelled", "ملغاة"] };
/** Recovery records as sentences. Page and record ids stay out of the text (they are in each row's tooltip). */
function RecoveryDetails({ data, locale }: { data: RecoverySnapshot; locale: "en" | "ar" }) {
  const ar = locale === "ar"; const when = (value: unknown) => formatStaffDate(typeof value === "string" ? value : null, locale);
  const rows = (items: RecoveryRow[], line: (item: RecoveryRow) => string) => <ul className="grid gap-1.5">{items.map((item, index) => <li key={index} className="border-b pb-1.5 text-sm last:border-0" title={[item.candidateId, item.publicationId, item.pageId].filter(Boolean).join(" · ")}><bdi>{line(item)}</bdi></li>)}</ul>;
  return <div className="grid gap-4">
    {data.publicationCandidates.length > 0 && <section className="grid gap-2"><h2 className="text-sm font-semibold">{ar ? "عمليات نشر لم تكتمل" : "Publishes not finished"}</h2>{rows(data.publicationCandidates, (item) => `${ar ? "الإصدار" : "Version"} ${String(item.version ?? "—")} · ${(CANDIDATE_STATUS[String(item.status)] ?? [humanizeCode(String(item.status ?? "")), humanizeCode(String(item.status ?? ""))])[ar ? 1 : 0]} · ${ar ? "بدأ" : "started"} ${when(item.createdAt)}`)}</section>}
    {data.pendingCatalogRepairs.length > 0 && <section className="grid gap-2"><h2 className="text-sm font-semibold">{ar ? "إصلاحات كتالوج معلقة" : "Catalog repairs waiting"}</h2>{rows(data.pendingCatalogRepairs, (item) => `${ar ? "محاولات" : "Tries"}: ${String(item.attempts ?? 0)} · ${item.lastErrorCode ? `${ar ? "آخر مشكلة" : "last problem"}: ${humanizeCode(String(item.lastErrorCode))}` : (ar ? "لا توجد مشكلة مسجلة" : "no problem recorded")} · ${when(item.updatedAt)}`)}</section>}
    {data.publications.length > 0 && <details className="grid gap-2"><summary className="cursor-pointer text-sm font-semibold">{ar ? `النسخ المنشورة سابقاً (${data.publications.length})` : `Earlier published versions (${data.publications.length})`}</summary>{rows(data.publications, (item) => `${ar ? "الإصدار" : "Version"} ${String(item.version ?? "—")} · ${ar ? "نُشر" : "published"} ${when(item.verifiedAt ?? item.createdAt)}`)}</details>}
    <p className="text-sm text-muted-foreground">{ar ? "الاسترداد أو التراجع يتطلب عملية موثقة مستقلة؛ العرض هنا للقراءة فقط." : "Rollback or takedown requires a separately confirmed operation. This view is read-only."}</p>
  </div>;
}
type RecoveryRow = Record<string, unknown>;
type RecoverySnapshot = {
  publicationCandidates: RecoveryRow[];
  publications: RecoveryRow[];
  pendingCatalogRepairs: RecoveryRow[];
};
function unavailableCopy(_leaf: string, ar: boolean) {
  return ar ? "هذا الجزء غير متاح بعد في تطبيق الفريق." : "This part isn't available in the staff app yet.";
}
function localizeTitle(leaf: string) {
  const names: Record<string, string> = { analytics: "التحليلات", grants: "صلاحيات المالكين", media: "مكتبة الوسائط", schedules: "الجداول", cards: "بطاقات الملف", manufacturing: "التصنيع", audit: "سجل التدقيق", recovery: "الدعم والاسترداد", "slug-review": "مراجعة الروابط", access: "صلاحيات الفريق", settings: "إعدادات النشاط", leads: "العملاء المحتملون" };
  return names[leaf] ?? "إدارة النشاط";
}
