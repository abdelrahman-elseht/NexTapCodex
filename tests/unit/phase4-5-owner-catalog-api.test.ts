import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { handleOwnerRoute } from "../../workers/phase1-foundation/src/owner-service/routes";
import type { D1Database, D1PreparedStatement, D1Result, Env } from "../../workers/phase1-foundation/src";

const databases: DatabaseSync[] = [];
const businessId = "catalog-api-business";
const pageId = "catalog-api-page";
const identity = { issuer: "https://access.example", subject: "catalog-owner", email: "owner@example.test" };
const expectedRevisions = { draft: 0, page: 0, grant: 0, assignment: 0 };

afterEach(() => {
  for (const database of databases.splice(0)) database.close();
});

describe("owner catalog D1 routes", () => {
  it("reads an assigned catalog with editor-only hidden products and revision context", async () => {
    const database = seededDatabase();
    seedCatalog(database);
    database.prepare(`INSERT INTO catalog_products(id,business_id,page_id,name,price_minor_units,visible,price_visible,position,created_at,updated_at)
      VALUES ('hidden-product',?,?, 'Hidden',500,0,0,1,'now','now')`).run(businessId,pageId);

    const response = await route("GET", `/owner/pages/${pageId}/catalog?businessId=${businessId}`, environment(database));
    const body = await responseBody(response);

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ ok:true,businessId,pageId,catalogRevision:3,currency:"EGP",expectedRevisions });
    expect(body.products).toEqual(expect.arrayContaining([
      expect.objectContaining({ id:"hidden-product",visible:false,priceVisible:false,priceMinorUnits:500 }),
    ]));
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("exposes only the active publication payload while keeping staged draft payload private", async () => {
    const database = seededDatabase();
    seedCatalog(database);
    database.prepare(`UPDATE page_catalogs SET payload_key=?,payload_sha256=?,payload_byte_length=12,payload_revision=3
      WHERE page_id=? AND business_id=?`).run(`catalog/${businessId}/${pageId}/${"a".repeat(64)}.json`, "a".repeat(64), pageId, businessId);

    const response = await route("GET", `/owner/pages/${pageId}/catalog?businessId=${businessId}`, environment(database));

    expect(response.status).toBe(200);
    expect(await responseBody(response)).not.toHaveProperty("catalogPayloadRef");
    expect(database.prepare("SELECT published_publication_id FROM business_pages WHERE id=?").get(pageId)?.published_publication_id).toBeNull();

    database.prepare(`INSERT INTO page_publications(id,page_id,version,snapshot_json,artifact_key,manifest_json,manifest_sha256,published_by_subject,verified_at,created_at)
      VALUES ('published-catalog',?,1,'{}','public/page.html','{}',?,'catalog-owner','now','now')`).run(pageId,"b".repeat(64));
    database.prepare("UPDATE business_pages SET published_publication_id='published-catalog' WHERE id=?").run(pageId);
    database.prepare(`INSERT INTO owner_catalog_publications(publication_id,page_id,catalog_revision,payload_key,byte_length,content_sha256,verified_at)
      VALUES ('published-catalog',?,2,?,12,?,'now')`).run(pageId,`catalog/${businessId}/${pageId}/${"c".repeat(64)}.json`,"c".repeat(64));

    const published = await route("GET", `/owner/pages/${pageId}/catalog?businessId=${businessId}`, environment(database));
    expect(await responseBody(published)).toMatchObject({
      catalogRevision:3,
      catalogPayloadRef:{key:`catalog/${businessId}/${pageId}/${"c".repeat(64)}.json`,sha256:"c".repeat(64),byteLength:12,catalogRevision:2},
    });
  });

  it("saves a complete catalog atomically, replays it, and soft-hides omitted products", async () => {
    const database = seededDatabase();
    seedCatalog(database);
    const media = memoryR2();
    const env = environment(database, media);
    const payload = catalogPayload();
    const saved = await route("PUT", `/owner/pages/${pageId}/catalog`, env, saveRequest(payload,"catalog-save-key"));
    const replay = await route("PUT", `/owner/pages/${pageId}/catalog`, env, saveRequest(payload,"catalog-save-key"));
    const changed = await route("PUT", `/owner/pages/${pageId}/catalog`, env, saveRequest({
      ...payload, products: [{ ...payload.products[0], name:"Changed" }],
    },"catalog-save-key"));
    const body = await responseBody(saved);
    const product = database.prepare("SELECT name,price_minor_units,visible,price_visible,options_json,position FROM catalog_products WHERE id='product-1'").get();

    expect(saved.status).toBe(201);
    expect(body).toMatchObject({ ok:true,catalogRevision:4,operationId:expect.any(String),replayed:false });
    expect(product).toMatchObject({ name:"Tea",price_minor_units:1250,visible:1,price_visible:0 });
    expect(JSON.parse(String(product?.options_json))).toEqual(payload.products[0].options);
    expect(Number(database.prepare("SELECT revision FROM page_catalogs WHERE page_id=?").get(pageId)?.revision)).toBe(4);
    expect(Number(database.prepare("SELECT visible FROM catalog_products WHERE id='old-product'").get()?.visible)).toBe(0);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM catalog_product_categories WHERE product_id='product-1'").get()?.count)).toBe(1);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts WHERE operation='owner.save_catalog'").get()?.count)).toBe(1);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action='owner.catalog_saved'").get()?.count)).toBe(1);
    expect(media.putCount).toBe(0);
    expect(database.prepare("SELECT payload_key FROM page_catalogs WHERE page_id=?").get(pageId)?.payload_key).toBeNull();
    expect(replay.status).toBe(200);
    expect((await responseBody(replay)).replayed).toBe(true);
    expect(changed.status).toBe(409);
    expect(await responseBody(changed)).toEqual({ error:"idempotency_conflict" });
  });

  it("rejects stale revisions and invalid catalog states without writes", async () => {
    const database = seededDatabase();
    seedCatalog(database);
    const stale = await route("PUT", `/owner/pages/${pageId}/catalog`, environment(database), saveRequest(catalogPayload(),"catalog-stale-key",2));
    const invalid = await route("PUT", `/owner/pages/${pageId}/catalog`, environment(database), saveRequest({
      ...catalogPayload(), products: [{ ...catalogPayload().products[0], priceMinorUnits: 1.5 }],
    },"catalog-invalid-key"));

    expect(stale.status).toBe(409);
    expect(await responseBody(stale)).toEqual({ error:"revision_conflict" });
    expect(invalid.status).toBe(400);
    expect(await responseBody(invalid)).toEqual({ error:"invalid_catalog" });
    expect(Number(database.prepare("SELECT revision FROM page_catalogs WHERE page_id=?").get(pageId)?.revision)).toBe(3);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts").get()?.count)).toBe(0);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action='owner.catalog_saved'").get()?.count)).toBe(0);
  });

  it("rejects a product image from another business before catalog mutation", async () => {
    const database=seededDatabase();
    seedCatalog(database);
    database.prepare("INSERT INTO businesses(id,name,category,status,created_at,updated_at) VALUES ('other-business','Other','services','active','now','now')").run();
    database.prepare("INSERT INTO media_assets(id,business_id,object_key,content_type,size_bytes,created_at) VALUES ('foreign-image','other-business','private/foreign','image/webp',20,'now')").run();
    const payload=catalogPayload();
    const productWithForeignImage={...payload.products[0],imageMediaAssetId:"foreign-image"};
    payload.products=[productWithForeignImage];
    const response=await route("PUT",`/owner/pages/${pageId}/catalog`,environment(database),saveRequest(payload,"foreign-catalog-image"));

    expect(response.status).toBe(400);
    expect(await responseBody(response)).toEqual({error:"invalid_media_asset"});
    expect(Number(database.prepare("SELECT revision FROM page_catalogs WHERE page_id=?").get(pageId)?.revision)).toBe(3);
  });

  it("allows an image uploaded for this page but rejects one scoped to another page in the same business", async () => {
    const database=seededDatabase();
    seedCatalog(database);
    database.prepare(`INSERT INTO business_pages(id,business_id,parent_page_id,page_type,branch_name,template,created_at,updated_at)
      VALUES ('catalog-branch-page',?,?,'branch','Branch','professional','now','now')`).run(businessId,pageId);
    database.prepare(`INSERT INTO media_assets(id,business_id,owner_page_id,object_key,content_type,size_bytes,created_at)
      VALUES ('main-image',?,?,'pending/main-image','image/webp',20,'now'),
        ('branch-image',?,?,'pending/branch-image','image/webp',20,'now')`)
      .run(businessId,pageId,businessId,"catalog-branch-page");

    const samePagePayload=catalogPayload();
    samePagePayload.categories=[{id:"old-category",name:{en:"Old category",ar:"قديم"},active:true,position:0}];
    samePagePayload.products=[{...samePagePayload.products[0],id:"old-product",categoryIds:[],position:0,imageMediaAssetId:"main-image"}];
    const samePageResponse=await route("PUT",`/owner/pages/${pageId}/catalog`,environment(database),saveRequest(samePagePayload,"same-page-image"));
    expect(samePageResponse.status).toBe(201);

    const otherPagePayload=catalogPayload();
    otherPagePayload.categories=[{id:"old-category",name:{en:"Old category",ar:"قديم"},active:true,position:0}];
    otherPagePayload.products=[{...otherPagePayload.products[0],id:"old-product",categoryIds:[],position:0,imageMediaAssetId:"branch-image"}];
    const otherPageResponse=await route("PUT",`/owner/pages/${pageId}/catalog`,environment(database),saveRequest(otherPagePayload,"cross-page-image",4));
    expect(otherPageResponse.status).toBe(400);
    expect(await responseBody(otherPageResponse)).toEqual({error:"invalid_media_asset"});
    expect(database.prepare("SELECT image_media_asset_id FROM catalog_products WHERE id='old-product'").get())
      .toEqual({image_media_asset_id:"main-image"});
  });

  it("denies missing module assignment or staff taxonomy capability", async () => {
    const unassigned = seededDatabase();
    unassigned.prepare("UPDATE page_module_assignments SET assigned=0 WHERE page_id=? AND module_id='catalog'").run(pageId);
    const unassignedResponse = await route("GET", `/owner/pages/${pageId}/catalog?businessId=${businessId}`, environment(unassigned));
    const staff = seededDatabase();
    seedCatalog(staff);
    staff.prepare("UPDATE owner_memberships SET role='staff' WHERE business_id=?").run(businessId);
    staff.prepare("UPDATE page_module_assignments SET assigned=1 WHERE page_id=? AND module_id='catalog'").run(pageId);
    staff.prepare(`INSERT INTO owner_page_grants(membership_id,business_id,page_id,capability,granted_by_subject,created_at)
      SELECT id,business_id,?,'catalog:products_edit','admin','now' FROM owner_memberships WHERE business_id=?`).run(pageId,businessId);
    const staffResponse = await route("PUT", `/owner/pages/${pageId}/catalog`, environment(staff), saveRequest(catalogPayload(),"staff-no-taxonomy"));

    expect(unassignedResponse.status).toBe(403);
    expect(await responseBody(unassignedResponse)).toEqual({ error:"module_unassigned" });
    expect(staffResponse.status).toBe(403);
    expect(await responseBody(staffResponse)).toEqual({ error:"forbidden" });
  });

  it("requires only the capability for the catalog collections changed", async () => {
    const productsOnly = seededDatabase();
    seedCatalog(productsOnly);
    addStaffCapability(productsOnly,"catalog:products_edit");
    const productEdit = catalogPayload();
    productEdit.categories=[{id:"old-category",name:{en:"Old category",ar:"قديم"},active:true,position:0}];
    productEdit.products=[{...productEdit.products[0],id:"old-product",name:"Changed name",categoryIds:[],position:0}];
    const productResponse=await route("PUT",`/owner/pages/${pageId}/catalog`,environment(productsOnly),saveRequest(productEdit,"staff-products-only"));

    const taxonomyOnly = seededDatabase();
    seedCatalog(taxonomyOnly);
    addStaffCapability(taxonomyOnly,"catalog:taxonomy_edit");
    const taxonomyEdit = catalogPayload();
    taxonomyEdit.categories=[{id:"old-category",name:{en:"Renamed category",ar:"قديم"},active:true,position:0}];
    taxonomyEdit.products=[{...taxonomyEdit.products[0],id:"old-product",categoryIds:[],position:0}];
    const taxonomyResponse=await route("PUT",`/owner/pages/${pageId}/catalog`,environment(taxonomyOnly),saveRequest(taxonomyEdit,"staff-taxonomy-only"));

    expect(productResponse.status).toBe(201);
    expect(taxonomyResponse.status).toBe(201);
  });
});

