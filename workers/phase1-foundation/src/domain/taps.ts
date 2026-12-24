// NexTap's own tap counter (Phase 3 task 5; replaces GA4). A guest page sends one small summary of the tracked buttons
// tapped since it last sent (the inline beacon in profile-ui/site/site-tap-beacon.ts). The Worker writes it to Workers
// Analytics Engine (no D1 read or write on the guest's request). Each hour the staff Worker's cron reads every whole local
// day that is not yet rolled up for each time zone that has tracked pages, and writes the daily totals to D1
// (page_tap_days). The owner report reads only D1. Running a day twice replaces its rows, so nothing is counted twice.
//
// Map: parseTapSummary, writeTapSummary, rollupTaps, startOfDayIn, tapReport, tapDays, pageTapReport.
import type { AnalyticsEngineDataset, D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { dayIn } from "./order-book";
import { featureMinimumTier, tierHasFeature, tiersWithFeature } from "./entitlements";
import { analyticsActionsFor, isTrackingActionId } from "./profile-tracking";

/** Most different buttons or items in one summary, and most taps counted for one of them. */
export const MAX_TAP_KEYS = 24;
export const MAX_TAPS_PER_KEY = 20;
/** Days a missed rollup is caught up (Analytics Engine keeps 92 days). */
export const ROLLUP_CATCH_UP_DAYS = 3;
const ID = /^[A-Za-z0-9_-]{1,100}$/;
const DATASET = /^[a-z0-9_]{1,64}$/;

export type TapKind = "a" | "p";
export interface TapSummary { pageId: string; taps: Array<{ kind: TapKind; id: string; count: number }> }

/** The beacon's body: {"p": pageId, "a": {action: count}, "i": {productId: count}}. Null when it is not a valid summary. */
export function parseTapSummary(text: string): TapSummary | null {
  if (text.length > 4096) return null;
  let value: unknown;
  try { value = JSON.parse(text); } catch { return null; }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  if (typeof body.p !== "string" || !ID.test(body.p)) return null;
  const taps: TapSummary["taps"] = [];
  for (const [kind, field] of [["a", body.a], ["p", body.i]] as const) {
    if (field === undefined) continue;
    if (!field || typeof field !== "object" || Array.isArray(field)) return null;
    for (const [id, count] of Object.entries(field as Record<string, unknown>)) {
      if (kind === "a" ? !isTrackingActionId(id) : !ID.test(id)) return null;
      if (typeof count !== "number" || !Number.isInteger(count) || count < 1) return null;
      taps.push({ kind, id, count: Math.min(count, MAX_TAPS_PER_KEY) });
    }
  }
  if (taps.length === 0 || taps.length > MAX_TAP_KEYS) return null;
  return { pageId: body.p, taps };
}

/** Buttons or items packed into one data point (Analytics Engine allows 20 blobs and 20 doubles a point). */
export const TAPS_PER_POINT = 20;

/**
 * One Analytics Engine data point per summary (owner OK 2026-12-15, cost: each point is billed the same, whatever it holds):
 * index = page, blobN = "<kind>/<id>", doubleN = its taps, for N = 1 to 20. A summary of 21 to 24 keys writes a second
 * point. Before 2026-12-15 each key was its own point (blob1 = kind, blob2 = id, double1 = taps); the rollup reads both.
 */
export function writeTapSummary(dataset: AnalyticsEngineDataset, summary: TapSummary): void {
  for (let offset = 0; offset < summary.taps.length; offset += TAPS_PER_POINT) {
    const part = summary.taps.slice(offset, offset + TAPS_PER_POINT);
    dataset.writeDataPoint({ indexes: [summary.pageId], blobs: part.map((tap) => `${tap.kind}/${tap.id}`), doubles: part.map((tap) => tap.count) });
  }
}

/** The UTC instant (ms) at which a local day starts in a time zone. */
export function startOfDayIn(day: string, zone: string): number {
  let at = Date.parse(`${day}T00:00:00Z`) - 15 * 3_600_000;
  while (dayIn(at, zone) < day) at += 3_600_000;
  while (dayIn(at - 60_000, zone) === day) at -= 60_000;
  return at;
}

/** Runs one Analytics SQL query and returns its rows. */
export type TapQuery = (query: string, params: Record<string, string>) => Promise<Array<Record<string, unknown>>>;

export interface TapRollupEnv {
  DB: D1Database;
  /** The Analytics SQL binding (no token: scoped to the Worker's own account, read-only). Preferred. */
  ANALYTICS_SQL?: { query(request: { query: string; params?: Record<string, string> }): Promise<{ data: Array<Record<string, unknown>> }> };
  /** Fallback when the binding is unavailable: a read-only "Account Analytics Read" token and its account. */
  ANALYTICS_READ_TOKEN?: string;
  ANALYTICS_ACCOUNT_ID?: string;
  /** The Analytics Engine dataset this environment writes taps to (staging and production differ). */
  TAPS_DATASET?: string;
}

/** The query function this environment can use, or null when it has none (the rollup then does nothing). */
export function tapQuery(env: TapRollupEnv, fetcher: typeof fetch = fetch): TapQuery | null {
  if (env.ANALYTICS_SQL) {
    const binding = env.ANALYTICS_SQL;
    return async (query, params) => (await binding.query({ query, params })).data ?? [];
  }
  if (env.ANALYTICS_READ_TOKEN && env.ANALYTICS_ACCOUNT_ID) {
    const token = env.ANALYTICS_READ_TOKEN; const account = env.ANALYTICS_ACCOUNT_ID;
    return async (query, params) => {
      const response = await fetcher("https://api.cloudflare.com/client/v4/analytics/sql", {
        method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ query: query.replace("WHERE ", "WHERE accountTag = $account AND "), params: { ...params, account } }),
      });
      if (!response.ok) throw new Error(`analytics_sql_${response.status}`);
      const body = await response.json() as { data?: Array<Record<string, unknown>> };
      return body.data ?? [];
    };
  }
  return null;
}

