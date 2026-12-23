// Covers "Sold out today": when it turns itself off (04:00 branch time), marking and clearing an item against local D1,
// and how a sold-out item reaches the catalog that pages are built from. Excludes the guest page (site-catalog-data.test.ts).
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPlatformProxy } from "wrangler";
import type { PlatformProxy } from "wrangler";
import type { D1Database } from "@cloudflare/workers-types";
import { applySoldOut, loadSoldOut, setProductSoldOut, soldOutResetAt } from "../../workers/phase1-foundation/src/domain/catalog-sold-out";

describe("soldOutResetAt", () => {
  it("turns off at 04:00 the next day when marked in the evening (Cairo, winter UTC+2)", () => {
    expect(soldOutResetAt(new Date("2026-12-12T18:00:00Z"), "Africa/Cairo")).toBe("2026-12-13T02:00:00.000Z");
  });

  it("turns off at 04:00 the same date when marked after midnight, before 04:00", () => {
    // 01:30 Cairo on Dec 13 is still the night of Dec 12.
    expect(soldOutResetAt(new Date("2026-12-12T23:30:00Z"), "Africa/Cairo")).toBe("2026-12-13T02:00:00.000Z");
  });

  it("turns off at the next 04:00 when marked exactly at 04:00", () => {
    expect(soldOutResetAt(new Date("2026-12-13T02:00:00Z"), "Africa/Cairo")).toBe("2026-12-14T02:00:00.000Z");
  });

  it("follows summer time (Cairo UTC+3 in July)", () => {
    expect(soldOutResetAt(new Date("2026-07-10T12:00:00Z"), "Africa/Cairo")).toBe("2026-07-11T01:00:00.000Z");
  });

  it("uses the branch's own time zone and falls back to Cairo for an unknown one", () => {
    expect(soldOutResetAt(new Date("2026-12-12T18:00:00Z"), "Asia/Dubai")).toBe("2026-12-13T00:00:00.000Z");
    expect(soldOutResetAt(new Date("2026-12-12T18:00:00Z"), "Mars/Olympus")).toBe("2026-12-13T02:00:00.000Z");
  });
});

describe("applySoldOut", () => {
  it("marks only the sold-out products and leaves the catalog untouched when none are", () => {
    const catalog = { products: [{ id: "latte" }, { id: "tea" }] };
    expect(applySoldOut(catalog, new Map())).toBe(catalog);
    expect(applySoldOut(catalog, new Map([["tea", "2026-12-13T02:00:00.000Z"]])).products)
      .toEqual([{ id: "latte" }, { id: "tea", soldOutUntilUtc: "2026-12-13T02:00:00.000Z" }]);
  });
});

describe("sold out against local D1", () => {
  let platform: PlatformProxy<{ DB: D1Database }>;
  let db: D1Database;

  async function applyMigration(path: string): Promise<void> {
    const sql = await readFile(path, "utf8");
    for (const statement of sql.replace(/^\s*--.*$/gm, "").split(";").map((part) => part.trim()).filter(Boolean)) {
      await db.prepare(statement).run();
    }
  }

  beforeAll(async () => {
    platform = await getPlatformProxy({ persist: false, remoteBindings: false });
    db = platform.env.DB;
    for (const name of ["0001_local_phase1_foundation", "0002_local_phase1_domain_contracts", "0003_local_business_revision",
      "0006_owner_branch_contracts", "0011_business_brand_and_branch_timezone", "0028_catalog_sold_out"]) {
      await applyMigration(`infra/cloudflare/d1/migrations/${name}.sql`);
    }
    await db.prepare(`INSERT INTO businesses (id,name,status,created_at,updated_at) VALUES ('b1','Business','active','2026-01-01','2026-01-01')`).run();
    await db.prepare(`INSERT INTO business_pages (id,business_id,page_kind,title,slug,language,template_id,created_at,updated_at)
      VALUES ('pg1','b1','main','Business','business','en','profile-default','2026-01-01','2026-01-01')`).run();
    await db.prepare("INSERT INTO page_catalogs (page_id, revision, updated_at) VALUES ('pg1',1,'2026-01-01')").run();
    await db.prepare(`INSERT INTO catalog_products (id,page_id,product_code,title_json,options_json,price_minor,visible,price_visible,position)
      VALUES ('latte','pg1','latte','{"en":"Latte","ar":"لاتيه"}','[]',100,1,1,0)`).run();
  });

  afterAll(async () => { await platform?.dispose(); });

  const now = new Date("2026-12-12T18:00:00Z");

  it("marks an item sold out until 04:00 branch time and lists it until then", async () => {
    const result = await setProductSoldOut(db, { businessId: "b1", pageId: "pg1", productId: "latte", soldOut: true, now });
    expect(result).toEqual({ soldOutUntilUtc: "2026-12-13T02:00:00.000Z" });
    expect([...(await loadSoldOut(db, "pg1", now))]).toEqual([["latte", "2026-12-13T02:00:00.000Z"]]);
    // After 04:00 it is orderable again with nothing run.
    expect((await loadSoldOut(db, "pg1", new Date("2026-12-13T02:00:00Z"))).size).toBe(0);
  });

  it("clears an item when switched off", async () => {
    await setProductSoldOut(db, { businessId: "b1", pageId: "pg1", productId: "latte", soldOut: true, now });
    await expect(setProductSoldOut(db, { businessId: "b1", pageId: "pg1", productId: "latte", soldOut: false, now }))
      .resolves.toEqual({ soldOutUntilUtc: null });
    expect((await loadSoldOut(db, "pg1", now)).size).toBe(0);
  });

  it("refuses an item that is not in the catalog and a page of another business", async () => {
    await expect(setProductSoldOut(db, { businessId: "b1", pageId: "pg1", productId: "missing", soldOut: true, now }))
      .rejects.toMatchObject({ code: "catalog_product_not_found" });
    await expect(setProductSoldOut(db, { businessId: "b2", pageId: "pg1", productId: "latte", soldOut: true, now }))
      .rejects.toMatchObject({ code: "page_not_found" });
  });
});

describe("a database without the sold-out table", () => {
  it("still builds pages: nothing is sold out", async () => {
    const platform = await getPlatformProxy<{ DB: D1Database }>({ persist: false, remoteBindings: false });
    try {
      expect((await loadSoldOut(platform.env.DB, "pg1", new Date())).size).toBe(0);
    } finally { await platform.dispose(); }
  });
});
