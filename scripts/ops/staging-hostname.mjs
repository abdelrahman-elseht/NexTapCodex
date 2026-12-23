// Owns staging's public hostname on the NexTap zone (Phase 3 task 6, owner OK 2026-12-18): staging.nextap.services is
// the R2 custom domain of staging's public bucket, set up like production (docs/ARCHITECTURE.md): a Worker route sends
// staging.nextap.services/api/* to the staff Worker (same origin as the guest page), a cache rule caches /b/* with the
// origin's cache times, a WAF rule blocks every path the guest page does not use, and a purge-only token on the zone is
// stored as CACHE_PURGE_API_TOKEN on both staging Workers so a publish purges https://staging.nextap.services/b/...
// MODE=status reads and prints what is there and what is missing. MODE=add creates only what is missing; it never edits
// or deletes a record, route or rule of another hostname. The one record it removes is the old CNAME of
// staging.nextap.services to the old app's Vercel address (owner's choice 2026-12-14, docs/REBUILD_EXECUTION_PLAN.md
// task 6), and only when it is exactly that record. Every read runs before any write, so a missing permission stops it
// before it changes anything. Like move-domain-dns.mjs it mints a 1-hour token with the zone and R2 rights it needs and
// deletes it at the end (the deploy token has no zone rights). Token values are never printed, not even as a mask
// command, because the workflow copies the output into the public step summary.
// Run by .github/workflows/staging-hostname.yml. The deploy reads the custom domain with publicHostFromBucket() (through
// scripts/build-staging-hosted.mjs --resources) and sets PUBLIC_PROFILE_ORIGIN and CACHE_PURGE_ZONE_ID from it.
// Rollback: infra/cloudflare/STAGING.md, "Staging hostname".
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

export const ZONE_NAME = "nextap.services";
export const STAGING_HOST = `staging.${ZONE_NAME}`;
// Same names as scripts/build-staging-hosted.mjs (checked by tests/unit/staging-hostname.test.ts); not imported, so this
// script runs without npm install.
export const STAGING_PUBLIC_BUCKET = "nextap-staging-app-public-output";
export const STAGING_WORKERS = ["nextap-staging-staff", "nextap-staging-owner"];
export const API_ROUTE = `${STAGING_HOST}/api/*`;
export const OLD_STAGING_CNAME = "2d714148d09163d5.vercel-dns-017.com";
export const PURGE_SECRET = "CACHE_PURGE_API_TOKEN";
export const PURGE_TOKEN_NAME = "nextap-staging-cache-purge";

const path = "http.request.uri.path";
export const CACHE_RULE = {
  description: "NexTap staging guest pages: cache with origin times",
  expression: `(http.host eq "${STAGING_HOST}" and starts_with(${path}, "/b/"))`,
  action: "set_cache_settings",
  action_parameters: { cache: true, edge_ttl: { mode: "respect_origin" }, browser_ttl: { mode: "respect_origin" } },
  enabled: true,
};
// The R2 custom domain would serve every key of the bucket, old publications included; only the guest page's paths pass.
export const WAF_RULE = {
  description: "NexTap staging host: only guest page paths",
  expression: `(http.host eq "${STAGING_HOST}" and not (starts_with(${path}, "/b/") or starts_with(${path}, "/media/")`
    + ` or starts_with(${path}, "/catalogs/") or starts_with(${path}, "/profile-assets/")`
    + ` or (starts_with(${path}, "/publications/") and ${path} contains "/wifi-qr/") or ${path} eq "/sw.js"`
    + ` or starts_with(${path}, "/api/")))`,
  action: "block",
  enabled: true,
};
const PHASES = { cache: "http_request_cache_settings", waf: "http_request_firewall_custom" };

