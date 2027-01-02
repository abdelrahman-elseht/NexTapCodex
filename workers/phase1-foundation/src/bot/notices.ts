// Owns when the bot writes to the linked person without being asked (telegram_notices): each kind's settings, its next due
// time on the café's clock, and the claim that lets one run send it once. The link starts and stops them (links.ts).
// The alert about stopped orders is due from the stop itself (orderStopAlertDue). Excludes what is sent (daily-report.ts,
// alerts.ts), the run (notice-run.ts) and the conversation that changes the settings.
import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import { BUSINESS_DAY_START_HOUR, shiftDay, weekdayOf } from "../domain/cafe-day";
import { zonedTime } from "../domain/catalog-sold-out";
import { dayIn } from "../domain/order-book";

export type NoticeKind = "daily_report" | "order_waiting" | "orders_stopped" | "offer_ending";
/** `minute`: of the local day. `weekdays`: a bit for each day, 1 is Sunday and 64 Saturday. A time before 04:00 is the night
 *  of the day before, so "Thursday at 12 midnight" comes as Thursday ends. */
export interface NoticeSettings { enabled: boolean; minute: number; weekdays: number }
export const EVERY_DAY = 127;
export const DEFAULT_REPORT: NoticeSettings = { enabled: true, minute: 0, weekdays: EVERY_DAY };
/** An alert has no hour or days of its own. */
const DEFAULT_ALERT: NoticeSettings = { enabled: true, minute: 0, weekdays: EVERY_DAY };
/** What applies while nothing is saved. */
export const defaultNotice = (kind: NoticeKind): NoticeSettings => kind === "daily_report" ? DEFAULT_REPORT : DEFAULT_ALERT;
export const MAX_TRIES = 3;
export const RETRY_AFTER_MS = 3 * 60_000;

/** "Orders are still stopped" comes this long after a stop with no end, and never at night; the next day's at the first minute. */
export const STOPPED_AFTER_MS = 3 * 60 * 60_000;
export const ALERT_FROM_HOUR = 10, ALERT_UNTIL_HOUR = 22;
/** "An offer ends tomorrow" is looked at once a day, at this local minute. */
const ENDING_MINUTE = 18 * 60;

/** The page's time zone, or Cairo when it has none that can be read. */
export function usableZone(timeZone: string | null | undefined): string {
  try { if (timeZone) { new Intl.DateTimeFormat("en-US", { timeZone }); return timeZone; } } catch { /* not a zone */ }
  return "Africa/Cairo";
}

/** The first time after `after` (UTC ISO); null when off. A local time the clock skips comes an hour later that night. */
export function nextDue(settings: NoticeSettings, timeZone: string, after: Date): string | null {
  if (!settings.enabled) return null;
  const zone = usableZone(timeZone), today = dayIn(after.getTime(), zone), night = settings.minute < BUSINESS_DAY_START_HOUR * 60;
  for (let ahead = 0; ahead <= 8; ahead += 1) {
    const date = shiftDay(today, ahead);
    if (!(settings.weekdays & 1 << weekdayOf(night ? shiftDay(date, -1) : date))) continue;
    const [year, month, day] = date.split("-").map(Number) as [number, number, number];
    const at = zonedTime(year, month, day, Math.floor(settings.minute / 60), zone, settings.minute % 60);
    if (at > after.getTime()) return new Date(at).toISOString();
  }
  return null;
}

/** The next look at what ends tomorrow, and the next morning's at stopped orders. */
export const nextEnding = (timeZone: string, after: Date) => nextDue({ ...DEFAULT_ALERT, minute: ENDING_MINUTE }, timeZone, after);
export const nextMorning = (timeZone: string, after: Date) => nextDue({ ...DEFAULT_ALERT, minute: ALERT_FROM_HOUR * 60 }, timeZone, after);

type Row = { enabled: number; minute: number; weekdays: number; dueAt: string | null };
const settingsOf = (row: Pick<Row, "enabled" | "minute" | "weekdays">): NoticeSettings => ({ enabled: row.enabled === 1, minute: row.minute, weekdays: row.weekdays });

