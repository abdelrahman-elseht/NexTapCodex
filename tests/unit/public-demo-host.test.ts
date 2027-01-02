import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ownerDelegableCapabilities } from "../../workers/phase1-foundation/src/domain/owner-grants";
import demoHost, { asDemoIdentity, isOwnerAppPage } from "../../workers/phase1-foundation/src/demo-host";
import { assertDemoOnly, demoWranglerConfig, DEMO_PREFIX } from "../../scripts/build-demo-hosted.mjs";

describe("public demo front door", () => {
  it("acts only as the app's fixed demo identity, whatever test identity a visitor sends", () => {
    const spoofed = new Request("https://demo.test/admin/businesses", { headers: { "x-local-test-staff": "test-auditor", "x-local-test-owner": "someone" } });
    const staff = asDemoIdentity(spoofed, "staff");
    expect(staff.headers.get("x-local-test-staff")).toBe("test-admin");
    expect(staff.headers.get("x-local-test-owner")).toBeNull();
    const owner = asDemoIdentity(spoofed, "owner");
    expect(owner.headers.get("x-local-test-staff")).toBeNull();
    expect(owner.headers.get("x-local-test-owner")).toBe("local-browser-owner");
    expect(owner.headers.get("x-local-test-owner-email")).toBe("owner@example.test");
  });

  it("gives the owner app's pages the app's HTML, but not its API calls or the page preview", () => {
    const html = { accept: "text/html" };
    expect(isOwnerAppPage(new Request("https://demo.test/owner/businesses/b/pages/p/edit", { headers: html }))).toBe(true);
    expect(isOwnerAppPage(new Request("https://demo.test/owner/discovery", { headers: { accept: "application/json" } }))).toBe(false);
    expect(isOwnerAppPage(new Request("https://demo.test/owner/businesses/b/pages/p/preview", { headers: html }))).toBe(false);
    expect(isOwnerAppPage(new Request("https://demo.test/owner/x", { method: "POST", headers: html }))).toBe(false);
  });

  it("serves a page's content-hashed site file from R2, where publication stored it (Dec 15)", async () => {
    const path = "/profile-assets/site/cart-order.0123456789abcdef.js";
    const stored = new Map([[path.slice(1), "globalThis.x = 1;"]]);
    const env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", DEMO_APP: "staff",
      PUBLIC_OUTPUT: { get: async (key: string) => (stored.has(key) ? { arrayBuffer: async () => new TextEncoder().encode(stored.get(key)).buffer } : null) },
      ASSETS: { fetch: async () => new Response("<!doctype html>app", { headers: { "content-type": "text/html" } }) } };
    const context = { waitUntil() {}, passThroughOnException() {} } as never;
    const served = await demoHost.fetch(new Request(`https://demo.test${path}`), env as never, context);
    expect(served.status).toBe(200);
    expect(served.headers.get("content-type")).toContain("javascript");
    expect(await served.text()).toBe("globalThis.x = 1;");
  });

  it("answers nothing unless the Worker is in local test mode with a demo app set", async () => {
    const request = new Request("https://demo.test/health");
    const context = { waitUntil() {}, passThroughOnException() {} } as never;
    for (const env of [{ APP_ENV: "production", LOCAL_TEST_AUTH: "true", DEMO_APP: "staff" }, { APP_ENV: "local", LOCAL_TEST_AUTH: "false", DEMO_APP: "staff" },
      { APP_ENV: "local", LOCAL_TEST_AUTH: "true" }]) {
      expect((await demoHost.fetch(request, env as never, context)).status).toBe(503);
    }
  });
});

describe("public demo Workers' config", () => {
  const config = (app: string) => demoWranglerConfig(app, { date: "2026-11-27", configDir: process.cwd() + "/.wrangler/demo-hosted/" + app });

  it("runs the Worker first for every hashed site file, so the assets layer never answers one with the app's page", () => {
    const covered = (rules: string[], path: string) => rules.some((rule) => new RegExp(`^${rule.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`).test(path));
    for (const app of ["staff", "owner"]) {
      const rules = config(app).assets.run_worker_first as string[];
      for (const path of ["/profile-assets/site/cart-order.0123456789abcdef.js", "/profile-assets/profile-cart-routing.0123456789abcdef.js",
        "/profile-assets/site/catalog-data.0123456789abcdef.js", "/b/synthetic-profile/waiter", "/telegram/webhook", "/telegram/report"]) expect(covered(rules, path), `${app} ${path}`).toBe(true);
    }
  });

  it("names only the demo's own resources, with no crons, no mail keys and no cache purge", () => {
    for (const app of ["staff", "owner"]) {
      const c = config(app);
      expect(c.name).toBe(`${DEMO_PREFIX}-${app}`);
      expect(c.vars.DEMO_APP).toBe(app);
      expect(c.d1_databases[0]?.database_name).toBe(DEMO_PREFIX);
      for (const bucket of c.r2_buckets) expect(bucket.bucket_name.startsWith(DEMO_PREFIX)).toBe(true);
      expect("triggers" in c).toBe(false);
      expect(Object.keys(c.vars)).not.toContain("RESEND_API_KEY");
      expect(c.main).toBe("../../../workers/phase1-foundation/src/demo-host.ts");
      expect(c.placement).toEqual({ region: "aws:eu-central-1" }); // next to the demo D1 (EEUR)
    }
    expect(config("staff").d1_databases[0]?.database_id).toBe(config("owner").d1_databases[0]?.database_id);
  });

  it("puts the page order book in the staff Worker and lets the owner Worker reach the same objects", () => {
    expect(config("staff").durable_objects).toEqual({ bindings: [{ name: "ORDER_BOOK", class_name: "OrderBookObject" }] });
    expect(config("staff").migrations).toEqual([{ tag: "order-book-v1", new_sqlite_classes: ["OrderBookObject"] }]);
    expect(config("owner").durable_objects).toEqual({ bindings: [{ name: "ORDER_BOOK", class_name: "OrderBookObject", script_name: `${DEMO_PREFIX}-staff` }] });
    expect("migrations" in config("owner")).toBe(false);
    const owner = config("owner");
    expect(() => assertDemoOnly({ ...owner, durable_objects: { bindings: [{ name: "ORDER_BOOK", class_name: "OrderBookObject", script_name: "nextap-staging-staff" }] } }))
      .toThrow(/not a demo resource/);
  });

  it("stops on a resource that is not the demo's, or on a mail key", () => {
    const c = config("staff");
    expect(() => assertDemoOnly({ ...c, d1_databases: [{ ...c.d1_databases[0], database_name: "nextap-staging-core" }] })).toThrow(/not a demo resource/);
    expect(() => assertDemoOnly({ ...c, vars: { ...c.vars, RESEND_API_KEY: "x" } })).toThrow(/must not set/);
    expect(() => assertDemoOnly({ ...c, triggers: { crons: ["* * * * *"] } })).toThrow(/no crons/);
  });

  it("gives the demo owner every owner module on the seeded page, so no owner screen says it needs edit access", () => {
    const seed = readFileSync("tests/fixtures/public-demo/owner-link.sql", "utf8");
    const modules = seed.match(/FROM \(SELECT 'profile' AS module_id[^)]*\)/)?.[0] ?? "";
    for (const moduleId of new Set(Object.values(ownerDelegableCapabilities))) expect(modules).toContain(`'${moduleId}'`);
    expect(seed).toMatch(/INTO owner_page_assignment_state/);
  });
});
