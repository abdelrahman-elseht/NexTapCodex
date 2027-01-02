// The Worker's cron jobs. Every five minutes: scheduled starts and ends (offers, notices, hours), then catalog pointer
// repairs, then static page repairs, then a refresh of the live pages that staff started (domain/page-refresh-run.ts). Hourly: expired Wi-Fi leads, the loyalty log older than 14 days, free-item claims
// older than 90 days, loyalty order claims and guest order-limit rows older than 2 days, each until caught up
// (domain/prune-oldest.ts, at most 20 rounds each), and in the 03 UTC run loyalty totals and flags older than 400 days
// (domain/loyalty-history.ts), full orders past 45 days and the packing of older days' sold items (domain/order-history-store.ts); then old publications' snapshots move to R2
// (domain/publication-archive.ts, at most 100 a run), then the tap counter's daily totals for every local day that has ended and is not yet
// rolled up (domain/taps.ts). Every minute: the Telegram bot's due publishes, then its due daily reports and alerts (bot/). Each five-minute run counts its subrequests and stops
// before Cloudflare's per-invocation limit (domain/subrequest-budget.ts); whatever it did not reach stays queued, and the
// next run starts with it. Nothing a run stops before is lost or counted as a failed attempt, and nothing is done twice.
//
// Map: processScheduledWork, runScheduleTransitions, staleBefore.
import type { Env } from "./env";
import { pruneTelegramState } from "./bot/links";
import { runDueNotices } from "./bot/notice-run";
import { runDueBotPublishes } from "./bot/publish-queue";
import { telegramClient } from "./bot/telegram-api";
import { BOT_PUBLISH_CRON, SCHEDULE_CATALOG_CRON, WIFI_LEAD_EXPIRY_CRON } from "./cron-schedules";
import { expireWifiLeads } from "./domain/owner-features";
import { publishPage } from "./domain/publication";
import { OPEN_REFRESH_SQL, runDuePageRefresh } from "./domain/page-refresh-run";
import { refreshQueuedStaticPages } from "./domain/public-static-host";
import { repairCatalogReference } from "./domain/catalog-publication";
import { claimDueScheduleWork, finishScheduleTransition, releaseScheduleWork, staleClaimBefore } from "./domain/schedules";
import { pruneLoyaltyEvents } from "./domain/loyalty";
import { prunePagerOrderGuard } from "./domain/pager-order-guard";
import { packOldDayItems, pruneOrderRecords } from "./domain/order-history-store";
import { archiveOldSnapshots } from "./domain/publication-archive";
import { rollupTaps } from "./domain/taps";
import { budgetLimits, createSubrequestBudget, meterBindings, type SubrequestBudget } from "./domain/subrequest-budget";

type Job = "publish" | "catalog" | "static" | "refresh";
/** Fewest subrequests a job is allowed to start with. The largest cost seen in the run raises it. A publish of a page
 *  whose photos are all new costs about 40 plus 6 per photo; an unchanged page about 40. */
const START_RESERVE: Record<Job, number> = { publish: 150, catalog: 10, static: 15, refresh: 150 };

interface Run {
  env: Env & { fetchExternal: typeof fetch };
  /** Same bindings for recording results and releasing claims, which may use the reserve under the stop line. */
  books: Env & { fetchExternal: typeof fetch };
  budget: SubrequestBudget;
  largest: Partial<Record<Job, number>>;
  canStart: (job: Job) => boolean;
  measure: <T>(job: Job, work: () => Promise<T>) => Promise<T>;
}

