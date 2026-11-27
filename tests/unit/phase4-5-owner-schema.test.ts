import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";

describe("Phase 4.5 owner-service D1 migration", () => {
  it("preserves Phase 1 publication state and enforces owner schema integrity", () => {
    const temporaryDirectory = mkdtempSync(join(tmpdir(), "phase4-5-owner-schema-"));
    const initialMigrationsDirectory = join(temporaryDirectory, "initial-migrations");
    const migrationsThroughSevenDirectory = join(temporaryDirectory, "migrations-through-seven");
    const migrationsDirectory = resolve("infra/cloudflare/d1/migrations");
    const persistenceDirectory = join(temporaryDirectory, "persist");
    const configPath = join(temporaryDirectory, "wrangler.toml");
    const databaseName = `phase45-owner-schema-${process.pid}`;
    const databaseId = `phase45-owner-schema-${process.pid}`;

    mkdirSync(initialMigrationsDirectory);
    mkdirSync(migrationsThroughSevenDirectory);
    for (let migration = 1; migration <= 7; migration += 1) {
      const prefix = String(migration).padStart(4, "0");
      const name = readdirSync(migrationsDirectory).find((entry) => entry.startsWith(`${prefix}_`));
      if (!name) throw new Error(`Missing migration ${prefix}`);
      if (migration === 1) writeFileSync(join(initialMigrationsDirectory, name), readFileSync(join(migrationsDirectory, name)));
      if (migration >= 2) writeFileSync(join(migrationsThroughSevenDirectory, name), readFileSync(join(migrationsDirectory, name)));
    }

    function writeConfig(migrationPath: string) {
      writeFileSync(configPath, [
        'name = "phase4-5-owner-schema-test"',
        'compatibility_date = "2026-11-19"',
        "[[d1_databases]]",
        'binding = "DB"',
        `database_name = "${databaseName}"`,
        `database_id = "${databaseId}"`,
        `migrations_dir = "${migrationPath}"`,
        "",
      ].join("\n"));
    }

    function wrangler(args: string[]) {
      const result = spawnSync("node", [resolve("node_modules/wrangler/bin/wrangler.js"), ...args, "--local", "--persist-to", persistenceDirectory, "--config", configPath], {
        cwd: process.cwd(),
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        timeout: 240_000,
      });
      if (result.error || result.status !== 0) {
        const diagnostics = [
          result.error ? `error: ${result.error.message}` : undefined,
          `status: ${result.status}`,
          `signal: ${result.signal}`,
          result.stderr ? `stderr: ${result.stderr.slice(-2_000)}` : undefined,
          result.stdout ? `stdout: ${result.stdout.slice(-2_000)}` : undefined,
        ].filter(Boolean).join("\n");
        throw new Error(`Wrangler migration command failed\n${diagnostics}`);
      }
      return result.stdout;
    }

    function findDatabaseFiles(directory: string): string[] {
      return readdirSync(directory).flatMap((entry) => {
        const path = join(directory, entry);
        if (statSync(path).isDirectory()) return findDatabaseFiles(path);
        return path.endsWith(".sqlite") || path.endsWith(".sqlite3") ? [path] : [];
      });
    }

    try {
      writeConfig(initialMigrationsDirectory);
      wrangler(["d1", "migrations", "apply", databaseName]);
      const setupPath = join(temporaryDirectory, "setup.sql");
      writeFileSync(setupPath, readFileSync(resolve("tests/fixtures/phase1-d1/minimal-core.sql"), "utf8"));
      wrangler(["d1", "execute", databaseName, "--file", setupPath]);

      writeConfig(migrationsThroughSevenDirectory);
      wrangler(["d1", "migrations", "apply", databaseName]);

      writeConfig(migrationsDirectory);
      wrangler(["d1", "migrations", "apply", databaseName]);

      const databaseFile = findDatabaseFiles(persistenceDirectory).find((path) => {
        const candidate = new DatabaseSync(path);
        const hasSchema = candidate.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='owner_identities';").get() !== undefined;
        candidate.close();
        return hasSchema;
      });
      expect(databaseFile).toBeDefined();
      const database = new DatabaseSync(databaseFile!);
      try {
        database.exec("PRAGMA foreign_keys = ON;");

        expect(database.prepare("SELECT id,published_publication_id,is_active,draft_revision FROM business_pages WHERE id='page-test-01';").get())
          .toEqual({ id: "page-test-01", published_publication_id: "pub-test-01", is_active: 1, draft_revision: 1 });
        expect(database.prepare("SELECT id,version,artifact_key FROM page_publications WHERE id='pub-test-01';").get())
          .toEqual({ id: "pub-test-01", version: 1, artifact_key: "publications/page-test-01/1/index.html" });
        expect(database.prepare("SELECT id,action FROM audit_events WHERE id='audit-test-01';").get())
          .toEqual({ id: "audit-test-01", action: "card.assign" });
        database.prepare("INSERT INTO owner_identities (id,issuer,subject,email,email_key,created_at,updated_at) VALUES ('identity-1','https://access.example','subject-1','Owner@example.com','Owner@example.com','now','now')").run();
        database.prepare("INSERT INTO owner_memberships (id,business_id,identity_id,role,created_at,updated_at) VALUES ('membership-1','biz-test-01','identity-1','owner','now','now')").run();

        expect(() => database.prepare("INSERT INTO owner_identities (id,issuer,subject,email,email_key,created_at,updated_at) VALUES ('identity-duplicate','https://access.example','subject-1','other@example.com','other@example.com','now','now')").run()).toThrow();
        expect(() => database.prepare("INSERT INTO owner_memberships (id,business_id,identity_id,role,created_at,updated_at) VALUES ('membership-invalid','biz-test-01','identity-1','admin','now','now')").run()).toThrow();
        const invitationInsert = database.prepare("INSERT INTO owner_invitations (id,business_id,email,email_key,role,token_sha256,invited_by_subject,expires_at,created_at) VALUES (?,?,?,?,?,?,?,?,?)");
        invitationInsert.run("invite-1", "biz-test-01", "staff@example.com", "staff@example.com", "staff", "c".repeat(64), "admin-subject", "2026-11-26T00:00:00Z", "now");
        expect(() => invitationInsert.run("invite-duplicate", "biz-test-01", "staff@example.com", "staff@example.com", "staff", "e".repeat(64), "admin-subject", "2026-11-26T00:00:00Z", "now")).toThrow();
        database.prepare("UPDATE owner_invitations SET revoked_at='now' WHERE id='invite-1'").run();
        invitationInsert.run("invite-2", "biz-test-01", "staff@example.com", "staff@example.com", "staff", "f".repeat(64), "admin-subject", "2026-11-26T00:00:00Z", "now");
        database.prepare("UPDATE owner_invitations SET redeemed_identity_id='identity-1',redeemed_at='now' WHERE id='invite-2'").run();
        invitationInsert.run("invite-3", "biz-test-01", "staff@example.com", "staff@example.com", "staff", "1".repeat(64), "admin-subject", "2026-11-26T00:00:00Z", "now");
        expect(() => database.prepare("INSERT INTO owner_invitations (id,business_id,email,email_key,role,token_sha256,invited_by_subject,expires_at,redeemed_identity_id,created_at) VALUES ('invite-invalid','biz-test-01','staff@example.com','staff@example.com','staff',?,'admin-subject','2026-11-26T00:00:00Z','identity-1','now')").run("d".repeat(64))).toThrow();
        expect(() => invitationInsert.run("invite-bad-token", "biz-test-01", "staff@example.com", "staff@example.com", "staff", "short", "admin-subject", "2026-11-26T00:00:00Z", "now")).toThrow();

        database.prepare("INSERT INTO owner_service_settings (business_id,updated_by_subject,updated_at) VALUES ('biz-test-01','admin-subject','now')").run();
        expect(database.prepare("SELECT enabled,grant_revision FROM owner_service_settings WHERE business_id='biz-test-01';").get())
          .toEqual({ enabled: 0, grant_revision: 0 });

        database.prepare("INSERT INTO owner_page_grants (membership_id,business_id,page_id,capability,granted_by_subject,created_at) VALUES ('membership-1','biz-test-01','page-test-01','page:read','owner-subject','now')").run();
        expect(() => database.prepare("INSERT INTO owner_page_grants (membership_id,business_id,page_id,capability,granted_by_subject,created_at) VALUES ('membership-1','biz-test-01','page-test-01','business:staff_manage','owner-subject','now')").run()).toThrow();
        expect(() => database.prepare("INSERT INTO owner_page_grants (membership_id,business_id,page_id,capability,granted_by_subject,created_at) VALUES ('membership-1','biz-test-01','missing-page','page:read','owner-subject','now')").run()).toThrow();

        database.prepare("INSERT INTO page_module_assignments (business_id,page_id,module_id,updated_by_subject,updated_at) VALUES ('biz-test-01','page-test-01','catalog','admin-subject','now')").run();
        database.prepare("INSERT INTO page_assignment_revisions (page_id,business_id,updated_by_subject,updated_at) VALUES ('page-test-01','biz-test-01','admin-subject','now')").run();
        database.prepare("INSERT INTO owner_page_drafts (page_id,business_id,updated_by_subject,updated_at) VALUES ('page-test-01','biz-test-01','owner-subject','now')").run();
        expect(database.prepare("SELECT assigned,revision,limits_json FROM page_module_assignments WHERE page_id='page-test-01';").get())
          .toEqual({ assigned: 0, revision: 0, limits_json: "{}" });
        expect(database.prepare("SELECT revision,content_json FROM owner_page_drafts WHERE page_id='page-test-01';").get())
          .toEqual({ revision: 0, content_json: "{}" });
        expect(() => database.prepare("INSERT INTO owner_page_drafts (page_id,business_id,updated_by_subject,updated_at) VALUES ('page-test-01','other-business','owner-subject','now')").run()).toThrow();

        database.prepare("INSERT INTO page_catalogs (page_id,business_id,updated_by_subject,updated_at) VALUES ('page-test-01','biz-test-01','owner-subject','now')").run();
        database.prepare("INSERT INTO businesses (id,name,category,status,created_at,updated_at) VALUES ('biz-test-02','Second Business','services','active','now','now')").run();
        database.prepare("INSERT INTO business_pages (id,business_id,page_type,template,created_at,updated_at) VALUES ('page-test-02','biz-test-02','main','professional','now','now')").run();
        database.prepare("INSERT INTO page_catalogs (page_id,business_id,updated_by_subject,updated_at) VALUES ('page-test-02','biz-test-02','owner-subject','now')").run();
        database.prepare("INSERT INTO catalog_categories (id,business_id,page_id,name_json,position,created_at,updated_at) VALUES ('category-1','biz-test-01','page-test-01','{}',0,'now','now')").run();
        database.prepare("INSERT INTO catalog_categories (id,business_id,page_id,name_json,position,created_at,updated_at) VALUES ('category-2','biz-test-02','page-test-02','{}',0,'now','now')").run();
        database.prepare("INSERT INTO catalog_products (id,business_id,page_id,name,price_minor_units,position,created_at,updated_at) VALUES ('product-1','biz-test-01','page-test-01','Tea',1250,0,'now','now')").run();
        database.prepare("INSERT INTO catalog_products (id,business_id,page_id,name,price_minor_units,position,created_at,updated_at) VALUES ('product-2','biz-test-02','page-test-02','Coffee',1500,0,'now','now')").run();
        database.prepare("INSERT INTO catalog_product_categories (product_id,category_id,page_id,position) VALUES ('product-1','category-1','page-test-01',0)").run();
        expect(() => database.prepare("INSERT INTO catalog_product_categories (product_id,category_id,page_id,position) VALUES ('product-1','category-2','page-test-01',1)").run()).toThrow();
        expect(database.prepare("SELECT currency,visible,price_visible,options_json,revision FROM catalog_products WHERE id='product-1';").get())
          .toEqual({ currency: "EGP", visible: 1, price_visible: 1, options_json: "[]", revision: 0 });
        database.prepare("UPDATE catalog_products SET visible=0,price_visible=1 WHERE id='product-1'").run();
        expect(database.prepare("SELECT visible,price_visible FROM catalog_products WHERE id='product-1';").get())
          .toEqual({ visible: 0, price_visible: 1 });
        database.prepare("UPDATE catalog_products SET visible=1,price_visible=0 WHERE id='product-1'").run();
        expect(database.prepare("SELECT visible,price_visible FROM catalog_products WHERE id='product-1';").get())
          .toEqual({ visible: 1, price_visible: 0 });
        expect(() => database.prepare("INSERT INTO catalog_products (id,business_id,page_id,name,price_minor_units,currency,position,created_at,updated_at) VALUES ('product-invalid','biz-test-01','page-test-01','Tea',1250,'USD',1,'now','now')").run()).toThrow();
        expect(() => database.prepare("INSERT INTO catalog_products (id,business_id,page_id,name,price_minor_units,position,created_at,updated_at) VALUES ('product-cross-page','other-business','page-test-01','Tea',1250,1,'now','now')").run()).toThrow();

        const scheduleInsert = database.prepare("INSERT INTO page_schedule_jobs (id,business_id,page_id,schedule_type,state,timezone,payload_json,created_by_subject,updated_at) VALUES (?,?,?,?,?,?,?,?,?)");
        scheduleInsert.run("schedule-1", "biz-test-01", "page-test-01", "announcement", "scheduled", "Africa/Cairo", "{}", "owner-subject", "now");
        scheduleInsert.run("schedule-2", "biz-test-01", "page-test-01", "offer", "scheduled", "Africa/Cairo", "{}", "owner-subject", "now");
        scheduleInsert.run("schedule-3", "biz-test-02", "page-test-02", "offer", "scheduled", "Africa/Cairo", "{}", "owner-subject", "now");
        expect(database.prepare("SELECT all_day FROM page_schedule_jobs WHERE id='schedule-1';").get())
          .toEqual({ all_day: 0 });
        database.prepare("INSERT INTO page_schedule_offer_products (schedule_id,page_id,product_id) VALUES ('schedule-2','page-test-01','product-1')").run();
        expect(() => database.prepare("INSERT INTO page_schedule_offer_products (schedule_id,page_id,product_id) VALUES ('schedule-2','page-test-01','product-2')").run()).toThrow();
        const workInsert = database.prepare("INSERT INTO page_schedule_work (id,schedule_id,generation,transition,due_at_utc,state,operation_id,created_at) VALUES (?,?,?,?,?,?,?,?)");
        workInsert.run("work-1", "schedule-1", 1, "start", "2026-11-19T10:00:00Z", "pending", "operation-1", "now");
        expect(() => workInsert.run("work-duplicate", "schedule-1", 1, "start", "2026-11-19T10:00:00Z", "pending", "operation-2", "now")).toThrow();
        expect(() => workInsert.run("work-operation-duplicate", "schedule-1", 1, "end", "2026-11-19T11:00:00Z", "pending", "operation-1", "now")).toThrow();

        database.prepare("INSERT INTO publication_candidates (id,business_id,page_id,business_revision,page_revision,snapshot_json,created_by_subject,created_at) VALUES ('candidate-1','biz-test-01','page-test-01',0,1,'{}','owner-subject','now')").run();
        database.prepare("INSERT INTO owner_publication_intents (candidate_id,business_id,page_id,draft_revision,grant_revision,assignment_revision,catalog_revision,operation_id,created_by_subject,created_at) VALUES ('candidate-1','biz-test-01','page-test-01',0,0,0,0,'publish-operation','owner-subject','now')").run();
        expect(() => database.prepare("INSERT INTO owner_publication_intents (candidate_id,business_id,page_id,draft_revision,grant_revision,assignment_revision,operation_id,created_by_subject,created_at) VALUES ('candidate-1','other-business','page-test-01',0,0,0,'cross-scope-operation','owner-subject','now')").run()).toThrow();
        database.prepare("INSERT INTO publication_candidates (id,business_id,page_id,business_revision,page_revision,snapshot_json,created_by_subject,created_at) VALUES ('candidate-2','biz-test-01','page-test-01',0,1,'{}','owner-subject','now')").run();
        expect(() => database.prepare("INSERT INTO owner_publication_intents (candidate_id,business_id,page_id,draft_revision,grant_revision,assignment_revision,operation_id,created_by_subject,created_at) VALUES ('candidate-2','biz-test-01','page-test-01',0,0,0,'publish-operation','owner-subject','now')").run()).toThrow();
        database.prepare("INSERT INTO owner_catalog_publications (publication_id,page_id,catalog_revision,payload_key,byte_length,content_sha256,verified_at) VALUES ('pub-test-01','page-test-01',0,'catalogs/page-test-01/hash.json',123,?,'now')").run("a".repeat(64));
        expect(database.prepare("SELECT byte_length FROM owner_catalog_publications WHERE publication_id='pub-test-01';").get())
          .toEqual({ byte_length: 123 });
        expect(() => database.prepare("INSERT INTO owner_catalog_publications (publication_id,page_id,catalog_revision,payload_key,byte_length,content_sha256,verified_at) VALUES ('pub-test-01','page-test-01',0,'another-key',123,'bad-hash','now')").run()).toThrow();
        expect(() => database.prepare("INSERT INTO owner_catalog_publications (publication_id,page_id,catalog_revision,payload_key,byte_length,content_sha256,verified_at) VALUES ('pub-test-01','page-test-01',0,'negative-length',-1,?,'now')").run("b".repeat(64))).toThrow();

        const receiptInsert = database.prepare("INSERT INTO owner_operation_receipts (actor_subject,operation,idempotency_key,request_fingerprint,operation_id,result_json,created_at) VALUES (?,?,?,?,?,?,?)");
        receiptInsert.run("owner-subject", "draft.save", "key-1", "b".repeat(64), "operation-receipt-1", "{\"ok\":true}", "now");
        expect(() => receiptInsert.run("owner-subject", "draft.save", "key-1", "b".repeat(64), "operation-receipt-2", "{\"ok\":true}", "now")).toThrow();
        expect(() => receiptInsert.run("owner-subject", "draft.save", "key-2", "short", "operation-receipt-2", "{\"ok\":true}", "now")).toThrow();
        expect(database.prepare("PRAGMA foreign_key_check;").all()).toEqual([]);
      } finally {
        database.close();
      }
    } finally {
      rmSync(temporaryDirectory, { recursive: true, force: true });
    }
  }, 300_000);
});
