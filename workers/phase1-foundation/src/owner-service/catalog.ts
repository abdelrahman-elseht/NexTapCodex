import type { D1Database, D1PreparedStatement } from "../index";
import type { OwnerAccessIdentity, OwnerExpectedRevisions } from "./authorization";
import { authorizeOwnerPageOperation } from "./authorization";

export type CatalogProductInput = {
  id: string;
  name: string;
  description?: { en?: string; ar?: string };
  priceMinorUnits: number;
  visible: boolean;
  priceVisible: boolean;
  imageMediaAssetId?: string | null;
  options: Array<{ id: string; name: { en: string; ar: string }; choices: Array<{ id: string; label: { en: string; ar: string } }> }>;
  statusLabels: { en?: string; ar?: string };
  categoryIds: string[];
  position: number;
};

export type CatalogCategoryInput = { id: string; name: { en: string; ar: string }; active: boolean; position: number };
export type CatalogEditorState = {
  businessId: string;
  pageId: string;
  catalogRevision: number;
  expectedRevisions: OwnerExpectedRevisions;
  currency: "EGP";
  categories: CatalogCategoryInput[];
  products: CatalogProductInput[];
  catalogPayloadRef?: { key:string; sha256:string; byteLength:number; catalogRevision:number };
};

type CatalogFailure = { status: number; body: Record<string, unknown> };
type CatalogResult = { status: number; body: CatalogEditorState & { ok: true; operationId?: string; replayed?: boolean } | CatalogFailure["body"] };
type ExistingRow = { id: string; position: number; revision: number };
type Receipt = { fingerprint: string; result: string };
type NormalizedCatalog = { categories: CatalogCategoryInput[]; products: CatalogProductInput[] };

export async function handleOwnerCatalogRoute(input: {
  request: Request;
  db: D1Database;
  identity: OwnerAccessIdentity;
  pageId: string;
  action: "read" | "save";
}): Promise<Response | null> {
  if (input.action === "read" && input.request.method === "GET") return response(await readCatalog(input));
  if (input.action === "save" && input.request.method === "PUT") return response(await saveCatalog(input));
  return null;
}

