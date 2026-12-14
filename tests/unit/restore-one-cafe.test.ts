// One café restored from a backup export while another business keeps its newer rows (scripts/release/restore-one-cafe.mjs,
// docs/runbooks/RESTORE_ONE_CAFE.md). The exports here are SQL text like `wrangler d1 export` writes: schema, then rows.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildPlan, cafeScope, loadExport, rehearse, verify } from "../../scripts/release/restore-one-cafe.mjs";

const migrations = readdirSync("infra/cloudflare/d1/migrations").filter((file) => file.endsWith(".sql")).sort()
  .map((file) => readFileSync(`infra/cloudflare/d1/migrations/${file}`, "utf8")).join("\n");
const t = "2026-12-14T00:00:00.000Z";
const key = (c: string) => c.repeat(64);
const card = (id: string, business: string, phone: string, stamps: number) =>
  `INSERT INTO loyalty_cards (id, business_id, phone_key, phone_last3, stamps, created_at, updated_at) VALUES ('${id}', '${business}', '${key(phone)}', '000', ${stamps}, '${t}', '${t}');`;
const page = (id: string, business: string, slug: string, parent = "") => `
  INSERT INTO business_pages (id, business_id, parent_page_id, page_kind, title, slug, language, template_id, has_menu, created_at, updated_at)
    VALUES ('${id}', '${business}', ${parent ? `'${parent}'` : "NULL"}, '${parent ? "branch" : "main"}', 'Page ${id}', '${slug}', 'en', 'profile-default', 0, '${t}', '${t}');
  INSERT INTO slug_registry (slug, page_id, kind, created_at) VALUES ('${slug}', '${id}', 'canonical', '${t}');`;
const day = (pageId: string, orders: number) =>
  `INSERT INTO page_order_days (page_id, day, orders, confirmed, cancelled, ignored, blocked, dine_in, delivery, pickup, stamped, by_hour, updated_at)
    VALUES ('${pageId}', '2026-12-13', ${orders}, ${orders}, 0, 0, 0, ${orders}, 0, 0, 0, '[]', '${t}');`;

const backupSql = [migrations, readFileSync("tests/fixtures/phase1-d1/seed.sql", "utf8"), readFileSync("tests/fixtures/public-demo/owner-link.sql", "utf8"),
  `INSERT INTO businesses (id, name, status, image_plan_tier, created_at, updated_at) VALUES ('biz-other', 'Other Café', 'active', 'synthetic-test', '${t}', '${t}');`,
  page("page-other", "biz-other", "other-cafe"),
  `INSERT INTO loyalty_programs (business_id, enabled, stamps_needed, reward_en, reward_ar, cooldown_minutes, updated_at) VALUES ('biz-other', 1, 6, 'Tea', 'شاي', 0, '${t}');`,
  card("card-a1", "biz-test-001", "a", 3), card("card-a2", "biz-test-001", "b", 5), card("card-o1", "biz-other", "c", 2),
].join("\n");

// Since the backup: the café changed its program, lost a card, gained a card and a branch page, and got a nightly total;
// the other business stamped a card.
const currentSql = [backupSql,
  "UPDATE loyalty_programs SET stamps_needed = 10 WHERE business_id = 'biz-test-001';",
  "UPDATE business_pages SET title = 'Renamed' WHERE id = 'page-test-001';",
  "DELETE FROM loyalty_cards WHERE id = 'card-a2';",
  card("card-a3", "biz-test-001", "d", 1),
  page("page-branch", "biz-test-001", "synthetic-branch", "page-test-001"),
  day("page-test-001", 7),
  "UPDATE loyalty_cards SET stamps = 4 WHERE id = 'card-o1';",
].join("\n");

const applied = (sql: string) => {
  const db = loadExport(currentSql);
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(`BEGIN;\n${sql}\nCOMMIT;`);
  return db;
};
const value = (db: ReturnType<typeof loadExport>, sql: string) => Object.values(db.prepare(sql).get() ?? {})[0];

describe("restore one café", () => {
  const backup = loadExport(backupSql);
  const scope = cafeScope(backup, loadExport(currentSql), { slug: "synthetic-profile" });
  const plan = buildPlan(backup, loadExport(currentSql), scope);

  it("finds the café's pages in the backup and now", () => {
    expect(scope.business).toBe("'biz-test-001'");
    expect(scope.pages).toEqual(["'page-branch'", "'page-test-001'"]);
  });

  it("changes only what differs, and passes its rehearsal on a copy", () => {
    expect(plan.sql.startsWith("PRAGMA defer_foreign_keys = on;")).toBe(true);
    expect(plan.counts).toEqual(expect.arrayContaining([
      { table: "loyalty_programs", delete: 0, update: 1, insert: 0 },
      { table: "loyalty_cards", delete: 1, update: 0, insert: 1 },
      { table: "business_pages", delete: 1, update: 1, insert: 0 },
      { table: "slug_registry", delete: 1, update: 0, insert: 0 },
    ]));
    expect(plan.sql).not.toMatch(/DELETE FROM "businesses"/);
    expect(rehearse(backup, currentSql, plan, scope)).toEqual([]);
  });

  it("puts the café back and leaves the other business and the nightly totals as they are now", () => {
    const after = applied(plan.sql);
    expect(value(after, "SELECT stamps_needed FROM loyalty_programs WHERE business_id = 'biz-test-001'")).toBe(8);
    expect(value(after, "SELECT group_concat(id) FROM (SELECT id FROM loyalty_cards WHERE business_id = 'biz-test-001' ORDER BY id)")).toBe("card-a1,card-a2");
    expect(value(after, "SELECT count(*) FROM business_pages WHERE id = 'page-branch'")).toBe(0);
    expect(value(after, "SELECT stamps FROM loyalty_cards WHERE id = 'card-o1'")).toBe(4);
    expect(value(after, "SELECT orders FROM page_order_days WHERE page_id = 'page-test-001'")).toBe(7);
  });

  it("finds nothing to do when run again on the restored database", () => {
    const after = applied(plan.sql);
    const again = buildPlan(backup, after, cafeScope(backup, after, { slug: "synthetic-profile" }));
    expect(again.counts).toEqual([]);
  });

  it("reports a change to another business or a café row that does not match", () => {
    const after = applied(`${plan.sql}\nUPDATE loyalty_cards SET stamps = 9 WHERE id = 'card-o1';\nUPDATE loyalty_cards SET stamps = 9 WHERE id = 'card-a1';`);
    expect(verify(backup, loadExport(currentSql), after, scope)).toEqual([
      "loyalty_cards: rows of another business changed",
      "loyalty_cards: the café's rows differ from the backup",
    ]);
  });

  it("refuses a café the backup does not have", () => {
    expect(() => cafeScope(backup, loadExport(currentSql), { slug: "synthetic-branch" })).toThrow(/not in the backup/);
  });
});
