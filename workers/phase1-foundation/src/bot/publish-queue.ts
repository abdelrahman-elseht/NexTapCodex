// Owns the bot's batched publishing: a confirmed menu change joins the page's two-minute batch (one publish carries
// every change in it), "publish now" and the once-a-minute cron publish due batches from the live data, a page with
// nothing new is not published, a busy day lengthens the window instead of stopping it, and a failed publish keeps the
// change, retries twice and then tells the person with a "try again" button. Excludes what changed (domain functions).
import type { Env } from "../env";
import { getCatalog } from "../domain/catalog";
import { publishCatalogArtifact } from "../domain/catalog-publication";
import { refreshStaticPage } from "../domain/public-static-host";
import { republishLivePage } from "../domain/schedule-republish";
import { DomainError } from "../domain/errors";
import type { TelegramClient } from "./telegram-api";
import type { BotPerson } from "./links";
import type { Publisher, PublishOutcome } from "./publisher";

export const BATCH_WINDOW_MS = 2 * 60_000;
export const RETRY_AFTER_MS = 2 * 60_000;
export const MAX_ATTEMPTS = 3;
export const SOFT_DAILY_CAP = 50;
export const PUBLISH_NOW = "n:pub";
export const RETRY_PUBLISH = "r:pub";

/** Two minutes; past 50 publishes in the page's day 10 minutes, past 100 thirty. Never a stop. */
export function batchWindowMs(publishesToday: number): number {
  if (publishesToday >= SOFT_DAILY_CAP * 2) return 30 * 60_000;
  if (publishesToday >= SOFT_DAILY_CAP) return 10 * 60_000;
  return BATCH_WINDOW_MS;
}

