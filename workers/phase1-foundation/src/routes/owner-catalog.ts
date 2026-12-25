// Owns owner catalog editing/publication and URL-change request routes; excludes staff and public routes.
import { Hono } from "hono";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { configureBranchCatalog } from "../domain/branch-catalogs";
import { mediaContentTypes } from "../domain/publication-media";
import { publishCatalogArtifact, rollbackCatalogArtifact } from "../domain/catalog-publication";
import { getCatalog, getDraftCatalogPreview, saveCatalog, saveCatalogCustomField, saveCatalogOptionGroup, type CatalogProductInput } from "../domain/catalog";
import { getBusinessEntitlements } from "../domain/entitlements";
import { CATALOG_PRODUCT_LIMIT } from "../domain/catalog-limits";
import { assertCatalogProductCount } from "../domain/catalog-validation";
import { applyOfferEffectsToCatalog, loadLiveOfferEffects } from "../domain/schedule-effects";
import { loadSoldOut, applySoldOut, setProductSoldOut, withSoldOut } from "../domain/catalog-sold-out";
import { republishLivePage } from "../domain/schedule-republish";
import { publicPageUrl } from "../domain/public-page-url";
import { assertSlugRequestable, normalizeSlug } from "../domain/pages";
import { DomainError } from "../domain/errors";
import { addCatalogItem, editCatalogItem, type CatalogItemChange } from "../domain/catalog-item-edit";
import { missingLanguageCount } from "../domain/localized-text";
import { authorizeOwnerPreview, authorizeOwnerRoute, identifier, input, mediaAssetId, namedRefusal, revision, type OwnerContext } from "./owner-route-helpers";

type App = { Bindings: Env; Variables: AppVariables };
const owner = "/owner/businesses/:businessId/pages/:pageId";
const router = new Hono<App>();

/** Each product and category carries the stored type of its photo; the editor needs it to show the photo before the photo library list loads. */
async function withImageContentTypes<T extends { imageAssetId?: string | null }>(db: Env["DB"], businessId: string, products: T[]) {
  const ids = [...new Set(products.map((product) => product.imageAssetId).filter((id): id is string => Boolean(id)))];
  const types = await mediaContentTypes(db, businessId, ids);
  return products.map((product) => (product.imageAssetId && types.has(product.imageAssetId)
    ? { ...product, imageContentType: types.get(product.imageAssetId) } : product));
}

async function requireCatalogEntitlement(context: OwnerContext) {
  const entitlements = await getBusinessEntitlements(context.env.DB, context.req.param("businessId") ?? "");
  if (entitlements.catalog) return entitlements; else throw new DomainError("catalog_not_entitled", 403);
}

