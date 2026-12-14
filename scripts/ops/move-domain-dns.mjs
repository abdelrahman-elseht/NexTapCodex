// One-off: put nextap.services on Cloudflare (Free) with the exact records Hostinger serves, all DNS-only.
// MODE=add creates the zone if missing and adds any missing record; MODE=status only reads. Never prints a token.
const ZONE = "nextap.services";
const WANT = [
  ["A", "nextap.services", "216.198.79.1", 14400],
  ["A", "nextap.services", "64.29.17.1", 14400],
  ["CNAME", "www.nextap.services", "nextap.services", 300],
  ["CNAME", "admin.nextap.services", "2d714148d09163d5.vercel-dns-017.com", 14400],
  ["CNAME", "staging.nextap.services", "2d714148d09163d5.vercel-dns-017.com", 14400],
  ["CNAME", "phase0.nextap.services", "nextap-phase0-proof-20261113.pages.dev", 300],
  ["TXT", "resend._domainkey.notify.nextap.services", "p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDF8LdlLBa5dp/4gFlWsziCRCpgTakxUBUR2ZKg9xSqqnH9Ez5OJujcg8fKmTdVOuux5RsWMe/H+bJiaA6+iTIWT9HRzs3ZwLEPp0Fm7ha4repq334XgRnrq/m3ic9YENkPQnBj/tarwscNrwOWwa5LC/lGfedf1TLgBzHgf9RsmwIDAQAB", 3600],
  ["CNAME", "rsend.notify.nextap.services", "rsend-euw1.forge.rmta.net", 3600],
  ["CNAME", "send.notify.nextap.services", "send.forge.rmta.net", 3600],
  ["TXT", "_dmarc.notify.nextap.services", "v=DMARC1; p=none;", 3600],
];
const token = process.env.CLOUDFLARE_API_TOKEN, account = process.env.CLOUDFLARE_ACCOUNT_ID, mode = process.env.MODE || "status";
if (!token || !account) { console.log("::error::token or account missing"); process.exit(1); }
async function cf(method, route, body) {
  const r = await fetch(`https://api.cloudflare.com/client/v4${route}`, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok && j.success !== false, status: r.status, result: j.result, errors: (j.errors || []).map((e) => `${e.code} ${e.message}`).join("; ") };
}
const norm = (t, c) => (t === "TXT" ? c.replace(/^"|"$/g, "") : c.replace(/\.$/, "").toLowerCase());
if (mode === "diagnose") {
  const accts = await cf("GET", "/accounts?per_page=50");
  console.log(`ACCOUNTS ${accts.status} ${(accts.result || []).map((a) => `${a.name}=${a.id === account ? "SECRET_ACCOUNT" : "other"}`).join(", ")} ${accts.errors}`);
  const allZones = await cf("GET", "/zones?per_page=50");
  console.log(`ALL_ZONES ${allZones.status} ${(allZones.result || []).map((x) => `${x.name}:${x.status}:${x.account?.id === account ? "SECRET_ACCOUNT" : "other"}`).join(", ")} ${allZones.errors}`);
  const byName = await cf("GET", `/zones?name=${ZONE}`);
  console.log(`BY_NAME ${byName.status} ${(byName.result || []).map((x) => `${x.name}:${x.status}:${x.account?.name}`).join(", ")} ${byName.errors}`);
  for (const route of ["/user/tokens/verify", `/accounts/${account}/tokens/verify`]) {
    const v = await cf("GET", route);
    console.log(`VERIFY ${route.replace(account, "<acct>")} ${v.status} ${v.result?.status ?? ""} ${v.errors}`);
    if (v.ok && v.result?.id) {
      const t = await cf("GET", route.replace("/verify", `/${v.result.id}`));
      for (const pol of t.result?.policies || []) console.log(`POLICY ${pol.effect} ${(pol.permission_groups || []).map((g) => g.name).join(" | ")} ON ${Object.keys(pol.resources || {}).map((k) => k.replace(/[a-f0-9]{32}/, "<id>")).join(" ")}`);
      if (!t.ok) console.log(`TOKEN_READ ${t.status} ${t.errors}`);
    }
  }
  process.exit(0);
}
let z = (await cf("GET", `/zones?name=${ZONE}&account.id=${account}`)).result?.[0];
if (!z && mode === "add") {
  const c = await cf("POST", "/zones", { name: ZONE, account: { id: account }, type: "full", jump_start: false });
  if (!c.ok) { console.log(`ZONE_CREATE_FAILED ${c.status} ${c.errors}`); process.exit(1); }
  z = c.result; console.log("ZONE_CREATED");
}
if (!z) { console.log("NO_ZONE"); process.exit(0); }
console.log(`ZONE status=${z.status} plan=${z.plan?.name} ns=${(z.name_servers || []).join(",")} original_ns=${(z.original_name_servers || []).join(",")}`);
let have = (await cf("GET", `/zones/${z.id}/dns_records?per_page=500`)).result || [];
if (mode === "add") {
  for (const [type, name, content, ttl] of WANT) {
    if (have.some((r) => r.type === type && r.name === name && norm(type, r.content) === norm(type, content))) continue;
    const a = await cf("POST", `/zones/${z.id}/dns_records`, { type, name, content: type === "TXT" ? `"${content}"` : content, ttl, proxied: false });
    console.log(`ADD ${type} ${name} -> ${a.ok ? "ok" : `FAILED ${a.status} ${a.errors}`}`);
  }
  have = (await cf("GET", `/zones/${z.id}/dns_records?per_page=500`)).result || [];
  // A zone added in the dashboard may come with scanned records: set ours to DNS-only with Hostinger's TTL, and (only
  // while the zone is not active yet, so nothing is serving from it) remove records Hostinger does not have.
  for (const r of have) {
    const w = WANT.find(([t, n, c]) => t === r.type && n === r.name && norm(t, r.content) === norm(t, c));
    if (w && (r.proxied !== false || r.ttl !== w[3])) {
      const u = await cf("PATCH", `/zones/${z.id}/dns_records/${r.id}`, { proxied: false, ttl: w[3] });
      console.log(`FIX ${r.type} ${r.name} -> ${u.ok ? "ok" : `FAILED ${u.status} ${u.errors}`}`);
    } else if (!w && z.status !== "active") {
      const d = await cf("DELETE", `/zones/${z.id}/dns_records/${r.id}`);
      console.log(`REMOVE scanned ${r.type} ${r.name} -> ${d.ok ? "ok" : `FAILED ${d.status} ${d.errors}`}`);
    }
  }
  have = (await cf("GET", `/zones/${z.id}/dns_records?per_page=500`)).result || [];
}
let bad = 0;
for (const [type, name, content, ttl] of WANT) {
  const m = have.find((r) => r.type === type && r.name === name && norm(type, r.content) === norm(type, content));
  const okRow = m && m.ttl === ttl && m.proxied === false;
  if (!okRow) bad++;
  console.log(`${okRow ? "MATCH" : "MISMATCH"} ${type} ${name} ttl=${m?.ttl} proxied=${m?.proxied}`);
}
for (const r of have) if (!WANT.some(([t, n, c]) => t === r.type && n === r.name && norm(t, r.content) === norm(t, c))) { bad++; console.log(`EXTRA ${r.type} ${r.name} ${r.content}`); }
const ds = await cf("GET", `/zones/${z.id}/dnssec`);
console.log(`CF_DNSSEC ${ds.result?.status}`);
console.log(`SUMMARY want=${WANT.length} have=${have.length} problems=${bad}`);