export async function processScheduledWork(rawEnv: Env, scheduledAt: number, cron: string): Promise<void> {
  const now = new Date(scheduledAt).toISOString();
  if (cron === WIFI_LEAD_EXPIRY_CRON) {
    try {
      await expireWifiLeads(rawEnv.DB, now);
    } catch {
      console.error(JSON.stringify({ code: "wifi_lead_expiry_failed" }));
    }
    try {
      await pruneLoyaltyEvents(rawEnv.DB, new Date(scheduledAt));
    } catch {
      console.error(JSON.stringify({ code: "loyalty_event_prune_failed" }));
    }
    try {
      await prunePagerOrderGuard(rawEnv.DB, new Date(scheduledAt));
    } catch {
      console.error(JSON.stringify({ code: "pager_order_guard_prune_failed" }));
    }
    // once a day is enough: the packs are kept by whole days
    if (new Date(scheduledAt).getUTCHours() === 3) {
      try {
        await pruneOrderRecords(rawEnv.DB, new Date(scheduledAt));
      } catch {
        console.error(JSON.stringify({ code: "order_record_prune_failed" }));
      }
      try {
        await packOldDayItems(rawEnv.DB, new Date(scheduledAt));
      } catch {
        console.error(JSON.stringify({ code: "order_day_pack_failed" }));
      }
    }
    try {
      await archiveOldSnapshots(rawEnv);
    } catch {
      console.error(JSON.stringify({ code: "publication_archive_failed" }));
    }
    try {
      await pruneTelegramState(rawEnv.DB, new Date(scheduledAt));
    } catch {
      console.error(JSON.stringify({ code: "telegram_prune_failed" }));
    }
    try {
      await rollupTaps(rawEnv, scheduledAt);
    } catch {
      console.error(JSON.stringify({ code: "tap_rollup_failed" }));
    }
    return;
  }
  if (cron === BOT_PUBLISH_CRON) {
    // The Telegram bot's batched publishes: due batches only, one indexed query when there are none.
    try {
      await runDueBotPublishes(rawEnv, new Date(scheduledAt), telegramClient(rawEnv));
    } catch {
      console.error(JSON.stringify({ code: "bot_publish_failed" }));
    }
    // Then its daily reports and alerts: due ones only, the same way. Either failing never stops the other.
    try {
      await runDueNotices(rawEnv, new Date(scheduledAt), telegramClient(rawEnv));
    } catch {
      console.error(JSON.stringify({ code: "telegram_notices_run_failed" }));
    }
    return;
  }
  if (cron !== SCHEDULE_CATALOG_CRON) {
    console.error(JSON.stringify({ code: "unknown_cron" }));
    return;
  }
  const budget = createSubrequestBudget(budgetLimits(rawEnv.CRON_SUBREQUEST_LIMIT));
  const largest: Run["largest"] = {};
  const run: Run = {
    env: meterBindings(rawEnv, budget), books: meterBindings(rawEnv, budget, true), budget, largest,
    canStart: (job) => !budget.exhausted && budget.remaining() >= Math.max(START_RESERVE[job], largest[job] ?? 0),
    measure: async (job, work) => {
      const before = budget.used;
      try { return await work(); } finally { largest[job] = Math.max(largest[job] ?? 0, budget.used - before); }
    },
  };
  const db = run.env.DB;
  // Due work, work a dead run left claimed (claimDueScheduleWork takes both), or a queued repair. One query.
  const due = await db.prepare(`SELECT EXISTS(SELECT 1 FROM page_schedule_work
      WHERE state IN ('pending','failed') AND due_at_utc <= ?) OR
    EXISTS(SELECT 1 FROM page_schedule_work WHERE state = 'claimed' AND due_at_utc <= ? AND (claimed_at IS NULL OR claimed_at <= ?)) OR
    EXISTS(SELECT 1 FROM catalog_reference_reconciliation) OR
    EXISTS(SELECT 1 FROM static_page_sync) OR EXISTS(${OPEN_REFRESH_SQL}) AS due`).bind(now, now, staleClaimBefore(now)).first<{ due: number }>();
  if (!due?.due) return;
  let stopped: Job | null = null;
  try {
    // Owner-visible timing first: an offer that starts at 9:00 should not wait behind repairs.
    if (!await runScheduleTransitions(run, now)) stopped = "publish";
    if (!stopped) {
      const repairs = await db.prepare(`SELECT page_id AS pageId FROM catalog_reference_reconciliation
        ORDER BY updated_at LIMIT 50`).all<{ pageId: string }>();
      for (const repair of repairs.results ?? []) {
        if (!run.canStart("catalog")) { stopped = "catalog"; break; }
        await run.measure("catalog", () => repairCatalogReference(run.env, repair.pageId, now));
      }
    }
    // Static copies a publish or other change could not refresh at the time (its own request refreshes them at once).
    if (!stopped) {
      await refreshQueuedStaticPages(run.env, 20, staleBefore(scheduledAt), () => {
        if (run.canStart("static")) return true;
        stopped = "static";
        return false;
      });
    }
    // Last, so an offer's start never waits behind it.
    if (!stopped) await runDuePageRefresh(run.env, () => run.canStart("refresh"));
  } catch (error) {
    // A refused call ends the run; the job it cut short is still queued. Anything else is a real failure.
    if (!budget.exhausted) throw error;
  }
  if (stopped || budget.exhausted) {
    console.log(JSON.stringify({ code: "cron_paused_before_subrequest_limit", job: stopped ?? "cut", used: budget.used,
      external: budget.external, largest }));
  }
}