async function localDay(env: Env, pageId: string, now: Date): Promise<string> {
  const page = await env.DB.prepare("SELECT timezone FROM business_pages WHERE id=?").bind(pageId).first<{ timezone: string | null }>();
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: page?.timezone ?? "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

interface QueueRow { due_at: string | null; publishes_day: string | null; publishes_count: number; attempts: number }

/** Joins the page's batch, or opens one. The due time of an open batch does not move, so a stream of edits still
 *  publishes within one window of the first. */
export async function scheduleBotPublish(env: Env, input: { businessId: string; pageId: string; actorId: string; now: Date }): Promise<string> {
  const day = await localDay(env, input.pageId, input.now);
  const row = await env.DB.prepare("SELECT due_at, publishes_day, publishes_count, attempts FROM bot_publish_queue WHERE page_id=?").bind(input.pageId).first<QueueRow>();
  const today = row?.publishes_day === day ? row.publishes_count : 0;
  const due = row?.due_at ?? new Date(input.now.getTime() + batchWindowMs(today)).toISOString();
  const at = input.now.toISOString();
  await env.DB.prepare(`INSERT INTO bot_publish_queue (page_id,business_id,due_at,requested_by,requests,attempts,last_error,notified_at,publishes_day,publishes_count,updated_at)
    VALUES (?,?,?,?,1,0,NULL,NULL,?,0,?)
    ON CONFLICT(page_id) DO UPDATE SET due_at=COALESCE(bot_publish_queue.due_at, excluded.due_at), requested_by=excluded.requested_by,
      requests=bot_publish_queue.requests+1, notified_at=NULL, updated_at=excluded.updated_at`)
    .bind(input.pageId, input.businessId, due, input.actorId, day, at).run();
  return due;
}

/** Publishes the page's catalog and live page now (a due batch, "publish now", an instant change). Skips a catalog with
 *  nothing new; counts the day's publishes; on failure keeps the batch for a retry. */
export async function publishPageNow(env: Env, input: { businessId: string; pageId: string; actorId: string; now: Date }): Promise<PublishOutcome> {
  const at = input.now.toISOString();
  try {
    const catalog = await getCatalog(env.DB, { businessId: input.businessId, pageId: input.pageId });
    if (!catalog) throw new DomainError("page_not_found", 404);
    if (catalog.revision === catalog.publishedRevision) {
      await env.DB.prepare("UPDATE bot_publish_queue SET due_at=NULL, requests=0, attempts=0, last_error=NULL, updated_at=? WHERE page_id=?").bind(at, input.pageId).run();
      return { status: "unchanged" };
    }
    await publishCatalogArtifact(env, { businessId: input.businessId, pageId: input.pageId, expectedRevision: catalog.revision, actorId: input.actorId, publishedAt: at });
    await republishLivePage(env, { businessId: input.businessId, pageId: input.pageId, actorId: input.actorId,
      idempotencyKey: `bot-publish:${input.pageId}:${catalog.revision}` }, "bot-catalog-republish");
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    const retryAt = new Date(input.now.getTime() + RETRY_AFTER_MS).toISOString();
    await env.DB.prepare(`INSERT INTO bot_publish_queue (page_id,business_id,due_at,requested_by,requests,attempts,last_error,updated_at)
      VALUES (?,?,?,?,0,1,?,?)
      ON CONFLICT(page_id) DO UPDATE SET attempts=bot_publish_queue.attempts+1, last_error=excluded.last_error,
        due_at=CASE WHEN bot_publish_queue.attempts+1 < ? THEN ? ELSE NULL END, updated_at=excluded.updated_at`)
      .bind(input.pageId, input.businessId, retryAt, input.actorId, error.code.slice(0, 80), at, MAX_ATTEMPTS, retryAt).run();
    return { status: "failed", code: error.code };
  }
  const day = await localDay(env, input.pageId, input.now);
  await env.DB.prepare(`INSERT INTO bot_publish_queue (page_id,business_id,due_at,requested_by,requests,attempts,publishes_day,publishes_count,updated_at)
    VALUES (?,?,NULL,?,0,0,?,1,?)
    ON CONFLICT(page_id) DO UPDATE SET due_at=NULL, requests=0, attempts=0, last_error=NULL, notified_at=NULL, bot_revision=NULL,
      publishes_count=CASE WHEN bot_publish_queue.publishes_day=excluded.publishes_day THEN bot_publish_queue.publishes_count+1 ELSE 1 END,
      publishes_day=excluded.publishes_day, updated_at=excluded.updated_at`)
    .bind(input.pageId, input.businessId, input.actorId, day, at).run();
  return { status: "published" };
}

/** After a bot change that will be published: the draft at this revision has no edits but the bot's waiting ones. */
export async function markBotRevision(env: Pick<Env, "DB">, input: { businessId: string; pageId: string; actorId: string; revision: number; now: Date }): Promise<void> {
  await env.DB.prepare(`INSERT INTO bot_publish_queue (page_id,business_id,due_at,requested_by,requests,attempts,bot_revision,updated_at)
    VALUES (?,?,NULL,?,0,0,?,?) ON CONFLICT(page_id) DO UPDATE SET bot_revision=excluded.bot_revision, updated_at=excluded.updated_at`)
    .bind(input.pageId, input.businessId, input.actorId, input.revision, input.now.toISOString()).run();
}

/** True when the catalog draft holds edits that are not published and are not the bot's own waiting changes. */
export async function hasOtherUnpublishedEdits(env: Pick<Env, "DB">, pageId: string, catalog: { revision: number; publishedRevision: number }): Promise<boolean> {
  if (catalog.revision === catalog.publishedRevision) return false;
  const row = await env.DB.prepare("SELECT bot_revision FROM bot_publish_queue WHERE page_id=?").bind(pageId).first<{ bot_revision: number | null }>();
  return row?.bot_revision !== catalog.revision;
}

export function queuePublisher(env: Env, now: () => Date): Publisher {
  return {
    async publishCatalog(person: BotPerson, urgency) {
      const scope = { businessId: person.businessId, pageId: person.pageId, actorId: person.actor.identityId, now: now() };
      if (urgency === "instant") return publishPageNow(env, scope);
      return { status: "scheduled", atUtc: await scheduleBotPublish(env, scope) };
    },
    async republishLive(person, showSchedule) {
      try {
        const result = await republishLivePage(env, { businessId: person.businessId, pageId: person.pageId, actorId: person.actor.identityId,
          idempotencyKey: crypto.randomUUID() }, "bot-live-republish", showSchedule ? { changedScheduleId: showSchedule } : {});
        return result ? { status: "published" } : { status: "unchanged" };
      } catch (error) {
        if (error instanceof DomainError) return { status: "failed", code: error.code };
        throw error;
      }
    },
    async syncStops(person) { await refreshStaticPage(env, person.pageId); },
  };
}

/** The once-a-minute cron: publishes up to `limit` due batches; tells the linked person when the last retry failed. */
export async function runDueBotPublishes(env: Env, now: Date, telegram: TelegramClient, limit = 10): Promise<number> {
  const due = await env.DB.prepare(`SELECT q.page_id, q.business_id, q.requested_by FROM bot_publish_queue q
    WHERE q.due_at IS NOT NULL AND q.due_at<=? ORDER BY q.due_at LIMIT ?`).bind(now.toISOString(), limit)
    .all<{ page_id: string; business_id: string; requested_by: string }>();
  let published = 0;
  for (const row of due.results ?? []) {
    // App edits made after the bot's change are the owner's to publish: the batch waits and the person decides.
    const waiting = await env.DB.prepare(`SELECT q.bot_revision, pc.revision, l.telegram_chat_id FROM bot_publish_queue q
      JOIN page_catalogs pc ON pc.page_id=q.page_id
      LEFT JOIN telegram_bot_links l ON l.business_id=q.business_id AND l.page_id=q.page_id WHERE q.page_id=?`).bind(row.page_id)
      .first<{ bot_revision: number | null; revision: number; telegram_chat_id: string | null }>();
    if (waiting?.bot_revision !== null && waiting?.bot_revision !== undefined && waiting.revision !== waiting.bot_revision) {
      await env.DB.prepare("UPDATE bot_publish_queue SET due_at=NULL, updated_at=? WHERE page_id=?").bind(now.toISOString(), row.page_id).run();
      if (waiting.telegram_chat_id) await telegram.sendMessage(waiting.telegram_chat_id,
        "اتعملت تعديلات في المنيو من التطبيق بعد تعديل البوت، فمنشرتش. لو عايز تنشر الكل دلوقتي اضغط هنا.", [[{ text: "انشر الكل", callbackData: PUBLISH_NOW }]]).catch(() => undefined);
      continue;
    }
    const outcome = await publishPageNow(env, { businessId: row.business_id, pageId: row.page_id, actorId: row.requested_by, now });
    if (outcome.status === "published") published += 1;
    if (outcome.status !== "failed") continue;
    const state = await env.DB.prepare(`SELECT q.attempts, q.notified_at, l.telegram_chat_id FROM bot_publish_queue q
      LEFT JOIN telegram_bot_links l ON l.business_id=q.business_id AND l.page_id=q.page_id WHERE q.page_id=?`).bind(row.page_id)
      .first<{ attempts: number; notified_at: string | null; telegram_chat_id: string | null }>();
    if (state && state.attempts >= MAX_ATTEMPTS && !state.notified_at && state.telegram_chat_id) {
      await telegram.sendMessage(state.telegram_chat_id, "النشر وقع بعد كذا محاولة. التعديلات محفوظة، وتقدر تجرّب تاني.", [[{ text: "جرّب تاني", callbackData: RETRY_PUBLISH }]]).catch(() => undefined);
      await env.DB.prepare("UPDATE bot_publish_queue SET notified_at=? WHERE page_id=?").bind(now.toISOString(), row.page_id).run();
    }
  }
  return published;
}
