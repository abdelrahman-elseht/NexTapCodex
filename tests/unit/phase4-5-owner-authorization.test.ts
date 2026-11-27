import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { authorizeOwnerPageOperation, canGrantCapabilities } from "../../workers/phase1-foundation/src/owner-service/authorization/index";
import type {
  AuthorizeOwnerPageOperationInput,
  OwnerExpectedRevisions,
  OwnerPageCapability,
} from "../../workers/phase1-foundation/src/owner-service/authorization/index";
import type { D1Database, D1PreparedStatement, D1Result } from "../../workers/phase1-foundation/src";

const databases: DatabaseSync[] = [];
const ownerIdentity = { issuer: "https://access.example", subject: "owner-subject" };
const staffIdentity = { issuer: "https://access.example", subject: "staff-subject" };
const businessId = "business-a";
const pageId = "page-a";

afterEach(() => {
  for (const database of databases.splice(0)) database.close();
});

describe("Phase 4.5 owner page authorization", () => {
  it("fails closed when the owner-service switch is absent or disabled", async () => {
    const database = seededDatabase();
    const d1 = sqliteD1(database);
    expect(await authorize(d1)).toEqual({ ok: false, code: "service_disabled" });

    enableOwnerService(database);
    database.prepare("UPDATE owner_service_settings SET enabled=0 WHERE business_id=?").run(businessId);
    expect(await authorize(d1)).toEqual({ ok: false, code: "service_disabled" });
  });

  it("requires the exact active issuer and subject identity", async () => {
    const database = seededDatabase({ enabled: true });
    const d1 = sqliteD1(database);
    database.prepare("UPDATE owner_identities SET active=0 WHERE subject=?").run(ownerIdentity.subject);
    expect(await authorize(d1)).toEqual({ ok: false, code: "identity_inactive" });

    database.prepare("UPDATE owner_identities SET active=1 WHERE subject=?").run(ownerIdentity.subject);
    expect(await authorize(d1, { ...ownerIdentity, issuer: "https://other-issuer.example" }))
      .toEqual({ ok: false, code: "identity_inactive" });
  });

  it("requires an active business membership and distinguishes an inactive membership", async () => {
    const database = seededDatabase({ enabled: true });
    const d1 = sqliteD1(database);
    database.prepare("UPDATE owner_memberships SET active=0 WHERE id='owner-membership'").run();
    expect(await authorize(d1)).toEqual({ ok: false, code: "membership_inactive" });

    expect(await authorize(d1, staffIdentity)).toEqual({ ok: false, code: "identity_inactive" });
  });

  it("grants owner membership page authority and requires explicit exact staff grants", async () => {
    const database = seededDatabase({ enabled: true });
    const d1 = sqliteD1(database);
    expect(await authorize(d1, ownerIdentity, ["page:read", "page:preview", "business:staff_manage"]))
      .toMatchObject({ ok: true, context: { role: "owner", businessId, pageId } });

    addStaff(database);
    grant(database, "staff-membership", "page-a", "page:read");
    expect(await authorize(d1, staffIdentity, ["page:read"])).toMatchObject({ ok: true, context: { role: "staff" } });
    expect(await authorize(d1, staffIdentity, ["page:preview"])).toEqual({ ok: false, code: "forbidden" });
    expect(await authorize(d1, staffIdentity, ["page:read", "page:preview"]))
      .toEqual({ ok: false, code: "forbidden" });
  });

  it("keeps business and page scopes isolated", async () => {
    const database = seededDatabase({ enabled: true });
    const d1 = sqliteD1(database);
    expect(await authorize(d1, ownerIdentity, ["page:read"], { businessId: "business-b" }))
      .toEqual({ ok: false, code: "page_not_found" });
    expect(await authorize(d1, ownerIdentity, ["page:read"], { pageId: "page-b" }))
      .toEqual({ ok: false, code: "page_not_found" });

    addSecondBusinessPage(database);
    addStaff(database);
    grant(database, "staff-membership", "page-a", "page:read");
    expect(await authorize(d1, staffIdentity, ["page:read"], { pageId: "page-b" }))
      .toEqual({ ok: false, code: "forbidden" });
  });

  it("requires the requested module to be assigned and checks the exact assignment", async () => {
    const database = seededDatabase({ enabled: true });
    const d1 = sqliteD1(database);
    expect(await authorize(d1, ownerIdentity, ["page:read"], { requiredModuleId: "catalog" }))
      .toEqual({ ok: false, code: "module_unassigned" });

    database.prepare("INSERT INTO page_module_assignments (business_id,page_id,module_id,assigned,updated_by_subject,updated_at) VALUES (?,?, 'catalog',1,'admin','now')")
      .run(businessId, pageId);
    expect(await authorize(d1, ownerIdentity, ["page:read"], { requiredModuleId: "catalog" }))
      .toMatchObject({ ok: true, context: { assignments: { catalog: { assigned: true, revision: 0 } } } });
  });

  it("fences supplied revisions and treats a missing assignment revision row as zero", async () => {
    const database = seededDatabase({ enabled: true });
    const d1 = sqliteD1(database);
    expect(await authorize(d1, ownerIdentity, ["page:read"], {
      expectedRevisions: { draft: 0, page: 0, grant: 0, assignment: 0 },
    })).toMatchObject({ ok: true, context: { assignmentRevision: 0 } });

    expect(await authorize(d1, ownerIdentity, ["page:read"], { expectedRevisions: { assignment: 1 } }))
      .toEqual({ ok: false, code: "revision_conflict" });
    expect(await authorize(d1, ownerIdentity, ["page:read"], { expectedRevisions: { grant: 2 } }))
      .toEqual({ ok: false, code: "revision_conflict" });

    database.prepare("UPDATE owner_page_drafts SET revision=1 WHERE page_id=?").run(pageId);
    expect(await authorize(d1, ownerIdentity, ["page:read"], { expectedRevisions: { draft: 0 } }))
      .toEqual({ ok: false, code: "revision_conflict" });
  });

  it("checks the explicit assignment revision when every module row is absent", async () => {
    const database = seededDatabase({ enabled: true });
    database.prepare(`INSERT INTO page_assignment_revisions (page_id,business_id,revision,updated_by_subject,updated_at)
      VALUES (?, ?, 7, 'admin', 'now')`).run(pageId, businessId);
    const d1 = sqliteD1(database);

    expect(await authorize(d1)).toMatchObject({
      ok: true,
      context: { assignmentRevision: 7, assignments: {} },
    });
    expect(await authorize(d1, ownerIdentity, ["page:read"], {
      expectedRevisions: { assignment: 6 },
    })).toEqual({ ok: false, code: "revision_conflict" });
  });

  it("requires every current revision fence for mutation authorization", async () => {
    const database = seededDatabase({ enabled: true });
    const d1 = sqliteD1(database);
    const currentRevisions = { draft: 0, page: 0, grant: 0, assignment: 0 };

    expect(await authorize(d1, ownerIdentity, ["page:read"], {
      operation: "mutation",
      expectedRevisions: currentRevisions,
    })).toMatchObject({ ok: true });

    for (const missingFence of Object.keys(currentRevisions) as (keyof OwnerExpectedRevisions)[]) {
      const expectedRevisions = { ...currentRevisions };
      delete expectedRevisions[missingFence];
      expect(await authorize(d1, ownerIdentity, ["page:read"], {
        operation: "mutation",
        expectedRevisions,
      })).toEqual({ ok: false, code: "revision_conflict" });
    }

    database.prepare("UPDATE business_pages SET draft_revision=1 WHERE id=?").run(pageId);
    expect(await authorize(d1, ownerIdentity, ["page:read"], {
      operation: "mutation",
      expectedRevisions: currentRevisions,
    })).toEqual({ ok: false, code: "revision_conflict" });
  });

  it("keeps owner-only authority above staff grants", async () => {
    const database = seededDatabase({ enabled: true });
    addStaff(database);
    grant(database, "staff-membership", pageId, "page:read");
    const d1 = sqliteD1(database);
    const staffResult = await authorize(d1, staffIdentity, ["page:read"]);
    const ownerResult = await authorize(d1, ownerIdentity, ["page:read"]);
    expect(staffResult.ok && canGrantCapabilities(staffResult.context, ["page:preview"])).toBe(false);
    expect(staffResult.ok && canGrantCapabilities(staffResult.context, ["business:staff_manage"])).toBe(false);
    expect(ownerResult.ok && canGrantCapabilities(ownerResult.context, ["page:preview", "page:read"])).toBe(true);
  });

  it("returns safe denials and performs no writes", async () => {
    const database = seededDatabase({ enabled: true });
    const d1 = sqliteD1(database);
    const result = await authorize(d1, { issuer: ownerIdentity.issuer, subject: "unknown-secret-subject" });
    expect(result).toEqual({ ok: false, code: "identity_inactive" });
    expect(JSON.stringify(result)).not.toContain("unknown-secret-subject");
    expect(d1.writeCalls()).toBe(0);
    expect((await authorize(d1, ownerIdentity, ["page:read"])).ok).toBe(true);
    expect(d1.writeCalls()).toBe(0);
  });

  it("fails closed when a D1 authorization query reports storage failure", async () => {
    const database = seededDatabase({ enabled: true });
    const d1 = sqliteD1(database, { failedQuery: "SELECT capability FROM owner_page_grants" });

    expect(await authorize(d1)).toEqual({ ok: false, code: "storage_unavailable" });
    expect(d1.writeCalls()).toBe(0);
  });
});