// What each read or write needs, named as on the Cloudflare token page.
export const PERMISSIONS = {
  zone: "Zone > Zone > Read", dns: "Zone > DNS > Read", dnsWrite: "Zone > DNS > Edit",
  routes: "Zone > Workers Routes > Read", routesWrite: "Zone > Workers Routes > Edit",
  cache: "Zone > Cache Rules > Read", cacheWrite: "Zone > Cache Rules > Edit",
  waf: "Zone > Zone WAF > Read", wafWrite: "Zone > Zone WAF > Edit",
  r2: "Account > Workers R2 Storage > Read", r2Write: "Account > Workers R2 Storage > Edit",
  secrets: "Account > Workers Scripts > Read", secretsWrite: "Account > Workers Scripts > Edit",
  tokens: "User > API Tokens > Read", tokensWrite: "User > API Tokens > Edit",
};
// Permission groups of the temporary token, by Cloudflare's group names (only those the account offers are used).
const TEMP_ZONE_GROUPS = ["Zone Read", "DNS Read", "DNS Write", "Workers Routes Read", "Workers Routes Write", "Zone WAF Read",
  "Zone WAF Write", "Cache Settings Read", "Cache Settings Write", "Cache Rules Read", "Cache Rules Write"];
const TEMP_ACCOUNT_GROUPS = ["Workers R2 Storage Read", "Workers R2 Storage Write", "Workers Scripts Read", "Workers Scripts Write"];

export class PermissionError extends Error {
  constructor(permission, detail) { super(`MISSING_PERMISSION ${permission} (${detail})`); this.permission = permission; }
}

