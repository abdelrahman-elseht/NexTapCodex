import { describe, expect, it, vi } from "vitest";
import type { D1Database } from "@cloudflare/workers-types";
import { deliverInvitation, prepareInvitationDelivery } from "../../workers/phase1-foundation/src/domain/invitation-delivery";

class Statement {
  values: unknown[] = [];
  constructor(readonly sql: string, private readonly db: FakeDb) {}
  bind(...values: unknown[]) { this.values = values; return this; }
  async first() { return this.db.row; }
  async run() { this.db.updates.push({ sql: this.sql, values: this.values }); return { success: true, meta: { changes: 1 } }; }
}
class FakeDb {
  row: Record<string, unknown> | null = null;
  updates: Array<{ sql: string; values: unknown[] }> = [];
  prepare(sql: string) { return new Statement(sql, this); }
}
const asDb = (db: FakeDb) => db as unknown as D1Database;

describe("invitation delivery outbox", () => {
  it.each([
    "javascript:alert(1)//{{token}}",
    "http://owner.test/invite/{{token}}",
    "https://user:pass@owner.test/invite/{{token}}",
    "https://{{token}}.owner.test/invite",
    "https://owner.test/invite?{{token}}=accept",
    "https://owner.test/invite/{{token}}#fragment",
    "https://owner.test/invite/{{token}}/{{other}}",
    "https://owner.test/invite/{{token}}\n",
    "not a url/{{token}}",
  ])("rejects unsafe invitation URL template %s", async (template) => {
    await expect(prepareInvitationDelivery({ INVITATION_TOKEN_ENCRYPTION_KEY: "test-key", OWNER_INVITATION_URL_TEMPLATE: template }, asDb(new FakeDb()), {
      invitationId: "a".repeat(64), businessId: "biz-1", recipientEmail: "person@example.com", token: "token", expiresAt: "2027-01-01T00:00:00.000Z",
    })).rejects.toThrow("OWNER_INVITATION_URL_TEMPLATE_invalid");
  });

  it("accepts a configured HTTPS owner origin with the token in a path or query value", async () => {
    for (const template of ["https://owner.test/invite/{{token}}", "https://owner.test/invite?token={{token}}"] ) {
      await expect(prepareInvitationDelivery({ INVITATION_TOKEN_ENCRYPTION_KEY: "test-key", OWNER_INVITATION_URL_TEMPLATE: template }, asDb(new FakeDb()), {
        invitationId: "a".repeat(64), businessId: "biz-1", recipientEmail: "person@example.com", token: "safe/token", expiresAt: "2027-01-01T00:00:00.000Z",
      })).resolves.toBeDefined();
    }
  });

  it("persists an authenticated encrypted envelope without token or URL plaintext", async () => {
    const db = new FakeDb();
    const token = "secret-token-value";
    const prepared = await prepareInvitationDelivery({ INVITATION_TOKEN_ENCRYPTION_KEY: "test-key", OWNER_INVITATION_URL_TEMPLATE: "https://owners.example/invite/{{token}}" }, asDb(db), {
      invitationId: "a".repeat(64), businessId: "biz-1", recipientEmail: "person@example.com", token, expiresAt: "2027-01-01T00:00:00.000Z", now: new Date("2026-12-01T00:00:00.000Z"),
    });
    const statement = prepared.statement as unknown as Statement;
    const stored = String(statement.values[3]);
    expect(stored).not.toContain(token);
    expect(stored).not.toContain("person@example.com");
    expect(stored).not.toContain("owners.example");
    expect(statement.sql).not.toContain("recipient_email");
    expect(prepared.idempotencyKey).toContain(prepared.eventId);
  });

  it("uses the stable provider idempotency key and records a successful delivery", async () => {
    const db = new FakeDb();
    db.row = { event_id: "evt", encrypted_envelope: "{}", idempotency_key: "idem", status: "pending", attempts: 0, created_at: "2026-12-01T00:00:00.000Z" };
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      expect(new Headers(init?.headers).get("Idempotency-Key")).toBe("idem");
      return new Response(JSON.stringify({ id: "re_123" }), { status: 200 });
    });
    const decryptable = await prepareInvitationDelivery({ INVITATION_TOKEN_ENCRYPTION_KEY: "test-key", OWNER_INVITATION_URL_TEMPLATE: "https://owners.example/{{token}}" }, asDb(db), {
      invitationId: "a".repeat(64), businessId: "biz-1", recipientEmail: "person@example.com", token: "token", expiresAt: "2027-01-01T00:00:00.000Z", now: new Date("2026-12-01T00:00:00.000Z"),
    });
    db.row.encrypted_envelope = String((decryptable.statement as unknown as Statement).values[3]);
    const result = await deliverInvitation({ RESEND_API_KEY: "fake", RESEND_FROM: "NexTap <noreply@example.com>", INVITATION_TOKEN_ENCRYPTION_KEY: "test-key" }, asDb(db), "evt", fetcher, new Date("2026-12-01T00:01:00.000Z"));
    expect(result).toEqual({ eventId: "evt", status: "sent", providerMessageId: "re_123" });
    expect(db.updates[0]?.sql).toContain("status='sent'");
  });

  it("does not retry an ambiguous event beyond the provider's dedupe window", async () => {
    const db = new FakeDb();
    db.row = { event_id: "evt", encrypted_envelope: "{}", idempotency_key: "idem", status: "failed", attempts: 1, created_at: "2026-12-01T00:00:00.000Z" };
    const fetcher = vi.fn();
    const result = await deliverInvitation({ RESEND_API_KEY: "fake", RESEND_FROM: "noreply@example.com", INVITATION_TOKEN_ENCRYPTION_KEY: "key" }, asDb(db), "evt", fetcher, new Date("2026-12-02T00:00:00.000Z"));
    expect(result).toEqual({ eventId: "evt", status: "unknown", errorClass: "provider_window_expired" });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
