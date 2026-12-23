import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";

const migrationsDirectory = resolve("infra/cloudflare/d1/migrations");
const headers = { "content-type": "application/json", "x-local-test-staff": "test-admin" };

describe("card mutation error responses", () => {
  let miniflare: Miniflare;
  let env: Env;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({
      script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "phase1-card-errors" },
      r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false,
    }));
    const DB = await miniflare.getD1Database("DB");
    const migrationNames = (await readdir(migrationsDirectory)).filter((name) => name.endsWith(".sql")).sort();
    for (const name of migrationNames) {
      const source = (await readFile(join(migrationsDirectory, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    await DB.prepare(`INSERT INTO staff_identities (subject, role, active, created_at, updated_at)
      VALUES ('test-admin', 'administrator', 1, '2026-11-30T00:00:00Z', '2026-11-30T00:00:00Z')`).run();
    env = {
      APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false",
      DIAGNOSTICS_ENABLED: "false", DB,
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT"),
      PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA"),
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE"),
      ASSETS: { fetch: async () => new Response("missing", { status: 404 }) },
    } as unknown as Env;
    const created = await app.request("/admin/businesses", {
      method: "POST", headers, body: JSON.stringify({ businessId: "card-errors-biz", name: "Card errors", imagePlanTier: "T2" }),
    }, env);
    expect(created.status).toBe(201);
    await DB.prepare(`INSERT INTO card_batches (id,business_id,batch_code,quantity,created_by,created_at)
      VALUES ('card-errors-batch','card-errors-biz','CARD-ERRORS',1,'test-admin','2026-11-30T00:00:00Z')`).run();
    await DB.prepare(`INSERT INTO cards (id,batch_id,token,serial,state,created_at,updated_at)
      VALUES ('card-errors-card','card-errors-batch','private-card-token','CARD-ERRORS-1','inactive','2026-11-30T00:00:00Z','2026-11-30T00:00:00Z')`).run();
  });

  afterEach(async () => miniflare?.dispose());

  it("returns safe 400, 404, and stale-revision 409 responses without card side effects", async () => {
    const root = "/admin/businesses/card-errors-biz/cards";
    const requests = [
      { cardId: "card-errors-card", expectedRevision: 1, reason: "   ", expected: { status: 400, body: { error: "invalid_card_reason" } } },
      { cardId: "unknown-card", expectedRevision: 1, reason: "valid reason", expected: { status: 404, body: { error: "card_not_found" } } },
      { cardId: "card-errors-card", expectedRevision: 2, reason: "valid reason", expected: { status: 409, body: { error: "revision_conflict" } } },
    ];

    for (const request of requests) {
      const response = await app.request(`${root}/${request.cardId}/state`, {
        method: "POST", headers,
        body: JSON.stringify({ state: "disabled", expectedRevision: request.expectedRevision, reason: request.reason }),
      }, env);
      expect(response.status).toBe(request.expected.status);
      expect(await response.json()).toEqual(request.expected.body);
    }

    expect(await env.DB.prepare(`SELECT state, assigned_page_id AS assignedPageId, revision
      FROM cards WHERE id = 'card-errors-card'`).first()).toEqual({ state: "inactive", assignedPageId: null, revision: 1 });
    expect(await env.DB.prepare("SELECT COUNT(*) AS count FROM card_assignment_history").first()).toEqual({ count: 0 });
    expect(await env.DB.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE entity_type = 'card'").first()).toEqual({ count: 0 });
  });
});
