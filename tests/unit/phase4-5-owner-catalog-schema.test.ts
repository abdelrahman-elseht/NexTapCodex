import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";

const databases: DatabaseSync[] = [];
const businessId = "catalog-schema-business";
const pageId = "catalog-schema-page";

afterEach(() => {
  for (const database of databases.splice(0)) database.close();
});

describe("D1 catalog schema contract", () => {
  it("keeps category and product relationships scoped to the same page", () => {
    const database = seededDatabase();
    insertCategory(database, "category-coffee", pageId, 0);
    insertCategory(database, "category-tea", pageId, 1);
    insertProduct(database, "product-matcha", pageId, 0);

    database.prepare("INSERT INTO catalog_product_categories(product_id,category_id,page_id,position) VALUES(?,?,?,?)")
      .run("product-matcha", "category-coffee", pageId, 0);
    database.prepare("INSERT INTO catalog_product_categories(product_id,category_id,page_id,position) VALUES(?,?,?,?)")
      .run("product-matcha", "category-tea", pageId, 1);

    expect(database.prepare("SELECT category_id FROM catalog_product_categories WHERE product_id=? ORDER BY position")
      .all("product-matcha")).toEqual([{ category_id: "category-coffee" }, { category_id: "category-tea" }]);
    expect(() => database.prepare("INSERT INTO catalog_product_categories(product_id,category_id,page_id,position) VALUES(?,?,?,?)")
      .run("product-matcha", "foreign-category", pageId, 2)).toThrow();
    expect(() => database.prepare("INSERT INTO catalog_products(id,business_id,page_id,name,price_minor_units,position,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)")
      .run("cross-business-product", "another-business", pageId, "Coffee", 500, 2, "now", "now")).toThrow();
  });

  it("keeps EGP minor units, visibility flags, and structured JSON valid", () => {
    const database = seededDatabase();
    insertProduct(database, "product-defaults", pageId, 0);

    expect(database.prepare("SELECT currency,visible,price_visible,options_json,status_labels_json FROM catalog_products WHERE id=?")
      .get("product-defaults")).toEqual({
      currency: "EGP", visible: 1, price_visible: 1, options_json: "[]", status_labels_json: "{}",
    });

    database.prepare("UPDATE catalog_products SET visible=0,price_visible=1 WHERE id=?").run("product-defaults");
    expect(database.prepare("SELECT visible,price_visible FROM catalog_products WHERE id=?").get("product-defaults"))
      .toEqual({ visible: 0, price_visible: 1 });
    database.prepare("UPDATE catalog_products SET visible=1,price_visible=0,options_json=?,status_labels_json=? WHERE id=?")
      .run('[{"id":"size","values":["small","large"]}]', '{"en":"Low stock","ar":"مخزون محدود"}', "product-defaults");
    expect(database.prepare("SELECT visible,price_visible,options_json,status_labels_json FROM catalog_products WHERE id=?")
      .get("product-defaults")).toMatchObject({ visible: 1, price_visible: 0 });

    const invalidProduct = (id: string, price: number, currency: string, options: string, labels: string) =>
      database.prepare("INSERT INTO catalog_products(id,business_id,page_id,name,price_minor_units,currency,options_json,status_labels_json,position,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
        .run(id, businessId, pageId, "Coffee", price, currency, options, labels, 1, "now", "now");

    expect(() => invalidProduct("negative-price", -1, "EGP", "[]", "{}")).toThrow();
    expect(() => invalidProduct("foreign-currency", 500, "USD", "[]", "{}")).toThrow();
    expect(() => invalidProduct("options-object", 500, "EGP", "{}", "{}")).toThrow();
    expect(() => invalidProduct("invalid-label-json", 500, "EGP", "[]", "not-json")).toThrow();
    expect(() => database.prepare("UPDATE catalog_products SET options_json=? WHERE id=?")
      .run(JSON.stringify(Array.from({ length: 101 }, (_, index) => ({ id: `option-${index}` }))), "product-defaults")).toThrow();
  });

  it("checks immutable catalog publication metadata and leaves the product cap to the service", () => {
    const database = seededDatabase();
    database.prepare("INSERT INTO page_publications(id,page_id,version,snapshot_json,artifact_key,manifest_json,manifest_sha256,published_by_subject,verified_at,created_at) VALUES('catalog-page-pub',?,1,'{}','page-artifact','{}',?,'owner','now','now')")
      .run(pageId, "a".repeat(64));
    database.prepare("INSERT INTO owner_catalog_publications(publication_id,page_id,catalog_revision,payload_key,byte_length,content_sha256,verified_at) VALUES('catalog-page-pub',?,4,'catalogs/hash.json',12,?,'now')")
      .run(pageId, "b".repeat(64));

    expect(database.prepare("SELECT catalog_revision,payload_key,byte_length FROM owner_catalog_publications WHERE publication_id='catalog-page-pub'")
      .get()).toEqual({ catalog_revision: 4, payload_key: "catalogs/hash.json", byte_length: 12 });
    expect(() => database.prepare("INSERT INTO owner_catalog_publications(publication_id,page_id,catalog_revision,payload_key,byte_length,content_sha256,verified_at) VALUES('catalog-page-pub',?,4,'duplicate-key',12,'short','now')")
      .run(pageId)).toThrow();
    expect(() => database.prepare("INSERT INTO owner_catalog_publications(publication_id,page_id,catalog_revision,payload_key,byte_length,content_sha256,verified_at) VALUES('catalog-page-pub',?,4,'negative-size',-1,?,'now')")
      .run(pageId, "c".repeat(64))).toThrow();

    // The approved 100-product limit is an application rule. D1 has no cross-row count trigger.
    const triggerCount = Number(database.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type='trigger' AND tbl_name='catalog_products'")
      .get()?.count);
    expect(triggerCount).toBe(0);
    const insert = database.prepare("INSERT INTO catalog_products(id,business_id,page_id,name,price_minor_units,position,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)");
    for (let index = 0; index <= 100; index += 1) {
      insert.run(`product-${index}`, businessId, pageId, `Product ${index}`, index, index, "now", "now");
    }
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM catalog_products WHERE page_id=?").get(pageId)?.count)).toBe(101);
  });

  it("allows optional owned image references and validates nullable staged payload metadata", () => {
    const database = seededDatabase();
    insertProduct(database, "product-image", pageId, 0);
    expect(database.prepare("SELECT image_media_asset_id FROM catalog_products WHERE id='product-image'").get())
      .toEqual({ image_media_asset_id: null });

    database.prepare("INSERT INTO media_assets(id,business_id,object_key,content_type,size_bytes,sha256,created_at) VALUES('image-1',?,'pending/image-1','image/webp',64,?,'now')")
      .run(businessId, "a".repeat(64));
    database.prepare("UPDATE catalog_products SET image_media_asset_id='image-1' WHERE id='product-image'").run();
    expect(database.prepare("SELECT image_media_asset_id FROM catalog_products WHERE id='product-image'").get())
      .toEqual({ image_media_asset_id: "image-1" });
    expect(() => database.prepare("UPDATE catalog_products SET image_media_asset_id='missing-image' WHERE id='product-image'").run())
      .toThrow();

    expect(database.prepare("SELECT payload_key,payload_sha256,payload_byte_length,payload_revision FROM page_catalogs WHERE page_id=?")
      .get(pageId)).toEqual({ payload_key: null, payload_sha256: null, payload_byte_length: null, payload_revision: null });
    database.prepare(`UPDATE page_catalogs SET payload_key='catalog/hash.json',payload_sha256=?,payload_byte_length=20,payload_revision=0 WHERE page_id=?`)
      .run("b".repeat(64), pageId);
    expect(() => database.prepare("UPDATE page_catalogs SET payload_sha256='short' WHERE page_id=?").run(pageId)).toThrow();
    expect(() => database.prepare("UPDATE page_catalogs SET payload_byte_length=-1 WHERE page_id=?").run(pageId)).toThrow();
    expect(() => database.prepare("UPDATE page_catalogs SET payload_revision=-1 WHERE page_id=?").run(pageId)).toThrow();
    expect(() => database.prepare(`INSERT INTO page_catalogs(page_id,business_id,revision,updated_by_subject,updated_at,payload_key)
      VALUES('catalog-schema-page-2',? ,0,'owner','now','catalog/hash.json')`).run(businessId)).toThrow();
  });
});

function seededDatabase(): DatabaseSync {
  const database = new DatabaseSync(":memory:", { enableForeignKeyConstraints: true });
  databases.push(database);
  for (let version = 1; version <= 16; version += 1) {
    const prefix = String(version).padStart(4, "0");
    const name = migrationName(prefix);
    database.exec(readFileSync(`infra/cloudflare/d1/migrations/${name}`, "utf8"));
  }
  database.prepare("INSERT INTO businesses(id,name,category,status,created_at,updated_at) VALUES(?,'Fixture','services','active','now','now')")
    .run(businessId);
  database.prepare("INSERT INTO business_pages(id,business_id,page_type,template,created_at,updated_at) VALUES(?,?,'main','professional','now','now')")
    .run(pageId, businessId);
  database.prepare("INSERT INTO page_catalogs(page_id,business_id,updated_by_subject,updated_at) VALUES(?,?,'owner','now')")
    .run(pageId, businessId);
  return database;
}

function migrationName(prefix: string): string {
  const name = readdirSync("infra/cloudflare/d1/migrations").find((entry) => entry.startsWith(`${prefix}_`));
  if (!name) throw new Error(`Missing D1 migration ${prefix}`);
  return name;
}

function insertCategory(database: DatabaseSync, id: string, scopedPageId: string, position: number): void {
  database.prepare("INSERT INTO catalog_categories(id,business_id,page_id,name_json,position,created_at,updated_at) VALUES(?,?,?,'{}',?,'now','now')")
    .run(id, businessId, scopedPageId, position);
}

function insertProduct(database: DatabaseSync, id: string, scopedPageId: string, position: number): void {
  database.prepare("INSERT INTO catalog_products(id,business_id,page_id,name,price_minor_units,position,created_at,updated_at) VALUES(?,?,?,'Coffee',1250,?,'now','now')")
    .run(id, businessId, scopedPageId, position);
}