/** A Cloudflare API client; /user/tokens calls always use the base token (a minted token cannot manage tokens). */
export function cloudflareClient(fetchImpl, baseToken) {
  let token = baseToken;
  const call = async (method, route, body) => {
    const bearer = route.startsWith("/user/tokens") ? baseToken : token;
    const r = await fetchImpl(`https://api.cloudflare.com/client/v4${route}`, { method,
      headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    const errors = j.errors || [];
    return { ok: r.ok && j.success !== false, status: r.status, result: j.result, codes: errors.map((e) => e.code),
      errors: errors.map((e) => `${e.code} ${e.message}`).join("; ") };
  };
  call.useToken = (value) => { token = value; };
  return call;
}

const denied = (res) => res.status === 401 || res.status === 403 || res.codes.some((c) => c === 10000 || c === 9109);

/** A read that must succeed: a refusal names the permission it needs. */
async function read(cf, permission, method, route, { allow404 = false } = {}) {
  const res = await cf(method, route);
  if (res.ok) return res.result;
  if (allow404 && res.status === 404) return null;
  if (denied(res)) throw new PermissionError(permission, `${method} ${route.split("?")[0]} -> ${res.status} ${res.errors}`);
  throw new Error(`READ_FAILED ${method} ${route.split("?")[0]} -> ${res.status} ${res.errors}`);
}

/** Everything `add` needs to decide, read without changing anything. */
export async function readState(cf, account) {
  const zone = (await read(cf, PERMISSIONS.zone, "GET", `/zones?name=${ZONE_NAME}&account.id=${account}`))?.[0] ?? null;
  const bucketDomains = (await read(cf, PERMISSIONS.r2, "GET", `/accounts/${account}/r2/buckets/${STAGING_PUBLIC_BUCKET}/domains/custom`))?.domains ?? [];
  const secrets = {};
  for (const worker of STAGING_WORKERS) {
    secrets[worker] = ((await read(cf, PERMISSIONS.secrets, "GET", `/accounts/${account}/workers/scripts/${worker}/secrets`)) ?? []).map((s) => s.name);
  }
  const tokens = (await read(cf, PERMISSIONS.tokens, "GET", "/user/tokens?per_page=100")) ?? [];
  const state = { zone, bucketDomains, secrets, purgeToken: tokens.find((t) => t.name === PURGE_TOKEN_NAME) ?? null,
    hostRecords: [], routes: [], rulesets: { cache: null, waf: null } };
  if (!zone) return state;
  state.hostRecords = (await read(cf, PERMISSIONS.dns, "GET", `/zones/${zone.id}/dns_records?name=${STAGING_HOST}&per_page=100`)) ?? [];
  state.routes = (await read(cf, PERMISSIONS.routes, "GET", `/zones/${zone.id}/workers/routes`)) ?? [];
  state.rulesets.cache = await read(cf, PERMISSIONS.cache, "GET", `/zones/${zone.id}/rulesets/phases/${PHASES.cache}/entrypoint`, { allow404: true });
  state.rulesets.waf = await read(cf, PERMISSIONS.waf, "GET", `/zones/${zone.id}/rulesets/phases/${PHASES.waf}/entrypoint`, { allow404: true });
  return state;
}

/** What is in place, what `add` would create, and what stops it (it creates nothing when anything stops it). */
export function planStagingHost(state) {
  const have = [], actions = [], blockers = [];
  if (!state.zone) return { have, actions, blockers: [`zone ${ZONE_NAME} is not on this account`] };
  const domain = state.bucketDomains.find((d) => d.domain === STAGING_HOST);
  if (domain) have.push(`R2 custom domain ${STAGING_HOST} -> ${STAGING_PUBLIC_BUCKET} enabled=${domain.enabled} ownership=${domain.status?.ownership} ssl=${domain.status?.ssl}`);
  else {
    const old = state.hostRecords.filter((r) => r.type === "CNAME" && r.content?.replace(/\.$/, "").toLowerCase() === OLD_STAGING_CNAME);
    const other = state.hostRecords.filter((r) => !old.includes(r));
    if (other.length) blockers.push(`${STAGING_HOST} already has ${other.map((r) => `${r.type} ${r.content}`).join(", ")}; not changed`);
    for (const r of old) actions.push({ kind: "delete_old_cname", id: r.id, text: `DELETE DNS CNAME ${STAGING_HOST} -> ${OLD_STAGING_CNAME} (old app's address, replaced by the R2 custom domain)` });
    actions.push({ kind: "r2_domain", text: `CREATE R2 custom domain ${STAGING_HOST} on bucket ${STAGING_PUBLIC_BUCKET} (Cloudflare adds its proxied DNS record and certificate)` });
  }
  const route = state.routes.find((r) => r.pattern === API_ROUTE);
  if (route && route.script === STAGING_WORKERS[0]) have.push(`Worker route ${API_ROUTE} -> ${route.script}`);
  else if (route) blockers.push(`Worker route ${API_ROUTE} goes to ${route.script || "no Worker"}; not changed`);
  else actions.push({ kind: "route", text: `CREATE Worker route ${API_ROUTE} -> ${STAGING_WORKERS[0]}` });
  for (const [key, rule] of [["cache", CACHE_RULE], ["waf", WAF_RULE]]) {
    const set = state.rulesets[key];
    const found = set?.rules?.find((r) => r.expression === rule.expression);
    const label = key === "cache" ? "cache rule" : "WAF custom rule";
    if (found) have.push(`${label} "${found.description}" (${found.action}, enabled=${found.enabled !== false})`);
    else actions.push({ kind: `${key}_rule`, rulesetId: set?.id ?? null, text: `CREATE ${label} "${rule.description}": ${rule.action} when ${rule.expression}`
      + (set?.id ? ` (added to the zone's existing ${PHASES[key]} rules, which stay as they are)` : ` (new ${PHASES[key]} ruleset)`) });
  }
  const missing = STAGING_WORKERS.filter((w) => !state.secrets[w]?.includes(PURGE_SECRET));
  if (!missing.length) have.push(`${PURGE_SECRET} on ${STAGING_WORKERS.join(" and ")}`);
  else actions.push({ kind: "purge_token", tokenId: state.purgeToken?.id ?? null, workers: STAGING_WORKERS,
    text: `${state.purgeToken ? `ROLL the value of token ${PURGE_TOKEN_NAME}` : `CREATE token ${PURGE_TOKEN_NAME} (Zone > Cache Purge on ${ZONE_NAME} only)`}`
      + ` and SET secret ${PURGE_SECRET} on ${STAGING_WORKERS.join(" and ")}` });
  return { have, actions, blockers };
}

async function write(cf, permission, method, route, body) {
  const res = await cf(method, route, body);
  if (res.ok) return res.result;
  if (denied(res)) throw new PermissionError(permission, `${method} ${route} -> ${res.status} ${res.errors}`);
  throw new Error(`WRITE_FAILED ${method} ${route} -> ${res.status} ${res.errors}`);
}

/** Carries out a plan in a safe order (rules before the hostname goes live, the token last); stops at the first failure. */
export async function applyPlan(cf, account, state, plan, log = console.log) {
  const order = ["route", "cache_rule", "waf_rule", "delete_old_cname", "r2_domain", "purge_token"];
  const zoneId = state.zone.id;
  for (const action of [...plan.actions].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))) {
    if (action.kind === "route") await write(cf, PERMISSIONS.routesWrite, "POST", `/zones/${zoneId}/workers/routes`, { pattern: API_ROUTE, script: STAGING_WORKERS[0] });
    if (action.kind === "cache_rule" || action.kind === "waf_rule") {
      const key = action.kind === "cache_rule" ? "cache" : "waf";
      const rule = key === "cache" ? CACHE_RULE : WAF_RULE;
      const permission = key === "cache" ? PERMISSIONS.cacheWrite : PERMISSIONS.wafWrite;
      if (action.rulesetId) await write(cf, permission, "POST", `/zones/${zoneId}/rulesets/${action.rulesetId}/rules`, rule);
      else await write(cf, permission, "POST", `/zones/${zoneId}/rulesets`, { name: `default ${PHASES[key]}`, kind: "zone", phase: PHASES[key], rules: [rule] });
    }
    if (action.kind === "delete_old_cname") await write(cf, PERMISSIONS.dnsWrite, "DELETE", `/zones/${zoneId}/dns_records/${action.id}`);
    if (action.kind === "r2_domain") {
      await write(cf, PERMISSIONS.r2Write, "POST", `/accounts/${account}/r2/buckets/${STAGING_PUBLIC_BUCKET}/domains/custom`,
        { domain: STAGING_HOST, zoneId, enabled: true, minTLS: "1.2" });
    }
    if (action.kind === "purge_token") await storePurgeToken(cf, account, zoneId, action);
    log(`DONE ${action.text}`);
  }
}

