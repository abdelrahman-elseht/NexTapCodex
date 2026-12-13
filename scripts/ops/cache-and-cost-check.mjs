// Daily cache and cost check (cost plan, Dec 13). Fails, so GitHub emails the repo owner, when:
//  - guests' files on the public domain were answered from Cloudflare's cache less than MIN_HIT_RATE of the time (last 24 h), or
//  - this month's Cloudflare usage, projected to month end at list prices, passes BUDGET_USD.
// Needs CLOUDFLARE_ANALYTICS_TOKEN (Account Analytics: Read, plus Zone Analytics: Read on the public zone) and
// CLOUDFLARE_ACCOUNT_ID. The hit-rate part also needs PUBLIC_ZONE_ID and PUBLIC_HOST; without them it is skipped.
// Prices are Workers Paid list prices; R2 storage and Analytics Engine are left out (small at plan volumes).
const TOKEN = process.env.CLOUDFLARE_ANALYTICS_TOKEN, ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID;
const ZONE = process.env.PUBLIC_ZONE_ID, HOST = process.env.PUBLIC_HOST;
const MIN_HIT_RATE = Number(process.env.MIN_HIT_RATE ?? 0.95), BUDGET = Number(process.env.BUDGET_USD ?? 30);
const day = 86_400_000;

async function gql(query, variables) {
  const r = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST", headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" }, body: JSON.stringify({ query, variables }),
  });
  const body = await r.json();
  if (body.errors?.length) throw new Error(body.errors.map((e) => e.message).join("; "));
  return body.data;
}

// Sums one account dataset over [from, to) in one-day slices (adaptive datasets cap a query's time range).
async function sumAccount(dataset, fields, from, to, dimension) {
  const total = {};
  for (let t = from.getTime(); t < to.getTime(); t += day) {
    const f = { datetime_geq: new Date(t).toISOString(), datetime_lt: new Date(Math.min(t + day, to.getTime())).toISOString() };
    const q = `query($a:String!,$f:${dataset}_filter_type){viewer{accounts(filter:{accountTag:$a}){x:${dataset}(limit:10000,filter:$f){sum{${fields.join(" ")}}${dimension ? ` dimensions{${dimension}}` : ""}}}}}`;
    const rows = (await gql(q.replace(`${dataset}_filter_type`, await filterType(dataset)), { a: ACCOUNT, f })).viewer.accounts[0].x;
    for (const row of rows) {
      const key = dimension ? row.dimensions[dimension] : "all";
      total[key] ??= {};
      for (const n of fields) total[key][n] = (total[key][n] ?? 0) + (row.sum[n] ?? 0);
    }
  }
  return total;
}
const filterTypes = {};
async function filterType(dataset) {
  if (filterTypes[dataset]) return filterTypes[dataset];
  const unwrap = (t) => { while (t && !t.name) t = t.ofType; return t?.name; };
  const typeOf = async (name, field) => unwrap((await gql(`query($n:String!){__type(name:$n){fields{name type{name ofType{name ofType{name ofType{name}}}}}}}`, { n: name })).__type.fields.find((x) => x.name === field).type);
  const viewer = await typeOf((await gql("{__schema{queryType{name}}}")).__schema.queryType.name, "viewer");
  const account = await typeOf(viewer, "accounts");
  const d = await gql(`query($n:String!){__type(name:$n){fields{name args{name type{name ofType{name}}}}}}`, { n: account });
  const arg = d.__type.fields.find((x) => x.name === dataset).args.find((a) => a.name === "filter");
  return (filterTypes[dataset] = arg.type.name ?? arg.type.ofType.name);
}
const all = (t, n) => Object.values(t).reduce((s, v) => s + (v[n] ?? 0), 0);
const over = (used, free, perMillion) => Math.max(0, used - free) / 1e6 * perMillion;

