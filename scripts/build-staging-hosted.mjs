// Owns the build of real staging: two Workers on staging's own D1, R2 and KV, one with the staff app (and the customer
// page) and one with the owner app. Staff sign in through Cloudflare Access; owners sign in with a code emailed by the
// owner Worker itself (routes/owner-sign-in.ts), so the owner Worker has no Access app. The app checks both (security/identity.ts).
// It is not the public demo: no test identities, no demo seed, no open access. Front door: src/app-host.ts.
// For each app it writes, under .wrangler/staging-hosted/<app>/, the asset folder (the minified public folder,
// build-demo-public.mjs, plus dist/apps/<app>) and wrangler.json. Run `npm run build:apps` first.
//   node scripts/build-staging-hosted.mjs                    builds both; without the Access settings every staff call
//                                                            answers 401, as on its first deploy
//   node scripts/build-staging-hosted.mjs --require-access   builds both and stops unless every Access setting is given
//   node scripts/build-staging-hosted.mjs --migrate (--local|--remote)   applies the D1 migrations (no seed data)
//   node scripts/build-staging-hosted.mjs --resources
//     finds staging's D1, KV and R2 by name on the Cloudflare account, creates any that is missing, and prints
//     STAGING_D1_ID=..., STAGING_KV_ID=... and STAGING_WORKERS_SUBDOMAIN=... lines for the deploy workflow's environment,
//     plus STAGING_PUBLIC_HOST=... and STAGING_CACHE_ZONE_ID=... once staging.nextap.services is the public bucket's
//     custom domain (scripts/ops/staging-hostname.mjs).
//     Needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID; it only ever names nextap-staging-* resources.
// Settings it reads (none is a secret): STAGING_D1_ID, STAGING_KV_ID, STAGING_WORKERS_SUBDOMAIN, STAGING_ACCESS_ISSUER
// (https://<team>.cloudflareaccess.com), STAGING_STAFF_ACCESS_AUD, STAGING_RESEND_FROM, STAGING_PUBLIC_HOST and
// STAGING_CACHE_ZONE_ID (the guest page's public host and its zone, for links and cache purge; without them the staff
// Worker's workers.dev address is the public origin and nothing is purged).
// Secrets (pager keys, invitation and loyalty keys, mail key) are Worker secrets only: scripts/staging-secrets.mjs;
// the Telegram bot's: scripts/ops/staging-telegram.mjs.
// Excludes production and the public demo: every name is nextap-staging-*, and the build stops on any other, on a demo
// or local test setting, or on a secret written into the config.
import { appendFile, mkdir, stat, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDemoPublic } from "./build-demo-public.mjs";
import { APP_ASSET_HEADERS, DEMO_PREFIX, WORKER_FIRST, compatibilityDate, copyNoClash } from "./build-demo-hosted.mjs";
import { STAGING_HOST, publicHostFromBucket } from "./ops/staging-hostname.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outRoot = join(root, ".wrangler/staging-hosted");
export const STAGING_PREFIX = "nextap-staging";
// "-app" keeps these apart from the Phase 1 staging resources (nextap-staging-core and others, PHASE_1_ENVIRONMENTS.md),
// which this build never touches.
export const stagingResources = {
  database: `${STAGING_PREFIX}-app`,
  publicBucket: `${STAGING_PREFIX}-app-public-output`,
  privateBucket: `${STAGING_PREFIX}-app-private-media`,
  kv: `${STAGING_PREFIX}-app-cache`,
};
export const STAGING_APPS = ["staff", "owner"];
export const stagingWorkerName = (app) => `${STAGING_PREFIX}-${app}`;
// Secret values never go in a config; these names may only be Worker secrets.
export const STAGING_SECRET_NAMES = ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT", "INVITATION_TOKEN_ENCRYPTION_KEY",
  "LOYALTY_PHONE_KEY", "LOYALTY_CARD_KEY", "RESEND_API_KEY", "CACHE_PURGE_API_TOKEN",
  // The bot's username is not secret, but it is stored with its token so the two can never name different bots.
  "TELEGRAM_BOT_TOKEN", "TELEGRAM_WEBHOOK_SECRET", "TELEGRAM_BOT_USERNAME"];
