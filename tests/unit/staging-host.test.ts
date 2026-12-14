import { describe, expect, it } from "vitest";
import appHost, { hostedConfigProblem, withoutTestIdentity } from "../../workers/phase1-foundation/src/app-host";
import { assertStagingOnly, stagingSettings, stagingWranglerConfig, STAGING_PREFIX } from "../../scripts/build-staging-hosted.mjs";
import { stagingSecretPlan } from "../../scripts/staging-secrets.mjs";
import { DEMO_PREFIX } from "../../scripts/build-demo-hosted.mjs";

const aud = (c: string) => c.repeat(64);
const full = { STAGING_ACCESS_ISSUER: "https://nextap.cloudflareaccess.com", STAGING_STAFF_ACCESS_AUD: aud("a"), STAGING_OWNER_ACCESS_AUD: aud("b"),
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
      expect(c.placement).toEqual({ region: "aws:us-west-2" }); // next to the staging D1 (WNAM)
    }
  });

  it("signs staff and owners in with two Access applications and points links at the staging addresses", () => {
    const staff = config("staff"), owner = config("owner");
    expect(staff.vars).toMatchObject({ CLOUDFLARE_ACCESS_ISSUER: full.STAGING_ACCESS_ISSUER, CLOUDFLARE_ACCESS_AUD: aud("a"), OWNER_ACCESS_AUD: aud("b") });
    expect(owner.vars.OWNER_INVITATION_URL_TEMPLATE).toBe("https://nextap-staging-owner.team.workers.dev/owner/invitations/{{token}}");
    expect(owner.vars.PUBLIC_PROFILE_ORIGIN).toBe("https://nextap-staging-staff.team.workers.dev");
    expect(staff.triggers?.crons).toEqual(["*/5 * * * *", "0 * * * *"]);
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
    expect(() => stagingSettings({ ...full, STAGING_OWNER_ACCESS_AUD: aud("a") })).toThrow(/two Access applications/);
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
