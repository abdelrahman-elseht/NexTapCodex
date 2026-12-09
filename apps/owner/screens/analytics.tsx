// Owns the Analytics route and report presentation; tracking settings live in a focused screen module.
import { useEffect, useState } from "react";
import { EmptyState, LoadingState, ErrorState } from "@/apps/shared/data-state";
import { Badge } from "@/apps/shared/components/ui/badge";
import { ownerGet } from "../api";
import { labels, asError, PageHeader, Frame } from "../ui";
import type { ContextProps } from "../types";
import { AnalyticsTracking } from "./analytics-tracking";

export default function Analytics({ businessId, pageId, locale }: ContextProps) {
  const [report, setReport] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  async function load() {
    setLoading(true); setError(null);
    try {
      const to = new Date(); const from = new Date(to); from.setUTCDate(to.getUTCDate() - 29);
      const day = (date: Date) => date.toISOString().slice(0, 10);
      setReport(await ownerGet(businessId, pageId, `/tracking/report?fromUtcDay=${day(from)}&throughUtcDay=${day(to)}`));
    } catch (e) { setError(asError(e)); } finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, [businessId, pageId]);
  return <div data-testid="owner-main" data-page="owner-analytics">
    <PageHeader title={labels[locale].analytics} description={locale === "en" ? "Page traffic and selected action reporting." : "تقارير زيارات الصفحة والإجراءات المحددة."} />
    <div className="mb-4"><AnalyticsTracking businessId={businessId} pageId={pageId} locale={locale} /></div>
    <Frame title={locale === "en" ? "Last 30 days" : "آخر 30 يوماً"}>
      {loading ? <LoadingState label="Loading analytics" /> : error ? <ErrorState error={{ code: "analytics_unavailable", message: error.message }} onRetry={() => void load()} /> : report ? <div role="status" className="grid gap-2">
        <Badge variant="secondary">{locale === "en" ? "Source status" : "حالة المصدر"}: {String(report.status ?? report.availability ?? "unavailable")}</Badge>
        <p className="text-sm text-muted-foreground">{locale === "en" ? "Values are shown only when the analytics provider returns verified data. No activity is not shown as zero." : "تظهر القيم فقط عند إرجاع مزود التحليلات بيانات موثقة. لا يُعرض غياب النشاط كصفر."}</p>
      </div> : <EmptyState title={locale === "en" ? "Report unavailable" : "التقرير غير متاح"} description={locale === "en" ? "The analytics provider did not return a report." : "لم يُرجع مزود التحليلات تقريراً."} />}
    </Frame>
  </div>;
}
