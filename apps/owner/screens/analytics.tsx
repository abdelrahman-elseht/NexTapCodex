// Owns the Analytics route and report loading; tracking settings and report rows live in focused screen modules.
import { useEffect, useState } from "react";
import { LoadingState, ErrorState } from "@/apps/shared/data-state";
import { ownerGet } from "../api";
import { labels, asError, PageHeader, Frame } from "../ui";
import type { ContextProps } from "../types";
import { AnalyticsTracking } from "./analytics-tracking";
import { AnalyticsReportView, reportRows, trackingNames, type OwnerAnalyticsReport, type ReportRow } from "./analytics-report";
import type { TrackingOptions } from "./tracking/tracking-model";

export default function Analytics({ businessId, pageId, locale }: ContextProps) {
  const [rows, setRows] = useState<ReportRow[] | null>(null);
  const [countedThrough, setCountedThrough] = useState<string | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  async function load() {
    setLoading(true); setError(null);
    try {
      // Local days: the tap totals are kept per day in the page's time zone (the owner's own, in practice).
      const to = new Date(); const from = new Date(to); from.setDate(to.getDate() - 29);
      const day = (date: Date) => date.toLocaleDateString("en-CA");
      const report = await ownerGet<OwnerAnalyticsReport>(businessId, pageId, `/tracking/report?fromUtcDay=${day(from)}&throughUtcDay=${day(to)}`);
      // Names are only fetched when there are numbers to label, so a page without reporting costs one request.
      const options = report.status === "available" ? await ownerGet<TrackingOptions>(businessId, pageId, "/tracking").catch(() => null) : null;
      setRows(reportRows(report, trackingNames(options, locale), locale));
      setCountedThrough(report.countedThrough ?? null);
    } catch (e) { setError(asError(e)); } finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, [businessId, pageId, locale]);
  return <div data-testid="owner-main" data-page="owner-analytics">
    <PageHeader title={labels[locale].analytics} description={locale === "en" ? "How many people tap your buttons and menu items." : "عدد من يضغطون على أزرارك وأصناف قائمتك."} />
    <div className="mb-4"><AnalyticsTracking businessId={businessId} pageId={pageId} locale={locale} /></div>
    <Frame title={locale === "en" ? "Last 30 days" : "آخر 30 يوماً"}>
      {loading ? <LoadingState label={locale === "en" ? "Loading analytics" : "جارٍ تحميل التحليلات"} /> : error ? <ErrorState error={{ code: "analytics_unavailable", message: error.message }} onRetry={() => void load()} /> : <AnalyticsReportView rows={rows} locale={locale} countedThrough={countedThrough} />}
    </Frame>
  </div>;
}
