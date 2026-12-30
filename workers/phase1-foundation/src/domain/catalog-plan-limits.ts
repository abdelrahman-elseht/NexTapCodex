// Owns the plan's own menu limits (entitlements.ts maxItems, maxItemChoices, maxChoiceAnswers), checked by every menu save
// (catalog.ts saveCatalog) and by a branch copying a menu (branch-catalogs.ts). Technical ceilings: catalog-limits.ts.
import type { D1Database } from "@cloudflare/workers-types";
import type { PlanEntitlements } from "./entitlements";
import { DomainError } from "./errors";

/**
 * The plan's own menu limits (tier 2: 60 items, 3 choices on one item, 20 answers in one choice; a choice is a whole group).
 * Over a limit is refused only when the save grows it, so a café moved to a smaller plan keeps its menu and can still change
 * it; a new item is judged by the limit itself. The stored menu is read only when something is over a limit.
 * pageId: the page whose menu guests see now.
 */
export async function assertPlanMenuLimits(db: D1Database, plan: PlanEntitlements, pageId: string,
  products: ReadonlyArray<{ id: string; options: unknown[] }>): Promise<void> {
  const over = (count: number, limit: number | null): boolean => limit !== null && count > limit;
  if (!over(products.length, plan.maxItems) && !products.some((product) => over(product.options.length, plan.maxItemChoices)
    || product.options.some((group) => over(answersOf(group), plan.maxChoiceAnswers)))) return;
  const rows = (await db.prepare("SELECT id,options_json FROM catalog_products WHERE page_id=?")
    .bind(pageId).all<{ id: string; options_json: string }>()).results ?? [];
  // the tier that has more is always 3: tier 1 has no menu, and tier 3 has no limit of its own below the technical ones
  const refuse = (code: string, limit: number | null) => new DomainError(code, 409, code, { limit, requiredTier: 3 });
  if (over(products.length, plan.maxItems) && products.length > rows.length) throw refuse("plan_item_limit", plan.maxItems);
  const stored = new Map(rows.map((row) => [row.id, JSON.parse(row.options_json) as Array<{ id: string }>]));
  for (const product of products) {
    const before = stored.get(product.id) ?? [];
    if (over(product.options.length, plan.maxItemChoices) && product.options.length > before.length) {
      throw refuse("plan_choice_limit", plan.maxItemChoices);
    }
    for (const group of product.options) {
      const count = answersOf(group);
      if (over(count, plan.maxChoiceAnswers) && count > answersOf(before.find((entry) => entry.id === (group as { id?: unknown }).id))) {
        throw refuse("plan_answer_limit", plan.maxChoiceAnswers);
      }
    }
  }
}

function answersOf(group: unknown): number {
  const values = (group as { values?: unknown } | undefined)?.values;
  return Array.isArray(values) ? values.length : 0;
}
