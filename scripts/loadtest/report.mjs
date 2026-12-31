// Writes a run's report as JSON and a short markdown summary. No secrets and no account address: only counts and times.
import { mkdir, writeFile, appendFile } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { partsDir, reportDir } from "./config.mjs";
import { scrub } from "./cloudflare.mjs";

const p = (x) => x?.n ? `${x.p50} / ${x.p95} / ${x.p99} / ${x.max} (${x.n})` : "-";
const counts = (x) => Object.entries(x ?? {}).map(([k, v]) => `${k} ${v}`).join(", ") || "0";
const table = (head, rows) => `| ${head.join(" | ")} |\n|${head.map(() => "---").join("|")}|\n${rows.map((r) => `| ${r.join(" | ")} |`).join("\n")}\n`;

const q = (x) => x?.n ? `${x.p50} / ${x.p95} / ${x.max} (${x.n})` : "-";
function pagesSection(x) {
  const lists = [["never any sign on the page", x.missing], ["no card although New was open", x.noCardWithNewOpen], ["shown twice", x.duplicates], ["came back after Confirm", x.cameBack], ["wrong name, items or total", x.wrong],
    ["did not ring", x.ringNotTriggered], ["no notification", x.noNotification], ["cancel not shown", x.cancelNotShown], ["not confirmed by the page", x.notConfirmedByPage],
    ["not seen in Making", x.notSeenInMaking], ["not marked ready", x.notReady]];
  return ["## Real cashier pages",
    `${x.pages} pages (${x.devices.join(", ")}), ${x.orders} orders (${x.cancelled} cancelled by the guest), Late after ${x.lateMinutes} min, most open cards per page: ${x.mostOpenCards.join(", ")}. Confirm pressed again because the app let the first press go: ${x.confirmPressedAgain}. Orders that arrived while New was not the open tab (their card counts as late or absent only because of that, so card-in-New leaves them out): ${x.newNotOpen}.`,
    table(["on the page, by order", "count", "ids (first 20)"], lists.map(([name, list]) => [name, list.length, list.slice(0, 20).map((v) => typeof v === "string" ? v : JSON.stringify(v)).join(" ") || "-"])),
    "### Timings by device: ms, p50 / p95 / max (count)", table(["what", ...Object.keys(x.timingsMs)],
      Object.keys(x.timingsMs.all).map((name) => [name, ...Object.values(x.timingsMs).map((of) => q(of[name]))])),
    "### Responsiveness by open cards: ms, p50 / p95 / max (count)", table(["device", "open cards", "long tasks", "Confirm → painted", "tab switch → painted"],
      x.responsiveness.map((v) => [v.device, v.openCards, q(v.longTaskMs), q(v.confirmToPaintMs), q(v.tabSwitchToPaintMs)])),
    x.backgroundTab.length ? "### Desktop tab in the background while orders came, then shown again" : "",
    x.backgroundTab.length ? table(["order", "pushes to this page", "card shown", "while hidden", "ms after the tab was shown", "ms after the order", "red screen"],
      x.backgroundTab.map((v) => [v.id, v.pushesToThisPage ? "yes" : "none", v.cardShown ? "yes" : "NEVER (30 s watched)", v.cardWhileHidden ? "yes" : "no", v.cardMsAfterTabShown ?? "-", v.cardMsAfterOrder ?? "-", v.redScreen ? "yes" : "no"])) : "",
    "### Late badge: ms after the guest sent the order", table(["order", "page", "kind", "reached the page", "badge in New", "badge on the red screen", "New counts from", "red screen counts from"],
      x.late.map((v) => [v.id, v.page, v.kind, v.arrivedAfterOrderMs ?? "-", v.badgeInNewAfterOrderMs ?? "never", v.badgeOnRingAfterOrderMs ?? "never", v.newCountsFrom ?? "-", v.ringCountsFrom ?? "-"])),
    x.errors.length ? `### Page errors and failed presses\n\n\`\`\`\n${x.errors.map((e) => JSON.stringify(e)).join("\n")}\n\`\`\`` : "",
    x.screenshots.length ? `Screenshots at the busiest moment (in the report folder): ${x.screenshots.join(", ")}.` : ""];
}

