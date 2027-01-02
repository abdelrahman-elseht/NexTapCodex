// Owns when the bot writes to the linked person without being asked (telegram_notices): each kind's settings, its next due
// time on the café's clock, and the claim that lets one run send it once. The link starts and stops them (links.ts).
// Excludes what is sent (daily-report.ts) and the conversation that changes the settings.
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

/** Saves the linked person's settings; returns the next due time, null when off and for an alert, which waits for what it is about. */
export async function saveNotice(db: D1Database, input: { businessId: string; kind: NoticeKind; settings: NoticeSettings; timeZone: string; now: Date }): Promise<string | null> {
  const dueAt = input.kind === "daily_report" ? nextDue(input.settings, input.timeZone, input.now) : null;
  await saveStatement(db, input.businessId, input.kind, input.settings, dueAt, input.now).run();
  return dueAt;
}

/** For the batch that links a person: the daily report starts, with the settings saved before if there are any. */
export async function startReport(db: D1Database, input: { businessId: string; pageId: string; now: Date }): Promise<D1PreparedStatement> {
  const saved = await readNotice(db, input.businessId, "daily_report") ?? DEFAULT_REPORT;
  const zone = await db.prepare("SELECT timezone FROM business_pages WHERE id=?").bind(input.pageId).first<string | null>("timezone");
  return saveStatement(db, input.businessId, "daily_report", saved, nextDue(saved, usableZone(zone), input.now), input.now);
}

/** For the batch that closes a link: nothing is due any more, and the settings stay for the next link. */
export const stopNotices = (db: D1Database, businessId: string, now: Date) =>
  db.prepare("UPDATE telegram_notices SET due_at=NULL, attempts=0, updated_at=? WHERE business_id=? AND due_at IS NOT NULL").bind(now.toISOString(), businessId);

/** `userId` is null when nobody is linked any more. */
export type DueNotice = { businessId: string; kind: NoticeKind; settings: NoticeSettings; dueAt: string; attempts: number; lastDay: string | null; userId: string | null; timeZone: string };

/** The due ones, oldest first. One query on the due index. */
export async function dueNotices(db: D1Database, kind: NoticeKind, now: Date, limit: number): Promise<DueNotice[]> {
  const { results } = await db.prepare(`SELECT n.business_id AS businessId, n.enabled, n.at_minute AS minute, n.weekdays, n.due_at AS dueAt, n.attempts,
      n.last_day AS lastDay, l.telegram_user_id AS userId, p.timezone AS timeZone
    FROM telegram_notices n LEFT JOIN telegram_bot_links l ON l.business_id=n.business_id LEFT JOIN business_pages p ON p.id=l.page_id
    WHERE n.kind=? AND n.due_at IS NOT NULL AND n.due_at<=? ORDER BY n.due_at LIMIT ?`).bind(kind, now.toISOString(), limit)
    .all<Row & { businessId: string; dueAt: string; attempts: number; lastDay: string | null; userId: string | null; timeZone: string | null }>();
  return (results ?? []).map(({ businessId, dueAt, attempts, lastDay, userId, timeZone, ...row }) =>
    ({ businessId, kind, settings: settingsOf(row), dueAt, attempts, lastDay, userId, timeZone: usableZone(timeZone) }));
}

/** Moves a due one on to its next time (none when nobody is linked) before anything is sent. `mine` is false when another run
 *  or a change of settings was first. `day`: the local day it is about, null when it is skipped. */
export async function claimNotice(db: D1Database, notice: DueNotice, day: string | null, now: Date): Promise<{ mine: boolean; next: string | null }> {
  const next = notice.userId === null ? null : nextDue(notice.settings, notice.timeZone, now);
  const { meta } = await db.prepare(`UPDATE telegram_notices SET due_at=?, attempts=0, last_day=COALESCE(?,last_day), updated_at=?
    WHERE business_id=? AND kind=? AND due_at=?`).bind(next, day, now.toISOString(), notice.businessId, notice.kind, notice.dueAt).run();
  return { mine: meta.changes === 1, next };
}

/** A claimed one that certainly did not reach the person is due again in a few minutes, twice at most, unless its settings
 *  or link changed since the claim. */
export async function retryNotice(db: D1Database, notice: DueNotice, next: string | null, now: Date): Promise<void> {
  const at = new Date(now.getTime() + RETRY_AFTER_MS).toISOString();
  if (notice.attempts + 1 >= MAX_TRIES || next === null || at >= next) return;
  await db.prepare("UPDATE telegram_notices SET due_at=?, attempts=?, updated_at=? WHERE business_id=? AND kind=? AND due_at=?")
    .bind(at, notice.attempts + 1, now.toISOString(), notice.businessId, notice.kind, next).run();
}
