import type { D1Database } from "../index";
import type { OwnerAccessIdentity } from "./authorization";
import { authorizeOwnerPageOperation } from "./authorization";

const METRICS = ["whatsapp", "phone", "directions"] as const;
type Metric = (typeof METRICS)[number];

type DailyCounts = { dayUtc: string; metric: Metric; total: number };

export async function readOwnerAnalytics(input: {
  db: D1Database;
  identity: OwnerAccessIdentity;
  pageId: string;
  businessId: string;
  month: string;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.month)) return failure("invalid_month", 400);
  const authorization = await authorizeOwnerPageOperation({
    db: input.db,
    identity: input.identity,
    businessId: input.businessId,
    pageId: input.pageId,
    requiredCapabilities: [],
    requiredModuleId: "profile",
    operation: "read",
  });
  if (!authorization.ok) {
    const status = authorization.code === "storage_unavailable" ? 503
      : authorization.code === "service_disabled" ? 403
        : authorization.code === "identity_inactive" || authorization.code === "membership_inactive" ? 403
          : authorization.code === "forbidden" ? 403 : 404;
    return failure(authorization.code, status);
  }

  const [year, month] = input.month.split("-").map(Number);
  const start = `${input.month}-01`;
  const nextMonth = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
  const previousStart = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 10);
  try {
    const rows = await input.db.prepare(`SELECT day_utc AS dayUtc, metric, total
      FROM profile_analytics_daily
      WHERE business_id=? AND day_utc>=? AND day_utc<?
      ORDER BY day_utc, metric`)
      .bind(input.businessId, previousStart, nextMonth).all<DailyCounts>();
    if (!rows.success) return failure("storage_unavailable", 503);
    const previousMonth = previousStart.slice(0, 7);
    return {
      status: 200,
      body: {
        status: "partial",
        unavailable: [{ metric: "views", reason: "web_analytics_daily_totals_unavailable" }],
        month: input.month,
        previousMonth,
        daily: toDailySeries(rows.results ?? [], start, nextMonth),
        previousDaily: toDailySeries(rows.results ?? [], previousStart, start),
        views: { status: "unavailable", source: "cloudflare_web_analytics" },
      },
    };
  } catch {
    return failure("storage_unavailable", 503);
  }
}

function toDailySeries(rows: DailyCounts[], start: string, end: string): Array<Record<string, number | string | null>> {
  const totals = new Map<string, Map<Metric, number>>();
  for (const row of rows) {
    if (!METRICS.includes(row.metric)) continue;
    const day = totals.get(row.dayUtc) ?? new Map<Metric, number>();
    day.set(row.metric, row.total);
    totals.set(row.dayUtc, day);
  }
  const days: Array<Record<string, number | string | null>> = [];
  for (let cursor = new Date(`${start}T00:00:00.000Z`); cursor.toISOString().slice(0, 10) < end;) {
    const dayUtc = cursor.toISOString().slice(0, 10);
    const day = totals.get(dayUtc);
    days.push({
      dayUtc,
      views: null,
      whatsapp: day?.get("whatsapp") ?? 0,
      phone: day?.get("phone") ?? 0,
      directions: day?.get("directions") ?? 0,
    });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

function failure(error: string, status: number): { status: number; body: Record<string, unknown> } {
  return { status, body: { error } };
}
