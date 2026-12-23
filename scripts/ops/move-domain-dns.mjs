// One-off (Dec 13-14): put nextap.services on Cloudflare (Free) with the exact records Hostinger serves, all DNS-only.
// MODE: status (read), add (create zone, add missing records, fix scanned ones), check (status + ask Cloudflare to
// re-check the nameservers), diagnose (token and zones). The staging token has no zone rights but may make tokens, so
// each run mints a 1-hour token with zone rights, uses it, and deletes it at the end (owner OK, Dec 14). Never prints a token.
const ZONE = "nextap.services";
const WANT = [
  ["A", "nextap.services", "216.198.79.1", 14400],
  ["A", "nextap.services", "64.29.17.1", 14400],
  ["CNAME", "www.nextap.services", "nextap.services", 300],
  ["CNAME", "admin.nextap.services", "2d714148d09163d5.vercel-dns-017.com", 14400],
  ["CNAME", "phase0.nextap.services", "nextap-phase0-proof-20261113.pages.dev", 300],
  ["TXT", "resend._domainkey.notify.nextap.services", "p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDF8LdlLBa5dp/4gFlWsziCRCpgTakxUBUR2ZKg9xSqqnH9Ez5OJujcg8fKmTdVOuux5RsWMe/H+bJiaA6+iTIWT9HRzs3ZwLEPp0Fm7ha4repq334XgRnrq/m3ic9YENkPQnBj/tarwscNrwOWwa5LC/lGfedf1TLgBzHgf9RsmwIDAQAB", 3600],
  ["CNAME", "rsend.notify.nextap.services", "rsend-euw1.forge.rmta.net", 3600],
  ["CNAME", "send.notify.nextap.services", "send.forge.rmta.net", 3600],
  ["TXT", "_dmarc.notify.nextap.services", "v=DMARC1; p=none;", 3600],
];
// staging.nextap.services left this list on 2026-12-18: it is staging's own host now (staging-hostname.mjs owns it).
const OWNED_ELSEWHERE = ["staging.nextap.services"];
const WANT_GROUPS = ["Zone Write", "Zone Read", "DNS Write", "DNS Read", "Zone Settings Write", "Zone Settings Read", "Zone WAF Write", "Cache Settings Write", "Cache Purge", "Workers Routes Write", "SSL and Certificates Write"];
const baseToken = process.env.CLOUDFLARE_API_TOKEN, account = process.env.CLOUDFLARE_ACCOUNT_ID, mode = process.env.MODE || "status";
if (!baseToken || !account) { console.log("::error::token or account missing"); process.exit(1); }
let token = baseToken;
async function cf(method, route, body) {
  const r = await fetch(`https://api.cloudflare.com/client/v4${route}`, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok && j.success !== false, status: r.status, result: j.result, errors: (j.errors || []).map((e) => `${e.code} ${e.message}`).join("; ") };
}
const norm = (t, c) => (t === "TXT" ? c.replace(/^"|"$/g, "") : c.replace(/\.$/, "").toLowerCase());
const same = (r, [t, n, c]) => t === r.type && n === r.name && norm(t, r.content) === norm(t, c);

async function mintTemp() {
  const groups = (await cf("GET", "/user/tokens/permission_groups")).result || [];
  const picked = groups.filter((g) => WANT_GROUPS.includes(g.name) && (g.scopes || []).some((sc) => sc.includes("zone")));
  console.log(`TEMP_GROUPS ${picked.map((g) => g.name).join(" | ")}`);
  const made = await cf("POST", "/user/tokens", {
    name: `nextap-temp-domain-move-${Date.now()}`,
    expires_on: new Date(Date.now() + 3600e3).toISOString().replace(/\.\d+Z$/, "Z"),
    policies: [{ effect: "allow", permission_groups: picked.map((g) => ({ id: g.id })),
      resources: { [`com.cloudflare.api.account.${account}`]: { "com.cloudflare.api.account.zone.*": "*" } } }],
  });
  if (!made.ok || !made.result?.value) throw new Error(`TEMP_TOKEN_FAILED ${made.status} ${made.errors}`);
  console.log(`::add-mask::${made.result.value}`);
  console.log("TEMP_TOKEN_MADE");
  return made.result;
}

