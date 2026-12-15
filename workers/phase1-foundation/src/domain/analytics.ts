import type { D1Database } from "@cloudflare/workers-types";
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

function validateDay(day: string): void {
  const parsed = new Date(`${day}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) {
    throw new DomainError("invalid_utc_day", 400);
  }
}
