// Photo-matching regression eval (see README.md): runs the production matcher (matchProductPhotos) LIVE on a folder of IMG_####.jpg photos and a key,
// one batch of at most 20 per call and category, the way the owner app sends them, and prints per category: correct auto, wrong auto, suggested (right one
// in the candidates or not), none, decoys rejected, extra-photo suggestions, the elimination round's hit rate, and calls, time and cost per photo.
// Usage: ./run.sh <photos-dir> <key.json> <out.json>   (key: { sections: {name: [items]}, photos: {file: {section, item, quality: exact|loose|near|decoy, accept: [items]}} })
// Live models: NODE_USE_ENV_PROXY=1 OPENROUTER_API_KEY=... AI_MODELS_ENABLED=true. Never prints headers or keys. Bundled by run.sh, which aliases SRC to the Worker source.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { matchProductPhotos } from "SRC/onboarding/product-photos";
import { samePairs } from "SRC/onboarding/photo-key-round";
import { flavourFamilies, mergeFamily } from "SRC/onboarding/flavour-families";
import { openRouterDecisionModel, openRouterTextModel } from "SRC/bot/openrouter";
import { gate } from "SRC/bot/models";

const [photosDir, keyFile, outFile] = [process.env.PHOTOS, process.env.KEY, process.env.OUT];
// GROUP_STORE=<file>: keeps the model's grouping of each section in that file, as the Worker keeps it in KV, so a second run reuses the first run's trees.
const storeFile = process.env.GROUP_STORE;
const kept = storeFile && existsSync(storeFile) ? JSON.parse(readFileSync(storeFile, "utf8")) : {};
const groupStore = storeFile ? { get: async (name) => kept[name] ?? null, put: async (name, value) => { kept[name] = value; writeFileSync(storeFile, JSON.stringify(kept)); } } : undefined;
const key = JSON.parse(readFileSync(keyFile, "utf8"));
const slug = (section, name) => `${section.toLowerCase().replace(/[^a-z]+/g, "-")}-${name.toLowerCase().replace(/[^a-z]+/g, "-")}`;
const costs = [];
const errors = {};
const byModel = {};
const generations = [];
const meter = { record: (entry) => { costs.push(entry.costUsd ?? 0); if (entry.generationId) generations.push(entry.generationId); const m = byModel[entry.model] ??= { calls: 0, cost: 0, prompt: 0, completion: 0 }; m.calls++; m.cost += entry.costUsd ?? 0; m.prompt += entry.promptTokens ?? 0; m.completion += entry.completionTokens ?? 0; if (entry.error) { const kind = String(entry.error).replace(/\d{4,}/g, "#").slice(0, 60); errors[kind] = (errors[kind] ?? 0) + 1; } } };
const env = { OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY ?? "proxy-injected", AI_MODELS_ENABLED: "true" };
const d1 = openRouterDecisionModel(env, meter), glm = openRouterTextModel(env, meter);
const count = { d1: 0, glmPhoto: 0, glmText: 0, glmChoice: 0, glmAgree: 0, glmSame: 0 };
const opinions = [];
// every same-dish check (the more-photo check): the photo already on the item, the photo checked, and the answer
const sames = [];
const eliminations = [];
// TRACE=1: the top seven options (and the option count) d1 gave to every question of every photo, written next to the output (for diagnosing a photo).
const trace = process.env.TRACE ? [] : null;
let fileOf = new Map();
const decision = { classify: async (input) => {
  count.d1++;
  const answers = await d1.classify(input);
  if (trace) trace.push({ file: input.image ? fileOf.get(input.image.bytes) : "text", answers: answers.map((a) => ({ q: a.questionId, n: input.questions.find((question) => question.id === a.questionId)?.options.length, top: [...a.ranked].sort((x, y) => y.confidence - x.confidence).slice(0, 7).map((r) => `${r.optionId}=${r.confidence.toFixed(2)}`) })) });
  const question = input.questions.find((entry) => entry.id.startsWith("left:"));
  if (question && input.questions.length === 1) {
    const verdict = gate(question, answers.find((answer) => answer.questionId === question.id));
    const ranked = [...(answers.find((answer) => answer.questionId === question.id)?.ranked ?? [])].sort((a, b) => b.confidence - a.confidence);
    eliminations.push({ file: fileOf.get(input.image.bytes), left: question.options.length - 1, picked: verdict.decided && verdict.optionId.startsWith("item:") ? verdict.optionId.slice(5) : null, top: Number((ranked[0]?.confidence ?? 0).toFixed(2)), second: Number((ranked[1]?.confidence ?? 0).toFixed(2)) });
  }
  return answers;
} };
const vision = new Proxy(glm, { get: (target, prop) => {
  if (prop === "describePhoto" && process.env.NO_DESCRIBE) return undefined;
  const fn = target[prop];
  if (typeof fn !== "function") return fn;
  return (...args) => {
    if (prop === "describePhoto") count.glmPhoto++; else if (prop === "groupMenuItems" || prop === "writeLookalikeKeys") count.glmText++; else if (prop === "sameDish") count.glmSame++;
    if (prop === "sameDish") return fn.apply(target, args).then((answer) => { sames.push({ main: fileOf.get(args[0].bytes), file: fileOf.get(args[1].bytes), same: answer?.same ?? null, confidence: answer?.confidence ?? null }); return answer; });
    if (prop === "choosePhotoItem") { count.glmChoice++; return fn.apply(target, args).then((answer) => { opinions.push({ file: fileOf.get(args[0].bytes), options: args[1].map((o) => o.id), answer }); return answer; }); }
    return fn.apply(target, args);
  };
} });