async function cost() {
  const now = new Date(), start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const daysIn = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
  const scale = daysIn / Math.max((now - start) / day, 1);
  const w = await sumAccount("workersInvocationsAdaptive", ["requests", "cpuTimeUs"], start, now);
  const d1 = await sumAccount("d1AnalyticsAdaptiveGroups", ["rowsRead", "rowsWritten"], start, now);
  const dob = await sumAccount("durableObjectsInvocationsAdaptiveGroups", ["requests"], start, now);
  const r2 = await sumAccount("r2OperationsAdaptiveGroups", ["requests"], start, now, "actionType");
  const classA = /^(ListBuckets|PutBucket|ListObjects|PutObject|CopyObject|CompleteMultipartUpload|CreateMultipartUpload|UploadPart|UploadPartCopy|PutBucketEncryption|PutBucketCors|PutBucketLifecycleConfiguration|ListMultipartUploads|ListParts)$/;
  const r2A = Object.entries(r2).filter(([k]) => classA.test(k)).reduce((s, [, v]) => s + v.requests, 0);
  const r2B = Object.entries(r2).filter(([k]) => /^(HeadBucket|HeadObject|GetObject|UsageSummary|GetBucket\w*)$/.test(k)).reduce((s, [, v]) => s + v.requests, 0);
  const p = (x) => x * scale;
  const lines = {
    "Workers plan": 5,
    "Worker requests": over(p(all(w, "requests")), 10e6, 0.30),
    "Worker CPU": over(p(all(w, "cpuTimeUs")) / 1000, 30e6, 0.02),
    "D1 writes": over(p(all(d1, "rowsWritten")), 50e6, 1),
    "D1 reads": over(p(all(d1, "rowsRead")), 25e9, 0.001),
    "Durable Object requests": over(p(all(dob, "requests")), 1e6, 0.15),
    "R2 writes (class A)": over(p(r2A), 1e6, 4.5),
    "R2 reads (class B)": over(p(r2B), 10e6, 0.36),
  };
  const total = Object.values(lines).reduce((s, v) => s + v, 0);
  console.log(`Projected month-end cost: $${total.toFixed(2)} (budget $${BUDGET})`);
  for (const [k, v] of Object.entries(lines)) console.log(`  ${k}: $${v.toFixed(2)}`);
  return total <= BUDGET ? null : `Projected Cloudflare cost $${total.toFixed(2)} is over the $${BUDGET} budget.`;
}

async function hitRate() {
  if (!ZONE || !HOST) { console.log("Cache hit rate: skipped (PUBLIC_ZONE_ID or PUBLIC_HOST not set)."); return null; }
  const to = new Date(), from = new Date(to - day);
  const q = `query($z:String!,$f:ZoneHttpRequestsAdaptiveGroupsFilter_InputObject){viewer{zones(filter:{zoneTag:$z}){x:httpRequestsAdaptiveGroups(limit:100,filter:$f){count dimensions{cacheStatus}}}}}`;
  const f = { datetime_geq: from.toISOString(), datetime_lt: to.toISOString(), clientRequestHTTPHost: HOST, clientRequestPath_notlike: "/api/%", requestSource: "eyeball" };
  const rows = (await gql(q, { z: ZONE, f })).viewer.zones[0].x;
  const total = rows.reduce((s, r) => s + r.count, 0);
  const cached = rows.filter((r) => ["hit", "stale", "revalidated", "updating"].includes(r.dimensions.cacheStatus)).reduce((s, r) => s + r.count, 0);
  if (total === 0) { console.log("Cache hit rate: no guest requests in the last 24 h."); return null; }
  const rate = cached / total;
  console.log(`Cache hit rate, last 24 h: ${(rate * 100).toFixed(2)}% of ${total} guest requests (alert below ${MIN_HIT_RATE * 100}%)`);
  for (const r of rows) console.log(`  ${r.dimensions.cacheStatus}: ${r.count}`);
  return rate >= MIN_HIT_RATE ? null : `Cache hit rate ${(rate * 100).toFixed(2)}% is under ${MIN_HIT_RATE * 100}%.`;
}

if (!TOKEN || !ACCOUNT) { console.log("CLOUDFLARE_ANALYTICS_TOKEN or CLOUDFLARE_ACCOUNT_ID not set: nothing checked."); process.exit(0); }
const problems = [];
for (const check of [hitRate, cost]) {
  try { const p = await check(); if (p) problems.push(p); } catch (e) { problems.push(`${check.name} failed: ${e.message}`); }
}
if (problems.length) { for (const p of problems) console.error(`::error::${p}`); process.exit(1); }
console.log("All checks passed.");
