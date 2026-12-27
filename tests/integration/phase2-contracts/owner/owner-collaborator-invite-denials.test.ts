// Only the business's owner may invite, resend, cancel or see the team. A signed-in person with no place in the business,
// a helper of it (even with every right an owner can hand out) and the owner or helper of another business are refused,
// and nothing is written or emailed.
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../../../workers/phase1-foundation/src/index";
import { ownerDelegableCapabilities } from "../../../../workers/phase1-foundation/src/domain/owner-grants";
import type { Env } from "../../../../workers/phase1-foundation/src/env";

const migrations = resolve("infra/cloudflare/d1/migrations");
const issuer = "https://owner.cloudflareaccess.com";
const signedIn = (name: string) => ({ "content-type": "application/json", "x-local-test-owner": `${name}-subject`,
  "x-local-test-owner-email": `${name}@example.test`, "x-owner-service-revision": "2" });

describe("who may not use a business's invitations", () => {
  let miniflare: Miniflare;
  let env: Env;
  let DB: Env["DB"];
  const mail = vi.fn(async () => new Response(JSON.stringify({ id: "email-1" }), { status: 200, headers: { "content-type": "application/json" } }));

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "owner-invite-denials" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false",
      OWNER_ACCESS_ISSUER: issuer, OWNER_ACCESS_AUD: "owner-audience", DB,
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"],
      PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
      ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"],
      INVITATION_TOKEN_ENCRYPTION_KEY: "local-token-key", OWNER_INVITATION_URL_TEMPLATE: "https://owner.example/invite/{{token}}",
      RESEND_API_KEY: "re_test", RESEND_FROM: "NexTap <noreply@example.test>" };
    const person = (name: string) => DB.prepare("INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at) VALUES(?,?,?,?,?,'now','now')")
      .bind(name, issuer, `${name}-subject`, `${name}@example.test`, `${name}@example.test`);
    const member = (name: string, business: string, kind: "owner" | "staff") => DB.prepare("INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES(?,?,?,?,1,'now','now')")
      .bind(`${name}-membership`, name, business, kind);
    await DB.batch([
      DB.prepare("INSERT INTO businesses(id,name,created_at,updated_at) VALUES('b','Business','now','now'),('other','Other','now','now')"),
      DB.prepare("INSERT INTO business_pages(id,business_id,title,slug,language,created_at,updated_at) VALUES('p','b','Page','page','en','now','now')"),
      person("owner"), person("helper"), person("nobody"), person("elsewhere-owner"), person("elsewhere-helper"),
      member("owner", "b", "owner"), member("helper", "b", "staff"), member("elsewhere-owner", "other", "owner"), member("elsewhere-helper", "other", "staff"),
      DB.prepare("INSERT INTO owner_business_grant_state(business_id,revision,updated_at) VALUES('b',1,'now'),('other',1,'now')"),
      DB.prepare("INSERT INTO owner_service_settings(business_id,enabled,grant_revision,updated_at) VALUES('b',1,2,'now'),('other',1,2,'now')"),
      ...Object.keys(ownerDelegableCapabilities).map((capability) => DB.prepare("INSERT INTO owner_page_grants(membership_id,business_id,page_id,capability,active,revision,updated_at) VALUES('helper-membership','b','p',?,1,1,'now')").bind(capability)),
    ]);
    mail.mockClear();
    vi.stubGlobal("fetch", mail);
  });

  afterEach(async () => { vi.unstubAllGlobals(); await miniflare?.dispose(); });

  const call = (who: string, path: string, method: string, body?: unknown, business = "b", revision = "1") => app.request(`/owner/businesses/${business}${path}`, {
    method, headers: { ...signedIn(who), "x-owner-grant-revision": revision, "x-expected-grant-revision": revision, "idempotency-key": `${who}-${method}-${path}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, env);
  const stored = async () => ({
    invitations: (await DB.prepare("SELECT token_digest,business_id,invited_email_key,revoked_at FROM owner_invitations ORDER BY token_digest").all()).results,
    outbox: await DB.prepare("SELECT COUNT(*) AS count FROM invitation_delivery_outbox").first("count"),
    grants: (await DB.prepare("SELECT membership_id,capability,active,revision FROM owner_page_grants ORDER BY membership_id,capability").all()).results,
  });

  it.each([["someone with no place in any business", "nobody"], ["a helper with every right that can be handed out", "helper"],
    ["the owner of another business", "elsewhere-owner"], ["a helper of another business", "elsewhere-helper"]])("refuses %s", async (_label, who) => {
    // The owner's own invitation, so there is something real to resend or cancel.
    expect((await call("owner", "/collaborator-invitations", "POST", { email: "guest@example.test" })).status).toBe(201);
    expect(mail).toHaveBeenCalledTimes(1);
    mail.mockClear();
    const before = await stored();
    const invitationId = String((before.invitations[0] as { token_digest: string }).token_digest);
    const revision = String(await DB.prepare("SELECT revision FROM owner_business_grant_state WHERE business_id='b'").first("revision"));
    // Every revision a caller could send, the current ones included: the refusal never rests on a stale number.
    for (const sent of ["1", revision]) {
      for (const response of [
        await call(who, "/collaborators", "GET", undefined, "b", sent),
        await call(who, "/collaborator-invitations", "POST", { email: "intruder@example.test" }, "b", sent),
        await call(who, `/collaborator-invitations/${invitationId}/resend`, "POST", undefined, "b", sent),
        await call(who, `/collaborator-invitations/${invitationId}`, "DELETE", undefined, "b", sent),
        await call(who, "/collaborators/helper-membership/grants", "PUT", { pageId: "p", expectedMembershipRevision: 1, capabilities: ["page:read"] }, "b", sent),
      ]) {
        expect(response.status).toBe(403);
        expect(await response.json()).toEqual({ error: "forbidden" });
      }
    }
    expect(await stored()).toEqual(before);
    expect(mail).not.toHaveBeenCalled();
  });

  it("refuses another business's owner who names this business's invitation under their own", async () => {
    expect((await call("owner", "/collaborator-invitations", "POST", { email: "guest@example.test" })).status).toBe(201);
    mail.mockClear();
    const before = await stored();
    const invitationId = String((before.invitations[0] as { token_digest: string }).token_digest);
    for (const response of [
      await call("elsewhere-owner", `/collaborator-invitations/${invitationId}/resend`, "POST", undefined, "other"),
      await call("elsewhere-owner", `/collaborator-invitations/${invitationId}`, "DELETE", undefined, "other"),
    ]) expect(response.status).toBeGreaterThanOrEqual(400);
    expect(await stored()).toEqual(before);
    expect(mail).not.toHaveBeenCalled();
  });
});
