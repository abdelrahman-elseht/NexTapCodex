// One-off staging check (Phase 3 task 2): is the Test Café guest page live? Prints statuses only.
const r = await fetch("https://api.cloudflare.com/client/v4/accounts/" + process.env.CLOUDFLARE_ACCOUNT_ID + "/workers/subdomain",
  { headers: { authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}` } }).then((x) => x.json());
const sub = r.result?.subdomain;
for (const path of ["/b/test-cafe", "/b/test-cafe/catalog"]) {
  const live = await fetch(`https://nextap-staging-staff.${sub}.workers.dev${path}`).then(async (x) => ({ status: x.status, html: await x.text() }), () => ({ status: 0, html: "" }));
  console.log(path, live.status, "name:", /Test Caf(é|&eacute;|&#233;)/.test(live.html), "cappuccino:", live.html.includes("Cappuccino"),
    "hours:", live.html.includes("11:00 PM"), "photos:", (live.html.match(/\/media\//g) ?? []).length);
}
