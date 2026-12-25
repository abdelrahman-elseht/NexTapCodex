// Owns what may be done to an offer without publish rights: only what waits for someone's next Publish. Excludes who holds
// which right (routes/owner-schedules.ts) and saving the offer (schedules.ts).
import type { D1Database } from "@cloudflare/workers-types";
import type { PublishedScheduleEffect } from "./publication-schedules";

/** Whether guests have never seen this offer on the live page, so a change to it waits for a Publish. A live publication
 *  made before schedules were recorded answers false: what runs counts as already seen (publication-schedules.ts). */
export async function offerHiddenFromGuests(db: D1Database, scope: { pageId: string; id: string }): Promise<boolean> {
  const live = await db.prepare(`SELECT json_extract(pp.snapshot_json, '$.scheduleEffects') AS shown FROM business_pages p
    JOIN page_publications pp ON pp.id = p.published_publication_id WHERE p.id = ?`).bind(scope.pageId).first<{ shown: string | null }>();
  if (!live) return true;
  return live.shown !== null && !(JSON.parse(live.shown) as PublishedScheduleEffect[]).some((effect) => effect.id === scope.id);
}

/** Whether saving the offer with these times changes nothing on the live page by itself: it has started, so nothing comes
 *  on later, and an offer guests see keeps its end (to the minute), so nothing goes off sooner or stays on longer. */
export async function offerWaitsForPublish(db: D1Database, input: {
  pageId: string; id: string; startsAtUtc: string | null | undefined; endsAtUtc: string | null | undefined; now: number;
}): Promise<boolean> {
  if (!input.startsAtUtc || !input.endsAtUtc || !(Date.parse(input.startsAtUtc) <= input.now)) return false;
  if (await offerHiddenFromGuests(db, input)) return true;
  // The end last published for this offer is the end job of its current generation.
  const end = await db.prepare(`SELECT w.due_at_utc AS at FROM page_schedules s JOIN page_schedule_work w
    ON w.schedule_id = s.id AND w.generation = s.generation AND w.transition = 'end' WHERE s.id = ? AND s.page_id = ?`)
    .bind(input.id, input.pageId).first<{ at: string }>();
  const minute = (at: string) => Math.floor(Date.parse(at) / 60_000);
  return !!end && minute(end.at) === minute(input.endsAtUtc);
}
