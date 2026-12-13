// One-off staging bootstrap (Dec 13, owner asked to start staging with the demo token). Runs from the cost lab workflow.
// 1. Cloudflare Access apps for the two staging Workers (staff: the same people the earlier admin staging allowed;
//    public guest paths bypassed; owners: one-time PIN, anyone with an email, the app itself checks invitations).
// 2. Deploys the demo branch's current app to staging exactly as .github/workflows/staging.yml would.
// Prints names, rule types and yes/no only, never a secret, an email address or an id.
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const token = process.env.CLOUDFLARE_API_TOKEN, account = process.env.CLOUDFLARE_ACCOUNT_ID;
const api = async (method, path, body) => {
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}${path}`, {
    method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body && JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.success === false) throw new Error(`${method} ${path.split("/").slice(0, 3).join("/")} ${r.status} ${(j.errors ?? []).map((e) => e.code + " " + e.message).join("; ")}`);
  return j.result;
};
const run = (cmd, args, opts = {}) => {
  console.log(`$ ${cmd} ${args.join(" ")}`);
  const res = spawnSync(cmd, args, { stdio: opts.capture ? ["ignore", "pipe", "inherit"] : "inherit", encoding: "utf8", ...opts });
  if (res.status !== 0) throw new Error(`${cmd} ${args[0]} failed`);
  return res.stdout ?? "";
};

const sub = (await api("GET", "/workers/subdomain")).subdomain;
const org = await api("GET", "/access/organizations");
const issuer = `https://${org.auth_domain}`;
const staffHost = `nextap-staging-staff.${sub}.workers.dev`, ownerHost = `nextap-staging-owner.${sub}.workers.dev`;
const apps = await api("GET", "/access/apps");

// Staff allow rule: copied from the earlier admin staging app, so no new person gets in.
let staffInclude = null;
for (const app of apps.filter((a) => /admin/i.test(a.name))) {
  const policies = await api("GET", `/access/apps/${app.id}/policies`).catch(() => []);
  const allow = policies.find((p) => p.decision === "allow" && p.include?.length && !p.include.some((rule) => rule.everyone));
  if (allow) { staffInclude = allow.include; console.log(`staff rule copied from "${app.name}":`, allow.include.map((rule) => Object.keys(rule)[0]).join(",")); break; }
}
if (!staffInclude) throw new Error("no earlier admin allow rule found; staff app not made");
const idps = await api("GET", "/access/identity_providers").catch(() => []);
const otp = idps.find((p) => p.type === "onetimepin");
console.log("one-time PIN login available:", Boolean(otp));

async function ensureApp(name, domain, policy, extra = {}) {
  let app = apps.find((a) => a.name === name);
  if (!app) {
    app = await api("POST", "/access/apps", { name, domain, type: "self_hosted", session_duration: "24h", app_launcher_visible: false, ...extra });
    console.log(`made Access app "${name}"`);
  } else console.log(`kept Access app "${name}"`);
  const policies = await api("GET", `/access/apps/${app.id}/policies`).catch(() => []);
  if (!policies.length) { await api("POST", `/access/apps/${app.id}/policies`, { precedence: 1, ...policy }); console.log(`  policy ${policy.decision}`); }
  return app;
}
const staff = await ensureApp("NexTap staging staff", staffHost, { name: "NexTap staff", decision: "allow", include: staffInclude });
for (const path of ["b", "api", "media", "publications", "catalogs", "profile-assets", "health"]) {
  await ensureApp(`NexTap staging public /${path}`, `${staffHost}/${path}`, { name: "Guests", decision: "bypass", include: [{ everyone: {} }] });
}
const owner = await ensureApp("NexTap staging owners", ownerHost, { name: "Invited owners", decision: "allow", include: [{ everyone: {} }] },
  otp ? { allowed_idps: [otp.id], auto_redirect_to_identity: true } : {});

// Deploy the demo branch's current app to staging, as staging.yml does.
const wt = join(process.cwd(), "..", "staging-src");
run("git", ["fetch", "--depth", "1", "origin", "claude/project-thread-yl8kz5"]);
run("git", ["worktree", "add", "--detach", wt, "FETCH_HEAD"]);
const env = { ...process.env, STAGING_ACCESS_ISSUER: issuer, STAGING_STAFF_ACCESS_AUD: staff.aud, STAGING_OWNER_ACCESS_AUD: owner.aud, WRANGLER_SEND_METRICS: "false" };
const inWt = { cwd: wt, env };
console.log("source commit:", run("git", ["rev-parse", "--short", "HEAD"], { ...inWt, capture: true }).trim());
run("npm", ["ci", "--no-audit", "--no-fund"], inWt);
run("npm", ["run", "build:apps"], inWt);
for (const line of run("node", ["scripts/build-staging-hosted.mjs", "--resources"], { ...inWt, capture: true }).split("\n")) {
  const m = line.match(/^(STAGING_[A-Z0-9_]+)=(.*)$/); if (m) { env[m[1]] = m[2]; console.log(`got ${m[1]}`); }
}
run("node", ["scripts/build-staging-hosted.mjs", "--require-access"], inWt);
run("node", ["scripts/build-staging-hosted.mjs", "--migrate", "--remote"], inWt);
run("npx", ["wrangler", "deploy", "--config", ".wrangler/staging-hosted/staff/wrangler.json"], inWt);
run("npx", ["wrangler", "deploy", "--config", ".wrangler/staging-hosted/owner/wrangler.json"], inWt);
run("node", ["scripts/staging-secrets.mjs"], inWt);
for (const host of [staffHost, ownerHost]) {
  const r = await fetch(`https://${host}/health`, { redirect: "manual" });
  console.log(`${host.split(".")[0]} /health:`, r.status, r.status === 200 ? (await r.text()).slice(0, 120) : "");
}
console.log("staging bootstrap done");
