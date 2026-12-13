// Daily cache, cost and error check (cost plan, Dec 13; phase 3 task 7). Fails, so GitHub emails the repo owner, when:
//  - guests' files on the public domain were answered from Cloudflare's cache less than MIN_HIT_RATE of the time (last 24 h);
//  - this month's Cloudflare bill, projected to month end at list prices, passes the account budget;
//  - one environment's use this month, at list price with no free allowance, passes its own limit (a runaway staging or
//    demo shows here long before the shared free allowance runs out);
//  - production or staging Workers failed more than the error limit in the last 24 h.
// Meters: Worker requests and CPU, D1 rows and storage, Durable Object requests, run time, rows and storage, KV,
// R2 operations and storage, Analytics Engine points, and logs (estimated from each Worker's log settings).
// Environments, limits and error thresholds: infra/cloudflare/cost-environments.json.
// Needs CLOUDFLARE_ANALYTICS_TOKEN (or CLOUDFLARE_API_TOKEN) with Account Analytics: Read, Workers Scripts: Read,
// D1: Read, Workers KV: Read and Account Settings: Read, plus Zone Analytics: Read on the public zone; and
// CLOUDFLARE_ACCOUNT_ID. The hit-rate part also needs PUBLIC_ZONE_ID and PUBLIC_HOST; without them it is skipped.
// A meter the token cannot read is listed as not counted, and the run warns, rather than failing.
import { readFile, appendFile } from "node:fs/promises";
import {
  budgetProblems, errorProblems, formatReport, kvMeter, logEvents, logSamplingNotices, monthScale, r2Class, summarize,
} from "./cost-model.mjs";

const TOKEN = process.env.CLOUDFLARE_ANALYTICS_TOKEN || process.env.CLOUDFLARE_API_TOKEN;
const ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID;
const ZONE = process.env.PUBLIC_ZONE_ID, HOST = process.env.PUBLIC_HOST;
const MIN_HIT_RATE = Number(process.env.MIN_HIT_RATE ?? 0.95);
const config = JSON.parse(await readFile(new URL("../../infra/cloudflare/cost-environments.json", import.meta.url), "utf8"));
if (process.env.BUDGET_USD) config.accountBudgetUsd = Number(process.env.BUDGET_USD);
const day = 86_400_000;
const API = "https://api.cloudflare.com/client/v4";
const headers = () => ({ authorization: `Bearer ${TOKEN}`, "content-type": "application/json" });

async function gql(query, variables) {
  const r = await fetch(`${API}/graphql`, { method: "POST", headers: headers(), body: JSON.stringify({ query, variables }) });
  const body = await r.json();
  if (body.errors?.length) throw new Error(body.errors.map((e) => e.message).join("; "));
  return body.data;
}
async function rest(path, init = {}) {
  const r = await fetch(`${API}${path}`, { ...init, headers: { ...headers(), ...(init.headers ?? {}) } });
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = { success: false, raw: text }; }
  if (!r.ok || body.success === false) throw new Error(`${path}: HTTP ${r.status} ${(body.errors ?? []).map((e) => e.message).join("; ") || String(body.raw ?? "").slice(0, 200)}`);
  return body;
}
async function restAll(path) {
  const out = [];
  for (let page = 1; page < 50; page++) {
    const sep = path.includes("?") ? "&" : "?";
    const body = await rest(`${path}${sep}per_page=100&page=${page}`);
    out.push(...(body.result ?? []));
    const info = body.result_info;
    if (!info || (body.result ?? []).length < 100 || (info.total_pages && page >= info.total_pages)) break;
  }
  return out;
}

