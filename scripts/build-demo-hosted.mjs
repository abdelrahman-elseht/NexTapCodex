// Owns the hosted public demo's build: two Workers that serve the same demo database, one with the staff app and one
// with the owner app, both open with no sign-in (owner decision 2026-12-12). For each it writes, under
// .wrangler/demo-hosted/<app>/, the asset folder (the demo's minified public folder, build-demo-public.mjs, plus the
// built app from dist/apps/<app>) and wrangler.json. Run `npm run build:apps` first.
//   node scripts/build-demo-hosted.mjs            builds both
//   node scripts/build-demo-hosted.mjs --data <migrate|reset> (--local|--remote)
//     migrate: applies the D1 migrations and the synthetic seed (safe to repeat); reset: empties the demo database first.
//   node scripts/build-demo-hosted.mjs --resources
//     finds the demo's D1, KV and R2 by name on the Cloudflare account, creates any that is missing, and prints
//     DEMO_D1_ID=... and DEMO_KV_ID=... lines (the deploy workflow adds them to its environment). Needs
//     CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID; it only ever names nextap-public-demo resources.
// Resource ids come from DEMO_D1_ID and DEMO_KV_ID; without them the config is for `wrangler dev --local` only.
// Excludes production: every resource name is the demo's own (nextap-public-demo-*), and the build stops if any is not.
import { appendFile, cp, mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDemoPublic } from "./build-demo-public.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outRoot = join(root, ".wrangler/demo-hosted");
export const DEMO_PREFIX = "nextap-public-demo";
export const demoResources = {
  database: `${DEMO_PREFIX}`,
  publicBucket: `${DEMO_PREFIX}-public-output`,
  privateBucket: `${DEMO_PREFIX}-private-media`,
  kv: `${DEMO_PREFIX}-cache`,
};
export const DEMO_APPS = ["staff", "owner"];
// Vite names every file it writes to assets/ after its content (the app's index.html stays plain), so a phone keeps them
// for a year instead of asking again on each visit. Added after the public folder's own _headers (hashed fonts).
// Every app file and page: never in another site's frame (the Worker's own answers say the same, security/request-guards.ts).
export const APP_ASSET_HEADERS = "/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n/*\n  X-Frame-Options: SAMEORIGIN\n";
// The owner app's report page (apps/owner/report/) opens inside Telegram, and Telegram on a computer's browser shows it in a
// frame: only this address may be framed, and only by Telegram. Cloudflare applies every rule that matches, "/*" first, and
// "! Name" takes a header away. Not "/report/*": any other address there is the app itself.
export const REPORT_PAGE_HEADERS = "/report/\n  ! X-Frame-Options\n  Content-Security-Policy: frame-ancestors 'self' https://web.telegram.org https://*.telegram.org\n";
/** What a built app adds to its _headers. */
export const appHeaders = (app) => app === "owner" ? APP_ASSET_HEADERS + REPORT_PAGE_HEADERS : APP_ASSET_HEADERS;
// The Worker answers these paths first, as the local demo's Vite proxy sends them to the Worker
// (apps/shared/dev-worker-proxy.ts); every other path is the app's files, with its index.html for app pages.
export const WORKER_FIRST = ["/admin/*", "/api/*", "/owner/*", "/local/*", "/b/*", "/media/*", "/catalogs/*", "/publications/*", "/telegram/*", "/health", "/diagnostics"];

export async function compatibilityDate() {
  const date = /"compatibility_date":\s*"([\d-]+)"/.exec(await readFile(join(root, "wrangler.jsonc"), "utf8"))?.[1];
  if (!date) throw new Error("build-demo-hosted: compatibility_date not found in wrangler.jsonc");
  return date;
}

// The Worker runs next to its D1 database, which was created in eastern Europe (EEUR): one owner request makes many dependent
// queries, and from the visitor's edge each is a long round trip. Static assets are still served from the nearest edge.
export const DEMO_PLACEMENT_REGION = "aws:eu-central-1";

