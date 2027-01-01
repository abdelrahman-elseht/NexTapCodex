// The hosted load test (.github/workflows/loadtest.yml), in the three parts its jobs run:
//   setup   the cost guard, clears leftovers, makes and seeds the nextap-loadtest* copy and agrees the start time
//   drive   one test machine's share of the load (LT_DRIVER of LT_DRIVERS)
//   report  puts the drivers' results together, reads Cloudflare's meters and writes the report
// Cleanup is a job of its own (cleanup.mjs), so it runs also when any of these fails or is cancelled. Without an argument
// it does all three with one driver. LT_PROFILE: full (500 cafes) or small (6 cafes, 2 orders a second, 1 minute).
import { appendFile, readFile } from "node:fs/promises";
import { hostedState, setupHosted } from "./setup.mjs";
import { cleanup } from "./cleanup.mjs";
import { drive } from "./driver.mjs";
import { guard } from "./guard.mjs";
import { cost, meters } from "./meters.mjs";
import { merge, readParts } from "./merge.mjs";
import { writeReport } from "./report.mjs";
import { api, account, hide, log, scrub } from "./cloudflare.mjs";
import { PREFIX, settings, stateFile } from "./config.mjs";

const part = process.argv[2] ?? "all";
const s = settings(undefined, part === "all" ? { ...process.env, LT_DRIVERS: "1" } : process.env);
let sub;

async function setup() {
  log(`profile ${s.profile}: ${s.cafes} cafes, ${s.drivers} driver(s)`);
  // before anything is made or any order sent
  await guard(s);
  // [loadtest-usage]: only that check, to prove the meters can be read; nothing is made
  if (process.env.LT_ONLY_USAGE === "1") { log("usage check only: nothing made, nothing sent"); return null; }
  await cleanup();
  const state = await setupHosted(s);
  sub = state.sub;
  return state;
}
async function report(from) {
  const merged = await merge(await readParts(), s);
  await writeReport(merged);   // kept even if reading the meters fails
  log(`waiting ${s.meterWaitS} s for the usage meters`);
  await new Promise((r) => setTimeout(r, s.meterWaitS * 1000));
  try {
    hide(account());
    const namespaces = (await api(`/accounts/${account()}/workers/durable_objects/namespaces?per_page=1000`)).body.result ?? [];
    const databases = (await api(`/accounts/${account()}/d1/database?per_page=100&name=${PREFIX}`)).body.result ?? [];
    const used = await meters(from, new Date(), [...namespaces.filter((n) => n.script?.startsWith(PREFIX)).map((n) => n.id), ...databases.map((d) => d.uuid)]);
    merged.usage = { meters: used, cost: cost(used) };
    for (const line of merged.usage.cost.lines) if (line.why) log(`meter not read: ${line.meter}: ${line.why}`);
  } catch (error) { log("meters not read:", String(error.message).slice(0, 300)); }
  console.log(scrub(await writeReport(merged)));
  if (merged.invalid.length) process.exitCode = 1;
}

try {
  if (part === "setup") {
    const state = await setup();
    // the job's only output: when every driver starts. Nothing secret.
    if (state && process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `start_at=${Date.now() + s.startInS * 1000}\n`);
  } else if (part === "drive") {
    const state = await hostedState(s);
    sub = state.sub;
    await drive(state, s);
  } else if (part === "report") {
    // the meters from well before the agreed start, so the seed is in them
    await report(new Date((s.startAt || Date.now() - 60 * 60_000) - 30 * 60_000));
  } else {
    const from = new Date(Date.now() - 60_000), state = await setup();
    if (state) { await drive(state, s); await report(from); }
  }
} catch (error) {
  // the message may quote an address: never the subdomain
  const state = JSON.parse(await readFile(stateFile, "utf8").catch(() => "{}"));
  console.error(scrub(String(error.stack ?? error)).replaceAll(state.sub ?? sub ?? "\u0000", "<sub>"));
  process.exitCode = 1;
}
if (part === "drive") process.exit();
