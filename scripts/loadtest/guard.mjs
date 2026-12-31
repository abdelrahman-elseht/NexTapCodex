// The hosted run's cost guard, before anything is made or any order sent: reads the account's own use of the last 31 days,
// estimates what this run adds, and stops if that would cost more than LT_MAX_EXTRA_USD beyond the $5 plan's included
// amounts at list prices. A meter that cannot be read stops the run too (LT_ALLOW_UNKNOWN_USAGE=1 goes on). The small run
// only prints: its own cost is near zero. Prints totals only, no names.
import { accountUsage, cost } from "./meters.mjs";
import { account, hide, log, scrub } from "./cloudflare.mjs";
import { SHARDS } from "./shards.mjs";

/** Orders and seconds the planned phases would send, pages' own checks included. */
export function plannedLoad(s) {
  const flat = [...s.steps, ...s.recover];
  let orders = flat.reduce((sum, p) => sum + p.rate * p.seconds, 0), seconds = flat.reduce((sum, p) => sum + p.seconds, 0);
  if (s.jump) { const { from, to, ramp, hold } = s.jump; orders += (from + to) / 2 * ramp + to * hold; seconds += ramp + hold; }
  if (s.hot) { orders += (s.hot.base + s.hot.perMinute / 60) * s.hot.seconds; seconds += s.hot.seconds; }
  orders = Math.min(orders, s.maxOrders) + s.pages * (s.pageBurst + 1 + s.pageLateOrders) + s.pageDesktop * s.pageHiddenOrders * 2;
  seconds += (s.drivers > 1 ? s.startInS : s.warmupS) + s.drainS + (s.pages ? 900 : 0);
  return { orders: Math.ceil(orders), seconds };
}

/** Generous figures for one order (docs/REBUILD_EXECUTION_PLAN.md measured about 4.5 requests, 12.5 ms and 5 D1 rows),
 * the sink and the seed included; every object awake for the whole run. */
export function estimate(s) {
  const { orders, seconds } = plannedLoad(s);
  return { workers: { requests: orders * 10 + 5_000, cpuTimeUs: (orders * 40 + 120_000) * 1000 }, doRequests: { requests: orders * 15 + 5_000 },
    doDuration: { activeTime: (s.cafes + Math.max(SHARDS, s.drivers)) * seconds * 1e6, rowsWritten: orders * 15 + s.cafes * 20, rowsRead: orders * 50 },
    d1: { rowsWritten: orders * 15 + s.cafes * 100, rowsRead: orders * 200 } };
}

/** US dollars this run would add beyond the included amounts, meter by meter. */
export function extraCost(used, run) {
  const before = cost(used).lines, add = cost(run).lines;
  return before.map((line, i) => {
    const extra = add[i].used === "not read" ? 0 : add[i].used;
    if (line.used === "not read") return { meter: line.meter, used: "not read", run: extra };
    const price = PRICES[line.meter];
    return { meter: line.meter, used: line.used, run: extra, included: line.included,
      extraUsd: Math.max(0, line.used + extra - line.included) * price - Math.max(0, line.used - line.included) * price };
  });
}
const PRICES = { "Worker requests": 0.30 / 1e6, "Worker CPU ms": 0.02 / 1e6, "Durable Object requests": 0.15 / 1e6, "Durable Object GB-s": 12.5 / 1e6,
  "Durable Object rows read": 0.001 / 1e6, "Durable Object rows written": 1 / 1e6, "D1 rows read": 0.001 / 1e6, "D1 rows written": 1 / 1e6 };
// read only, not asked of the account: they cannot matter at this size
const NOT_ASKED = new Set(["Durable Object rows read", "D1 rows read"]);

export async function guard(s, read = accountUsage) {
  hide(account());
  const { meters, notRead } = await read(31);
  const lines = extraCost(meters, estimate(s)).filter((line) => !NOT_ASKED.has(line.meter));
  const total = lines.reduce((sum, line) => sum + (line.extraUsd ?? 0), 0);
  const plan = plannedLoad(s);
  log(`cost guard: about ${plan.orders} orders in ${Math.round(plan.seconds / 60)} min`);
  for (const line of lines) log(`  ${line.meter}: last 31 days ${line.used}, this run about ${line.run}, included ${line.included ?? "-"}, extra $${line.extraUsd?.toFixed(2) ?? "unknown"}`);
  log(`  this run would cost about $${total.toFixed(2)} beyond the included amounts (limit $${s.maxExtraUsd})`);
  const unknown = lines.filter((line) => line.used === "not read").map((line) => line.meter);
  if (unknown.length) log(`  not read: ${unknown.join(", ")}`);
  for (const why of notRead) log(`  why: ${scrub(why)}`);
  if (s.profile === "small") return { total, unknown };
  if (unknown.length && !s.allowUnknownUsage) throw new Error(`loadtest: stopped before sending anything: usage not read for ${unknown.join(", ")} (LT_ALLOW_UNKNOWN_USAGE=1 goes on anyway)`);
  if (total > s.maxExtraUsd) throw new Error(`loadtest: stopped before sending anything: about $${total.toFixed(2)} beyond the included amounts, over LT_MAX_EXTRA_USD=${s.maxExtraUsd}`);
  return { total, unknown };
}
