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

/** Sums of every dataset between two times, for this copy's scripts, database and object namespaces. */
export async function meters(from, to, ids) {
  const queryType = (await gql("{__schema{queryType{name}}}")).__schema.queryType.name;
  const viewer = unwrap((await typeOf(queryType)).fields.find((f) => f.name === "viewer").type);
  const accounts = await typeOf(unwrap((await typeOf(viewer)).fields.find((f) => f.name === "accounts").type));
  const out = {};
  for (const [key, dataset] of Object.entries(DATASETS)) {
    try {
      const field = accounts.fields.find((f) => f.name === dataset);
      const type = await typeOf(unwrap(field.type));
      const filterType = unwrap(field.args.find((a) => a.name === "filter").type);
      const filters = (await typeOf(filterType)).inputFields.map((f) => f.name);
      const sums = (await typeOf(unwrap(type.fields.find((f) => f.name === "sum").type))).fields.map((f) => f.name);
      const dims = (await typeOf(unwrap(type.fields.find((f) => f.name === "dimensions").type))).fields.map((f) => f.name);
      const dim = ["scriptName", "databaseId", "namespaceId"].find((d) => dims.includes(d));
      const time = ["datetime", "datetimeMinute", "datetimeFiveMinutes", "datetimeHour"].find((k) => filters.includes(`${k}_geq`));
      const filter = { [`${time}_geq`]: from.toISOString(), [`${time}_leq`]: to.toISOString(),
        ...(filters.includes("date_geq") ? { date_geq: from.toISOString().slice(0, 10), date_leq: to.toISOString().slice(0, 10) } : {}) };
      const hasCount = type.fields.some((f) => f.name === "count");
      const rows = (await gql(`query($a:string!,$f:${filterType}){viewer{accounts(filter:{accountTag:$a}){x:${dataset}(limit:5000,filter:$f){${hasCount ? "count " : ""}sum{${sums.join(" ")}} dimensions{${dim}}}}}}`,
        { a: account(), f: filter })).viewer.accounts[0].x;
      const mine = (value) => String(value).startsWith(PREFIX) || ids.includes(value);
      const total = {};
      for (const row of rows.filter((r) => mine(r.dimensions[dim]))) {
        if (hasCount) total.count = (total.count ?? 0) + row.count;
        for (const [name, value] of Object.entries(row.sum ?? {})) if (typeof value === "number") total[name] = (total[name] ?? 0) + value;
      }
      out[key] = total;
    } catch (error) { out[key] = { notRead: String(error.message).slice(0, 200) }; }
  }
  return out;
}

/** US dollars at the Paid plan's overage prices, as if the month's included amounts were already used, next to what is included. */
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
  ].map(([meter, used, included, price]) => used === undefined ? { meter, used: "not read" } : { meter, used: Math.round(used), included, overageUsd: Math.round(used * price * 100) / 100 });
  return { lines, overageIfAllowanceUsedUsd: Math.round(lines.reduce((sum, line) => sum + (line.overageUsd ?? 0), 0) * 100) / 100 };
}