const FORBIDDEN_VARS = [...STAGING_SECRET_NAMES, "DEMO_APP", "LOCAL_DEMO_PAGE_SLUG", "LOCAL_OWNER_DEMO", "LOCAL_OWNER_DEMO_DATABASE_NAME",
  "LOCAL_OWNER_DEMO_PERSIST_DIRECTORY"];
const ACCESS_SETTINGS = ["STAGING_ACCESS_ISSUER", "STAGING_STAFF_ACCESS_AUD"];

/** The Access, address and mail settings from the environment, checked; missing ones stay empty. */
export function stagingSettings(env = process.env, { requireAccess = false } = {}) {
  const value = (name) => (env[name] ?? "").trim();
  const settings = {
    d1Id: value("STAGING_D1_ID") || "local-staging-only",
    kvId: value("STAGING_KV_ID") || "local-staging-only",
    subdomain: value("STAGING_WORKERS_SUBDOMAIN"),
    issuer: value("STAGING_ACCESS_ISSUER").replace(/\/$/, ""),
    staffAud: value("STAGING_STAFF_ACCESS_AUD"),
    resendFrom: value("STAGING_RESEND_FROM"),
    publicHost: value("STAGING_PUBLIC_HOST"),
    cacheZoneId: value("STAGING_CACHE_ZONE_ID"),
  };
  if (settings.publicHost && settings.publicHost !== STAGING_HOST) throw new Error(`build-staging-hosted: STAGING_PUBLIC_HOST must be ${STAGING_HOST}`);
  if (settings.cacheZoneId && !/^[a-f0-9]{32}$/.test(settings.cacheZoneId)) throw new Error("build-staging-hosted: STAGING_CACHE_ZONE_ID is not a zone id");
  if (settings.subdomain && !/^[a-z0-9-]+$/.test(settings.subdomain)) throw new Error("build-staging-hosted: STAGING_WORKERS_SUBDOMAIN is not a workers.dev subdomain");
  if (settings.issuer && !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(settings.issuer)) {
    throw new Error("build-staging-hosted: STAGING_ACCESS_ISSUER must be https://<team>.cloudflareaccess.com");
  }
  if (settings.staffAud && !/^[a-f0-9]{64}$/.test(settings.staffAud)) throw new Error("build-staging-hosted: STAGING_STAFF_ACCESS_AUD is not an Access application audience tag");
  if (requireAccess) {
    const missing = [...ACCESS_SETTINGS, "STAGING_WORKERS_SUBDOMAIN"].filter((name) => !value(name));
    if (missing.length) throw new Error(`build-staging-hosted: missing ${missing.join(", ")} (infra/cloudflare/STAGING.md)`);
  }
  return settings;
}

const origin = (app, subdomain) => (subdomain ? `https://${stagingWorkerName(app)}.${subdomain}.workers.dev` : "");

// The Worker runs next to its D1 database, which was created in western North America (WNAM): one owner request makes many dependent
// queries, and from the visitor's edge each is a long round trip. Static assets are still served from the nearest edge.
export const STAGING_PLACEMENT_REGION = "aws:us-west-2";
/** Staging's own Analytics Engine dataset for the tap counter; the demo and production write to their own. */
export const STAGING_TAPS_DATASET = "nextap_staging_taps";