async function storePurgeToken(cf, account, zoneId, action) {
  let value;
  if (action.tokenId) value = await write(cf, PERMISSIONS.tokensWrite, "PUT", `/user/tokens/${action.tokenId}/value`, {});
  else {
    const groups = (await read(cf, PERMISSIONS.tokens, "GET", "/user/tokens/permission_groups")) ?? [];
    const purge = groups.find((g) => g.name === "Cache Purge");
    if (!purge) throw new Error("NO_PERMISSION_GROUP Cache Purge");
    value = (await write(cf, PERMISSIONS.tokensWrite, "POST", "/user/tokens", { name: PURGE_TOKEN_NAME,
      policies: [{ effect: "allow", permission_groups: [{ id: purge.id }], resources: { [`com.cloudflare.api.account.zone.${zoneId}`]: "*" } }] }))?.value;
  }
  if (typeof value !== "string" || !value) throw new Error("PURGE_TOKEN_NO_VALUE");
  for (const worker of action.workers) {
    await write(cf, PERMISSIONS.secretsWrite, "PUT", `/accounts/${account}/workers/scripts/${worker}/secrets`, { name: PURGE_SECRET, text: value, type: "secret_text" });
  }
}

/** The staging public host and its zone when the bucket's custom domain is on, else null (the deploy then keeps the
 *  workers.dev origin). Needs only R2 read, which the deploy token has. */
export async function publicHostFromBucket(fetchImpl, { token, account }) {
  const cf = cloudflareClient(fetchImpl, token);
  const res = await cf("GET", `/accounts/${account}/r2/buckets/${STAGING_PUBLIC_BUCKET}/domains/custom`);
  const domain = res.ok ? (res.result?.domains ?? []).find((d) => d.domain === STAGING_HOST && d.enabled) : null;
  return domain && /^[a-f0-9]{32}$/.test(domain.zoneId ?? "") ? { host: STAGING_HOST, zoneId: domain.zoneId } : null;
}

