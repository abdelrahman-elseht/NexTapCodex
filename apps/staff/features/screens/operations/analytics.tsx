/** One page's tap report for staff: the owner report's nightly totals, day by day, with a CSV of what is shown. */
import { useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import { EmptyState } from "@/apps/shared/data-state";
import { Button } from "@/apps/shared/components/ui/button";
import { zoneWords } from "@/apps/shared/clock";
import { staffApi, type StaffTapReport } from "../../staff-api";
import { AsyncRegion as Region, useRequest } from "../../staff-state";
import { buildAnalyticsCsv, formatDay, lastDaysRange, tapColumns, type TapNameOptions } from "../../analytics-export";
import { Field, PageSelector } from "../shared";

type Loaded = { report: StaffTapReport; names: TapNameOptions | null };

export function AnalyticsPanel({ businessId, locale }: { businessId: string; locale: "en" | "ar" }) {
  const ar = locale === "ar";
  const [fromDay, setFromDay] = useState(() => lastDaysRange(new Date()).from);
  const [throughDay, setThroughDay] = useState(() => lastDaysRange(new Date()).through);
  const [range, setRange] = useState<{ from: string; through: string; request: number } | null>(null);
  const [chosen, setChosen] = useState("");
  const overview = useRequest((signal) => staffApi.overview(businessId, signal), `analytics-pages:${businessId}`);
  const pages = overview.state.status === "success" ? overview.state.data.pages : [];
  const open = pages.filter((page) => !page.archivedAt);
  // A business with one page needs no choice.
  const pageId = chosen || (open.length === 1 ? open[0]!.pageId : "");
  const valid = Boolean(fromDay && throughDay && fromDay <= throughDay);
  const load = () => { if (valid) setRange((previous) => ({ from: fromDay, through: throughDay, request: (previous?.request ?? 0) + 1 })); };
  const query = useRequest<Loaded | null>(async (signal) => {
    if (!range || !pageId) return { data: null };
    const [report, names] = await Promise.all([staffApi.tapReport(businessId, pageId, range.from, range.through, signal),
      // without the names the counts still show
      staffApi.trackingOptions(businessId, pageId, signal).catch(() => null)]);
    return { data: { report, names } };
  }, `analytics:${businessId}:${pageId}:${range?.from ?? ""}:${range?.through ?? ""}:${range?.request ?? 0}`);

  const download = (csv: string) => {
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = `taps-${pages.find((page) => page.pageId === pageId)?.slug ?? "page"}-${range?.from}-${range?.through}.csv`;
    anchor.click(); URL.revokeObjectURL(url);
  };

  return <>
    {overview.state.status !== "loading" && open.length !== 1 && <PageSelector businessId={businessId} value={chosen} onChange={setChosen} label={ar ? "الصفحة" : "Page"} locale={locale} />}
    <form className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]" onSubmit={(event) => { event.preventDefault(); load(); }}>
      <Field id="analytics-from" type="date" label={ar ? "من" : "From"} value={fromDay} onChange={setFromDay} required help={ar ? "تُحسب الأيام بتوقيت الصفحة." : "Days are counted in the page's time zone."} />
      <Field id="analytics-through" type="date" label={ar ? "إلى" : "To"} value={throughDay} onChange={setThroughDay} required help={ar ? "يشمل هذا اليوم." : "This day is included."} />
      <Button type="submit" variant="outline" className="self-end" disabled={!valid || !pageId}><RefreshCw aria-hidden="true" />{ar ? "تحديث التقرير" : "Load report"}</Button>
    </form>
    <Region state={query.state} retry={query.reload} empty={<EmptyState title={ar ? "اختر الأيام" : "Choose the days"}
      description={pageId ? (ar ? "اختر الأيام التي تريد عرضها (آخر 7 أيام محددة مسبقاً)، ثم حمّل التقرير." : "Pick the days to show (the last 7 days are filled in), then load the report.")
        : (ar ? "اختر صفحة والأيام التي تريد عرضها، ثم حمّل التقرير." : "Pick a page and the days to show, then load the report.")}
      action={<Button type="button" size="touch" variant="outline" onClick={() => {
        if (!pageId) document.getElementById("staff-page-selector")?.focus();
        else if (!fromDay) document.getElementById("analytics-from")?.focus();
        else if (!valid) document.getElementById("analytics-through")?.focus();
        else load();
      }}>{ar ? "اختيار التواريخ" : "Choose dates"}</Button>} />}>
      {(data) => data && <TapReportView report={data.report} names={data.names} locale={locale} onExport={download} />}
    </Region>
  </>;
}

