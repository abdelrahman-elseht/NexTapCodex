import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import { issueBootstrapInvitation, reissueBootstrapInvitation, requestD1, validateTarget, verifyBootstrapReadiness } from "../../scripts/cloudflare/phase45-owner-bootstrap.mjs";

const databaseId = "25ce0b82-84e4-49de-8b43-104e0d41d285";
const databaseName = "nextap-phase45-acceptance-20261120-1552-bc4f-db";
const accountId = "a401ce0eabf88b4042e48ba94180234b";
const configText = readFileSync(resolve("infra/cloudflare/phase4-5-owner-acceptance.wrangler.toml"), "utf8");
const cleanDatabaseId = "a1af1415-3373-4d1f-827f-df4844cb2f76";
const cleanDatabaseName = "nextap-phase45-clean-20261127-db";
const cleanConfigText = readFileSync(resolve("infra/cloudflare/phase4-5-owner-clean-20261127.wrangler.toml"), "utf8");
const token = Buffer.alloc(32, 7).toString("base64url");
type SqlParam = string | number | bigint | null | Uint8Array;
const migrations = readdirSync(resolve("infra/cloudflare/d1/migrations"))
  .filter((name) => /^\d{4}_.+\.sql$/.test(name))
  .sort()
  .map((name) => ({ name }));

function validTarget() {
  return validateTarget({ databaseId, databaseName, accountId, configText });
}

function createMigratedDatabase() {
  const database = new DatabaseSync(":memory:");
  database.exec("PRAGMA foreign_keys = ON;");
  for (const migration of readdirSync(resolve("infra/cloudflare/d1/migrations")).filter((name) => name.endsWith(".sql")).sort()) {
    database.exec(readFileSync(resolve("infra/cloudflare/d1/migrations", migration), "utf8"));
  }
  database.exec("CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL);");
  database.exec("CREATE TABLE _cf_KV (key TEXT PRIMARY KEY, value BLOB);");
  const insertMigration = database.prepare("INSERT INTO d1_migrations (name) VALUES (?)");
  for (const migration of migrations) insertMigration.run(migration.name);
  return database;
}

function createD1Batch(database: DatabaseSync) {
  return async (batch: Array<{ sql: string; params: SqlParam[] }>) => {
    database.exec("BEGIN;");
    try {
      const results = batch.map(({ sql, params }, index) => {
        const statement = database.prepare(sql);
        try {
          if (/^\s*SELECT\b/i.test(sql)) return { success: true, results: statement.all(...params) };
          const result = statement.run(...params);
          return { success: true, results: [], meta: { changes: Number(result.changes) } };
        } catch (error) {
          throw new Error(`statement ${index}: ${error instanceof Error ? error.message : "unknown error"}`);
        }
      });
      database.exec("COMMIT;");
      return results;
    } catch (error) {
      database.exec("ROLLBACK;");
      throw error;
    }
  };
}

function insertUnexpectedApplicationRow(database: DatabaseSync, table: string) {
  database.exec("PRAGMA foreign_keys = OFF; PRAGMA ignore_check_constraints = ON;");
  const columns = database.prepare(`PRAGMA table_info("${table}")`).all()
    .filter((column) => Number(column.hidden ?? 0) === 0)
    .filter((column) => Number(column.notnull) === 1 || Number(column.pk) > 0)
    .filter((column) => column.dflt_value === null);
  const names = columns.map((column) => `"${String(column.name)}"`);
  const values = columns.map((column) => /INT/i.test(String(column.type)) ? 1 : `unexpected-${String(column.name)}`);
  database.prepare(`INSERT INTO "${table}" (${names.join(",")}) VALUES (${names.map(() => "?").join(",")})`).run(...values);
}

