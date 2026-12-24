// Owns which schedules a publication puts on the page. The owner's own publish (Publish whole page, Publish products) takes
// every running one. A publish the owner did not ask for (a planned start or end, weekly hours, sold out, a cancel, a tier
// change, the bot) takes only what guests already see, as the live publication's snapshot recorded it, plus the one schedule
// being changed. Excludes applying their effects (schedule-effects.ts).
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import type { ScheduleSnapshotEffect } from "./schedule-effects";

/** One schedule as it is on a published page, kept in that publication's `snapshot_json.scheduleEffects`. */
export interface PublishedScheduleEffect extends ScheduleSnapshotEffect { id: string }

export interface ScheduledTransition { workId: string; scheduleId: string; generation: number; transition: "start" | "end" }

interface Row {
  id: string; schedule_kind: ScheduleSnapshotEffect["kind"]; generation: number; published_json: string; timezone: string; ends_at_utc: string;
}

const COLUMNS = "id, schedule_kind, generation, published_json, timezone, ends_at_utc";

export async function loadPublicationSchedules(db: D1Database, input: {
  pageId: string;
  /** The live publication's record (JSON). Null takes every running schedule: the owner asked for this publish, or the live
   *  publication was made before the record was kept, so what runs counts as already seen. */
  shownJson: string | null;
  transition?: ScheduledTransition | undefined;
  /** A schedule the owner has just published that must show at once (weekly hours). */
  changedScheduleId?: string | undefined;
}): Promise<PublishedScheduleEffect[]> {
  const { pageId, transition } = input;
  // The transition's own schedule is left out here: a start is added below, an end drops it.
  const excluded = transition?.scheduleId ?? null;
  const rows = await db.prepare(`SELECT ${COLUMNS}, state FROM page_schedules
    WHERE page_id = ? AND state IN ('scheduled','active') AND published_json IS NOT NULL AND (? IS NULL OR id != ?)
    ORDER BY schedule_kind, starts_at_utc, id`)
    .bind(pageId, excluded, excluded).all<Row & { state: "scheduled" | "active" }>();
  const shown = input.shownJson === null ? null
    : new Map((JSON.parse(input.shownJson) as PublishedScheduleEffect[]).map((effect) => [effect.id, effect]));
  const effects = (rows.results ?? []).flatMap((row) => {
    if (!shown || row.id === input.changedScheduleId) return row.state === "active" ? [effectOf(row)] : [];
    const seen = shown.get(row.id);
    // A newer version still waiting for its start: guests keep the one they see until that one's own end.
    if (!seen || (row.state === "scheduled" && seen.endsAtUtc && Date.parse(seen.endsAtUtc) <= Date.now())) return [];
    return [seen];
  });
  if (transition?.transition === "start") {
    const pending = await db.prepare(`SELECT ${COLUMNS} FROM page_schedules
      WHERE id = ? AND page_id = ? AND generation = ? AND state = 'scheduled' AND published_json IS NOT NULL
        AND EXISTS (SELECT 1 FROM page_schedule_work WHERE id = ? AND schedule_id = ? AND generation = ? AND transition = 'start' AND state = 'claimed')`)
      .bind(transition.scheduleId, pageId, transition.generation, transition.workId, transition.scheduleId, transition.generation)
      .first<Row>();
    if (!pending) throw new DomainError("stale_schedule_generation", 409);
    effects.push(effectOf(pending));
  }
  return effects;
}

/** Whether guests see a schedule, as last published, on the live page now; never for a page that was never published. A
 *  publication made before the record was kept counts every one as seen, as loadPublicationSchedules does. */
export async function livePageSchedules(db: D1Database, pageId: string): Promise<(schedule: { id: string; generation: number }) => boolean> {
  const live = await db.prepare(`SELECT json_extract(pp.snapshot_json, '$.scheduleEffects') AS shown FROM business_pages p
    JOIN page_publications pp ON pp.id = p.published_publication_id WHERE p.id = ?`).bind(pageId).first<{ shown: string | null }>();
  if (!live) return () => false;
  if (live.shown === null) return () => true;
  const shown = new Set((JSON.parse(live.shown) as PublishedScheduleEffect[]).map((effect) => `${effect.id}:${effect.generation}`));
  return (schedule) => shown.has(`${schedule.id}:${schedule.generation}`);
}

function effectOf(row: Row): PublishedScheduleEffect {
  return { id: row.id, kind: row.schedule_kind, generation: row.generation, payload: JSON.parse(row.published_json) as unknown,
    timezone: row.timezone, endsAtUtc: row.ends_at_utc };
}
