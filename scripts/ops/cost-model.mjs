// Prices and sums for the daily cache and cost check (scripts/ops/cache-and-cost-check.mjs). No network here, so it is
// unit-tested (tests/unit/cost-model.test.ts). Prices are Cloudflare's Workers Paid list prices as of December 2026.
// "stock" meters are amounts kept (GB stored): a month costs their current size. The others are counts over the month.

export const PLAN_FEE_USD = 5;

export const PRICES = {
  workersRequests: { label: "Worker requests", free: 10e6, per: 0.3 / 1e6 },
  workersCpuMs: { label: "Worker CPU time (ms)", free: 30e6, per: 0.02 / 1e6 },
  d1RowsRead: { label: "D1 rows read", free: 25e9, per: 0.001 / 1e6 },
  d1RowsWritten: { label: "D1 rows written", free: 50e6, per: 1 / 1e6 },
  d1StorageGB: { label: "D1 storage (GB)", free: 5, per: 0.75, stock: true },
  doRequests: { label: "Durable Object requests", free: 1e6, per: 0.15 / 1e6 },
  doDurationGBs: { label: "Durable Object run time (GB-s)", free: 400e3, per: 12.5 / 1e6 },
  doRowsRead: { label: "Durable Object rows read", free: 25e9, per: 0.001 / 1e6 },
  doRowsWritten: { label: "Durable Object rows written", free: 50e6, per: 1 / 1e6 },
  doStorageGB: { label: "Durable Object storage (GB)", free: 5, per: 0.2, stock: true },
  kvReads: { label: "KV reads", free: 10e6, per: 0.5 / 1e6 },
  kvWrites: { label: "KV writes", free: 1e6, per: 5 / 1e6 },
  kvDeletes: { label: "KV deletes", free: 1e6, per: 5 / 1e6 },
  kvLists: { label: "KV lists", free: 1e6, per: 5 / 1e6 },
  kvStorageGB: { label: "KV storage (GB)", free: 1, per: 0.5, stock: true },
  r2ClassA: { label: "R2 writes (class A)", free: 1e6, per: 4.5 / 1e6 },
  r2ClassB: { label: "R2 reads (class B)", free: 10e6, per: 0.36 / 1e6 },
  r2StorageGB: { label: "R2 storage (GB)", free: 10, per: 0.015, stock: true },
  aePoints: { label: "Analytics Engine points written", free: 10e6, per: 0.25 / 1e6 },
  logsIngestGB: { label: "Logs taken in (GB, estimate)", free: 50, per: 0.25 },
  // Logs are kept 7 days, so a month's storage is about 7/30 of what came in (Cloudflare's own formula).
  logsStorageGBMonth: { label: "Logs kept (GB-month, estimate)", free: 10, per: 0.1, derivedFrom: "logsIngestGB", factor: 7 / 30 },
};

const R2_CLASS_A = /^(ListBuckets|PutBucket|ListObjects(V2)?|PutObject|CopyObject|CompleteMultipartUpload|CreateMultipartUpload|UploadPart|UploadPartCopy|PutBucketEncryption|PutBucketCors|PutBucketLifecycleConfiguration|ListMultipartUploads|ListParts|LifecycleStorageTierTransition)$/;
const R2_CLASS_B = /^(HeadBucket|HeadObject|GetObject|UsageSummary|GetBucket\w*)$/;
export const r2Class = (action) => (R2_CLASS_A.test(action) ? "r2ClassA" : R2_CLASS_B.test(action) ? "r2ClassB" : null);

export function kvMeter(action) {
  const a = String(action).toLowerCase();
  if (a.includes("read") || a === "get") return "kvReads";
  if (a.includes("write") || a === "put") return "kvWrites";
  if (a.includes("delete")) return "kvDeletes";
  if (a.includes("list")) return "kvLists";
  return null;
}

// Which environment a resource name belongs to.
export const UNSPLIT = "not split by environment";
export function classify(name, config) {
  if (String(name ?? "").startsWith("@account")) return UNSPLIT;
  for (const env of config.environments) {
    if (env.patterns.some((p) => new RegExp(p).test(name ?? ""))) return env.name;
  }
  return config.other.name;
}

// Fraction of the month gone, as a multiplier to project month-to-date counts to month end.
export function monthScale(now) {
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const daysIn = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
  return daysIn / Math.max((now.getTime() - start) / 86_400_000, 1);
}

// rows: [{ meter, resource, value }] month to date (counts) or now (stock meters).
// Returns the projected month: per meter the total, the billable part and its cost; per environment its share of the
// bill (each meter's cost split by its share of use) and its use at list price with no free allowance.
export function summarize(rows, { scale, config }) {
  const used = {}; // meter -> resource -> projected value
  for (const { meter, resource, value } of rows) {
    if (!PRICES[meter] || !Number.isFinite(value)) continue;
    const v = PRICES[meter].stock ? value : value * scale;
    ((used[meter] ??= {})[resource] ??= 0);
    used[meter][resource] += v;
  }
  for (const [meter, p] of Object.entries(PRICES)) {
    if (!p.derivedFrom || !used[p.derivedFrom]) continue;
    used[meter] = Object.fromEntries(Object.entries(used[p.derivedFrom]).map(([r, v]) => [r, v * p.factor]));
  }
  const meters = {};
  const envs = {};
  const env = (name) => (envs[name] ??= { billShare: 0, listCost: 0, meters: {}, resources: new Set() });
  for (const [meter, byResource] of Object.entries(used)) {
    const p = PRICES[meter];
    const total = Object.values(byResource).reduce((s, v) => s + v, 0);
    const cost = Math.max(0, total - p.free) * p.per;
    meters[meter] = { total, free: p.free, cost };
    for (const [resource, v] of Object.entries(byResource)) {
      const e = env(classify(resource, config));
      e.resources.add(resource);
      e.listCost += v * p.per;
      e.billShare += total > 0 ? (cost * v) / total : 0;
      e.meters[meter] = (e.meters[meter] ?? 0) + v;
    }
  }
  const usageCost = Object.values(meters).reduce((s, m) => s + m.cost, 0);
  return { meters, envs, usageCost, bill: PLAN_FEE_USD + usageCost };
}