const ROW_LIMIT = 20_000;

/**
 * The hourly rollup. For each time zone with tracked pages, each of the last ROLLUP_CATCH_UP_DAYS whole local days that is
 * not marked done in tap_rollup_days is read from Analytics Engine (a few small queries per zone and day) and written to
 * page_tap_days, then marked done. A day whose query or write fails stays undone and is tried at the next run.
 * Returns the days it wrote, as "zone day".
 */
export async function rollupTaps(env: TapRollupEnv, now: number, query: TapQuery | null = tapQuery(env)): Promise<string[]> {
  const dataset = env.TAPS_DATASET ?? "";
  if (!query || !DATASET.test(dataset)) return [];
  // Pages of businesses whose tier has the analytics pack (T3/T4); taps sent for any other page are never rolled up.
  const tiers = tiersWithFeature("analyticsPack");
  const pages = await env.DB.prepare(`SELECT p.id, p.timezone FROM business_pages p JOIN businesses b ON b.id = p.business_id
    WHERE p.deleted_at IS NULL AND b.plan_tier IN (${tiers.map(() => "?").join(",")})`).bind(...tiers)
    .all<{ id: string; timezone: string | null }>();
  const zones = new Map<string, Set<string>>();
  for (const page of pages.results ?? []) {
    const zone = page.timezone || "Africa/Cairo";
    zones.set(zone, (zones.get(zone) ?? new Set()).add(page.id));
  }
  if (zones.size === 0) return [];
  const done = await env.DB.prepare("SELECT time_zone, day FROM tap_rollup_days WHERE day >= ?")
    .bind(dayIn(now - (ROLLUP_CATCH_UP_DAYS + 2) * 86_400_000, "UTC")).all<{ time_zone: string; day: string }>();
  const finished = new Set((done.results ?? []).map((row) => `${row.time_zone} ${row.day}`));
  const written: string[] = [];
  for (const [zone, ids] of zones) {
    // Whole local days, newest first: yesterday, then each day before it. Yesterday waits until 15 minutes after local
    // midnight, so taps sent in its last seconds have reached Analytics Engine.
    let end = startOfDayIn(dayIn(now, zone), zone);
    for (let back = 1; back <= ROLLUP_CATCH_UP_DAYS; back++) {
      const day = dayIn(end - 1, zone);
      const startMs = startOfDayIn(day, zone);
      const endMs = end;
      end = startMs;
      if (back === 1 && now < endMs + 15 * 60_000) continue;
      if (finished.has(`${zone} ${day}`)) continue;
      if (await rollupDay(env.DB, query, { dataset, zone, day, ids, start: startMs, end: endMs, now })) written.push(`${zone} ${day}`);
    }
  }
  return written;
}

