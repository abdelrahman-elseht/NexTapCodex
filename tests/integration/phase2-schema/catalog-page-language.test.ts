// Covers the language a menu save is checked in (workers/phase1-foundation/src/domain/page-language.ts): the profile's own `language`, as the published page
// reads it, else the page row's. Browser test 851aa6d: a page made as English whose setup wrote it in Arabic had an Arabic menu refused with 400. A menu
// wholly in the row's language still saves (no regression for menus saved before), and a page with no profile keeps the row's language.
// Excludes the owner app's own check (tests/ui/owner/onboarding-own-add-on.test.ts).
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { saveCatalog } from "../../../workers/phase1-foundation/src/domain/catalog";
import { pageLanguages } from "../../../workers/phase1-foundation/src/domain/page-language";

const migrationDirectory = resolve("infra/cloudflare/d1/migrations");

describe("the language a menu save is checked in", () => {
  let miniflare: Miniflare;
  let db: D1Database;
  const product = (id: string, title: Record<string, string>) => ({ id, productCode: id, title, options: [], priceMinor: 100, visible: true, priceVisible: true });
  const save = (expectedRevision: number, products: ReturnType<typeof product>[]) =>
    saveCatalog(db, { businessId: "lang-biz", pageId: "lang-page", expectedRevision, products, updatedAt: "now" });
  const profile = (content: string) => db.prepare(`INSERT INTO page_sections (id,page_id,section_kind,position,content_json,updated_at)
    VALUES ('s1','lang-page','profile-view',0,?,'now')`).bind(content).run();

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "catalog-page-language" }, cache: false }));
    db = await miniflare.getD1Database("DB");
    for (const name of (await readdir(migrationDirectory)).filter((file) => file.endsWith(".sql")).sort()) {
      const migration = (await readFile(resolve(migrationDirectory, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of migration.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await db.prepare(statement).run();
      }
    }
    await db.prepare(`INSERT INTO businesses (id,name,status,plan_tier,created_at,updated_at) VALUES ('lang-biz','Cafe','active','T2','now','now')`).run();
    await db.prepare(`INSERT INTO business_pages (id,business_id,page_kind,title,slug,language,created_at,updated_at)
      VALUES ('lang-page','lang-biz','main','Main','lang-page','en','now','now')`).run();
    await db.prepare("INSERT INTO page_catalogs(page_id,revision,updated_at) VALUES('lang-page',1,'now')").run();
  });
  afterEach(async () => { await miniflare?.dispose(); });

  it("checks an Arabic menu against the profile's Arabic, on a page made as English", async () => {
    await profile(JSON.stringify({ language: "ar", name: "كافيه" }));
    expect(await pageLanguages(db, "lang-biz", "lang-page")).toEqual({ language: "ar", stored: "en" });
    const saved = await save(1, [product("latte", { ar: "لاتيه" })]);
    expect(saved.products[0]!.title).toEqual({ ar: "لاتيه" });
    // a menu wholly in the row's language, saved before the setup changed the language, still saves
    await expect(save(2, [product("latte", { en: "Latte" })])).resolves.toBeTruthy();
  });

  it("keeps the row's language when there is no profile, or it names none", async () => {
    expect(await pageLanguages(db, "lang-biz", "lang-page")).toEqual({ language: "en", stored: "en" });
    await expect(save(1, [product("latte", { ar: "لاتيه" })])).rejects.toMatchObject({ code: "invalid_catalog_localized_text" });
    await profile("{}");
    expect((await pageLanguages(db, "lang-biz", "lang-page")).language).toBe("en");
    await expect(pageLanguages(db, "lang-biz", "missing")).rejects.toMatchObject({ status: 404 });
  });
});