/** What is saved; null when nothing is yet (the default applies). */
export async function readNotice(db: D1Database, businessId: string, kind: NoticeKind): Promise<(NoticeSettings & { dueAt: string | null }) | null> {
  const row = await db.prepare("SELECT enabled, at_minute AS minute, weekdays, due_at AS dueAt FROM telegram_notices WHERE business_id=? AND kind=?")
    .bind(businessId, kind).first<Row>();
  return row && { ...settingsOf(row), dueAt: row.dueAt };
}

const saveStatement = (db: D1Database, businessId: string, kind: NoticeKind, settings: NoticeSettings, dueAt: string | null, now: Date) =>
  db.prepare(`INSERT INTO telegram_notices (business_id,kind,enabled,at_minute,weekdays,due_at,updated_at) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(business_id,kind) DO UPDATE SET enabled=excluded.enabled, at_minute=excluded.at_minute, weekdays=excluded.weekdays,
      due_at=excluded.due_at, attempts=0, updated_at=excluded.updated_at`)
    .bind(businessId, kind, settings.enabled ? 1 : 0, settings.minute, settings.weekdays, dueAt, now.toISOString());

/** One statement, for the batch that stops or resumes orders, links a person or turns this alert on: due 3 hours into the
 *  earliest stop with no end on the linked page, as saved by then; none when there is no such stop or the alert is off.
 *  Nothing is written for a business with no linked person. One already told today waits for the next day (alerts.ts). */
export const orderStopAlertDue = (db: D1Database, businessId: string, now: Date): D1PreparedStatement =>
  db.prepare(`INSERT INTO telegram_notices (business_id,kind,due_at,updated_at)
    SELECT l.business_id,'orders_stopped',(SELECT strftime('%Y-%m-%dT%H:%M:%fZ',(MIN(json_extract(stop.value,'$.from'))+?)/1000.0,'unixepoch')
      FROM page_order_stops s, json_each(CASE WHEN json_valid(s.stops_json) THEN s.stops_json ELSE '{}' END) stop
      WHERE s.page_id=l.page_id AND stop.type='object' AND json_type(stop.value,'$.until')='null'),?
    FROM telegram_bot_links l WHERE l.business_id=?
    ON CONFLICT(business_id,kind) DO UPDATE SET due_at=CASE WHEN enabled=1 THEN excluded.due_at END, updated_at=excluded.updated_at`)
    .bind(STOPPED_AFTER_MS, now.toISOString(), businessId);

/** Saves the linked person's settings; returns when the next report comes, null when off and for an alert, which has no hour to tell. */
export async function saveNotice(db: D1Database, input: { businessId: string; kind: NoticeKind; settings: NoticeSettings; timeZone: string; now: Date }): Promise<string | null> {
  const { businessId, kind, settings, timeZone, now } = input;
  const dueAt = kind === "daily_report" ? nextDue(settings, timeZone, now) : kind === "offer_ending" && settings.enabled ? nextEnding(timeZone, now) : null;
  await db.batch([saveStatement(db, businessId, kind, settings, dueAt, now), ...(kind === "orders_stopped" ? [orderStopAlertDue(db, businessId, now)] : [])]);
  return kind === "daily_report" ? dueAt : null;
}

/** For the batch that links a person, after the link's own row: the report and the two alerts start, with the settings saved before if there are any. */
export async function startDue(db: D1Database, input: { businessId: string; pageId: string; now: Date }): Promise<D1PreparedStatement[]> {
  const { businessId, now } = input, report = await readNotice(db, businessId, "daily_report") ?? DEFAULT_REPORT, ending = await readNotice(db, businessId, "offer_ending") ?? DEFAULT_ALERT;
  const zone = await db.prepare("SELECT timezone FROM business_pages WHERE id=?").bind(input.pageId).first<string | null>("timezone");
  return [saveStatement(db, businessId, "daily_report", report, nextDue(report, usableZone(zone), now), now),
    saveStatement(db, businessId, "offer_ending", ending, ending.enabled ? nextEnding(usableZone(zone), now) : null, now), orderStopAlertDue(db, businessId, now)];
}

/** For the batch that closes a link, after it: nothing is due while nobody is linked, and the settings stay for the next link. */
export const stopNotices = (db: D1Database, businessId: string, now: Date) =>
  db.prepare(`UPDATE telegram_notices SET due_at=NULL, attempts=0, updated_at=?1 WHERE business_id=?2 AND due_at IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM telegram_bot_links WHERE business_id=?2)`).bind(now.toISOString(), businessId);

