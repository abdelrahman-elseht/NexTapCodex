// Ownership: turns the 3G/weak-CPU review results (PERF_OUT/<profile>/*.json) into summary.md and rows.tsv: load metrics
// per profile, every measured interaction worst first with the control run beside it, animations seen and never seen,
// and controls never tapped. Usage: node tests/perf-3g/report.mjs perf-out
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const dir = resolve(process.argv[2] || "perf-out");
const read = (p) => (existsSync(resolve(dir, p)) ? JSON.parse(readFileSync(resolve(dir, p), "utf8")) : null);
const weak = read("weak/rows.json") || [];
const control = read("control/rows.json") || [];
const recRows = read("weak-rec/rows.json") || [];
const byName = (list) => new Map(list.map((r) => [r.name, r]));
const ctl = byName(control);
const rec = byName(recRows);
const median = (xs) => { const v = xs.filter((x) => typeof x === "number").sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; };
const kb = (b) => (typeof b === "number" ? `${(b / 1024).toFixed(1)} kB` : "");
const ms = (x) => (typeof x === "number" ? `${x}` : "");

function severity(r) {
  if (r.error || r.notFound) return 0.5;
  const felt = { "feels stuck": 4, "noticeable delay": 3, "slight delay": 1.5, "no visible change": 1, instant: 0 }[r.felt] ?? 0;
  const smooth = { stutters: 2, "some dropped frames": 1 }[r.smooth] ?? 0;
  return felt + smooth + Math.min(2, (r.longestTaskMs || 0) / 500) + (r.clsUnexpected > 0.05 ? 1 : 0);
}

