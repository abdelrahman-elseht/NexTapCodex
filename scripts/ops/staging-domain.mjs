// Owns staging's own hostname on the NexTap domain (Phase 3 task 6): guest files from staging's public R2 bucket through
// an R2 custom domain, the Cache Everything rule, Smart Tiered Cache, the firewall rule that limits the host to guest
// paths, the Worker route for /api/*, and the cache purge key the Workers use when a page is published.
// It only ever touches the one host in STAGING_PUBLIC_HOST (which must start with "staging") and nextap-staging-*
// resources; other rules on the zone are kept as they are. Every step is safe to run again.
//   node scripts/ops/staging-domain.mjs --zone     before the build: finds the zone, puts the bucket on the host, sets the
//                                                  cache rule, firewall rule and tiered cache, and prints
//                                                  STAGING_PUBLIC_HOST=... and STAGING_PUBLIC_ZONE_ID=... for the build.
//                                                  Prints nothing (and the build keeps workers.dev) while the host is
//                                                  unset or the zone is not active yet.
//   node scripts/ops/staging-domain.mjs --worker   after both Workers are deployed: the /api/* route and the purge key.
// Needs CLOUDFLARE_API_TOKEN (Workers, R2, Zone rulesets and settings, Workers routes, and API token edit) and
// CLOUDFLARE_ACCOUNT_ID. Never prints a token or a secret value. Guide: infra/cloudflare/STAGING_DOMAIN.md.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const STAGING_PUBLIC_BUCKET = "nextap-staging-app-public-output";
export const STAGING_API_WORKER = "nextap-staging-staff";
export const STAGING_WORKERS = ["nextap-staging-staff", "nextap-staging-owner"];
export const PURGE_TOKEN_NAME = "nextap-staging-cache-purge";
export const RULE_REFS = { cache: "nextap_staging_cache_everything", firewall: "nextap_staging_guest_paths_only" };
/** Paths a guest may load on the public host (ARCHITECTURE.md); everything else in the bucket stays unreachable. */
export const GUEST_PATH_PREFIXES = ["/b/", "/media/", "/catalogs/", "/profile-assets/", "/api/"];

/** The checked staging host, lower case. Stops on anything that is not a plain hostname starting with "staging". */
export function stagingHost(value) {
  const host = String(value ?? "").trim().toLowerCase().replace(/\.$/, "");
  if (!host) return "";
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) || host.split(".").some((label) => !label || label.length > 63 || label.startsWith("-") || label.endsWith("-"))) {
    throw new Error(`staging-domain: STAGING_PUBLIC_HOST is not a hostname: ${host}`);
  }
  if (!/^staging(-[a-z0-9-]+)?$/.test(host.split(".")[0])) throw new Error("staging-domain: STAGING_PUBLIC_HOST must start with \"staging\" (never the production host)");
  return host;
}

/** Names the zone could have, longest first: staging.app.nextap.com tries app.nextap.com, then nextap.com. */
export const zoneCandidates = (host) => host.split(".").slice(1).map((_, i, labels) => labels.slice(i).join(".")).filter((name) => name.includes("."));

const onHost = (host) => `http.host eq "${host}"`;
const path = "http.request.uri.path";

/** Cache Everything on the host except /api/*, the origin's cache times at the edge and in browsers, query string ignored. */
export function cacheRule(host) {
  return {
    ref: RULE_REFS.cache,
    description: `NexTap staging: cache guest files on ${host}`,
    expression: `${onHost(host)} and not starts_with(${path}, "/api/")`,
    action: "set_cache_settings",
    action_parameters: {
      cache: true,
      edge_ttl: { mode: "respect_origin" },
      browser_ttl: { mode: "respect_origin" },
      cache_key: { custom_key: { query_string: { exclude: { all: true } } } },
    },
    enabled: true,
  };
}

/** Blocks every path on the host that is not a guest path, so old publication versions in the bucket stay unreachable. */
export function firewallRule(host) {
  const allowed = [
    ...GUEST_PATH_PREFIXES.map((prefix) => `starts_with(${path}, "${prefix}")`),
    `${path} eq "/sw.js"`,
    `(starts_with(${path}, "/publications/") and ${path} contains "/wifi-qr/")`,
  ].join(" or ");
  return {
    ref: RULE_REFS.firewall,
    description: `NexTap staging: only guest paths on ${host}`,
    expression: `${onHost(host)} and not (${allowed})`,
    action: "block",
    enabled: true,
  };
}

