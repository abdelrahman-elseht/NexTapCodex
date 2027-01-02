import { describe, expect, it } from "vitest";
import appHost, { hostedConfigProblem, staticHostFile, withoutTestIdentity } from "../../workers/phase1-foundation/src/app-host";
import { publicStaticKey } from "../../workers/phase1-foundation/src/domain/public-static-serve";
import { assertStagingOnly, stagingSettings, stagingWranglerConfig, STAGING_PREFIX } from "../../scripts/build-staging-hosted.mjs";
import { stagingSecretPlan } from "../../scripts/staging-secrets.mjs";
import { DEMO_PREFIX } from "../../scripts/build-demo-hosted.mjs";
import { ownerAccessAppIds } from "../../scripts/release/remove-owner-access.mjs";

const aud = (c: string) => c.repeat(64);
const full = { STAGING_ACCESS_ISSUER: "https://nextap.cloudflareaccess.com", STAGING_STAFF_ACCESS_AUD: aud("a"),
  STAGING_WORKERS_SUBDOMAIN: "team", STAGING_D1_ID: "d1-id", STAGING_KV_ID: "kv-id" };

describe("hosted front door", () => {
  const context = { waitUntil() {}, passThroughOnException() {} } as never;

  it("answers nothing in local test mode, outside staging or production, or without an app", async () => {
    const request = new Request("https://staging.test/health");
    for (const env of [{ APP_ENV: "local", LOCAL_TEST_AUTH: "false", HOSTED_APP: "staff" }, { APP_ENV: "staging", LOCAL_TEST_AUTH: "true", HOSTED_APP: "staff" },
      { APP_ENV: "staging", LOCAL_TEST_AUTH: "false" }, { APP_ENV: "staging", LOCAL_TEST_AUTH: "false", HOSTED_APP: "owner", LOCAL_OWNER_DEMO: "1" }]) {
      expect((await appHost.fetch(request, env as never, context)).status).toBe(503);
    }
    expect(hostedConfigProblem({ APP_ENV: "staging", LOCAL_TEST_AUTH: "false", HOSTED_APP: "owner" } as never)).toBeNull();
    expect(hostedConfigProblem({ APP_ENV: "production", HOSTED_APP: "staff" } as never)).toBeNull();
  });

  it("drops every test identity a visitor sends and adds none", () => {
    const sent = new Request("https://staging.test/admin/businesses", { headers: { "x-local-test-staff": "test-admin", "x-local-test-owner": "x", accept: "application/json" } });
    const passed = withoutTestIdentity(sent);
    expect([...passed.headers.keys()].filter((name) => name.startsWith("x-local-test-"))).toEqual([]);
    expect(passed.headers.get("accept")).toBe("application/json");
  });

  it("runs scheduled work on the staff Worker only", async () => {
    // The owner Worker returns before touching the database; a staff Worker in local mode does too.
    await expect(appHost.scheduled({ cron: "*/5 * * * *", scheduledTime: 0 } as never, { APP_ENV: "staging", LOCAL_TEST_AUTH: "false", HOSTED_APP: "owner" } as never, context)).resolves.toBeUndefined();
    await expect(appHost.scheduled({ cron: "*/5 * * * *", scheduledTime: 0 } as never, { APP_ENV: "local", HOSTED_APP: "staff" } as never, context)).resolves.toBeUndefined();
  });
});

