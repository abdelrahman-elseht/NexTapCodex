import { describe, expect, it } from "vitest";
import {
  API_ROUTE, CACHE_RULE, OLD_STAGING_CNAME, PURGE_SECRET, STAGING_HOST, STAGING_PUBLIC_BUCKET, STAGING_WORKERS, WAF_RULE,
  planStagingHost, publicHostFromBucket, run,
} from "../../scripts/ops/staging-hostname.mjs";
import { stagingResources, stagingSettings, stagingWorkerName, stagingWranglerConfig } from "../../scripts/build-staging-hosted.mjs";

const account = "a".repeat(32);
const zoneId = "b".repeat(32);
const STAFF = "nextap-staging-staff", OWNER = "nextap-staging-owner";
const otherRecord = { id: "r-www", type: "CNAME", name: "www.nextap.services", content: "nextap.services" };

type Call = { method: string; path: string; body?: unknown; auth: string };
interface World {
  domains: { domain: string; enabled: boolean; zoneId: string; status?: object }[];
  hostRecords: { id: string; type: string; name: string; content: string }[];
  routes: { id: string; pattern: string; script?: string }[];
  cache: { id: string; rules: { expression: string; description: string; action: string }[] } | null;
  waf: { id: string; rules: { expression: string; description: string; action: string }[] } | null;
  secrets: Record<string, string[]>;
  tokens: { id: string; name: string }[];
  deny?: RegExp;
}

const emptyWorld = (): World => ({ domains: [], hostRecords: [{ id: "r-old", type: "CNAME", name: STAGING_HOST, content: OLD_STAGING_CNAME }, otherRecord],
  routes: [{ id: "x", pattern: "nextap.services/other/*", script: "something-else" }],
  cache: { id: "cache-set", rules: [{ expression: '(http.host eq "nextap.services")', description: "other host", action: "set_cache_settings" }] },
  waf: null, secrets: { [STAFF]: ["VAPID_PUBLIC_KEY"], [OWNER]: [] }, tokens: [] });

/** A fake Cloudflare API over one world; records every call. */
function fakeCloudflare(world: World) {
  const calls: Call[] = [];
  const reply = (result: unknown, status = 200) => new Response(JSON.stringify({ success: status < 400, result, errors: status < 400 ? [] : [{ code: status === 403 ? 10000 : 10003, message: "no" }] }), { status });
  const fetchImpl = async (url: string, init: RequestInit) => {
    const path = url.replace("https://api.cloudflare.com/client/v4", "");
    const method = init.method ?? "GET";
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path, body, auth: String((init.headers as Record<string, string>).authorization) });
    if (world.deny?.test(`${method} ${path}`)) return reply(null, 403);
    const bare = path.split("?")[0] ?? "";
    if (bare === "/user/tokens/permission_groups") return reply([
      { id: "g-zone", name: "Zone Read", scopes: ["com.cloudflare.api.account.zone"] },
      { id: "g-dns", name: "DNS Write", scopes: ["com.cloudflare.api.account.zone"] },
      { id: "g-r2", name: "Workers R2 Storage Write", scopes: ["com.cloudflare.api.account"] },
      { id: "g-purge", name: "Cache Purge", scopes: ["com.cloudflare.api.account.zone"] }]);
    if (method === "POST" && bare === "/user/tokens") return reply({ id: body.name.startsWith("nextap-temp") ? "temp-id" : "purge-id", value: body.name.startsWith("nextap-temp") ? "temp-value" : "purge-value" });
    if (method === "GET" && bare === "/user/tokens") return reply(world.tokens);
    if (method === "PUT" && /\/user\/tokens\/.+\/value$/.test(bare)) return reply("rolled-value");
    if (method === "DELETE" && bare.startsWith("/user/tokens/")) return reply({ id: "temp-id" });
    if (bare === "/zones") return reply([{ id: zoneId, name: "nextap.services", status: "active", plan: { name: "Free Website" } }]);
    if (bare.endsWith("/domains/custom") && method === "GET") return reply({ domains: world.domains });
    if (bare.endsWith("/domains/custom") && method === "POST") return reply({ domain: body.domain });
    if (bare.endsWith("/secrets") && method === "GET") return reply((world.secrets[bare.split("/")[5] ?? ""] ?? []).map((name: string) => ({ name, type: "secret_text" })));
    if (bare.endsWith("/secrets") && method === "PUT") return reply({ name: body.name });
    if (bare.endsWith("/dns_records") && method === "GET") return reply(world.hostRecords.filter((r) => r.name === new URL(url).searchParams.get("name")));
    if (bare.includes("/dns_records/") && method === "DELETE") return reply({ id: "r-old" });
    if (bare.endsWith("/workers/routes")) return method === "GET" ? reply(world.routes) : reply({ id: "route-new" });
    if (bare.endsWith("/http_request_cache_settings/entrypoint")) return world.cache ? reply(world.cache) : reply(null, 404);
    if (bare.endsWith("/http_request_firewall_custom/entrypoint")) return world.waf ? reply(world.waf) : reply(null, 404);
    if (bare.includes("/rulesets") && method === "POST") return reply({ id: "rs" });
    return reply(null, 404);
  };
  return { calls, fetchImpl: fetchImpl as unknown as typeof fetch };
}

