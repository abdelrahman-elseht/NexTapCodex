// One-off probe for setting up staging: prints names and yes/no only, never a secret or an id.
const token = process.env.CLOUDFLARE_API_TOKEN, account = process.env.CLOUDFLARE_ACCOUNT_ID;
const api = async (path) => {
  const r = await fetch(`https://api.cloudflare.com/client/v4${path}`, { headers: { authorization: `Bearer ${token}` } });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok && j.success !== false, status: r.status, result: j.result, errors: (j.errors ?? []).map((e) => `${e.code} ${e.message}`) };
};
const show = (label, res, pick) => console.log(label, res.ok ? JSON.stringify(pick(res.result)) : `FAIL ${res.status} ${res.errors.join("; ")}`);
show("workers:", await api(`/accounts/${account}/workers/scripts`), (r) => r.map((s) => s.id));
show("d1:", await api(`/accounts/${account}/d1/database?per_page=100`), (r) => r.map((d) => d.name));
show("kv:", await api(`/accounts/${account}/storage/kv/namespaces?per_page=100`), (r) => r.map((d) => d.title));
show("r2:", await api(`/accounts/${account}/r2/buckets`), (r) => (r.buckets ?? []).map((b) => b.name));
show("zones:", await api(`/zones?account.id=${account}`), (r) => r.map((z) => `${z.name}:${z.status}:${z.plan?.name}`));
show("subdomain:", await api(`/accounts/${account}/workers/subdomain`), (r) => r.subdomain);
show("access org:", await api(`/accounts/${account}/access/organizations`), (r) => ({ auth_domain: r?.auth_domain, name: r?.name }));
show("access apps:", await api(`/accounts/${account}/access/apps`), (r) => r.map((a) => `${a.name}:${a.domain}`));
show("zt account:", await api(`/accounts/${account}/gateway`), (r) => ({ gateway_tag: !!r?.gateway_tag }));
show("token verify:", await api(`/accounts/${account}/tokens/verify`), (r) => r.status);
show("token perms list:", await api(`/accounts/${account}/tokens?per_page=50`), (r) => r.map((t) => t.name));
show("email sending:", await api(`/accounts/${account}/email/sending/subdomains`), (r) => r);
show("ae datasets via sql:", { ok: true, result: null }, () => "skip");