// --- GraphQL schema discovery, so a renamed or missing field skips one meter instead of failing the run.
const unwrap = (t) => { while (t && !t.name) t = t.ofType; return t?.name; };
const typeCache = {};
async function fieldsOf(typeName) {
  if (!typeName) return [];
  if (!typeCache[typeName]) {
    const d = await gql(`query($n:String!){__type(name:$n){fields{name type{name ofType{name ofType{name ofType{name}}}} args{name type{name ofType{name}}}} inputFields{name}}}`, { n: typeName });
    typeCache[typeName] = d.__type ?? { fields: [], inputFields: [] };
  }
  return typeCache[typeName];
}
let accountTypeName;
async function accountType() {
  if (accountTypeName) return accountTypeName;
  const q = (await gql("{__schema{queryType{name}}}")).__schema.queryType.name;
  const viewer = unwrap((await fieldsOf(q)).fields.find((f) => f.name === "viewer").type);
  return (accountTypeName = unwrap((await fieldsOf(viewer)).fields.find((f) => f.name === "accounts").type));
}
const datasets = {};
async function dataset(name) {
  if (name in datasets) return datasets[name];
  const field = (await fieldsOf(await accountType())).fields.find((f) => f.name === name);
  if (!field) return (datasets[name] = null);
  const filterArg = field.args.find((a) => a.name === "filter");
  const filterType = filterArg.type.name ?? filterArg.type.ofType?.name;
  const filterFields = new Set((await fieldsOf(filterType)).inputFields?.map((f) => f.name) ?? []);
  const group = (await fieldsOf(unwrap(field.type))).fields;
  const sub = async (n) => new Set((await fieldsOf(unwrap(group.find((f) => f.name === n)?.type))).fields?.map((f) => f.name) ?? []);
  return (datasets[name] = { filterType, filterFields, sum: await sub("sum"), max: await sub("max"), dims: await sub("dimensions") });
}

// Queries one account dataset over [from, to) in one-day slices (adaptive datasets cap a query's time range).
// want: { sum: [...], max: [...], dims: [...] }; only fields the dataset has are asked for. Returns rows and what was missing.
async function query(name, want, from, to) {
  const ds = await dataset(name);
  if (!ds) return { rows: [], missing: [`${name} (no such data)`] };
  const sum = (want.sum ?? []).filter((f) => ds.sum.has(f)), max = (want.max ?? []).filter((f) => ds.max.has(f));
  const dims = (want.dims ?? []).filter((f) => ds.dims.has(f));
  const missing = [...(want.sum ?? []).filter((f) => !ds.sum.has(f)), ...(want.max ?? []).filter((f) => !ds.max.has(f))].map((f) => `${name}.${f}`);
  if (!sum.length && !max.length) return { rows: [], missing };
  const byDatetime = ds.filterFields.has("datetime_geq");
  const parts = [sum.length ? `sum{${sum.join(" ")}}` : "", max.length ? `max{${max.join(" ")}}` : "", dims.length ? `dimensions{${dims.join(" ")}}` : ""].join(" ");
  const q = `query($a:String!,$f:${ds.filterType}){viewer{accounts(filter:{accountTag:$a}){x:${name}(limit:10000,filter:$f){${parts}}}}}`;
  const rows = [];
  // Datasets kept by date only are asked one calendar day at a time; the others one 24-hour slice at a time.
  const first = byDatetime ? from.getTime() : Math.floor(from.getTime() / day) * day;
  for (let t = first; t < to.getTime(); t += day) {
    const date = new Date(t).toISOString().slice(0, 10);
    const f = byDatetime
      ? { datetime_geq: new Date(t).toISOString(), datetime_lt: new Date(Math.min(t + day, to.getTime())).toISOString() }
      : { date_geq: date, date_leq: date };
    for (const row of (await gql(q, { a: ACCOUNT, f })).viewer.accounts[0].x) rows.push({ ...row, sliceStart: t });
  }
  return { rows, missing, dims };
}

// Latest size per resource: the largest value seen on the most recent day that has data.
function latest(rows, key, value) {
  const lastDay = Math.max(-Infinity, ...rows.map((r) => r.sliceStart));
  const out = {};
  for (const r of rows.filter((x) => x.sliceStart === lastDay)) {
    const k = key(r);
    out[k] = Math.max(out[k] ?? 0, value(r));
  }
  return out;
}