async function readCatalog(input: {
  request: Request; db: D1Database; identity: OwnerAccessIdentity; pageId: string;
}): Promise<CatalogResult> {
  const businessId = new URL(input.request.url).searchParams.get("businessId") ?? "";
  const authorization = await authorizeOwnerPageOperation({
    db: input.db, identity: input.identity, businessId, pageId: input.pageId,
    requiredCapabilities: ["catalog:products_edit"], requiredModuleId: "catalog", operation: "read",
  });
  if (!authorization.ok) return authorizationFailure(authorization.code);
  try {
    const [catalog, categories, products] = await Promise.all([
      input.db.prepare(`SELECT pc.revision,oc.payload_key AS payloadKey,oc.content_sha256 AS payloadSha256,
          oc.byte_length AS payloadByteLength,oc.catalog_revision AS payloadRevision
        FROM business_pages p LEFT JOIN page_catalogs pc ON pc.page_id=p.id AND pc.business_id=p.business_id
        LEFT JOIN owner_catalog_publications oc ON oc.publication_id=p.published_publication_id AND oc.page_id=p.id
        WHERE p.id=? AND p.business_id=?`)
        .bind(input.pageId, businessId).first<{ revision: number | null; payloadKey:string|null; payloadSha256:string|null; payloadByteLength:number|null; payloadRevision:number|null }>(),
      input.db.prepare(`SELECT id,name_json AS nameJson,active,position FROM catalog_categories
        WHERE page_id=? AND business_id=? ORDER BY position,id`).bind(input.pageId, businessId).all<Record<string, unknown>>(),
      input.db.prepare(`SELECT id,name,description_json AS descriptionJson,price_minor_units AS priceMinorUnits,
          visible,price_visible AS priceVisible,options_json AS optionsJson,status_labels_json AS statusLabelsJson,
          image_media_asset_id AS imageMediaAssetId,position
        FROM catalog_products WHERE page_id=? AND business_id=? ORDER BY position,id`).bind(input.pageId, businessId).all<Record<string, unknown>>(),
    ]);
    if (!categories.success || !products.success) return failure("storage_unavailable", 503);
    const links = await input.db.prepare(`SELECT product_id AS productId,category_id AS categoryId FROM catalog_product_categories
      WHERE page_id=? ORDER BY position,product_id`).bind(input.pageId).all<{ productId: string; categoryId: string }>();
    if (!links.success) return failure("storage_unavailable", 503);
    const categoryIdsByProduct = new Map<string, string[]>();
    for (const link of links.results ?? []) categoryIdsByProduct.set(link.productId, [...(categoryIdsByProduct.get(link.productId) ?? []), link.categoryId]);
    return { status: 200, body: {
      ok: true, businessId, pageId: input.pageId, catalogRevision: catalog?.revision ?? 0, currency: "EGP",
      ...(catalog && catalog.payloadRevision !== null && catalog.payloadKey && catalog.payloadSha256 && catalog.payloadByteLength !== null
        ? { catalogPayloadRef:{key:catalog.payloadKey,sha256:catalog.payloadSha256,byteLength:catalog.payloadByteLength,catalogRevision:catalog.payloadRevision} }
        : {}),
      expectedRevisions: {
        draft: authorization.context.draftRevision, page: authorization.context.pageRevision,
        grant: authorization.context.grantRevision, assignment: authorization.context.assignmentRevision,
      },
      categories: (categories.results ?? []).map((row) => ({ id: String(row.id), name: parseBilingual(row.nameJson), active: Number(row.active) === 1, position: Number(row.position) })),
      products: (products.results ?? []).map((row) => ({
        id: String(row.id), name: String(row.name), description: parseBilingual(row.descriptionJson),
        priceMinorUnits: Number(row.priceMinorUnits), visible: Number(row.visible) === 1,
        priceVisible: Number(row.priceVisible) === 1, options: parseOptions(row.optionsJson),
        imageMediaAssetId: row.imageMediaAssetId === null ? null : String(row.imageMediaAssetId),
        statusLabels: parseOptionalBilingual(row.statusLabelsJson), categoryIds: categoryIdsByProduct.get(String(row.id)) ?? [],
        position: Number(row.position),
      })),
    } };
  } catch {
    return failure("storage_unavailable", 503);
  }
}

async function saveCatalog(input: {
  request: Request; db: D1Database; identity: OwnerAccessIdentity; pageId: string;
}): Promise<CatalogResult> {
  const body = await readBody(input.request);
  if (!body || typeof body.businessId !== "string" || !isRevisionSet(body.expectedRevisions)
    || !isInteger(body.expectedCatalogRevision)) return failure("invalid_request", 400);
  const catalog = normalizeCatalog(body);
  if (!catalog) return failure("invalid_catalog", 400);
  if (!await catalogImagesBelongToBusiness(input.db, body.businessId, input.pageId, catalog.products)) return failure("invalid_media_asset",400);
  const key = input.request.headers.get("idempotency-key") ?? "";
  if (!key || key.length > 160) return failure("idempotency_key_required", 400);
  const operation = "owner.save_catalog";
  const fingerprint = await fingerprintRequest({ pageId: input.pageId, body: { ...body, ...catalog } });
  const prior = await readReceipt(input.db, input.identity.subject, operation, key);
  if (prior) return replayReceipt(prior, fingerprint);
  const existing = await loadExistingRows(input.db, input.pageId, body.businessId);
  if (!existing) return failure("storage_unavailable", 503);
  if (existing.products.length > 100 || existing.categories.length > 100 || catalog.products.length > 100 || catalog.categories.length > 100) return failure("catalog_limit", 422);
  const existingRevision = await input.db.prepare("SELECT revision FROM page_catalogs WHERE page_id=? AND business_id=?")
    .bind(input.pageId, body.businessId).first<{ revision: number }>();
  const actualRevision = existingRevision?.revision ?? 0;
  if (actualRevision !== body.expectedCatalogRevision) return failure("revision_conflict", 409);
  const changes = await catalogChangeCapabilities(input.db,input.pageId,body.businessId,catalog);
  if (!changes) return failure("storage_unavailable",503);
  const requiredCapabilities = changes.length ? changes : ["catalog:products_edit" as const];
  const authorization = await authorizeOwnerPageOperation({
    db: input.db, identity: input.identity, businessId: body.businessId, pageId: input.pageId,
    requiredCapabilities, requiredModuleId: "catalog", operation: "mutation", expectedRevisions: body.expectedRevisions,
  });
  if (!authorization.ok) return authorizationFailure(authorization.code);
  const nextRevision = actualRevision + 1;
  const operationId = crypto.randomUUID();
  const now = new Date().toISOString();
  const result = { ok: true, businessId: body.businessId, pageId: input.pageId, catalogRevision: nextRevision,
    expectedRevisions: body.expectedRevisions, currency: "EGP" as const,
    categories: catalog.categories, products: catalog.products, operationId, replayed: false };
  const statements = catalogMutationStatements({
    db: input.db, pageId: input.pageId, businessId: body.businessId, identity: input.identity,
    revisions: body.expectedRevisions, catalogRevision: actualRevision, nextRevision, catalog,
    existing, operationId, operation, key, fingerprint, result, now, requiredCapabilities,
  });
  const saved = await runBatch(input.db, statements, result, input.identity.subject, operation, key, fingerprint);
  return saved;
}