/** One zone's local day: read, write, mark done. False (and an error-only log line) when it failed; tried again next run. */
async function rollupDay(db: D1Database, query: TapQuery, input: {
  dataset: string; zone: string; day: string; ids: Set<string>; start: number; end: number; now: number;
}): Promise<boolean> {
  const { dataset, zone, day, ids, now } = input;
  try {
    const start = new Date(input.start).toISOString();
    const stop = new Date(input.end).toISOString();
    const from = `FROM events.analyticsEngine."${dataset}" WHERE timestamp >= $start AND timestamp < $end`;
    const read = async (sql: string) => {
      const rows = await query(sql, { start, end: stop });
      if (rows.length >= ROW_LIMIT) console.error(JSON.stringify({ code: "tap_rollup_row_limit", zone, day }));
      return rows;
    };
    // Every sum is weighted by _sample_interval: Analytics Engine may keep 1 point in N when writes are heavy, and each
    // kept point then stands for N.
    const totals = new Map<string, number>();
    const add = (page: unknown, kind: string, item: string, taps: unknown) => {
      const key = `${String(page ?? "")}\n${kind}\n${item}`;
      totals.set(key, (totals.get(key) ?? 0) + Number(taps));
    };
    // Points written before 2026-12-15, one key each (needed only while those days are in the 3-day catch-up).
    for (const row of await read(`SELECT index1 AS page, blob1 AS kind, blob2 AS item, SUM(_sample_interval * double1) AS taps
      ${from} GROUP BY index1, blob1, blob2 LIMIT ${ROW_LIMIT}`)) add(row.page, String(row.kind ?? ""), String(row.item ?? ""), row.taps);
    // Packed points: one query per slot. Slots fill in order, so the first slot no point uses ends the reading.
    for (let slot = 1; slot <= TAPS_PER_POINT; slot++) {
      const rows = await read(`SELECT index1 AS page, blob${slot} AS tap, SUM(_sample_interval * double${slot}) AS taps
        ${from} AND blob${slot} != '' GROUP BY index1, blob${slot} LIMIT ${ROW_LIMIT}`);
      if (rows.length === 0) break;
      for (const row of rows) {
        const packed = /^([ap])\/(.+)$/.exec(String(row.tap ?? ""));
        if (packed) add(row.page, packed[1]!, packed[2]!, row.taps);
      }
    }
    const updatedAt = new Date(now).toISOString();
    const statements = [...totals].flatMap(([key, sum]) => {
      const [page = "", kind = "", item = ""] = key.split("\n");
      const taps = Math.round(sum);
      if (!ids.has(page) || !(kind === "a" ? isTrackingActionId(item) : kind === "p" && ID.test(item)) || !Number.isFinite(taps) || taps < 1) return [];
      return [db.prepare(`INSERT INTO page_tap_days (page_id, day, kind, item_id, taps, updated_at) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT (page_id, day, kind, item_id) DO UPDATE SET taps = excluded.taps, updated_at = excluded.updated_at`)
        .bind(page, day, kind, item, taps, updatedAt)];
    });
    statements.push(db.prepare("INSERT OR IGNORE INTO tap_rollup_days (time_zone, day, rows, finished_at) VALUES (?, ?, ?, ?)")
      .bind(zone, day, statements.length, updatedAt));
    for (let offset = 0; offset < statements.length; offset += 100) await db.batch(statements.slice(offset, offset + 100));
    return true;
  } catch {
    console.error(JSON.stringify({ code: "tap_rollup_failed", zone, day }));
    return false;
  }
}

export interface TapReport {
  status: "available";
  complete: true;
  actions: Array<{ action: string; count: number }>;
  products: Array<{ productId: string; count: number }>;
  /** The newest local day rolled up for this page's time zone; null before the first night. */
  countedThrough: string | null;
}

/** The owner report: taps per button and menu item between two local days, from the nightly totals in D1. Every button
 * the page has now is listed, with 0 when nobody tapped it, then any other button or item that was tapped. */
export async function tapReport(db: D1Database, input: {
  pageId: string; fromDay: string; throughDay: string; actions: string[]; timeZone: string;
}): Promise<TapReport> {
  const rows = await db.prepare(`SELECT kind, item_id, SUM(taps) AS taps FROM page_tap_days
    WHERE page_id = ? AND day BETWEEN ? AND ? GROUP BY kind, item_id`)
    .bind(input.pageId, input.fromDay, input.throughDay).all<{ kind: TapKind; item_id: string; taps: number }>();
  const counts = new Map((rows.results ?? []).map((row) => [`${row.kind}:${row.item_id}`, row.taps]));
  const latest = await db.prepare("SELECT MAX(day) AS day FROM tap_rollup_days WHERE time_zone = ?")
    .bind(input.timeZone).first<{ day: string | null }>();
  return {
    status: "available", complete: true,
    actions: [...new Set([...input.actions, ...(rows.results ?? []).filter((row) => row.kind === "a").map((row) => row.item_id)])]
      .map((action) => ({ action, count: counts.get(`a:${action}`) ?? 0 })),
    products: (rows.results ?? []).filter((row) => row.kind === "p").map((row) => ({ productId: row.item_id, count: row.taps })),
    countedThrough: latest?.day ?? null,
  };
}

