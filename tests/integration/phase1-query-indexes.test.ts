import { readFile, readdir } from "node:fs/promises";
import { afterEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";

const catalogLinks = `SELECT product_id, category_id FROM catalog_product_categories
    WHERE page_id = ? ORDER BY position`;

describe("query plans on the migrated schema", () => {
  let runtime: Miniflare | undefined;

  afterEach(async () => runtime?.dispose());

  it("reads a page's product-to-category links through an index, with no scan or sort", async () => {
    runtime = new Miniflare(convertV4MiniflareOptions({
      script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "query-indexes" },
    }));
    const DB = await runtime.getD1Database("DB");
    const migrationNames = (await readdir("infra/cloudflare/d1/migrations"))
      .filter((name) => name.endsWith(".sql")).sort();
    for (const name of migrationNames) {
      const source = (await readFile(`infra/cloudflare/d1/migrations/${name}`, "utf8"))
        .replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    const source = await readFile("workers/phase1-foundation/src/domain/catalog.ts", "utf8");
    expect(source).toContain(catalogLinks);
    const plan = await DB.prepare(`EXPLAIN QUERY PLAN ${catalogLinks}`).bind("page-1").all<{ detail: string }>();
    const details = plan.results.map(({ detail }) => detail).join("\n");
    expect(details).toContain("catalog_product_categories_page_idx");
    expect(details).not.toMatch(/SCAN catalog_product_categories|TEMP B-TREE/);
  });
});