function catalogPayload() {
  return {
    businessId,
    expectedRevisions,
    expectedCatalogRevision:3,
    categories:[{ id:"category-hot",name:{ en:"Hot drinks",ar:"مشروبات ساخنة" },active:true,position:0 }],
    products:[{
      id:"product-1",name:"Tea",description:{en:"Black tea",ar:"شاي"},priceMinorUnits:1250,visible:true,priceVisible:false,
      imageMediaAssetId:null as string | null,
      options:[{id:"size",name:{en:"Size",ar:"الحجم"},choices:[{id:"large",label:{en:"Large",ar:"كبير"}}]}],
      statusLabels:{en:"Best seller",ar:"الأكثر مبيعًا"},categoryIds:["category-hot"],position:0,
    }],
  };
}

function saveRequest(payload: ReturnType<typeof catalogPayload>, key: string, revision = 3): RequestInit {
  return { headers:{"content-type":"application/json","idempotency-key":key},body:JSON.stringify({ ...payload,expectedCatalogRevision:revision }) };
}

function seedCatalog(database: DatabaseSync): void {
  database.prepare("INSERT INTO page_catalogs(page_id,business_id,revision,updated_by_subject,updated_at) VALUES (?,?,3,'catalog-owner','now')")
    .run(pageId,businessId);
  database.prepare(`INSERT INTO catalog_categories(id,business_id,page_id,name_json,position,active,created_at,updated_at)
    VALUES ('old-category',?,?, '{"en":"Old category","ar":"قديم"}',0,1,'now','now')`).run(businessId,pageId);
  database.prepare(`INSERT INTO catalog_products(id,business_id,page_id,name,description_json,price_minor_units,visible,price_visible,options_json,status_labels_json,position,created_at,updated_at)
    VALUES ('old-product',?,?,'Tea','{"en":"Black tea","ar":"شاي"}',1250,1,0,
      '[{"id":"size","name":{"en":"Size","ar":"الحجم"},"choices":[{"id":"large","label":{"en":"Large","ar":"كبير"}}]}]',
      '{"en":"Best seller","ar":"الأكثر مبيعًا"}',0,'now','now')`).run(businessId,pageId);
}