async function names() {
  const safe = async (fn, label, missing) => { try { return await fn(); } catch (e) { missing.push(`${label} (${e.message.slice(0, 120)})`); return []; } };
  const missing = [];
  const d1 = await safe(() => restAll(`/accounts/${ACCOUNT}/d1/database`), "D1 database names", missing);
  const kv = await safe(() => restAll(`/accounts/${ACCOUNT}/storage/kv/namespaces`), "KV namespace names", missing);
  const dos = await safe(() => restAll(`/accounts/${ACCOUNT}/workers/durable_objects/namespaces`), "Durable Object owners", missing);
  const scripts = await safe(() => restAll(`/accounts/${ACCOUNT}/workers/scripts`), "Worker list", missing);
  const settings = {};
  for (const s of scripts) {
    try { settings[s.id] = (await rest(`/accounts/${ACCOUNT}/workers/scripts/${encodeURIComponent(s.id)}/settings`)).result; }
    catch (e) { missing.push(`log settings of ${s.id} (${e.message.slice(0, 80)})`); }
  }
  return {
    missing, settings,
    d1: Object.fromEntries(d1.map((d) => [d.uuid, d.name])),
    kv: Object.fromEntries(kv.map((n) => [n.id, n.title])),
    doScript: Object.fromEntries(dos.map((n) => [n.id, n.script ?? n.name])),
  };
}

async function analyticsEnginePoints(from) {
  const sql = async (text) => {
    const r = await fetch(`${API}/accounts/${ACCOUNT}/analytics_engine/sql`, { method: "POST", headers: { authorization: `Bearer ${TOKEN}` }, body: text });
    if (!r.ok) throw new Error(`HTTP ${r.status} ${(await r.text()).slice(0, 120)}`);
    return (await r.json()).data ?? [];
  };
  const tables = (await sql("SHOW TABLES FORMAT JSON")).map((t) => t.dataset ?? t.name ?? Object.values(t)[0]);
  const since = from.toISOString().slice(0, 19).replace("T", " ");
  const out = [];
  for (const t of tables.filter((x) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(String(x)))) {
    const rows = await sql(`SELECT SUM(_sample_interval) AS n FROM ${t} WHERE timestamp >= toDateTime('${since}') FORMAT JSON`);
    out.push({ meter: "aePoints", resource: t, value: Number(rows[0]?.n ?? 0) });
  }
  return out;
}

