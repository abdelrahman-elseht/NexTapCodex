// Cost lab (Dec 13): deploys a separate Worker with the cost plan's changes (nextap-costlab, its own D1, KV, R2, Durable
// Object and Analytics Engine dataset), replays guest orders through it, reads Cloudflare's usage meters for each phase and
// prints the measured usage per order. Everything it makes is named nextap-costlab* and deleted at the end; it never touches
// the demo's or any other Worker, database or bucket. Prints counts only, never a secret.
import { spawnSync } from "node:child_process";
import { generateKeyPairSync, randomBytes, randomUUID, webcrypto } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(import.meta.url), "../../..");
const out = join(root, ".wrangler/costlab");
const P = "nextap-costlab";
const R = { db: P, kv: `${P}-cache`, pub: `${P}-public`, priv: `${P}-private`, worker: P, sink: `${P}-sink`, dataset: "nextap_costlab_visits" };
const ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID, TOKEN = process.env.CLOUDFLARE_API_TOKEN;
const PLAN_ORDERS = Number(process.env.LAB_ORDERS ?? 5000), BASE_ORDERS = Number(process.env.LAB_BASE_ORDERS ?? 1000);
const SLUG = "synthetic-profile", BIZ = "biz-test-001", PAGE = "page-test-001";
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const name of Object.values(R)) if (!name.startsWith(P) && !name.startsWith("nextap_costlab")) throw new Error(`not a lab name: ${name}`);

