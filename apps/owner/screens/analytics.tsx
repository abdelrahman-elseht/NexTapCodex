// Owns the Analytics route and report loading; report rows live in analytics-report.tsx, the busiest order hours card in
// order-hours.tsx. No tracking settings: on tier 3
// and 4 every button and menu item is counted (analytics pack, tier plan 2026-12-14).
import { useEffect, useState } from "react";
import { LoadingState, ErrorState } from "@/apps/shared/data-state";
import { ownerGet } from "../api";
import { labels, asError, PageHeader, Frame } from "../ui";
import type { ContextProps } from "../types";
import { AnalyticsReportView, NotInPlan, reportRows, trackingNames, type OwnerAnalyticsReport, type ReportRow } from "./analytics-report";
import type { TrackingOptions } from "./tracking/tracking-model";
import OrderHours from "./order-hours";

export default function Analytics({ businessId, pageId, locale }: ContextProps) {
  const [rows, setRows] = useState<ReportRow[] | null>(null);
  const [countedThrough, setCountedThrough] = useState<string | null>(null);
  const [requiredTier, setRequiredTier] = useState<number | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  async function load() {
    setLoading(true); setError(null);
    try {
      // The tap totals are kept per day in the café's time zone: the server picks the last 30 of those days, so a phone in
      // another time zone or with a wrong date still sees the same numbers (job 7).
      const report = await ownerGet<OwnerAnalyticsReport>(businessId, pageId, "/tracking/report?lastDays=30");
      // Names are only fetched when there are numbers to label, so a page without reporting costs one request.
      const options = report.status === "available" ? await ownerGet<TrackingOptions>(businessId, pageId, "/tracking").catch(() => null) : null;
      setRequiredTier(report.status === "not_in_plan" ? report.requiredTier ?? 3 : null);
      setRows(reportRows(report, trackingNames(options, locale), locale));
      setCountedThrough(report.countedThrough ?? null);
    } catch (e) { setError(asError(e)); } finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, [businessId, pageId, locale]);
  // The tour says how taps are counted only where the plan counts them.
  const counted = loading || requiredTier !== null ? {} : { help: "tour.stats.about" as const };
  return <div data-testid="owner-main" data-page="owner-analytics">
    <PageHeader title={labels[locale].analytics} data-help={counted.help} description={locale === "en" ? "How many people tap your buttons and menu items." : "عدد من يضغطون على أزرارك وأصناف قائمتك."} />
    <div className="grid gap-4">
    <Frame title={locale === "en" ? "Last 30 days" : "آخر 30 يوماً"}>
      {loading ? <LoadingState label={locale === "en" ? "Loading analytics" : "جارٍ تحميل التحليلات"} /> : error ? <ErrorState error={{ code: "analytics_unavailable", message: error.message }} onRetry={() => void load()} /> : requiredTier !== null ? <NotInPlan tier={requiredTier} locale={locale} /> : <AnalyticsReportView rows={rows} locale={locale} countedThrough={countedThrough} />}
    </Frame>
    <Frame title={locale === "en" ? "Busiest hours for orders" : "أكثر ساعات الطلبات ازدحامًا"}>
      <OrderHours businessId={businessId} pageId={pageId} locale={locale} />
    </Frame>
    </div>
  </div>;
}