/** The wrangler config of one staging Worker; paths are relative to the folder it is written to. */
export function stagingWranglerConfig(app, { date, configDir, settings }) {
  if (!STAGING_APPS.includes(app)) throw new Error(`build-staging-hosted: unknown app ${app}`);
  const rel = (path) => relative(configDir, join(root, path)).split("\\").join("/");
  const vars = {
    HOSTED_APP: app,
    // The staff Worker also stands in for the static host on its workers.dev address (app-host.ts); the guest page's own
    // address is staging.nextap.services (R2 custom domain) once STAGING_PUBLIC_HOST is set.
    ...(app === "staff" ? { PUBLIC_HOST_FROM_R2: "true" } : {}),
    // The tap counter's dataset (domain/taps.ts), named for the nightly rollup's query; production uses its own.
    ...(app === "staff" ? { TAPS_DATASET: STAGING_TAPS_DATASET } : {}),
    APP_ENV: "staging",
    LOCAL_TEST_AUTH: "false",
    SITE_SCRIPT_BUNDLE: "true",
    SUPABASE_ENABLED: "false",
    DIAGNOSTICS_ENABLED: "false",
    CRON_SUBREQUEST_LIMIT: "10000",
    // Staff calls need the staff Access token on either Worker. Owners sign in with an emailed code, so no OWNER_ACCESS_*.
    ...(settings.issuer ? { CLOUDFLARE_ACCESS_ISSUER: settings.issuer } : {}),
    ...(settings.staffAud ? { CLOUDFLARE_ACCESS_AUD: settings.staffAud } : {}),
    ...(settings.subdomain ? {
      PUBLIC_PROFILE_ORIGIN: origin("staff", settings.subdomain),
      OWNER_INVITATION_URL_TEMPLATE: `${origin("owner", settings.subdomain)}/owner/invitations/{{token}}`,
    } : {}),
    // Links, QR codes and cache purge use the public host; purge also needs the secret CACHE_PURGE_API_TOKEN, which
    // scripts/ops/staging-hostname.mjs stores on both Workers (domain/public-static-host.ts).
    ...(settings.publicHost ? { PUBLIC_PROFILE_ORIGIN: `https://${settings.publicHost}` } : {}),
    ...(settings.publicHost && settings.cacheZoneId ? { CACHE_PURGE_ZONE_ID: settings.cacheZoneId } : {}),
    ...(settings.resendFrom ? { RESEND_FROM: settings.resendFrom } : {}),
    // The bot's and onboarding assistant's models (bot/openrouter.ts): on in staging (owner's yes 2026-12-20). They also
    // need the secret OPENROUTER_API_KEY on the Worker; without it nothing is called. A deploy replaces dashboard
    // variables, so the switch lives here.
    AI_MODELS_ENABLED: "true",
  };
  const config = {
    name: stagingWorkerName(app),
    main: rel("workers/phase1-foundation/src/app-host.ts"),
    compatibility_date: date,
    workers_dev: true,
    preview_urls: false,
    placement: { region: STAGING_PLACEMENT_REGION },
    // Error-only logs (Phase 3 cost plan): no per-request invocation line; console.error and console.warn still kept.
    observability: { enabled: true, logs: { enabled: true, invocation_logs: false, head_sampling_rate: 1 } },
    assets: { directory: "./public", binding: "ASSETS", not_found_handling: "single-page-application", run_worker_first: [...WORKER_FIRST.filter((p) => p !== "/local/*"),
      // The page's content-hashed site files are in R2, not in the assets folder (publication-site-assets.ts).
      ...(app === "staff" ? ["/profile-assets/*"] : [])] },
    vars,
    d1_databases: [{ binding: "DB", database_name: stagingResources.database, database_id: settings.d1Id, migrations_dir: rel("infra/cloudflare/d1/migrations") }],
    r2_buckets: [
      { binding: "PUBLIC_OUTPUT", bucket_name: stagingResources.publicBucket },
      { binding: "PRIVATE_MEDIA", bucket_name: stagingResources.privateBucket },
    ],
    kv_namespaces: [{ binding: "LOOKUP_CACHE", id: settings.kvId }],
    // The tap counter (domain/taps.ts): the staff Worker serves the guest page and /api/taps, writes taps to Analytics
    // Engine, and its hourly cron reads them back through the Analytics SQL binding (read-only, own account, no token).
    // Wrangler creates the dataset on the first write. Not in the local wrangler.jsonc: that binding has no local version.
    ...(app === "staff" ? {
      analytics_engine_datasets: [{ binding: "TAPS", dataset: STAGING_TAPS_DATASET }],
      analytics: { binding: "ANALYTICS_SQL" },
    } : {}),
    // Own namespace ids, apart from local (1001-1003) and the demo (7101-7103).
    ratelimits: [
      { name: "PAGER_IP_LIMITER", namespace_id: "7201", simple: { limit: 15, period: 60 } },
      { name: "PAGER_PAGE_LIMITER", namespace_id: "7202", simple: { limit: 30, period: 60 } },
      { name: "PAGER_DEDUPE_LIMITER", namespace_id: "7203", simple: { limit: 1, period: 60 } },
      { name: "PAGER_PHONE_LIMITER", namespace_id: "7211", simple: { limit: 6, period: 60 } },
      { name: "PAGER_ORDER_IP_LIMITER", namespace_id: "7212", simple: { limit: 45, period: 60 } },
      { name: "PAGER_ORDER_PAGE_LIMITER", namespace_id: "7213", simple: { limit: 60, period: 60 } },
      // Owner sign-in code requests and checks per network address (routes/owner-sign-in.ts).
      { name: "OWNER_SIGN_IN_IP_LIMITER", namespace_id: "7204", simple: { limit: 10, period: 60 } },
    ],
    // The page order book (order-book-object.ts): the staff Worker owns the class, the owner Worker reaches the same
    // objects by the staff Worker's name, so the staff Worker is deployed first.
    durable_objects: { bindings: [app === "staff" ? { name: "ORDER_BOOK", class_name: "OrderBookObject" }
      : { name: "ORDER_BOOK", class_name: "OrderBookObject", script_name: stagingWorkerName("staff") }] },
    ...(app === "staff" ? { migrations: [{ tag: "order-book-v1", new_sqlite_classes: ["OrderBookObject"] }] } : {}),
    // Scheduled work runs once per database: on the staff Worker only (app-host.ts ignores it elsewhere too).
    ...(app === "staff" ? { triggers: { crons: ["*/5 * * * *", "0 * * * *", "* * * * *"] } } : {}),
  };
  assertStagingOnly(config);
  return config;
}

