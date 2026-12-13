import { describe, expect, it } from "vitest";
import { apiRoutePattern, cacheRule, firewallRule, mergeRules, stagingHost, zoneCandidates } from "../../scripts/ops/staging-domain.mjs";
import { stagingSettings, stagingWranglerConfig } from "../../scripts/build-staging-hosted.mjs";
import { publicHostConfigured } from "../../workers/phase1-foundation/src/domain/public-static-host";
import app from "../../workers/phase1-foundation/src/index";

const zone = "f".repeat(32);

describe("staging host on the NexTap domain (Phase 3 task 6)", () => {
  it("accepts only a staging hostname, never the production one", () => {
    expect(stagingHost(" Staging.NexTap.app. ")).toBe("staging.nextap.app");
    expect(stagingHost("staging-guests.nextap.app")).toBe("staging-guests.nextap.app");
    expect(stagingHost("")).toBe("");
    for (const bad of ["nextap.app", "www.nextap.app", "stagingx.nextap.app", "staging", "staging..nextap.app", "https://staging.nextap.app"]) {
      expect(() => stagingHost(bad)).toThrow();
    }
    expect(zoneCandidates("staging.app.nextap.com.eg")).toEqual(["app.nextap.com.eg", "nextap.com.eg", "com.eg"]);
  });

  it("caches everything on the host except /api/*, ignoring the query string and keeping the origin's cache times", () => {
    const rule = cacheRule("staging.nextap.app");
    expect(rule.expression).toBe('http.host eq "staging.nextap.app" and not starts_with(http.request.uri.path, "/api/")');
    expect(rule.action_parameters).toEqual({ cache: true, edge_ttl: { mode: "respect_origin" }, browser_ttl: { mode: "respect_origin" },
      cache_key: { custom_key: { query_string: { exclude: { all: true } } } } });
  });

  it("blocks every path on the host that a guest never loads", () => {
    const { expression, action } = firewallRule("staging.nextap.app");
    expect(action).toBe("block");
    expect(expression.startsWith('http.host eq "staging.nextap.app" and not (')).toBe(true);
    for (const allowed of ['"/b/"', '"/media/"', '"/catalogs/"', '"/profile-assets/"', '"/api/"', 'eq "/sw.js"', 'contains "/wifi-qr/"']) expect(expression).toContain(allowed);
    expect(apiRoutePattern("staging.nextap.app")).toBe("staging.nextap.app/api/*");
  });

  it("keeps the zone's other rules and replaces only its own", () => {
    const other = { id: "1", ref: "prod_rule", expression: "true", action: "block", enabled: true, version: "3", last_updated: "x" };
    const merged = mergeRules([other, { id: "2", ref: cacheRule("a").ref, expression: "old", action: "set_cache_settings" }], cacheRule("staging.nextap.app"));
    expect(merged).toHaveLength(2);
    expect(merged[0]).toEqual({ id: "1", ref: "prod_rule", expression: "true", action: "block", enabled: true });
    expect(merged[1].expression).toContain("staging.nextap.app");
  });

  it("points guest links and purges at the staging host once its zone is known", () => {
    const base = { STAGING_WORKERS_SUBDOMAIN: "team", STAGING_D1_ID: "d1", STAGING_KV_ID: "kv" };
    const config = (env: Record<string, string>) => stagingWranglerConfig("owner", { date: "2026-12-13", configDir: process.cwd() + "/.wrangler/staging-hosted/owner", settings: stagingSettings(env) });
    expect(config(base).vars.PUBLIC_PROFILE_ORIGIN).toBe("https://nextap-staging-staff.team.workers.dev");
    const withHost = config({ ...base, STAGING_PUBLIC_HOST: "staging.nextap.app", STAGING_PUBLIC_ZONE_ID: zone }).vars;
    expect(withHost).toMatchObject({ PUBLIC_PROFILE_ORIGIN: "https://staging.nextap.app", CACHE_PURGE_ZONE_ID: zone });
    expect("CACHE_PURGE_API_TOKEN" in withHost).toBe(false);
    expect(() => stagingSettings({ ...base, STAGING_PUBLIC_HOST: "staging.nextap.app" })).toThrow(/go together/);
    expect(() => stagingSettings({ ...base, STAGING_PUBLIC_HOST: "nextap.app", STAGING_PUBLIC_ZONE_ID: zone })).toThrow(/starting with staging/);
  });

  it("counts the public host as set up only with an origin off workers.dev, its zone and a purge key", () => {
    const ok = { PUBLIC_PROFILE_ORIGIN: "https://staging.nextap.app", CACHE_PURGE_ZONE_ID: zone, CACHE_PURGE_API_TOKEN: "t" };
    expect(publicHostConfigured(ok)).toBe(true);
    expect(publicHostConfigured({ ...ok, PUBLIC_PROFILE_ORIGIN: "https://nextap-staging-staff.team.workers.dev" })).toBe(false);
    expect(publicHostConfigured({ ...ok, CACHE_PURGE_ZONE_ID: "" })).toBe(false);
    expect(publicHostConfigured({ ...ok, CACHE_PURGE_API_TOKEN: " " })).toBe(false);
  });

  it("reports a missing public host as an error in staging and production health, and not locally", async () => {
    const env = (extra: Record<string, unknown>) => ({ DB: { prepare: () => ({ first: async () => ({ ok: 1 }) }) },
      PUBLIC_OUTPUT: { list: async () => ({}) }, PRIVATE_MEDIA: { list: async () => ({}) }, LOOKUP_CACHE: { get: async () => null }, ...extra });
    const health = async (extra: Record<string, unknown>) => { const r = await app.request("/health", {}, env(extra) as never); return { status: r.status, body: await r.json() as { dependencies: Record<string, string> } }; };
    const staging = await health({ APP_ENV: "staging", PUBLIC_PROFILE_ORIGIN: "https://nextap-staging-staff.team.workers.dev" });
    expect(staging.status).toBe(503);
    expect(staging.body.dependencies.publicHost).toBe("error");
    const ready = await health({ APP_ENV: "staging", PUBLIC_PROFILE_ORIGIN: "https://staging.nextap.app", CACHE_PURGE_ZONE_ID: zone, CACHE_PURGE_API_TOKEN: "t" });
    expect(ready.status).toBe(200);
    expect(ready.body.dependencies.publicHost).toBe("ok");
    const local = await health({ APP_ENV: "local" });
    expect(local.status).toBe(200);
    expect("publicHost" in local.body.dependencies).toBe(false);
  });
});
