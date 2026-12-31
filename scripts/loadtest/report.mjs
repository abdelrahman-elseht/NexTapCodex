// Writes a run's report as JSON and a short markdown summary. No secrets and no account address: only counts and times.
import { mkdir, writeFile, appendFile } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { reportDir } from "./config.mjs";

const p = (x) => x?.n ? `${x.p50} / ${x.p95} / ${x.p99} / ${x.max} (${x.n})` : "-";
const counts = (x) => Object.entries(x ?? {}).map(([k, v]) => `${k} ${v}`).join(", ") || "0";
const table = (head, rows) => `| ${head.join(" | ")} |\n|${head.map(() => "---").join("|")}|\n${rows.map((r) => `| ${r.join(" | ")} |`).join("\n")}\n`;

const q = (x) => x?.n ? `${x.p50} / ${x.p95} / ${x.max} (${x.n})` : "-";
function pagesSection(x) {
  const lists = [["never shown in New", x.missing], ["shown twice", x.duplicates], ["came back after Confirm", x.cameBack], ["wrong name, items or total", x.wrong],
    ["did not ring", x.ringNotTriggered], ["no notification", x.noNotification], ["cancel not shown", x.cancelNotShown], ["not confirmed by the page", x.notConfirmedByPage],
    ["not seen in Making", x.notSeenInMaking], ["not marked ready", x.notReady]];
  return ["## Real cashier pages",
    `${x.pages} pages (${x.devices.join(", ")}), ${x.orders} orders (${x.cancelled} cancelled by the guest), Late after ${x.lateMinutes} min, most open cards per page: ${x.mostOpenCards.join(", ")}. Confirm pressed again because the app let the first press go: ${x.confirmPressedAgain}.`,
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

export function markdown(r) {
  const limit = r.limit.step ? `**Limit reached at ${r.limit.step}**: ${r.limit.why}. Last step that passed: ${r.limit.lastPassedRate ?? "none"}/s.`
    : `No planned step reached the limit (last passed: ${r.limit.lastPassedRate ?? "none"}/s).`;
  const limited = r.phases.filter((x) => x.driverLimited).map((x) => x.name);
  const list = [["all", r.total], ...r.phases.map((x) => [x.name, x])];
  const out = [`# Load test (${r.profile}): ${r.orders} orders, ${r.cafes} cafes, ${r.minutes} min`, limit,
    r.aborted ? `**Aborted:** ${r.aborted}` : "", limited.length ? `**The driver was itself the bottleneck in: ${limited.join(", ")}.** Those figures are not the system's limit.` : "Driver: not the bottleneck in any phase.",
    "## Rates", table(["phase", "planned/s", "sent/s", "accepted/s", "attempts", "accepted", "429 by reason", "failures", "driver cpu %", "machine cpu %", "loop p99 ms"],
      r.phases.map((x) => [x.name, x.plannedRate, x.achievedRate, x.acceptedRate, x.attempts, x.accepted, counts(x.limited429), counts(x.failures), x.driver.cpuPercent, x.driver.machineCpuPercent, x.driver.loopLagP99Ms])),
    "## Cashier: ms, p50 / p95 / p99 / max (count)", table(["phase", "server 202", "tap → screen", "after 202 → screen", "tap → push", "after 202 → push"],
      list.map(([name, x]) => [name, p(x.server202Ms), p(x.screenMs.fromTap), p(x.screenMs.after202), p(x.pushMs.fromTap), p(x.pushMs.after202)])),
    "## Screens that had to reconnect first (4001) against the rest", table(["phase", "screen, no reconnect", "screen, after reconnect", "push, same orders, no reconnect", "push, same orders, reconnect"],
      list.map(([name, x]) => [name, p(x.screenMs.withoutReconnect.fromTap), p(x.screenMs.after4001Reconnect.fromTap), p(x.pushMs.screenNeededNoReconnect.fromTap), p(x.pushMs.screenNeededReconnect.fromTap)])),
    "## Late at the cashier screen", table(["phase", "> 2 s", "> 5 s", "> 10 s", "> 30 s"], list.map(([name, x]) => [name, x.screenLater.over2s, x.screenLater.over5s, x.screenLater.over10s, x.screenLater.over30s])),
    "## Taps back and forth", table(["phase", "confirm → guest", "ready → guest", "guest cancel → screen", "guest cancel → cancel push", "cancelled / not heard on screen"],
      list.map(([name, x]) => [name, p(x.confirmToGuestMs), p(x.readyToGuestMs), p(x.cancelToScreenMs), p(x.cancelToPushMs), `${x.cancels.cancelled} / ${x.cancels.screenNotTold}`])),
    "## Correctness", table(["phase", "missing screen", "missing push", "duplicate screen", "duplicate push", "wrong", "resent after reconnect", "confirmed", "not confirmed", "guest saw confirmed", "guest not told", "stamps given/asked", "other problems"],
      list.map(([name, x]) => [name, x.missingScreen, x.missingPush, x.duplicateScreen, x.duplicatePush, x.wrong, x.resentAfterReconnect, x.confirmed, x.notConfirmed, x.guestSawConfirmed, x.guestNotTold, `${x.stamps.given}/${x.stamps.asked}`, counts(x.problems)]))];
  if (r.hot) out.push("## Hot cafe against the others", table(["who", "attempts", "accepted", "429", "failures", "tap → screen", "missing screen"],
    Object.entries(r.hot).map(([name, x]) => [name, x.attempts, x.accepted, counts(x.limited429), counts(x.failures), p(x.screenMs.fromTap), x.missingScreen])));
  if (r.badCount) out.push(`## Missing, duplicated or wrong: ${r.badCount} (first ${r.bad.length}; times in ms after sending)`, ["```", ...r.bad.map((b) => JSON.stringify(b)), "```"].join("\n"));
  out.push("## Connections", `\`\`\`\n${JSON.stringify(r.stats)}\n\`\`\``);
  if (r.usage) out.push("## Cloudflare usage (their meters)", table(["meter", "used", "included a month", "USD if the allowance were already used"],
    r.usage.cost.lines.map((l) => [l.meter, l.used, l.included ?? "-", l.overageUsd ?? "-"])), `Total beyond the plan's $5 if every allowance were already used: $${r.usage.cost.overageIfAllowanceUsedUsd}.`,
    r.usage.cost.lines.filter((l) => l.why).map((l) => `- ${l.meter} not read: ${l.why}`).join("\n"));
  if (r.pages) out.push(...pagesSection(r.pages));
  else out.push("", "Not measured by this run: the real cashier pages in a browser (card on screen, ring, Late badge).");
  return `${out.filter((line) => line !== "").join("\n\n")}\n`;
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