async function mintTemp(cf, account, log) {
  const groups = (await read(cf, PERMISSIONS.tokens, "GET", "/user/tokens/permission_groups")) ?? [];
  const pick = (names, scope) => groups.filter((g) => names.includes(g.name) && (g.scopes || []).some((s) => s === scope));
  const zoneGroups = pick(TEMP_ZONE_GROUPS, "com.cloudflare.api.account.zone");
  const accountGroups = pick(TEMP_ACCOUNT_GROUPS, "com.cloudflare.api.account");
  log(`TEMP_GROUPS ${[...zoneGroups, ...accountGroups].map((g) => g.name).join(" | ")}`);
  const made = await write(cf, PERMISSIONS.tokensWrite, "POST", "/user/tokens", {
    name: `nextap-temp-staging-host-${Date.now()}`,
    expires_on: new Date(Date.now() + 3600e3).toISOString().replace(/\.\d+Z$/, "Z"),
    policies: [
      { effect: "allow", permission_groups: zoneGroups.map((g) => ({ id: g.id })), resources: { [`com.cloudflare.api.account.${account}`]: { "com.cloudflare.api.account.zone.*": "*" } } },
      { effect: "allow", permission_groups: accountGroups.map((g) => ({ id: g.id })), resources: { [`com.cloudflare.api.account.${account}`]: "*" } },
    ].filter((policy) => policy.permission_groups.length),
  });
  if (!made?.value) throw new Error("TEMP_TOKEN_FAILED");
  log("TEMP_TOKEN_MADE");
  return made;
}

/** status or add; returns the exit code. */
export async function run({ mode, token, account, fetchImpl = fetch, log = console.log, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  if (!token || !/^[a-f0-9]{32}$/.test(account ?? "")) { log("::error::CLOUDFLARE_API_TOKEN or CLOUDFLARE_ACCOUNT_ID missing"); return 1; }
  if (!["status", "add"].includes(mode)) { log(`::error::MODE must be status or add, not ${mode}`); return 1; }
  const cf = cloudflareClient(fetchImpl, token);
  let temp = null, code = 0;
  try {
    temp = await mintTemp(cf, account, log);
    cf.useToken(temp.value);
    await wait(5000);
    const state = await readState(cf, account);
    const plan = planStagingHost(state);
    if (state.zone) log(`ZONE ${state.zone.name} id=${state.zone.id} status=${state.zone.status} plan=${state.zone.plan?.name}`);
    for (const line of plan.have) log(`HAVE ${line}`);
    for (const line of plan.blockers) log(`BLOCKED ${line}`);
    for (const action of plan.actions) log(`${mode === "add" ? "WILL" : "MISSING"} ${action.text}`);
    if (plan.blockers.length) code = 1;
    else if (mode === "add" && plan.actions.length) await applyPlan(cf, account, state, plan, log);
    const created = mode === "add" && !plan.blockers.length ? plan.actions.length : 0;
    log(`SUMMARY have=${plan.have.length} missing=${plan.actions.length - created} created=${created} blocked=${plan.blockers.length}`);
    if (state.zone) log(`STAGING_CACHE_ZONE_ID=${state.zone.id}`);
  } catch (e) {
    log(`::error::${e.message || e}${e instanceof PermissionError ? " - add this permission to the token; nothing after this step was changed" : ""}`);
    code = 1;
  } finally {
    if (temp?.id) {
      const d = await cf("DELETE", `/user/tokens/${temp.id}`);
      log(`TEMP_TOKEN_DELETED ${d.ok ? "ok" : `FAILED ${d.status} ${d.errors}`}`);
    }
  }
  return code;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await run({ mode: process.env.MODE || "status", token: process.env.CLOUDFLARE_API_TOKEN, account: process.env.CLOUDFLARE_ACCOUNT_ID });
}
