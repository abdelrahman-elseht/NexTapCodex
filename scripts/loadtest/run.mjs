// The hosted load test (.github/workflows/loadtest.yml): clears leftovers, makes and seeds the nextap-loadtest* copy,
// drives it, reads Cloudflare's meters and writes the report. Cleanup is its own workflow step (cleanup.mjs), so it runs
// also when this fails or times out. LT_PROFILE: full (500 cafes) or small (3 cafes, 1 order a second, 2 minutes).
import { readFile } from "node:fs/promises";
import { setupHosted } from "./setup.mjs";
import { cleanup } from "./cleanup.mjs";
import { drive } from "./driver.mjs";
import { guard } from "./guard.mjs";
import { cost, meters } from "./meters.mjs";
import { writeReport } from "./report.mjs";
import { api, account, log, scrub } from "./cloudflare.mjs";
import { PREFIX, settings, stateFile } from "./config.mjs";

const s = settings();
log(`profile ${s.profile}: ${s.cafes} cafes`);
// before anything is made or any order sent
await guard(s);
// [loadtest-usage]: only that check, to prove the meters can be read; nothing is made
if (process.env.LT_ONLY_USAGE === "1") { log("usage check only: nothing made, nothing sent"); process.exit(0); }
await cleanup();
const from = new Date();
try {
  const state = await setupHosted(s);
  const report = await drive(state, s);
  report.seed = state.seed;
  await writeReport(report);   // kept even if reading the meters fails
  log(`waiting ${s.meterWaitS} s for the usage meters`);
  await new Promise((r) => setTimeout(r, s.meterWaitS * 1000));
  try {
    const namespaces = (await api(`/accounts/${account()}/workers/durable_objects/namespaces?per_page=1000`)).body.result ?? [];
    const databases = (await api(`/accounts/${account()}/d1/database?per_page=100&name=${PREFIX}`)).body.result ?? [];
    const used = await meters(new Date(from.getTime() - 60_000), new Date(), [...namespaces.filter((n) => n.script?.startsWith(PREFIX)).map((n) => n.id), ...databases.map((d) => d.uuid)]);
    report.usage = { meters: used, cost: cost(used) };
    for (const line of report.usage.cost.lines) if (line.why) log(`meter not read: ${line.meter}: ${line.why}`);
  } catch (error) { log("meters not read:", String(error.message).slice(0, 300)); }
  console.log(scrub(await writeReport(report)));
} catch (error) {
  // the message may quote an address: never the subdomain
  const state = JSON.parse(await readFile(stateFile, "utf8").catch(() => "{}"));
  console.error(scrub(String(error.stack ?? error)).replaceAll(state.sub ?? "\u0000", "<sub>"));
  process.exitCode = 1;
}