export const apiRoutePattern = (host) => `${host}/api/*`;

/** Keeps the zone's other rules and puts ours in (replacing an older copy with the same ref). */
export function mergeRules(existing, rule) {
  const readOnly = new Set(["version", "last_updated"]);
  const kept = (existing ?? []).filter((r) => r.ref !== rule.ref)
    .map((r) => Object.fromEntries(Object.entries(r).filter(([key]) => !readOnly.has(key))));
  return [...kept, rule];
}

function client(env = process.env) {
  const token = env.CLOUDFLARE_API_TOKEN ?? "", account = env.CLOUDFLARE_ACCOUNT_ID ?? "";
  if (!token) throw new Error("staging-domain: CLOUDFLARE_API_TOKEN is missing");
  if (!/^[a-f0-9]{32}$/.test(account)) throw new Error("staging-domain: CLOUDFLARE_ACCOUNT_ID is missing or not an account id");
  const call = async (method, route, body) => {
    const response = await fetch(`https://api.cloudflare.com/client/v4${route}`, {
      method, headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const json = await response.json().catch(() => ({}));
    return { ok: response.ok && json.success !== false, status: response.status, result: json.result,
      errors: (json.errors ?? []).map((e) => `${e.code} ${e.message}`).join("; ") };
  };
  const must = async (method, route, body) => {
    const res = await call(method, route, body);
    if (!res.ok) throw new Error(`staging-domain: ${method} ${route.replace(/[a-f0-9]{32}/g, "<id>")} failed (${res.status} ${res.errors})`);
    return res.result;
  };
  return { account, call, must };
}

const log = (line) => console.error(line);

/** The active zone that holds the host, or null (with a notice) while the domain is not on Cloudflare yet. */
async function findZone(cf, host) {
  for (const name of zoneCandidates(host)) {
    const zones = await cf.must("GET", `/zones?name=${encodeURIComponent(name)}&account.id=${cf.account}`);
    const zone = zones?.[0];
    if (!zone) continue;
    if (zone.status !== "active") { log(`Zone ${name} is ${zone.status}: its nameservers are not switched to Cloudflare yet. Staging stays on workers.dev.`); return null; }
    return zone;
  }
  log(`No zone for ${host} on this account yet. Staging stays on workers.dev.`);
  return null;
}

async function upsertRule(cf, zoneId, phase, rule) {
  const entry = await cf.call("GET", `/zones/${zoneId}/rulesets/phases/${phase}/entrypoint`);
  if (!entry.ok && entry.status !== 404) throw new Error(`staging-domain: reading ${phase} failed (${entry.status} ${entry.errors})`);
  await cf.must("PUT", `/zones/${zoneId}/rulesets/phases/${phase}/entrypoint`, { rules: mergeRules(entry.ok ? entry.result?.rules : [], rule) });
  log(`Rule ${rule.ref} set (${phase})`);
}

async function bucketOnHost(cf, zoneId, host) {
  const base = `/accounts/${cf.account}/r2/buckets/${STAGING_PUBLIC_BUCKET}/domains/custom`;
  const domains = (await cf.must("GET", base))?.domains ?? [];
  const current = domains.find((d) => d.domain === host);
  if (current?.enabled) { log(`${STAGING_PUBLIC_BUCKET} already serves ${host}`); return; }
  if (current) await cf.must("PUT", `${base}/${host}`, { enabled: true, minTLS: "1.2" });
  else await cf.must("POST", base, { domain: host, zoneId, enabled: true, minTLS: "1.2" });
  log(`${STAGING_PUBLIC_BUCKET} now serves ${host}`);
}

export async function applyZone(env = process.env) {
  const host = stagingHost(env.STAGING_PUBLIC_HOST);
  if (!host) { log("STAGING_PUBLIC_HOST is not set: staging stays on workers.dev."); return null; }
  const cf = client(env);
  const zone = await findZone(cf, host);
  if (!zone) return null;
  await bucketOnHost(cf, zone.id, host);
  await upsertRule(cf, zone.id, "http_request_cache_settings", cacheRule(host));
  await upsertRule(cf, zone.id, "http_request_firewall_custom", firewallRule(host));
  await cf.must("PATCH", `/zones/${zone.id}/argo/tiered_caching`, { value: "on" });
  await cf.must("PATCH", `/zones/${zone.id}/cache/tiered_cache_smart_topology_enable`, { value: "on" });
  log("Smart Tiered Cache on");
  console.log(`STAGING_PUBLIC_HOST=${host}\nSTAGING_PUBLIC_ZONE_ID=${zone.id}`);
  return { host, zoneId: zone.id };
}

async function apiRoute(cf, zoneId, host) {
  const pattern = apiRoutePattern(host);
  const routes = await cf.must("GET", `/zones/${zoneId}/workers/routes`);
  const current = (routes ?? []).find((r) => r.pattern === pattern);
  if (current?.script === STAGING_API_WORKER) { log(`Route ${pattern} already goes to ${STAGING_API_WORKER}`); return; }
  if (current) await cf.must("PUT", `/zones/${zoneId}/workers/routes/${current.id}`, { pattern, script: STAGING_API_WORKER });
  else await cf.must("POST", `/zones/${zoneId}/workers/routes`, { pattern, script: STAGING_API_WORKER });
  log(`Route ${pattern} -> ${STAGING_API_WORKER}`);
}

/** Makes a token that may only purge this zone's cache. Tries an account-owned token first, then a user token. */
async function createPurgeToken(cf, zoneId) {
  for (const base of [`/accounts/${cf.account}/tokens`, "/user/tokens"]) {
    const groups = await cf.call("GET", `${base}/permission_groups`);
    const purge = groups.ok && (groups.result ?? []).find((g) => g.name === "Cache Purge");
    if (!purge) continue;
    const old = await cf.call("GET", `${base}?per_page=100`);
    for (const token of (old.ok ? old.result : []) ?? []) {
      // An earlier key with this name that no Worker holds (a run that stopped halfway) is ours and unusable: remove it.
      if (token.name === PURGE_TOKEN_NAME) await cf.call("DELETE", `${base}/${token.id}`);
    }
    const resources = { [`com.cloudflare.api.account.zone.${zoneId}`]: "*" };
    const made = await cf.call("POST", base, { name: PURGE_TOKEN_NAME, policies: [{ effect: "allow", resources, permission_groups: [{ id: purge.id }] }] });
    if (made.ok && made.result?.value) return made.result.value;
    log(`Could not make the purge key at ${base} (${made.status} ${made.errors})`);
  }
  throw new Error("staging-domain: the deploy token cannot make API tokens; make one with only Zone > Cache Purge on the zone and store it as CACHE_PURGE_API_TOKEN on both staging Workers");
}

async function purgeKey(cf, zoneId) {
  const held = await Promise.all(STAGING_WORKERS.map(async (name) =>
    ((await cf.must("GET", `/accounts/${cf.account}/workers/scripts/${name}/secrets`)) ?? []).some((s) => s.name === "CACHE_PURGE_API_TOKEN")));
  if (held.every(Boolean)) { log("Both staging Workers already hold the purge key"); return; }
  if (held.some(Boolean)) throw new Error("staging-domain: only one staging Worker holds CACHE_PURGE_API_TOKEN; copy it to the other or remove it from both");
  const value = await createPurgeToken(cf, zoneId);
  for (const name of STAGING_WORKERS) {
    await cf.must("PUT", `/accounts/${cf.account}/workers/scripts/${name}/secrets`, { name: "CACHE_PURGE_API_TOKEN", text: value, type: "secret_text" });
  }
  log("Purge key made and stored on both staging Workers (value not shown)");
}

export async function applyWorker(env = process.env) {
  const host = stagingHost(env.STAGING_PUBLIC_HOST);
  const zoneId = (env.STAGING_PUBLIC_ZONE_ID ?? "").trim();
  if (!host || !zoneId) { log("No active staging host: route and purge key skipped."); return; }
  if (!/^[a-f0-9]{32}$/.test(zoneId)) throw new Error("staging-domain: STAGING_PUBLIC_ZONE_ID is not a zone id");
  const cf = client(env);
  await apiRoute(cf, zoneId, host);
  await purgeKey(cf, zoneId);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--zone")) await applyZone();
  else if (process.argv.includes("--worker")) await applyWorker();
  else throw new Error("staging-domain: pass --zone or --worker");
}