/** `userId` and `pageId` are null when nobody is linked any more. */
export type DueNotice = { businessId: string; kind: NoticeKind; settings: NoticeSettings; dueAt: string; attempts: number; lastDay: string | null; userId: string | null; pageId: string | null; timeZone: string };

/** The due ones of every kind, oldest first. One query on the due index. */
export async function dueNotices(db: D1Database, now: Date, limit: number): Promise<DueNotice[]> {
  const { results } = await db.prepare(`SELECT n.business_id AS businessId, n.kind, n.enabled, n.at_minute AS minute, n.weekdays, n.due_at AS dueAt, n.attempts,
      n.last_day AS lastDay, l.telegram_user_id AS userId, l.page_id AS pageId, p.timezone AS timeZone
    FROM telegram_notices n LEFT JOIN telegram_bot_links l ON l.business_id=n.business_id LEFT JOIN business_pages p ON p.id=l.page_id
    WHERE n.due_at IS NOT NULL AND n.due_at<=? ORDER BY n.due_at LIMIT ?`).bind(now.toISOString(), limit)
    .all<Row & Omit<DueNotice, "settings" | "timeZone"> & { timeZone: string | null }>();
  return (results ?? []).map(({ businessId, kind, dueAt, attempts, lastDay, userId, pageId, timeZone, ...row }) =>
    ({ businessId, kind, settings: settingsOf(row), dueAt, attempts, lastDay, userId, pageId, timeZone: usableZone(timeZone) }));
}

/** One claim: from `dueAt` to `next`, `day` as in claimNotice. */
export interface Claim { kind: NoticeKind; dueAt: string; next: string | null; day: string | null }
/** All in one transaction; for each, whether this run has it. */
export async function claimAll(db: D1Database, businessId: string, claims: readonly Claim[], now: Date): Promise<boolean[]> {
  const done = await db.batch(claims.map(({ kind, dueAt, next, day }) => db.prepare(`UPDATE telegram_notices SET due_at=?, attempts=0, last_day=COALESCE(?,last_day), updated_at=?
    WHERE business_id=? AND kind=? AND due_at=?`).bind(next, day, now.toISOString(), businessId, kind, dueAt)));
  return done.map(({ meta }) => meta.changes === 1);
}

/** Moves a due report on to its next time (none when nobody is linked) before anything is sent. `mine` is false when another run
 *  or a change of settings was first. `day`: the local day it is about, null when it is skipped. */
export async function claimNotice(db: D1Database, notice: DueNotice, day: string | null, now: Date): Promise<{ mine: boolean; next: string | null }> {
  const next = notice.userId === null ? null : nextDue(notice.settings, notice.timeZone, now);
  const [mine] = await claimAll(db, notice.businessId, [{ kind: notice.kind, dueAt: notice.dueAt, next, day }], now);
  return { mine: mine === true, next };
}

/** A claimed one that certainly did not reach the person is due again in a few minutes, twice at most, unless its settings
 *  or link changed since the claim. */
export async function retryNotice(db: D1Database, notice: Pick<DueNotice, "businessId" | "kind" | "attempts">, next: string | null, now: Date): Promise<void> {
  const at = new Date(now.getTime() + RETRY_AFTER_MS).toISOString();
  if (notice.attempts + 1 >= MAX_TRIES || next === null || at >= next) return;
  await db.prepare("UPDATE telegram_notices SET due_at=?, attempts=?, updated_at=? WHERE business_id=? AND kind=? AND due_at=?")
    .bind(at, notice.attempts + 1, now.toISOString(), notice.businessId, notice.kind, next).run();
}

export type AlertRow = Pick<DueNotice, "businessId" | "attempts" | "lastDay"> & { kind: "orders_stopped" | "offer_ending"; dueAt: string | null };
/** The two alerts of one business, as they are now. */
export async function readAlerts(db: D1Database, businessId: string): Promise<AlertRow[]> {
  const { results } = await db.prepare(`SELECT business_id AS businessId, kind, due_at AS dueAt, attempts, last_day AS lastDay FROM telegram_notices
    WHERE business_id=? AND kind IN ('orders_stopped','offer_ending')`).bind(businessId).all<AlertRow>();
  return results ?? [];
}
