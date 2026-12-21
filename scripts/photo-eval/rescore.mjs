// Offline re-scoring of traced photo-eval runs (owner idea 2026-12-21: "60% among 6 options with the rest at 10-15% says more than 60% between 2"):
// replays each photo's walk from the trace (TRACE=1 output of eval.mjs: every d1 question with its ranked options) under other gate rules, with no model
// call, and prints how many photos each rule would place on its own and how many of those are wrong, per run. A rule is a candidate only with 0 wrong
// in every run; the held-out runs (HOLDOUT, the last third by default) check it was not fitted to the others.
// What it measures: the tree walk alone (levels "pick" and "pick:<group>"), the step every automatic placement needs first. The later rounds
// (elimination, second opinion, same-dish) are not replayed, so its counts are a floor for what the live run would place.
// Usage: node scripts/photo-eval/rescore.mjs <key.json> <run.json> [<run.json> ...]   (HOLDOUT=n: how many of the last runs to hold out)
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const [keyFile, ...runFiles] = process.argv.slice(2);
if (!keyFile || !runFiles.length) { console.error("usage: rescore.mjs <key.json> <run.json> [...]"); process.exit(1); }
const key = JSON.parse(readFileSync(keyFile, "utf8"));
const slug = (section, name) => `${section.toLowerCase().replace(/[^a-z]+/g, "-")}-${name.toLowerCase().replace(/[^a-z]+/g, "-")}`;
const nameOf = new Map(Object.entries(key.sections).flatMap(([section, names]) => names.map((name) => [slug(section, name), name])));
const runs = runFiles.map((file) => ({ file, data: JSON.parse(readFileSync(file, "utf8")) })).filter((run) => Array.isArray(run.data.trace));
if (!runs.length) { console.error("no run holds a trace (run eval.mjs with TRACE=1)"); process.exit(1); }
const holdout = Math.max(1, Number(process.env.HOLDOUT ?? Math.ceil(runs.length / 3)));

/** A level's answer: options sorted by confidence, and the question's option count when the trace has it. */
const parse = (answer) => ({ n: answer.n ?? null, ranked: answer.top.map((entry) => { const at = entry.lastIndexOf("="); return { id: entry.slice(0, at), p: Number(entry.slice(at + 1)) }; }) });

/** Each photo's walk in one run: the "pick" answer and the latest answer to each "pick:<group>" question. */
function walks(run) {
  const byFile = new Map();
  for (const call of run.data.trace) {
    if (!call.file || call.file === "text") continue;
    const levels = byFile.get(call.file) ?? new Map();
    for (const answer of call.answers) if (answer.q === "pick" || answer.q.startsWith("pick:")) levels.set(answer.q, parse(answer));
    byFile.set(call.file, levels);
  }
  return byFile;
}

/** The rules tried. Every rule sees the level's ranked options; `sibling` marks a level inside a group (the product gates those harder). */
const fixed = (top, lead) => ({ ranked }) => ranked[0] && ranked[0].p >= top && ranked[0].p - (ranked[1]?.p ?? 0) >= lead;
const current = (level, sibling) => (sibling ? fixed(0.9, 0.3) : fixed(0.85, 0.2))(level);
const ratio = (floor, times) => ({ ranked }) => ranked[0] && ranked[0].p >= floor && ranked[0].p >= times * Math.max(ranked[1]?.p ?? 0, 0.01);
/** The top's share of what the listed options hold (confidences are not calibrated and need not add up to 1), against chance (1/n). */
const share = (floor, overChance) => ({ ranked, n }) => {
  const sum = ranked.reduce((total, entry) => total + entry.p, 0) || 1;
  const top = (ranked[0]?.p ?? 0) / sum;
  const chance = 1 / (n ?? Math.max(ranked.length, 2));
  return Boolean(ranked[0]) && ranked[0].p >= floor && top >= Math.min(0.95, overChance * chance) && ranked[0].p >= 2 * (ranked[1]?.p ?? 0);
};
const rules = [["current 0.85/0.2, groups 0.9/0.3", current]];
for (const floor of [0.4, 0.5, 0.6, 0.7, 0.8]) for (const times of [2, 3, 4, 6, 10]) rules.push([`floor ${floor}, top >= ${times}x runner-up`, (level) => ratio(floor, times)(level)]);
for (const floor of [0.4, 0.5, 0.6, 0.7]) for (const over of [2, 3, 4]) rules.push([`floor ${floor}, share >= ${over}x chance, 2x runner-up`, (level) => share(floor, over)(level)]);
// The product's rule and the owner's 2026-12-21 proposals, each with today's fixed gates as well (the product keeps them).
const either = (...tests) => (level, sibling) => current(level, sibling) || tests.some((test) => test(level));
const top = ({ ranked }) => ranked[0]?.p ?? 0;
const runnerUp = ({ ranked }) => Math.max(ranked[1]?.p ?? 0, 0.01);
/** The product since the held-out run: "can't tell which" is never the runner-up (photo-tree.ts SIBLING_GATE.notRivals), for the fixed gate too. */
const real = (level) => ({ ...level, ranked: [level.ranked[0], ...level.ranked.slice(1).filter((entry) => entry.id !== "cannot_tell")].filter(Boolean) });
const named = [
  ["(a2) product now: (a), can't tell is no runner-up", (level, sibling) => { const own = sibling ? real(level) : level; return current(own, sibling) || (top(own) >= 0.7 && top(own) >= 3 * runnerUp(own) && own.ranked[0].id !== "none"); }],
  ["(a) 7ad3b2d: fixed, or 0.7 AND 3x", either((level) => top(level) >= 0.7 && top(level) >= 3 * runnerUp(level))],
  ["(b) owner: fixed, or 0.7, or 4x", either((level) => top(level) >= 0.7, (level) => top(level) >= 4 * runnerUp(level))],
  ["(c) fea642e: fixed, or 0.7 AND 2x, or 0.4 AND 4x", either((level) => top(level) >= 0.7 && top(level) >= 2 * runnerUp(level), (level) => top(level) >= 0.4 && top(level) >= 4 * runnerUp(level))],
];
// the same relative rules, keeping today's harder gate inside groups
for (const [name, rule] of rules.slice(1)) rules.push([`${name}; groups as today`, (level, sibling) => sibling ? current(level, true) : rule(level, false)]);