type AuthorizeOverrides = {
  businessId?: string;
  pageId?: string;
  requiredModuleId?: string;
  operation?: "read" | "mutation";
  expectedRevisions?: Partial<OwnerExpectedRevisions>;
};

function authorize(
  db: D1Database,
  identity = ownerIdentity,
  requiredCapabilities: readonly OwnerPageCapability[] = ["page:read"],
  overrides: AuthorizeOverrides = {},
) {
  return authorizeOwnerPageOperation({
    db,
    identity,
    businessId,
    pageId,
    requiredCapabilities,
    operation: overrides.operation ?? "read",
    ...overrides,
  } as AuthorizeOwnerPageOperationInput);
}

function seededDatabase(options: { enabled?: boolean } = {}): DatabaseSync {
  const database = new DatabaseSync(":memory:", { enableForeignKeyConstraints: true });
  databases.push(database);
  const migrations = [
    "0001_phase1_core_schema.sql", "0002_permanent_slug_aliases.sql", "0003_approved_page_publication_contracts.sql",
    "0004_admin_staff_capabilities.sql", "0005_phase2_profile_feature_sections.sql", "0006_card_batch_codes.sql",
    "0007_publication_candidates.sql", "0008_phase4_5_owner_service.sql",
  ];
  for (const migration of migrations) database.exec(readFileSync(`infra/cloudflare/d1/migrations/${migration}`, "utf8"));
  database.prepare("INSERT INTO businesses (id,name,created_at,updated_at) VALUES (?, 'Fixture', 'now','now')").run(businessId);
  database.prepare("INSERT INTO business_pages (id,business_id,page_type,template,created_at,updated_at) VALUES (?,?,'main','professional','now','now')")
    .run(pageId, businessId);
  database.prepare("INSERT INTO owner_identities (id,issuer,subject,email,email_key,created_at,updated_at) VALUES ('owner-identity',?,?, 'owner@example.com','owner@example.com','now','now')")
    .run(ownerIdentity.issuer, ownerIdentity.subject);
  database.prepare("INSERT INTO owner_memberships (id,business_id,identity_id,role,created_at,updated_at) VALUES ('owner-membership',?,'owner-identity','owner','now','now')")
    .run(businessId);
  database.prepare("INSERT INTO owner_page_drafts (page_id,business_id,updated_by_subject,updated_at) VALUES (?,?,'owner-subject','now')")
    .run(pageId, businessId);
  if (options.enabled) enableOwnerService(database);
  return database;
}