/** The same totals day by day, for the staff report and its CSV: only days with taps, `key` "action:<id>" or "product:<id>". */
async function tapDays(db: D1Database, input: { pageId: string; fromDay: string; throughDay: string }) {
  const rows = await db.prepare(`SELECT day, kind, item_id, taps FROM page_tap_days WHERE page_id = ? AND day BETWEEN ? AND ? ORDER BY day`)
    .bind(input.pageId, input.fromDay, input.throughDay).all<{ day: string; kind: TapKind; item_id: string; taps: number }>();
  const days = new Map<string, Array<{ key: string; count: number }>>();
  for (const row of rows.results ?? []) {
    const counts = days.get(row.day) ?? [];
    counts.push({ key: `${row.kind === "p" ? "product" : "action"}:${row.item_id}`, count: row.taps });
    days.set(row.day, counts);
  }
  return [...days].map(([day, counts]) => ({ day, counts }));
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The owner and staff report route: the page's buttons, its names and its time zone, then tapReport. Days are the page's
 * local days. Null when the page is not in this business; status "not_in_plan" (with the tier it needs) when the
 * business's tier has no analytics pack. */
/** The café's calendar day `back` days before `now` (YYYY-MM-DD in its own time zone). */
function cafeDay(now: Date, timeZone: string, back: number): string {
  return new Date(now.getTime() - back * 864e5).toLocaleDateString("en-CA", { timeZone });
}

/** `lastDays`: the last N days ending today on the café's own calendar, so a phone in another time zone (or with a wrong
 *  date) asks for the same days the totals are kept in (job 7: "Last 30 days" used the phone's own days). */
export async function pageTapReport(db: D1Database, input: { businessId: string; pageId: string; fromDay?: string; throughDay?: string; lastDays?: number; now?: Date; byDay?: boolean }) {
  const checkDays = (fromDay: string, throughDay: string) => {
    for (const day of [fromDay, throughDay]) {
      if (!DAY.test(day) || new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) !== day) throw new DomainError("invalid_utc_day", 400);
    }
    if (fromDay > throughDay) throw new DomainError("invalid_analytics_range", 400);
  };
  if (input.lastDays === undefined) checkDays(input.fromDay ?? "", input.throughDay ?? "");
  else if (!Number.isInteger(input.lastDays) || input.lastDays < 1 || input.lastDays > 366) throw new DomainError("invalid_analytics_range", 400);
  const page = await db.prepare(`SELECT b.name AS businessName, p.title AS pageName, p.timezone AS timeZone, b.plan_tier AS planTier,
      s.content_json AS content
    FROM business_pages p JOIN businesses b ON b.id = p.business_id
    LEFT JOIN page_sections s ON s.page_id = p.id AND s.section_kind = 'profile-view'
    WHERE p.id = ? AND p.business_id = ?`).bind(input.pageId, input.businessId)
    .first<{ businessName: string; pageName: string; timeZone: string | null; planTier: string | null; content: string | null }>();
  if (!page) return null;
  const timeZone = page.timeZone || "Africa/Cairo";
  const fromDay = input.lastDays === undefined ? input.fromDay! : cafeDay(input.now ?? new Date(), timeZone, input.lastDays - 1);
  const throughDay = input.lastDays === undefined ? input.throughDay! : cafeDay(input.now ?? new Date(), timeZone, 0);
  if (!tierHasFeature(page.planTier, "analyticsPack")) {
    return { businessId: input.businessId, pageId: input.pageId, businessName: page.businessName, pageName: page.pageName,
      trackingSource: "nextap-tap-counter", timeZone, status: "not_in_plan" as const, requiredTier: featureMinimumTier("analyticsPack") };
  }
  const report = await tapReport(db, { pageId: input.pageId, fromDay, throughDay, timeZone,
    actions: analyticsActionsFor(page.planTier, page.content ? JSON.parse(page.content) : {}) });
  return { businessId: input.businessId, pageId: input.pageId, businessName: page.businessName, pageName: page.pageName,
    trackingSource: "nextap-tap-counter", timeZone, status: "available" as const, countedThrough: report.countedThrough, report,
    ...(input.byDay ? { days: await tapDays(db, { pageId: input.pageId, fromDay, throughDay }) } : {}) };
}
