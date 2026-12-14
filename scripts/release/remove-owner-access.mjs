// Takes away staging's old owner Cloudflare Access app ("NexTap staging owners"), so the owner Worker is reached directly
// and owners sign in with the code it emails (routes/owner-sign-in.ts; docs/REBUILD_EXECUTION_PLAN.md, Phase 3 task 4).
// Run by .github/workflows/staging.yml after the owner Worker with code sign-in is deployed. It deletes only the one
// app with exactly that name, never the staff app or any other, and does nothing when it is already gone.
// Needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID with Access edit rights.
import { pathToFileURL } from "node:url";

export const OWNER_ACCESS_APP = "NexTap staging owners";

/** The ids of the apps to delete: only those named exactly OWNER_ACCESS_APP. */
export function ownerAccessAppIds(apps) {
  return apps.filter((app) => app?.name === OWNER_ACCESS_APP && typeof app.id === "string").map((app) => app.id);
}

async function main() {
  const token = process.env.CLOUDFLARE_API_TOKEN, account = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!token || !account) throw new Error("remove-owner-access: CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are needed");
  const api = async (method, path) => {
    const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}${path}`, { method, headers: { authorization: `Bearer ${token}` } });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || body.success === false) throw new Error(`remove-owner-access: ${method} ${path} answered ${response.status}`);
    return body.result;
  };
  const ids = ownerAccessAppIds(await api("GET", "/access/apps?per_page=1000"));
  for (const id of ids) await api("DELETE", `/access/apps/${id}`);
  process.stdout.write(ids.length ? `Removed the "${OWNER_ACCESS_APP}" Access app.\n` : `No "${OWNER_ACCESS_APP}" Access app; nothing to remove.\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