async function work() {
  let z = (await cf("GET", `/zones?name=${ZONE}&account.id=${account}`)).result?.[0];
  if (!z && mode === "add") {
    const c = await cf("POST", "/zones", { name: ZONE, account: { id: account }, type: "full", jump_start: false });
    if (!c.ok) throw new Error(`ZONE_CREATE_FAILED ${c.status} ${c.errors}`);
    z = c.result; console.log("ZONE_CREATED");
  }
  if (!z) { console.log("NO_ZONE"); return; }
  console.log(`ZONE status=${z.status} plan=${z.plan?.name} ns=${(z.name_servers || []).join(",")} original_ns=${(z.original_name_servers || []).join(",")}`);
  const list = async () => (await cf("GET", `/zones/${z.id}/dns_records?per_page=500`)).result || [];
  let have = await list();
  if (mode === "add") {
    for (const w of WANT) {
      if (have.some((r) => same(r, w))) continue;
      const [type, name, content, ttl] = w;
      const a = await cf("POST", `/zones/${z.id}/dns_records`, { type, name, content: type === "TXT" ? `"${content}"` : content, ttl, proxied: false });
      console.log(`ADD ${type} ${name} -> ${a.ok ? "ok" : `FAILED ${a.status} ${a.errors}`}`);
    }
    have = await list();
    for (const r of have) {
      const w = WANT.find((x) => same(r, x));
      if (w && (r.proxied !== false || r.ttl !== w[3])) {
        const u = await cf("PATCH", `/zones/${z.id}/dns_records/${r.id}`, { proxied: false, ttl: w[3] });
        console.log(`FIX ${r.type} ${r.name} -> ${u.ok ? "ok" : `FAILED ${u.status} ${u.errors}`}`);
      } else if (!w && z.status !== "active" && !OWNED_ELSEWHERE.includes(r.name)) {
        const d = await cf("DELETE", `/zones/${z.id}/dns_records/${r.id}`);
        console.log(`REMOVE scanned ${r.type} ${r.name} -> ${d.ok ? "ok" : `FAILED ${d.status} ${d.errors}`}`);
      }
    }
    have = await list();
  }
  let bad = 0;
  for (const w of WANT) {
    const m = have.find((r) => same(r, w));
    const okRow = m && m.ttl === w[3] && m.proxied === false;
    if (!okRow) bad++;
    console.log(`${okRow ? "MATCH" : "MISMATCH"} ${w[0]} ${w[1]} ttl=${m?.ttl} proxied=${m?.proxied}`);
  }
  for (const r of have) if (!WANT.some((w) => same(r, w)) && !OWNED_ELSEWHERE.includes(r.name)) { bad++; console.log(`EXTRA ${r.type} ${r.name} ${r.content}`); }
  const ds = await cf("GET", `/zones/${z.id}/dnssec`);
  console.log(`CF_DNSSEC ${ds.result?.status ?? ds.errors}`);
  if (mode === "check" && z.status !== "active") {
    const a = await cf("PUT", `/zones/${z.id}/activation_check`);
    console.log(`ACTIVATION_CHECK ${a.ok ? "requested" : `${a.status} ${a.errors}`}`);
  }
  console.log(`SUMMARY want=${WANT.length} have=${have.length} problems=${bad}`);
}

let temp = null;
try {
  temp = await mintTemp();
  token = temp.value;
  await new Promise((r) => setTimeout(r, 5000));
  await work();
} catch (e) {
  console.log(String(e.message || e)); process.exitCode = 1;
} finally {
  if (temp?.id) {
    token = baseToken;
    const d = await cf("DELETE", `/user/tokens/${temp.id}`);
    console.log(`TEMP_TOKEN_DELETED ${d.ok ? "ok" : `FAILED ${d.status} ${d.errors}`}`);
  }
}