describe("staff Worker standing in for the static host", () => {
  const stored = new Map([["b/test-cafe", "<html>page</html>"], ["b/test-cafe/free", "<html>free</html>"],
    ["catalogs/page-1/current.json", "{}"], ["publications/biz-1/page-1/v1/page.html", "<html>private copy</html>"]]);
  const object = (key: string) => stored.has(key) ? { httpEtag: `"${key}"`, httpMetadata: { contentType: "text/html; charset=utf-8", cacheControl: "public, max-age=60" },
    arrayBuffer: async () => new TextEncoder().encode(stored.get(key)).buffer } : null;
  const bucket = { get: async (key: string) => object(key), head: async (key: string) => { const o = object(key); return o && { httpEtag: o.httpEtag, httpMetadata: o.httpMetadata }; } };
  const env = { APP_ENV: "staging", LOCAL_TEST_AUTH: "false", HOSTED_APP: "staff", PUBLIC_HOST_FROM_R2: "true", PUBLIC_OUTPUT: bucket } as never;
  const get = (path: string, init?: RequestInit) => new Request(`https://staging.test${path}`, init);

  it("serves the published page and its free-item page from R2 with their stored headers", async () => {
    const page = await staticHostFile(get("/b/test-cafe"), env);
    expect(page?.status).toBe(200);
    expect(await page?.text()).toBe("<html>page</html>");
    expect(page?.headers.get("cache-control")).toBe("public, max-age=60");
    expect(await (await staticHostFile(get("/b/test-cafe/free"), env))?.text()).toBe("<html>free</html>");
    expect((await staticHostFile(get("/b/test-cafe", { headers: { "if-none-match": '"b/test-cafe"' } }), env))?.status).toBe(304);
    const head = await staticHostFile(get("/b/test-cafe", { method: "HEAD" }), env);
    expect(head?.status).toBe(200);
    expect(await head?.text()).toBe("");
  });

  it("leaves every other path, method, Worker and environment to the app", async () => {
    expect(await staticHostFile(get("/b/missing"), env)).toBeNull();
    expect(await staticHostFile(get("/publications/biz-1/page-1/v1/page.html"), env)).toBeNull();
    expect(await staticHostFile(get("/b/test-cafe", { method: "POST" }), env)).toBeNull();
    expect(await staticHostFile(get("/b/test-cafe"), { ...(env as object), HOSTED_APP: "owner" } as never)).toBeNull();
    expect(await staticHostFile(get("/b/test-cafe"), { ...(env as object), PUBLIC_HOST_FROM_R2: undefined } as never)).toBeNull();
  });

  it("maps only the static host's own paths to keys", () => {
    expect(publicStaticKey("/b/test-cafe")).toBe("b/test-cafe");
    expect(publicStaticKey("/b/test-cafe/ar")).toBe("b/test-cafe/ar");
    expect(publicStaticKey("/b/test-cafe/en")).toBe("b/test-cafe/en");
    expect(publicStaticKey("/b/test-cafe/fr")).toBeNull();
    expect(publicStaticKey("/media/biz-1/page-1/abc.avif")).toBe("media/biz-1/page-1/abc.avif");
    expect(publicStaticKey("/catalogs/page-1/current.json")).toBe("catalogs/page-1/current.json");
    expect(publicStaticKey("/profile-assets/site/assets/app.0123456789abcdef.js")).toBe("profile-assets/site/assets/app.0123456789abcdef.js");
    for (const path of ["/b/a/b", "/media/../secret.avif", "/media/x.html", "/catalogs/p/other.json", "/sw.js", "/api/x", "/b/%E0%A4%A"]) {
      expect(publicStaticKey(path)).toBeNull();
    }
  });
});