const go = async (mode: string, world: World) => {
  const cf = fakeCloudflare(world);
  const lines: string[] = [];
  const code = await run({ mode, token: "base-token", account, fetchImpl: cf.fetchImpl, log: (line: string) => lines.push(line), wait: async () => {} });
  const writes = cf.calls.filter((c) => c.method !== "GET" && !c.path.startsWith("/user/tokens"));
  return { code, lines, calls: cf.calls, writes };
};

describe("staging hostname script", () => {
  it("uses the staging build's own bucket and Worker names", () => {
    expect(STAGING_PUBLIC_BUCKET).toBe(stagingResources.publicBucket);
    expect(STAGING_WORKERS).toEqual([STAFF, OWNER]);
    expect([STAFF, OWNER]).toEqual([stagingWorkerName("staff"), stagingWorkerName("owner")]);
  });

  it("limits the cache rule to staging's guest pages and leaves /api uncached", () => {
    expect(CACHE_RULE.expression).toBe('(http.host eq "staging.nextap.services" and starts_with(http.request.uri.path, "/b/"))');
    expect(CACHE_RULE.action_parameters).toEqual({ cache: true, edge_ttl: { mode: "respect_origin" }, browser_ttl: { mode: "respect_origin" } });
    expect(CACHE_RULE.expression).not.toContain("/api/");
    expect(WAF_RULE.expression.startsWith('(http.host eq "staging.nextap.services" and not (')).toBe(true);
    expect(API_ROUTE).toBe("staging.nextap.services/api/*");
  });

  it("status only reads: lists what is missing and changes nothing", async () => {
    const { code, lines, writes, calls } = await go("status", emptyWorld());
    expect(code).toBe(0);
    expect(writes).toEqual([]);
    expect(lines.filter((l) => l.startsWith("MISSING")).length).toBe(6);
    expect(lines).toContain(`STAGING_CACHE_ZONE_ID=${zoneId}`);
    // Only the temporary token is made and deleted; reads use it, token calls use the base token.
    expect(calls.filter((c) => c.path.startsWith("/user/tokens") && c.method !== "GET").map((c) => c.method)).toEqual(["POST", "DELETE"]);
    expect(calls.find((c) => c.path.startsWith("/zones?"))?.auth).toBe("Bearer temp-value");
  });

  it("add creates only the missing pieces, in order, and never touches another host's records or rules", async () => {
    const { code, writes, lines } = await go("add", emptyWorld());
    expect(code).toBe(0);
    expect(writes.map((w) => `${w.method} ${w.path.replace(`/zones/${zoneId}`, "Z").replace(`/accounts/${account}`, "A")}`)).toEqual([
      "POST Z/workers/routes",
      "POST Z/rulesets/cache-set/rules",
      "POST Z/rulesets",
      "DELETE Z/dns_records/r-old",
      `POST A/r2/buckets/${STAGING_PUBLIC_BUCKET}/domains/custom`,
      `PUT A/workers/scripts/${STAFF}/secrets`,
      `PUT A/workers/scripts/${OWNER}/secrets`,
    ]);
    expect(writes[0]?.body).toEqual({ pattern: API_ROUTE, script: "nextap-staging-staff" });
    expect(writes[1]?.body).toEqual(CACHE_RULE);
    expect((writes[2]?.body as { phase: string; rules: unknown[] })).toMatchObject({ phase: "http_request_firewall_custom", rules: [WAF_RULE] });
    expect(writes[4]?.body).toEqual({ domain: STAGING_HOST, zoneId, enabled: true, minTLS: "1.2" });
    expect(writes[5]?.body).toEqual({ name: PURGE_SECRET, text: "purge-value", type: "secret_text" });
    expect(lines.join("\n")).not.toMatch(/purge-value|temp-value/);
  });

  it("add does nothing when everything is in place", async () => {
    const world: World = { ...emptyWorld(), hostRecords: [], domains: [{ domain: STAGING_HOST, enabled: true, zoneId }],
      routes: [{ id: "r", pattern: API_ROUTE, script: "nextap-staging-staff" }],
      cache: { id: "c", rules: [{ ...CACHE_RULE }] }, waf: { id: "w", rules: [{ ...WAF_RULE }] },
      secrets: { [STAFF]: [PURGE_SECRET], [OWNER]: [PURGE_SECRET] } };
    const { code, writes, lines } = await go("add", world);
    expect(code).toBe(0);
    expect(writes).toEqual([]);
    expect(lines.filter((l) => l.startsWith("HAVE")).length).toBe(5);
  });

  it("rolls the existing purge token instead of making a second one", async () => {
    const world = { ...emptyWorld(), tokens: [{ id: "old-purge", name: "nextap-staging-cache-purge" }] };
    const { calls, writes } = await go("add", world);
    expect(calls.some((c) => c.method === "PUT" && c.path === "/user/tokens/old-purge/value")).toBe(true);
    expect(calls.filter((c) => c.method === "POST" && c.path === "/user/tokens").length).toBe(1);
    expect(writes.at(-1)?.body).toMatchObject({ text: "rolled-value" });
  });

  it("stops without changes when the hostname or route belongs to something else", async () => {
    const world = { ...emptyWorld(), hostRecords: [{ id: "r-x", type: "A", name: STAGING_HOST, content: "192.0.2.1" }, otherRecord],
      routes: [{ id: "r", pattern: API_ROUTE, script: "another-worker" }] };
    const { code, writes, lines } = await go("add", world);
    expect(code).toBe(1);
    expect(writes).toEqual([]);
    expect(lines.filter((l) => l.startsWith("BLOCKED")).length).toBe(2);
  });

  it("names the missing permission and changes nothing when a read is refused", async () => {
    const { code, writes, lines } = await go("add", { ...emptyWorld(), deny: /GET .*\/workers\/routes/ });
    expect(code).toBe(1);
    expect(writes).toEqual([]);
    expect(lines.some((l) => l.includes("MISSING_PERMISSION Zone > Workers Routes > Read"))).toBe(true);
    expect(lines.at(-1)).toBe("TEMP_TOKEN_DELETED ok");
  });

  it("names the missing permission when a write is refused", async () => {
    const { code, lines } = await go("add", { ...emptyWorld(), deny: /POST .*\/workers\/routes/ });
    expect(code).toBe(1);
    expect(lines.some((l) => l.includes("MISSING_PERMISSION Zone > Workers Routes > Edit"))).toBe(true);
  });

  it("plans nothing without the zone", () => {
    expect(planStagingHost({ zone: null, bucketDomains: [], secrets: {}, purgeToken: null, hostRecords: [], routes: [], rulesets: { cache: null, waf: null } } as never).blockers)
      .toEqual(["zone nextap.services is not on this account"]);
  });
});

