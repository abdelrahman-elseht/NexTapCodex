// Owns the calls to wrangler and to Cloudflare's API for the load test. Output is captured, never streamed, and the
// account's workers.dev subdomain is scrubbed from anything that is printed.
import { spawnSync } from "node:child_process";
import { outDir, root } from "./config.mjs";
import { join } from "node:path";

export const account = () => process.env.CLOUDFLARE_ACCOUNT_ID ?? "";
const token = () => process.env.CLOUDFLARE_API_TOKEN ?? "";
export const wranglerBin = join(root, "node_modules/wrangler/bin/wrangler.js");
const hidden = new Set();
export function hide(value) { if (value) { hidden.add(value); if (process.env.GITHUB_ACTIONS) console.log(`::add-mask::${value}`); } }
/** Taken out of anything printed or written, without printing it to the runner even to mask it. */
export function redact(value) { if (value) hidden.add(value); }
export const scrub = (text) => [...hidden].reduce((all, value) => all.replaceAll(value, "<hidden>"), String(text));
export const log = (...parts) => console.log(new Date().toISOString().slice(11, 19), scrub(parts.join(" ")));

export function wrangler(args, { cwd = outDir, allowFail = false } = {}) {
  const run = spawnSync(process.execPath, [wranglerBin, ...args], { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, WRANGLER_SEND_METRICS: "false", CLOUDFLARE_CF_FETCH_ENABLED: "false", CI: "true" } });
  if (run.status !== 0 && !allowFail) throw new Error(scrub(`wrangler ${args.slice(0, 3).join(" ")} failed:\n${run.stdout?.slice(-1500)}\n${run.stderr?.slice(-2500)}`));
  return run.stdout ?? "";
}
export const jsonOut = (text) => JSON.parse(text.slice(text.search(/[[{]/)));

export async function api(path, init = {}) {
  const response = await fetch(`https://api.cloudflare.com/client/v4${path}`, { ...init, headers: { authorization: `Bearer ${token()}`, "content-type": "application/json", ...(init.headers ?? {}) } });
  const body = await response.json().catch(() => ({}));
  return { status: response.status, body };
}
