// Owns the hosted public demo's pager push (VAPID) keys: run by the deploy workflow after both demo Workers are deployed.
// The first deploy makes one key pair for the demo and stores it as Worker secrets on both demo Workers (the owner app
// connects phones; the staff Worker serves the customer page whose on-site orders ring them). Later deploys keep that
// pair, so connected phones keep ringing. Optional DEMO_VAPID_* values (repository or staging secrets) replace it.
// Never prints a key: the values go from memory to a private temp file that `wrangler secret bulk` reads, then it is deleted.
// Excludes production keys, which are set by hand as Worker secrets (infra/cloudflare/README.md).
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { DEMO_APPS, DEMO_PREFIX } from "./build-demo-hosted.mjs";
import { pagerKeyPair } from "./local-pager-keys.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const PAGER_SECRET_NAMES = ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"];

/** What to do: "provided" (use the DEMO_VAPID_* values), "keep" (every demo Worker has all three) or "create" (a new pair
 *  for all, since a Worker without keys, or two Workers with different pairs, cannot both ring the same phones). */
export function pagerKeyPlan(secretNamesByApp, provided) {
  if (PAGER_SECRET_NAMES.every((name) => provided[name])) return "provided";
  const complete = Object.values(secretNamesByApp).every((names) => PAGER_SECRET_NAMES.every((name) => names.includes(name)));
  return complete && Object.keys(secretNamesByApp).length > 0 ? "keep" : "create";
}

function wrangler(args) {
  const run = spawnSync("npx", ["wrangler", ...args], { cwd: root, encoding: "utf8", shell: process.platform === "win32" });
  // stdout may hold secret names, never values; stderr is passed on for failures only.
  if (run.status !== 0) throw new Error(`wrangler ${args[0]} ${args[1]} failed:\n${run.stderr}`);
  return run.stdout;
}

const configFor = (app) => join(".wrangler/demo-hosted", app, "wrangler.json");

function secretNames(app) {
  const listed = JSON.parse(wrangler(["secret", "list", "--format", "json", "--config", configFor(app)]) || "[]");
  return listed.map((entry) => entry.name);
}

/** The owner demo's https address (the push subject), from the account's workers.dev subdomain. */
async function ownerDemoAddress() {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID ?? "";
  if (!/^[a-f0-9]{32}$/.test(account)) throw new Error("CLOUDFLARE_ACCOUNT_ID is missing or not an account id");
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/workers/subdomain`,
    { headers: { authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN ?? ""}` } });
  const body = await response.json().catch(() => null);
  const subdomain = body?.result?.subdomain;
  if (!response.ok || typeof subdomain !== "string" || !/^[a-z0-9-]+$/.test(subdomain)) {
    throw new Error(`could not read the workers.dev subdomain (${response.status})`);
  }
  return `https://${DEMO_PREFIX}-owner.${subdomain}.workers.dev`;
}

async function putSecrets(values) {
  const folder = await mkdtemp(join(tmpdir(), "demo-pager-"));
  const file = join(folder, "keys.json");
  try {
    await writeFile(file, JSON.stringify(values), { mode: 0o600 });
    for (const app of DEMO_APPS) wrangler(["secret", "bulk", file, "--config", configFor(app)]);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

export async function ensureDemoPagerKeys(env = process.env) {
  const provided = { VAPID_PUBLIC_KEY: env.DEMO_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY: env.DEMO_VAPID_PRIVATE_KEY, VAPID_SUBJECT: env.DEMO_VAPID_SUBJECT };
  const plan = pagerKeyPlan(Object.fromEntries(DEMO_APPS.map((app) => [app, secretNames(app)])), provided);
  if (plan === "keep") return "kept";
  if (plan === "provided") {
    await putSecrets(provided);
    return "set from the DEMO_VAPID secrets";
  }
  const pair = await pagerKeyPair();
  await putSecrets({ VAPID_PUBLIC_KEY: pair.publicKey, VAPID_PRIVATE_KEY: pair.privateKey, VAPID_SUBJECT: await ownerDemoAddress() });
  return "created";
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(`Demo pager keys: ${await ensureDemoPagerKeys()}`);
}
