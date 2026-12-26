// The photo limit's list (GET /media?counted): the same photos the plan number counts, with every place that uses each.
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { countedPagePhotos } from "../../workers/phase1-foundation/src/domain/counted-photos";
import { getBusinessPlanUsage } from "../../workers/phase1-foundation/src/domain/entitlements";

const migrations = resolve("infra/cloudflare/d1/migrations");

describe("counted photos of a page", () => {
  let miniflare: Miniflare;
  let db: D1Database;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "phase1-counted-photos" } }));
    db = await miniflare.getD1Database("DB") as unknown as D1Database;
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys/i.test(statement)) await db.prepare(statement).run();
      }
    }
    const run = (sql: string, ...values: Array<string | number>) => db.prepare(sql).bind(...values).run();
    await run("INSERT INTO businesses(id,name,status,plan_tier,created_at,updated_at) VALUES ('nb','Cafe','active','T2','now','now')");
    await run(`INSERT INTO business_pages(id,business_id,page_kind,title,slug,created_at,updated_at)
      VALUES ('np','nb','main','Main','main','now','now')`);
    await run("INSERT OR IGNORE INTO page_catalogs(page_id,revision,updated_at) VALUES ('np',1,'now')");
    await run(`INSERT INTO catalog_categories(id,page_id,title_json,position) VALUES ('hot','np','{"en":"Hot"}',0)`);
    for (const [id, title, position, photo] of [["latte", "Latte", 0, "p1"], ["fries", "Fries", 1, "p2"]] as const) {
      await run("INSERT INTO catalog_products(id,page_id,product_code,title_json,options_json,position,image_asset_id) VALUES (?,'np',?,?,'[]',?,?)",
        id, id, JSON.stringify({ en: title }), position, photo);
    }
    for (const id of ["logo", "cover", "footer", "p1", "p2", "c1", "g1", "o1", "unused"]) {
      await run(`INSERT INTO media_assets(id,business_id,page_id,privacy,media_role,object_key,content_type,byte_length,sha256,created_at)
        VALUES (?,'nb','np','private','draft',?,'image/webp',1,?,'now')`, id, `private/nb/np/${id}`, "0".repeat(64));
    }
    const refs: Array<[string, string]> = [
      ["logo", "section:profile-view:root.logo"], ["cover", "section:profile-view:root.cover"], ["footer", "section:profile-view:root.footerLogo"],
      ["p1", "catalog:latte"], ["p2", "catalog:fries"], ["p1", "catalog:fries"], ["c1", "catalog:category:hot"],
      // the cover also shown in the gallery counts
      ["cover", "section:profile-view:root.gallery.0"], ["g1", "section:profile-view:root.gallery.1"], ["o1", "offer:s1:o1"],
    ];
    for (const [asset, key] of refs) await run("INSERT INTO page_media_references(page_id,media_asset_id,reference_key,created_at) VALUES ('np',?,?,'now')", asset, key);
  });

  afterEach(async () => miniflare?.dispose());

  it("lists exactly the photos the plan number counts, with each use", async () => {
    const photos = await countedPagePhotos(db, "nb", "np");
    expect(photos.map((photo) => photo.id).sort()).toEqual(["c1", "cover", "g1", "o1", "p1", "p2"]);
    expect(photos).toHaveLength((await getBusinessPlanUsage(db, "nb")).imageUsage);
    const p1 = photos.find((photo) => photo.id === "p1")!;
    expect(p1.uses).toHaveLength(2);
    expect(p1.uses).toEqual(expect.arrayContaining([
      { key: "catalog:latte", title: '{"en":"Latte"}', main: 1 }, { key: "catalog:fries", title: '{"en":"Fries"}', main: 0 },
    ]));
    expect(photos.find((photo) => photo.id === "c1")!.uses).toEqual([{ key: "catalog:category:hot", title: '{"en":"Hot"}', main: 0 }]);
    expect(photos.find((photo) => photo.id === "cover")!.uses).toEqual([{ key: "section:profile-view:root.gallery.0", title: null, main: 0 }]);
  });

  it("gives another business nothing", async () => {
    expect(await countedPagePhotos(db, "other", "np")).toEqual([]);
  });
});
