// One-off staging step (Phase 3 task 2, Dec 13). Runs from the cost lab workflow with the staging environment's token.
// 1. First staff administrator: the one person who is both on the staff Access allow rule and known to Access (has
//    signed in to this Zero Trust team), matched to the owner by a hash of their email if more than one fits.
// 2. Resend: when STAGING_RESEND_API_KEY is given, checks the key and its domains, then redeploys staging from the demo
//    branch with the key and sender, as staging.yml does.
// 3. Checks both staging Workers from outside (health, Access in front, public paths open).
// Prints counts, yes/no and statuses only, never a secret, an email address or a user id.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { join } from "node:path";

const token = process.env.CLOUDFLARE_API_TOKEN, account = process.env.CLOUDFLARE_ACCOUNT_ID;
const OWNER_EMAIL_SHA256 = "c2e044152dbfed4bcc6bbed484ca8822a0af543a5fa65fe9e5b6b9bfe51b8dbf";
const api = async (method, path, body) => {
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}${path}`, {
    method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body && JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.success === false) throw new Error(`${method} ${path.split("?")[0].split("/").slice(0, 3).join("/")} ${r.status} ${(j.errors ?? []).map((e) => e.code + " " + e.message).join("; ")}`);
  return j.result;
};
const run = (cmd, args, opts = {}) => {
  console.log(`$ ${cmd} ${args.join(" ")}`);
  const res = spawnSync(cmd, args, { stdio: opts.capture ? ["ignore", "pipe", "inherit"] : "inherit", encoding: "utf8", ...opts });
  if (res.status !== 0) throw new Error(`${cmd} ${args[0]} failed`);
  return res.stdout ?? "";
};
const sha = (s) => createHash("sha256").update(s.trim().toLowerCase()).digest("hex");

const sub = (await api("GET", "/workers/subdomain")).subdomain;
const staffHost = `nextap-staging-staff.${sub}.workers.dev`, ownerHost = `nextap-staging-owner.${sub}.workers.dev`;
const db = (await api("GET", "/d1/database?name=nextap-staging-app")).find((d) => d.name === "nextap-staging-app");
if (!db) throw new Error("staging database not found");
const q = async (sql, params = []) => (await api("POST", `/d1/database/${db.uuid}/query`, { sql, params }))[0].results;

// 1. First administrator.
const apps = await api("GET", "/access/apps");
const staffApp = apps.find((a) => a.name === "NexTap staging staff");
if (!staffApp) throw new Error("staff Access app missing");
const policies = await api("GET", `/access/apps/${staffApp.id}/policies`);
const include = policies.filter((p) => p.decision === "allow").flatMap((p) => p.include ?? []);
const allowed = new Set(include.map((r) => r.email?.email).filter(Boolean).map((e) => e.toLowerCase()));
const domains = include.map((r) => r.email_domain?.domain).filter(Boolean).map((d) => d.toLowerCase());
console.log("staff rule kinds:", include.map((r) => Object.keys(r)[0]).join(","), "| emails:", allowed.size, "| domains:", domains.length);
const users = [];
for (let page = 1; page < 20; page++) {
  const batch = await api("GET", `/access/users?per_page=50&page=${page}`).catch((e) => { console.log("access users:", String(e)); return []; });
  users.push(...batch); if (batch.length < 50) break;
}
const fits = (u) => u.email && (allowed.has(u.email.toLowerCase()) || domains.some((d) => u.email.toLowerCase().endsWith("@" + d)));
let candidates = users.filter(fits);
console.log("access users:", users.length, "| on staff rule:", candidates.length, "| signed in before:", candidates.filter((u) => u.last_successful_login).length);
if (candidates.length > 1) candidates = candidates.filter((u) => sha(u.email) === OWNER_EMAIL_SHA256);
const admins = await q("SELECT subject, active FROM staff_identities WHERE role = 'administrator'");
console.log("staff rows:", (await q("SELECT COUNT(*) AS n FROM staff_identities"))[0].n, "| active administrators:", admins.filter((a) => a.active).length);
if (candidates.length === 1) {
  const u = candidates[0];
  console.log("owner match:", sha(u.email) === OWNER_EMAIL_SHA256 ? "yes" : "no", "| last sign-in:", u.last_successful_login ?? "never");
  // The Access sign-in token's sub is the identity's user_uuid, not the Access users list id.
  const seen = await api("GET", `/access/users/${u.id}/last_seen_identity`).catch((e) => { console.log("last seen identity:", String(e)); return null; });
  console.log("last seen identity fields:", seen ? Object.keys(seen).join(",") : "none");
  const subject = seen?.user_uuid;
  console.log("sign-in id found:", Boolean(subject), "| same as users list id:", subject === u.id);
  if (!subject) console.log("administrator: NOT set (no sign-in id)");
  else if (sha(u.email) !== OWNER_EMAIL_SHA256) console.log("administrator: NOT set (only person found is not the owner)");
  else {
    await q(`INSERT INTO staff_identities (subject, role, active, created_at, updated_at) VALUES (?, 'administrator', 1, datetime('now'), datetime('now'))
      ON CONFLICT(subject) DO UPDATE SET role = 'administrator', active = 1, updated_at = datetime('now')`, [subject]);
    if (subject !== u.id) console.log("removed wrong earlier row:", (await api("POST", `/d1/database/${db.uuid}/query`, { sql: "DELETE FROM staff_identities WHERE subject = ?", params: [u.id] }))[0].meta.changes);
    console.log("administrator: SET; rows now:", (await q("SELECT COUNT(*) AS n FROM staff_identities WHERE active = 1 AND role = 'administrator'"))[0].n);
  }
} else console.log("administrator: NOT set (people matched:", candidates.length + ")");


// 0. Sign-in diagnostics: Access apps (settings only) and recent Access sign-in events (no emails, no ids).
for (const a of apps.filter((x) => /NexTap staging (staff|owners)/.test(x.name))) {
  console.log("app", a.name, "| domain host:", a.domain?.split(".")[0], "| idps:", (a.allowed_idps ?? []).length, "| auto redirect:", a.auto_redirect_to_identity,
    "| session:", a.session_duration, "| same site:", a.same_site_cookie_attribute ?? "-", "| http only:", a.http_only_cookie_attribute ?? "-",
    "| binding cookie:", a.enable_binding_cookie ?? "-", "| options preflight:", a.options_preflight_bypass ?? "-");
}
const idpTypes = (await api("GET", "/access/identity_providers").catch(() => [])).map((p) => p.type);
console.log("identity providers:", idpTypes.join(","));
const logs = await api("GET", "/access/logs/access_requests?limit=40&direction=desc").catch((e) => { console.log("access logs:", String(e)); return []; });
for (const l of logs) console.log("access log", l.created_at, "| host:", (l.app_domain ?? "").split(".")[0], "| action:", l.action, "| allowed:", l.allowed, "| via:", l.connection ?? "", "| ray:", l.ray_id ?? "");

// Sign-in redirect as a browser sees it: status, where it goes (host and path only) and cookie attributes (no values).
for (const host of [staffHost, ownerHost]) {
  const r = await fetch(`https://${host}/`, { redirect: "manual" });
  const loc = new URL(r.headers.get("location") ?? "https://none/");
  const cookies = (r.headers.getSetCookie?.() ?? []).map((c) => c.split(";").map((part, i) => i === 0 ? part.split("=")[0] : part.trim()).join("; "));
  console.log("redirect", host.split(".")[0], r.status, "->", loc.host, loc.pathname, "| params:", [...loc.searchParams.keys()].join(","), "| cookies:", JSON.stringify(cookies));
  const inner = loc.searchParams.get("redirect_url"); if (inner) { const u = new URL(inner, `https://${host}`); console.log("  return to:", u.host, u.pathname); }
}
for (const a of apps.filter((x) => /NexTap staging/.test(x.name))) console.log("app", a.name, "| domain:", a.domain?.replace(/^[^.]+\./, "*."), "| self-hosted domains:", (a.self_hosted_domains ?? a.destinations?.map((d) => d.uri) ?? []).length, "| type:", a.type, "| path cookie:", a.path_cookie_attribute ?? "-", "| skip interstitial:", a.skip_interstitial ?? "-", "| created:", a.created_at, "| updated:", a.updated_at);

