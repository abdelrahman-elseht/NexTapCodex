import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import type { D1Database } from "@cloudflare/workers-types";
import app from "../../../../workers/phase1-foundation/src/index";
import type { Env } from "../../../../workers/phase1-foundation/src/env";

const migrations = resolve("infra/cloudflare/d1/migrations");
const headers = { "content-type": "application/json", "x-local-test-staff": "only-admin" };

describe("staff access safety routes", () => {
  let miniflare: Miniflare;
  let env: Env;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase2-staff-access-safety" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"],
      kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    const DB = await miniflare.getD1Database("DB") as unknown as D1Database;
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false",
      OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience", DB,
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"],
      PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
      ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"] };
    await DB.prepare(`INSERT INTO staff_identities(subject,role,active,created_at,updated_at)
      VALUES ('only-admin','administrator',1,'now','now')`).run();
  });

  afterEach(async () => miniflare?.dispose());

  it("prevents an update that would leave no active administrator", async () => {
    const response = await app.request("/admin/staff-access/only-admin", { method: "PUT", headers,
      body: JSON.stringify({ role: "editor", active: true, expectedRole: "administrator", expectedActive: true,
        expectedUpdatedAt: "now", reason: "Reduce access" }) }, env);

    expect(response.status).toBe(409);
    await expect(env.DB.prepare("SELECT role,active,updated_at FROM staff_identities WHERE subject='only-admin'").first())
      .resolves.toEqual({ role: "administrator", active: 1, updated_at: "now" });
    await expect(env.DB.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE operation='staff.access.update'").first())
      .resolves.toEqual({ count: 0 });
  });

  it("rolls back the identity update when its audit insert fails", async () => {
    await env.DB.prepare(`INSERT INTO staff_identities(subject,role,active,created_at,updated_at)
      VALUES ('second-admin','administrator',1,'now','now')`).run();
    await env.DB.prepare(`CREATE TRIGGER reject_staff_access_audit BEFORE INSERT ON audit_events
      WHEN NEW.operation='staff.access.update' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END`).run();

    const response = await app.request("/admin/staff-access/second-admin", { method: "PUT", headers,
      body: JSON.stringify({ role: "editor", active: true, expectedRole: "administrator", expectedActive: true,
        expectedUpdatedAt: "now", reason: "Reduce access" }) }, env);

    expect(response.status).toBeGreaterThanOrEqual(500);
    await expect(env.DB.prepare("SELECT role,active,updated_at FROM staff_identities WHERE subject='second-admin'").first())
      .resolves.toEqual({ role: "administrator", active: 1, updated_at: "now" });
    await expect(env.DB.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE operation='staff.access.update'").first())
      .resolves.toEqual({ count: 0 });
  });
});