router.post(owner + "/slug-change-requests", async (context) => {
  const denied = await authorizeOwnerRoute(context, "page:edit");
  if (denied) return denied;
  const body = await input(context, z.object({ proposedSlug: z.string().min(1).max(200), reason: z.string().trim().min(1).max(500) }).strict());
  const proposedSlug = normalizeSlug(body.proposedSlug);
  await assertSlugRequestable(context.env.DB, proposedSlug);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const pageId = context.req.param("pageId") ?? "";
  const businessId = context.req.param("businessId") ?? "";
  const actorId = context.get("ownerActor")!.identityId;
  const writes = await context.env.DB.batch([
    context.env.DB.prepare(`INSERT INTO slug_change_requests (id,page_id,business_id,requester_id,proposed_slug,reason,created_at)
      SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM business_pages WHERE id=? AND business_id=? AND deleted_at IS NULL)`)
      .bind(id, pageId, businessId, actorId, proposedSlug, body.reason, now, pageId, businessId),
    context.env.DB.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      SELECT ?,?,'page.slug.request',?,'page',?,'succeeded',?,? WHERE EXISTS (SELECT 1 FROM business_pages WHERE id=? AND business_id=?)`)
      .bind(crypto.randomUUID(), actorId, businessId, pageId, JSON.stringify({ requestId: id }), now, pageId, businessId),
  ]);
  if (writes.some((write) => !write.success) || writes.some((write) => write.meta.changes !== 1)) throw new DomainError("slug_request_failed", 409);
  return context.json({ id, status: "pending" }, 201);
});

router.get(owner + "/slug-change-requests", async (context) => {
  const denied = await authorizeOwnerRoute(context, "page:read");
  if (denied) return denied;
  const rows = await context.env.DB.prepare(`SELECT id,page_id AS pageId,requester_id AS requesterId,proposed_slug AS proposedSlug,
    reason,status,decision_reason AS decisionReason,created_at AS createdAt,decided_at AS decidedAt
    FROM slug_change_requests WHERE business_id=? AND page_id=? ORDER BY created_at DESC`)
    .bind(context.req.param("businessId"), context.req.param("pageId")).all();
  return context.json({ requests: rows.results ?? [] });
});

/** Menu items guests can see, and categories, with no name in each language, for the owner's guest-language choice (none without a menu).
 * Read-only and read by the page editor, so it takes the editor's page-read check, as /preview/catalog.json does. */
router.get(owner + "/catalog/language-gaps", async (context) => {
  const denied = await authorizeOwnerPreview(context);
  if (denied) return denied;
  const none = { products: { en: 0, ar: 0 }, categories: { en: 0, ar: 0 } };
  const businessId = context.req.param("businessId") ?? "";
  if (!(await getBusinessEntitlements(context.env.DB, businessId)).catalog) return context.json(none);
  const catalog = await getCatalog(context.env.DB, { businessId, pageId: context.req.param("pageId") ?? "" }).catch((error: unknown) => {
    if (error instanceof DomainError) return null;
    throw error;
  });
  if (!catalog) return context.json(none);
  const count = (items: ReadonlyArray<{ title: Record<string, string> }>) => ({ en: missingLanguageCount(items, "en"), ar: missingLanguageCount(items, "ar") });
  return context.json({ products: count(catalog.products.filter((product) => product.visible)), categories: count(catalog.categories) });
});

router.put(owner + "/catalog/option-groups/:optionGroupId", async (context) => {
  const denied = await authorizeOwnerRoute(context, "catalog:taxonomy_edit");
  if (denied) return denied;
  await requireCatalogEntitlement(context);
  const body = await input(context, z.object({ name: z.string().trim().min(1).max(100),
    options: z.array(z.object({ value: identifier, label: z.object({ en: z.string().max(200), ar: z.string().max(200) }).strict() })).min(1).max(100),
  }).strict());
  await saveCatalogOptionGroup(context.env.DB, { businessId: context.req.param("businessId") ?? "",
    id: context.req.param("optionGroupId") ?? "", ...body });
  return context.body(null, 204);
});

router.put(owner + "/catalog/custom-fields/:fieldId", async (context) => {
  const denied = await authorizeOwnerRoute(context, "catalog:taxonomy_edit");
  if (denied) return denied;
  await requireCatalogEntitlement(context);
  const body = await input(context, z.object({ fieldKey: z.string(), label: z.object({ en: z.string().max(100), ar: z.string().max(100) }).strict(),
    valueType: z.enum(["text", "number", "boolean", "select", "multi_select"]), optionGroupId: identifier.optional(), required: z.boolean(),
  }).strict());
  await saveCatalogCustomField(context.env.DB, { businessId: context.req.param("businessId") ?? "",
    id: context.req.param("fieldId") ?? "", fieldKey: body.fieldKey, label: body.label, valueType: body.valueType,
    ...(body.optionGroupId ? { optionGroupId: body.optionGroupId } : {}), required: body.required });
  return context.body(null, 204);
});

router.get(owner + "/catalog/definitions", async (context) => {
  const denied = await authorizeOwnerRoute(context, "catalog:taxonomy_edit");
  if (denied) return denied;
  await requireCatalogEntitlement(context);
  const businessId = context.req.param("businessId") ?? "";
  const [groups, fields] = await Promise.all([
    context.env.DB.prepare(`SELECT id,name,options_json AS options FROM catalog_option_groups WHERE business_id=? ORDER BY name,id`)
      .bind(businessId).all<{ id: string; name: string; options: string }>(),
    context.env.DB.prepare(`SELECT id,field_key AS fieldKey,label_json AS label,value_type AS valueType,
      option_group_id AS optionGroupId,required FROM catalog_custom_fields WHERE business_id=? ORDER BY field_key,id`)
      .bind(businessId).all<{ id: string; fieldKey: string; label: string; valueType: string; optionGroupId: string | null; required: number }>(),
  ]);
  return context.json({ optionGroups: (groups.results ?? []).map((row) => ({ id: row.id, name: row.name, options: JSON.parse(row.options) })),
    customFields: (fields.results ?? []).map((row) => ({ ...row, label: JSON.parse(row.label), required: row.required === 1 })) });
});

router.get(owner + "/catalog", async (context) => {
  const denied = await authorizeOwnerRoute(context, "catalog:products_edit");
  if (denied) return denied;
  await requireCatalogEntitlement(context);
  const catalog = await getCatalog(context.env.DB, { businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "" });
  if (!catalog) return context.notFound();
  // soldOutUntilUtc on items sold out today, so the owner's switches show their state; PUT /catalog ignores it.
  const live = applySoldOut(catalog, await loadSoldOut(context.env.DB, context.req.param("pageId") ?? "", new Date()));
  const businessId = context.req.param("businessId") ?? "";
  return context.json({ ...live, categories: await withImageContentTypes(context.env.DB, businessId, live.categories),
    products: await withImageContentTypes(context.env.DB, businessId, live.products) });
});

/** Draft catalog for the owner page editor's catalog panel; same JSON shape as the published artifact, read-only. */
router.get(owner + "/preview/catalog.json", async (context) => {
  const denied = await authorizeOwnerPreview(context);
  if (denied) return denied;
  const businessId = context.req.param("businessId") ?? "";
  const pageId = context.req.param("pageId") ?? "";
  const draft = await getDraftCatalogPreview(context.env.DB, { businessId, pageId });
  if (!draft) return context.json({ error: "not_found" }, 404);
  // Live offers show here as they do on the public page; the draft itself has no offers.
  const preview = await withSoldOut(context.env.DB, pageId, applyOfferEffectsToCatalog(draft, await loadLiveOfferEffects(context.env.DB, pageId)));
  // The editor loads draft photos from /preview/media/<id>.<ext>, so each product carries the stored type that sets the extension.
  const products = await withImageContentTypes(context.env.DB, businessId, preview.products);
  const categories = await withImageContentTypes(context.env.DB, businessId, preview.categories);
  return context.json({ ...preview, categories, products }, 200, { "cache-control": "private, no-store" });
});

router.put(owner + "/catalog", async (context) => {
  const denied = await authorizeOwnerRoute(context, "catalog:products_edit");
  if (denied) return denied;
  await requireCatalogEntitlement(context);
  const raw: unknown = await context.req.json(); // Hono keeps the body, so input() below reads it again
  const rawProducts = raw && typeof raw === "object" ? (raw as { products?: unknown }).products : undefined;
  if (Array.isArray(rawProducts)) assertCatalogProductCount(rawProducts.length);
  const body = await input(context, z.object({ expectedRevision: revision,
    categories: z.array(z.object({ id: identifier, title: z.record(z.string(), z.string().max(200)), imageAssetId: mediaAssetId.nullable().optional() })).max(100).optional(),
    products: z.array(z.object({ id: identifier, productCode: identifier, title: z.record(z.string(), z.string().max(200)),
      // Either language may be absent: the page language is filled, the other is optional.
      description: z.partialRecord(z.enum(["en", "ar"]), z.string().max(2000)).optional(),
      details: z.unknown().optional(),
      options: z.array(z.unknown()).max(100), priceMinor: z.number().int().nonnegative().nullable(), visible: z.boolean(), priceVisible: z.boolean(),
      statusLabels: z.record(z.string(), z.string().max(100)).optional(), imageAssetId: mediaAssetId.nullable().optional(),
      categoryIds: z.array(identifier).max(100).optional(), customFields: z.record(z.string(), z.unknown()).optional(),
    })).max(CATALOG_PRODUCT_LIMIT),
  }).strict());
  const result = await saveCatalog(context.env.DB, { expectedRevision: body.expectedRevision,
    ...(body.categories === undefined ? {} : { categories: body.categories.map(({ imageAssetId, ...category }) => ({ ...category, ...(imageAssetId ? { imageAssetId } : {}) })) }),
    products: body.products.map(({ statusLabels, imageAssetId, categoryIds, customFields, description, details, ...product }) => ({ ...product,
      ...(description ? { description } : {}),
      ...(details !== undefined ? { details: details as NonNullable<CatalogProductInput["details"]> } : {}),
      ...(statusLabels ? { statusLabels } : {}), ...(imageAssetId !== undefined ? { imageAssetId } : {}),
      ...(categoryIds ? { categoryIds } : {}), ...(customFields ? { customFields } : {}),
    })), businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "", updatedAt: new Date().toISOString() });
  return context.json(result);
});

const itemText = z.object({ en: z.string().max(200).optional(), ar: z.string().max(200).optional() }).strict();
const itemChange = z.discriminatedUnion("field", [
  z.object({ field: z.literal("price"), priceMinor: z.number().int().nonnegative() }).strict(),
  z.object({ field: z.literal("option_price"), groupIndex: z.number().int().min(0).max(99), valueIndex: z.number().int().min(0).max(99),
    priceMinor: z.number().int().nonnegative() }).strict(),
  z.object({ field: z.literal("visible"), visible: z.boolean() }).strict(),
  z.object({ field: z.literal("title"), title: itemText }).strict(),
  z.object({ field: z.literal("description"), description: z.object({ en: z.string().max(2000).optional(), ar: z.string().max(2000).optional() }).strict() }).strict(),
]);

/** One item's price, a choice's price, shown or hidden, name or description, without sending the whole menu. Saves the
 *  draft only; the owner publishes as before. */
router.patch(owner + "/catalog/products/:productId", async (context) => {
  const denied = await authorizeOwnerRoute(context, "catalog:products_edit");
  if (denied) return denied;
  await requireCatalogEntitlement(context);
  const body = await input(context, z.object({ expectedRevision: revision, changes: z.array(itemChange).min(1).max(10) }).strict());
  const result = await editCatalogItem(context.env.DB, { businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "",
    productId: context.req.param("productId") ?? "", changes: body.changes as CatalogItemChange[], expectedRevision: body.expectedRevision,
    actorId: context.get("ownerActor")!.identityId, source: "owner_app", now: new Date() });
  return context.json({ revision: result.catalog.revision, publishedRevision: result.catalog.publishedRevision,
    product: result.catalog.products.find((product) => product.id === result.productId) });
});

/** One new item at the end of the menu (and of a category), saved to the draft. */
router.post(owner + "/catalog/products", async (context) => {
  const denied = await authorizeOwnerRoute(context, "catalog:products_edit");
  if (denied) return denied;
  await requireCatalogEntitlement(context);
  const body = await input(context, z.object({ expectedRevision: revision, title: itemText,
    description: z.object({ en: z.string().max(2000).optional(), ar: z.string().max(2000).optional() }).strict().optional(),
    priceMinor: z.number().int().nonnegative().nullable(), categoryId: identifier.optional() }).strict());
  const { expectedRevision, ...item } = body;
  const result = await addCatalogItem(context.env.DB, { businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "",
    item: { title: item.title, priceMinor: item.priceMinor, ...(item.description ? { description: item.description } : {}),
      ...(item.categoryId ? { categoryId: item.categoryId } : {}) },
    expectedRevision, actorId: context.get("ownerActor")!.identityId, source: "owner_app", now: new Date() });
  return context.json({ revision: result.catalog.revision, publishedRevision: result.catalog.publishedRevision,
    product: result.catalog.products.find((product) => product.id === result.productId) }, 201);
});

/** "Sold out today" for one item: live at once (the live page is republished) and off again at 04:00 branch time. It is not
 *  part of the catalog draft, so unpublished menu edits stay unpublished. A failed republish keeps the change; the page
 *  shows it on its next publish, and the answer says so (publishError). */
router.put(owner + "/catalog/products/:productId/sold-out", async (context) => {
  const denied = await authorizeOwnerRoute(context, "catalog:products_edit");
  if (denied) return denied;
  await requireCatalogEntitlement(context);
  const pagePublishDenied = await authorizeOwnerRoute(context, "page:publish", "page-publish");
  if (pagePublishDenied) return namedRefusal(context, pagePublishDenied, "needs_publish_sold_out");
  const body = await input(context, z.object({ soldOut: z.boolean(), idempotencyKey: identifier }).strict());
  const businessId = context.req.param("businessId") ?? "";
  const pageId = context.req.param("pageId") ?? "";
  const result = await setProductSoldOut(context.env.DB, { businessId, pageId, productId: context.req.param("productId") ?? "",
    soldOut: body.soldOut, now: new Date() });
  try {
    const publication = await republishLivePage(context.env, { businessId, pageId, actorId: context.get("ownerActor")!.identityId,
      idempotencyKey: body.idempotencyKey }, "sold-out-republish");
    return context.json({ ...result, live: publication !== null });
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    return context.json({ ...result, live: false, publishError: error.code });
  }
});

router.put(owner + "/catalog/branch-mode", async (context) => {
  const denied = await authorizeOwnerRoute(context, "catalog:products_edit");
  if (denied) return denied;
  await requireCatalogEntitlement(context);
  const body = await input(context, z.object({ expectedRevision: revision, mode: z.enum(["blank", "copy", "link", "unlink"]),
    sourcePageId: identifier.optional() }).strict());
  if (body.sourcePageId) {
    const sourceDenied = await authorizeOwnerRoute(context, "catalog:products_edit", "source", body.sourcePageId);
    if (sourceDenied) return sourceDenied;
  }
  return context.json(await configureBranchCatalog(context.env.DB, { businessId: context.req.param("businessId") ?? "",
    pageId: context.req.param("pageId") ?? "", actorId: context.get("ownerActor")!.identityId,
    expectedRevision: body.expectedRevision, mode: body.mode, ...(body.sourcePageId ? { sourcePageId: body.sourcePageId } : {}),
    updatedAt: new Date().toISOString() }));
});

router.post(owner + "/catalog/publish", async (context) => {
  const denied = await authorizeOwnerRoute(context, "catalog:products_edit");
  if (denied) return denied;
  const plan = await requireCatalogEntitlement(context);
  const pagePublishDenied = await authorizeOwnerRoute(context, "page:publish", "page-publish");
  if (pagePublishDenied) return pagePublishDenied;
  const body = await input(context, z.object({ expectedRevision: revision }).strict());
  const businessId = context.req.param("businessId") ?? "", pageId = context.req.param("pageId") ?? "", actorId = context.get("ownerActor")!.identityId;
  const result = await publishCatalogArtifact(context.env, { businessId, pageId, ...body, actorId, publishedAt: new Date().toISOString(), plan });
  // The guest page embeds its catalog in static HTML, so refresh the live page after publishing its catalog snapshot.
  const republished = await republishLivePage(context.env, { businessId, pageId, actorId, idempotencyKey: crypto.randomUUID() }, "catalog-republish", { ownerAsked: true });
  // What guests see now: nothing yet (page never published), the new page, or the new page once the cron finishes the static
  // host's copies. referenceStatus is only about the catalogs/<pageId>/current.json pointer, which the guest page does not read.
  const guestPage = republished === null ? "not_published" : republished.staticSynced === false ? "delayed" : "live";
  return context.json({ ...result, guestPage, publicUrl: republished ? await publicPageUrl(context.env, businessId, pageId) : null }, result.referenceStatus === "pending" ? 202 : 200);
});

router.post(owner + "/catalog/rollback", async (context) => {
  const denied = await authorizeOwnerRoute(context, "catalog:products_edit");
  if (denied) return denied;
  await requireCatalogEntitlement(context);
  const pagePublishDenied = await authorizeOwnerRoute(context, "page:publish", "page-publish");
  if (pagePublishDenied) return pagePublishDenied;
  const body = await input(context, z.object({ expectedPublishedRevision: revision, targetRevision: revision }).strict());
  const result = await rollbackCatalogArtifact(context.env, { businessId: context.req.param("businessId") ?? "",
    pageId: context.req.param("pageId") ?? "", ...body, actorId: context.get("ownerActor")!.identityId,
    rolledBackAt: new Date().toISOString() });
  return context.json(result, result.referenceStatus === "pending" ? 202 : 200);
});

export default router;