function addStaffCapability(database:DatabaseSync,capability:string):void{
  database.prepare("UPDATE owner_memberships SET role='staff' WHERE business_id=?").run(businessId);
  for(const granted of ["page:read",capability]) database.prepare(`INSERT INTO owner_page_grants(membership_id,business_id,page_id,capability,granted_by_subject,created_at)
    SELECT id,business_id,?,?, 'admin','now' FROM owner_memberships WHERE business_id=?`).run(pageId,granted,businessId);
}

function seededDatabase(): DatabaseSync {
  const database = new DatabaseSync(":memory:", { enableForeignKeyConstraints:true });
  databases.push(database);
  for (const migration of [
    "0001_phase1_core_schema.sql","0002_permanent_slug_aliases.sql","0003_approved_page_publication_contracts.sql",
    "0004_admin_staff_capabilities.sql","0005_phase2_profile_feature_sections.sql","0006_card_batch_codes.sql",
    "0007_publication_candidates.sql","0008_phase4_5_owner_service.sql","0009_replacement_media_deletions.sql",
    "0010_pages_target_lease_backup_prune_outbox.sql","0011_pages_target_phase_claims.sql","0012_compensation_phase_claims.sql",
    "0013_schedule_work_claims.sql","0014_page_schedule_generations.sql","0015_catalog_product_images.sql",
    "0016_catalog_payload_staging.sql","0017_catalog_private_payload_staging.sql","0018_media_page_scope.sql","0019_profile_palette.sql",
  ]) database.exec(readFileSync(`infra/cloudflare/d1/migrations/${migration}`,"utf8"));
  database.prepare("INSERT INTO businesses (id,name,category,status,created_at,updated_at) VALUES (?, 'Fixture','services','active','now','now')").run(businessId);
  database.prepare("INSERT INTO business_pages (id,business_id,page_type,template,created_at,updated_at) VALUES (?,?,'main','professional','now','now')").run(pageId,businessId);
  database.prepare("INSERT INTO owner_identities (id,issuer,subject,email,email_key,created_at,updated_at) VALUES ('catalog-identity',?,?, 'owner@example.test','owner@example.test','now','now')")
    .run(identity.issuer,identity.subject);
  database.prepare("INSERT INTO owner_memberships (id,business_id,identity_id,role,created_at,updated_at) VALUES ('catalog-membership',?,'catalog-identity','owner','now','now')")
    .run(businessId);
  database.prepare("INSERT INTO owner_service_settings (business_id,enabled,updated_by_subject,updated_at) VALUES (?,1,'admin','now')").run(businessId);
  database.prepare("INSERT INTO owner_page_drafts (page_id,business_id,updated_by_subject,updated_at) VALUES (?,?,'catalog-owner','now')").run(pageId,businessId);
  database.prepare("INSERT INTO page_assignment_revisions (page_id,business_id,updated_by_subject,updated_at) VALUES (?,?,'admin','now')").run(pageId,businessId);
  database.prepare("INSERT INTO page_module_assignments (business_id,page_id,module_id,assigned,updated_by_subject,updated_at) VALUES (?,?,'catalog',1,'admin','now')").run(businessId,pageId);
  return database;
}