const rows = [];
const perCategory = {};
for (const [section, names] of Object.entries(key.sections)) {
  const files = Object.entries(key.photos).filter(([, entry]) => entry.section === section).map(([file]) => file).sort();
  if (!files.length) continue;
  // MERGE=1: the section's flavour families merged into one item each, as the owner's tap does in setup (flavour-families.ts); a merged item stands for its members
  let items = names.map((name) => ({ id: slug(section, name), title: { en: name }, priceMinor: 1000, sectionIds: ["s"], categoryIds: ["s"], options: [], visible: true, priceVisible: true }));
  const membersOf = new Map(items.map((item) => [item.id, [item.title.en]]));
  if (process.env.MERGE) for (const family of flavourFamilies(items, "en")) {
    membersOf.set(family.members[0].id, family.members.map((member) => names.find((name) => slug(section, name) === member.id)));
    items = mergeFamily(items, family);
  }
  if (process.env.MERGE) console.log(`${section}: ${names.length} items, ${items.length} after merging`);
  const images = files.map((file) => { const bytes = readFileSync(`${photosDir}/${file}`); const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength); fileOf.set(buffer, file); return { id: file, name: file, mimeType: "image/jpeg", bytes: buffer }; });
  const before = { ...count }, costBefore = costs.length, started = Date.now();
  // As the owner app does (media-placement.ts placeMatched): 20 photos per call, the items placed by earlier calls sent as `earlier` (the draft is saved only
  // after the last call), and each `confirm` more photo checked against its item's own photo at the end (the photo pair route, samePairs).
  const photos = [];
  const mains = new Map();
  const toConfirm = [];
  for (let start = 0; start < images.length; start += 20) {
    // LOOKALIKES=1 measures the look-alike questions (off in the product since 2026-12-21)
    const batch = images.slice(start, start + 20);
    const result = await matchProductPhotos({ decision, vision, groupStore, lookalikes: Boolean(process.env.LOOKALIKES) }, { target: { kind: "catalog", categoryId: "s" }, images: batch,
      loaded: { kind: "catalog", categoryId: "s", sectionTitle: section, notes: new Map(), earlier: [...mains.keys()], menu: { items, sections: [] } } });
    for (const photo of result.photos) {
      photos.push(photo);
      const image = batch.find((entry) => entry.id === photo.imageId);
      if (photo.confirm && photo.itemId && mains.has(photo.itemId)) toConfirm.push({ photo, main: mains.get(photo.itemId), image });
      else if (photo.match === "auto" && photo.itemId && !mains.has(photo.itemId)) mains.set(photo.itemId, image);
    }
  }
  const answers = await samePairs(toConfirm.map((entry) => ({ main: entry.main, extra: entry.image, drink: entry.photo.kind === "drink" })), vision.sameDish && ((first, second) => vision.sameDish(first, second, { batch: false })));
  toConfirm.forEach((entry, index) => { entry.photo.pairChecked = true; if (answers[index]) entry.photo.match = "auto"; });
  // a merged item is right when any of its members is accepted
  const titleFor = (id, accept) => { if (!id) return null; const members = membersOf.get(id) ?? [names.find((name) => slug(section, name) === id)]; return members.find((name) => accept.includes(name)) ?? members[0] ?? null; };
  perCategory[section] = { photos: files.length, ms: Date.now() - started, cost: costs.slice(costBefore).reduce((a, b) => a + b, 0), d1: count.d1 - before.d1, glmPhoto: count.glmPhoto - before.glmPhoto, glmText: count.glmText - before.glmText, glmChoice: count.glmChoice - before.glmChoice };
  for (const photo of photos) {
    const expected = key.photos[photo.imageId];
    rows.push({ file: photo.imageId, section, quality: expected.quality, item: expected.item, accept: expected.accept, status: photo.status, match: photo.match, reason: photo.reason ?? null, pairChecked: Boolean(photo.pairChecked), got: titleFor(photo.itemId, expected.accept ?? []), candidates: photo.candidates.map((entry) => titleFor(entry.id, expected.accept ?? [])),
      ...(photo.choice !== undefined ? { choice: membersOf.get(photo.itemId)?.[photo.choice] ?? null, choiceRight: (expected.accept ?? []).includes(membersOf.get(photo.itemId)?.[photo.choice]) } : {}) });
  }
  console.log(`${section}: ${files.length} photos ${(Date.now() - started) / 1000}s`);
}
const elimination = eliminations.map((entry) => { const row = rows.find((candidate) => candidate.file === entry.file); const picked = entry.picked && Object.entries(key.sections).flatMap(([section, names]) => names.map((name) => [slug(section, name), name])).find(([id]) => id === entry.picked)?.[1]; return { ...entry, quality: row?.quality, right: picked ? row.accept.includes(picked) : null }; });
const nameOf = (id) => Object.entries(key.sections).flatMap(([section, names]) => names.map((name) => [slug(section, name), name])).find(([slugged]) => slugged === id)?.[1] ?? null;
for (const row of rows) { const check = sames.find((entry) => entry.file === row.file); row.sameDish = check ? { called: true, main: check.main, same: check.same, confidence: check.confidence } : { called: false }; }
const second = opinions.map((entry) => { const row = rows.find((candidate) => candidate.file === entry.file); const picked = nameOf(entry.answer?.id); return { file: entry.file, quality: row?.quality, item: row?.item, picked, confidence: entry.answer?.confidence ?? null, right: picked ? row.accept.includes(picked) : null, final: row?.match }; });
writeFileSync(outFile, JSON.stringify({ rows, perCategory, elimination, second, opinions, sames, ...(trace ? { trace } : {}) }, null, 1));

