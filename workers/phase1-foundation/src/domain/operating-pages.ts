// Owns which pages run in-store operations such as the guest pager; excludes delivery, subscriptions and UI.
// The rule: every branch page runs them; the main page runs them only while the business has no live branches,
// so a single-location business uses its main page and a business with branches uses each branch.
import type { D1Database } from "@cloudflare/workers-types";

/** SQL condition, true when the business_pages row aliased `alias` runs in-store operations. */
export function operatingPageCondition(alias: string): string {
  return `(${alias}.page_kind='branch' OR (${alias}.page_kind='main' AND NOT EXISTS (
    SELECT 1 FROM business_pages operating_branch WHERE operating_branch.business_id=${alias}.business_id
      AND operating_branch.page_kind='branch' AND operating_branch.deleted_at IS NULL AND operating_branch.archived_at IS NULL)))`;
}

/** The business's plan tier when this page is live and runs in-store operations; null when it does not. */
export const operatingPagePlan = (db: D1Database, scope: { businessId: string; pageId: string }) => db.prepare(`SELECT b.plan_tier AS planTier FROM business_pages p JOIN businesses b ON b.id=p.business_id
    WHERE p.id=? AND p.business_id=? AND ${operatingPageCondition("p")} AND p.deleted_at IS NULL AND p.archived_at IS NULL`)
  .bind(scope.pageId, scope.businessId).first<{ planTier: string | null }>();
