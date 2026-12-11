/** Staff workspace overview screen module. */
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ExternalLink, RefreshCw } from "lucide-react";
import { useLocale } from "@/apps/shared/locale";
import { EmptyState } from "@/apps/shared/data-state";
import { Badge } from "@/apps/shared/components/ui/badge";
import { Button } from "@/apps/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/apps/shared/components/ui/card";
import { staffApi } from "../staff-api";
import { AsyncRegion as Region, useRequest } from "../staff-state";
import { ScreenHeader } from "./shared";
import { BusinessSettings } from "./business-settings";
import { formatStaffDate, staffLabels } from "../staff-labels";

export function BusinessWorkspace() {
  const { businessId = "" } = useParams();
  const locale = useLocale(); const ar = locale === "ar";
  const labels = staffLabels[locale].overview;
  const [showArchived, setShowArchived] = useState(false);
  const overview = useRequest((signal) => staffApi.overview(businessId, signal, showArchived), `overview:${businessId}:${showArchived}`);
  return <div className="grid gap-6" data-testid="staff-business-context" data-business-id={businessId}>
    <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />{ar ? "عرض الصفحات المؤرشفة" : "Show archived pages"}</label>
    <ScreenHeader title={labels.title} description={`${labels.context}: ${businessId}`} action={<Button type="button" variant="outline" onClick={() => overview.reload()}><RefreshCw aria-hidden="true" />{labels.refresh}</Button>} />
    <div className="grid gap-4 xl:grid-cols-2">
      <Card><CardHeader><CardTitle>{labels.status}</CardTitle><CardDescription>{ar ? "حالة النشر والجدولة والنشاط المتاح." : "Publication, schedule and available activity."}</CardDescription></CardHeader><CardContent><Region state={overview.state} retry={overview.reload} empty={<EmptyState title={ar ? "لا توجد بيانات للنظرة العامة" : "Overview unavailable"} description={ar ? "لا يقدم الخادم ملخصاً لهذا النشاط حالياً." : "The service returned no overview for this business."} />}>{(data) => <div className="grid gap-4"><dl className="grid gap-3 sm:grid-cols-2">{[["Business", data.business.name], ["Status", data.business.status], ["Plan", data.business.planTier ?? "Not set"], ["Pages", data.pages.length]].map(([term, value]) => <div key={term} className="grid gap-0.5 border-b pb-2"><dt className="text-xs text-muted-foreground">{term}</dt><dd className="text-sm font-medium">{String(value)}</dd></div>)}</dl><div className="grid gap-2"><h2 className="text-sm font-semibold">{labels.activity}</h2>{data.recentActivity.length ? <ul className="grid gap-2">{data.recentActivity.slice(0, 5).map((item) => <li className="grid gap-0.5 border-b pb-2 text-sm last:border-0" key={item.id}><span>{item.operation} · {item.entityType} {item.entityId}</span><span className="text-xs text-muted-foreground">{item.outcome} · {formatStaffDate(item.createdAt, locale)}</span></li>)}</ul> : <p className="text-sm text-muted-foreground">{ar ? "لا توجد إجراءات بعد." : "No recent actions."}</p>}</div></div>}</Region></CardContent></Card>
      <Card><CardHeader><CardTitle>{labels.branches}</CardTitle><CardDescription>{ar ? "شجرة الصفحات التي أكدها الخادم مع حالة النشر والجدولة." : "The server-confirmed page tree with publication and schedule status."}</CardDescription></CardHeader><CardContent><Region state={overview.state} retry={overview.reload} empty={<EmptyState title={ar ? "لا توجد صفحات" : "No pages yet"} description={ar ? "ابدأ بإنشاء صفحة رئيسية." : "Start by creating a main page."} />}>{(data) => data.pages.length === 0 ? <EmptyState title={ar ? "لا توجد صفحات" : "No pages yet"} description={ar ? "ابدأ بإنشاء صفحة رئيسية." : "Start by creating a main page."} /> : <ul className="grid gap-2">{data.pages.map((page) => <li key={page.pageId} className="flex flex-wrap items-center justify-between gap-3 border-b py-2 last:border-0"><div className="min-w-0"><p className="truncate text-sm font-medium">{page.title} <Badge variant="outline">{page.pageKind}</Badge></p><p className="truncate text-xs text-muted-foreground">/{page.slug} · {page.availabilityState} · {page.activeScheduleCount} schedules</p></div><Button type="button" variant="outline" size="sm" render={<Link to={`/business/${encodeURIComponent(businessId)}/profile?pageId=${encodeURIComponent(page.pageId)}`} />}><ExternalLink aria-hidden="true" />{ar ? "فتح الملف" : "Open profile"}</Button></li>)}</ul>}</Region></CardContent></Card>
    </div>
      <BusinessSettings businessId={businessId} locale={locale} overviewState={overview.state} reloadOverview={overview.reload} />
  </div>;
}
