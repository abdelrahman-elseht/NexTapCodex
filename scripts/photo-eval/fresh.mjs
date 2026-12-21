// Fresh-design photo eval (design doc "NexTap photo matching: a fresh design", option C): two decision-model looks per photo and a gate in code.
// It does not use the production matcher (no name-word groups, no GLM, no description, no elimination round). It changes nothing in the Worker.
//   Look 1, one call: "is this from this section?", "which item?" over ALL the section's items (shuffled), "is it one of these items?".
//   Look 2, one call: "which item?" over look 1's top 5 plus "none of these", in a different order.
//   Gate (code): auto only when look 1 and look 2 pick the same item, the section and listed answers are yes, and look 2 clears the bar; else suggested
//   (look 2's top 3) or none. Several bars are printed from the same answers, so one run shows the trade-off without new calls.
// Usage: ./fresh.sh <photos-dir> <key.json> <out.json>   SEED=<text> sets the option order (run twice with two seeds). Never prints headers or keys.
import { readFileSync, writeFileSync } from "node:fs";
import { openRouterDecisionModel } from "SRC/bot/openrouter";

const [photosDir, keyFile, outFile] = [process.env.PHOTOS, process.env.KEY, process.env.OUT];
const seed = process.env.SEED ?? "a";
const key = JSON.parse(readFileSync(keyFile, "utf8"));
const costs = [];
const errors = {};
const meter = { record: (entry) => { costs.push(entry.costUsd ?? 0); if (entry.error) { const kind = String(entry.error).replace(/\d{4,}/g, "#").slice(0, 60); errors[kind] = (errors[kind] ?? 0) + 1; } } };
const env = { OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY ?? "proxy-injected", AI_MODELS_ENABLED: "true" };
// FAKE=1: no model call and no cost; seeded random answers, only to check the script runs end to end.
// A model that answered 429 or failed is asked again up to 3 times, 2, 4 and 8 seconds apart (a busy provider, not an answer). Every try is on the meter.
function withRetry(model) { return { classify: async (input) => { for (let attempt = 0; ; attempt += 1) { try { return await model.classify(input); } catch (error) { if (attempt >= 3) throw error; await new Promise((resolve) => setTimeout(resolve, 2000 * 2 ** attempt)); } } } }; }
const d1 = process.env.FAKE ? { classify: async (input) => { meter.record({ costUsd: 0 }); return input.questions.map((q) => { const r = shuffled(q.options.map((o) => o.id), q.prompt + input.bytesSalt); const w = r.map((_, i) => 1 / (i + 1) ** 3); const sum = w.reduce((a, b) => a + b, 0); return { questionId: q.id, ranked: r.map((optionId, i) => ({ optionId, confidence: w[i] / sum })) }; }); } } : withRetry(openRouterDecisionModel(env, meter));

