// Owns reading the things a product-photo batch can be matched to, from what the owner has already SAVED (never from the batch's own
// content): the page's catalog sections and items, its services cards (profile-view `services`: id, title, description), the
// business's branch pages, or nothing for the gallery. Read-only D1 queries; the matching is in product-photos.ts.
import type { MenuMap } from "../bot/item-search";
import { getCatalog } from "../domain/catalog";
import { DomainError } from "../domain/errors";
import type { Env } from "../env";
import type { PhotoCard, PhotoTarget } from "./product-photos";

/** What a catalog target knows about its items beyond their titles: the menu description (`about`) and whether the item already holds a photo in the draft (`taken`). */
export type ItemNotes = ReadonlyMap<string, { about?: string; taken?: boolean }>;
export type LoadedTarget = { kind: "catalog"; menu: MenuMap; categoryId?: string; /** The section's name, when one section is loaded. */ sectionTitle?: string; notes?: ItemNotes } | { kind: "services" | "branches"; cards: PhotoCard[] } | { kind: "gallery" };

const record = (value: unknown): Record<string, unknown> | undefined => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
const text = (value: unknown, max: number) => typeof value === "string" && value.trim() ? value.trim().slice(0, max) : undefined;

/** 404 `category_not_found` for a categoryId the page's catalog does not have, `catalog_not_found` for a page with no catalog. Items of a category are those whose categoryIds name it. */
export async function loadPhotoTarget(db: Env["DB"], scope: { businessId: string; pageId: string }, target: PhotoTarget): Promise<LoadedTarget> {
  if (target.kind === "gallery") return { kind: "gallery" };
  if (target.kind === "catalog") {
    const catalog = await getCatalog(db, scope).catch(() => null);
    if (!catalog) throw new DomainError("catalog_not_found", 404);
    if (target.categoryId && !catalog.categories.some((category) => category.id === target.categoryId)) throw new DomainError("category_not_found", 404);
    const items = catalog.products.filter((product) => !target.categoryId || product.categoryIds.includes(target.categoryId))
      .map((product) => ({ id: product.id, title: product.title as Record<string, string>, priceMinor: product.priceMinor, sectionIds: product.categoryIds }));
    const notes: ItemNotes = new Map(catalog.products.filter((product) => !target.categoryId || product.categoryIds.includes(target.categoryId)).map((product) => {
      const about = text([product.description?.ar, product.description?.en].filter(Boolean).join(" / "), 240);
      return [product.id, { ...(about ? { about } : {}), ...(product.imageAssetId ? { taken: true } : {}) }] as const;
    }));
    const section = target.categoryId ? catalog.categories.find((category) => category.id === target.categoryId) : undefined;
    const sectionTitle = (section?.title as Record<string, string> | undefined)?.en ?? (section?.title as Record<string, string> | undefined)?.ar;
    return { kind: "catalog", notes, ...(sectionTitle ? { sectionTitle } : {}), menu: { items, sections: target.categoryId ? [] : catalog.categories.map((category) => ({ id: category.id, title: category.title as Record<string, string> })) },
      ...(target.categoryId ? { categoryId: target.categoryId } : {}) };
  }
  if (target.kind === "services") {
    const row = await db.prepare(`SELECT s.content_json AS content FROM business_pages p JOIN page_sections s ON s.page_id=p.id AND s.section_kind='profile-view'
      WHERE p.id=? AND p.business_id=? AND p.deleted_at IS NULL`).bind(scope.pageId, scope.businessId).first<{ content: string | null }>();
    if (!row) throw new DomainError("page_not_found", 404);
    let services: unknown[] = [];
    try { const list = (JSON.parse(row.content ?? "{}") as { services?: unknown }).services; services = Array.isArray(list) ? list : []; } catch { services = []; }
    return { kind: "services", cards: services.flatMap((entry): PhotoCard[] => {
      const card = record(entry), id = text(card?.id, 100), title = text(card?.title, 200);
      return id && title ? [{ id, title, ...(text(card?.description, 300) ? { description: text(card?.description, 300)! } : {}) }] : [];
    }).slice(0, 40) };
  }
  const { results } = await db.prepare(`SELECT id, title FROM business_pages WHERE business_id=? AND page_kind='branch' AND deleted_at IS NULL AND archived_at IS NULL ORDER BY created_at LIMIT 40`)
    .bind(scope.businessId).all<{ id: string; title: string }>();
  return { kind: "branches", cards: results.map((row) => ({ id: row.id, title: row.title })) };
}
