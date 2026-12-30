// Owns menu times in the menu's own tables (migration 0063): reading the stored columns, what a menu save writes to them, who may change
// them, and the sections a business's menus serve only at set times, which staff read before a move below tier 3. Excludes the rule and the
// shapes (menu-times.ts) and the save itself (catalog.ts).
import type { D1Database } from "@cloudflare/workers-types";
import { requireBusinessProFeature, requireFeature } from "./entitlements";
import { savedMenuTimes, type MenuTime } from "./menu-times";

type Sent = { id: string; times?: string[] | null | undefined };
type Row = { id: string; times_json?: string | null };

/** A stored list, or undefined when the column is empty or unreadable (the menu then reads as all day). */
function list<T>(json: string | null | undefined): T[] | undefined {
  try { const value: unknown = json ? JSON.parse(json) : undefined; return Array.isArray(value) ? value as T[] : undefined; } catch { return undefined; }
}
/** `{ times }` of a section's or an item's row, or nothing. */
export const timesOf = (row: { times_json?: string | null }): { times?: string[] } => { const times = list<string>(row.times_json); return times ? { times } : {}; };
/** `{ menuTimes }` of a page_catalogs row, or nothing. */
export const menuTimesOf = (row: { menu_times_json?: string | null } | null | undefined): { menuTimes?: MenuTime[] } => { const menuTimes = list<MenuTime>(row?.menu_times_json); return menuTimes?.length ? { menuTimes } : {}; };

/** The columns a menu save writes: null clears one. */
export interface MenuTimesToSave { menuTimes: string | null; category(id: string): string | null; product(id: string): string | null }

/**
 * What this save writes for menu times. `stored`: page_catalogs.menu_times_json as just read. A menu without times whose save names none reads
 * nothing more. Changing them needs tier 3, and Pro too when the owner does it; NexTap's staff (`staff`) need only the tier.
 */
export async function menuTimesToSave(db: D1Database, input: { businessId: string; pageId: string; planTier: string; staff?: boolean | undefined; menuTimes?: MenuTime[] | undefined;
  categories: readonly Sent[]; products: readonly Sent[] }, stored: string | null | undefined): Promise<MenuTimesToSave> {
  const menuTimes = list<MenuTime>(stored) ?? [];
  if (!menuTimes.length && !input.menuTimes?.length && ![...input.categories, ...input.products].some((record) => record.times)) return { menuTimes: null, category: () => null, product: () => null };
  const [categories, products] = await db.batch<Row>(["catalog_categories", "catalog_products"].map((table) => db.prepare(`SELECT id,times_json FROM ${table} WHERE page_id=?`).bind(input.pageId)));
  const rows = (result: { results?: Row[] } | undefined) => (result?.results ?? []).map((row) => ({ id: row.id, ...timesOf(row) }));
  const saved = savedMenuTimes({ menuTimes, categories: rows(categories), products: rows(products) }, input);
  if (saved.changed) {
    if (input.staff) requireFeature(input.planTier, "menuTimes");
    else await requireBusinessProFeature(db, input.businessId, "menuTimesEdit");
  }
  const json = (times: string[] | undefined) => times ? JSON.stringify(times) : null;
  return { menuTimes: saved.menuTimes.length ? JSON.stringify(saved.menuTimes) : null, category: (id) => json(saved.categories.get(id)), product: (id) => json(saved.products.get(id)) };
}

/** The sections of the business's saved menus that follow a time: on a plan below tier 3 guests see them all day. */
export async function timedSections(db: D1Database, businessId: string): Promise<Array<{ page: string; title: { en?: string; ar?: string } }>> {
  const rows = await db.prepare(`SELECT p.title AS page,c.title_json AS title FROM catalog_categories c JOIN business_pages p ON p.id=c.page_id
    WHERE p.business_id=? AND p.deleted_at IS NULL AND c.times_json IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM branch_catalog_links l WHERE l.page_id=p.id) ORDER BY p.id,c.position LIMIT 100`).bind(businessId).all<{ page: string; title: string }>();
  return (rows.results ?? []).map((row) => ({ page: row.page, title: JSON.parse(row.title) as { en?: string; ar?: string } }));
}