function wrangler(args, { cwd = out, allowFail = false } = {}) {
  const run = spawnSync("npx", ["wrangler", ...args], { cwd, encoding: "utf8", env: { ...process.env, WRANGLER_SEND_METRICS: "false" } });
  if (run.status !== 0 && !allowFail) throw new Error(`wrangler ${args.slice(0, 3).join(" ")} failed:\n${run.stdout.slice(-1500)}\n${run.stderr.slice(-1500)}`);
  return run.stdout;
}
const jsonOut = (text) => JSON.parse(text.slice(text.search(/[[{]/)));

async function cf(path, init = {}) {
  const r = await fetch(`https://api.cloudflare.com/client/v4${path}`, { ...init, headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json", ...(init.headers ?? {}) } });
  const body = await r.json().catch(() => ({}));
  return { status: r.status, body };
}
async function gql(query, variables = {}) {
  const { status, body } = await cf("/graphql", { method: "POST", body: JSON.stringify({ query, variables }) });
  if (status !== 200 || body.errors?.length) throw new Error(`graphql ${status}: ${JSON.stringify(body.errors ?? body).slice(0, 400)}`);
  return body.data;
}

// ---- meters: discover each dataset's sums, dimensions and filters, then sum a time window ----
const unwrap = (t) => { while (t && !t.name) t = t.ofType; return t?.name; };
async function typeFields(name) {
  const d = await gql(`query($n:String!){__type(name:$n){fields{name args{name type{name kind ofType{name kind ofType{name kind}}}} type{name kind ofType{name kind ofType{name kind ofType{name kind}}}}} inputFields{name}}}`, { n: name });
  return d.__type;
}
const datasets = { workers: "workersInvocationsAdaptive", d1: "d1AnalyticsAdaptiveGroups", doInv: "durableObjectsInvocationsAdaptiveGroups", doPer: "durableObjectsPeriodicGroups" };
const shapes = {};
let accountType = "account";
async function discover() {
  const viewer = await typeFields((await gql("{__schema{queryType{name}}}")).__schema.queryType.name);
  const viewerType = unwrap(viewer.fields.find((x) => x.name === "viewer").type);
  accountType = unwrap((await typeFields(viewerType)).fields.find((x) => x.name === "accounts").type);
  const acct = await typeFields(accountType);
  for (const [key, ds] of Object.entries(datasets)) {
    const f = acct?.fields?.find((x) => x.name === ds);
    if (!f) { shapes[key] = null; continue; }
    const t = await typeFields(unwrap(f.type));
    const filterType = unwrap(f.args.find((a) => a.name === "filter")?.type);
    const filters = (await typeFields(filterType))?.inputFields?.map((x) => x.name) ?? [];
    const sumType = unwrap(t.fields.find((x) => x.name === "sum")?.type);
    const sums = sumType ? (await typeFields(sumType)).fields.map((x) => x.name).filter((n) => !n.startsWith("__")) : [];
    const dimType = unwrap(t.fields.find((x) => x.name === "dimensions")?.type);
    const dims = dimType ? (await typeFields(dimType)).fields.map((x) => x.name) : [];
    shapes[key] = { ds, filters, sums, dims, hasCount: t.fields.some((x) => x.name === "count") };
  }
}
async function meter(key, from, to) {
  const s = shapes[key];
  if (!s) return null;
  const timeKey = ["datetime", "datetimeMinute", "datetimeFiveMinutes", "datetimeHour"].find((k) => s.filters.includes(`${k}_geq`));
  const filter = { [`${timeKey}_geq`]: from.toISOString(), [`${timeKey}_leq`]: to.toISOString() };
  if (s.filters.includes("date_geq")) { filter.date_geq = from.toISOString().slice(0, 10); filter.date_leq = to.toISOString().slice(0, 10); }
  const dim = ["scriptName", "databaseId", "namespaceId"].find((d) => s.dims.includes(d));
  const q = `query($a:string!,$f:JSON){viewer{accounts(filter:{accountTag:$a}){x:${s.ds}(limit:1000,filter:$f){${s.hasCount ? "count " : ""}${s.sums.length ? `sum{${s.sums.join(" ")}}` : ""} ${dim ? `dimensions{${dim}}` : ""}}}}}`;
  const rows = (await gql(q.replace("$f:JSON", `$f:${await filterTypeName(s.ds)}`), { a: ACCOUNT, f: filter })).viewer.accounts[0].x;
  const total = {};
  for (const r of rows) {
    const k = dim ? r.dimensions[dim] : "all";
    total[k] ??= {};
    if (s.hasCount) total[k].count = (total[k].count ?? 0) + r.count;
    for (const [n, v] of Object.entries(r.sum ?? {})) if (typeof v === "number") total[k][n] = (total[k][n] ?? 0) + v;
  }
  return total;
}
const filterNames = {};
async function filterTypeName(ds) {
  if (filterNames[ds]) return filterNames[ds];
  const acct = await typeFields(accountType);
  const f = acct.fields.find((x) => x.name === ds);
  return (filterNames[ds] = unwrap(f.args.find((a) => a.name === "filter").type));
}

// ---- resources ----
async function setup(ids) {
  await mkdir(join(out, "lab"), { recursive: true }); await mkdir(join(out, "sink"), { recursive: true });
  const dbs = jsonOut(wrangler(["d1", "list", "--json"]));
  if (!dbs.find((d) => d.name === R.db)) wrangler(["d1", "create", R.db]);
  const db = jsonOut(wrangler(["d1", "list", "--json"])).find((d) => d.name === R.db);
  ids.db = db.uuid ?? db.id;
  let kv = jsonOut(wrangler(["kv", "namespace", "list"])).find((n) => n.title === R.kv);
  if (!kv) { wrangler(["kv", "namespace", "create", R.kv]); kv = jsonOut(wrangler(["kv", "namespace", "list"])).find((n) => n.title === R.kv); }
  ids.kv = kv.id;
  const buckets = wrangler(["r2", "bucket", "list"]);
  for (const b of [R.pub, R.priv]) if (!buckets.includes(b)) wrangler(["r2", "bucket", "create", b]);
  const sub = (await cf(`/accounts/${ACCOUNT}/workers/subdomain`)).body?.result?.subdomain;
  if (!sub) throw new Error("no workers.dev subdomain on the account");
  ids.sub = sub;
  const rel = (p) => relative(join(out, "lab"), join(root, p)).split("\\").join("/");
  const date = "2026-11-27";
  const lab = {
    name: R.worker, main: rel("workers/phase1-foundation/src/costlab/host.ts"), compatibility_date: date,
    compatibility_flags: ["global_fetch_strictly_public"], workers_dev: true, preview_urls: false, observability: { enabled: false },
    vars: { DEMO_APP: "owner", APP_ENV: "local", LOCAL_TEST_AUTH: "true", SITE_SCRIPT_BUNDLE: "true", LOCAL_DEMO_PAGE_SLUG: SLUG, SUPABASE_ENABLED: "false",
      DIAGNOSTICS_ENABLED: "false", OWNER_ACCESS_ISSUER: "https://nextap.cloudflareaccess.com", OWNER_INVITATION_URL_TEMPLATE: "https://owner.localhost/owner/invitations/{{token}}",
      INVITATION_TOKEN_ENCRYPTION_KEY: "costlab-only-invitation-key" },
    d1_databases: [{ binding: "DB", database_name: R.db, database_id: ids.db, migrations_dir: rel("infra/cloudflare/d1/migrations") }],
    r2_buckets: [{ binding: "PUBLIC_OUTPUT", bucket_name: R.pub }, { binding: "PRIVATE_MEDIA", bucket_name: R.priv }],
    kv_namespaces: [{ binding: "LOOKUP_CACHE", id: ids.kv }],
    ratelimits: [
      { name: "PAGER_IP_LIMITER", namespace_id: "7201", simple: { limit: 100000, period: 60 } },
      { name: "PAGER_PAGE_LIMITER", namespace_id: "7202", simple: { limit: 100000, period: 60 } },
      { name: "PAGER_DEDUPE_LIMITER", namespace_id: "7203", simple: { limit: 100000, period: 60 } },
    ],
    durable_objects: { bindings: [{ name: "GUARD", class_name: "OrderGuardObject" }] },
    migrations: [{ tag: "v1", new_sqlite_classes: ["OrderGuardObject"] }],
    analytics_engine_datasets: [{ binding: "VISITS", dataset: R.dataset }],
  };
  await writeFile(join(out, "lab/wrangler.json"), JSON.stringify(lab, null, 2));
  await writeFile(join(out, "sink/index.js"), "export default { fetch() { return new Response(null, { status: 201 }); } };\n");
  await writeFile(join(out, "sink/wrangler.json"), JSON.stringify({ name: R.sink, main: "index.js", compatibility_date: date, workers_dev: true, preview_urls: false }, null, 2));
  const cfg = ["--config", join(out, "lab/wrangler.json")];
  wrangler(["d1", "migrations", "apply", R.db, ...cfg, "--remote"]);
  for (const f of ["tests/fixtures/phase1-d1/seed.sql", "tests/fixtures/public-demo/owner-link.sql", "scripts/costlab/lab-schema.sql"]) {
    wrangler(["d1", "execute", R.db, ...cfg, "--remote", "--yes", `--file=${join(root, f)}`]);
  }
  // A staff phone whose ring lands on the sink Worker (201), with a real P-256 key so the push is encrypted as for a phone.
  const phone = generateKeyPairSync("ec", { namedCurve: "P-256" }).publicKey.export({ format: "jwk" });
  const raw = Buffer.concat([Buffer.from([4]), Buffer.from(phone.x, "base64url"), Buffer.from(phone.y, "base64url")]).toString("base64url");
  const now = new Date().toISOString();
  wrangler(["d1", "execute", R.db, ...cfg, "--remote", "--yes", "--command",
    `UPDATE loyalty_programs SET cooldown_minutes=0 WHERE business_id='${BIZ}'; INSERT INTO pager_push_subscriptions (id,page_id,endpoint,p256dh,auth,created_at,updated_at) VALUES ('lab-sub-1','${PAGE}','https://${R.sink}.${sub}.workers.dev/push','${raw}','${randomBytes(16).toString("base64url")}','${now}','${now}');`]);
  wrangler(["deploy", "--config", join(out, "sink/wrangler.json")], { cwd: join(out, "sink") });
  wrangler(["deploy", ...cfg], { cwd: join(out, "lab") });
  const vapid = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "jwk" });
  const vapidPublic = Buffer.concat([Buffer.from([4]), Buffer.from(vapid.x, "base64url"), Buffer.from(vapid.y, "base64url")]).toString("base64url");
  ids.secret = randomUUID();
  await writeFile(join(out, "secrets.json"), JSON.stringify({ VAPID_PUBLIC_KEY: vapidPublic, VAPID_PRIVATE_KEY: vapid.d, VAPID_SUBJECT: "mailto:costlab@example.test", LAB_SECRET: ids.secret }));
  wrangler(["secret", "bulk", join(out, "secrets.json"), ...cfg], { cwd: join(out, "lab") });
  await writeFile(join(out, "secrets.json"), "{}");
  ids.url = `https://${R.worker}.${sub}.workers.dev`;
  // A new workers.dev name takes a little while to answer everywhere: wait for the sink (the staff phone) to take rings.
  for (let i = 0; i < 30; i++) {
    const r = await fetch(`https://${R.sink}.${sub}.workers.dev/push`, { method: "POST" }).catch(() => null);
    if (r?.status === 201) break;
    await sleep(3000);
  }
  await sleep(15_000);
}

async function cleanup(ids) {
  const cfg = ["--config", join(out, "lab/wrangler.json")];
  for (const name of [R.worker, R.sink]) wrangler(["delete", "--name", name, "--force"], { allowFail: true });
  wrangler(["d1", "delete", R.db, "--skip-confirmation"], { allowFail: true });
  if (ids.kv) wrangler(["kv", "namespace", "delete", "--namespace-id", ids.kv, "--skip-confirmation"], { allowFail: true });
  for (const b of [R.pub, R.priv]) wrangler(["r2", "bucket", "delete", b], { allowFail: true });
  const left = { workers: [], db: false };
  const scripts = (await cf(`/accounts/${ACCOUNT}/workers/scripts`)).body?.result ?? [];
  left.workers = scripts.map((s) => s.id).filter((n) => n.startsWith(P));
  left.db = jsonOut(wrangler(["d1", "list", "--json"])).some((d) => d.name === R.db);
  log("cleanup left behind:", JSON.stringify(left), cfg.length ? "" : "");
}

// ---- replay ----
const ownerHeaders = { "content-type": "application/json", "x-owner-grant-revision": "1", "x-owner-service-revision": "1",
  "x-owner-assignment-revision": "1", "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" };
const menu = ["Latte", "Cappuccino", "Espresso", "Croissant", "Iced Mocha", "Water", "Cheesecake", "Flat White"];
async function post(url, body, headers) {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(url, { method: "POST", headers, body: JSON.stringify(body) }).catch((e) => ({ status: 0, text: async () => String(e) }));
    if (r.status !== 0 && r.status !== 503 || attempt >= 1) return { status: r.status, text: (await r.text()).slice(0, 160) };
    await sleep(300);
  }
}
async function journey(base, i, mode) {
  const id = randomUUID(), phone = `0109${String(1000000 + (i % 1500) * 7).slice(-7)}`;
  const guest = { "content-type": "application/json", cookie: `nx_pager=${randomUUID()}`, "x-lab-mode": mode };
  const items = [{ name: menu[i % menu.length], quantity: 1 + (i % 2) }, ...(i % 3 ? [{ name: menu[(i * 7 + 3) % menu.length], quantity: 1 }] : [])];
  const r = {};
  r.submit = await post(`${base}/api/pager/${SLUG}`, { idempotencyKey: id, mode: "dine_in", tableNumber: String(1 + (i % 40)), phone, customerName: `Guest ${i % 1500}`, items }, guest);
  if (r.submit.status !== 202) return r;
  for (let k = 0; k < (i % 2 ? 1 : 2); k++) r.status = await post(`${base}/api/pager/${SLUG}/status`, { orderId: id }, guest);
  const owner = { ...ownerHeaders, "x-lab-mode": mode };
  r.accept = await post(`${base}/owner/businesses/${BIZ}/pages/${PAGE}/pager/orders/${id}`, { action: "done" }, owner);
  r.stamp = await post(`${base}/owner/businesses/${BIZ}/pages/${PAGE}/loyalty/orders/${id}/stamp`, { idempotencyKey: `lab-${randomUUID()}` }, owner);
  return r;
}
async function pool(n, conc, fn) {
  const results = []; let next = 0;
  await Promise.all(Array.from({ length: conc }, async () => { while (next < n) { const i = next++; results[i] = await fn(i); } }));
  return results;
}
function tally(results) {
  const t = {}; const errors = [];
  for (const r of results) for (const [k, v] of Object.entries(r)) {
    t[k] ??= {}; t[k][v.status] = (t[k][v.status] ?? 0) + 1;
    if (v.status >= 400 || v.status === 0) errors.length < 5 && errors.push(`${k} ${v.status} ${v.text}`);
  }
  return { statuses: t, errors };
}

async function localCheck(url) {
  for (const mode of ["do", "d1"]) log(mode, JSON.stringify(tally(await pool(6, 3, (i) => journey(url, (mode === "do" ? 500 : 700) + i, mode)))));
  // the same order twice: the second copy must answer already, and a second stamp already_stamped
  const twice = await journey(url, 3, "do");
  log("repeat phone order", JSON.stringify(twice).slice(0, 300));
  const v = await fetch(`${url}/api/visit/${SLUG}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ a: { whatsapp: 1, "item:latte": 2 } }) });
  log("visit", v.status);
  const h = { "content-type": "application/json", "x-lab-secret": process.env.LAB_SECRET ?? "" };
  log("rollup", JSON.stringify(await (await fetch(`${url}/costlab/rollup`, { method: "POST", headers: h, body: JSON.stringify({ pageId: PAGE, from: Date.now() - 3600_000, to: Date.now() + 3600_000 }) })).json()).slice(0, 500));
  log("prune", JSON.stringify(await (await fetch(`${url}/costlab/prune`, { method: "POST", headers: h, body: JSON.stringify({ pageId: PAGE, before: Date.now() + 3600_000 }) })).json()));
}

// Re-reads the Workers meters for earlier windows (scripts/costlab/windows.json), every script, with the query shown.
async function metersOnly(windows) {
  await discover();
  const s = shapes.workers;
  log("workers filters:", s.filters.filter((f) => /date|script/i.test(f)).join(","));
  for (const w of windows) {
    const from = new Date(w.from), to = new Date(w.to);
    for (const variant of ["datetime", "datetimeMinute", "date-only"]) {
      const filter = variant === "date-only" ? { date_geq: w.from.slice(0, 10), date_leq: w.to.slice(0, 10) } : { [`${variant}_geq`]: from.toISOString(), [`${variant}_leq`]: to.toISOString() };
      if (variant !== "date-only" && s.filters.includes("date_geq")) { filter.date_geq = w.from.slice(0, 10); filter.date_leq = w.to.slice(0, 10); }
      try {
        const q = `query($a:string!,$f:${await filterTypeName(s.ds)}){viewer{accounts(filter:{accountTag:$a}){x:${s.ds}(limit:1000,filter:$f){sum{requests cpuTimeUs subrequests} dimensions{scriptName}}}}}`;
        const rows = (await gql(q, { a: ACCOUNT, f: filter })).viewer.accounts[0].x;
        log(w.name, variant, JSON.stringify(rows.filter((r) => r.dimensions.scriptName.startsWith(P) || variant !== "date-only")).slice(0, 700));
      } catch (e) { log(w.name, variant, "error", String(e).slice(0, 300)); }
    }
  }
}

async function main() {
  // One-off: the daily cache and cost check with this workflow's token, only while the checked-out commit's message has
  // [cost-check], so it never skips or reruns a one-off step in task.mjs once another commit lands.
  if ((spawnSync("git", ["log", "-1", "--format=%B"], { cwd: root, encoding: "utf8" }).stdout ?? "").includes("[cost-check]")) {
    process.env.CLOUDFLARE_ANALYTICS_TOKEN = TOKEN;
    return import("../ops/cache-and-cost-check.mjs");
  }
  // One-off staging step (scripts/costlab/task.mjs present): runs it with this workflow's token instead of the lab.
  if (await import("node:fs/promises").then((fs) => fs.access(join(root, "scripts/costlab/task.mjs")).then(() => true, () => false))) {
    return import("./task.mjs");
  }
  // One-off: run the daily cache and cost check with this workflow's token (scripts/costlab/check-only present).
  if (await import("node:fs/promises").then((fs) => fs.access(join(root, "scripts/costlab/check-only")).then(() => true, () => false))) {
    process.env.CLOUDFLARE_ANALYTICS_TOKEN = TOKEN;
    return import("../ops/cache-and-cost-check.mjs");
  }
  const windowsFile = join(root, "scripts/costlab/windows.json");
  const windows = await import("node:fs/promises").then((fs) => fs.readFile(windowsFile, "utf8")).then(JSON.parse, () => null);
  if (windows) return metersOnly(windows);
  if (process.env.LAB_LOCAL_URL) return localCheck(process.env.LAB_LOCAL_URL);
  if (!ACCOUNT || !TOKEN) throw new Error("CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are needed");
  const ids = {};
  const report = { orders: { plan: PLAN_ORDERS, base: BASE_ORDERS } };
  try {
    await discover();
    report.meters = Object.fromEntries(Object.entries(shapes).map(([k, s]) => [k, s ? "readable" : "not readable"]));
    log("meters:", JSON.stringify(report.meters));
    if (!shapes.workers || !shapes.d1) throw new Error("the token cannot read the Workers or D1 usage meters");
    const today = new Date(Date.now() - 3600_000 * 20);
    const d1Today = await meter("d1", today, new Date());
    report.d1WritesLast20h = Object.values(d1Today ?? {}).reduce((n, x) => n + (x.rowsWritten ?? 0), 0);
    log("D1 rows written on the account in the last 20 h:", report.d1WritesLast20h);
    await setup(ids);
    log("deployed", ids.url.replace(ids.sub, "<sub>"));
    const warm = await pool(5, 5, (i) => journey(ids.url, 90000 + i, "do"));
    log("warm-up:", JSON.stringify(tally(warm)));
    if (warm.filter((r) => r.stamp && r.stamp.status < 300).length < 4) throw new Error("warm-up orders failed; see statuses above");
    await sleep(70_000); // past the warm-up's minute
    const phases = [];
    const phase = async (name, fn) => { const from = new Date(); const res = await fn(); const to = new Date(); phases.push({ name, from, to, res }); log(name, "done", JSON.stringify(res).slice(0, 600)); await sleep(70_000); };
    await phase("current", async () => tally(await pool(BASE_ORDERS, 20, (i) => journey(ids.url, i, "d1"))));
    await phase("plan", async () => tally(await pool(PLAN_ORDERS, 20, (i) => journey(ids.url, 10000 + i, "do"))));
    const beacons = Math.round(PLAN_ORDERS * 1.25);
    await phase("counter", async () => {
      const res = await pool(beacons, 20, async (i) => {
        const a = { [i % 3 ? "whatsapp" : "phone"]: 1, ...(i % 2 ? { [`item:${menu[i % menu.length].toLowerCase().replace(/ /g, "-")}`]: 1 + (i % 3) } : {}) };
        const r = await fetch(`${ids.url}/api/visit/${SLUG}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ a }) });
        return { visit: { status: r.status, text: "" } };
      });
      return { ...tally(res), points: Array.from({ length: beacons }, (_, i) => 1 + (i % 2)).reduce((a, b) => a + b, 0) };
    });
    await phase("rollup+prune", async () => {
      const h = { "content-type": "application/json", "x-lab-secret": ids.secret };
      const roll = await (await fetch(`${ids.url}/costlab/rollup`, { method: "POST", headers: h, body: JSON.stringify({ pageId: PAGE, from: Date.now() - 6 * 3600_000, to: Date.now() + 3600_000 }) })).json();
      const pruned = await (await fetch(`${ids.url}/costlab/prune`, { method: "POST", headers: h, body: JSON.stringify({ pageId: PAGE, before: Date.now() + 3600_000 }) })).json();
      return { rollupOrders: roll.orders, rollupTopItems: roll.items?.slice(0, 3), rollupMedianConfirmMs: roll.medianConfirmMs, rollupBytes: JSON.stringify(roll).length, pruned: pruned.deleted };
    });
    log("waiting 4 min for the meters to settle");
    await sleep(240_000);
    report.phases = [];
    for (const p of phases) {
      const m = {};
      for (const key of Object.keys(datasets)) {
        try {
          const all = await meter(key, new Date(p.from.getTime() - 30_000), new Date(p.to.getTime() + 60_000));
          m[key] = all ? Object.fromEntries(Object.entries(all).filter(([k]) => k === "all" || k.startsWith(P) || k === ids.db || key.startsWith("do"))) : "not readable";
        } catch (e) { m[key] = `error: ${String(e).slice(0, 200)}`; }
      }
      report.phases.push({ name: p.name, seconds: Math.round((p.to - p.from) / 1000), result: p.res, meters: m });
    }
  } catch (e) {
    report.error = String(e.stack ?? e).slice(0, 2000);
  } finally {
    if (process.env.LAB_KEEP !== "1") await cleanup(ids).catch((e) => log("cleanup error", String(e).slice(0, 300)));
  }
  const text = JSON.stringify(report, null, 1).replaceAll(ids.sub ?? "\u0000", "<sub>").replaceAll(ids.secret ?? "\u0000", "<secret>");
  console.log("COSTLAB_REPORT_BEGIN\n" + text + "\nCOSTLAB_REPORT_END");
  if (process.env.GITHUB_STEP_SUMMARY) await writeFile(process.env.GITHUB_STEP_SUMMARY, "```json\n" + text + "\n```\n");
}
await main();