/** The wrangler config of one demo Worker; paths are relative to the folder it is written to. */
export function demoWranglerConfig(app, { date, d1Id = "local-demo-only", kvId = "local-demo-only", configDir }) {
  if (!DEMO_APPS.includes(app)) throw new Error(`build-demo-hosted: unknown app ${app}`);
  const rel = (path) => relative(configDir, join(root, path)).split("\\").join("/");
  const config = {
    name: `${DEMO_PREFIX}-${app}`,
    main: rel("workers/phase1-foundation/src/demo-host.ts"),
    compatibility_date: date,
    workers_dev: true,
    preview_urls: false,
    placement: { region: DEMO_PLACEMENT_REGION },
    observability: { enabled: false },
    // /profile-assets/*: a page's content-hashed site files (the demo page's and its waiter page's scripts) are in R2, not
    // in the assets folder (publication-site-assets.ts), as on staging; without it the assets layer answered them with the
    // app's index.html (Dec 15: the demo waiter page could price nothing)
    assets: { directory: "./public", binding: "ASSETS", not_found_handling: "single-page-application", run_worker_first: [...WORKER_FIRST, "/profile-assets/*"] },
    vars: {
      DEMO_APP: app,
      APP_ENV: "local",
      LOCAL_TEST_AUTH: "true",
      SITE_SCRIPT_BUNDLE: "true",
      LOCAL_DEMO_PAGE_SLUG: "synthetic-profile",
      SUPABASE_ENABLED: "false",
      DIAGNOSTICS_ENABLED: "false",
      OWNER_ACCESS_ISSUER: "https://nextap.cloudflareaccess.com",
      OWNER_INVITATION_URL_TEMPLATE: "https://owner.localhost/owner/invitations/{{token}}",
      INVITATION_TOKEN_ENCRYPTION_KEY: "public-demo-only-invitation-key",
    },
    d1_databases: [{ binding: "DB", database_name: demoResources.database, database_id: d1Id, migrations_dir: rel("infra/cloudflare/d1/migrations") }],
    r2_buckets: [
      { binding: "PUBLIC_OUTPUT", bucket_name: demoResources.publicBucket },
      { binding: "PRIVATE_MEDIA", bucket_name: demoResources.privateBucket },
    ],
    kv_namespaces: [{ binding: "LOOKUP_CACHE", id: kvId }],
    // Own namespace ids, so the demo's pager limits never share counters with another Worker on the account.
    ratelimits: [
      { name: "PAGER_IP_LIMITER", namespace_id: "7101", simple: { limit: 15, period: 60 } },
      { name: "PAGER_PAGE_LIMITER", namespace_id: "7102", simple: { limit: 30, period: 60 } },
      { name: "PAGER_DEDUPE_LIMITER", namespace_id: "7103", simple: { limit: 1, period: 60 } },
      { name: "PAGER_PHONE_LIMITER", namespace_id: "7111", simple: { limit: 6, period: 60 } },
      { name: "PAGER_ORDER_IP_LIMITER", namespace_id: "7112", simple: { limit: 45, period: 60 } },
      { name: "PAGER_ORDER_PAGE_LIMITER", namespace_id: "7113", simple: { limit: 60, period: 60 } },
    ],
    // The page order book (order-book-object.ts): the staff Worker owns the class, the owner Worker reaches the same
    // objects by the staff Worker's name, so the staff Worker is deployed first.
    durable_objects: { bindings: [app === "staff" ? { name: "ORDER_BOOK", class_name: "OrderBookObject" }
      : { name: "ORDER_BOOK", class_name: "OrderBookObject", script_name: `${DEMO_PREFIX}-staff` }] },
    ...(app === "staff" ? { migrations: [{ tag: "order-book-v1", new_sqlite_classes: ["OrderBookObject"] }] } : {}),
  };
  assertDemoOnly(config);
  return config;
}

/** Stops on any resource that is not the demo's own, or on a secret-bearing setting the demo must not have. */
export function assertDemoOnly(config) {
  const names = [config.name, ...config.d1_databases.map((d) => d.database_name), ...config.r2_buckets.map((b) => b.bucket_name)];
  const objectScripts = (config.durable_objects?.bindings ?? []).flatMap((binding) => binding.script_name ? [binding.script_name] : []);
  const bad = [...names, ...objectScripts].filter((name) => !name.startsWith(DEMO_PREFIX));
  if (bad.length) throw new Error(`build-demo-hosted: not a demo resource: ${bad.join(", ")}`);
  for (const key of ["RESEND_API_KEY", "RESEND_FROM", "CACHE_PURGE_API_TOKEN", "CACHE_PURGE_ZONE_ID", "PUBLIC_PROFILE_ORIGIN", "LOCAL_OWNER_DEMO"]) {
    if (key in config.vars) throw new Error(`build-demo-hosted: the demo must not set ${key}`);
  }
  if (config.triggers || config.services) throw new Error("build-demo-hosted: the demo has no crons and no service bindings");
}

export async function copyNoClash(from, to) {
  for (const entry of await readdir(from, { withFileTypes: true })) {
    const source = join(from, entry.name), target = join(to, entry.name);
    if (entry.isDirectory()) {
      await mkdir(target, { recursive: true });
      await copyNoClash(source, target);
    } else {
      const exists = await stat(target).then(() => true, () => false);
      if (exists) throw new Error(`build-demo-hosted: ${relative(root, source)} would replace a public file`);
      await cp(source, target);
    }
  }
}

