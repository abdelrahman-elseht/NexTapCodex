import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handleOwnerRoute } from "../../workers/phase1-foundation/src/owner-service/routes";
import type { D1Database, D1PreparedStatement, D1Result, Env } from "../../workers/phase1-foundation/src";

const owner = { issuer: "https://access.example.test", subject: "owner-subject" };
const databases: DatabaseSync[] = [];

afterEach(() => {
  for (const database of databases.splice(0)) database.close();
  vi.unstubAllGlobals();
});

describe("Phase 4.5 owner staff invitation contract", () => {
  it("creates a page-scoped staff invitation through the owner API", async () => {
    const database = seededDatabase();
    const deliveries: Array<{ to: string[]; text: string; from: string }> = [];
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body)) as { to: string[]; text: string; from: string };
      expect(payload.to).toEqual(["editor@example.test"]);
      expect(payload.from).toBe("NexTap <owner@example.test>");
      expect(payload.text).toContain("Sign in with this email");
      deliveries.push(payload);
      return new Response(JSON.stringify({ id: "email-id" }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const env = {
      NEXTAP_DB: sqliteD1(database),
      RESEND_API_KEY: "test-key",
      OWNER_INVITATION_FROM: "NexTap <owner@example.test>",
    } as unknown as Env;
    const request = () => new Request("https://owner.example.test/owner/invitations", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": "staff-invitation-1" },
        body: JSON.stringify({
          businessId: "business-a",
          role: "staff",
          email: "editor@example.test",
          pageIds: ["page-main"],
          capabilities: ["page:read", "links:edit"],
          expectedGrantRevision: 7,
        }),
      });
    const response = await handleOwnerRoute(request(), env, async () => owner);
    const replay = await handleOwnerRoute(request(), env, async () => owner);

    expect(response?.status).toBe(200);
    expect(replay?.status).toBe(200);
    const issued = await response?.json() as { invitationId: string };
    expect(issued).toMatchObject({ invitationId: expect.any(String) });
    await expect(replay?.json()).resolves.toMatchObject({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const oldDigest = String(database.prepare("SELECT token_sha256 FROM owner_invitations WHERE id=?").get(issued.invitationId)?.token_sha256);
    const resent = await handleOwnerRoute(new Request(`https://owner.example.test/owner/invitations/${issued.invitationId}/resend`, {
      method: "POST",
      headers: { "idempotency-key": "staff-resend-1", "x-owner-expected-grant-revision": "8" },
    }), env, async () => owner);
    expect(resent?.status).toBe(200);
    const resentBody = await resent?.json() as { invitationId: string };
    expect(resentBody.invitationId).not.toBe(issued.invitationId);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const resendReplay = await handleOwnerRoute(new Request(`https://owner.example.test/owner/invitations/${issued.invitationId}/resend`, {
      method: "POST",
      headers: { "idempotency-key": "staff-resend-1", "x-owner-expected-grant-revision": "8" },
    }), env, async () => owner);
    expect(resendReplay?.status).toBe(200);
    await expect(resendReplay?.json()).resolves.toMatchObject({ invitationId: resentBody.invitationId });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(deliveries[0].text).not.toBe(deliveries[1].text);
    expect(database.prepare("SELECT revoked_at FROM owner_invitations WHERE id=?").get(issued.invitationId)?.revoked_at).toBeTruthy();
    const newDigest = String(database.prepare("SELECT token_sha256 FROM owner_invitations WHERE id=?").get(resentBody.invitationId)?.token_sha256);
    expect(newDigest).not.toBe(oldDigest);
    expect(database.prepare("SELECT grant_revision FROM owner_service_settings WHERE business_id='business-a'").get())
      .toEqual({ grant_revision: 9 });
    expect(database.prepare("SELECT business_id, email, role, redeemed_at FROM owner_invitations").get())
      .toMatchObject({ business_id: "business-a", email: "editor@example.test", role: "staff", redeemed_at: null });
    expect(database.prepare("SELECT grant_revision FROM owner_service_settings WHERE business_id='business-a'").get())
      .toEqual({ grant_revision: 9 });
    expect(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts WHERE operation='owner.issue_invitation'").get())
      .toEqual({ count: 1 });
    expect(database.prepare("SELECT details_json FROM audit_events WHERE action='owner.invitation_issued'").get())
      .toEqual({ details_json: JSON.stringify({ businessId: "business-a", role: "staff" }) });
  });
});

function seededDatabase(): DatabaseSync {
  const database = new DatabaseSync(":memory:", { enableForeignKeyConstraints: true });
  databases.push(database);
  const migrations = readdirSync("infra/cloudflare/d1/migrations")
    .filter((name) => /^\d{4}_.+\.sql$/.test(name))
    .sort();
  for (const name of migrations) {
    database.exec(readFileSync(`infra/cloudflare/d1/migrations/${name}`, "utf8"));
  }
  database.prepare("INSERT INTO businesses (id,name,category,status,created_at,updated_at) VALUES ('business-a','Fixture','services','active','now','now')").run();
  database.prepare("INSERT INTO business_pages (id,business_id,page_type,template,created_at,updated_at) VALUES ('page-main','business-a','main','professional','now','now')").run();
  database.prepare("INSERT INTO owner_identities (id,issuer,subject,email,email_key,created_at,updated_at) VALUES ('owner-id',?,?, 'owner@example.test','owner@example.test','now','now')")
    .run(owner.issuer, owner.subject);
  database.prepare("INSERT INTO owner_memberships (id,business_id,identity_id,role,created_at,updated_at) VALUES ('owner-membership','business-a','owner-id','owner','now','now')").run();
  database.prepare("INSERT INTO owner_service_settings (business_id,enabled,grant_revision,updated_by_subject,updated_at) VALUES ('business-a',1,7,'admin','now')").run();
  return database;
}

function sqliteD1(database: DatabaseSync): D1Database {
  const prepare = (sql: string): D1PreparedStatement => {
    let values: unknown[] = [];
    const statement: D1PreparedStatement = {
      bind: (...input) => { values = input; return statement; },
      first: async <T>() => database.prepare(sql).get(...values as never[]) as T | undefined ?? null,
      all: async <T>() => ({ success: true, results: database.prepare(sql).all(...values as never[]) as T[], meta: meta() }),
      run: async <T>() => {
        const response = database.prepare(sql).run(...values as never[]);
        return { success: true, results: [], meta: { ...meta(), changes: Number(response.changes) } } as D1Result<T>;
      },
    };
    return statement;
  };
  return { prepare, batch: async <T>(statements: D1PreparedStatement[]) => {
    database.exec("BEGIN");
    try {
      const results: D1Result<T>[] = [];
      for (const statement of statements) results.push(await statement.run<T>());
      database.exec("COMMIT");
      return results;
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
  } };
}

function meta() {
  return { changes: 0, duration: 0, last_row_id: 0, rows_read: 0, rows_written: 0 };
}
