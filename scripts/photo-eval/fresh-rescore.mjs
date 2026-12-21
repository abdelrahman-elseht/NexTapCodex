// Rescores saved flat-mode runs of fresh.mjs under other placement rules. No model call, no cost.
// Usage: [PAIRS=<traits-desc.json>] node scripts/photo-eval/fresh-rescore.mjs <run.json>...   (tune a rule on the fair run, then read it on the held-out run)
// PAIRS: a TRAITS_STORE file from a DESC=1 run; GLM's look-alike pairs are then used in code only (never sent to d1) by the look-alike rule below.
// Prints, per run: (1) why each exact photo was not placed at the default rule (bar 0.85, lead 0.3) and which item pairs were confused;
// (2) placed / WRONG for each rule below, for exact and loose photos (decoys counted in WRONG when placed); (3) how often the right item was in look 1's top 5 and top 8.
import { readFileSync } from "node:fs";

const ok = (row, name) => row.accept.includes(name);
const pairFile = process.env.PAIRS;
const PAIRS = new Set(pairFile ? Object.values(JSON.parse(readFileSync(pairFile, "utf8"))).flatMap((entry) => (entry.pairs ?? []).flatMap((pair) => [`${pair.a}|${pair.b}`, `${pair.b}|${pair.a}`])) : []);
const conf = (ranked, i) => ranked?.[i]?.confidence ?? 0;
const id = (ranked, i) => ranked?.[i]?.optionId;
const usable = (row) => !row.error && row.look1 && row.look2;
const held = (row) => row.fit < 0.5 || row.listed < 0.3 || id(row.look2, 0) === "none" && conf(row.look2, 0) >= 0.5;

// The default rule (fresh.mjs decide): both looks agree, section and listed answers are yes, look 2's top clears the bar and leads the next option.
const base = (row, bar = 0.85, lead = 0.3) => !held(row) && id(row.look1, 0) === id(row.look2, 0) && id(row.look2, 0) !== "none" && row.fit >= 0.8 && row.listed >= 0.7
  && conf(row.look2, 0) >= bar && conf(row.look2, 0) - conf(row.look2, 1) >= lead ? id(row.look2, 0) : null;

// The same gate with its numbers as arguments; hold=false drops the section and listed answers (the photo was uploaded into a known category), keeping
// look 2's "none" as the only rejection.
const gate = (row, { bar = 0.85, lead = 0.3, look1 = 0, hold = true } = {}) => {
  if (id(row.look2, 0) === "none" && conf(row.look2, 0) >= 0.5) return null;
  if (hold && (held(row) || row.fit < 0.8 || row.listed < 0.7)) return null;
  return id(row.look1, 0) === id(row.look2, 0) && id(row.look2, 0) !== "none" && conf(row.look1, 0) >= look1 && conf(row.look2, 0) >= bar && conf(row.look2, 0) - conf(row.look2, 1) >= lead ? id(row.look2, 0) : null;
};
// A known look-alike (GLM's pair list, PAIRS) among either look's runners-up for the top pick.
const rivalIsLookalike = (row) => { const topPick = id(row.look2, 0); return [id(row.look1, 1), id(row.look1, 2), id(row.look2, 1), id(row.look2, 2)].some((other) => other && PAIRS.has(`${topPick}|${other}`)); };
const RULES = {
  "default (0.85 / 0.3)": (row) => base(row),
  "bar 0.80 / 0.3": (row) => base(row, 0.8, 0.3),
  // dynamic bar: looser when neither look saw a rival at all (runner-up under 0.05 in both), strict otherwise
  "dynamic: 0.70 when no rival seen, else 0.85": (row) => conf(row.look1, 1) < 0.05 && conf(row.look2, 1) < 0.05 ? base(row, 0.7, 0.2) : base(row),
  // agreement strength: both looks agree and both are fairly sure, instead of look 2 alone being very sure
  "both looks 0.75 or more, lead 0.3": (row) => !held(row) && id(row.look1, 0) === id(row.look2, 0) && id(row.look2, 0) !== "none" && row.fit >= 0.8 && row.listed >= 0.7
    && conf(row.look1, 0) >= 0.75 && conf(row.look2, 0) >= 0.75 && conf(row.look2, 0) - conf(row.look2, 1) >= 0.3 ? id(row.look2, 0) : null,
  "no section/listed hold, default bar": (row) => gate(row, { hold: false }),
  "no hold, both looks 0.75": (row) => gate(row, { hold: false, bar: 0.75, look1: 0.75 }),
  "no hold, both looks 0.80": (row) => gate(row, { hold: false, bar: 0.8, look1: 0.8 }),
  "both looks 0.80": (row) => gate(row, { bar: 0.8, look1: 0.8 }),
  "both looks 0.75, look 1 0.85 when the list has 20+ items": (row) => gate(row, { bar: 0.75, look1: (row.listSize ?? 0) >= 20 ? 0.85 : 0.75 }),
  ...(PAIRS.size ? {
    "look-alike aware: strict (both 0.85) if a GLM look-alike is a runner-up, else both 0.75": (row) => rivalIsLookalike(row) ? gate(row, { look1: 0.85 }) : gate(row, { bar: 0.75, look1: 0.75 }),
    "same, with no section/listed hold": (row) => rivalIsLookalike(row) ? gate(row, { look1: 0.85, hold: false }) : gate(row, { bar: 0.75, look1: 0.75, hold: false }),
  } : {}),
  // no agreement needed: look 2 alone at the default bar (shows what the agreement check buys)
  "look 2 alone, no agreement": (row) => !held(row) && id(row.look2, 0) !== "none" && row.fit >= 0.8 && row.listed >= 0.7 && conf(row.look2, 0) >= 0.85 && conf(row.look2, 0) - conf(row.look2, 1) >= 0.3 ? id(row.look2, 0) : null,
};