/** Claims only the transitions the budget can likely run, runs them, and puts back any it stops before. Returns false when
 *  it stopped early. */
async function runScheduleTransitions(run: Run, now: string): Promise<boolean> {
  const { env, books, budget } = run;
  if (!run.canStart("publish")) return false;
  const reserve = Math.max(START_RESERVE.publish, run.largest.publish ?? 0);
  const limit = Math.min(50, Math.max(1, Math.floor(budget.remaining() / reserve)));
  const work = await claimDueScheduleWork(env.DB, { nowUtc: now, limit });
  for (let index = 0; index < work.length; index += 1) {
    const item = work[index]!;
    if (!run.canStart("publish")) {
      await releaseScheduleWork(books.DB, work.slice(index));
      return false;
    }
    try {
      await run.measure("publish", async () => {
        const target = await env.DB.prepare(`SELECT p.business_id, p.id AS page_id, p.draft_revision, p.published_publication_id FROM page_schedules s
          JOIN business_pages p ON p.id = s.page_id
          JOIN page_schedule_work w ON w.schedule_id = s.id AND w.page_id = s.page_id AND w.generation = s.generation
          WHERE w.id = ? AND w.generation = ? AND w.state = 'claimed' AND s.state IN ('scheduled','active')`)
          .bind(item.id, item.generation)
          .first<{ business_id: string; page_id: string; draft_revision: number; published_publication_id: string | null }>();
        if (!target) throw new Error("stale_schedule_generation");
        if (item.transition !== "start" && item.transition !== "end") throw new Error("invalid_schedule_transition");
        // Never published: the schedule still starts or ends, and the owner's first Publish puts on the page what runs then.
        if (target.published_publication_id === null) {
          const finished = await finishScheduleTransition(env.DB, { workId: item.id, generation: item.generation,
            completedAt: new Date().toISOString(), success: true, unpublishedPage: true });
          // Published in between: back to pending, and the next run publishes it.
          if (!finished) await releaseScheduleWork(env.DB, [item]);
          return;
        }
        await publishPage(env, {
          actorId: "system:scheduler", businessId: target.business_id, pageId: target.page_id,
          expectedDraftRevision: target.draft_revision, operationId: `schedule:${item.operationId}`,
          idempotencyKey: item.operationId,
          scheduledTransition: { workId: item.id, scheduleId: item.scheduleId, generation: item.generation, transition: item.transition },
          source: "live",   // the live content with the schedule's change, not the owner's unpublished draft (job 7 item 2)
        });
      });
    } catch (error) {
      if (budget.exhausted && index > 0) {
        // Cut short by the budget, not by a fault: back to pending, attempt not counted. If the publish had already
        // activated, its work row is completed and the release leaves it alone.
        await releaseScheduleWork(books.DB, work.slice(index));
        return false;
      }
      // A real failure, or a single page too large for a whole run: recorded as failed and retried after fresh work.
      await finishScheduleTransition(books.DB, {
        workId: item.id, generation: item.generation, completedAt: new Date().toISOString(), success: false,
        errorCode: budget.exhausted ? "subrequest_budget_exceeded" : error instanceof Error ? error.name : "transition_failed",
      });
      if (budget.exhausted) {
        console.error(JSON.stringify({ code: "cron_item_over_subrequest_budget", workId: item.id, used: budget.used }));
        await releaseScheduleWork(books.DB, work.slice(index + 1));
        return false;
      }
    }
    // A cut inside work that swallows errors (the static refresh after a publish) still ends the run.
    if (budget.exhausted) {
      await releaseScheduleWork(books.DB, work.slice(index + 1));
      return false;
    }
  }
  return true;
}

// A queue row younger than a minute belongs to a request that is still refreshing it.
function staleBefore(scheduledAt: number): string {
  return new Date(scheduledAt - 60_000).toISOString();
}
