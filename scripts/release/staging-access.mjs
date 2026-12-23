// Finds staging's Cloudflare Access settings on the account, so a deploy never goes out locked or with stale values.
// Prints STAGING_ACCESS_ISSUER and STAGING_STAFF_ACCESS_AUD lines for $GITHUB_ENV (owners sign in by emailed code, not
// Access, since Phase 3 task 4; scripts/release/remove-owner-access.mjs takes their old app away). None is a
// secret (the audience tag is inside every sign-in token), but the workflow writes them to $GITHUB_ENV, not the log.
// It only reads: the Access apps were made once on 2026-12-13 (infra/cloudflare/STAGING.md). A value already set in the
// environment (a GitHub variable) wins. Stops when an app is missing, so the deploy stops before anything changes.
// Needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID.
const token = process.env.CLOUDFLARE_API_TOKEN, account = process.env.CLOUDFLARE_ACCOUNT_ID;
if (!token || !account) throw new Error("staging-access: CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are needed");
const APPS = { STAGING_STAFF_ACCESS_AUD: "NexTap staging staff" };

async function api(path) {
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}${path}`, { headers: { authorization: `Bearer ${token}` } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.success === false) throw new Error(`staging-access: GET ${path} answered ${response.status}`);
  return body.result;
}

const lines = [];
if (!process.env.STAGING_ACCESS_ISSUER) lines.push(`STAGING_ACCESS_ISSUER=https://${(await api("/access/organizations")).auth_domain}`);
const missing = Object.keys(APPS).filter((name) => !process.env[name]);
if (missing.length) {
  const apps = await api("/access/apps?per_page=1000");
  for (const name of missing) {
    const app = apps.find((candidate) => candidate.name === APPS[name]);
    if (!app?.aud) throw new Error(`staging-access: no Access app named "${APPS[name]}" (see infra/cloudflare/STAGING.md)`);
    lines.push(`${name}=${app.aud}`);
  }
}
process.stdout.write(lines.map((line) => `${line}\n`).join(""));