const cell = (text) => String(text).replace(/[|`<>]/g, "/");
const whySection = (r) => [
  "## 5xx by text and phase (top 15)", r.why.errors.length
    ? table(["count", "phase", "on", "text"], r.why.errors.slice(0, 15).map((x) => [x.n, x.phase, x.op, cell(x.text)]))
      + (r.why.errors.length > 15 ? `\n${r.why.errors.length - 15} more in report.json.` : "")
    : "No 5xx.",
  "## Every 10 s", "Times are from the phase's start. Orders are counted where they were sent, other 5xx (confirm, ready, status, cancel, socket) when they happened. Answer time is the order's, any status, in ms.",
  table(["phase", "from s", "orders sent", "accepted", "order 5xx", "other 5xx", "usual ms", "p95 ms"],
    r.why.timeline.map((x) => [x.phase, x.from, x.sent, x.accepted, x.order5xx, x.other5xx, x.p50 ?? "-", x.p95 ?? "-"]))];

const costSection = (r) => [
  "## D1 cost by statement (top 20 by D1's own time)", "Of the run's own requests and taps, as their answers said it (lab-cost.ts). Not counted: work after the answer (waitUntil), the order book object outside taps, and real cashier pages. Share is of all D1 time in the group.",
  ...(r.d1 ?? []).flatMap((g) => [
    `### ${g.group}: ${g.d1Ms} ms in D1, ${g.statements} statements. Order reads that skipped the menu: ${g.warmReads} of ${g.orderReads}${g.orderReads ? ` (${Math.round(g.warmReads / g.orderReads * 1000) / 10}%)` : ""}`,
    table(["on", "statement", "D1 ms", "share %", "count", "mean D1 ms", "mean Worker ms", "rows read", "rows written"],
      g.top.map((x) => [x.op, cell(x.label), x.d1Ms, x.share, x.count, x.meanD1Ms, x.meanWorkerMs, x.read, x.written]))])];

const arrivedSection = (r, list) => [
  "## How orders reached the screen: ms from the guest's tap, p50 / p95 / p99 / max (count)",
  "By ring: over a connection open at the tap. By catch-up: on a connection opened after it, sent as the screen connected or asked for with `want`.",
  table(["phase", "by ring", "by catch-up", "of those asked for", "of those after a routine 4001 sign-in"],
    list.map(([name, x]) => [name, p(x.arrived.ring), p(x.arrived.catchUp), x.arrived.asked, x.arrived.after4001])),
  `Saved by catch-up: ${r.total.arrived.catchUp.n} order(s) reached a screen only after it connected again, ${(r.total.arrived.catchUp.n) - r.total.arrived.after4001} of them after something other than a routine sign-in.`];

const LOST_SHOWN = 40;
const lostSection = (r) => ["## Missing at a connected screen, by phase", r.lost.length ? "The connection is the screen's at the moment the guest sent the order." : "None.",
  ...[...new Set(r.lost.map((x) => x.phase))].map((phase) => {
    const of = r.lost.filter((x) => x.phase === phase);
    return [`### ${phase}: ${of.length}${of.length > LOST_SHOWN ? ` (first ${LOST_SHOWN}; all in report.json)` : ""}`,
      table(["cafe", "order", "connection"], of.slice(0, LOST_SHOWN).map((x) => [x.cafe, x.id, cell(x.line)]))].join("\n\n");
  })];

