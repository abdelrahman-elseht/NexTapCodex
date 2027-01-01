// Cloudflare's own usage meters for this copy (the GraphQL datasets the cost lab reads, their fields found by asking the
// schema) and an estimate of what a run costs on the Workers Paid plan.
import { account, api } from "./cloudflare.mjs";
import { PREFIX } from "./config.mjs";

const DATASETS = { workers: "workersInvocationsAdaptive", d1: "d1AnalyticsAdaptiveGroups", doRequests: "durableObjectsInvocationsAdaptiveGroups", doDuration: "durableObjectsPeriodicGroups" };

async function gql(query, variables = {}) {
  const { status, body } = await api("/graphql", { method: "POST", body: JSON.stringify({ query, variables }) });
  if (status !== 200 || body.errors?.length) throw new Error(`graphql ${status}: ${JSON.stringify(body.errors ?? "").slice(0, 300)}`);
  return body.data;
}
const unwrap = (type) => { while (type && !type.name) type = type.ofType; return type?.name; };
const deep = "type{name kind ofType{name kind ofType{name kind ofType{name kind}}}}";
const typeOf = async (name) => (await gql(`query($n:String!){__type(name:$n){fields{name args{name ${deep}} ${deep}} inputFields{name}}}`, { n: name })).__type;

/** An error's text without the account's id or any other id or name, to print. */
export const reason = (error) => String(error?.message ?? error).replaceAll(account() || "<account>", "<account>")
  .replace(/[0-9a-f]{32}|[0-9a-f-]{36}/gi, "<id>").replace(/\S+@\S+/g, "<name>").replace(/(account|script|database|namespace)(\s+name)?\s+["'][^"']*["']/gi, "$1 <name>").slice(0, 300);

/** Reads one dataset between two times: its rows (grouped by script, database or namespace) and the sums it offers. */
async function reader() {
  const queryType = (await gql("{__schema{queryType{name}}}")).__schema.queryType.name;
  const viewer = unwrap((await typeOf(queryType)).fields.find((f) => f.name === "viewer").type);
  const accounts = await typeOf(unwrap((await typeOf(viewer)).fields.find((f) => f.name === "accounts").type));
  return async (dataset) => {
    const field = accounts.fields.find((f) => f.name === dataset);
    const type = await typeOf(unwrap(field.type));
    const filterType = unwrap(field.args.find((a) => a.name === "filter").type);
    const filters = (await typeOf(filterType)).inputFields.map((f) => f.name);
    const sums = (await typeOf(unwrap(type.fields.find((f) => f.name === "sum").type))).fields.map((f) => f.name);
    const dims = (await typeOf(unwrap(type.fields.find((f) => f.name === "dimensions").type))).fields.map((f) => f.name);
    const dim = ["scriptName", "databaseId", "namespaceId"].find((d) => dims.includes(d));
    const time = ["datetime", "datetimeMinute", "datetimeFiveMinutes", "datetimeHour"].find((k) => filters.includes(`${k}_geq`));
    const hasCount = type.fields.some((f) => f.name === "count");
    const rows = async (from, to) => {
      const filter = { [`${time}_geq`]: from.toISOString(), [`${time}_leq`]: to.toISOString(),
        ...(filters.includes("date_geq") ? { date_geq: from.toISOString().slice(0, 10), date_leq: to.toISOString().slice(0, 10) } : {}) };
      return (await gql(`query($a:string!,$f:${filterType}){viewer{accounts(filter:{accountTag:$a}){x:${dataset}(limit:5000,filter:$f){${hasCount ? "count " : ""}sum{${sums.join(" ")}} ${dim ? `dimensions{${dim}}` : ""}}}}}`,
        { a: account(), f: filter })).viewer.accounts[0].x;
    };
    return { rows, sums, dim, hasCount };
  };
}

