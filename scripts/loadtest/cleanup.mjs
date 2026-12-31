// Deletes every nextap-loadtest* resource on the account, then lists what is left (exit 1 if anything is). Run before a
// setup and after every run, also a failed one. Needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { account, api, hide, log } from "./cloudflare.mjs";
import { guardName, PREFIX } from "./config.mjs";

async function list() {
  const at = `/accounts/${account()}`;
  const read = async (path) => {
    const answer = await api(path);
    if (answer.status !== 200) throw new Error(`loadtest cleanup: could not list ${path.split("/")[3]} (${answer.status})`);
    return answer.body.result;
  };
  const ours = (name) => name === PREFIX || name?.startsWith(`${PREFIX}-`);
  return {
    workers: (await read(`${at}/workers/scripts`)).map((one) => one.id).filter(ours),
    d1: (await read(`${at}/d1/database?per_page=100&name=${PREFIX}`)).filter((one) => ours(one.name)).map((one) => ({ name: one.name, id: one.uuid })),
  };
}

export async function cleanup() {
  if (!account() || !process.env.CLOUDFLARE_API_TOKEN) throw new Error("CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are needed");
  hide(account());
  const at = `/accounts/${account()}`, found = await list();
  // the owner Worker first: it binds the staff Worker's order book
  const order = [...found.workers].sort((a, b) => Number(b.endsWith("-owner")) - Number(a.endsWith("-owner")));
  for (const name of order) log("delete worker", guardName(name), String((await api(`${at}/workers/scripts/${name}?force=true`, { method: "DELETE" })).status));
  for (const db of found.d1) log("delete database", guardName(db.name), String((await api(`${at}/d1/database/${db.id}`, { method: "DELETE" })).status));
  const left = await list();
  log("left on the account:", JSON.stringify({ workers: left.workers, d1: left.d1.map((one) => one.name) }));
  return left.workers.length + left.d1.length;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await cleanup() ? 1 : 0;