describe("staging Workers' config", () => {
  const config = (app: string, env: Record<string, string> = full) =>
    stagingWranglerConfig(app, { date: "2026-11-27", configDir: process.cwd() + "/.wrangler/staging-hosted/" + app, settings: stagingSettings(env) });

  it("names only staging's own resources, apart from the demo and the Phase 1 staging resources", () => {
    for (const app of ["staff", "owner"]) {
      const c = config(app);
      expect(c.name).toBe(`${STAGING_PREFIX}-${app}`);
      expect(c.main).toBe("../../../workers/phase1-foundation/src/app-host.ts");
      expect(c.vars).toMatchObject({ HOSTED_APP: app, APP_ENV: "staging", LOCAL_TEST_AUTH: "false" });
      expect(c.d1_databases[0]).toMatchObject({ database_name: "nextap-staging-app", database_id: "d1-id" });
      for (const bucket of c.r2_buckets) expect(bucket.bucket_name.startsWith("nextap-staging-app-")).toBe(true);
      expect(JSON.stringify(c)).not.toContain(DEMO_PREFIX);
      expect(JSON.stringify(c)).not.toContain("nextap-staging-core");
      expect(c.assets.run_worker_first).not.toContain("/local/*");
      expect(c.assets.run_worker_first).toContain("/telegram/*");
      expect(c.placement).toEqual({ region: "aws:us-west-2" }); // next to the staging D1 (WNAM)
    }
  });

  it("lets only the staff Worker stand in for the static host", () => {
    const staff = config("staff"), owner = config("owner");
    expect(staff.vars.PUBLIC_HOST_FROM_R2).toBe("true");
    expect(staff.assets.run_worker_first).toContain("/profile-assets/*");
    expect("PUBLIC_HOST_FROM_R2" in owner.vars).toBe(false);
    expect(owner.assets.run_worker_first).not.toContain("/profile-assets/*");
  });

  it("signs staff in with Access, owners with emailed codes, and points links at the staging addresses", () => {
    const staff = config("staff"), owner = config("owner");
    expect(staff.vars).toMatchObject({ CLOUDFLARE_ACCESS_ISSUER: full.STAGING_ACCESS_ISSUER, CLOUDFLARE_ACCESS_AUD: aud("a") });
    for (const c of [staff, owner]) {
      expect(Object.keys(c.vars).filter((key) => key.startsWith("OWNER_ACCESS_"))).toEqual([]);
      expect(c.ratelimits).toContainEqual({ name: "OWNER_SIGN_IN_IP_LIMITER", namespace_id: "7204", simple: { limit: 10, period: 60 } });
    }
    expect(owner.vars.OWNER_INVITATION_URL_TEMPLATE).toBe("https://nextap-staging-owner.team.workers.dev/owner/invitations/{{token}}");
    expect(owner.vars.PUBLIC_PROFILE_ORIGIN).toBe("https://nextap-staging-staff.team.workers.dev");
    expect(staff.triggers?.crons).toEqual(["*/5 * * * *", "0 * * * *", "* * * * *"]);
    expect("triggers" in owner).toBe(false);
  });

  it("keeps secrets, demo and local test settings out, and stops on a foreign name", () => {
    const c = config("staff");
    for (const key of ["VAPID_PRIVATE_KEY", "INVITATION_TOKEN_ENCRYPTION_KEY", "LOYALTY_PHONE_KEY", "RESEND_API_KEY"]) expect(key in c.vars).toBe(false);
    expect(() => assertStagingOnly({ ...c, vars: { ...c.vars, RESEND_API_KEY: "x" } })).toThrow(/must not set RESEND_API_KEY/);
    expect(() => assertStagingOnly({ ...c, vars: { ...c.vars, DEMO_APP: "staff" } })).toThrow(/must not set DEMO_APP/);
    expect(() => assertStagingOnly({ ...c, vars: { ...c.vars, LOCAL_TEST_AUTH: "true" } })).toThrow(/LOCAL_TEST_AUTH=false/);
    expect(() => assertStagingOnly({ ...c, name: "nextap-public-demo-staff" })).toThrow(/not a staging resource/);
    expect(() => assertStagingOnly({ ...c, d1_databases: [{ ...c.d1_databases[0], database_name: "nextap-production" }] })).toThrow(/not a staging resource/);
    expect(() => assertStagingOnly({ ...config("owner"), triggers: { crons: ["* * * * *"] } })).toThrow(/only the staff Worker/);
  });

  it("puts the page order book in the staff Worker, reached by name from the owner Worker, and never leaves it out", () => {
    const staff = config("staff"), owner = config("owner");
    expect(staff.durable_objects).toEqual({ bindings: [{ name: "ORDER_BOOK", class_name: "OrderBookObject" }] });
    expect(staff.migrations).toEqual([{ tag: "order-book-v1", new_sqlite_classes: ["OrderBookObject"] }]);
    expect(owner.durable_objects).toEqual({ bindings: [{ name: "ORDER_BOOK", class_name: "OrderBookObject", script_name: "nextap-staging-staff" }] });
    expect("migrations" in owner).toBe(false);
    expect(() => assertStagingOnly({ ...owner, durable_objects: undefined })).toThrow(/ORDER_BOOK binding/);
    expect(() => assertStagingOnly({ ...owner, migrations: staff.migrations })).toThrow(/only the staff Worker owns/);
    expect(() => assertStagingOnly({ ...owner, durable_objects: { bindings: [{ name: "ORDER_BOOK", class_name: "OrderBookObject", script_name: "nextap-public-demo-staff" }] } }))
      .toThrow(/not a staging resource/);
  });

  it("checks the Access settings and requires them for a deploy", () => {
    expect(() => stagingSettings({ ...full, STAGING_ACCESS_ISSUER: "https://evil.example.com" })).toThrow(/cloudflareaccess/);
    expect(() => stagingSettings({ ...full, STAGING_STAFF_ACCESS_AUD: "short" })).toThrow(/audience tag/);
    expect(() => stagingSettings({}, { requireAccess: true })).toThrow(/missing STAGING_ACCESS_ISSUER/);
    const local = config("staff", {});
    expect("CLOUDFLARE_ACCESS_AUD" in local.vars).toBe(false);
    expect(local.d1_databases[0]?.database_id).toBe("local-staging-only");
  });
});

describe("staging secrets plan", () => {
  const all = ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT", "INVITATION_TOKEN_ENCRYPTION_KEY", "LOYALTY_PHONE_KEY"];

  it("makes each group once and keeps it after", () => {
    expect(stagingSecretPlan({ staff: [], owner: [] }, {})).toEqual({ pager: "create", invitation: "create", loyalty: "create" });
    expect(stagingSecretPlan({ staff: all, owner: all }, {})).toEqual({ pager: "keep", invitation: "keep", loyalty: "keep" });
  });

  it("never replaces a key only one Worker holds, and uses given values", () => {
    expect(stagingSecretPlan({ staff: all, owner: [] }, {}).loyalty).toBe("stop");
    expect(stagingSecretPlan({ staff: [], owner: [] }, { LOYALTY_PHONE_KEY: "x".repeat(40) }).loyalty).toBe("provided");
  });
});

describe("removing the old owner Access app", () => {
  it("picks only the app named exactly \"NexTap staging owners\"", () => {
    expect(ownerAccessAppIds([{ name: "NexTap staging staff", id: "s" }, { name: "NexTap staging owners", id: "o" },
      { name: "NexTap staging owners (copy)", id: "c" }, { name: "nexTap staging owners", id: "l" }])).toEqual(["o"]);
    expect(ownerAccessAppIds([])).toEqual([]);
  });
});