rules.splice(1, 0, ...named);

/** One run under one rule: the photos the walk alone would place, and how many of them are wrong (decoys placed count as wrong). */
function score(run, rule) {
  let right = 0, wrong = 0;
  const wrongFiles = [];
  for (const [file, levels] of walks(run)) {
    const expected = key.photos[file];
    if (!expected) continue;
    let level = levels.get("pick"), sibling = false, item = null;
    while (level) {
      if (!rule(level, sibling)) { item = null; break; }
      const top = level.ranked[0].id;
      if (top.startsWith("item:")) { item = top.slice(5); break; }
      if (!top.startsWith("group:")) { item = null; break; }
      level = levels.get(`pick:${top.slice(6)}`);
      sibling = true;
    }
    if (!item) continue;
    const ok = expected.quality !== "decoy" && (expected.accept ?? [expected.item]).includes(nameOf.get(item));
    if (ok) right++; else { wrong++; wrongFiles.push(`${file}->${nameOf.get(item) ?? item}`); }
  }
  return { right, wrong, wrongFiles };
}

const fit = runs.slice(0, Math.max(1, runs.length - holdout)), held = runs.slice(Math.max(1, runs.length - holdout));
// Each run's trace, fingerprinted: equal fingerprints mean d1 gave the very same walk answers (the same groups and photos), so a held-out run is not new evidence.
for (const run of runs) {
  const levels = [...walks(run)].map(([file, map]) => [file, [...map].map(([q, level]) => [q, level.ranked.map((entry) => `${entry.id}=${entry.p}`)])]);
  console.log(`${run.file.split("/").pop()}: ${run.data.trace.length} d1 calls, ${levels.length} photos walked, walk answers ${createHash("sha256").update(JSON.stringify(levels)).digest("hex").slice(0, 12)}`);
}
console.log(`${runs.length} traced runs: fitting on ${fit.length}, holding out ${held.length} (${held.map((run) => run.file.split("/").pop()).join(", ")})`);
const results = rules.map(([name, rule]) => {
  const all = runs.map((run) => score(run, rule));
  const fitted = all.slice(0, fit.length), out = all.slice(fit.length);
  return { name, fitWrong: fitted.reduce((total, entry) => total + entry.wrong, 0), fitRight: fitted.reduce((total, entry) => total + entry.right, 0) / fitted.length,
    heldWrong: out.reduce((total, entry) => total + entry.wrong, 0), heldRight: out.length ? out.reduce((total, entry) => total + entry.right, 0) / out.length : 0, all };
});
const safe = results.filter((entry) => entry.fitWrong === 0).sort((a, b) => b.fitRight - a.fitRight);
const show = (entry) => `${entry.name.padEnd(58)} fit: ${entry.fitRight.toFixed(1)} right/run, ${entry.fitWrong} wrong | held out: ${entry.heldRight.toFixed(1)} right/run, ${entry.heldWrong} WRONG | per run ${entry.all.map((run) => `${run.right}/${run.wrong}`).join(" ")}`;
console.log("\nToday's rule:\n" + show(results[0]));
console.log("\nRules with 0 wrong on the fitted runs, most placed first:");
for (const entry of safe.slice(0, 12)) console.log(show(entry));
for (const entry of safe.slice(0, 3)) if (entry.heldWrong) console.log(`  ${entry.name}: wrong on held-out runs: ${entry.all.slice(fit.length).flatMap((run) => run.wrongFiles).join(", ")}`);
console.log("\nThe product's rule and the owner's proposals (0 wrong in every run, held-out included, is the bar):");
for (const entry of results.filter((result) => result.name.startsWith("("))) {
  console.log(show(entry));
  const wrong = [...new Set(entry.all.flatMap((run) => run.wrongFiles))];
  if (wrong.length) console.log(`  WRONG: ${wrong.join(", ")}`);
}
const unsafe = results.filter((entry) => entry.fitWrong > 0).sort((a, b) => b.fitRight - a.fitRight).slice(0, 3);
console.log("\nMost placed among rules with wrong answers (for reference):");
for (const entry of unsafe) console.log(`${show(entry)}  wrong: ${entry.all.flatMap((run) => run.wrongFiles).slice(0, 6).join(", ")}`);