async function collect() {
  const now = new Date(), start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const lastTwoDays = new Date(now - 2 * day);
  const n = await names();
  const missing = [...n.missing];
  const rows = [];
  const add = (meter, resource, value) => rows.push({ meter, resource: resource ?? "@account", value: Number(value ?? 0) });
  const run = async (label, fn) => { try { await fn(); } catch (e) { missing.push(`${label} (${e.message.slice(0, 160)})`); } };
  const workerRequests = {};

  await run("Workers", async () => {
    const r = await query("workersInvocationsAdaptive", { sum: ["requests", "cpuTimeUs"], dims: ["scriptName"] }, start, now);
    missing.push(...r.missing);
    for (const x of r.rows) {
      add("workersRequests", x.dimensions?.scriptName, x.sum.requests);
      add("workersCpuMs", x.dimensions?.scriptName, (x.sum.cpuTimeUs ?? 0) / 1000);
      workerRequests[x.dimensions?.scriptName] = (workerRequests[x.dimensions?.scriptName] ?? 0) + (x.sum.requests ?? 0);
    }
  });
  await run("D1 rows", async () => {
    const r = await query("d1AnalyticsAdaptiveGroups", { sum: ["rowsRead", "rowsWritten"], dims: ["databaseId"] }, start, now);
    missing.push(...r.missing);
    for (const x of r.rows) {
      const name = n.d1[x.dimensions?.databaseId] ?? x.dimensions?.databaseId;
      add("d1RowsRead", name, x.sum.rowsRead); add("d1RowsWritten", name, x.sum.rowsWritten);
    }
  });
  await run("D1 storage", async () => {
    const r = await query("d1StorageAdaptiveGroups", { max: ["databaseSizeBytes"], dims: ["databaseId"] }, lastTwoDays, now);
    missing.push(...r.missing);
    for (const [id, bytes] of Object.entries(latest(r.rows, (x) => x.dimensions?.databaseId, (x) => x.max.databaseSizeBytes ?? 0))) add("d1StorageGB", n.d1[id] ?? id, bytes / 1e9);
  });
  const doOwner = (d) => d?.scriptName ?? n.doScript[d?.namespaceId] ?? (d?.namespaceId ? `durable object ${d.namespaceId}` : undefined);
  await run("Durable Object requests", async () => {
    const r = await query("durableObjectsInvocationsAdaptiveGroups", { sum: ["requests"], dims: ["scriptName", "namespaceId"] }, start, now);
    missing.push(...r.missing);
    for (const x of r.rows) add("doRequests", doOwner(x.dimensions), x.sum.requests);
  });
  await run("Durable Object run time and rows", async () => {
    const r = await query("durableObjectsPeriodicGroups", { sum: ["activeTime", "rowsRead", "rowsWritten"], dims: ["scriptName", "namespaceId"] }, start, now);
    missing.push(...r.missing);
    // activeTime is in microseconds; run time is billed for 128 MB, so GB-s = seconds x 0.125.
    for (const x of r.rows) {
      const owner = doOwner(x.dimensions);
      add("doDurationGBs", owner, ((x.sum.activeTime ?? 0) / 1e6) * 0.125);
      if (x.sum.rowsRead != null) add("doRowsRead", owner, x.sum.rowsRead);
      if (x.sum.rowsWritten != null) add("doRowsWritten", owner, x.sum.rowsWritten);
    }
  });
  await run("Durable Object storage", async () => {
    const r = await query("durableObjectsStorageGroups", { max: ["storedBytes"], dims: ["scriptName", "namespaceId"] }, lastTwoDays, now);
    missing.push(...r.missing);
    for (const [owner, bytes] of Object.entries(latest(r.rows, (x) => doOwner(x.dimensions) ?? "@account", (x) => x.max.storedBytes ?? 0))) add("doStorageGB", owner, bytes / 1e9);
  });
  await run("KV operations", async () => {
    const r = await query("kvOperationsAdaptiveGroups", { sum: ["requests"], dims: ["namespaceId", "actionType"] }, start, now);
    missing.push(...r.missing);
    for (const x of r.rows) { const m = kvMeter(x.dimensions?.actionType); if (m) add(m, n.kv[x.dimensions?.namespaceId] ?? x.dimensions?.namespaceId, x.sum.requests); }
  });
  await run("KV storage", async () => {
    const r = await query("kvStorageAdaptiveGroups", { max: ["byteCount"], dims: ["namespaceId"] }, lastTwoDays, now);
    missing.push(...r.missing);
    for (const [id, bytes] of Object.entries(latest(r.rows, (x) => x.dimensions?.namespaceId, (x) => x.max.byteCount ?? 0))) add("kvStorageGB", n.kv[id] ?? id, bytes / 1e9);
  });
  await run("R2 operations", async () => {
    const r = await query("r2OperationsAdaptiveGroups", { sum: ["requests"], dims: ["bucketName", "actionType"] }, start, now);
    missing.push(...r.missing);
    for (const x of r.rows) { const m = r2Class(x.dimensions?.actionType); if (m) add(m, x.dimensions?.bucketName, x.sum.requests); }
  });
  await run("R2 storage", async () => {
    const r = await query("r2StorageAdaptiveGroups", { max: ["payloadSize", "metadataSize"], dims: ["bucketName"] }, lastTwoDays, now);
    missing.push(...r.missing);
    for (const [b, bytes] of Object.entries(latest(r.rows, (x) => x.dimensions?.bucketName, (x) => (x.max.payloadSize ?? 0) + (x.max.metadataSize ?? 0)))) add("r2StorageGB", b, bytes / 1e9);
  });
  await run("Analytics Engine", async () => { rows.push(...(await analyticsEnginePoints(start))); });
  // Logs: Cloudflare's analytics do not report log volume, so it is estimated from each Worker's log settings.
  for (const [script, reqs] of Object.entries(workerRequests)) {
    const events = logEvents(n.settings[script], reqs, config);
    if (events) add("logsIngestGB", script, (events * config.logs.bytesPerEvent) / 1e9);
  }
  return { rows, missing, settings: n.settings, scale: monthScale(now) };
}