const lines = [];
const out = (s = "") => lines.push(s);
out("# Customer page on slow 3G and a weak CPU: results");
out();
// One line for every measured step of the weak journey, first, so a cut summary still carries it
const feltCount = (rows) => ["instant", "slight delay", "noticeable delay", "feels stuck"].map((f) => `${f} ${rows.filter((r) => r.felt === f).length}`).join(", ");
const timed = weak.filter((r) => typeof r.responseMs === "number").map((r) => r.responseMs).sort((a, b) => a - b);
if (weak.length) out(`Weak steps (${weak.length}): ${feltCount(weak)}; taps only: ${feltCount(weak.filter((r) => r.kind === "tap"))}; median response ${timed.length ? timed[Math.floor(timed.length / 2)] : "n/a"} ms.`);
out();
const passes = ["weak", "mid", "control"].flatMap((n) => [n, `${n}-twins`, `${n}-noavif`]);
for (const name of passes) {
  const loads = read(`${name}/loads.json`);
  if (!loads) continue;
  out(`## Loads: ${loads.label}`);
  out();
  out("| Visit | LCP ms | FCP ms | CLS | TBT ms | Longest task ms | Intro done (wall) ms | Catalog cards ready ms | Transferred | Requests | Saved copy | SW controls |");
  out("|---|---|---|---|---|---|---|---|---|---|---|---|");
  for (const l of loads.loads.filter((x) => x.bytes)) out(`| ${l.label} | ${ms(l.lcp)} | ${ms(l.fcp)} | ${l.cls} | ${ms(l.tbt)} | ${ms(l.longestTask)} | ${ms(l.introDoneWallMs)} | ${ms(l.ready?.catalogCards)} | ${kb(l.bytes.total)} | ${l.bytes.count} | ${l.savedCopy ?? ""} | ${l.swControlled ?? ""} |`);
  const cold = loads.loads.filter((x) => /^cold visit \d/.test(x.label));
  out();
  const introEnd = (l) => (l.intro || []).find((x) => x.v === "off")?.t;
  out(`Intro ends (page clock), median cold: ${median(cold.map(introEnd).filter(Boolean))} ms; catalog cards ready: ${median(cold.map((l) => l.ready?.catalogCards).filter(Boolean))} ms.`);
  out(`Median cold: LCP ${median(cold.map((l) => l.lcp))} ms, FCP ${median(cold.map((l) => l.fcp))} ms, TBT ${median(cold.map((l) => l.tbt))} ms, CLS ${median(cold.map((l) => l.cls))}, ${kb(median(cold.map((l) => l.bytes.total)))}.`);
  const count = (list, key) => `${list.filter((x) => x[key]).length}/${list.length}`;
  const repeat = loads.loads.filter((x) => /^repeat visit \d/.test(x.label));
  out(`Saved copy (data-saved-copy) / service worker controlling the page: cold ${count(cold, "savedCopy")} / ${count(cold, "swControlled")}, repeat ${count(repeat, "savedCopy")} / ${count(repeat, "swControlled")}.`);
  const photoLine = (l) => ["avif", "webp"].map((e) => `${e} ${l.bytes.images?.[e]?.count ?? 0} files ${kb(l.bytes.images?.[e]?.bytes ?? 0)}`).join(", ");
  for (const l of loads.loads.filter((x) => x.bytes && /^(cold|repeat) visit \d/.test(x.label))) out(`- Photos requested, ${l.label}: ${photoLine(l)}.`);
  const wireLine = (w) => `avif ${w.avif.count} files ${kb(w.avif.bytes)}, webp ${w.webp.count} files ${kb(w.webp.bytes)}, all ${kb(w.total)}${w.swPhotos?.count ? `; service worker saved ${w.swPhotos.count} photos ${kb(w.swPhotos.bytes)} from ${ms(w.swPhotos.firstAtMs)} to ${ms(w.swPhotos.lastAtMs)} ms` : ""}${w.avif.paths.length ? ` (avif: ${[...new Set(w.avif.paths)].slice(0, 8).join(", ")})` : ""}`;
  for (const l of loads.loads.filter((x) => x.wire)) out(`- On the wire (page and service worker), ${l.label}: ${wireLine(l.wire)}.`);
  const journeyNet = read(`${name}/network.json`);
  if (journeyNet?.images) out(`- Photos requested, whole journey: ${photoLine({ bytes: journeyNet })}.`);
  const first = loads.loads.find((x) => x.firstTaps);
  if (first) for (const t of first.firstTaps) out(`- ${t.name}: response ${t.responseMs} ms (${t.felt}), settled ${t.settleMs} ms, long tasks ${t.longTaskMs} ms, lazy queue hits ${t.lazyQueueHits}.`);
  const c1 = cold[0];
  if (c1) {
    out(`- Largest files (cold 1): ${c1.bytes.largest.slice(0, 8).map((f) => `${f.path.split("/").pop()} ${kb(f.bytes)}${f.br ? " br" : ""}`).join(", ")}`);
    out(`- Longest frames (cold 1): ${(c1.loafTop || []).map((f) => `${f.d} ms at ${f.at} (${f.scripts.map((s) => `${s.src}:${s.fn || s.inv}`).join(", ")})`).join("; ")}`);
    out(`- LCP element: ${c1.lcpElement}; intro states ${JSON.stringify(c1.intro)}`);
    // The intro's own clock (html[data-intro]): "Intro done (wall)" above waits for the load event (every file) first.
    const off = (c1.intro || []).find((x) => x.v === "off"), run = (c1.intro || []).find((x) => x.v === "run");
    if (off) out(`- Intro (cold 1, page clock): starts ${ms(run?.t)} ms, ends ${ms(off.t)} ms; the wall column above is the later of that and the load event.`);
    if (c1.fileTimeline) out(`- File order (cold 1, asked -> arrived s, priority): ${c1.fileTimeline.map(([f, b, a, d, p]) => `${f} ${kb(b)} ${(a / 1000).toFixed(1)}->${(d / 1000).toFixed(1)} ${p || ""}`).join(", ")}`);
    if (c1.photoTimeline) out(`- Photo order (cold 1; LCP ${ms(c1.lcp)}, intro done ${ms(c1.introDoneWallMs)}, catalog ready ${ms(c1.ready?.catalogCards)}): ${c1.photoTimeline.map(([f, b, at]) => `${f} ${kb(b)} @${(at / 1000).toFixed(1)}s`).join(", ")}`);
  }
  out();
}

const notReady = weak.filter((r) => r.photosNotReady);
out("## Photos still loading while on the screen (weak profile; owner rule: none when a category or item window opens)");
out();
out(notReady.length ? notReady.map((r) => `- ${r.n} ${r.name}: ${r.photosNotReady} photo(s), up to ${r.photosNotReadyMs} ms (${(r.photosNotReadyFiles || []).join(", ")})`).join("\n") : "- None.");
out();

