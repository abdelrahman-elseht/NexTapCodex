// Cost lab probe: checks what the deploy token can read. Prints counts only, never a secret.
const token = process.env.CLOUDFLARE_API_TOKEN, account = process.env.CLOUDFLARE_ACCOUNT_ID;
if (!token || !account) { console.log("secrets: missing"); process.exit(0); }
const h = { authorization: `Bearer ${token}`, "content-type": "application/json" };
const verify = await (await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/tokens/verify`, { headers: h })).json().catch(() => ({}));
console.log("account token verify:", verify.success, verify.result?.status ?? (verify.errors?.[0]?.message ?? ""));
const userVerify = await (await fetch(`https://api.cloudflare.com/client/v4/user/tokens/verify`, { headers: h })).json().catch(() => ({}));
console.log("user token verify:", userVerify.success, userVerify.result?.status ?? (userVerify.errors?.[0]?.message ?? ""));
const now = new Date(), since = new Date(now - 3600e3).toISOString(), until = now.toISOString();
const q = `query($a:String!,$s:Time!,$u:Time!){viewer{accounts(filter:{accountTag:$a}){
 w:workersInvocationsAdaptive(limit:50,filter:{datetime_geq:$s,datetime_leq:$u}){sum{requests cpuTimeUs}dimensions{scriptName}}
 d:d1AnalyticsAdaptiveGroups(limit:50,filter:{datetimeMinute_geq:$s,datetimeMinute_leq:$u}){sum{rowsRead rowsWritten}dimensions{databaseId}}
 o:durableObjectsInvocationsAdaptiveGroups(limit:50,filter:{datetimeMinute_geq:$s,datetimeMinute_leq:$u}){sum{requests}}
}}}`;
for (const part of ["w", "d", "o"]) {
  const query = q.replace(/\n w:.*?\n/s, (m) => m).split("\n").filter((l) => !/^ [wdo]:/.test(l) || l.startsWith(` ${part}:`)).join("\n");
  const r = await (await fetch("https://api.cloudflare.com/client/v4/graphql", { method: "POST", headers: h, body: JSON.stringify({ query, variables: { a: account, s: since, u: until } }) })).json().catch((e) => ({ errors: [{ message: String(e) }] }));
  const rows = r.data?.viewer?.accounts?.[0]?.[part];
  console.log(`graphql ${part}:`, rows ? `ok, ${rows.length} groups` : `error: ${r.errors?.[0]?.message ?? "no data"}`);
}