type MutationInput = {
  db: D1Database; pageId: string; businessId: string; identity: OwnerAccessIdentity;
  revisions: OwnerExpectedRevisions; catalogRevision: number; nextRevision: number; catalog: NormalizedCatalog;
  existing: { categories: ExistingRow[]; products: ExistingRow[] };
  operationId: string; operation: string; key: string; fingerprint: string; result: Record<string, unknown>; now: string;
  requiredCapabilities: readonly ("catalog:products_edit"|"catalog:taxonomy_edit")[];
};

function catalogMutationStatements(input: MutationInput): D1PreparedStatement[] {
  const { db, pageId, businessId, identity, revisions, catalogRevision, nextRevision, catalog, existing, operationId, operation, key, fingerprint, result, now } = input;
  const scopeGuard = `EXISTS(SELECT 1 FROM page_catalogs WHERE page_id=? AND business_id=? AND revision=?)`;
  const guardValues = [pageId, businessId, nextRevision];
  const capabilityChecks = input.requiredCapabilities.map((_,index)=>`EXISTS(SELECT 1 FROM owner_page_grants g${index}
    WHERE g${index}.membership_id=m.id AND g${index}.page_id=? AND g${index}.business_id=? AND g${index}.capability=?)`).join(" AND ");
  const authorized = `EXISTS(SELECT 1 FROM owner_identities i JOIN owner_memberships m ON m.identity_id=i.id
    JOIN owner_service_settings s ON s.business_id=m.business_id
    WHERE i.issuer=? AND i.subject=? AND i.active=1 AND m.business_id=? AND m.active=1 AND s.enabled=1 AND s.grant_revision=?
      AND EXISTS(SELECT 1 FROM business_pages p WHERE p.id=? AND p.business_id=? AND p.draft_revision=?)
      AND COALESCE((SELECT revision FROM page_assignment_revisions WHERE page_id=? AND business_id=?),0)=?
      AND (m.role='owner' OR (${capabilityChecks || "0"}))
      AND EXISTS(SELECT 1 FROM page_module_assignments a WHERE a.page_id=? AND a.business_id=? AND a.module_id='catalog' AND a.assigned=1))`;
  const authorizationValues = [identity.issuer, identity.subject, businessId, revisions.grant, pageId, businessId, revisions.page,
    pageId, businessId, revisions.assignment,
    ...input.requiredCapabilities.flatMap((capability)=>[pageId,businessId,capability]),pageId,businessId];
  const catalogRow = db.prepare(`INSERT INTO page_catalogs(page_id,business_id,revision,updated_by_subject,updated_at)
    SELECT ?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM page_catalogs WHERE page_id=? AND business_id=?) AND ${authorized}`)
    .bind(pageId,businessId,0,identity.subject,now,pageId,businessId,...authorizationValues);
  const advanceRevision = db.prepare(`UPDATE page_catalogs SET revision=?,updated_by_subject=?,updated_at=?
    WHERE page_id=? AND business_id=? AND revision=? AND ${authorized}`)
    .bind(nextRevision,identity.subject,now,pageId,businessId,catalogRevision,...authorizationValues);
  const existingCategories = new Map(existing.categories.map((row) => [row.id, row]));
  const existingProducts = new Map(existing.products.map((row) => [row.id, row]));
  const categoryScratch = availableSlots(existing.categories.map((row) => row.position), existing.categories.length + catalog.categories.filter((category) => !existingCategories.has(category.id)).length);
  const productScratch = availableSlots(existing.products.map((row) => row.position), existing.products.length + catalog.products.filter((product) => !existingProducts.has(product.id)).length);
  const categoryScratchById = new Map(existing.categories.map((row, index) => [row.id, categoryScratch[index]]));
  const productScratchById = new Map(existing.products.map((row, index) => [row.id, productScratch[index]]));
  const statements: D1PreparedStatement[] = [catalogRow, advanceRevision];
  for (const row of existing.categories) statements.push(db.prepare(`UPDATE catalog_categories SET position=? WHERE id=? AND page_id=? AND business_id=? AND ${scopeGuard}`)
    .bind(categoryScratchById.get(row.id),row.id,pageId,businessId,...guardValues));
  for (const row of existing.products) statements.push(db.prepare(`UPDATE catalog_products SET position=? WHERE id=? AND page_id=? AND business_id=? AND ${scopeGuard}`)
    .bind(productScratchById.get(row.id),row.id,pageId,businessId,...guardValues));
  statements.push(db.prepare(`UPDATE catalog_categories SET active=0,updated_at=?,revision=revision+1
    WHERE page_id=? AND business_id=? AND id NOT IN (${placeholders(catalog.categories.length)}) AND ${scopeGuard}`)
    .bind(now,pageId,businessId,...catalog.categories.map((category) => category.id),...guardValues));
  statements.push(db.prepare(`UPDATE catalog_products SET visible=0,updated_at=?,revision=revision+1
    WHERE page_id=? AND business_id=? AND id NOT IN (${placeholders(catalog.products.length)}) AND ${scopeGuard}`)
    .bind(now,pageId,businessId,...catalog.products.map((product) => product.id),...guardValues));
  for (const category of catalog.categories) {
    const prior = existingCategories.get(category.id);
    const slot = prior ? categoryScratchById.get(category.id)! : categoryScratch[existing.categories.length + indexOf(catalog.categories, category)];
    statements.push(prior
      ? db.prepare(`UPDATE catalog_categories SET name_json=?,active=?,position=?,updated_at=?,revision=revision+1 WHERE id=? AND page_id=? AND business_id=? AND ${scopeGuard}`)
        .bind(JSON.stringify(category.name),Number(category.active),slot,now,category.id,pageId,businessId,...guardValues)
      : db.prepare(`INSERT INTO catalog_categories(id,business_id,page_id,name_json,position,active,revision,created_at,updated_at)
        SELECT ?,?,?,?,?,?,0,?,? WHERE ${scopeGuard}`)
        .bind(category.id,businessId,pageId,JSON.stringify(category.name),slot,Number(category.active),now,now,...guardValues));
  }
  for (const product of catalog.products) {
    const prior = existingProducts.get(product.id);
    const slot = prior ? productScratchById.get(product.id)! : productScratch[existing.products.length + indexOf(catalog.products, product)];
    statements.push(prior
      ? db.prepare(`UPDATE catalog_products SET name=?,description_json=?,price_minor_units=?,visible=?,price_visible=?,options_json=?,status_labels_json=?,image_media_asset_id=?,position=?,updated_at=?,revision=revision+1
        WHERE id=? AND page_id=? AND business_id=? AND ${scopeGuard}`)
        .bind(product.name,JSON.stringify(product.description ?? {}),product.priceMinorUnits,Number(product.visible),Number(product.priceVisible),JSON.stringify(product.options),JSON.stringify(product.statusLabels),product.imageMediaAssetId ?? null,slot,now,product.id,pageId,businessId,...guardValues)
      : db.prepare(`INSERT INTO catalog_products(id,business_id,page_id,name,description_json,price_minor_units,currency,visible,price_visible,options_json,status_labels_json,image_media_asset_id,position,revision,created_at,updated_at)
        SELECT ?,?,?,?,?,?,'EGP',?,?,?,?,?,?,0,?,? WHERE ${scopeGuard}`)
        .bind(product.id,businessId,pageId,product.name,JSON.stringify(product.description ?? {}),product.priceMinorUnits,Number(product.visible),Number(product.priceVisible),JSON.stringify(product.options),JSON.stringify(product.statusLabels),product.imageMediaAssetId ?? null,slot,now,now,...guardValues));
    statements.push(db.prepare(`DELETE FROM catalog_product_categories WHERE product_id=? AND page_id=? AND ${scopeGuard}`)
      .bind(product.id,pageId,...guardValues));
    for (const [position, categoryId] of product.categoryIds.entries()) statements.push(db.prepare(`INSERT INTO catalog_product_categories(product_id,category_id,page_id,position)
      SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM catalog_categories WHERE id=? AND page_id=? AND business_id=? AND active=1) AND ${scopeGuard}`)
      .bind(product.id,categoryId,pageId,position,categoryId,pageId,businessId,...guardValues));
  }
  for (const category of catalog.categories) statements.push(db.prepare(`UPDATE catalog_categories SET position=? WHERE id=? AND page_id=? AND ${scopeGuard}`)
    .bind(category.position,category.id,pageId,...guardValues));
  for (const product of catalog.products) statements.push(db.prepare(`UPDATE catalog_products SET position=? WHERE id=? AND page_id=? AND ${scopeGuard}`)
    .bind(product.position,product.id,pageId,...guardValues));
  statements.push(db.prepare(`INSERT INTO owner_operation_receipts(actor_subject,operation,idempotency_key,request_fingerprint,operation_id,entity_id,result_json,created_at)
    SELECT ?,?,?,?,?,?,?,? WHERE ${scopeGuard}`)
    .bind(identity.subject,operation,key,fingerprint,operationId,pageId,JSON.stringify(result),now,...guardValues));
  statements.push(db.prepare(`INSERT INTO audit_events(id,actor_subject,action,entity_type,entity_id,details_json,created_at)
    SELECT ?,?,'owner.catalog_saved','page_catalog',?,?,? WHERE EXISTS(SELECT 1 FROM owner_operation_receipts WHERE actor_subject=? AND operation=? AND idempotency_key=? AND request_fingerprint=?) AND ${scopeGuard}`)
    .bind(operationId,identity.subject,pageId,JSON.stringify({businessId,pageId,catalogRevision:nextRevision,categoryCount:catalog.categories.length,productCount:catalog.products.length}),now,identity.subject,operation,key,fingerprint,...guardValues));
  return statements;
}

