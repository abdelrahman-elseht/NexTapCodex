// Owns staging's Worker secrets: run by the staging deploy workflow after both staging Workers are deployed.
// Each group of secrets is made once, stored on both staging Workers, and kept on later deploys:
//   pager push keys (VAPID_*), so connected phones keep ringing;
//   INVITATION_TOKEN_ENCRYPTION_KEY, so queued owner invitations stay readable;
//   LOYALTY_PHONE_KEY, which must never change (guests' cards are found by it, domain/loyalty-keys.ts).
// RESEND_API_KEY is set only when the STAGING_RESEND_API_KEY secret is given; without it invitations are recorded but no
// email goes out. CACHE_PURGE_API_TOKEN is set here only from STAGING_CACHE_PURGE_API_TOKEN; otherwise the staging hostname script
// stores it (scripts/ops/staging-hostname.mjs) and later deploys keep it. Values given as STAGING_* secrets replace a group. If only one Worker holds a group, it stops rather than
// replace a key it cannot read back. Never prints a value: values go from memory to a private temp file that
// `wrangler secret bulk` reads, then it is deleted.
// The Telegram bot's secrets are stored by scripts/ops/staging-telegram.mjs, through putSecrets() here.
// Excludes production and the public demo: it only names the configs in .wrangler/staging-hosted (nextap-staging-*).
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { webcrypto } from "node:crypto";
import { STAGING_APPS, stagingWorkerName } from "./build-staging-hosted.mjs";
import { pagerKeyPair } from "./local-pager-keys.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const STAGING_SECRET_GROUPS = {
  pager: ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"],
  invitation: ["INVITATION_TOKEN_ENCRYPTION_KEY"],
  loyalty: ["LOYALTY_PHONE_KEY"],
};

/** Per group: "provided" (STAGING_* values given), "keep" (every Worker has it), "create" (no Worker has it) or "stop"
 *  (only some Workers have it: making a new value would change a key that is in use). */
export function stagingSecretPlan(secretNamesByApp, provided) {
  const holders = Object.values(secretNamesByApp);
  return Object.fromEntries(Object.entries(STAGING_SECRET_GROUPS).map(([group, names]) => {
    if (names.every((name) => provided[name])) return [group, "provided"];
    const has = holders.map((held) => names.every((name) => held.includes(name)));
    if (holders.length && has.every(Boolean)) return [group, "keep"];
    if (has.some(Boolean)) return [group, "stop"];
    return [group, "create"];
  }));
}

const randomKey = () => Buffer.from(webcrypto.getRandomValues(new Uint8Array(32))).toString("base64url");

function wrangler(args) {
  const run = spawnSync("npx", ["wrangler", ...args], { cwd: root, encoding: "utf8", shell: process.platform === "win32" });
  // stdout may hold secret names, never values; stderr is passed on for failures only.
  if (run.status !== 0) throw new Error(`wrangler ${args[0]} ${args[1]} failed:\n${run.stderr}`);
  return run.stdout;
}

const configFor = (app) => join(".wrangler/staging-hosted", app, "wrangler.json");

function secretNames(app) {
  return JSON.parse(wrangler(["secret", "list", "--format", "json", "--config", configFor(app)]) || "[]").map((entry) => entry.name);
}

/** Stores the values on both staging Workers. `run` is Wrangler (tests give their own). */
export async function putSecrets(values, run = wrangler) {
  if (!Object.keys(values).length) return;
  const folder = await mkdtemp(join(tmpdir(), "staging-secrets-"));
  const file = join(folder, "secrets.json");
  try {
    await writeFile(file, JSON.stringify(values), { mode: 0o600 });
    for (const app of STAGING_APPS) run(["secret", "bulk", file, "--config", configFor(app)]);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

export async function ensureStagingSecrets(env = process.env) {
  const provided = {
    VAPID_PUBLIC_KEY: env.STAGING_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY: env.STAGING_VAPID_PRIVATE_KEY, VAPID_SUBJECT: env.STAGING_VAPID_SUBJECT,
    INVITATION_TOKEN_ENCRYPTION_KEY: env.STAGING_INVITATION_TOKEN_ENCRYPTION_KEY, LOYALTY_PHONE_KEY: env.STAGING_LOYALTY_PHONE_KEY,
  };
  const plan = stagingSecretPlan(Object.fromEntries(STAGING_APPS.map((app) => [app, secretNames(app)])), provided);
  const stopped = Object.entries(plan).filter(([, step]) => step === "stop").map(([group]) => group);
  if (stopped.length) throw new Error(`only one staging Worker holds the ${stopped.join(", ")} secrets; set them on both by hand (STAGING.md)`);
  const values = {};
  for (const [group, step] of Object.entries(plan)) {
    if (step === "provided") for (const name of STAGING_SECRET_GROUPS[group]) values[name] = provided[name];
    if (step !== "create") continue;
    if (group === "pager") {
      const subdomain = env.STAGING_WORKERS_SUBDOMAIN ?? "";
      if (!/^[a-z0-9-]+$/.test(subdomain)) throw new Error("STAGING_WORKERS_SUBDOMAIN is missing");
      const pair = await pagerKeyPair();
      Object.assign(values, { VAPID_PUBLIC_KEY: pair.publicKey, VAPID_PRIVATE_KEY: pair.privateKey,
        VAPID_SUBJECT: `https://${stagingWorkerName("owner")}.${subdomain}.workers.dev` });
    }
    if (group === "invitation") values.INVITATION_TOKEN_ENCRYPTION_KEY = randomKey();
    if (group === "loyalty") values.LOYALTY_PHONE_KEY = randomKey();
  }
  if (env.STAGING_RESEND_API_KEY) values.RESEND_API_KEY = env.STAGING_RESEND_API_KEY;
  // The cache purge token is made and stored by scripts/ops/staging-hostname.mjs; a STAGING_CACHE_PURGE_API_TOKEN secret replaces it.
  if (env.STAGING_CACHE_PURGE_API_TOKEN) values.CACHE_PURGE_API_TOKEN = env.STAGING_CACHE_PURGE_API_TOKEN;
  await putSecrets(values);
  return Object.entries(plan).map(([group, step]) => `${group} ${step}`).join(", ") + (env.STAGING_RESEND_API_KEY ? ", mail key set" : ", no mail key");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(`Staging secrets: ${await ensureStagingSecrets()}`);
}