/** Stops on any name that is not staging's own, on local test or demo settings, or on a secret written into the config. */
export function assertStagingOnly(config) {
  const names = [config.name, ...config.d1_databases.map((d) => d.database_name), ...config.r2_buckets.map((b) => b.bucket_name)];
  const objectScripts = (config.durable_objects?.bindings ?? []).flatMap((binding) => binding.script_name ? [binding.script_name] : []);
  const bad = [...names, ...objectScripts].filter((name) => !name.startsWith(`${STAGING_PREFIX}-`) || name.startsWith(DEMO_PREFIX) || /prod/i.test(name));
  if (bad.length) throw new Error(`build-staging-hosted: not a staging resource: ${bad.join(", ")}`);
  if (config.vars.APP_ENV !== "staging" || config.vars.LOCAL_TEST_AUTH !== "false") {
    throw new Error("build-staging-hosted: staging runs with APP_ENV=staging and LOCAL_TEST_AUTH=false");
  }
  for (const key of FORBIDDEN_VARS) {
    if (key in config.vars) throw new Error(`build-staging-hosted: staging must not set ${key} in its config`);
  }
  if (config.services) throw new Error("build-staging-hosted: staging has no service bindings");
  const publicOrigin = config.vars.PUBLIC_PROFILE_ORIGIN;
  if (publicOrigin && publicOrigin !== `https://${STAGING_HOST}` && !/^https:\/\/nextap-staging-staff\.[a-z0-9-]+\.workers\.dev$/.test(publicOrigin)) {
    throw new Error(`build-staging-hosted: staging's public origin must be https://${STAGING_HOST} or its staff workers.dev address`);
  }
  for (const dataset of config.analytics_engine_datasets ?? []) {
    if (dataset.dataset !== STAGING_TAPS_DATASET || dataset.dataset !== config.vars.TAPS_DATASET) {
      throw new Error(`build-staging-hosted: staging writes taps only to ${STAGING_TAPS_DATASET}`);
    }
  }
  if (config.triggers && config.vars.HOSTED_APP !== "staff") throw new Error("build-staging-hosted: only the staff Worker runs crons");
  if (!config.durable_objects?.bindings?.some((binding) => binding.name === "ORDER_BOOK")) {
    throw new Error("build-staging-hosted: staging needs the ORDER_BOOK binding, or orders fall back to D1");
  }
  if (config.migrations && config.vars.HOSTED_APP !== "staff") throw new Error("build-staging-hosted: only the staff Worker owns the order book");
}

export async function buildStagingHosted({ env = process.env, requireAccess = false } = {}) {
  const settings = stagingSettings(env, { requireAccess });
  const date = await compatibilityDate();
  for (const app of STAGING_APPS) {
    const appDist = join(root, "dist/apps", app);
    if (!(await stat(join(appDist, "index.html")).then(() => true, () => false))) {
      throw new Error(`build-staging-hosted: ${relative(root, appDist)}/index.html is missing; run npm run build:apps first`);
    }
    const dir = join(outRoot, app);
    await buildDemoPublic({ outputRoot: join(dir, "public") });
    await copyNoClash(appDist, join(dir, "public"));
    await appendFile(join(dir, "public", "_headers"), APP_ASSET_HEADERS);
    const config = stagingWranglerConfig(app, { date, configDir: dir, settings });
    await writeFile(join(dir, "wrangler.json"), `${JSON.stringify(config, null, 2)}\n`);
    console.log(`Built ${config.name} in ${relative(root, dir)}`);
  }
}

