// Owns a run that refreshes every live page after a deploy (page-refresh.ts does one page): it makes one page, waits until staff have
// looked at it and pressed Continue, then goes through the rest in small steps, stops at the first fault, and can put every page back.
// A page's outcome, the run's place and its counts are written with the page's own pointer, so a run cut short anywhere goes on from
// there and no page is counted or changed twice. The staff screen asks for the next step while it is open, and the five-minute
// cron (scheduled-work.ts) goes on when it is closed; a lease keeps the two apart.
// Excludes who may start one (routes/staff-page-refresh.ts: administrators).
//
// Map: startPageRefresh, stepPageRefresh, continuePageRefresh, stopPageRefresh, undoPageRefreshRun, readPageRefresh, OPEN_REFRESH_SQL.
import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { publicPageUrl } from "./public-page-url";
import type { PublicationEnvironment as PublishEnvironment } from "./publication";
import { refreshPageFromLive, rememberedAssets, undoPageRefresh, type RefreshOutcome } from "./page-refresh";
import { SubrequestBudgetExceeded } from "./subrequest-budget";

type PublicationEnvironment = PublishEnvironment & { APP_ENV: string };
export type RefreshState = "first" | "check" | "running" | "stopped" | "done" | "undoing" | "undone";
/** Pages of one step. A step is one request of the staff screen, so it stays short; the cron takes several in a row. */
export const STEP_PAGES = 10;
/** A driver that has written nothing for this long is taken as gone. */
const LEASE_MS = 2 * 60_000;
const RACED_TRIES = 3;

/** Whether the cron has a run to go on with. */
export const OPEN_REFRESH_SQL = "SELECT id FROM page_refresh_runs WHERE state IN ('first','running','undoing')";
/** The pages a run covers: every page guests can have, as publishPage would take it. */
const LIVE_PAGES = `FROM business_pages p JOIN businesses b ON b.id = p.business_id
  WHERE p.published_publication_id IS NOT NULL AND p.deleted_at IS NULL AND p.availability_state != 'takedown' AND b.status = 'active'`;

interface RunRow {
  id: string; state: RefreshState; first_page_id: string; cursor: string; total: number; refreshed: number; unchanged: number;
  skipped: number; failed: number; error_page_id: string | null; error_code: string | null; started_by: string; started_at: string; updated_at: string;
}
interface PageRef { pageId: string; businessId: string }
type Listed = PageRef & { business: string; title: string; slug: string; result: string; reason: string | null };

export interface PageRefreshView {
  run: { id: string; state: RefreshState; total: number; refreshed: number; unchanged: number; skipped: number; failed: number;
    undone: number; kept: number; errorCode: string | null; startedBy: string; startedAt: string; updatedAt: string;
    firstPage: { pageId: string; business: string; title: string; url: string | null } | null } | null;
  /** Pages the run could not refresh or put back, each with why. */
  listed: Listed[];
}

