// Owns what each D1 statement of a run's request cost: lab-why.ts runs every statement through here, lab-entry.ts sends
// the sum back with the answer, and the drivers add it up (cost.mjs). A statement is named by its verb, first table, how
// many tables it joins and four characters of its text's hash, which tells two of one shape apart. No SQL text, values or ids.

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the bindings' own types are not needed to pass calls through
type Any = any;
/** Per statement: times run, D1's own ms, the Worker's ms, rows read, rows written. */
export type Spent = { reads: number; warm: number; rows: Map<string, number[]> };
export const nothingSpent = (): Spent => ({ reads: 0, warm: 0, rows: new Map() });

/** The most statements one answer names; the rest are added together as "other". */
const MAX_NAMED = 30;

const names = new Map<string, string>();
export function costLabel(sql: string): string {
  let name = names.get(sql);
  if (name) return name;
  let top = sql;
  for (let before = ""; before !== top;) { before = top; top = top.replace(/\([^()]*\)/g, " "); }
  const from = /\b(?:FROM|INTO|UPDATE)\s+(\w+)/i, table = (from.exec(top) ?? from.exec(sql))?.[1];
  const joins = top.match(/\bJOIN\b/gi)?.length ?? 0;
  let hash = 0x811c9dc5;
  for (let i = 0; i < sql.length; i += 1) hash = Math.imul(hash ^ sql.charCodeAt(i), 0x01000193) >>> 0;
  name = `${/^\s*(\w+)/.exec(sql)?.[1]?.toUpperCase() ?? "?"}${table ? ` ${table}` : ""}${joins ? `+${joins}` : ""} #${hash.toString(16).padStart(8, "0").slice(0, 4)}`;
  if (names.size < 2000) names.set(sql, name);
  return name;
}

function add(spent: Spent, label: string, values: number[]): void {
  const row = spent.rows.get(label);
  if (row) values.forEach((value, i) => { row[i]! += value; });
  else spent.rows.set(label, [...values]);
}
const ofMeta = (results: Any[]) => results.reduce((sum, one) => {
  const meta = one?.meta ?? {};
  return [sum[0]! + (meta.timings?.sql_duration_ms ?? meta.duration ?? 0), sum[1]! + (meta.rows_read ?? 0), sum[2]! + (meta.rows_written ?? 0)];
}, [0, 0, 0]);
/** Runs one call and counts it under `label`, also when it throws. `parts` picks the results that carry D1's meta. */
async function counted(spent: Spent, label: string, call: () => Any, parts: (result: Any) => Any[]): Promise<Any> {
  const from = Date.now();
  let result: Any, d1 = 0, read = 0, written = 0;
  try {
    result = await call();
    [d1, read, written] = ofMeta(parts(result)) as [number, number, number];
    return result;
  } finally { add(spent, label, [1, d1, Date.now() - from, read, written]); }
}

/** The order route's page read (domain/order-page-read.ts): ?4 is the publication the isolate holds, and it skipped the
 * menu when that is the live one the read answers with. */
function orderRead(spent: Spent, sql: string, values: unknown[], row: Any): void {
  if (!row || !sql.includes("AS publicationId") || !sql.includes("IS NOT ?4")) return;
  spent.reads += 1;
  if (values[3] != null && values[3] === row.publicationId) spent.warm += 1;
}

/** One statement's first, all, run or raw. first() answers no meta, so it runs as all() and gives what first() gives. */
export async function statementCost(spent: Spent, sql: string, values: unknown[], real: Any, op: string, args: unknown[]): Promise<Any> {
  const first = op === "first";
  const result = await counted(spent, costLabel(sql), () => first ? real.all() : real[op](...args), (one) => [one]);
  orderRead(spent, sql, values, result?.results?.[0]);
  if (!first) return result;
  const row = result.results[0], column = args[0] as string | undefined;
  if (row === undefined) return null;
  if (column === undefined) return row;
  if (row[column] === undefined) throw new Error("D1_COLUMN_NOTFOUND: Column not found");
  return row[column];
}
/** `values`: what each statement was bound with, for the page read an order sends in a batch with its phones. */
export async function batchCost(spent: Spent, sqls: string[], values: unknown[][], call: () => Any): Promise<Any> {
  const results = await counted(spent, `BATCH of ${sqls.length}, first ${costLabel(sqls[0] ?? "")}`, call, (all) => all);
  sqls.forEach((sql, i) => orderRead(spent, sql, values[i] ?? [], results[i]?.results?.[0]));
  return results;
}
export const execCost = (spent: Spent, sql: string, call: () => Any): Any =>
  counted(spent, `EXEC ${costLabel(sql)}`, call, (result) => [{ meta: { duration: result?.duration } }]);

/** Which of the app's doings a request is. A tap on an order says it in its body. */
export async function operationOf(request: Request): Promise<string> {
  const path = new URL(request.url).pathname;
  if (path.startsWith("/api/pager/")) {
    const part = path.split("/")[4];
    return part === undefined ? "order" : part === "live" ? "guest socket" : /^[a-z-]{1,20}$/.test(part) ? part : "other";
  }
  if (path.endsWith("/live")) return "staff socket";
  if (/\/(?:undo-)?stamp(?:-group)?$/.test(path)) return "stamp";
  if (/\/orders\/[0-9a-f-]{36}$/.test(path) && request.method === "POST") {
    const body = await request.clone().json().catch(() => null) as { action?: unknown; stamp?: unknown } | null;
    if (body?.action === "done") return body.stamp ? "confirm with stamp" : "confirm";
    return typeof body?.action === "string" && /^[a-z-]{1,20}$/.test(body.action) ? body.action : "tap";
  }
  const last = path.split("/").reverse().find((part) => /^[a-z-]{1,30}$/.test(part));
  return last ?? "other";
}

/** `operation;reads,warm;label|times|d1 ms|worker ms|read|written;...`, or "" when the request ran no statement. */
export function spentText(operation: string, spent: Spent): string {
  if (!spent.rows.size) return "";
  const all = [...spent.rows].sort((a, b) => b[1][1]! - a[1][1]! || b[1][2]! - a[1][2]!);
  const rest = nothingSpent();
  for (const [, values] of all.slice(MAX_NAMED)) add(rest, "other", values);
  const rows = [...all.slice(0, MAX_NAMED), ...rest.rows].map(([label, values]) => [label, ...values.map((value) => Math.round(value * 100) / 100)].join("|"));
  return [operation, `${spent.reads},${spent.warm}`, ...rows].join(";");
}