function wrangler(args, cwd = root) {
  const run = spawnSync("npx", ["wrangler", ...args], { cwd, encoding: "utf8", shell: process.platform === "win32" });
  if (run.status !== 0) throw new Error(`wrangler ${args.join(" ")} failed:\n${run.stdout}\n${run.stderr}`);
  return run.stdout;
}

/** Applies the D1 migrations to staging's database. Staging gets no seed: staff identities are added by hand (STAGING.md). */
export function stagingMigrate(where) {
  if (!["--local", "--remote"].includes(where)) throw new Error("build-staging-hosted: --migrate takes --local or --remote");
  wrangler(["d1", "migrations", "apply", stagingResources.database, "--config", join(outRoot, "staff/wrangler.json"), where]);
  console.log(`Staging database migrated (${where.slice(2)})`);
}

const jsonOut = (text) => JSON.parse(text.slice(text.search(/[[{]/)));

/** Finds (or creates) staging's own resources on the account; logs go to stderr, the setting lines to stdout. */
export async function stagingResourcesOnAccount(env = process.env) {
  await mkdir(outRoot, { recursive: true });
  const cf = (args) => wrangler(args, outRoot);
  const findDb = () => jsonOut(cf(["d1", "list", "--json"])).find((db) => db.name === stagingResources.database);
  let db = findDb();
  if (!db) { console.error(`Creating D1 ${stagingResources.database}`); cf(["d1", "create", stagingResources.database]); db = findDb(); }
  const findKv = () => jsonOut(cf(["kv", "namespace", "list"])).find((ns) => ns.title === stagingResources.kv);
  let kv = findKv();
  if (!kv) { console.error(`Creating KV ${stagingResources.kv}`); cf(["kv", "namespace", "create", stagingResources.kv]); kv = findKv(); }
  const buckets = new Set([...cf(["r2", "bucket", "list"]).matchAll(/^name:\s+(\S+)/gm)].map((m) => m[1]));
  for (const bucket of [stagingResources.publicBucket, stagingResources.privateBucket]) {
    if (!buckets.has(bucket)) { console.error(`Creating R2 ${bucket}`); cf(["r2", "bucket", "create", bucket]); }
  }
  const dbId = db?.uuid ?? db?.id;
  if (!dbId || !kv?.id) throw new Error("build-staging-hosted: the staging database or cache was not found after creating it");
  console.log(`STAGING_D1_ID=${dbId}\nSTAGING_KV_ID=${kv.id}\nSTAGING_WORKERS_SUBDOMAIN=${await workersSubdomain(env)}`);
  const publicHost = await publicHostFromBucket(fetch, { token: env.CLOUDFLARE_API_TOKEN ?? "", account: env.CLOUDFLARE_ACCOUNT_ID ?? "" });
  if (publicHost) console.log(`STAGING_PUBLIC_HOST=${publicHost.host}\nSTAGING_CACHE_ZONE_ID=${publicHost.zoneId}`);
  else console.error(`${STAGING_HOST} is not the public bucket's custom domain yet; the public origin stays on workers.dev`);
}

/** The account's workers.dev subdomain, read with the deploy token. */
export async function workersSubdomain(env = process.env) {
  const account = env.CLOUDFLARE_ACCOUNT_ID ?? "";
  if (!/^[a-f0-9]{32}$/.test(account)) throw new Error("CLOUDFLARE_ACCOUNT_ID is missing or not an account id");
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/workers/subdomain`,
    { headers: { authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN ?? ""}` } });
  const body = await response.json().catch(() => null);
  const subdomain = body?.result?.subdomain;
  if (!response.ok || typeof subdomain !== "string" || !/^[a-z0-9-]+$/.test(subdomain)) {
    throw new Error(`could not read the workers.dev subdomain (${response.status})`);
  }
  return subdomain;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const migrateAt = process.argv.indexOf("--migrate");
  if (process.argv.includes("--resources")) await stagingResourcesOnAccount();
  else if (migrateAt >= 0) stagingMigrate(process.argv[migrateAt + 1]);
  else await buildStagingHosted({ requireAccess: process.argv.includes("--require-access") });
}
