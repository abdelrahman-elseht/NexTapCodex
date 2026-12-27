// Owns what may be done to a schedule without publish rights: only what reaches no guest by itself. Excludes who holds
// which right (routes/owner-schedules.ts) and saving the schedule (schedules.ts).
import type { D1Database } from "@cloudflare/workers-types";
import type { PublishedScheduleEffect } from "./publication-schedules";

/** Why a request needs "Publish changes"; the owner app says each in words (apps/owner/error-text.ts). */
export type PublishNeed = "needs_publish_later" | "needs_publish_end" | "needs_publish_dates_waiting"
  | "needs_publish_cancel" | "needs_publish_now";

type Scope = { pageId: string; id: string };
export type SavedSchedule = { kind: string; state: string; published: number; endsAtUtc: string | null; timezone: string };

const minute = (at: string | null | undefined) => at ? Math.floor(Date.parse(at) / 60_000) : null;

export const savedSchedule = (db: D1Database, scope: Scope): Promise<SavedSchedule | null> =>
  db.prepare(`SELECT schedule_kind AS kind, state, published_json IS NOT NULL AS published, ends_at_utc AS endsAtUtc, timezone
    FROM page_schedules WHERE id = ? AND page_id = ?`).bind(scope.id, scope.pageId).first<SavedSchedule>();

/** Whether guests have never seen this schedule on the live page, so a change to it waits for a Publish. A live publication
 *  made before schedules were recorded answers false: what runs counts as already seen (publication-schedules.ts). */
export async function hiddenFromGuests(db: D1Database, scope: Scope): Promise<boolean> {
  const live = await db.prepare(`SELECT json_extract(pp.snapshot_json, '$.scheduleEffects') AS shown FROM business_pages p
    JOIN page_publications pp ON pp.id = p.published_publication_id WHERE p.id = ?`).bind(scope.pageId).first<{ shown: string | null }>();
  if (!live) return true;
  return live.shown !== null && !(JSON.parse(live.shown) as PublishedScheduleEffect[]).some((effect) => effect.id === scope.id);
}

/** Whether saving this end would reach guests without this person publishing: once a schedule was published, a planned
 *  start or anyone's next Publish puts its saved end on the page (for weekly hours, its saved time zone). */
export async function movesEndForGuests(db: D1Database, scope: Scope, saved: SavedSchedule | null,
  next: { endsAtUtc: string | null | undefined; timezone: string }): Promise<boolean> {
  if (!saved?.published || (saved.state !== "scheduled" && saved.state !== "active")) return false;
  const moved = minute(saved.endsAtUtc) !== minute(next.endsAtUtc) || (saved.kind === "weekly_hours" && saved.timezone !== next.timezone);
  return moved && (saved.state === "scheduled" || !await hiddenFromGuests(db, scope));
}

/** What keeps an offer with these times from simply waiting for a Publish, or null: it has not started, so it would come
 *  on by itself, or guests see it and its end is not the one last published (someone saved another and did not publish). */
export async function offerNeedsPublish(db: D1Database, input: Scope & {
  startsAtUtc: string | null | undefined; endsAtUtc: string | null | undefined; now: number;
}): Promise<PublishNeed | null> {
  if (!input.startsAtUtc || !input.endsAtUtc || !(Date.parse(input.startsAtUtc) <= input.now)) return "needs_publish_later";
  if (await hiddenFromGuests(db, input)) return null;
  // The end last published for this offer is the end job of its current generation.
  const end = await db.prepare(`SELECT w.due_at_utc AS at FROM page_schedules s JOIN page_schedule_work w
    ON w.schedule_id = s.id AND w.generation = s.generation AND w.transition = 'end' WHERE s.id = ? AND s.page_id = ?`)
    .bind(input.id, input.pageId).first<{ at: string }>();
  return end && minute(end.at) === minute(input.endsAtUtc) ? null : "needs_publish_dates_waiting";
}