async function errors() {
  const to = new Date(), from = new Date(to - day);
  const r = await query("workersInvocationsAdaptive", { sum: ["requests", "errors"], dims: ["scriptName"] }, from, to);
  const rows = r.rows.map((x) => ({ resource: x.dimensions?.scriptName, requests: x.sum.requests, errors: x.sum.errors }));
  const d = await query("durableObjectsInvocationsAdaptiveGroups", { sum: ["requests", "errors"], dims: ["scriptName", "namespaceId"] }, from, to).catch(() => ({ rows: [] }));
  const owners = (await restAll(`/accounts/${ACCOUNT}/workers/durable_objects/namespaces`).catch(() => [])).reduce((o, x) => ({ ...o, [x.id]: x.script }), {});
  for (const x of d.rows) rows.push({ resource: x.dimensions?.scriptName ?? owners[x.dimensions?.namespaceId], requests: x.sum.requests ?? 0, errors: x.sum.errors ?? 0 });
  return errorProblems(rows, config);
}

async function hitRate() {
  if (!ZONE || !HOST) { console.log("Cache hit rate: skipped (PUBLIC_ZONE_ID or PUBLIC_HOST not set)."); return []; }
  const to = new Date(), from = new Date(to - day);
  const q = `query($z:String!,$f:ZoneHttpRequestsAdaptiveGroupsFilter_InputObject){viewer{zones(filter:{zoneTag:$z}){x:httpRequestsAdaptiveGroups(limit:100,filter:$f){count dimensions{cacheStatus}}}}}`;
  const f = { datetime_geq: from.toISOString(), datetime_lt: to.toISOString(), clientRequestHTTPHost: HOST, clientRequestPath_notlike: "/api/%", requestSource: "eyeball" };
  const rows = (await gql(q, { z: ZONE, f })).viewer.zones[0].x;
  const total = rows.reduce((s, r) => s + r.count, 0);
  const cached = rows.filter((r) => ["hit", "stale", "revalidated", "updating"].includes(r.dimensions.cacheStatus)).reduce((s, r) => s + r.count, 0);
  if (total === 0) { console.log("Cache hit rate: no guest requests in the last 24 h."); return []; }
  const rate = cached / total;
  console.log(`Cache hit rate, last 24 h: ${(rate * 100).toFixed(2)}% of ${total} guest requests (alert below ${MIN_HIT_RATE * 100}%)`);
  for (const r of rows) console.log(`  ${r.dimensions.cacheStatus}: ${r.count}`);
  return rate >= MIN_HIT_RATE ? [] : [`Cache hit rate ${(rate * 100).toFixed(2)}% is under ${MIN_HIT_RATE * 100}%.`];
}

async function main() {
  if (!TOKEN || !ACCOUNT) { console.log("CLOUDFLARE_ANALYTICS_TOKEN or CLOUDFLARE_ACCOUNT_ID not set: nothing checked."); return; }
  const problems = [], notices = [];
  const report = [];
  try { problems.push(...(await hitRate())); } catch (e) { problems.push(`Cache hit rate check failed: ${e.message}`); }
  try {
    const c = await collect();
    const s = summarize(c.rows, { scale: c.scale, config });
    report.push(formatReport(s, config, c.missing));
    problems.push(...budgetProblems(s, config));
    notices.push(...logSamplingNotices(c.settings, config));
    if (c.missing.length) notices.push(`Some meters were not counted: ${c.missing.length} (listed in the report).`);
  } catch (e) { problems.push(`Cost check failed: ${e.message}`); }
  try {
    const e = await errors();
    const lines = Object.entries(e.byEnv).map(([k, v]) => `  ${k}: ${v.errors} errors in ${v.requests} requests`);
    report.push(`Errors, last 24 h (limit ${config.errors.maxRate * 100}% once there are ${config.errors.minErrors} or more, production and staging only):\n${lines.join("\n") || "  no requests"}`);
    problems.push(...e.problems);
  } catch (e) { problems.push(`Error check failed: ${e.message}`); }
  const text = report.join("\n\n");
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `## Cloudflare cost and safety check\n\n\`\`\`\n${text}\n\`\`\`\n${[...problems.map((p) => `- Problem: ${p}`), ...notices.map((p) => `- Note: ${p}`)].join("\n")}\n`);
  for (const nt of notices) console.log(`::warning::${nt}`);
  if (problems.length) { for (const p of problems) console.error(`::error::${p}`); process.exitCode = 1; return; }
  console.log("All checks passed.");
}
await main();
