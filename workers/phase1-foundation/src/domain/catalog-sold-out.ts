// Owns "Sold out today": a branch marks an item it has run out of. Stored outside the catalog draft (catalog_sold_out),
// applied to the catalog wherever the page is built (publication and owner previews) as soldOutUntilUtc on the product.
// It turns itself off at 04:00 branch time on the next business day: the guest page compares soldOutUntilUtc with the
// clock, so no job has to clear it. Also lists the live page's items for the cashier phone. Excludes the republish that
// makes a change live (route) and page rendering.
import type { D1Database } from "@cloudflare/workers-types";
import { BUSINESS_DAY_START_HOUR } from "./cafe-day";
import { DomainError } from "./errors";
import { getEffectiveCatalogPageId } from "./catalog";

/** The business day starts at 04:00 branch time, so an item marked sold out at 1 AM stays sold out for that night only. */
export { BUSINESS_DAY_START_HOUR };

/** Branch-local calendar parts of a moment. */
function localParts(at: number, timezone: string): { year: number; month: number; day: number; hour: number; minute: number; second: number } {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: timezone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
  }).formatToParts(new Date(at)).map((part) => [part.type, Number(part.value)]));
  return { year: parts.year!, month: parts.month!, day: parts.day!, hour: parts.hour!, minute: parts.minute!, second: parts.second! };
}

/** The UTC moment of a branch-local wall time (two passes settle a daylight-saving change). */
export function zonedTime(year: number, month: number, day: number, hour: number, timezone: string, minute = 0): number {
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  let at = wall;
  for (let pass = 0; pass < 2; pass += 1) {
    const local = localParts(at, timezone);
    const offset = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, local.second) - at;
    at = wall - offset;
  }
  return at;
}

/** When an item marked sold out at `now` turns itself off: the next 04:00 in the branch's time zone. */
export function soldOutResetAt(now: Date, timezone: string): string {
  let zone = timezone;
  try { new Intl.DateTimeFormat("en-US", { timeZone: zone }); } catch { zone = "Africa/Cairo"; }
  const local = localParts(now.getTime(), zone);
  // Before 04:00 the night still belongs to the day that started yesterday, so it resets at 04:00 the same date.
  const base = Date.UTC(local.year, local.month - 1, local.day + (local.hour < BUSINESS_DAY_START_HOUR ? 0 : 1));
  const date = new Date(base);
  return new Date(zonedTime(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), BUSINESS_DAY_START_HOUR, zone)).toISOString();
}

/** Marks or clears one item. Returns when it turns itself off, or null once it is orderable again. `liveOnly` (a cashier
 *  phone): only an item on the cashier's list (liveSoldOutList), so one the owner has hidden is refused like a gone one. */
export async function setProductSoldOut(db: D1Database, input: {
  businessId: string; pageId: string; productId: string; soldOut: boolean; now: Date; liveOnly?: boolean;
}): Promise<{ soldOutUntilUtc: string | null }> {
  if (input.liveOnly) {
    const { products } = await liveSoldOutList(db, input.businessId, input.pageId, input.now);
    if (!products.some((item) => item.id === input.productId)) throw new DomainError("catalog_product_not_found", 404);
  }
  const page = await db.prepare("SELECT timezone FROM business_pages WHERE id=? AND business_id=? AND deleted_at IS NULL")
    .bind(input.pageId, input.businessId).first<{ timezone: string | null }>();
  if (!page) throw new DomainError("page_not_found", 404);
  const nowIso = input.now.toISOString();
  if (!input.soldOut) {
    await db.prepare("DELETE FROM catalog_sold_out WHERE page_id=? AND (product_id=? OR until_utc<=?)")
      .bind(input.pageId, input.productId, nowIso).run();
    return { soldOutUntilUtc: null };
  }
  // A linked branch shows its source branch's items; each branch still runs out on its own.
  const catalogPageId = await getEffectiveCatalogPageId(db, input.businessId, input.pageId);
  const product = await db.prepare("SELECT 1 AS found FROM catalog_products WHERE page_id=? AND id=?")
    .bind(catalogPageId, input.productId).first<{ found: number }>();
  if (!product) throw new DomainError("catalog_product_not_found", 404);
  const until = soldOutResetAt(input.now, page.timezone ?? "Africa/Cairo");
  await db.batch([
    // Rows that already turned themselves off are dropped on the way, so the table stays the size of today's list.
    db.prepare("DELETE FROM catalog_sold_out WHERE page_id=? AND until_utc<=?").bind(input.pageId, nowIso),
    db.prepare(`INSERT INTO catalog_sold_out (page_id,product_id,until_utc,updated_at) VALUES (?,?,?,?)
      ON CONFLICT(page_id,product_id) DO UPDATE SET until_utc=excluded.until_utc,updated_at=excluded.updated_at`)
      .bind(input.pageId, input.productId, until, nowIso),
  ]);
  return { soldOutUntilUtc: until };
}

