// Owns the Analytics screen's "Busiest hours" card: which local hours had the most orders, from the nightly order totals
// (routes/owner-order-hours.ts, domain/order-hours.ts). The newest counted day (usually yesterday) first, then the last
// 7 days as three busiest hours and a small bar per hour. Loading lives here so the tap report above is not held up.
import { useEffect, useState } from "react";
import { LoadingState, ErrorState } from "@/apps/shared/data-state";
import { ownerGet } from "../api";
import { asError } from "../ui";
import type { ContextProps } from "../types";
import type { Locale } from "./catalog/catalog-model";

type HourCount = { hour: number; orders: number };
type Summary = { byHour: number[]; busiest: HourCount[]; orders: number; daysWithOrders: number };
export type OrderHoursReport = {
  status?: string;
  requiredTier?: number;
  yesterday?: string;
  summary?: Summary;
  latestDay?: ({ day: string } & Summary) | null;
};

const copy = (locale: Locale, en: string, ar: string) => (locale === "en" ? en : ar);
export const ORDER_HOURS_DAYS = 7;

/** An hour of the day as people say it: "9 PM" or "٩ م". */
export function hourName(hour: number, locale: Locale): string {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-US", { hour: "numeric", hour12: true, timeZone: "UTC" })
    .format(new Date(Date.UTC(2026, 0, 1, hour)));
}

function ordersText(count: number, locale: Locale): string {
  const number = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US").format(count);
  if (locale === "en") return `${number} ${count === 1 ? "order" : "orders"}`;
  return count === 1 ? "طلب واحد" : count === 2 ? "طلبان" : count <= 10 ? `${number} طلبات` : `${number} طلبًا`;
}

function dayName(day: string, locale: Locale): string {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(year, month - 1, date)));
}

/** The first line: the newest counted day's busiest hour, called "Yesterday" when it is. Null when no day is counted. */
export function latestLine(report: OrderHoursReport, locale: Locale): string | null {
  const latest = report.latestDay;
  const top = latest?.busiest[0];
  if (!latest || !top) return null;
  const when = latest.day === report.yesterday ? copy(locale, "Yesterday", "أمس") : dayName(latest.day, locale);
  return copy(locale, `${when}, your busiest hour was ${hourName(top.hour, locale)} (${ordersText(top.orders, locale)}).`,
    `${when}، كانت أكثر ساعة ازدحامًا ${hourName(top.hour, locale)} (${ordersText(top.orders, locale)}).`);
}

export function OrderHoursView({ report, locale }: { report: OrderHoursReport; locale: Locale }) {
  if (report.status === "not_in_plan") {
    return <p role="status" data-testid="owner-order-hours-not-in-plan" className="text-sm text-muted-foreground">
      {copy(locale, `Busiest hours come with tier ${report.requiredTier ?? 3}.`, `أكثر الساعات ازدحامًا متاحة من الباقة ${report.requiredTier ?? 3}.`)}
    </p>;
  }
  const summary = report.summary;
  if (!summary || summary.orders === 0) {
    return <p role="status" data-testid="owner-order-hours-empty" data-help="tour.stats.hours" className="text-sm text-muted-foreground">
      {copy(locale, "No orders counted in the last 7 days. Orders are added up each night, so today's show tomorrow morning.",
        "لا طلبات محسوبة في آخر 7 أيام. تُجمع الطلبات كل ليلة، فتظهر طلبات اليوم صباح الغد.")}
    </p>;
  }
  const most = Math.max(...summary.byHour);
  const latest = latestLine(report, locale);
  return <div role="status" data-testid="owner-order-hours" data-help="tour.stats.hours" className="grid gap-3 text-sm">
    {latest ? <p data-testid="owner-order-hours-latest" className="font-medium">{latest}</p> : null}
    <div className="grid gap-1">
      <p className="text-muted-foreground">{copy(locale, "Last 7 days", "آخر 7 أيام")}</p>
      <ol data-testid="owner-order-hours-top" className="grid gap-1">
        {summary.busiest.map((entry) => <li key={entry.hour} className="flex items-center justify-between gap-3 border-b py-2 last:border-b-0">
          <span>{hourName(entry.hour, locale)}</span>
          <span className="font-semibold tabular-nums">{ordersText(entry.orders, locale)}</span>
        </li>)}
      </ol>
    </div>
    {/* One bar per hour, midnight to 11 PM, read left to right in both languages like a clock line. */}
    <div dir="ltr" aria-hidden="true" data-testid="owner-order-hours-bars" className="grid gap-1">
      <div className="flex h-16 items-end gap-px">
        {summary.byHour.map((count, hour) => <span key={hour} title={`${hourName(hour, locale)}: ${count}`}
          className={count === most ? "flex-1 rounded-t bg-primary" : "flex-1 rounded-t bg-primary/30"}
          style={{ height: count ? `${Math.max(8, Math.round((count / most) * 100))}%` : "2px" }} />)}
      </div>
      <div className="flex justify-between text-[10px] text-muted-foreground">
        {[0, 6, 12, 18].map((hour) => <span key={hour}>{hourName(hour, locale)}</span>)}
        <span />
      </div>
    </div>
    <p className="text-xs text-muted-foreground">{copy(locale, "Orders are added up each night, so today's show tomorrow morning.",
      "تُجمع الطلبات كل ليلة، فتظهر طلبات اليوم صباح الغد.")}</p>
  </div>;
}

export default function OrderHours({ businessId, pageId, locale }: ContextProps) {
  const [report, setReport] = useState<OrderHoursReport | null>(null);
  const [error, setError] = useState<Error | null>(null);
  async function load() {
    setReport(null); setError(null);
    try { setReport(await ownerGet<OrderHoursReport>(businessId, pageId, `/orders/hours?lastDays=${ORDER_HOURS_DAYS}`)); }
    catch (e) { setError(asError(e)); }
  }
  useEffect(() => { void load(); }, [businessId, pageId]);
  if (error) return <ErrorState error={{ code: "order_hours_unavailable", message: error.message }} onRetry={() => void load()} />;
  if (!report) return <LoadingState label={copy(locale, "Loading busiest hours", "جارٍ تحميل أكثر الساعات ازدحامًا")} />;
  return <OrderHoursView report={report} locale={locale} />;
}
