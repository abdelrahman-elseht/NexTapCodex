// Owns branch catalog independence and sharing transitions; excludes catalog publication and media copying.
import type { D1Database } from "@cloudflare/workers-types";
import { getCatalog, getEffectiveCatalogPageId, type Catalog } from "./catalog";
import { assertPlanMenuLimits } from "./catalog-plan-limits";
import { DomainError } from "./errors";
import { getBusinessEntitlements } from "./entitlements";

export type BranchCatalogMode = "blank" | "copy" | "link" | "unlink";

export async function configureBranchCatalog(db: D1Database, input: {
  businessId: string; pageId: string; actorId: string; expectedRevision: number; mode: BranchCatalogMode;
  sourcePageId?: string; updatedAt: string;
}): Promise<{ revision: number; mode: "blank" | "linked" | "independent"; sourcePageId?: string }> {
  const entitlement = await getBusinessEntitlements(db, input.businessId);
  if (!entitlement.catalog) throw new DomainError("catalog_not_entitled", 403);
  const target = await db.prepare(`SELECT p.page_kind AS kind,p.parent_page_id AS parentId,c.revision
    FROM business_pages p JOIN page_catalogs c ON c.page_id=p.id
    WHERE p.id=? AND p.business_id=? AND p.deleted_at IS NULL`)
    .bind(input.pageId, input.businessId).first<{ kind: string; parentId: string | null; revision: number }>();
  if (!target) throw new DomainError("page_not_found", 404);
  if (target.kind !== "branch" || !target.parentId) throw new DomainError("branch_catalog_requires_branch", 400);
  if (target.revision !== input.expectedRevision) throw new DomainError("revision_conflict", 409);
  const currentSource = await getEffectiveCatalogPageId(db, input.businessId, input.pageId);
  if (input.mode === "link") {
    const sourcePageId = input.sourcePageId;
    if (!sourcePageId || sourcePageId === input.pageId) throw new DomainError("invalid_catalog_source", 400);
    const source = await db.prepare(`SELECT p.page_kind AS kind,c.page_id AS catalogId FROM business_pages p
      LEFT JOIN page_catalogs c ON c.page_id=p.id
      WHERE p.id=? AND p.business_id=? AND p.deleted_at IS NULL`)
      .bind(sourcePageId, input.businessId).first<{ kind: string; catalogId: string | null }>();
    if (!source || (source.kind !== "main" && source.kind !== "branch")) throw new DomainError("catalog_source_not_found", 404);
    const nested = await db.prepare("SELECT 1 AS found FROM branch_catalog_links WHERE page_id=?")
      .bind(sourcePageId).first<{ found: number }>();
    if (nested) throw new DomainError("catalog_link_chain_not_allowed", 409);
    if (!source.catalogId) throw new DomainError("catalog_source_missing", 404);
    const result = await db.batch([
      db.prepare("UPDATE page_catalogs SET revision=revision+1,updated_at=? WHERE page_id=? AND revision=?")
        .bind(input.updatedAt, input.pageId, input.expectedRevision),
      db.prepare(`INSERT INTO branch_catalog_links(page_id,source_page_id,linked_at)
        SELECT ?,?,? WHERE changes()=1
        ON CONFLICT(page_id) DO UPDATE SET source_page_id=excluded.source_page_id,linked_at=excluded.linked_at`)
        .bind(input.pageId, sourcePageId, input.updatedAt),
      db.prepare(`INSERT INTO audit_events(id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
        SELECT ?,?,'catalog.branch.link',?,'page',?,'succeeded',?,? WHERE EXISTS
          (SELECT 1 FROM branch_catalog_links WHERE page_id=? AND source_page_id=?)`)
        .bind(crypto.randomUUID(), input.actorId, input.businessId, input.pageId,
          JSON.stringify({ sourcePageId }), input.updatedAt, input.pageId, sourcePageId),
    ]);
    if (result.some((item) => !item.success) || result[0]?.meta.changes !== 1 || result[1]?.meta.changes !== 1 || result[2]?.meta.changes !== 1) {
      throw new DomainError("revision_conflict", 409);
    }
    return { revision: input.expectedRevision + 1, mode: "linked", sourcePageId };
  }

  let data: Catalog["products"] = [];
  let categories: Catalog["categories"] = [];
  let menuTimes: Catalog["menuTimes"];
  if (input.mode === "copy" || input.mode === "unlink") {
    const sourcePageId = input.mode === "copy" ? input.sourcePageId : currentSource;
    if (!sourcePageId || sourcePageId === input.pageId) throw new DomainError("invalid_catalog_source", 400);
    const sourceOwner = await db.prepare(`SELECT 1 AS found FROM business_pages
      WHERE id=? AND business_id=? AND deleted_at IS NULL`).bind(sourcePageId, input.businessId).first<{ found: number }>();
    if (!sourceOwner) throw new DomainError("catalog_source_not_found", 404);
    const sourceCatalog = await getCatalog(db, { businessId: input.businessId, pageId: sourcePageId });
    if (!sourceCatalog) throw new DomainError("catalog_source_missing", 404);
    // the ids of times belong to one menu, so a copy keeps them as they are
    menuTimes = sourceCatalog.menuTimes;
    const categoryIds = new Map(sourceCatalog.categories.map((category) => [category.id, crypto.randomUUID()]));
    categories = sourceCatalog.categories.map((category) => ({ ...category, id: categoryIds.get(category.id)! }));
    data = sourceCatalog.products.map((product) => ({ ...product, id: crypto.randomUUID(),
      categoryIds: product.categoryIds.map((categoryId) => categoryIds.get(categoryId)!), imageAssetId: null }));
    // A copy writes a menu without saveCatalog. Unlink is not checked: guests already see that menu.
    if (input.mode === "copy") await assertPlanMenuLimits(db, entitlement, currentSource, data);
  }
  const next = input.expectedRevision + 1;
  const statements = [
    db.prepare("UPDATE page_catalogs SET revision=?,updated_at=?,menu_times_json=? WHERE page_id=? AND revision=?")
      .bind(next, input.updatedAt, menuTimes ? JSON.stringify(menuTimes) : null, input.pageId, input.expectedRevision),
    db.prepare(`INSERT INTO page_catalogs(page_id,revision,updated_at)
      SELECT page_id,revision,updated_at FROM page_catalogs WHERE page_id=? AND changes()=0`).bind(input.pageId),
    db.prepare("DELETE FROM branch_catalog_links WHERE page_id=? AND EXISTS (SELECT 1 FROM page_catalogs WHERE page_id=? AND revision=?)")
      .bind(input.pageId, input.pageId, next),
    db.prepare("DELETE FROM catalog_products WHERE page_id=? AND EXISTS (SELECT 1 FROM page_catalogs WHERE page_id=? AND revision=?)")
      .bind(input.pageId, input.pageId, next),
    db.prepare("DELETE FROM catalog_categories WHERE page_id=? AND EXISTS (SELECT 1 FROM page_catalogs WHERE page_id=? AND revision=?)")
      .bind(input.pageId, input.pageId, next),
    db.prepare("DELETE FROM page_media_references WHERE page_id=? AND reference_key LIKE 'catalog:%' AND EXISTS (SELECT 1 FROM page_catalogs WHERE page_id=? AND revision=?)")
      .bind(input.pageId, input.pageId, next),
    ...categories.map((category, position) => db.prepare(`INSERT INTO catalog_categories(id,page_id,title_json,position,times_json)
      SELECT ?,?,?,?,? WHERE EXISTS (SELECT 1 FROM page_catalogs WHERE page_id=? AND revision=?)`)
      .bind(category.id, input.pageId, JSON.stringify(category.title), position, category.times ? JSON.stringify(category.times) : null, input.pageId, next)),
    ...data.map((product, position) => db.prepare(`INSERT INTO catalog_products
      (id,page_id,product_code,title_json,options_json,price_minor,visible,price_visible,position,status_labels_json,image_asset_id,custom_fields_json,times_json)
      SELECT ?,?,?,?,?,?,?,?,?,?,NULL,?,? WHERE EXISTS (SELECT 1 FROM page_catalogs WHERE page_id=? AND revision=?)`)
      .bind(product.id, input.pageId, product.productCode, JSON.stringify(product.title), JSON.stringify(product.options),
        product.priceMinor, Number(product.visible), Number(product.priceVisible), position, JSON.stringify(product.statusLabels),
        JSON.stringify(product.customFields ?? {}), product.times ? JSON.stringify(product.times) : null, input.pageId, next)),
    ...data.flatMap((product) => product.categoryIds.map((categoryId, categoryPosition) => db.prepare(`INSERT INTO catalog_product_categories(product_id,category_id,page_id,position)
      SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM page_catalogs WHERE page_id=? AND revision=?)`)
      .bind(product.id, categoryId, input.pageId, categoryPosition, input.pageId, next))),
    db.prepare(`INSERT INTO audit_events(id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      SELECT ?,?,?,?,?,?,'succeeded',?,? WHERE EXISTS (SELECT 1 FROM page_catalogs
        WHERE page_id=? AND revision=? AND EXISTS (SELECT 1 FROM business_pages WHERE id=? AND business_id=?))`)
      .bind(crypto.randomUUID(), input.actorId, `catalog.branch.${input.mode}`, input.businessId, "page", input.pageId,
        JSON.stringify({ sourcePageId: input.mode === "copy" ? input.sourcePageId ?? null : null }), input.updatedAt,
        input.pageId, next, input.pageId, input.businessId),
  ];
  const result = await db.batch(statements);
  if (result.some((item) => !item.success) || result[0]?.meta.changes !== 1 || result.at(-1)?.meta.changes !== 1) {
    throw new DomainError("revision_conflict", 409);
  }
  return { revision: next, mode: input.mode === "blank" ? "blank" : "independent" };
}