function environment(database: DatabaseSync, publicMedia = memoryR2()): Env { return { APP_ENV:"development",NEXTAP_DB:sqliteD1(database),NEXTAP_PUBLIC_MEDIA:publicMedia } as unknown as Env; }
function route(method: string, path: string, env: Env, init: RequestInit = {}): Promise<Response> {
  return handleOwnerRoute(new Request(`https://owner.example.test${path}`,{...init,method}),env as never,async () => identity)
    .then((response) => { if (!response) throw new Error(`Owner route did not handle ${path}`); return response; });
}
async function responseBody(response: Response): Promise<Record<string,unknown>> { return await response.json() as Record<string,unknown>; }
function sqliteD1(database: DatabaseSync): D1Database {
  const prepare = (sql: string): D1PreparedStatement => {
    let values: unknown[] = [];
    const statement: D1PreparedStatement = {
      bind: (...input) => { values = input; return statement; },
      first: async <T>() => database.prepare(sql).get(...values as never[]) as T | undefined ?? null,
      all: async <T>() => ({ success:true,results:database.prepare(sql).all(...values as never[]) as T[],meta:meta() }),
      run: async <T>() => {
        const result = database.prepare(sql).run(...values as never[]);
        return { success:true,results:[],meta:{...meta(),changes:Number(result.changes)} } as D1Result<T>;
      },
    };
    return statement;
  };
  return {
    prepare,
    batch: async <T>(statements: D1PreparedStatement[]) => {
      database.exec("BEGIN");
      try {
        const results: D1Result<T>[] = [];
        for (const [index, statement] of statements.entries()) {
          try { results.push(await statement.run<T>()); }
          catch (error) { console.error("catalog_test_batch_statement_failed",index,(statement as D1PreparedStatement & { sql?:string }).sql,error); throw error; }
        }
        database.exec("COMMIT");
        return results;
      } catch (error) {
        console.error("catalog_test_batch_failed", error);
        database.exec("ROLLBACK");
        throw error;
      }
    },
  };
}
function meta() { return { changes:0,duration:0,last_row_id:0,rows_read:0,rows_written:0 }; }

