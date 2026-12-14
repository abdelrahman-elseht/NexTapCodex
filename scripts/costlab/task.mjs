// One-off staging check (Phase 3 task 2): which public files the Test Café publish wrote to R2, and whether both Workers answer. Prints names and statuses only.
const acct = process.env.CLOUDFLARE_ACCOUNT_ID, h = { authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}` };
const api = (p) => fetch(`https://api.cloudflare.com/client/v4/accounts/${acct}${p}`, { headers: h }).then((x) => x.json());
for (const prefix of ["b/", "media/", "catalogs/", "publications/", "profile-assets/", "sw"]) {
  const r = await api(`/r2/buckets/nextap-staging-app-public-output/objects?prefix=${encodeURIComponent(prefix)}&per_page=20`);
  const keys = (r.result ?? []).map((o) => o.key);
  console.log(prefix, "count:", keys.length, prefix === "b/" ? keys.join(" ") : keys.slice(0, 2).map((k) => k.slice(0, 50)).join(" "), r.success ? "" : JSON.stringify(r.errors));
}
const sub = (await api("/workers/subdomain")).result?.subdomain;
for (const w of ["staff", "owner"]) {
  const res = await fetch(`https://nextap-staging-${w}.${sub}.workers.dev/health`, { redirect: "manual" });
  console.log(w, "health", res.status, (await res.text()).slice(0, 80));
}