for (const p of await api("GET", "/access/identity_providers").catch(() => [])) console.log("idp", p.type, "| name:", p.name, "| config keys:", Object.keys(p.config ?? {}).join(","));
for (const a of apps.filter((x) => !/NexTap staging/.test(x.name))) console.log("other app", a.name, "| domain:", (a.domain ?? "").replace(/^[^.]+\./, "*."), "| idps:", (a.allowed_idps ?? []).length, "| auto redirect:", a.auto_redirect_to_identity, "| same site:", a.same_site_cookie_attribute ?? "-");
const org2 = await api("GET", "/access/organizations");
console.log("org", "| auth domain host:", org2.auth_domain?.split(".").slice(1).join("."), "| login design:", Boolean(org2.login_design), "| user seat expiry:", org2.user_seat_expiration_inactive_time ?? "-", "| session:", org2.session_duration ?? "-", "| warp auth:", org2.warp_auth_session_duration ?? "-", "| allow iframe:", org2.allow_authenticate_via_warp ?? "-", "| ui read only:", org2.is_ui_read_only);

// Staff sign-in by emailed one-time code only (Dec 13): Cloudflare-account and Google sign-in on the phone left the browser
// and came back to "Invalid login session". Same people (policy untouched); only the login method changes.
const idpList = await api("GET", "/access/identity_providers").catch(() => []);
const otpIdp = idpList.find((p) => p.type === "onetimepin");
for (const a of apps.filter((x) => /Phase 4.5 Admin|phase2-admin/.test(x.name))) console.log("earlier admin app idp types:", (a.allowed_idps ?? []).map((id) => idpList.find((p) => p.id === id)?.type).join(","));
if (otpIdp && !(staffApp.allowed_idps?.length === 1 && staffApp.allowed_idps[0] === otpIdp.id && staffApp.auto_redirect_to_identity)) {
  const full = await api("GET", `/access/apps/${staffApp.id}`);
  const keep = ["name", "domain", "type", "session_duration", "app_launcher_visible", "self_hosted_domains", "destinations", "http_only_cookie_attribute",
    "enable_binding_cookie", "options_preflight_bypass", "skip_interstitial", "policies"];
  const body = Object.fromEntries(keep.filter((k) => full[k] !== undefined).map((k) => [k, k === "policies" ? full[k].map((p) => ({ id: p.id, precedence: p.precedence })) : full[k]]));
  await api("PUT", `/access/apps/${staffApp.id}`, { ...body, allowed_idps: [otpIdp.id], auto_redirect_to_identity: true });
  const after = await api("GET", `/access/apps/${staffApp.id}`);
  console.log("staff app now: idps", (after.allowed_idps ?? []).map((id) => idpList.find((p) => p.id === id)?.type).join(","), "| auto redirect:", after.auto_redirect_to_identity,
    "| allow policies:", (after.policies ?? []).filter((p) => p.decision === "allow").length, "| rule kinds:", (after.policies ?? []).flatMap((p) => p.include ?? []).map((r) => Object.keys(r)[0]).join(","));
} else console.log("staff app: one-time code only already");