// ---- report
const tally = (filter) => {
  const t = { n: 0, autoOk: 0, autoWrong: 0, sugHit: 0, sugMiss: 0, sugWrongFirst: 0, extra: 0, noneHit: 0, none: 0, other: 0, decoyRejected: 0, decoyAuto: 0, decoySuggested: 0 };
  for (const row of rows.filter(filter)) {
    t.n++;
    if (row.quality === "decoy") { if (row.match === "none") t.decoyRejected++; else if (row.match === "auto") t.decoyAuto++; else t.decoySuggested++; continue; }
    if (row.status !== "ok") { t.other++; continue; }
    const hit = (list) => list.some((name) => name && row.accept.includes(name));
    if (row.match === "auto") t[hit([row.got]) ? "autoOk" : "autoWrong"]++;
    else if (row.match === "suggested") { if (row.reason === "extra_photo") t.extra++; if (!hit([row.got])) t.sugWrongFirst++; t[hit([row.got, ...row.candidates]) ? "sugHit" : "sugMiss"]++; }
    else t[hit(row.candidates) ? "noneHit" : "none"]++;
  }
  return t;
};
const line = (label, t) => `${label.padEnd(16)} n=${String(t.n).padStart(2)} | auto ok ${t.autoOk} | WRONG auto ${t.autoWrong} | suggested right-in-candidates ${t.sugHit} / miss ${t.sugMiss} (extra-photo ${t.extra}, wrong item first ${t.sugWrongFirst}) | none ${t.none} (right in candidates ${t.noneHit}) | not usable ${t.other} | decoys: rejected ${t.decoyRejected}, auto ${t.decoyAuto}, suggested ${t.decoySuggested}`;
for (const quality of ["exact", "loose", "near"]) {
  if (!rows.some((row) => row.quality === quality)) continue;
  console.log(`\n== ${quality} photos`);
  for (const section of Object.keys(key.sections)) if (rows.some((row) => row.section === section && row.quality === quality)) console.log(line(section, tally((row) => row.section === section && row.quality === quality)));
  console.log(line("TOTAL", tally((row) => row.quality === quality)));
  // the plain split by result, so the counts above (where "none" leaves out a none with the right item among its candidates) add up
  const of = rows.filter((row) => row.quality === quality);
  console.log(`rows: ${of.length} = auto ${of.filter((row) => row.status === "ok" && row.match === "auto").length} + suggested ${of.filter((row) => row.status === "ok" && row.match === "suggested").length} + none ${of.filter((row) => row.status === "ok" && row.match === "none").length} (right item in its candidates: ${of.filter((row) => row.status === "ok" && row.match === "none" && row.candidates.some((name) => name && row.accept.includes(name))).length}) + not usable ${of.filter((row) => row.status !== "ok").length}`);
}
if (rows.some((row) => row.quality === "decoy")) console.log(`\n== decoys\n${line("TOTAL", tally((row) => row.quality === "decoy"))}`);
const autoCounts = new Map();
for (const row of rows) if (row.match === "auto") autoCounts.set(`${row.section}|${row.got}`, (autoCounts.get(`${row.section}|${row.got}`) ?? 0) + 1);
// Several photos of one item are allowed since 2026-12-21 (each extra one is checked against the item's own photo); a wrong extra counts in WRONG auto above.
console.log(`\nitems given more than one auto photo (allowed; a wrong one counts as WRONG auto): ${[...autoCounts].filter(([, n]) => n > 1).length}, extra photos placed: ${[...autoCounts].reduce((a, [, n]) => a + Math.max(0, n - 1), 0)}`);
console.log(`elimination round: ${elimination.length} calls, decided ${elimination.filter((entry) => entry.picked).length}, right ${elimination.filter((entry) => entry.right).length}, wrong ${elimination.filter((entry) => entry.picked && entry.right === false).length}`);
const all = Object.values(perCategory), sum = (pick) => all.reduce((a, c) => a + pick(c), 0), total = sum((c) => c.photos);
console.log(`\ncalls/photo: d1 ${(sum((c) => c.d1) / total).toFixed(2)}, GLM photo-description ${(sum((c) => c.glmPhoto) / total).toFixed(2)} (${sum((c) => c.glmPhoto)} of ${total} photos), GLM section text calls ${sum((c) => c.glmText)} total`);
console.log(`GLM second opinion: ${sum((c) => c.glmChoice)} calls on ${new Set(opinions.map((entry) => entry.file)).size} of ${total} photos (${(100 * new Set(opinions.map((entry) => entry.file)).size / total).toFixed(0)}%); final auto from it: ${rows.filter((row) => row.match === "auto" && second.some((entry) => entry.file === row.file)).length}; GLM picked something and was right ${second.filter((entry) => entry.right).length}, wrong ${second.filter((entry) => entry.picked && entry.right === false).length}`);
console.log(`time/photo ${(sum((c) => c.ms) / total / 1000).toFixed(2)}s, cost/photo $${(sum((c) => c.cost) / total).toFixed(5)} (section calls included), total $${sum((c) => c.cost).toFixed(4)}`);
if (process.env.MERGE) console.log(`flavour tags: ${rows.filter((row) => row.choice !== undefined).length} (right ${rows.filter((row) => row.choiceRight === true).length}, WRONG ${rows.filter((row) => row.choice !== undefined && !row.choiceRight).length})`);
console.log(`same-dish checks: ${sames.length} (same at 0.8+: ${sames.filter((entry) => entry.same === true && entry.confidence >= 0.8).length}); extra-photo suggestions never checked: ${rows.filter((row) => row.reason === "extra_photo" && row.match === "suggested" && !row.sameDish.called).length}`);
console.log(`GLM same-dish checks (extra photos): ${count.glmSame}; GLM calls in all: ${count.glmPhoto + count.glmText + count.glmChoice + count.glmSame}`);
// BILLED=1: reads what OpenRouter billed for every call of this run (GET /api/v1/generation, a few seconds after the run), since the cost each answer reports can differ from the bill.
if (process.env.BILLED && generations.length) {
  await new Promise((resolve) => setTimeout(resolve, 5000));
  let billed = 0, found = 0;
  for (let start = 0; start < generations.length; start += 8) await Promise.all(generations.slice(start, start + 8).map(async (id) => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const response = await fetch(`https://openrouter.ai/api/v1/generation?id=${encodeURIComponent(id)}`, { headers: { authorization: `Bearer ${env.OPENROUTER_API_KEY}` } }).catch(() => null);
      const body = response?.ok ? await response.json().catch(() => null) : null;
      if (typeof body?.data?.total_cost === "number") { billed += body.data.total_cost; found += 1; return; }
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }));
  console.log(`billed by OpenRouter: $${billed.toFixed(4)} for ${found} of ${generations.length} calls (reported by the answers: $${costs.reduce((a, b) => a + b, 0).toFixed(4)})`);
}
console.log(`model call errors: ${Object.keys(errors).length ? JSON.stringify(errors) : "none"}`);
for (const [model, m] of Object.entries(byModel)) console.log(`cost by model ${model}: ${m.calls} calls, $${m.cost.toFixed(4)} ($${(m.cost / m.calls).toFixed(5)}/call), tokens in ${(m.prompt / m.calls).toFixed(0)} out ${(m.completion / m.calls).toFixed(0)} per call`);