export function budgetProblems(summary, config) {
  const problems = [];
  if (summary.bill > config.accountBudgetUsd) {
    problems.push(`Projected Cloudflare bill $${summary.bill.toFixed(2)} is over the $${config.accountBudgetUsd} budget.`);
  }
  for (const e of [...config.environments, config.other]) {
    const s = summary.envs[e.name];
    if (s && e.budgetUsd != null && s.listCost > e.budgetUsd) {
      problems.push(`${e.name}: usage at list price $${s.listCost.toFixed(2)} this month is over its $${e.budgetUsd} limit.`);
    }
  }
  return problems;
}

// rows: [{ resource, requests, errors }] for the last 24 h. Flags watched environments whose error rate is too high.
export function errorProblems(rows, config) {
  const byEnv = {};
  for (const r of rows) {
    const name = classify(r.resource, config);
    const e = (byEnv[name] ??= { requests: 0, errors: 0, worst: {} });
    e.requests += r.requests ?? 0;
    e.errors += r.errors ?? 0;
    e.worst[r.resource] = (e.worst[r.resource] ?? 0) + (r.errors ?? 0);
  }
  const { maxRate, minErrors } = config.errors;
  const problems = [];
  for (const env of config.environments.filter((x) => x.watchErrors)) {
    const e = byEnv[env.name];
    if (!e || e.errors < minErrors) continue;
    const rate = e.errors / Math.max(e.requests, 1);
    if (rate > maxRate) {
      const top = Object.entries(e.worst).sort((a, b) => b[1] - a[1])[0];
      problems.push(`${env.name}: ${e.errors} errors in ${e.requests} requests in the last 24 h (${(rate * 100).toFixed(1)}%, limit ${maxRate * 100}%), most from ${top[0]}.`);
    }
  }
  return { byEnv, problems };
}

// Estimated log events from a Worker's observability settings and its requests (Cloudflare does not publish log volume
// in its analytics data). Logs are stored when observability is on and logs are not turned off.
export function logEvents(settings, requests, config) {
  const o = settings?.observability;
  if (!o?.enabled || o.logs?.enabled === false) return 0;
  const rate = o.logs?.head_sampling_rate ?? o.head_sampling_rate ?? 1;
  const perRequest = (o.logs?.invocation_logs === false ? 0 : 1) + config.logs.consoleLinesPerRequest;
  return requests * rate * perRequest;
}

export function logSamplingNotices(settingsByScript, config) {
  const notes = [];
  for (const [script, s] of Object.entries(settingsByScript)) {
    const env = classify(script, config);
    if (env !== "production" && env !== "staging") continue;
    const o = s?.observability;
    if (!o?.enabled || o.logs?.enabled === false) continue;
    const rate = o.logs?.head_sampling_rate ?? o.head_sampling_rate ?? 1;
    if (rate > config.logs.maxHeadSamplingRate) {
      notes.push(`${script} (${env}) keeps logs for ${(rate * 100).toFixed(0)}% of requests; the plan is error-only logs (phase 3 task 3).`);
    }
  }
  return notes;
}

const money = (x) => `$${x.toFixed(2)}`;
const qty = (x) => (x >= 1e6 ? `${(x / 1e6).toFixed(2)}M` : x >= 1e3 ? `${(x / 1e3).toFixed(1)}k` : x.toFixed(x < 10 ? 3 : 0));

export function formatReport(summary, config, missing = []) {
  const out = [];
  out.push(`Projected bill this month: ${money(summary.bill)} (plan ${money(PLAN_FEE_USD)} + usage ${money(summary.usageCost)}; budget ${money(config.accountBudgetUsd)})`);
  out.push("By meter (projected to month end; free allowance is for the whole account):");
  for (const [meter, m] of Object.entries(summary.meters)) {
    out.push(`  ${PRICES[meter].label}: ${qty(m.total)} of ${qty(m.free)} free -> ${money(m.cost)}`);
  }
  out.push("By environment (share of the bill; use at list price with no free allowance; limit):");
  const order = [...config.environments, config.other, ...(summary.envs[UNSPLIT] ? [{ name: UNSPLIT, label: "Cloudflare reports it for the whole account" }] : [])];
  for (const e of order) {
    const s = summary.envs[e.name];
    const label = e.label ? `${e.name} (${e.label})` : e.name;
    if (!s) { out.push(`  ${label}: no usage or resources found`); continue; }
    out.push(`  ${label}: ${money(s.billShare)}; ${money(s.listCost)}; limit ${e.budgetUsd != null ? money(e.budgetUsd) : "none"}`);
    const top = Object.entries(s.meters).map(([k, v]) => [k, v * PRICES[k].per, v]).sort((a, b) => b[1] - a[1]).slice(0, 3);
    for (const [k, c, v] of top) if (c >= 0.005) out.push(`      ${PRICES[k].label}: ${qty(v)} (${money(c)} at list price)`);
  }
  if (missing.length) out.push(`Meters Cloudflare's data did not answer (not counted): ${missing.join("; ")}`);
  return out.join("\n");
}
