// Verifies static publication selection excludes archived business and page records.
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { activePages } from "../../../../scripts/export-local-publication.mjs";

describe("static publication archive filtering", () => {
  const db = new DatabaseSync(":memory:");
  afterEach(() => db.close());

  it("exports only available, non-archived pages from active businesses", () => {
    db.exec(`CREATE TABLE businesses(id TEXT PRIMARY KEY,status TEXT,plan_tier TEXT);
      CREATE TABLE business_pages(id TEXT PRIMARY KEY,business_id TEXT,slug TEXT,availability_state TEXT,deleted_at TEXT,published_publication_id TEXT,archived_at TEXT);
      CREATE TABLE page_publications(id TEXT,page_id TEXT,business_id TEXT,version INTEGER,snapshot_json TEXT,html_key TEXT,html_bytes INTEGER,html_sha256 TEXT,manifest_json TEXT,manifest_key TEXT,manifest_sha256 TEXT,manifest_bytes INTEGER,catalog_revision INTEGER);
      INSERT INTO businesses VALUES ('active','active','T1'),('archived-business','archived','T1');
      INSERT INTO business_pages VALUES ('live','active','live','available',NULL,'pub-live',NULL),('archived-page','active','archived-page','available',NULL,'pub-archived-page','2026-12-06'),('suspended-business','archived-business','suspended','available',NULL,'pub-suspended',NULL);
      INSERT INTO page_publications VALUES ('pub-live','live','active',1,'{}','live.html',1,'hash','{}','live.json','hash',1,0),('pub-archived-page','archived-page','active',1,'{}','archived.html',1,'hash','{}','archived.json','hash',1,0),('pub-suspended','suspended','archived-business',1,'{}','suspended.html',1,'hash','{}','suspended.json','hash',1,0);`);
    expect(activePages(db).map((page: { page_id: string }) => page.page_id)).toEqual(["live"]);
  });
});