async function loadExistingRows(db: D1Database, pageId: string, businessId: string): Promise<{ categories: ExistingRow[]; products: ExistingRow[] } | null> {
  const [categories, products] = await Promise.all([
    db.prepare("SELECT id,position,revision FROM catalog_categories WHERE page_id=? AND business_id=? ORDER BY id").bind(pageId,businessId).all<ExistingRow>(),
    db.prepare("SELECT id,position,revision FROM catalog_products WHERE page_id=? AND business_id=? ORDER BY id").bind(pageId,businessId).all<ExistingRow>(),
  ]);
  return categories.success && products.success ? { categories: categories.results ?? [], products: products.results ?? [] } : null;
}

async function catalogChangeCapabilities(
  db:D1Database,pageId:string,businessId:string,next:NormalizedCatalog,
):Promise<Array<"catalog:products_edit"|"catalog:taxonomy_edit">|null>{
  const [categoryRows,productRows,membershipRows]=await Promise.all([
    db.prepare(`SELECT id,name_json AS nameJson,active,position FROM catalog_categories WHERE page_id=? AND business_id=? ORDER BY id`)
      .bind(pageId,businessId).all<Record<string,unknown>>(),
    db.prepare(`SELECT id,name,description_json AS descriptionJson,price_minor_units AS priceMinorUnits,visible,
        price_visible AS priceVisible,options_json AS optionsJson,status_labels_json AS statusLabelsJson,image_media_asset_id AS imageMediaAssetId,position
      FROM catalog_products WHERE page_id=? AND business_id=? ORDER BY id`).bind(pageId,businessId).all<Record<string,unknown>>(),
    db.prepare(`SELECT product_id AS productId,category_id AS categoryId FROM catalog_product_categories WHERE page_id=? ORDER BY product_id,category_id`)
      .bind(pageId).all<{productId:string;categoryId:string}>(),
  ]);
  if(!categoryRows.success||!productRows.success||!membershipRows.success)return null;
  const oldCategories=(categoryRows.results??[]).map((row)=>({id:String(row.id),name:parseBilingual(row.nameJson),active:Number(row.active)===1,position:Number(row.position)}));
  const oldProducts=(productRows.results??[]).map((row)=>({
    id:String(row.id),name:String(row.name),description:parseBilingual(row.descriptionJson),priceMinorUnits:Number(row.priceMinorUnits),
    visible:Number(row.visible)===1,priceVisible:Number(row.priceVisible)===1,options:parseOptions(row.optionsJson),
    statusLabels:parseOptionalBilingual(row.statusLabelsJson),imageMediaAssetId:row.imageMediaAssetId===null?null:String(row.imageMediaAssetId),position:Number(row.position),
  }));
  const links=new Map<string,string[]>();
  for(const row of membershipRows.results??[])links.set(row.productId,[...(links.get(row.productId)??[]),row.categoryId]);
  const nextCategories=[...next.categories].sort(byId);
  const currentCategories=[...oldCategories].sort(byId);
  const taxonomyChanged=JSON.stringify(nextCategories)!==JSON.stringify(currentCategories)
    || JSON.stringify(next.products.map((product)=>[product.id,[...product.categoryIds].sort()]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))))
      !== JSON.stringify(oldProducts.map((product)=>[product.id,[...(links.get(product.id)??[])].sort()]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
  const nextProducts=[...next.products].map((product)=>({id:product.id,name:product.name,description:product.description??{},
    priceMinorUnits:product.priceMinorUnits,visible:product.visible,priceVisible:product.priceVisible,
    options:product.options,statusLabels:product.statusLabels??{},imageMediaAssetId:product.imageMediaAssetId??null,position:product.position})).sort(byId);
  const currentProducts=oldProducts.map((product)=>({id:product.id,name:product.name,description:product.description??{},
    priceMinorUnits:product.priceMinorUnits,visible:product.visible,priceVisible:product.priceVisible,
    options:product.options,statusLabels:product.statusLabels??{},imageMediaAssetId:product.imageMediaAssetId??null,position:product.position})).sort(byId);
  const productsChanged=JSON.stringify(nextProducts)!==JSON.stringify(currentProducts);
  return [
    ...(productsChanged?["catalog:products_edit" as const]:[]),
    ...(taxonomyChanged?["catalog:taxonomy_edit" as const]:[]),
  ];
}

function byId<T extends {id:string}>(left:T,right:T):number{return left.id.localeCompare(right.id);}

async function catalogImagesBelongToBusiness(db: D1Database, businessId: string, pageId: string, products: readonly CatalogProductInput[]): Promise<boolean> {
  const ids = [...new Set(products.map((product) => product.imageMediaAssetId).filter((id): id is string => Boolean(id)))];
  if (!ids.length) return true;
  const result = await db.prepare(`SELECT id FROM media_assets
    WHERE business_id=? AND owner_page_id=? AND id IN (${placeholders(ids.length)})`)
    .bind(businessId,pageId,...ids).all<{id:string}>();
  return result.success && new Set((result.results ?? []).map((asset) => asset.id)).size === ids.length;
}

function normalizeCatalog(body: Record<string, unknown>): NormalizedCatalog | null {
  if (!Array.isArray(body.categories) || !Array.isArray(body.products) || body.categories.length > 100 || body.products.length > 100) return null;
  const categories = body.categories.map(normalizeCategory);
  const products = body.products.map(normalizeProduct);
  if (categories.some((category) => !category) || products.some((product) => !product)) return null;
  const normalizedCategories = categories as CatalogCategoryInput[];
  const normalizedProducts = products as CatalogProductInput[];
  if (hasDuplicateIds(normalizedCategories) || hasDuplicateIds(normalizedProducts)
    || hasDuplicatePositions(normalizedCategories) || hasDuplicatePositions(normalizedProducts)) return null;
  const categoryIds = new Set(normalizedCategories.filter((category) => category.active).map((category) => category.id));
  if (normalizedProducts.some((product) => product.categoryIds.some((id) => !categoryIds.has(id))
    || new Set(product.categoryIds).size !== product.categoryIds.length)) return null;
  return { categories: normalizedCategories, products: normalizedProducts };
}

function normalizeCategory(value: unknown): CatalogCategoryInput | null {
  if (!isRecord(value) || !validId(value.id) || !isBilingual(value.name) || typeof value.active !== "boolean" || !isInteger(value.position) || value.position > 32767) return null;
  if (byteLength(JSON.stringify(value.name)) > 2048) return null;
  return { id:value.id,name:{en:value.name.en.trim(),ar:value.name.ar.trim()},active:value.active,position:value.position };
}

function normalizeProduct(value: unknown): CatalogProductInput | null {
  if (!isRecord(value) || !validId(value.id) || !isBoundedText(value.name,160) || !isInteger(value.priceMinorUnits)
    || typeof value.visible !== "boolean" || typeof value.priceVisible !== "boolean" || !isInteger(value.position) || value.position > 32767
    || !Array.isArray(value.categoryIds) || value.categoryIds.length > 100 || !value.categoryIds.every(validId)
    || !Array.isArray(value.options) || value.options.length > 100 || !value.options.every(validOption)
    || !(value.imageMediaAssetId === undefined || value.imageMediaAssetId === null || validId(value.imageMediaAssetId))
    || !(value.imageMediaAssetId === undefined || value.imageMediaAssetId === null || validId(value.imageMediaAssetId))
    || !isOptionalBilingual(value.description) || !isOptionalBilingual(value.statusLabels)) return null;
  const description = value.description ?? {};
  const statusLabels = value.statusLabels ?? {};
  if (byteLength(JSON.stringify(description)) > 8192 || byteLength(JSON.stringify(value.options)) > 32768
    || byteLength(JSON.stringify(statusLabels)) > 2048) return null;
  return { id:value.id,name:value.name.trim(),description,statusLabels,priceMinorUnits:value.priceMinorUnits,
    visible:value.visible,priceVisible:value.priceVisible,imageMediaAssetId:(value.imageMediaAssetId as string|null|undefined)??null,options:value.options as CatalogProductInput["options"],
    categoryIds:[...value.categoryIds] as string[],position:value.position };
}

function validOption(value: unknown): boolean {
  if (!isRecord(value) || !validId(value.id) || !isBilingual(value.name) || !Array.isArray(value.choices) || value.choices.length > 100) return false;
  return value.choices.every((entry: unknown) => isRecord(entry) && validId(entry.id) && isBilingual(entry.label));
}

function isBilingual(value: unknown): value is { en: string; ar: string } {
  return isRecord(value) && isBoundedText(value.en,160) && isBoundedText(value.ar,160);
}
function isOptionalBilingual(value: unknown): value is { en?: string; ar?: string } | undefined {
  return value === undefined || (isRecord(value) && Object.entries(value).every(([key,item]) => (key === "en" || key === "ar") && isBoundedText(item,2000)));
}
function isBoundedText(value: unknown, max: number): value is string { return typeof value === "string" && value.trim().length > 0 && value.length <= max; }
function validId(value: unknown): value is string { return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(value); }
function hasDuplicateIds(values: readonly { id: string }[]): boolean { return new Set(values.map((value) => value.id)).size !== values.length; }
function hasDuplicatePositions(values: readonly { position: number }[]): boolean { return new Set(values.map((value) => value.position)).size !== values.length; }
function availableSlots(occupied: number[], count: number): number[] {
  const used = new Set(occupied);
  const slots: number[] = [];
  for (let slot = 32767; slot >= 0 && slots.length < count; slot -= 1) if (!used.has(slot)) slots.push(slot);
  if (slots.length !== count) throw new Error("catalog_position_capacity_exceeded");
  return slots;
}
function indexOf<T>(values: T[], value: T): number { return values.indexOf(value); }
function placeholders(count: number): string { return count ? Array.from({ length: count }, () => "?").join(",") : "NULL"; }
function byteLength(value: string): number { return new TextEncoder().encode(value).byteLength; }
function isInteger(value: unknown): value is number { return Number.isSafeInteger(value) && Number(value) >= 0; }
function isRevisionSet(value: unknown): value is OwnerExpectedRevisions {
  return isRecord(value) && isInteger(value.draft) && isInteger(value.page) && isInteger(value.grant) && isInteger(value.assignment);
}
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === "object" && value !== null && !Array.isArray(value); }
async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const value: unknown = await request.json().catch(() => null);
  return isRecord(value) ? value : null;
}
function parseBilingual(value: unknown): { en?: string; ar?: string } {
  try { const parsed = JSON.parse(String(value)) as unknown; return isOptionalBilingual(parsed) ? parsed ?? {} : {}; } catch { return {}; }
}
function parseOptionalBilingual(value: unknown): { en?: string; ar?: string } { return parseBilingual(value); }
function parseOptions(value: unknown): CatalogProductInput["options"] {
  try { const parsed = JSON.parse(String(value)) as unknown; return Array.isArray(parsed) && parsed.every(validOption) ? parsed as CatalogProductInput["options"] : []; } catch { return []; }
}
async function fingerprintRequest(value: unknown): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(value)));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2,"0")).join("");
}
async function readReceipt(db: D1Database, subject: string, operation: string, key: string): Promise<Receipt | null> {
  return db.prepare("SELECT request_fingerprint AS fingerprint,result_json AS result FROM owner_operation_receipts WHERE actor_subject=? AND operation=? AND idempotency_key=?")
    .bind(subject,operation,key).first<Receipt>();
}
function replayReceipt(receipt: Receipt, fingerprint: string): CatalogResult {
  if (receipt.fingerprint !== fingerprint) return failure("idempotency_conflict",409);
  try { return { status:200,body:{...(JSON.parse(receipt.result) as CatalogEditorState & {ok:true}),replayed:true} }; }
  catch { return failure("storage_unavailable",503); }
}
async function runBatch(db: D1Database, statements: D1PreparedStatement[], result: Record<string, unknown>, subject: string, operation: string, key: string, fingerprint: string): Promise<CatalogResult> {
  try {
    const batch = await db.batch(statements);
    if (batch.every((entry) => entry.success) && batch.at(-1)?.meta.changes === 1 && batch.at(-2)?.meta.changes === 1) {
      return { status:201,body:result as CatalogResult["body"] };
    }
    const receipt = await readReceipt(db,subject,operation,key);
    return receipt ? replayReceipt(receipt,fingerprint) : failure("revision_conflict",409);
  } catch {
    const receipt = await readReceipt(db,subject,operation,key).catch(() => null);
    return receipt ? replayReceipt(receipt,fingerprint) : failure("storage_unavailable",503);
  }
}
function authorizationFailure(code: string): CatalogResult {
  const status = code === "page_not_found" ? 404 : code === "revision_conflict" ? 409 : code === "storage_unavailable" ? 503 : 403;
  return failure(code,status);
}
function failure(error: string, status: number, fields: Record<string,unknown> = {}): CatalogResult { return { status,body:{error,...fields} }; }
function response(result: CatalogResult): Response {
  return new Response(JSON.stringify(result.body),{status:result.status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"private, no-store, max-age=0","x-content-type-options":"nosniff"}});
}