// Seeded order, so a run can be repeated and two seeds give two different orders (decision models lean toward the first option).
const hash = (text) => { let h = 2166136261; for (const ch of text) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const shuffled = (list, salt) => { let s = hash(`${seed}|${salt}`); const rand = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const out = [...list]; for (let i = out.length - 1; i > 0; i -= 1) { const j = Math.floor(rand() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; } return out; };
const top = (answers, id) => [...(answers.find((a) => a.questionId === id)?.ranked ?? [])].sort((a, b) => b.confidence - a.confidence);
const prob = (ranked, optionId) => ranked.find((r) => r.optionId === optionId)?.confidence ?? 0;

async function look(section, names, file, bytes) {
  const image = { bytes, mimeType: "image/jpeg" }, bytesSalt = file;
  const listText = names.join(", ");
  const first = await d1.classify({ image, bytesSalt, purpose: "photo.fresh.look1", questions: [
    { id: "fit", prompt: `Is this photo of a food or drink of the kind a café sells in its "${section}" menu section?`, options: [
      { id: "yes", label: `The photo shows a food or drink of the kind sold in the "${section}" section` },
      { id: "no", label: "The photo shows something else: another kind of food or drink, a place, a menu page, a logo, or a person" }] },
    { id: "item", prompt: `Which item from the café's "${section}" menu section is shown in this photo?`, options: shuffled(names, `${file}|1`).map((name) => ({ id: name, label: name })) },
    { id: "listed", prompt: `Is the food or drink in this photo one of these menu items: ${listText}?`, options: [
      { id: "yes", label: "It is one of the listed menu items" },
      { id: "no", label: "It is a different food or drink that is not in the list, even if it looks similar to one" }] },
  ] });
  const ranked1 = top(first, "item");
  const shortlist = ranked1.slice(0, 5).map((r) => r.optionId);
  // look 2: the shortlist in another order (reversed from a second shuffle), plus "none of these"
  const order2 = shuffled(shortlist, `${file}|2`);
  const second = shortlist.length ? await d1.classify({ image, bytesSalt, purpose: "photo.fresh.look2", questions: [
    { id: "item", prompt: `Which of these "${section}" menu items is shown in this photo?`, options: [
      ...order2.map((name) => ({ id: name, label: name })),
      { id: "none", label: "None of these: the photo shows a different food or drink" }] },
  ] }) : [];
  return { fit: prob(top(first, "fit"), "yes"), listed: prob(top(first, "listed"), "yes"), look1: ranked1.slice(0, 7), look2: top(second, "item").slice(0, 6) };
}

// Gate in code. bar = look 2's top confidence; lead = its margin over the next option. A decoy is right when it ends as none.
function decide(answer, bar, lead) {
  const [a1] = answer.look1, [b1, b2] = answer.look2;
  const candidates = answer.look2.filter((r) => r.optionId !== "none").slice(0, 3).map((r) => r.optionId);
  if (answer.fit < 0.5 || answer.listed < 0.3 || !b1 || b1.optionId === "none" && b1.confidence >= 0.5) return { match: "none", candidates };
  const agree = a1 && b1 && a1.optionId === b1.optionId && b1.optionId !== "none";
  if (agree && answer.fit >= 0.8 && answer.listed >= 0.7 && b1.confidence >= bar && b1.confidence - (b2?.confidence ?? 0) >= lead) return { match: "auto", got: b1.optionId, candidates };
  const best = candidates[0];
  return best && prob(answer.look2, best) >= 0.5 ? { match: "suggested", got: best, candidates } : { match: "none", candidates };
}

const BARS = [[0.7, 0.2], [0.8, 0.3], [0.85, 0.3], [0.9, 0.4], [0.95, 0.5]];
const rows = [];
const started = Date.now();
for (const [section, names] of Object.entries(key.sections)) {
  const files = Object.entries(key.photos).filter(([, entry]) => entry.section === section).map(([file]) => file).sort();
  for (let start = 0; start < files.length; start += 5) {
    await Promise.all(files.slice(start, start + 5).map(async (file) => {
      const raw = readFileSync(`${photosDir}/${file}`);
      const bytes = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
      const expected = key.photos[file];
      try { rows.push({ file, section, quality: expected.quality, item: expected.item, accept: expected.accept ?? [], ...(await look(section, names, file, bytes)) }); }
      catch (error) { rows.push({ file, section, quality: expected.quality, item: expected.item, accept: expected.accept ?? [], error: String(error?.message ?? error).slice(0, 80) }); }
    }));
  }
  console.log(`${section}: ${files.length} photos`);
}
const seconds = (Date.now() - started) / 1000;
writeFileSync(outFile, JSON.stringify({ seed, bars: BARS, rows }, null, 1));

// ---- report: per bar, exact / loose / decoy counts. WRONG auto must be 0.
for (const [bar, lead] of BARS) {
  const t = {};
  for (const row of rows) {
    const q = t[row.quality] ??= { n: 0, autoOk: 0, autoWrong: 0, sugRight: 0, sugInCands: 0, noneInCands: 0, miss: 0, rejected: 0, error: 0 };
    q.n++;
    if (row.error) { q.error++; continue; }
    const d = decide(row, bar, lead), ok = (name) => row.accept.includes(name);
    if (row.quality === "decoy") { if (d.match === "none") q.rejected++; else if (d.match === "auto") q.autoWrong++; else q.sugInCands++; continue; }
    if (d.match === "auto") q[ok(d.got) ? "autoOk" : "autoWrong"]++;
    else if (d.match === "suggested" && ok(d.got)) q.sugRight++;
    else if (d.candidates.some(ok)) q[d.match === "suggested" ? "sugInCands" : "noneInCands"]++;
    else q.miss++;
  }
  console.log(`\n== bar ${bar} / lead ${lead}`);
  for (const [quality, q] of Object.entries(t)) console.log(quality === "decoy"
    ? `decoy  n=${q.n} | rejected ${q.rejected} | suggested ${q.sugInCands} | WRONG auto ${q.autoWrong}${q.error ? ` | errors ${q.error}` : ""}`
    : `${quality.padEnd(6)} n=${q.n} | auto ok ${q.autoOk} | WRONG auto ${q.autoWrong} | suggested right first ${q.sugRight} | right in candidates ${q.sugInCands + q.noneInCands} | right item missing ${q.miss}${q.error ? ` | errors ${q.error}` : ""}`);
}
const asked = rows.filter((row) => !row.error);
const firstLookRight = asked.filter((row) => row.quality !== "decoy" && row.accept.includes(row.look1[0]?.optionId)).length;
const inTop5 = asked.filter((row) => row.quality !== "decoy" && row.look1.slice(0, 5).some((r) => row.accept.includes(r.optionId))).length;
console.log(`\nlook 1 top answer right: ${firstLookRight} of ${asked.filter((row) => row.quality !== "decoy").length} non-decoy photos; right item in look 1's top 5: ${inTop5}`);
console.log(`calls ${costs.length} (${(costs.length / rows.length).toFixed(2)} per photo), time/photo ${(seconds / rows.length).toFixed(2)}s (5 at a time), cost/photo $${(costs.reduce((a, b) => a + b, 0) / rows.length).toFixed(5)}, total $${costs.reduce((a, b) => a + b, 0).toFixed(4)}`);
console.log(`model call errors: ${Object.keys(errors).length ? JSON.stringify(errors) : "none"}`);