export function TapReportView({ report, names, locale, onExport }: { report: StaffTapReport; names: TapNameOptions | null; locale: "en" | "ar"; onExport: (csv: string) => void }) {
  const ar = locale === "ar";
  if (report.status !== "available") return <div role="status" className="grid gap-1 text-sm">
    <p className="font-medium">{report.requiredPro ? (ar ? "عدّ الضغطات متوفر مع Pro" : "Tap counts: Comes with Pro") : ar ? `عدّ الضغطات متاح من الباقة ${report.requiredTier}` : `Tap counts come with tier ${report.requiredTier}`}</p>
    <p className="text-muted-foreground">{ar ? "باقة هذا النشاط لا تشمل عدّ الضغطات، فلا توجد أرقام. يبدأ العدّ بعد تغيير الباقة." : "This business's plan has no tap counts, so there are no numbers. Counting starts once the plan includes it."}</p>
  </div>;
  const columns = tapColumns(report.days, names, locale);
  return <div className="grid gap-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="grid gap-1">
        <p className="text-sm text-muted-foreground">{ar ? "ضغطات الزوار على أزرار الصفحة وأصناف القائمة في الأيام المختارة." : "Visitor presses on the page buttons and menu items in the chosen days."}</p>
        <p className="text-sm font-medium">{ar ? "الضغطة ليست مكالمة ولا عملية بيع. ضغطة الصنف تعني أنه فُتح للمشاهدة." : "A press is not a call or a sale. For a menu item, it means someone opened it to look."}</p>
        <p className="text-xs text-muted-foreground">{report.countedThrough
          ? (ar ? `محسوبة حتى ${formatDay(report.countedThrough, locale)}. تظهر ضغطات اليوم صباح الغد.` : `Counted through ${formatDay(report.countedThrough, locale)}. Today's presses show tomorrow morning.`)
          : (ar ? "تُجمع الضغطات كل ليلة. تظهر أول الأرقام في الصباح التالي لأول ضغطات." : "Presses are added up each night. The first numbers show the morning after the first presses.")}</p>
        <p className="text-xs text-muted-foreground">{ar ? `تُحسب الأيام ${zoneWords(report.timeZone, locale)}.` : `Days are counted on ${zoneWords(report.timeZone, locale)}.`}</p>
        <p className="text-xs text-muted-foreground" role="status">{ar ? "عدد مشاهدات الصفحة غير متاح هنا بعد." : "Page view counts are not available here yet."}</p>
      </div>
      {report.days.length > 0 && <Button type="button" size="touch" variant="outline" onClick={() => onExport(buildAnalyticsCsv(report.days, columns, locale))}><Download aria-hidden="true" />{ar ? "تصدير CSV" : "Export CSV"}</Button>}
    </div>
    {report.days.length ? <ul className="grid gap-2">{report.days.map((day) => <li key={day.day} className="grid gap-1 border-b pb-2 text-sm sm:grid-cols-4">
      <span className="font-medium"><bdi>{formatDay(day.day, locale)}</bdi></span>
      <span className="flex flex-wrap gap-x-4 gap-y-1 sm:col-span-3">{columns.flatMap((column) => {
        const count = day.counts.find((one) => one.key === column.key)?.count;
        return count ? [<span key={column.key}><bdi>{column.name}</bdi>: {count}</span>] : [];
      })}</span>
    </li>)}</ul> : <EmptyState title={ar ? "لا توجد إجراءات" : "No profile actions"} description={ar ? "لم تُسجل إجراءات في النطاق الزمني المختار." : "No profile actions were recorded in this date range."} />}
  </div>;
}