// 2. Resend.
const resendKey = process.env.STAGING_RESEND_API_KEY;
const hasMailKey = (await api("GET", "/workers/scripts/nextap-staging-staff/secrets").catch(() => [])).some((x) => x.name === "RESEND_API_KEY");
if (resendKey && !hasMailKey) {
  // A sending-only key can't list domains (401 restricted_api_key), so the check is a test send to Resend's own
  // delivered@resend.dev test address, which reaches no person.
  const from = process.env.STAGING_RESEND_FROM || "NexTap <noreply@notify.nextap.services>";
  const r = await fetch("https://api.resend.com/emails", { method: "POST",
    headers: { authorization: `Bearer ${resendKey}`, "content-type": "application/json" },
    body: JSON.stringify({ from, to: ["delivered@resend.dev"], subject: "NexTap staging mail check", text: "Staging mail key check." }) });
  const j = await r.json().catch(() => ({}));
  console.log("resend test send:", r.status, r.ok ? "accepted" : (j.name ?? "") + " " + (j.message ?? ""), "| sender:", from);
  if (r.ok) {
    const org = await api("GET", "/access/organizations");
    const owner = apps.find((a) => a.name === "NexTap staging owners");
    const wt = join(process.cwd(), "..", "staging-src");
    run("git", ["fetch", "--depth", "1", "origin", "claude/project-thread-yl8kz5"]);
    run("git", ["worktree", "add", "--detach", wt, "FETCH_HEAD"]);
    const env = { ...process.env, STAGING_ACCESS_ISSUER: `https://${org.auth_domain}`, STAGING_STAFF_ACCESS_AUD: staffApp.aud,
      STAGING_OWNER_ACCESS_AUD: owner.aud, STAGING_RESEND_FROM: from, WRANGLER_SEND_METRICS: "false" };
    const inWt = { cwd: wt, env };
    console.log("source commit:", run("git", ["rev-parse", "--short", "HEAD"], { ...inWt, capture: true }).trim());
    run("npm", ["ci", "--no-audit", "--no-fund"], inWt);
    run("npm", ["run", "build:apps"], inWt);
    for (const line of run("node", ["scripts/build-staging-hosted.mjs", "--resources"], { ...inWt, capture: true }).split("\n")) {
      const m = line.match(/^(STAGING_[A-Z0-9_]+)=(.*)$/); if (m) env[m[1]] = m[2];
    }
    run("node", ["scripts/build-staging-hosted.mjs", "--require-access"], inWt);
    run("node", ["scripts/build-staging-hosted.mjs", "--migrate", "--remote"], inWt);
    run("npx", ["wrangler", "deploy", "--config", ".wrangler/staging-hosted/staff/wrangler.json"], inWt);
    run("npx", ["wrangler", "deploy", "--config", ".wrangler/staging-hosted/owner/wrangler.json"], inWt);
    run("node", ["scripts/staging-secrets.mjs"], inWt);
  }
} else console.log(resendKey ? "resend: key already on the Workers, no redeploy" : "resend: no key given");
for (const name of ["nextap-staging-staff", "nextap-staging-owner"]) {
  const secrets = await api("GET", `/workers/scripts/${name}/secrets`).catch(() => []);
  console.log(name, "has mail key:", secrets.some((s) => s.name === "RESEND_API_KEY"), "| secrets:", secrets.length);
}

// 3. Outside checks.
const check = async (host, path) => {
  const r = await fetch(`https://${host}${path}`, { redirect: "manual" });
  const loc = r.headers.get("location") ?? "";
  console.log(`${host.split(".")[0]} ${path}:`, r.status, /cloudflareaccess\.com/.test(loc) ? "-> Access sign-in" : "", r.status === 200 && path === "/health" ? (await r.text()).slice(0, 100) : "");
};
for (const p of ["/health", "/", "/admin/businesses", "/b/no-such-cafe", "/api/no-such"]) await check(staffHost, p);
for (const p of ["/health", "/", "/owner/"]) await check(ownerHost, p);
console.log("staging task done");
