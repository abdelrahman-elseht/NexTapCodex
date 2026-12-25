/** Staff workspace overview screen module: what is live. Brand, QR code, plan, name and archive are on the Settings screen. */
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ChevronRight, ExternalLink, RefreshCw, Settings } from "lucide-react";
import { useLocale } from "@/apps/shared/locale";
import { EmptyState } from "@/apps/shared/data-state";
import { Badge } from "@/apps/shared/components/ui/badge";
import { Button } from "@/apps/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/apps/shared/components/ui/card";
import { staffApi } from "../staff-api";
import { AsyncRegion as Region, useRequest } from "../staff-state";
import { ScreenHeader } from "./shared";
import { MissingMainPage } from "./missing-main-page";
import { formatStaffDate, staffLabels } from "../staff-labels";
import { activityLine, overviewFacts, pageAvailabilityLabel, pageKindLabel, schedulesCountLabel, unpublishedChangesLabel } from "../staff-wording";

export function BusinessWorkspace() {
  const { businessId = "" } = useParams();
  const locale = useLocale(); const ar = locale === "ar";
  const labels = staffLabels[locale].overview;
  const [showArchived, setShowArchived] = useState(false);
  const overview = useRequest((signal) => staffApi.overview(businessId, signal, showArchived), `overview:${businessId}:${showArchived}`);
  return <div className="grid gap-6" data-testid="staff-business-context" data-business-id={businessId}>
    <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />{ar ? "عرض الصفحات المؤرشفة" : "Show archived pages"}</label>
    <ScreenHeader title={labels.title} description={overview.state.status === "success" ? <>{labels.context}: <bdi>{overview.state.data.business.name}</bdi></> : labels.context} action={<Button type="button" variant="outline" onClick={() => overview.reload()}><RefreshCw aria-hidden="true" />{labels.refresh}</Button>} />
    <MissingMainPage key={businessId} businessId={businessId} locale={locale} onCreated={overview.reload}
      businessName={overview.state.status === "success" ? overview.state.data.business.name : ""}
      missing={overview.state.status === "success" ? overview.state.data.business.status === "active" && overview.state.data.pages.length === 0 : null} />
    <div className="grid gap-4 xl:grid-cols-2">
      <Card><CardHeader><CardTitle>{labels.status}</CardTitle><CardDescription>{ar ? "حالة النشر والجدولة والنشاط المتاح." : "Publication, schedule and available activity."}</CardDescription></CardHeader><CardContent><Region state={overview.state} retry={overview.reload} empty={<EmptyState title={ar ? "لا توجد بيانات للنظرة العامة" : "Overview unavailable"} description={ar ? "لا يقدم الخادم ملخصاً لهذا النشاط حالياً." : "The service returned no overview for this business."} />}>{(data) => <div className="grid gap-4"><dl className="grid gap-3 sm:grid-cols-2">{overviewFacts(data, locale).map(([term, value]) => <div key={term} className="grid gap-0.5 border-b pb-2"><dt className="text-xs text-muted-foreground">{term}</dt><dd className="text-sm font-medium" dir="auto">{value}</dd></div>)}</dl><div className="grid gap-2"><h2 className="text-sm font-semibold">{labels.activity}</h2>{data.pages.some((page) => page.hasUnpublishedChanges) && <p className="text-sm font-medium" data-testid="staff-unpublished-changes">{unpublishedChangesLabel(locale)}: <bdi>{data.pages.filter((page) => page.hasUnpublishedChanges).map((page) => page.title).join(", ")}</bdi></p>}{data.recentActivity.length ? <ul className="grid gap-2">{data.recentActivity.slice(0, 5).map((item) => { const line = activityLine(item, locale); return <li className="grid gap-0.5 border-b pb-2 text-sm last:border-0" key={item.id}><span>{line.action}</span><span className="text-xs text-muted-foreground"><bdi>{line.detail}</bdi> · <bdi>{formatStaffDate(item.createdAt, locale)}</bdi></span></li>; })}</ul> : <p className="text-sm text-muted-foreground">{ar ? "لا توجد إجراءات بعد." : "No recent actions."}</p>}</div></div>}</Region></CardContent></Card>
      <Card><CardHeader><CardTitle>{labels.branches}</CardTitle><CardDescription>{ar ? "شجرة الصفحات التي أكدها الخادم مع حالة النشر والجدولة." : "The server-confirmed page tree with publication and schedule status."}</CardDescription></CardHeader><CardContent><Region state={overview.state} retry={overview.reload} empty={<EmptyState title={ar ? "لا توجد صفحات" : "No pages yet"} description={ar ? "ابدأ بإنشاء صفحة رئيسية." : "Start by creating a main page."} />}>{(data) => data.pages.length === 0 ? <EmptyState title={ar ? "لا توجد صفحات" : "No pages yet"} description={ar ? "ابدأ بإنشاء صفحة رئيسية." : "Start by creating a main page."} /> : <ul className="grid gap-2">{data.pages.map((page) => <li key={page.pageId} className="flex flex-wrap items-center justify-between gap-3 border-b py-2 last:border-0"><div className="min-w-0"><p className="truncate text-sm font-medium"><bdi>{page.title}</bdi> <Badge variant="outline">{pageKindLabel(page.pageKind, locale)}</Badge>{page.hasUnpublishedChanges && <> <Badge variant="outline">{unpublishedChangesLabel(locale)}</Badge></>}</p><p className="truncate text-xs text-muted-foreground"><bdi dir="ltr">/{page.slug}</bdi> · {pageAvailabilityLabel(page.availabilityState, locale)} · {schedulesCountLabel(page.activeScheduleCount, locale)}</p></div><Button type="button" variant="outline" size="sm" render={<Link to={`/business/${encodeURIComponent(businessId)}/profile?pageId=${encodeURIComponent(page.pageId)}`} />}><ExternalLink aria-hidden="true" />{ar ? "فتح الملف" : "Open profile"}</Button></li>)}</ul>}</Region></CardContent></Card>
    </div>
    <Link to={`/business/${encodeURIComponent(businessId)}/settings`} className="flex min-h-14 items-center gap-3 rounded-lg border px-4 py-3 outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
      <Settings aria-hidden="true" className="size-5 shrink-0" />
      <span className="grid gap-0.5"><span className="text-sm font-medium">{ar ? "إعدادات النشاط" : "Business settings"}</span><span className="text-xs text-muted-foreground">{ar ? "العلامة ورمز QR والخطة والاسم والأرشفة" : "Brand, QR code, plan, name, archive"}</span></span>
      <ChevronRight aria-hidden="true" className="ms-auto size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
    </Link>
  </div>;
}