type TrackedR2 = NonNullable<Env["NEXTAP_PUBLIC_MEDIA"]> & { putCount: number };
function memoryR2(): TrackedR2 {
  const objects = new Map<string,Uint8Array>();
  let putCount = 0;
  const response = (key: string, bytes: Uint8Array) => ({
    key,size:bytes.byteLength,etag:"fixture-etag",httpMetadata:{contentType:"application/json; charset=utf-8"},body:new ReadableStream<Uint8Array>({start(controller){controller.enqueue(bytes);controller.close();}}),httpEtag:"fixture-etag",
    writeHttpMetadata(headers:Headers){headers.set("content-type","application/json");},
  });
  return {
    get:async (key) => { const bytes=objects.get(key); return bytes ? response(key,bytes) : null; },
    put:async (key,value) => { putCount += 1; objects.set(key,new Uint8Array(typeof value === "string" ? new TextEncoder().encode(value) : value as ArrayBuffer)); return response(key,objects.get(key)!); },
    head:async (key) => { const bytes=objects.get(key); return bytes ? {key,size:bytes.byteLength,etag:"fixture-etag"} : null; },
    delete:async (key) => { for(const item of Array.isArray(key)?key:[key]) objects.delete(item); },
    get putCount() { return putCount; },
  } as TrackedR2;
}
