// Owns the planned changes "Today's news" reads and writes: a news with an end is a planned announcement that starts now
// (the same saves as Planned changes, screens/schedules.tsx). Excludes what the screen shows and the sums (news-time.ts).
import { ownerGet, ownerPost, ownerPut } from "@/apps/owner/api";
import { utcOffsetAt } from "@/apps/owner/schedule-time";
import type { EditorContext } from "../editors/photo-picker";
import { running, type PlannedChange } from "./news-time";

export async function readPlanned(ctx: EditorContext): Promise<PlannedChange[]> {
  const { schedules } = await ownerGet<{ schedules: PlannedChange[] }>(ctx.businessId, ctx.pageId, "/schedules");
  return schedules;
}

export type NewsToShow = {
  id: string;
  /** The saved one being written again; null for a new one. */
  saved: PlannedChange | null;
  message: { en?: string; ar?: string };
  startsAtUtc: string;
  endsAtUtc: string;
  timezone: string;
  saveKey: string;
};

/** Saves the announcement, then publishes it; `onSaved` hands back the saved record, so a second try writes that one. */
export async function showNews(ctx: EditorContext, news: NewsToShow, onSaved: (saved: PlannedChange) => void): Promise<{ pagePublished: boolean }> {
  const path = `/schedules/${encodeURIComponent(news.id)}`;
  const saved = await ownerPut<PlannedChange>(ctx.businessId, ctx.pageId, path, {
    kind: "announcement",
    expectedRevision: news.saved?.revision ?? 0,
    expectedGeneration: news.saved?.generation ?? 0,
    timezone: news.timezone,
    allDay: false,
    selectedUtcOffset: utcOffsetAt(news.startsAtUtc, news.timezone) || null,
    startsAtUtc: news.startsAtUtc,
    endsAtUtc: news.endsAtUtc,
    draft: { message: news.message },
    idempotencyKey: news.saveKey,
  });
  onSaved(saved);
  const result = await ownerPost<{ generation: number; pagePublished?: boolean }>(ctx.businessId, ctx.pageId, `${path}/publish`, {
    expectedRevision: saved.revision,
    expectedGeneration: saved.generation,
    operationId: crypto.randomUUID(),
    idempotencyKey: crypto.randomUUID(),
  });
  onSaved({ ...saved, ...result });
  return { pagePublished: result.pagePublished !== false };
}

export async function stopNews(ctx: EditorContext, item: PlannedChange): Promise<void> {
  await ownerPost(ctx.businessId, ctx.pageId, `/schedules/${encodeURIComponent(item.id)}/cancel`, {
    expectedRevision: item.revision,
    expectedGeneration: item.generation,
    idempotencyKey: crypto.randomUUID(),
  });
}

/** Ends every news with an end that guests see now, but `keep`; with `startedBy`, only those that began by then. */
export async function endNews(ctx: EditorContext, { keep, startedBy }: { keep?: string; startedBy?: string } = {}): Promise<void> {
  const old = running(await readPlanned(ctx), "announcement", new Date())
    .filter((item) => item.id !== keep && (!startedBy || !item.startsAtUtc || Date.parse(item.startsAtUtc) <= Date.parse(startedBy)));
  for (const item of old) await stopNews(ctx, item);
}