/** Starts a run and makes its first page. */
export async function startPageRefresh(env: PublicationEnvironment, input: { actorId: string; firstPageId: string }): Promise<PageRefreshView> {
  const first = await env.DB.prepare(`SELECT p.id ${LIVE_PAGES} AND p.id = ?`).bind(input.firstPageId).first();
  if (!first) throw new DomainError("page_not_published", 409);
  const id = crypto.randomUUID(), now = new Date().toISOString();
  try {
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO page_refresh_runs (id, state, first_page_id, total, started_by, started_at, updated_at)
        SELECT ?, 'first', ?, (SELECT COUNT(*) ${LIVE_PAGES}), ?, ?, ?`).bind(id, input.firstPageId, input.actorId, now, now),
      audit(env.DB, input.actorId, "page_refresh.start", id, now),
    ]);
  } catch (error) {
    if (error instanceof Error && error.message.includes("UNIQUE constraint failed")) throw new DomainError("page_refresh_open", 409);
    throw error;
  }
  return stepPageRefresh(env, id);
}

/** Staff looked at the first page and it is fine, or a fault that stopped the run was looked at: go on with the pages after it. */
export async function continuePageRefresh(env: PublicationEnvironment, input: { actorId: string; runId: string }): Promise<PageRefreshView> {
  await move(env.DB, input, "page_refresh.continue", "running", "state IN ('check','stopped') AND refreshed + unchanged > 0");
  return stepPageRefresh(env, input.runId);
}

/** Stops after the page being made now. What was refreshed stays. */
export async function stopPageRefresh(env: PublicationEnvironment, input: { actorId: string; runId: string }): Promise<PageRefreshView> {
  await move(env.DB, input, "page_refresh.stop", "stopped", "state IN ('first','check','running')");
  return readPageRefresh(env, input.runId);
}

/** Puts back every page the run changed, except one that was published since. */
export async function undoPageRefreshRun(env: PublicationEnvironment, input: { actorId: string; runId: string }): Promise<PageRefreshView> {
  await move(env.DB, input, "page_refresh.undo", "undoing", "state IN ('check','running','stopped','done')");
  return stepPageRefresh(env, input.runId);
}

/** Does up to `limit` pages of the run, or nothing when another driver has it. */
export async function stepPageRefresh(env: PublicationEnvironment, runId: string, limit = STEP_PAGES): Promise<PageRefreshView> {
  await drive(withRememberedAssets(env), runId, limit, () => true);
  return readPageRefresh(env, runId);
}

const withRememberedAssets = (env: PublicationEnvironment): PublicationEnvironment =>
  env.ASSETS ? { ...env, ASSETS: rememberedAssets(env.ASSETS)! } : env;

/** False when the run is not one to go on with, or another driver has it. `canStart` lets the cron stop inside its own limits. */
async function drive(env: PublicationEnvironment, runId: string, limit: number, canStart: () => boolean): Promise<boolean> {
  const now = new Date().toISOString();
  const run = await env.DB.prepare(`UPDATE page_refresh_runs SET lease_until = ?, updated_at = ?
    WHERE id = ? AND state IN ('first','running','undoing') AND (lease_until IS NULL OR lease_until < ?) RETURNING *`)
    .bind(leaseEnd(), now, runId, now).first<RunRow>();
  if (!run) return false;
  if (run.state === "undoing") await undoSome(env, run, limit, canStart);
  else await refreshSome(env, run, limit, canStart);
  await env.DB.prepare("UPDATE page_refresh_runs SET lease_until = NULL WHERE id = ?").bind(runId).run();
  return true;
}

/** The cron's part: goes on with an open run, step by step, while the limits allow. */
export async function runDuePageRefresh(rawEnv: PublicationEnvironment, canStart: () => boolean, steps = 3): Promise<void> {
  const env = withRememberedAssets(rawEnv);
  for (let step = 0; step < steps && canStart(); step += 1) {
    const run = await env.DB.prepare(OPEN_REFRESH_SQL).first<{ id: string }>();
    if (!run || !await drive(env, run.id, STEP_PAGES, canStart)) return;
  }
}

async function refreshSome(env: PublicationEnvironment, run: RunRow, limit: number, canStart: () => boolean): Promise<void> {
  const first = run.state === "first";
  const pages = first
    ? await env.DB.prepare("SELECT id AS pageId, business_id AS businessId FROM business_pages WHERE id = ?").bind(run.first_page_id).all<PageRef>()
    : await env.DB.prepare(`SELECT p.id AS pageId, p.business_id AS businessId ${LIVE_PAGES} AND p.id > ? AND p.id != ? ORDER BY p.id LIMIT ?`)
      .bind(run.cursor, run.first_page_id, limit).all<PageRef>();
  let cursor = run.cursor;
  for (const page of pages.results ?? []) {
    if (!canStart()) return;
    // The first page keeps the place before all pages; the others move it to themselves.
    const at = first ? "" : page.pageId, after = first ? "check" : "running";
    const count = (column: "refreshed" | "unchanged" | "skipped" | "failed", state: RefreshState, fault: string | null = null) =>
      env.DB.prepare(`UPDATE page_refresh_runs SET ${column} = ${column} + 1, state = ?, cursor = ?, lease_until = ?, updated_at = ?, error_page_id = ?, error_code = ?
        WHERE id = ? AND state = ? AND cursor = ?`)
        .bind(state, at, leaseEnd(), new Date().toISOString(), fault ? page.pageId : null, fault, run.id, run.state, cursor);
    // With a new version (`made`) the batch has already failed as a whole if the run moved.
    const list = (result: string, reason: string | null, made?: { publicationId: string; previousPublicationId: string }) =>
      env.DB.prepare(`INSERT INTO page_refresh_pages (run_id, page_id, business_id, result, publication_id, previous_publication_id, reason, updated_at)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?${made ? "" : " WHERE changes() = 1"}`)
        .bind(run.id, page.pageId, page.businessId, result, made?.publicationId ?? null, made?.previousPublicationId ?? null, reason, new Date().toISOString());

    let outcome: RefreshOutcome = { result: "raced" };
    try {
      for (let tries = 0; outcome.result === "raced" && tries < RACED_TRIES; tries += 1) {
        // stopped meanwhile: the page being made was given up, and so is the rest
        if (tries > 0 && !await stillAt(env.DB, run, cursor)) return;
        outcome = await refreshPageFromLive(env, { ...page, actorId: run.started_by }, (made) => [count("refreshed", after), list("refreshed", null, made)]);
      }
    } catch (error) {
      // The run's own limit, not the page's fault: the page is done by the next run.
      if (error instanceof SubrequestBudgetExceeded) return;
      const code = error instanceof DomainError ? error.code : "refresh_failed";
      if (!(error instanceof DomainError)) console.error(JSON.stringify({ code: "page_refresh_failed", reason: error instanceof Error ? error.message : "unknown" }));
      await env.DB.batch([count("failed", "stopped", code), list("failed", code)]);
      return;
    }
    if (outcome.result === "raced" || outcome.result === "skipped") {
      const reason = outcome.result === "raced" ? "page_busy" : outcome.reason;
      // Without a first page to look at, the run ends here and staff pick another.
      const [counted] = await env.DB.batch([count("skipped", first ? "stopped" : after, first ? reason : null), list("skipped", reason)]);
      if (counted?.meta.changes !== 1) return;
    } else {
      // stopped by staff meanwhile
      if (outcome.result === "unchanged" && (await count("unchanged", after).run()).meta.changes !== 1) return;
      // The new version is live, but its guest files could not be written: the cron repairs this page, and the run stops here.
      if (!outcome.staticSynced && canStart()) {
        await env.DB.prepare(`UPDATE page_refresh_runs SET state = 'stopped', error_page_id = ?, error_code = 'refresh_files_late', updated_at = ?
          WHERE id = ? AND state = ?`).bind(page.pageId, new Date().toISOString(), run.id, after).run();
        return;
      }
    }
    cursor = at;
  }
  if (!first && (pages.results ?? []).length < limit) {
    await env.DB.prepare("UPDATE page_refresh_runs SET state = 'done', updated_at = ? WHERE id = ? AND state = 'running' AND cursor = ?")
      .bind(new Date().toISOString(), run.id, cursor).run();
  }
}

async function undoSome(env: PublicationEnvironment, run: RunRow, limit: number, canStart: () => boolean): Promise<void> {
  const pages = await env.DB.prepare(`SELECT page_id AS pageId, business_id AS businessId, publication_id AS publicationId,
      previous_publication_id AS previousPublicationId FROM page_refresh_pages WHERE run_id = ? AND result = 'refreshed' ORDER BY page_id LIMIT ?`)
    .bind(run.id, limit).all<PageRef & { publicationId: string; previousPublicationId: string }>();
  for (const page of pages.results ?? []) {
    if (!canStart()) return;
    const now = new Date().toISOString();
    const mark = (result: "undone" | "kept", reason: string | null) => env.DB.prepare(`UPDATE page_refresh_pages SET result = ?, reason = ?, updated_at = ?
      WHERE run_id = ? AND page_id = ? AND result = 'refreshed' AND (? = 'kept' OR EXISTS
        (SELECT 1 FROM business_pages WHERE id = ? AND published_publication_id = ?))`)
      .bind(result, reason, now, run.id, page.pageId, result, page.pageId, page.previousPublicationId);
    const lease = env.DB.prepare("UPDATE page_refresh_runs SET lease_until = ?, updated_at = ? WHERE id = ?").bind(leaseEnd(), now, run.id);
    let kept: string | null = null;
    try {
      if (!await undoPageRefresh(env, { runId: run.id, actorId: run.started_by, ...page }, [mark("undone", null), lease])) kept = "published_since";
    } catch (error) {
      if (error instanceof SubrequestBudgetExceeded) return;
      // One page that cannot go back must not keep the others on the version staff want gone.
      kept = error instanceof DomainError ? error.code : "refresh_failed";
    }
    if (kept) await mark("kept", kept).run();
  }
  if ((pages.results ?? []).length < limit) {
    await env.DB.prepare("UPDATE page_refresh_runs SET state = 'undone', updated_at = ? WHERE id = ? AND state = 'undoing'")
      .bind(new Date().toISOString(), run.id).run();
  }
}

/** The run (the newest without an id), with the pages that need a look. */
export async function readPageRefresh(env: Parameters<typeof publicPageUrl>[0], runId?: string): Promise<PageRefreshView> {
  const run = await env.DB.prepare(`SELECT r.*, p.title, p.business_id, b.name AS business,
      (SELECT COUNT(*) FROM page_refresh_pages g WHERE g.run_id = r.id AND g.result = 'undone') AS undone,
      (SELECT COUNT(*) FROM page_refresh_pages g WHERE g.run_id = r.id AND g.result = 'kept') AS kept
    FROM page_refresh_runs r LEFT JOIN business_pages p ON p.id = r.first_page_id LEFT JOIN businesses b ON b.id = p.business_id
    ${runId ? "WHERE r.id = ?" : "ORDER BY r.started_at DESC"} LIMIT 1`).bind(...(runId ? [runId] : []))
    .first<RunRow & { title: string | null; business_id: string | null; business: string | null; undone: number; kept: number }>();
  if (!run) {
    if (runId) throw new DomainError("page_refresh_not_found", 404);
    return { run: null, listed: [] };
  }
  const listed = await env.DB.prepare(`SELECT g.page_id AS pageId, g.business_id AS businessId, b.name AS business, p.title, p.slug, g.result, g.reason
    FROM page_refresh_pages g JOIN business_pages p ON p.id = g.page_id JOIN businesses b ON b.id = g.business_id
    WHERE g.run_id = ? AND g.result IN ('skipped','failed','kept') ORDER BY b.name, p.title LIMIT 500`).bind(run.id).all<Listed>();
  return {
    run: { id: run.id, state: run.state, total: run.total, refreshed: run.refreshed, unchanged: run.unchanged, skipped: run.skipped, failed: run.failed,
      undone: run.undone, kept: run.kept, errorCode: run.error_code, startedBy: run.started_by, startedAt: run.started_at, updatedAt: run.updated_at,
      firstPage: run.title === null ? null : { pageId: run.first_page_id, business: run.business ?? "", title: run.title,
        url: await publicPageUrl(env, run.business_id ?? "", run.first_page_id) } },
    listed: listed.results ?? [],
  };
}

/** The live pages staff can pick the first one from. */
export async function listRefreshablePages(db: D1Database): Promise<Array<{ pageId: string; business: string; title: string; slug: string }>> {
  const rows = await db.prepare(`SELECT p.id AS pageId, b.name AS business, p.title, p.slug ${LIVE_PAGES} ORDER BY b.name COLLATE NOCASE, p.title LIMIT 2000`)
    .all<{ pageId: string; business: string; title: string; slug: string }>();
  return rows.results ?? [];
}

/** A staff decision: the state moves only from where `allowed` says, and only for the newest run. */
async function move(db: D1Database, input: { actorId: string; runId: string }, operation: string, to: RefreshState, allowed: string): Promise<void> {
  const now = new Date().toISOString();
  let results;
  try {
    results = await db.batch([
      db.prepare(`UPDATE page_refresh_runs SET state = ?, error_page_id = NULL, error_code = NULL, updated_at = ? WHERE id = ? AND ${allowed}
        AND NOT EXISTS (SELECT 1 FROM page_refresh_runs newer WHERE newer.started_at > page_refresh_runs.started_at)`).bind(to, now, input.runId),
      audit(db, input.actorId, operation, input.runId, now, "WHERE changes() = 1"),
    ]);
  } catch (error) {
    if (error instanceof Error && error.message.includes("UNIQUE constraint failed")) throw new DomainError("page_refresh_open", 409);
    throw error;
  }
  if (results[0]?.meta.changes !== 1) throw new DomainError("page_refresh_state_conflict", 409);
}

const stillAt = async (db: D1Database, run: RunRow, cursor: string): Promise<boolean> =>
  await db.prepare("SELECT 1 FROM page_refresh_runs WHERE id = ? AND state = ? AND cursor = ?").bind(run.id, run.state, cursor).first() !== null;
const leaseEnd = () => new Date(Date.now() + LEASE_MS).toISOString();
const audit = (db: D1Database, actorId: string, operation: string, runId: string, now: string, where = ""): D1PreparedStatement =>
  db.prepare(`INSERT INTO audit_events (id, actor_id, operation, business_id, entity_type, entity_id, outcome, metadata_json, created_at)
    SELECT ?, ?, ?, NULL, 'page_refresh', ?, 'succeeded', '{}', ? ${where}`).bind(crypto.randomUUID(), actorId, operation, runId, now);