/** "Sell all again": the listed items (and any that already turned themselves off) in one statement. Only the listed
 *  ones, so an item a cashier marked after the list was opened stays sold out. */
export async function clearSoldOut(db: D1Database, input: { businessId: string; pageId: string; productIds: readonly string[]; now: Date }): Promise<void> {
  await db.prepare(`DELETE FROM catalog_sold_out WHERE page_id=? AND (until_utc<=? OR product_id IN (SELECT value FROM json_each(?)))
    AND EXISTS (SELECT 1 FROM business_pages WHERE id=catalog_sold_out.page_id AND business_id=? AND deleted_at IS NULL)`)
    .bind(input.pageId, input.now.toISOString(), JSON.stringify(input.productIds), input.businessId).run();
}

/** The page's items that are sold out at `now`, with when each turns itself off. */
export async function loadSoldOut(db: D1Database, pageId: string, now: Date): Promise<Map<string, string>> {
  const rows = await db.prepare("SELECT product_id, until_utc FROM catalog_sold_out WHERE page_id=? AND until_utc>?")
    .bind(pageId, now.toISOString()).all<{ product_id: string; until_utc: string }>()
    // A database without migration 0028 still publishes; only the switch itself needs the table.
    .catch((error: unknown) => { if (/no such table/i.test(String(error))) return { results: [] }; throw error; });
  return new Map((rows.results ?? []).map((row) => [row.product_id, row.until_utc]));
}

/** Puts soldOutUntilUtc on each sold-out product; other products are returned unchanged. */
export function applySoldOut<T extends { products: Array<{ id: string }> }>(catalog: T, soldOut: ReadonlyMap<string, string>): T {
  if (!soldOut.size) return catalog;
  return { ...catalog, products: catalog.products.map((product) => {
    const until = soldOut.get(product.id);
    return until ? { ...product, soldOutUntilUtc: until } : product;
  }) };
}

/** Loads and applies in one step, for the places that build a page from a catalog. */
export async function withSoldOut<T extends { products: Array<{ id: string }> }>(db: D1Database, pageId: string, catalog: T, now = new Date()): Promise<T> {
  return applySoldOut(catalog, await loadSoldOut(db, pageId, now));
}

type Title = Partial<Record<"en" | "ar", string>>;
export type SoldOutList = { published: boolean; categories: Array<{ id: string; title: Title }>;
  products: Array<{ id: string; title: Title; categoryIds: string[]; soldOutUntilUtc?: string }> };

/** What a cashier marks: the items customers see now (the live publication's catalog, so no unpublished draft), each with
 *  whether it is sold out at `now`. `published` is false for a page that is not published. */
export async function liveSoldOutList(db: D1Database, businessId: string, pageId: string, now: Date): Promise<SoldOutList> {
  const row = await db.prepare(`SELECT json_extract(pp.snapshot_json,'$.catalog.categories') AS categories,
      json_extract(pp.snapshot_json,'$.catalog.products') AS products
    FROM business_pages p JOIN page_publications pp ON pp.id=p.published_publication_id
    WHERE p.id=? AND p.business_id=? AND p.deleted_at IS NULL`)
    .bind(pageId, businessId).first<{ categories: string | null; products: string | null }>();
  if (!row) return { published: false, categories: [], products: [] };
  const categories = JSON.parse(row.categories ?? "[]") as SoldOutList["categories"];
  const products = JSON.parse(row.products ?? "[]") as Array<SoldOutList["products"][number] & { visible?: boolean }>;
  const soldOut = await loadSoldOut(db, pageId, now);
  return { published: true, categories: categories.map(({ id, title }) => ({ id, title })),
    products: products.filter((product) => product.visible !== false).map(({ id, title, categoryIds }) => {
      const until = soldOut.get(id);
      return { id, title, categoryIds: categoryIds ?? [], ...(until ? { soldOutUntilUtc: until } : {}) };
    }) };
}