describe("staging deploy picks the hostname up", () => {
  it("reads the public host and zone from the bucket's custom domain, only when it is on", async () => {
    const on = fakeCloudflare({ ...emptyWorld(), domains: [{ domain: STAGING_HOST, enabled: true, zoneId }] });
    expect(await publicHostFromBucket(on.fetchImpl, { token: "t", account })).toEqual({ host: STAGING_HOST, zoneId });
    const off = fakeCloudflare({ ...emptyWorld(), domains: [{ domain: STAGING_HOST, enabled: false, zoneId }] });
    expect(await publicHostFromBucket(off.fetchImpl, { token: "t", account })).toBeNull();
    const denied = fakeCloudflare({ ...emptyWorld(), deny: /domains\/custom/ });
    expect(await publicHostFromBucket(denied.fetchImpl, { token: "t", account })).toBeNull();
  });

  it("sets the public origin and purge zone on both Workers and keeps workers.dev without them", () => {
    const base = { STAGING_WORKERS_SUBDOMAIN: "team", STAGING_D1_ID: "d1", STAGING_KV_ID: "kv" };
    for (const app of ["staff", "owner"]) {
      const withHost = stagingWranglerConfig(app, { date: "2026-12-01", configDir: "/tmp/x",
        settings: stagingSettings({ ...base, STAGING_PUBLIC_HOST: STAGING_HOST, STAGING_CACHE_ZONE_ID: zoneId }) });
      expect(withHost.vars).toMatchObject({ PUBLIC_PROFILE_ORIGIN: "https://staging.nextap.services", CACHE_PURGE_ZONE_ID: zoneId });
      expect("CACHE_PURGE_API_TOKEN" in withHost.vars).toBe(false);
      const without = stagingWranglerConfig(app, { date: "2026-12-01", configDir: "/tmp/x", settings: stagingSettings(base) });
      expect(without.vars.PUBLIC_PROFILE_ORIGIN).toBe("https://nextap-staging-staff.team.workers.dev");
      expect("CACHE_PURGE_ZONE_ID" in without.vars).toBe(false);
    }
    expect(stagingWranglerConfig("staff", { date: "2026-12-01", configDir: "/tmp/x", settings: stagingSettings({ ...base, STAGING_PUBLIC_HOST: STAGING_HOST }) }).vars.PUBLIC_HOST_FROM_R2).toBe("true");
    expect(() => stagingSettings({ ...base, STAGING_PUBLIC_HOST: "nextap.services" })).toThrow(/STAGING_PUBLIC_HOST/);
    expect(() => stagingSettings({ ...base, STAGING_CACHE_ZONE_ID: "nope" })).toThrow(/zone id/);
  });
});