out("## Every interaction, worst first (weak profile; control = same step without throttling)");
out();
out("| # | Area | Step | Feels | Response ms (control) | Settles ms | Dropped frames | Worst frame gap ms | Long tasks (total ms, longest) | CLS | Network | Screenshot | Video s |");
out("|---|---|---|---|---|---|---|---|---|---|---|---|---|");
const tsv = [["n", "area", "step", "felt", "smooth", "responseMs", "controlResponseMs", "eventMs", "visualMs", "inputLagMs", "settleMs", "dropped", "expectedFrames", "worstFrameGapMs", "longTasks", "longTaskMs", "longestTaskMs", "cls", "clsUnexpected", "bytes", "requests", "lazyQueueHits", "leftPage", "opened", "shot", "videoAtSec", "topFrameScripts", "animations", "error"].join("\t")];
for (const r of weak.slice().sort((a, b) => severity(b) - severity(a) || (b.responseMs || 0) - (a.responseMs || 0))) {
  const c = ctl.get(r.name) || {};
  const v = rec.get(r.name);
  const feels = r.notFound ? `not found: ${r.notFound}` : r.error ? `error: ${r.error}` : [r.felt, r.smooth !== "n/a" ? r.smooth : ""].filter(Boolean).join(", ");
  const lt = r.longTasks ? `${r.longTasks} (${r.longTaskMs}, ${r.longestTaskMs})` : "0";
  out(`| ${r.n} | ${r.area} | ${r.name} | ${feels} | ${ms(r.responseMs)} (${ms(c.responseMs)}) | ${ms(r.settleMs)} | ${r.expectedFrames ? `${r.dropped}/${r.expectedFrames}` : ""} | ${ms(r.worstFrameGapMs)} | ${lt} | ${r.clsUnexpected ?? ""} | ${r.requests ? `${r.requests} req, ${kb(r.bytes)}` : ""} | ${r.shot || ""} | ${v ? v.videoAtSec : ""} |`);
  const scripts = (r.loaf || []).map((f) => `${f.d}ms:${f.scripts.map((s) => `${s.src}:${s.fn || s.inv}`).join("+")}`).join(" | ");
  tsv.push([r.n, r.area, r.name, r.felt ?? r.notFound ?? "", r.smooth ?? "", r.responseMs, c.responseMs, r.eventMs, r.visualMs, r.inputLagMs, r.settleMs, r.dropped, r.expectedFrames, r.worstFrameGapMs, r.longTasks, r.longTaskMs, r.longestTaskMs, r.cls, r.clsUnexpected, r.bytes, r.requests, r.lazyQueueHits, (r.leftPage || []).join(" "), (r.opened || []).join(" "), r.shot, v ? v.videoAtSec : "", scripts, Object.keys(r.animations || {}).join(", "), r.error || ""].map((x) => String(x ?? "").replace(/[\t\n]/g, " ")).join("\t"));
}
out();
const coverage = read("weak/coverage.json");
if (coverage) {
  const seenNames = new Set(Object.keys(coverage.seen).map((k) => k.split(" @ ")[0]));
  out("## Animations");
  out();
  out(`Keyframes defined: ${coverage.defined.length}. Seen running: ${coverage.defined.filter((n) => seenNames.has(n)).length}. Never seen: ${coverage.defined.filter((n) => !seenNames.has(n)).join(", ") || "none"}.`);
  out();
  out("| Animation or transition @ element | Times seen |");
  out("|---|---|");
  for (const [k, n] of Object.entries(coverage.seen).sort((a, b) => b[1] - a[1]).slice(0, 120)) out(`| ${k.replace(/\|/g, "/")} | ${n} |`);
  out();
}
const inv = read("weak/inventory.json");
if (inv) {
  const untouched = inv.filter((c) => !c.touched && !c.hidden);
  const small = inv.filter((c) => c.smallTarget && !c.hidden);
  out("## Controls");
  out();
  out(`Controls found: ${inv.length} (${inv.filter((c) => !c.hidden).length} visible at the end). Never touched: ${untouched.length}. Smaller than 44x44 px: ${small.length}.`);
  out();
  for (const c of untouched.slice(0, 80)) out(`- not touched: ${c.page} ${c.el} "${c.label}" ${c.size}${c.disabled ? " (disabled)" : ""}${c.inDialog ? " (inside a window)" : ""}`);
  for (const c of small.slice(0, 60)) out(`- small target: ${c.page} ${c.el} "${c.label}" ${c.size}`);
}
writeFileSync(resolve(dir, "summary.md"), lines.join("\n"));
writeFileSync(resolve(dir, "rows.tsv"), tsv.join("\n"));
console.log(lines.slice(0, 60).join("\n"));
