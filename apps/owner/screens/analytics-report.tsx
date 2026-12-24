// Owns the "Last 30 days" numbers: turns the owner tracking report into plain rows with names owners recognise.
// Excludes loading (analytics.tsx). Every button and menu item is counted on tier 3 and 4 (analytics pack).
import type { Locale } from "./catalog/catalog-model";
import { labelFor, type TrackingOptions } from "./tracking/tracking-model";

export type OwnerAnalyticsReport = {
  status?: string;
  /** With status "not_in_plan": the tier that includes the analytics pack. */
  requiredTier?: number;
  /** The newest local day in the nightly totals; null before the page's first night. */
  countedThrough?: string | null;
  report?: { actions?: Array<{ action: string; count: number }>; products?: Array<{ productId: string; count: number }> };
};
export type ReportRow = { key: string; name: string; count: number };

const copy = (locale: Locale, en: string, ar: string) => (locale === "en" ? en : ar);

/** Names for counted buttons and menu items, taken from the page's tracking options. */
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

/** The line under the numbers: taps are added up each night, so today's taps show the next morning. */
function countedNote(countedThrough: string | null | undefined, locale: Locale): string {
  if (!countedThrough) return copy(locale, "Taps are added up each night. The first numbers show the morning after your first taps.", "تُجمع الضغطات كل ليلة. تظهر أول الأرقام في الصباح التالي لأول ضغطات.");
  const [year, month, day] = countedThrough.split("-").map(Number) as [number, number, number];
  const date = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-US", { month: "long", day: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(year, month - 1, day)));
  return copy(locale, `Counted through ${date}. Today's taps show tomorrow morning.`, `محسوبة حتى ${date}. تظهر ضغطات اليوم صباح الغد.`);
}

export function AnalyticsReportView({ rows, locale, countedThrough }: { rows: ReportRow[] | null; locale: Locale; countedThrough?: string | null }) {
  const number = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US");
  if (!rows) {
    return <div role="status" data-testid="owner-analytics-not-connected" className="grid gap-1 text-sm">
      <p className="font-medium">{copy(locale, "Numbers aren't connected yet", "الأرقام غير متصلة بعد")}</p>
      <p className="text-muted-foreground">{copy(locale, "Your page works normally. Visit and tap counts will show here once reporting is turned on for your page.", "صفحتك تعمل بشكل طبيعي. ستظهر أعداد الزيارات والضغطات هنا بعد تشغيل التقارير لصفحتك.")}</p>
    </div>;
  }
  if (rows.length === 0) {
    return <p role="status" data-help="tour.stats.taps" className="text-sm text-muted-foreground">{copy(locale, "No taps yet. Every button and menu item on your page is counted, and the numbers show here.", "لا ضغطات بعد. كل زر وصنف في صفحتك يُحسب، وتظهر الأرقام هنا.")}</p>;
  }
  return <div role="status" className="grid gap-2" data-help="tour.stats.taps">
    <ul data-testid="owner-analytics-rows" className="grid gap-1 text-sm">
      {rows.map((row) => <li key={row.key} className="flex items-center justify-between gap-3 border-b py-2 last:border-b-0">
        <span className="min-w-0 truncate">{row.name}</span>
        <span className="font-semibold tabular-nums">{number.format(row.count)}</span>
      </li>)}
    </ul>
    <p data-testid="owner-analytics-counted" className="text-xs text-muted-foreground">{countedNote(countedThrough, locale)}</p>
  </div>;
}

/** Shown when the business's tier has no analytics pack. */
export function NotInPlan({ tier, locale }: { tier: number; locale: Locale }) {
  return <div role="status" data-testid="owner-analytics-not-in-plan" data-help="tour.stats.locked" className="grid gap-1 text-sm">
    <p className="font-medium">{copy(locale, `Tap counts come with tier ${tier}`, `عدّ الضغطات متاح من الباقة ${tier}`)}</p>
    <p className="text-muted-foreground">{copy(locale, "Tier 3 and 4 count every button and menu item on your page. Ask NexTap to change your plan.", "الباقتان 3 و4 تعدّان كل زر وصنف في صفحتك. اطلب من NexTap تغيير باقتك.")}</p>
  </div>;
}