export async function buildDemoHosted({ d1Id = process.env.DEMO_D1_ID, kvId = process.env.DEMO_KV_ID } = {}) {
  const date = await compatibilityDate();
  for (const app of DEMO_APPS) {
    const appDist = join(root, "dist/apps", app);
    if (!(await stat(join(appDist, "index.html")).then(() => true, () => false))) {
      throw new Error(`build-demo-hosted: ${relative(root, appDist)}/index.html is missing; run npm run build:apps first`);
    }
    const dir = join(outRoot, app);
    await buildDemoPublic({ outputRoot: join(dir, "public") });
    await copyNoClash(appDist, join(dir, "public"));
    await appendFile(join(dir, "public", "_headers"), appHeaders(app));
    const config = demoWranglerConfig(app, { date, configDir: dir, ...(d1Id ? { d1Id } : {}), ...(kvId ? { kvId } : {}) });
    await writeFile(join(dir, "wrangler.json"), `${JSON.stringify(config, null, 2)}\n`);
    console.log(`Built ${config.name} in ${relative(root, dir)}`);
  }
}

function wrangler(args, cwd = root) {
  const run = spawnSync("npx", ["wrangler", ...args], { cwd, encoding: "utf8", shell: process.platform === "win32" });
  if (run.status !== 0) throw new Error(`wrangler ${args.join(" ")} failed:\n${run.stdout}\n${run.stderr}`);
  return run.stdout;
}

/** Applies migrations and the synthetic seed to the demo database; reset first drops every table the app made. */
export async function demoData(mode, where) {
  if (!["migrate", "reset"].includes(mode) || !["--local", "--remote"].includes(where)) {
    throw new Error("build-demo-hosted: --data takes migrate or reset, then --local or --remote");
  }
  const config = join(outRoot, "staff/wrangler.json");
  const target = ["--config", config, where];
  if (mode === "reset") {
    // Views and triggers first, then tables newest first, so no table is dropped while a later one still points at it.
    const listed = JSON.parse(wrangler(["d1", "execute", demoResources.database, ...target, "--json", "--command",
      "SELECT type, name FROM sqlite_master WHERE type IN ('view','trigger','table') AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' "
      + "ORDER BY CASE type WHEN 'view' THEN 0 WHEN 'trigger' THEN 1 ELSE 2 END, rowid DESC"]));
    const objects = listed.flatMap((result) => result.results ?? []);
    if (objects.length) {
      const quote = (name) => `"${String(name).replaceAll('"', '""')}"`;
      const sql = ["PRAGMA defer_foreign_keys = on;", ...objects.map((row) => `DROP ${row.type.toUpperCase()} IF EXISTS ${quote(row.name)};`)].join("\n");
      const file = join(outRoot, "reset.sql");
      await writeFile(file, `${sql}\n`);
      wrangler(["d1", "execute", demoResources.database, ...target, "--yes", `--file=${file}`]);
    }
  }
  wrangler(["d1", "migrations", "apply", demoResources.database, ...target]);
  for (const file of ["tests/fixtures/phase1-d1/seed.sql", "tests/fixtures/public-demo/owner-link.sql"]) {
    wrangler(["d1", "execute", demoResources.database, ...target, "--yes", `--file=${join(root, file)}`]);
  }
  console.log(`Demo data ${mode === "reset" ? "reset and " : ""}migrated (${where.slice(2)})`);
}

const jsonOut = (text) => JSON.parse(text.slice(text.search(/[[{]/)));

/** Finds (or creates) the demo's own resources on the account; logs go to stderr, the id lines to stdout. */
export async function demoResourcesOnAccount() {
  await mkdir(outRoot, { recursive: true });
  // Run outside the repository so no wrangler config there is read.
  const cf = (args) => wrangler(args, outRoot);
  const findDb = () => jsonOut(cf(["d1", "list", "--json"])).find((db) => db.name === demoResources.database);
  let db = findDb();
  if (!db) { console.error(`Creating D1 ${demoResources.database}`); cf(["d1", "create", demoResources.database]); db = findDb(); }
  const findKv = () => jsonOut(cf(["kv", "namespace", "list"])).find((ns) => ns.title === demoResources.kv);
  let kv = findKv();
  if (!kv) { console.error(`Creating KV ${demoResources.kv}`); cf(["kv", "namespace", "create", demoResources.kv]); kv = findKv(); }
  const buckets = new Set([...cf(["r2", "bucket", "list"]).matchAll(/^name:\s+(\S+)/gm)].map((m) => m[1]));
  for (const bucket of [demoResources.publicBucket, demoResources.privateBucket]) {
    if (!buckets.has(bucket)) { console.error(`Creating R2 ${bucket}`); cf(["r2", "bucket", "create", bucket]); }
  }
  const dbId = db?.uuid ?? db?.id;
  if (!dbId || !kv?.id) throw new Error("build-demo-hosted: the demo database or cache was not found after creating it");
  console.log(`DEMO_D1_ID=${dbId}\nDEMO_KV_ID=${kv.id}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dataAt = process.argv.indexOf("--data");
  if (process.argv.includes("--resources")) await demoResourcesOnAccount();
  else if (dataAt >= 0) await demoData(process.argv[dataAt + 1], process.argv[dataAt + 2]);
  else await buildDemoHosted();
}
