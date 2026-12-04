import type { D1Database, Fetcher } from "@cloudflare/workers-types";
import { DomainError } from "./errors";

export type ProfileAction = "whatsapp" | "phone" | "directions";
export interface RecordProfileActionInput { businessId: string; action: ProfileAction; occurredAt: string }
export interface DailyActionAggregate { utcDay: string; whatsapp: number; phone: number; directions: number }
type AggregateRow = { utc_day: string; action: ProfileAction; count: number };

export async function recordProfileAction(db: D1Database, input: RecordProfileActionInput): Promise<void> {
  if (!input.businessId || !["whatsapp", "phone", "directions"].includes(input.action)) {
    throw new DomainError("invalid_profile_action", 400);
  }
  const instant = new Date(input.occurredAt);
  if (!Number.isFinite(instant.getTime())) throw new DomainError("invalid_action_time", 400);
  const utcDay = instant.toISOString().slice(0, 10);
  const result = await db.prepare(`INSERT INTO profile_analytics_daily (business_id, utc_day, action, count)
    SELECT ?, ?, ?, 1 WHERE EXISTS (SELECT 1 FROM businesses WHERE id = ? AND status = 'active')
    ON CONFLICT (business_id, utc_day, action) DO UPDATE SET count = count + 1`)
    .bind(input.businessId, utcDay, input.action, input.businessId).run();
  if (!result.success) throw new DomainError("analytics_write_failed", 500);
  if (result.meta.changes !== 1) throw new DomainError("business_not_found", 404);
}

export async function getDailyAnalytics(db: D1Database, scope: {
  businessId: string; fromUtcDay: string; throughUtcDay: string;
}): Promise<DailyActionAggregate[]> {
  validateDay(scope.fromUtcDay);
  validateDay(scope.throughUtcDay);
  if (scope.fromUtcDay > scope.throughUtcDay) throw new DomainError("invalid_analytics_range", 400);
  const exists = await db.prepare("SELECT id FROM businesses WHERE id = ?")
    .bind(scope.businessId).first<{ id: string }>();
  if (!exists) throw new DomainError("business_not_found", 404);
  const rows = await db.prepare(`SELECT utc_day, action, count FROM profile_analytics_daily
    WHERE business_id = ? AND utc_day BETWEEN ? AND ? ORDER BY utc_day`)
    .bind(scope.businessId, scope.fromUtcDay, scope.throughUtcDay).all<AggregateRow>();
  const days = new Map<string, DailyActionAggregate>();
  for (const row of rows.results ?? []) {
    const aggregate = days.get(row.utc_day) ?? { utcDay: row.utc_day, whatsapp: 0, phone: 0, directions: 0 };
    aggregate[row.action] = row.count;
    days.set(row.utc_day, aggregate);
  }
  return [...days.values()];
}

export interface PageAnalyticsReport {
  status: "available";
  complete: true;
  actions: Array<{ action: string; count: number }>;
  products: Array<{ productId: string; count: number }>;
}

export async function getPageAnalyticsReport(fetcher: Fetcher | undefined, input: {
  businessId: string; pageId: string; fromUtcDay: string; throughUtcDay: string; actions: string[]; productIds: string[];
}): Promise<{ status: "unavailable" } | { status: "available"; report: PageAnalyticsReport }> {
  validateDay(input.fromUtcDay);
  validateDay(input.throughUtcDay);
  if (input.fromUtcDay > input.throughUtcDay) throw new DomainError("invalid_analytics_range", 400);
  if (!fetcher) return { status: "unavailable" };
  try {
    const response = await fetcher.fetch("https://ga4-reports.internal/v1/page-report", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ businessId: input.businessId, pageId: input.pageId, fromUtcDay: input.fromUtcDay,
        throughUtcDay: input.throughUtcDay, actions: input.actions, productIds: input.productIds }),
    });
    if (!response.ok) return { status: "unavailable" };
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > 65536) return { status: "unavailable" };
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!isCompletePageReport(value, input)) return { status: "unavailable" };
    return { status: "available", report: value };
  } catch {
    return { status: "unavailable" };
  }
}

function isCompletePageReport(value: unknown, scope: { actions: string[]; productIds: string[] }): value is PageAnalyticsReport {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const report = value as Partial<PageAnalyticsReport>;
  if (report.status !== "available" || report.complete !== true || !Array.isArray(report.actions) || !Array.isArray(report.products)) return false;
  return report.actions.every((item) => item && scope.actions.includes(item.action) && Number.isSafeInteger(item.count) && item.count >= 0) &&
    report.products.every((item) => item && scope.productIds.includes(item.productId) && Number.isSafeInteger(item.count) && item.count >= 0) &&
    new Set(report.actions.map((item) => item.action)).size === report.actions.length &&
    new Set(report.products.map((item) => item.productId)).size === report.products.length;
}

function validateDay(day: string): void {
  const parsed = new Date(`${day}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) {
    throw new DomainError("invalid_utc_day", 400);
  }
}