const verdictOf = (x) => `${x.verdict}${x.why ? `: ${x.why}` : ""}${x.note ? ` (${x.note})` : ""}`;
const machinesSection = (r) => ["## Test machines: connections", "Per driver and phase. \"Never connected\" is the test machine's network; an error or a silence after connecting is the system's and is under failures.",
  table(["phase", "driver", "sent/s", "most open", "requests never connected", "sockets never connected", "codes", "sockets refused", "reconnects", "guests over the socket cap", "stale retries", "cpu %", "machine cpu %", "loop p99 ms"],
    r.machines.map((x) => [x.phase, x.driver, x.sendRate, x.maxOpen, `${x.requestsNet}/${x.requests}`, `${x.socketNet}/${x.socketOpens}`, counts(x.connectFailures), x.socketRefused, x.reconnects, x.guestOverCap, x.staleRetries, x.cpuPercent, x.machineCpuPercent, x.loopLagP99Ms])),
  `Clocks: ${r.clocks.map((c) => `driver ${c.driver} offset ${c.offsetMs} ms, late ${c.lateStartS} s`).join("; ") || "-"}.`];

export function markdown(r) {
  const limit = r.limit.step ? `**Limit reached at ${r.limit.step}**: ${r.limit.why}. Last step that passed: ${r.limit.lastPassedRate ?? "none"}/s.`
    : `No judged step reached the limit (last passed: ${r.limit.lastPassedRate ?? "none"}/s).`;
  const limited = r.phases.filter((x) => x.driverLimited).map((x) => x.name);
  const list = [["all", r.total], ...r.phases.map((x) => [x.name, x])];
  const out = [`# Load test (${r.profile}): ${r.orders} orders, ${r.cafes} cafes, ${r.drivers} driver(s), ${r.minutes} min`,
    r.invalid.length ? `**NOT A VALID RESULT.** ${r.invalid.join("; ")}.` : "",
    ...r.cutShort.map((x) => `**Not a full result for ${x.phase} only**: cut short (over 20% failed) by driver(s) ${x.by.join(", ")} of ${r.drivers}. This does not make the other phases invalid.`),
    ...r.notStarted.map((x) => `**${x.phase} not started** by driver(s) ${x.by.join(", ")} of ${r.drivers}: a lower step had failed.`), limit,
    r.inconclusive.length ? `**INCONCLUSIVE: TEST MACHINE NETWORK in: ${r.inconclusive.join(", ")}.** Those phases say nothing about the system, neither passed nor limit; their figures are shown as measured.` : "",
    limited.length ? `**A driver was itself the bottleneck (CPU, event loop or send schedule) in: ${limited.join(", ")}.** Those figures are not the system's limit.` : "Drivers: CPU and event loop kept up in every phase.",
    "## Verdicts", table(["phase", "verdict"], r.phases.map((x) => [x.name, verdictOf(x)])),
    "## Rates", table(["phase", "planned/s", "sent/s", "accepted/s", "attempts", "accepted", "(a) never got a connection", "(b) errors and timeouts", "(c) 429 by reason", "worst driver cpu %", "worst machine cpu %", "worst loop p99 ms"],
      r.phases.map((x) => [x.name, x.plannedRate, x.achievedRate, x.acceptedRate, x.attempts, x.accepted, counts(x.noConnection), counts(x.failures), counts(x.limited429), x.driver.cpuPercent, x.driver.machineCpuPercent, x.driver.loopLagP99Ms])),
    "## Cashier: ms, p50 / p95 / p99 / max (count)", table(["phase", "server 202", "tap → screen", "after 202 → screen", "tap → push", "after 202 → push"],
      list.map(([name, x]) => [name, p(x.server202Ms), p(x.screenMs.fromTap), p(x.screenMs.after202), p(x.pushMs.fromTap), p(x.pushMs.after202)])),
    ...arrivedSection(r, list), ...lostSection(r),
    "## Screens that had to reconnect first (4001) against the rest", table(["phase", "screen, no reconnect", "screen, after reconnect", "push, same orders, no reconnect", "push, same orders, reconnect"],
      list.map(([name, x]) => [name, p(x.screenMs.withoutReconnect.fromTap), p(x.screenMs.after4001Reconnect.fromTap), p(x.pushMs.screenNeededNoReconnect.fromTap), p(x.pushMs.screenNeededReconnect.fromTap)])),
    "## Late at the cashier screen", table(["phase", "> 2 s", "> 5 s", "> 10 s", "> 30 s"], list.map(([name, x]) => [name, x.screenLater.over2s, x.screenLater.over5s, x.screenLater.over10s, x.screenLater.over30s])),
    "## Taps back and forth", table(["phase", "confirm → guest", "ready → guest", "guest cancel → screen", "guest cancel → cancel push", "cancelled / not heard on screen"],
      list.map(([name, x]) => [name, p(x.confirmToGuestMs), p(x.readyToGuestMs), p(x.cancelToScreenMs), p(x.cancelToPushMs), `${x.cancels.cancelled} / ${x.cancels.screenNotTold}`])),
    "## Correctness", table(["phase", "missing, screen connected", "missing, screen could not reconnect", "missing push", "duplicate screen", "duplicate push", "wrong", "resent after reconnect", "confirmed", "not confirmed", "guest saw confirmed", "guest not told", "stamps given/asked", "other problems"],
      list.map(([name, x]) => [name, x.missingScreen, x.missingScreenOffline, x.missingPush, x.duplicateScreen, x.duplicatePush, x.wrong, x.resentAfterReconnect, x.confirmed, x.notConfirmed, x.guestSawConfirmed, x.guestNotTold, `${x.stamps.given}/${x.stamps.asked}`, counts(x.problems)]))];
  if (r.hot) out.push("## Hot cafe against the others", table(["who", "attempts", "accepted", "429", "failures", "tap → screen", "missing screen"],
    Object.entries(r.hot).map(([name, x]) => [name, x.attempts, x.accepted, counts(x.limited429), counts(x.failures), p(x.screenMs.fromTap), x.missingScreen])));
  if (r.badCount) out.push(`## Missing, duplicated or wrong: ${r.badCount} (first ${r.bad.length}; times in ms after sending)`, ["```", ...r.bad.map((b) => JSON.stringify(b)), "```"].join("\n"));
  out.push(...costSection(r), ...whySection(r), ...machinesSection(r), "## Connections", `\`\`\`\n${JSON.stringify(r.stats)}\n\`\`\``);
  if (r.usage) out.push("## Cloudflare usage (their meters)", table(["meter", "used", "included a month", "USD if the allowance were already used"],
    r.usage.cost.lines.map((l) => [l.meter, l.used, l.included ?? "-", l.overageUsd ?? "-"])), `Total beyond the plan's $5 if every allowance were already used: $${r.usage.cost.overageIfAllowanceUsedUsd}.`,
    r.usage.cost.lines.filter((l) => l.why).map((l) => `- ${l.meter} not read: ${l.why}`).join("\n"));
  if (r.pages) out.push(...pagesSection(r.pages));
  else out.push("", "Not measured by this run: the real cashier pages in a browser (card on screen, ring, Late badge).");
  return `${out.filter((line) => line !== "").join("\n\n")}\n`;
}

/** One driver's result file, for merge.mjs. It may be an artifact anyone can read: hidden values are taken out. */
export async function writePart(part) {
  await mkdir(partsDir, { recursive: true });
  await writeFile(join(partsDir, `driver-${part.driver}.json.gz`), gzipSync(scrub(JSON.stringify(part))));
}

/** orders.jsonl next to the report (gzipped for the full run): one raw line per order. */
export async function writeOrders(lines, gzip) {
  await mkdir(reportDir, { recursive: true });
  const text = lines.map((line) => JSON.stringify(line)).join("\n") + "\n";
  await writeFile(join(reportDir, gzip ? "orders.jsonl.gz" : "orders.jsonl"), gzip ? gzipSync(text) : text);
}

export async function writeReport(report) {
  await mkdir(reportDir, { recursive: true });
  const md = markdown(report);
  await writeFile(join(reportDir, "report.json"), JSON.stringify(report, null, 1));
  await writeFile(join(reportDir, "report.md"), md);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, md);
  return md;
}
