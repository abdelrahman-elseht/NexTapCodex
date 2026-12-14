// Daily cost check (Phase 3 task 7). Reads Cloudflare's own usage meters for this month and for yesterday, splits them
// by environment from the resource names (production, staging, demo, other), projects the month and warns when the
// projected bill passes the budget or a meter nears its included amount. Read-only: it only lists resources and reads
// analytics; it changes nothing. Prints counts and names only, never an id or a secret, because the run log is public.
// Env: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID; optional COST_BUDGET_USD (30), COST_SHARE_ALARM (0.8),
// COST_DAYS_BACK (month to date by default), GITHUB_STEP_SUMMARY.
import { appendFile } from "node:fs/promises";
import { METERS, PRICES_CHECKED, alarms, environmentOf, fmt, kvMeter, monthCost, projectMonth, r2Class } from "./cost-prices.mjs";

const ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID, TOKEN = process.env.CLOUDFLARE_API_TOKEN;
const BUDGET = Number(process.env.COST_BUDGET_USD ?? 30), SHARE = Number(process.env.COST_SHARE_ALARM ?? 0.8);
if (!ACCOUNT || !TOKEN) { console.error("CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are needed"); process.exit(2); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function cf(path, init = {}) {
  for (let attempt = 1; ; attempt += 1) {
    const r = await fetch(`https://api.cloudflare.com/client/v4${path}`, { ...init, headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" } });
    const body = await r.json().catch(() => ({}));
    if ((r.status === 429 || r.status >= 500) && attempt < 4) { await sleep(2000 * attempt); continue; }
    return { status: r.status, body };
  }
}
async function gql(query, variables) {
  const { status, body } = await cf("/graphql", { method: "POST", body: JSON.stringify({ query, variables }) });
  if (status !== 200 || body.errors?.length) throw new Error(`graphql ${status}: ${JSON.stringify(body.errors ?? body).slice(0, 300)}`);
  return body.data;
}
async function list(path) {
  const out = [];
  for (let page = 1; page < 50; page += 1) {
    const { status, body } = await cf(`${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`);
    if (status !== 200) throw new Error(`${path.split("?")[0].split("/").slice(3).join("/")} list answered ${status}`);
    out.push(...(body.result ?? []));
    if ((body.result ?? []).length < 100) return out;
  }
  return out;
}

// ---- which datasets and fields this account's analytics schema offers (names change; nothing is assumed) ----
const unwrap = (t) => { while (t && !t.name) t = t.ofType; return t?.name; };
const typeCache = new Map();
async function typeOf(name) {
  if (!typeCache.has(name)) typeCache.set(name, (await gql(`query($n:String!){__type(name:$n){fields{name args{name type{name kind ofType{name kind ofType{name kind}}}} type{name kind ofType{name kind ofType{name kind ofType{name kind}}}}} inputFields{name}}}`, { n: name })).__type);
  return typeCache.get(name);
}
async function accountFields() {
  const root = await typeOf((await gql("{__schema{queryType{name}}}", {})).__schema.queryType.name);
  const viewer = await typeOf(unwrap(root.fields.find((f) => f.name === "viewer").type));
  return (await typeOf(unwrap(viewer.fields.find((f) => f.name === "accounts").type))).fields;
}
async function shape(fields, ds) {
  const f = fields.find((x) => x.name === ds);
  if (!f) return null;
  const t = await typeOf(unwrap(f.type));
  const part = async (n) => { const p = t.fields.find((x) => x.name === n); return p ? (await typeOf(unwrap(p.type))).fields.map((x) => x.name) : []; };
  const filterType = unwrap(f.args.find((a) => a.name === "filter").type);
  return { ds, filterType, filters: (await typeOf(filterType)).inputFields.map((x) => x.name), sum: await part("sum"), max: await part("max"), dims: await part("dimensions"), count: t.fields.some((x) => x.name === "count") };
}

// One query per dataset per UTC day: adaptive datasets limit how wide one query may be.
async function read(s, agg, fields, dims, from, to) {
  const timeKey = ["datetime", "datetimeMinute", "datetimeHour", "date"].find((k) => s.filters.includes(`${k}_geq`));
  const filter = {};
  if (timeKey === "date") {
    filter.date_geq = from.toISOString().slice(0, 10);
    filter.date_leq = new Date(to - 1).toISOString().slice(0, 10);
  } else {
    filter[`${timeKey}_geq`] = from.toISOString();
    if (s.filters.includes(`${timeKey}_lt`)) filter[`${timeKey}_lt`] = to.toISOString();
    else filter[`${timeKey}_leq`] = new Date(to - 1000).toISOString();
  }
  const body = [agg === "count" ? "count" : `${agg}{${fields.join(" ")}}`, dims.length ? `dimensions{${dims.join(" ")}}` : ""].join(" ");
  const q = `query($a:string!,$f:${s.filterType}){viewer{accounts(filter:{accountTag:$a}){x:${s.ds}(limit:10000,filter:$f){${body}}}}}`;
  return (await gql(q, { a: ACCOUNT, f: filter })).viewer.accounts[0].x;
}

const zero = () => Object.fromEntries(Object.keys(METERS).map((k) => [k, 0]));
const envs = {}, yesterday = {};
const add = (bucket, env, key, value) => { (bucket[env] ??= zero())[key] += Number(value) || 0; };
const unread = [], notes = [];

async function main() {
  const now = new Date();
  const dayStart = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const today = dayStart(now);
  const monthStart = process.env.COST_DAYS_BACK ? new Date(today - Number(process.env.COST_DAYS_BACK) * 864e5) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const yStart = new Date(today - 864e5);
  const days = [];
  for (let d = monthStart; d < today; d = new Date(d.getTime() + 864e5)) days.push(d);
  if (days.length === 0) days.push(yStart); // on the 1st, last month's final day stands in

  const [dbs, kvs, dos] = await Promise.all([
    list(`/accounts/${ACCOUNT}/d1/database`).catch((e) => (unread.push(`D1 database names (${e.message})`), [])),
    list(`/accounts/${ACCOUNT}/storage/kv/namespaces`).catch((e) => (unread.push(`KV names (${e.message})`), [])),
    list(`/accounts/${ACCOUNT}/workers/durable_objects/namespaces`).catch((e) => (unread.push(`Durable Object names (${e.message})`), [])),
  ]);
  const nameOf = new Map([...dbs.map((d) => [d.uuid ?? d.id, d.name]), ...kvs.map((k) => [k.id, k.title]), ...dos.map((n) => [n.id, n.script ?? n.name])]);
  const envOf = (id) => environmentOf(nameOf.get(id) ?? id);

  const fields = await accountFields();
  const S = {};
  for (const ds of ["workersInvocationsAdaptive", "d1AnalyticsAdaptiveGroups", "d1StorageAdaptiveGroups", "durableObjectsInvocationsAdaptiveGroups",
    "durableObjectsPeriodicGroups", "durableObjectsStorageGroups", "kvOperationsAdaptiveGroups", "r2OperationsAdaptiveGroups", "r2StorageAdaptiveGroups",
    "workersAnalyticsEngineAdaptiveGroups"]) {
    S[ds] = await shape(fields, ds);
    if (!S[ds]) unread.push(`meter ${ds} (not in this account's analytics)`);
  }
  notes.push("Workers Logs has no meter in Cloudflare's analytics API: see Billing > Billable Usage in the dashboard. The Workers keep invocation logs off, so only their own log lines count.");
  const ae = S.workersAnalyticsEngineAdaptiveGroups;
  if (ae) notes.push(`Analytics Engine meter offers sums [${ae.sum.join(", ")}], dimensions [${ae.dims.join(", ")}], count ${ae.count}`);
  const pick = (s, agg, wanted) => wanted.filter((w) => s?.[agg].includes(w));

  for (const day of days) {
    const end = new Date(day.getTime() + 864e5), isY = day.getTime() === yStart.getTime();
    const put = (env, key, v) => { add(envs, env, key, v); if (isY) add(yesterday, env, key, v); };
    const tryRead = async (ds, fn) => { if (!S[ds]) return; try { await fn(S[ds]); } catch (e) { if (!unread.some((u) => u.startsWith(`meter ${ds}`))) unread.push(`meter ${ds} (${e.message})`); } };
    await tryRead("workersInvocationsAdaptive", async (s) => {
      for (const r of await read(s, "sum", pick(s, "sum", ["requests", "cpuTimeUs"]), ["scriptName"], day, end)) {
        put(environmentOf(r.dimensions.scriptName), "workerRequests", r.sum.requests);
        put(environmentOf(r.dimensions.scriptName), "workerCpuMs", (r.sum.cpuTimeUs ?? 0) / 1000);
      }
    });
    await tryRead("d1AnalyticsAdaptiveGroups", async (s) => {
      for (const r of await read(s, "sum", ["rowsRead", "rowsWritten"], ["databaseId"], day, end)) {
        put(envOf(r.dimensions.databaseId), "d1RowsRead", r.sum.rowsRead);
        put(envOf(r.dimensions.databaseId), "d1RowsWritten", r.sum.rowsWritten);
      }
    });
    await tryRead("durableObjectsInvocationsAdaptiveGroups", async (s) => {
      const dim = s.dims.includes("namespaceId") ? "namespaceId" : "scriptName";
      for (const r of await read(s, "sum", ["requests"], [dim], day, end)) put(dim === "namespaceId" ? envOf(r.dimensions[dim]) : environmentOf(r.dimensions[dim]), "doRequests", r.sum.requests);
    });
    await tryRead("durableObjectsPeriodicGroups", async (s) => {
      // GB-s: active time (microseconds) at the 128 MB that Cloudflare bills every Durable Object at.
      if (!s.sum.includes("activeTime")) throw new Error(`no activeTime; sums offered: ${s.sum.join(", ")}`);
      for (const r of await read(s, "sum", ["activeTime"], ["namespaceId"], day, end)) {
        put(envOf(r.dimensions.namespaceId), "doGbSeconds", ((r.sum.activeTime ?? 0) / 1e6) * 0.125);
      }
    });
    await tryRead("workersAnalyticsEngineAdaptiveGroups", async (s) => {
      const dim = ["dataset", "datasetName", "index1"].find((d) => s.dims.includes(d));
      const field = pick(s, "sum", ["dataPoints", "rows", "sampleInterval"])[0];
      if (!dim || (!field && !s.count)) throw new Error("no dataset dimension or point count offered");
      for (const r of await read(s, field ? "sum" : "count", [field], [dim], day, end)) put(environmentOf(r.dimensions[dim]), "aePoints", field ? r.sum[field] : r.count);
    });
    await tryRead("kvOperationsAdaptiveGroups", async (s) => {
      for (const r of await read(s, "sum", ["requests"], ["namespaceId", "actionType"], day, end)) put(envOf(r.dimensions.namespaceId), kvMeter(r.dimensions.actionType), r.sum.requests);
    });
    await tryRead("r2OperationsAdaptiveGroups", async (s) => {
      for (const r of await read(s, "sum", ["requests"], ["bucketName", "actionType"], day, end)) {
        const key = r2Class(r.dimensions.actionType);
        if (key) put(environmentOf(r.dimensions.bucketName), key, r.sum.requests);
      }
    });
  }
  // Storage is a level: the largest size seen yesterday, in GB.
  // A meter with no per-resource dimension (Durable Object storage, for one) is counted for the whole account.
  const level = async (ds, field, wanted, key, toEnv) => {
    const s = S[ds];
    if (!s) return;
    try {
      const dim = [wanted, "namespaceId", "scriptName"].find((d) => s.dims.includes(d));
      for (const r of await read(s, "max", [field], dim ? [dim] : [], yStart, today)) {
        const gb = (r.max[field] ?? 0) / 1e9, env = dim ? toEnv(r.dimensions[dim]) : "whole account";
        add(envs, env, key, gb); add(yesterday, env, key, gb);
      }
    } catch (e) { unread.push(`meter ${ds} (${e.message})`); }
  };
  await level("d1StorageAdaptiveGroups", "databaseSizeBytes", "databaseId", "d1StorageGb", envOf);
  await level("durableObjectsStorageGroups", "storedBytes", "namespaceId", "doStorageGb", envOf);
  await level("r2StorageAdaptiveGroups", "payloadSize", "bucketName", "r2StorageGb", environmentOf);

  const account = zero();
  for (const usage of Object.values(envs)) for (const k of Object.keys(account)) account[k] += usage[k];
  const projected = projectMonth(account, days.length);
  const cost = monthCost(projected);
  const found = alarms({ projected, cost, budgetUsd: BUDGET, shareLimit: SHARE, unread });
  report({ days: days.length, from: days[0], projected, cost, found });
  if (found.length) process.exitCode = 1;
}

function report({ days, from, projected, cost, found }) {
  const order = ["production", "staging", "demo", "other", "whole account"].filter((e) => envs[e] || yesterday[e]);
  const keys = Object.keys(METERS).filter((k) => order.some((e) => (envs[e]?.[k] ?? 0) > 0));
  const lines = [
    `# Daily cost check`,
    ``,
    found.length ? `**${found.length} warning(s):**\n${found.map((a) => `- ${a}`).join("\n")}` : `No warnings: the projected month is within the $${BUDGET} budget and every meter is under ${Math.round(SHARE * 100)}% of its included amount.`,
    ``,
    `Projected account bill for a 30-day month: **$${cost.total.toFixed(2)}** (plan fee $5 included; ${days} day(s) measured from ${from.toISOString().slice(0, 10)}; prices checked ${PRICES_CHECKED}).`,
    ``,
    `| Meter | ${order.map((e) => `${e} yesterday | ${e} month`).join(" | ")} | account, 30 days | included | $ |`,
    `|---|${order.map(() => "---:|---:").join("|")}|---:|---:|---:|`,
    ...keys.map((k) => {
      const line = cost.lines.find((l) => l.key === k);
      return `| ${METERS[k].label} | ${order.map((e) => `${fmt(yesterday[e]?.[k] ?? 0)} | ${fmt(envs[e]?.[k] ?? 0)}`).join(" | ")} | ${fmt(projected[k])} | ${fmt(METERS[k].included)} | ${line.dollars.toFixed(2)} |`;
    }),
    ``,
    `Cache hit rate: not measured until the NexTap domain is on Cloudflare (task 6).`,
    ...notes.map((n) => `- ${n}`),
  ];
  const text = lines.join("\n");
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) return appendFile(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
}

await main().catch((e) => { console.error(`cost check stopped: ${e.message}`); process.exitCode = 2; });
