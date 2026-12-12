// Owns the "Last 30 days" numbers: turns the owner tracking report into plain rows with names owners recognise.
// Excludes loading (analytics.tsx) and the "What to track" settings (analytics-tracking.tsx).
import type { Locale } from "./catalog/catalog-model";
import { labelFor, type TrackingOptions } from "./tracking/tracking-model";

export type OwnerAnalyticsReport = {
  status?: string;
  report?: { actions?: Array<{ action: string; count: number }>; products?: Array<{ productId: string; count: number }> };
};
export type ReportRow = { key: string; name: string; count: number };

const copy = (locale: Locale, en: string, ar: string) => (locale === "en" ? en : ar);

/** Names for tracked actions and products, taken from the "What to track" options. */
export function trackingNames(options: TrackingOptions | null, locale: Locale): Map<string, string> {
  const names = new Map<string, string>();
  for (const group of options?.groups ?? []) for (const option of group.options) {
    names.set(`${option.kind === "product" ? "product" : "action"}:${option.id}`, labelFor(option.title ?? option.label, locale));
  }
  return names;
}

/** Rows to show, or null when the report holds no numbers yet. */
export function reportRows(value: OwnerAnalyticsReport | null, names: Map<string, string>, locale: Locale): ReportRow[] | null {
  if (!value || value.status !== "available" || !value.report) return null;
  const rows: ReportRow[] = [
    ...(value.report.actions ?? []).map((item) => ({ key: `action:${item.action}`, name: names.get(`action:${item.action}`) || copy(locale, "Button tap", "ضغطة زر"), count: item.count })),
    ...(value.report.products ?? []).map((item) => ({ key: `product:${item.productId}`, name: names.get(`product:${item.productId}`) || copy(locale, "Menu item", "صنف من القائمة"), count: item.count })),
  ];
  return rows.sort((a, b) => b.count - a.count);
}

export function AnalyticsReportView({ rows, locale }: { rows: ReportRow[] | null; locale: Locale }) {
  const number = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US");
  if (!rows) {
    return <div role="status" data-testid="owner-analytics-not-connected" className="grid gap-1 text-sm">
      <p className="font-medium">{copy(locale, "Numbers aren't connected yet", "الأرقام غير متصلة بعد")}</p>
      <p className="text-muted-foreground">{copy(locale, "Your page works normally. Visit and tap counts will show here once reporting is turned on for your page.", "صفحتك تعمل بشكل طبيعي. ستظهر أعداد الزيارات والضغطات هنا بعد تشغيل التقارير لصفحتك.")}</p>
    </div>;
  }
  if (rows.length === 0) {
    return <p role="status" className="text-sm text-muted-foreground">{copy(locale, "Pick what to track above, then numbers will show here.", "اختر ما تريد تتبعه بالأعلى، وستظهر الأرقام هنا.")}</p>;
  }
  return <ul role="status" data-testid="owner-analytics-rows" className="grid gap-1 text-sm">
    {rows.map((row) => <li key={row.key} className="flex items-center justify-between gap-3 border-b py-2 last:border-b-0">
      <span className="min-w-0 truncate">{row.name}</span>
      <span className="font-semibold tabular-nums">{number.format(row.count)}</span>
    </li>)}
  </ul>;
}