/** Sums of every dataset between two times, for this copy's scripts, database and object namespaces. */
export async function meters(from, to, ids) {
  const read = await reader();
  const out = {};
  for (const [key, dataset] of Object.entries(DATASETS)) {
    try {
      const { rows, dim, hasCount } = await read(dataset);
      const mine = (value) => String(value).startsWith(PREFIX) || ids.includes(value);
      const total = {};
      const found = await rows(from, to), ours = dim ? found.filter((r) => mine(r.dimensions[dim])) : [];
      if (!ours.length) throw new Error(`no rows for this copy (${found.length} rows in all${dim ? "" : ", and no script, database or namespace to tell them by"}); the meters may be late`);
      for (const row of ours) {
        if (hasCount) total.count = (total.count ?? 0) + row.count;
        for (const [name, value] of Object.entries(row.sum ?? {})) if (typeof value === "number") total[name] = (total[name] ?? 0) + value;
      }
      out[key] = total;
    } catch (error) { out[key] = { notRead: reason(error) }; }
  }
  return out;
}

/** The whole account's use over the last `days`, a week at a time, in cost()'s shape. A figure that could not be read is
 * left out (never taken as 0); why is in `notRead`. */
export async function accountUsage(days = 31) {
  const wanted = { workers: ["requests", "cpuTimeUs"], d1: ["rowsWritten"], doRequests: ["requests"], doDuration: ["activeTime", "rowsWritten"] };
  const now = Date.now(), week = 7 * 86_400_000, out = {}, notRead = [];
  let read;
  try { read = await reader(); } catch (error) { return { meters: {}, notRead: [`schema: ${reason(error)}`] }; }
  for (const [key, names] of Object.entries(wanted)) {
    try {
      const { rows, sums } = await read(DATASETS[key]);
      const total = Object.fromEntries(names.filter((name) => sums.includes(name)).map((name) => [name, 0]));
      for (const name of names) if (!sums.includes(name)) notRead.push(`${key}.${name}: not offered`);
      // an hour inside the retention, so the oldest week is not refused
      for (let from = now - days * 86_400_000 + 3_600_000; from < now; from += week) {
        const found = await rows(new Date(from), new Date(Math.min(now, from + week - 1000)));
        if (found.length >= 5000) throw new Error("more rows than one read holds");
        for (const row of found) for (const name of Object.keys(total)) total[name] += row.sum?.[name] ?? 0;
      }
      out[key] = total;
    } catch (error) { notRead.push(`${key}: ${reason(error)}`); }
  }
  return { meters: out, notRead };
}

/** US dollars at the Paid plan's overage prices, as if the month's included amounts were already used, next to what is included. */
const whyNot = (m, meter) => m[meter.startsWith("Worker") ? "workers" : meter.startsWith("D1") ? "d1" : meter === "Durable Object requests" ? "doRequests" : "doDuration"]?.notRead ?? "the figure is not offered";
export function cost(m) {
  const lines = [
    ["Worker requests", m.workers?.requests, 10e6, 0.30 / 1e6],
    ["Worker CPU ms", m.workers?.cpuTimeUs === undefined ? undefined : m.workers.cpuTimeUs / 1000, 30e6, 0.02 / 1e6],
    ["Durable Object requests", m.doRequests?.requests, 1e6, 0.15 / 1e6],
    ["Durable Object GB-s", m.doDuration?.activeTime === undefined ? undefined : m.doDuration.activeTime / 1e6 * 0.128, 400_000, 12.5 / 1e6],
    ["Durable Object rows read", m.doDuration?.rowsRead, 25e9, 0.001 / 1e6],
    ["Durable Object rows written", m.doDuration?.rowsWritten, 50e6, 1 / 1e6],
    ["D1 rows read", m.d1?.rowsRead, 25e9, 0.001 / 1e6],
    ["D1 rows written", m.d1?.rowsWritten, 50e6, 1 / 1e6],
  ].map(([meter, used, included, price]) => used === undefined ? { meter, used: "not read", why: whyNot(m, meter) } : { meter, used: Math.round(used), included, overageUsd: Math.round(used * price * 100) / 100 });
  return { lines, overageIfAllowanceUsedUsd: Math.round(lines.reduce((sum, line) => sum + (line.overageUsd ?? 0), 0) * 100) / 100 };
}