// Batch rule, on top of the default: photos of one category are one upload. A photo whose top item was already placed by a surer photo of the same batch
// goes to its second item when that item is still free, the two together hold 0.9 or more, and the second has 0.3 or more. It assumes one photo per item,
// which the fair set breaks on purpose (several photos of some items), so its WRONG count is the risk.
function batchRule(rows) {
  const placed = new Map(), out = new Map();
  for (const row of rows) { const got = base(row); if (got) { out.set(row.file, got); if (!placed.has(`${row.section}|${got}`) || placed.get(`${row.section}|${got}`) < conf(row.look2, 0)) placed.set(`${row.section}|${got}`, conf(row.look2, 0)); } }
  for (const row of rows) {
    if (out.has(row.file) || held(row)) continue;
    const [a, b] = [id(row.look2, 0), id(row.look2, 1)];
    if (a && b && b !== "none" && placed.has(`${row.section}|${a}`) && !placed.has(`${row.section}|${b}`) && conf(row.look2, 0) + conf(row.look2, 1) >= 0.9 && conf(row.look2, 1) >= 0.3) out.set(row.file, b);
  }
  return out;
}

for (const file of process.argv.slice(2)) {
  const run = JSON.parse(readFileSync(file, "utf8"));
  const listSize = Object.values(run.rows.reduce((acc, row) => { (acc[row.section] ??= new Set()); for (const r of [...(row.look1 ?? []), ...(row.look2 ?? [])]) if (r.optionId !== "none") acc[row.section].add(r.optionId); return acc; }, {}));
  const sizeOf = Object.fromEntries(Object.keys(run.rows.reduce((acc, row) => ({ ...acc, [row.section]: 1 }), {})).map((section, index) => [section, listSize[index]?.size ?? 0]));
  // list size: the items seen in the section's answers (a lower bound when look 1 keeps only its top 7 or 10)
  const rows = run.rows.filter((row) => row.mode === undefined || row.mode === "flat" || row.mode === "flatdesc").map((row) => ({ ...row, listSize: sizeOf[row.section] }));
  console.log(`\n######## ${file} (model ${run.model ?? "d1"}, mode ${run.mode ?? "flat"}${run.merge ? ", merged" : ""}, seed ${run.seed})`);
  const exact = rows.filter((row) => row.quality === "exact" && usable(row));

  // (1) why exact photos were not placed at the default rule
  const groups = {}, pairs = {};
  for (const row of exact) {
    if (base(row)) continue;
    const top2 = id(row.look2, 0), top1 = id(row.look1, 0);
    let why;
    if (held(row) || row.fit < 0.8 || row.listed < 0.7) why = "held by the section or listed answer";
    else if (ok(row, top2) && top1 !== top2) why = "right first in look 2, but look 1 picked another item";
    else if (ok(row, top2) && conf(row.look2, 0) < 0.85) why = "right first, under the bar";
    else if (ok(row, top2)) why = "right first, failed only the 0.3 lead";
    else if (row.look2.some((r) => ok(row, r.optionId))) why = "right item in the top 5, not first";
    else why = "right item not in the top 5";
    (groups[why] ??= []).push(row.file);
    if (!ok(row, top2) && top2) { const key = `${row.item} -> ${top2}`; pairs[key] = (pairs[key] ?? 0) + 1; }
    else if (ok(row, top2) && id(row.look2, 1) && id(row.look2, 1) !== "none") { const key = `${row.item} vs ${id(row.look2, 1)} (runner-up)`; pairs[key] = (pairs[key] ?? 0) + 1; }
  }
  console.log(`exact photos: ${exact.length}, placed at the default rule: ${exact.filter((row) => base(row)).length}`);
  for (const [why, files] of Object.entries(groups)) console.log(`  ${why}: ${files.length} (${files.join(" ")})`);
  console.log(`  pairs: ${Object.entries(pairs).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} x${n}`).join("; ")}`);

  // (2) rules
  const scored = rows.filter((row) => usable(row) && row.quality !== "near");
  const tally = (pick) => { const t = { exact: 0, loose: 0, wrong: 0 }; for (const row of scored) { const got = pick(row); if (!got) continue; if (row.quality === "decoy" || !ok(row, got)) t.wrong++; else t[row.quality === "loose" ? "loose" : "exact"]++; } return t; };
  console.log(`rules (exact placed / loose placed / WRONG)${PAIRS.size ? `, ${PAIRS.size / 2} GLM look-alike pairs loaded` : ""}:`);
  for (const [name, rule] of Object.entries(RULES)) { const t = tally(rule); const wrongFiles = scored.filter((row) => { const got = rule(row); return got && (row.quality === "decoy" || !ok(row, got)); }).map((row) => row.file); console.log(`  ${name.padEnd(46)} ${t.exact} / ${t.loose} / WRONG ${t.wrong}${wrongFiles.length ? ` (${wrongFiles.join(" ")})` : ""}`); }
  const batch = batchRule(scored); const bt = tally((row) => batch.get(row.file) ?? null);
  console.log(`  ${"default + batch (one photo per item)".padEnd(46)} ${bt.exact} / ${bt.loose} / WRONG ${bt.wrong}`);

  // (3) top-list reach
  const nonDecoy = rows.filter((row) => usable(row) && row.quality !== "decoy");
  const inTop = (n) => nonDecoy.filter((row) => row.look1.slice(0, n).some((r) => ok(row, r.optionId))).length;
  console.log(`right item in look 1: first ${inTop(1)}, top 5 ${inTop(5)}, top 7 ${inTop(7)}, top 8 ${inTop(8)} of ${nonDecoy.length} (runs before 2026-12-21 18:30 keep look 1's top 7, later ones top 10)`);
}
