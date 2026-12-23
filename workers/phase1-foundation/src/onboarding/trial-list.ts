// Owns the staff onboarding trial's list and clean-up (trial.ts): the newest throwaway businesses whose name starts with "AI trial" with
// their public links, and archiving one with the domain's own reversible archive. Only a business with that name prefix can be
// archived here; nothing is ever deleted. Excludes creating a trial (trial.ts) and the page's HTML (routes/staff-ai-check-trial.ts).
import type { Env } from "../env";
import { DomainError } from "../domain/errors";
import { publicPageUrl } from "../domain/public-page-url";
import { refreshBusinessStaticPages } from "../domain/public-static-host";
import { setBusinessArchived } from "../domain/staff-lifecycle";
import { TRIAL_PREFIX } from "./trial";

export const TRIAL_LIST_LIMIT = 20;
export interface TrialListItem { businessId: string; name: string; archived: boolean; createdAt: string; url: string | null }

export async function listTrials(env: Env): Promise<TrialListItem[]> {
  const rows = await env.DB.prepare(`SELECT b.id AS businessId, b.name, b.archived_at AS archivedAt, b.created_at AS createdAt,
      (SELECT p.id FROM business_pages p WHERE p.business_id = b.id AND p.page_kind = 'main' AND p.deleted_at IS NULL LIMIT 1) AS pageId
    FROM businesses b WHERE substr(b.name, 1, ?) = ? AND b.status != 'deleted' ORDER BY b.created_at DESC, b.id DESC LIMIT ?`)
    .bind(TRIAL_PREFIX.length, TRIAL_PREFIX, TRIAL_LIST_LIMIT).all<{ businessId: string; name: string; archivedAt: string | null; createdAt: string; pageId: string | null }>();
  return Promise.all((rows.results ?? []).map(async (row) => ({ businessId: row.businessId, name: row.name, archived: row.archivedAt !== null, createdAt: row.createdAt,
    url: row.pageId ? await publicPageUrl(env, row.businessId, row.pageId) : null })));
}

/** Archives one active trial business (its pages go unavailable and the static copies follow). 404 for any business that is not a trial. */
export async function archiveTrial(env: Env, input: { businessId: string; actorId: string }): Promise<void> {
  const row = await env.DB.prepare("SELECT revision FROM businesses WHERE id = ? AND substr(name, 1, ?) = ? AND status = 'active' AND archived_at IS NULL")
    .bind(input.businessId, TRIAL_PREFIX.length, TRIAL_PREFIX).first<{ revision: number }>();
  if (!row) throw new DomainError("trial_not_found", 404);
  await setBusinessArchived(env.DB, { businessId: input.businessId, actorId: input.actorId, archive: true, expectedRevision: row.revision, reason: "AI trial clean-up" });
  await refreshBusinessStaticPages(env, input.businessId);
}