describe("Phase 4.5 isolated owner bootstrap", () => {
  it("classifies a rejected D1 fetch without exposing provider details", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("hostile provider secret"));
    try {
      await expect(requestD1(validTarget(), "token", [])).rejects.toMatchObject({
        category: "fetch_failed",
        message: "Phase 4.5 D1 request failed. No invitation material was returned.",
      });
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("classifies a non-OK D1 response by numeric status and ignores its body", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("hostile provider secret", { status: 403 }));
    try {
      await expect(requestD1(validTarget(), "token", [])).rejects.toMatchObject({
        category: "http_non_ok_403",
        message: "Phase 4.5 D1 request failed. No invitation material was returned.",
      });
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("includes only a bounded numeric Cloudflare error code from a non-OK JSON body", async () => {
    const sentinel = "hostile-provider-message-token-sentinel";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      errors: [{ code: 7500, message: sentinel }],
    }), { status: 400 }));
    try {
      let caught: unknown;
      try {
        await requestD1(validTarget(), "token", []);
      } catch (error) {
        caught = error;
      }
      expect(caught).toMatchObject({
        category: "http_non_ok_400_cf_7500",
        message: "Phase 4.5 D1 request failed. No invitation material was returned.",
      });
      expect(JSON.stringify(caught)).not.toContain(sentinel);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("retains the fixed HTTP category when a non-OK response body has no bounded numeric code", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      errors: [{ code: "75000000000", message: "hostile provider detail" }],
    }), { status: 400 }));
    try {
      await expect(requestD1(validTarget(), "token", [])).rejects.toMatchObject({
        category: "http_non_ok_400",
        message: "Phase 4.5 D1 request failed. No invitation material was returned.",
      });
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("reports unknown write-batch failures as batch_failed without exposing thrown values", async () => {
    const database = createMigratedDatabase();
    const executeBatch = createD1Batch(database);
    let calls = 0;
    const failingBatch = async (batch: Array<{ sql: string; params: SqlParam[] }>) => {
      calls += 1;
      if (calls === 3) throw { message: "provider credential" };
      return executeBatch(batch);
    };
    try {
      await issueBootstrapInvitation({ target: validTarget(), token, now: "2026-11-20T16:00:00.000Z", executeBatch });
      await expect(reissueBootstrapInvitation({ target: validTarget(), token: Buffer.alloc(32, 10).toString("base64url"),
        now: "2026-11-20T16:01:00.000Z", invitationId: "e4500000-0000-4000-8000-000000000001",
        operationId: "e4500000-0000-4000-8000-000000000002", executeBatch: failingBatch }))
        .rejects.toThrow("Reissue status unconfirmed (batch_failed). Run --preflight before any retry.");
    } finally {
      database.close();
    }
  });

  it("preflights the isolated database with read-only queries", async () => {
    const database = createMigratedDatabase();
    const executeBatch = vi.fn(createD1Batch(database));
    try {
      await expect(verifyBootstrapReadiness({ target: validTarget(), executeBatch })).resolves.toEqual({
        databaseId, databaseName, migrations: 20, ready: true,
      });
      expect(executeBatch).toHaveBeenCalledTimes(2);
      expect(executeBatch.mock.calls.flatMap(([batch]) => batch).every(({ sql }) => /^\s*SELECT\b/i.test(sql))).toBe(true);
      const tableInventoryQuery = executeBatch.mock.calls[0][0][1].sql;
      expect(tableInventoryQuery).toContain("name NOT IN ('_cf_KV', 'd1_migrations')");
      expect(tableInventoryQuery).toContain("name NOT LIKE 'sqlite_%'");
      const applicationTables = database.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT IN ('_cf_KV', 'd1_migrations') ORDER BY name")
        .all().map((row) => String(row.name));
      const countQuery = executeBatch.mock.calls[1][0][0].sql;
      expect(applicationTables.filter((table) => table !== "pages_target_lease")
        .every((table) => countQuery.includes(`AS \"${table}\"`))).toBe(true);
      expect(countQuery).not.toContain("_cf_KV");
      expect(executeBatch.mock.calls[1][0][1].sql).toContain("FROM pages_target_lease");
      expect(database.prepare("SELECT COUNT(*) AS count FROM businesses").get()).toEqual({ count: 0 });
    } finally {
      database.close();
    }
  });

  it("rejects a preflight target containing application rows", async () => {
    const database = createMigratedDatabase();
    database.prepare(`INSERT INTO businesses (id,name,category,status,created_at,updated_at)
      VALUES (?,?,?,?,?,?)`).run("seed", "Seed", "retail", "active", "now", "now");
    try {
      await expect(verifyBootstrapReadiness({ target: validTarget(), executeBatch: createD1Batch(database) }))
        .rejects.toThrow(/contains data beyond its migration-seeded idle lease/);
    } finally {
      database.close();
    }
  });

  it.each([
    ["database ID", { databaseId: "00000000-0000-0000-0000-000000000001" }],
    ["database name", { databaseName: "nextap-staging-core" }],
    ["account ID", { accountId: "00000000000000000000000000000000" }],
  ])("rejects an unexpected %s before D1 access", async (_label, override) => {
    const executeBatch = vi.fn();
    await expect(issueBootstrapInvitation({
      target: { ...validTarget(), ...override }, token, now: "2026-11-20T16:00:00.000Z", executeBatch,
    })).rejects.toThrow(/pinned isolated acceptance database/);
    expect(executeBatch).not.toHaveBeenCalled();
  });

  it("rejects a Wrangler config whose D1 binding differs from the target", () => {
    expect(() => validateTarget({
      databaseId, databaseName, accountId,
      configText: configText.replace(databaseId, "00000000-0000-0000-0000-000000000001"),
    })).toThrow(/does not match the pinned/);
  });

  it("selects the clean-stack config only when its exact D1 identity matches", () => {
    expect(validateTarget({ databaseId: cleanDatabaseId, databaseName: cleanDatabaseName, accountId, configText: cleanConfigText }))
      .toEqual({ databaseId: cleanDatabaseId, databaseName: cleanDatabaseName, accountId });
    expect(() => validateTarget({ databaseId: databaseId, databaseName: cleanDatabaseName, accountId, configText: cleanConfigText }))
      .toThrow(/target identity is not the pinned/);
  });

  it("commits all bootstrap rows in one batch and returns token material only afterward", async () => {
    const database = createMigratedDatabase();
    const executeBatch = createD1Batch(database);

    try {
      const result = await issueBootstrapInvitation({ target: validTarget(), token, now: "2026-11-20T16:00:00.000Z", executeBatch });

      expect(result).toBe(`0.${token}`);
      expect(database.prepare("SELECT token_sha256,email,role FROM owner_invitations").get()).toEqual({
        token_sha256: createHash("sha256").update(token).digest("hex"),
        email: "elsehtabdelrahman@gmail.com",
        role: "owner",
      });
      expect(database.prepare("SELECT grant_revision FROM owner_service_settings").get()).toEqual({ grant_revision: 0 });
      const receipt = database.prepare("SELECT result_json FROM owner_operation_receipts").get();
      expect(receipt).toBeDefined();
      expect(receipt?.result_json).not.toContain(token);
      expect(JSON.parse(String(receipt?.result_json))).toMatchObject({ grantRevision: 0 });
      expect(database.prepare("SELECT action FROM audit_events").get()).toEqual({ action: "owner.bootstrap_invitation_issued" });
      expect(database.prepare("SELECT COUNT(*) AS count FROM businesses").get()).toEqual({ count: 1 });
      expect(database.prepare("SELECT is_active,page_type FROM business_pages").get()).toEqual({ is_active: 0, page_type: "main" });
      expect(database.prepare("SELECT kind,slug FROM slug_registry").get()).toEqual({
        kind: "canonical", slug: "phase45-acceptance-synthetic-owner",
      });
    } finally {
      database.close();
    }
  });

  it("allows only one winner when two invocations race to issue the invitation", async () => {
    const database = createMigratedDatabase();
    const executeBatch = createD1Batch(database);
    try {
      const attempts = await Promise.allSettled([
        issueBootstrapInvitation({ target: validTarget(), token, now: "2026-11-20T16:00:00.000Z", executeBatch }),
        issueBootstrapInvitation({ target: validTarget(), token, now: "2026-11-20T16:00:00.000Z", executeBatch }),
      ]);

      expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(1);
      expect(attempts.filter((attempt) => attempt.status === "rejected")).toHaveLength(1);
      expect(database.prepare("SELECT COUNT(*) AS count FROM owner_invitations").get()).toEqual({ count: 1 });
      expect(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts").get()).toEqual({ count: 1 });
      expect(database.prepare("SELECT COUNT(*) AS count FROM audit_events").get()).toEqual({ count: 1 });
    } finally {
      database.close();
    }
  });

  it("rolls back the issuance batch if the target becomes non-empty after preflight", async () => {
    const database = createMigratedDatabase();
    const executeBatch = createD1Batch(database);
    let batchCount = 0;
    try {
      const injectConcurrentWrite = async (batch: Array<{ sql: string; params: SqlParam[] }>) => {
        batchCount += 1;
        if (batchCount === 3) {
          database.prepare(`INSERT INTO businesses (id,name,category,status,created_at,updated_at)
            VALUES (?,?,?,?,?,?)`).run("concurrent-seed", "Concurrent seed", "retail", "active", "now", "now");
        }
        return executeBatch(batch);
      };

      await expect(issueBootstrapInvitation({
        target: validTarget(), token, now: "2026-11-20T16:00:00.000Z", executeBatch: injectConcurrentWrite,
      })).rejects.toThrow(/CHECK constraint failed/);
      expect(database.prepare("SELECT COUNT(*) AS count FROM businesses").get()).toEqual({ count: 1 });
      for (const table of ["business_pages", "slug_registry", "owner_service_settings", "owner_invitations",
        "owner_operation_receipts", "audit_events"]) {
        expect(database.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get()).toEqual({ count: 0 });
      }
    } finally {
      database.close();
    }
  });

  it("rolls back invitation, receipt, and business rows when the audit write fails", async () => {
    const database = createMigratedDatabase();
    database.exec(`CREATE TRIGGER reject_bootstrap_audit BEFORE INSERT ON audit_events
      WHEN NEW.action='owner.bootstrap_invitation_issued'
      BEGIN SELECT RAISE(ABORT,'injected audit failure'); END;`);
    const executeBatch = createD1Batch(database);
    try {
      await expect(issueBootstrapInvitation({
        target: validTarget(), token, now: "2026-11-20T16:00:00.000Z", executeBatch,
      })).rejects.toThrow("injected audit failure");
      for (const table of ["businesses", "business_pages", "slug_registry", "owner_service_settings",
        "owner_invitations", "owner_operation_receipts", "audit_events"]) {
        expect(database.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get()).toEqual({ count: 0 });
      }
    } finally {
      database.close();
    }
  });

  it("reissues only the synthetic pending invite, invalidating its old digest atomically", async () => {
    const database = createMigratedDatabase();
    const executeBatch = vi.fn(createD1Batch(database));
    const replacementToken = Buffer.alloc(32, 9).toString("base64url");
    try {
      await issueBootstrapInvitation({ target: validTarget(), token, now: "2026-11-20T16:00:00.000Z", executeBatch });
      executeBatch.mockClear();
      const result = await reissueBootstrapInvitation({ target: validTarget(), token: replacementToken,
        now: "2026-11-20T16:01:00.000Z", invitationId: "e4500000-0000-4000-8000-000000000001",
        operationId: "e4500000-0000-4000-8000-000000000002", executeBatch });
      expect(result).toBe(`0.${replacementToken}`);
      expect(executeBatch).toHaveBeenCalledTimes(4);
      const invitations = database.prepare("SELECT id,token_sha256,revoked_at FROM owner_invitations ORDER BY created_at").all();
      expect(invitations).toHaveLength(2);
      expect(invitations[0].token_sha256).toBe(createHash("sha256").update(token).digest("hex"));
      expect(invitations[0].revoked_at).toBe("2026-11-20T16:01:00.000Z");
      expect(invitations[1]).toMatchObject({ id: "e4500000-0000-4000-8000-000000000001",
        token_sha256: createHash("sha256").update(replacementToken).digest("hex"), revoked_at: null });
      expect(database.prepare("SELECT grant_revision FROM owner_service_settings").get()).toEqual({ grant_revision: 0 });
      expect(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts WHERE operation=?").get("owner.bootstrap_invitation_reissue")).toEqual({ count: 1 });
    } finally {
      database.close();
    }
  });

  it("withholds the replacement code when nominal success has a mismatched audit readback", async () => {
    const database = createMigratedDatabase();
    const executeBatch = createD1Batch(database);
    const replacementToken = Buffer.alloc(32, 11).toString("base64url");
    const ids = { invitationId: "e4500000-0000-4000-8000-000000000001", operationId: "e4500000-0000-4000-8000-000000000002" };
    let calls = 0;
    const mismatchedReadback = async (batch: Array<{ sql: string; params: SqlParam[] }>) => {
      calls += 1;
      const results = await executeBatch(batch);
      if (calls === 3) {
        database.prepare("UPDATE audit_events SET details_json='{}' WHERE id=?").run(ids.operationId);
      }
      return results;
    };
    try {
      await issueBootstrapInvitation({ target: validTarget(), token, now: "2026-11-20T16:00:00.000Z", executeBatch });
      await expect(reissueBootstrapInvitation({ target: validTarget(), token: replacementToken,
        now: "2026-11-20T16:01:00.000Z", ...ids, executeBatch: mismatchedReadback }))
        .rejects.toThrow("Reissue status unconfirmed (postcondition_mismatch). Run --preflight before any retry.");
      expect(calls).toBe(4);
      expect(database.prepare("SELECT COUNT(*) AS count FROM owner_invitations").get()).toEqual({ count: 2 });
    } finally {
      database.close();
    }
  });

  it("falls back to a fixed batch category when the batch error category is untrusted", async () => {
    const database = createMigratedDatabase();
    const executeBatch = createD1Batch(database);
    const maliciousCategory = "request_failed sentinel-token-like-secret";
    let calls = 0;
    const maliciousBatch = async (batch: Array<{ sql: string; params: SqlParam[] }>) => {
      calls += 1;
      if (calls === 3) {
        const error = new Error("untrusted provider detail");
        Object.assign(error, { category: maliciousCategory });
        throw error;
      }
      return executeBatch(batch);
    };
    try {
      await issueBootstrapInvitation({ target: validTarget(), token, now: "2026-11-20T16:00:00.000Z", executeBatch });
      const reissueToken = Buffer.alloc(32, 10).toString("base64url");
      const error = await reissueBootstrapInvitation({ target: validTarget(), token: reissueToken,
        now: "2026-11-20T16:01:00.000Z", invitationId: "e4500000-0000-4000-8000-000000000001",
        operationId: "e4500000-0000-4000-8000-000000000002", executeBatch: maliciousBatch })
        .then(() => null, (caught: unknown) => caught);
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toBe("Reissue status unconfirmed (batch_failed). Run --preflight before any retry.");
      expect((error as Error).message).not.toContain(maliciousCategory);
      expect((error as Error).message).not.toContain(reissueToken);
    } finally {
      database.close();
    }
  });

  it("rejects non-fixture state and rolls back a concurrent change before reissue", async () => {
    const database = createMigratedDatabase();
    const executeBatch = createD1Batch(database);
    const reissue = (runner = executeBatch) => reissueBootstrapInvitation({ target: validTarget(), token,
      now: "2026-11-20T16:01:00.000Z", invitationId: "e4500000-0000-4000-8000-000000000001",
      operationId: "e4500000-0000-4000-8000-000000000002", executeBatch: runner });
    try {
      await issueBootstrapInvitation({ target: validTarget(), token, now: "2026-11-20T16:00:00.000Z", executeBatch });
      database.prepare("INSERT INTO businesses (id,name,category,status,created_at,updated_at) VALUES (?,?,?,?,?,?)")
        .run("extra", "Extra", "retail", "active", "now", "now");
      await expect(reissue()).rejects.toThrow(/preflight refused/);
      database.prepare("DELETE FROM businesses WHERE id='extra'").run();
      let calls = 0;
      const race = async (batch: Array<{ sql: string; params: SqlParam[] }>) => {
        calls += 1;
        if (calls === 3) database.prepare("INSERT INTO owner_identities (id,issuer,subject,email,email_key,active,created_at,updated_at) VALUES ('i','x','y','a@b.c','a@b.c',1,'n','n')").run();
        return executeBatch(batch);
      };
      await expect(reissue(race)).rejects.toThrow();
      expect(database.prepare("SELECT COUNT(*) AS count FROM owner_invitations").get()).toEqual({ count: 1 });
      expect(database.prepare("SELECT revoked_at FROM owner_invitations").get()).toEqual({ revoked_at: null });
    } finally {
      database.close();
    }
  });

  it.each([
    ["businesses", "provider_profiles_json", `'{"drift":true}'`],
    ["businesses", "draft_revision", "1"],
    ["businesses", "created_at", "'drift'"],
    ["businesses", "updated_at", "'drift'"],
    ["business_pages", "contact_config_json", `'{"drift":true}'`],
    ["business_pages", "draft_revision", "1"],
    ["business_pages", "parent_page_id", "'other'", true],
    ["business_pages", "branch_name", "'drift'", true],
    ["business_pages", "published_publication_id", "'drift'", true],
    ["business_pages", "has_menu", "1"],
    ["business_pages", "owner_timezone", "'UTC'"],
    ["business_pages", "created_at", "'drift'"],
    ["business_pages", "updated_at", "'drift'"],
    ["slug_registry", "created_at", "'drift'"],
    ["owner_service_settings", "updated_by_subject", "'drift'"],
    ["owner_service_settings", "updated_at", "'drift'"],
  ])("rejects drift in %s.%s during preflight and the atomic guard", async (table, column, value, disableConstraints = false) => {
    const drift = (database: DatabaseSync) => {
      if (disableConstraints) database.exec("PRAGMA foreign_keys = OFF; PRAGMA ignore_check_constraints = ON;");
      database.exec(`UPDATE "${table}" SET "${column}"=${value}`);
    };
    const ids = { invitationId: "e4500000-0000-4000-8000-000000000001", operationId: "e4500000-0000-4000-8000-000000000002" };
    const options = { target: validTarget(), token: Buffer.alloc(32, 8).toString("base64url"),
      now: "2026-11-20T16:01:00.000Z", ...ids };

    const preflightDb = createMigratedDatabase();
    const preflightBatch = vi.fn(createD1Batch(preflightDb));
    try {
      await issueBootstrapInvitation({ target: validTarget(), token, now: "2026-11-20T16:00:00.000Z",
        executeBatch: preflightBatch });
      drift(preflightDb);
      preflightBatch.mockClear();
      await expect(reissueBootstrapInvitation({ ...options, executeBatch: preflightBatch }))
        .rejects.toThrow(/preflight refused/);
      expect(preflightBatch).toHaveBeenCalledTimes(2);
    } finally {
      preflightDb.close();
    }

    const raceDb = createMigratedDatabase();
    const runBatch = createD1Batch(raceDb);
    let calls = 0;
    const raceBatch = async (batch: Array<{ sql: string; params: SqlParam[] }>) => {
      calls += 1;
      if (calls === 3) drift(raceDb);
      return runBatch(batch);
    };
    try {
      await issueBootstrapInvitation({ target: validTarget(), token, now: "2026-11-20T16:00:00.000Z",
        executeBatch: runBatch });
      calls = 0;
      await expect(reissueBootstrapInvitation({ ...options, executeBatch: raceBatch })).rejects.toThrow();
      expect(raceDb.prepare("SELECT revoked_at FROM owner_invitations").get()).toEqual({ revoked_at: null });
      expect(raceDb.prepare("SELECT COUNT(*) AS count FROM owner_invitations").get()).toEqual({ count: 1 });
    } finally {
      raceDb.close();
    }
  });

  it("refuses rows in every unlisted application table before the reissue write batch", async () => {
    const inventoryDb = createMigratedDatabase();
    const unlistedTables = inventoryDb.prepare(`SELECT name FROM sqlite_master
      WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT IN ('_cf_KV','d1_migrations')
      AND name NOT IN ('audit_events','business_pages','businesses','owner_invitations','owner_operation_receipts',
        'owner_service_settings','pages_target_lease','slug_registry') ORDER BY name`).all()
      .map((row) => String(row.name));
    inventoryDb.close();

    for (const table of unlistedTables) {
      const database = createMigratedDatabase();
      const executeBatch = vi.fn(createD1Batch(database));
      try {
        insertUnexpectedApplicationRow(database, table);
        await expect(issueBootstrapInvitation({ target: validTarget(), token, now: "2026-11-20T16:00:00.000Z", executeBatch }))
          .rejects.toThrow(/contains data beyond its migration-seeded idle lease/);
        expect(executeBatch).toHaveBeenCalledTimes(2);
        expect(executeBatch.mock.calls.flatMap(([batch]) => batch).every(({ sql }) => /^\s*SELECT\b/i.test(sql))).toBe(true);
        database.prepare(`DELETE FROM "${table}"`).run();
        database.exec("PRAGMA ignore_check_constraints = OFF; PRAGMA foreign_keys = ON;");

        executeBatch.mockClear();
        await issueBootstrapInvitation({ target: validTarget(), token, now: "2026-11-20T16:00:00.000Z", executeBatch });
        insertUnexpectedApplicationRow(database, table);
        executeBatch.mockClear();
        await expect(reissueBootstrapInvitation({ target: validTarget(), token: Buffer.alloc(32, 8).toString("base64url"),
          now: "2026-11-20T16:01:00.000Z", invitationId: "e4500000-0000-4000-8000-000000000001",
          operationId: "e4500000-0000-4000-8000-000000000002", executeBatch })).rejects.toThrow(/preflight refused/);
        expect(executeBatch).toHaveBeenCalledTimes(2);
        expect(executeBatch.mock.calls.flatMap(([batch]) => batch).every(({ sql }) => /^\s*SELECT\b/i.test(sql))).toBe(true);
      } finally {
        database.close();
      }
    }
  });

  it("refuses a new application table created after the reissue inspection", async () => {
    const database = createMigratedDatabase();
    const executeBatch = createD1Batch(database);
    let calls = 0;
    const createConcurrentTable = async (batch: Array<{ sql: string; params: SqlParam[] }>) => {
      calls += 1;
      if (calls === 3) database.exec("CREATE TABLE late_unexpected_application_state (id TEXT PRIMARY KEY)");
      return executeBatch(batch);
    };
    try {
      await issueBootstrapInvitation({ target: validTarget(), token, now: "2026-11-20T16:00:00.000Z", executeBatch });
      await expect(reissueBootstrapInvitation({ target: validTarget(), token: Buffer.alloc(32, 8).toString("base64url"),
        now: "2026-11-20T16:01:00.000Z", invitationId: "e4500000-0000-4000-8000-000000000001",
        operationId: "e4500000-0000-4000-8000-000000000002", executeBatch: createConcurrentTable })).rejects.toThrow();
      expect(database.prepare("SELECT COUNT(*) AS count FROM owner_invitations").get()).toEqual({ count: 1 });
      expect(database.prepare("SELECT revoked_at FROM owner_invitations").get()).toEqual({ revoked_at: null });
    } finally {
      database.close();
    }
  });

  it.each(["audit_events", "owner_operation_receipts"])("rejects an unrelated %s row before reissue writes", async (table) => {
    const database = createMigratedDatabase();
    const executeBatch = vi.fn(createD1Batch(database));
    try {
      await issueBootstrapInvitation({ target: validTarget(), token, now: "2026-11-20T16:00:00.000Z", executeBatch });
      if (table === "audit_events") {
        database.prepare(`INSERT INTO audit_events (id,actor_subject,action,entity_type,entity_id,details_json,created_at)
          VALUES ('unexpected','operator','unexpected.action','business',NULL,'{}','now')`).run();
      } else {
        database.prepare(`INSERT INTO owner_operation_receipts
          (actor_subject,operation,idempotency_key,request_fingerprint,operation_id,entity_id,result_json,created_at)
          VALUES ('operator','unexpected','unexpected',?, 'unexpected',NULL,'{}','now')`).run("a".repeat(64));
      }
      executeBatch.mockClear();
      await expect(reissueBootstrapInvitation({ target: validTarget(), token: Buffer.alloc(32, 8).toString("base64url"),
        now: "2026-11-20T16:01:00.000Z", invitationId: "e4500000-0000-4000-8000-000000000001",
        operationId: "e4500000-0000-4000-8000-000000000002", executeBatch })).rejects.toThrow(/preflight refused/);
      expect(executeBatch).toHaveBeenCalledTimes(2);
    } finally {
      database.close();
    }
  });

  it("confirms a committed response loss from the exact persisted reissue records", async () => {
    const database = createMigratedDatabase();
    const executeBatch = createD1Batch(database);
    const ids = { invitationId: "e4500000-0000-4000-8000-000000000001", operationId: "e4500000-0000-4000-8000-000000000002" };
    try {
      await issueBootstrapInvitation({ target: validTarget(), token, now: "2026-11-20T16:00:00.000Z", executeBatch });
      const replacementToken = Buffer.alloc(32, 10).toString("base64url");
      let calls = 0;
      const losesResponse = async (batch: Array<{ sql: string; params: SqlParam[] }>) => {
        calls += 1;
        const result = await executeBatch(batch);
        if (calls === 3) throw new Error("response lost after commit");
        return result;
      };
      await expect(reissueBootstrapInvitation({ target: validTarget(), token: replacementToken, now: "2026-11-20T16:01:00.000Z", ...ids,
        executeBatch: losesResponse })).resolves.toBe(`0.${replacementToken}`);
      expect(calls).toBe(4);
      expect(database.prepare("SELECT COUNT(*) AS count FROM owner_invitations").get()).toEqual({ count: 2 });
    } finally {
      database.close();
    }
  });

  it.each([
    ["guard metadata", (results: Array<Record<string, unknown>>) => { results[0].meta = { changes: 1 }; }],
    ["write metadata", (results: Array<Record<string, unknown>>) => { results[1].meta = { changes: 0 }; }],
    ["result count", (results: Array<Record<string, unknown>>) => { results.pop(); }],
    ["statement status", (results: Array<Record<string, unknown>>) => { results[4].success = false; }],
  ])("confirms a complete reissue after altered %s only when persisted operation records prove it", async (_case, alter) => {
    const database = createMigratedDatabase();
    const executeBatch = createD1Batch(database);
    const replacementToken = Buffer.alloc(32, 13).toString("base64url");
    const ids = { invitationId: "e4500000-0000-4000-8000-000000000001", operationId: "e4500000-0000-4000-8000-000000000002" };
    let calls = 0;
    const alteredResponse = async (batch: Array<{ sql: string; params: SqlParam[] }>) => {
      calls += 1;
      const results = await executeBatch(batch);
      if (calls === 3) alter(results as Array<Record<string, unknown>>);
      return results;
    };
    try {
      await issueBootstrapInvitation({ target: validTarget(), token, now: "2026-11-20T16:00:00.000Z", executeBatch });
      await expect(reissueBootstrapInvitation({ target: validTarget(), token: replacementToken,
        now: "2026-11-20T16:01:00.000Z", ...ids, executeBatch: alteredResponse })).resolves.toBe(`0.${replacementToken}`);
      expect(database.prepare("SELECT COUNT(*) AS count FROM owner_invitations").get()).toEqual({ count: 2 });
      expect(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts WHERE operation=?").get("owner.bootstrap_invitation_reissue"))
        .toEqual({ count: 1 });
      expect(database.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action='owner.bootstrap_invitation_reissued'").get())
        .toEqual({ count: 1 });
    } finally {
      database.close();
    }
  });

  it.each([
    ["guard_mismatch", (results: Array<Record<string, unknown>>) => { results[0].meta = { changes: 1 }; }],
    ["write_count_mismatch", (results: Array<Record<string, unknown>>) => { results[1].meta = { changes: 0 }; }],
    ["response_invalid", (results: Array<Record<string, unknown>>) => { results.pop(); }],
    ["statement_failed", (results: Array<Record<string, unknown>>) => { results[4].success = false; }],
  ])("withholds invitation material after %s when postcondition records do not prove commit", async (category, alter) => {
    const database = createMigratedDatabase();
    const executeBatch = createD1Batch(database);
    const ids = { invitationId: "e4500000-0000-4000-8000-000000000001", operationId: "e4500000-0000-4000-8000-000000000002" };
    let calls = 0;
    const uncommittedAlteredResponse = async (batch: Array<{ sql: string; params: SqlParam[] }>) => {
      calls += 1;
      if (calls !== 3) return executeBatch(batch);
      const results = batch.map((_statement, index) => ({ success: true, results: [], meta: { changes: index === 0 ? 0 : 1 } }));
      alter(results);
      return results;
    };
    try {
      await issueBootstrapInvitation({ target: validTarget(), token, now: "2026-11-20T16:00:00.000Z", executeBatch });
      await expect(reissueBootstrapInvitation({ target: validTarget(), token: Buffer.alloc(32, 14).toString("base64url"),
        now: "2026-11-20T16:01:00.000Z", ...ids, executeBatch: uncommittedAlteredResponse }))
        .rejects.toThrow(new RegExp(`status unconfirmed \\(${category}\\)`));
      expect(database.prepare("SELECT COUNT(*) AS count FROM owner_invitations").get()).toEqual({ count: 1 });
    } finally {
      database.close();
    }
  });

  it("rolls back revocation and insertion when the reissue audit write fails", async () => {
    const database = createMigratedDatabase();
    const executeBatch = createD1Batch(database);
    try {
      await issueBootstrapInvitation({ target: validTarget(), token, now: "2026-11-20T16:00:00.000Z", executeBatch });
      database.exec(`CREATE TRIGGER reject_reissue_audit BEFORE INSERT ON audit_events
        WHEN NEW.action='owner.bootstrap_invitation_reissued'
        BEGIN SELECT RAISE(ABORT,'injected reissue audit failure'); END;`);
      await expect(reissueBootstrapInvitation({ target: validTarget(), token: Buffer.alloc(32, 12).toString("base64url"),
        now: "2026-11-20T16:01:00.000Z", invitationId: "e4500000-0000-4000-8000-000000000001",
        operationId: "e4500000-0000-4000-8000-000000000002", executeBatch })).rejects.toThrow(/status unconfirmed/);
      expect(database.prepare("SELECT COUNT(*) AS count FROM owner_invitations").get()).toEqual({ count: 1 });
      expect(database.prepare("SELECT revoked_at FROM owner_invitations").get()).toEqual({ revoked_at: null });
      expect(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts WHERE operation=?")
        .get("owner.bootstrap_invitation_reissue")).toEqual({ count: 0 });
    } finally {
      database.close();
    }
  });
});