function enableOwnerService(database: DatabaseSync): void {
  database.prepare("INSERT INTO owner_service_settings (business_id,enabled,updated_by_subject,updated_at) VALUES (?,1,'admin','now')")
    .run(businessId);
}

function addStaff(database: DatabaseSync): void {
  database.prepare("INSERT INTO owner_identities (id,issuer,subject,email,email_key,created_at,updated_at) VALUES ('staff-identity',?,?, 'staff@example.com','staff@example.com','now','now')")
    .run(staffIdentity.issuer, staffIdentity.subject);
  database.prepare("INSERT INTO owner_memberships (id,business_id,identity_id,role,created_at,updated_at) VALUES ('staff-membership',?,'staff-identity','staff','now','now')")
    .run(businessId);
}

function grant(database: DatabaseSync, membershipId: string, targetPageId: string, capability: string): void {
  database.prepare("INSERT INTO owner_page_grants (membership_id,business_id,page_id,capability,granted_by_subject,created_at) VALUES (?,?,?,?, 'owner-subject','now')")
    .run(membershipId, businessId, targetPageId, capability);
}

function addSecondBusinessPage(database: DatabaseSync): void {
  database.prepare("INSERT INTO business_pages (id,business_id,page_type,branch_name,template,created_at,updated_at) VALUES ('page-b',?,'branch','Second','professional','now','now')").run(businessId);
}

function sqliteD1(
  database: DatabaseSync,
  options: { failedQuery?: string } = {},
): D1Database & { writeCalls(): number } {
  let writes = 0;
  const prepare = (sql: string): D1PreparedStatement => {
    let values: unknown[] = [];
    const statement: D1PreparedStatement = {
      bind: (...input) => { values = input; return statement; },
      first: async <T>() => database.prepare(sql).get(...values as never[]) as T | undefined ?? null,
      all: async <T>() => options.failedQuery && sql.startsWith(options.failedQuery)
        ? { success: false, results: [], meta: meta() }
        : { success: true, results: database.prepare(sql).all(...values as never[]) as T[], meta: meta() },
      run: async <T>() => {
        writes += 1;
        const result = database.prepare(sql).run(...values as never[]);
        return { success: true, results: [], meta: { ...meta(), changes: Number(result.changes) } } as D1Result<T>;
      },
    };
    return statement;
  };
  return {
    prepare,
    batch: async <T>(statements: D1PreparedStatement[]) => {
      writes += statements.length;
      const results: D1Result<T>[] = [];
      for (const statement of statements) results.push(await statement.run<T>());
      return results;
    },
    writeCalls: () => writes,
  };
  function meta() { return { changes: 0, duration: 0, last_row_id: 0, rows_read: 0, rows_written: 0 }; }
}
