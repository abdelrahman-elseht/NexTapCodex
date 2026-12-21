// Menu-reading regression eval (see README.md): runs the production menu reader (readMenu) LIVE on the ten Griffin menu screenshots and scores the rows against
// ground-truth.json (215 items read by eye): items found, name EN right, name AR present, price right, sizes, add-ons, repeats, wrong extras, and calls, tokens and
// cost per purpose. Usage: ./run.sh <photos-dir> <out.json>   (photos-dir holds menu-01.png ... menu-10.png).
// Live models: NODE_USE_ENV_PROXY=1 OPENROUTER_API_KEY=... AI_MODELS_ENABLED=true. Never prints headers or keys. Bundled by run.sh, which aliases SRC to the Worker source.
// The browser's reading copy is reproduced with sharp (long side 1568, JPEG at most 600,000 bytes); PREP=whole (default) sends each screenshot as one copy.
import { readFileSync, writeFileSync } from "node:fs";
import truth from "./ground-truth.json";
import sharp from "sharp";
import { readMenu } from "SRC/onboarding/menu";
import { openRouterDecisionModel, openRouterTextModel } from "SRC/bot/openrouter";
import { buildShopBrief } from "SRC/onboarding/shop-brief";
import { prepare } from "./prepare.mjs";

const photosDir = process.env.PHOTOS, outFile = process.env.OUT;
const usage = [];
const meter = { record: (entry) => usage.push({ purpose: entry.purpose ?? "unlabeled", provider: entry.provider ?? null, model: entry.model, prompt: entry.promptTokens, completion: entry.completionTokens, cost: entry.costUsd ?? 0, ms: entry.ms, error: entry.error ?? null, reasoning: entry.reasoningTokens ?? 0, truncated: Boolean(entry.truncated) }) };
const env = { OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY ?? "proxy-injected", AI_MODELS_ENABLED: "true", MODEL_EFFORT: process.env.MODEL_EFFORT, MODEL_TEMP: process.env.MODEL_TEMP, MODEL_SCHEMA: process.env.MODEL_SCHEMA };
// The shop brief the writer and reader get (BRIEF=off: none, the old behaviour; BRIEF=full: also the menu's section names and services, as on a re-import). Default: what a first read has,
// the confirmed name, type and the brand step's tone and style, with no sections yet.
const griffin = { nameEn: "Griffin", nameAr: "جريفين", placeType: "restaurant", tone: "friendly", languageStyle: "both" };
const brief = process.env.BRIEF === "off" ? undefined : buildShopBrief(process.env.BRIEF === "full" ? { ...griffin, area: "Maadi, Cairo", sections: truth.sections, services: ["Catering", "Events"], amenities: ["wifi", "delivery", "takeaway"] } : griffin);
if (process.env.PRINT_BRIEF) console.log("BRIEF>>\n" + (brief ?? "(none)") + "\n<<BRIEF (" + (brief ?? "").length + " chars)");
const models = { decision: openRouterDecisionModel(env, meter), vision: openRouterTextModel(env, meter, brief) };

// ---- reading
const images = [];
for (let n = 1; n <= 10; n += 1) {
  const file = `menu-${String(n).padStart(2, "0")}.png`;
  for (const [index, copy] of (await prepare(sharp, readFileSync(`${photosDir}/${file}`), process.env.PREP ?? "whole")).entries()) {
    images.push({ id: `${file}#${index}`, name: file, mimeType: "image/jpeg", bytes: copy.buffer.slice(copy.byteOffset, copy.byteOffset + copy.byteLength), ...(index > 0 && process.env.PREP === "bands" ? {} : {}) });
  }
}
const started = Date.now();
const result = await readMenu(models, { images, sections: [], batch: false, language: "en" });
const seconds = (Date.now() - started) / 1000;

// ---- scoring
const fold = (text) => String(text ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\u0600-\u06ff]+/g, " ").trim();
const lev = (a, b) => { const row = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i += 1) { let prev = row[0]; row[0] = i; for (let j = 1; j <= b.length; j += 1) { const keep = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = keep; } } return row[b.length]; };
const sim = (a, b) => { const x = fold(a), y = fold(b); if (!x || !y) return 0; const ratio = 1 - lev(x, y) / Math.max(x.length, y.length); const [short, long] = x.length <= y.length ? [x, y] : [y, x]; return short.length >= 5 && long.includes(short) ? Math.max(ratio, 0.85) : ratio; };
const rows = result.rows.map((row) => ({ section: row.values.section, nameEn: row.values["name EN"], nameAr: row.values["name AR"], price: row.values.price === "" ? null : Number(row.values.price), cell: row.values["option groups"], optionsJson: JSON.stringify(row.options), unsure: row.unsure }));
const pairs = [];
truth.items.forEach((item, t) => rows.forEach((row, r) => {
  const name = Math.max(sim(item.name, row.nameEn), sim(item.name, row.nameAr));
  if (name < 0.8) return;
  pairs.push({ t, r, name, score: name + (sim(item.section, row.section) >= 0.7 ? 0.5 : 0) + (row.price !== null && Math.abs(row.price - item.price) < 0.011 ? 0.3 : 0) });
}));
pairs.sort((a, b) => b.score - a.score);
const takenT = new Map(), takenR = new Map();
for (const pair of pairs) if (!takenT.has(pair.t) && !takenR.has(pair.r)) { takenT.set(pair.t, pair); takenR.set(pair.r, pair); }
const numbersOf = (row) => `${row.price ?? ""} ${row.cell} ${row.optionsJson}`;
const hasNumber = (text, value) => new RegExp(`(^|[^0-9.])(${value}|${Math.round(value * 100)})(?![0-9])`).test(text);
const score = { items: truth.items.length, found: 0, nameEnRight: 0, nameArPresent: 0, priceRight: 0, sizesTotal: 0, sizesRight: 0, extrasTotal: 0, extrasFound: 0 };
const missing = [], wrongPrice = [];
score.priceWrongMarked = 0; score.sectionRight = 0; score.sectionMarkedWrong = 0; score.sectionMarkedRight = 0;
truth.items.forEach((item, t) => {
  const pair = takenT.get(t);
  if (item.extraKind) score.extrasTotal += 1;
  if (item.sizes) score.sizesTotal += 1;
  if (!pair) {
    const asAddOn = item.extraKind && result.addOns.some((add) => (add.group.choices ?? []).some((choice) => Math.max(sim(item.name, choice.label?.en), sim(item.name, choice.label?.ar)) >= 0.8));
    if (asAddOn) { score.extrasFound += 1; score.found += 1; } else missing.push(`${item.image}/${item.section}/${item.name}`);
    return;
  }
  const row = rows[pair.r];
  score.found += 1;
  if (item.extraKind) score.extrasFound += 1;
  if (sim(item.name, row.nameEn) >= 0.9) score.nameEnRight += 1;
  if (row.nameAr) score.nameArPresent += 1;
  if (row.price !== null && Math.abs(row.price - item.price) < 0.011) score.priceRight += 1; else { wrongPrice.push(`${item.name}: got ${row.price} want ${item.price}`); if (row.unsure.includes("price")) score.priceWrongMarked += 1; }
  const sectionOk = sim(item.section, row.section) >= 0.6;
  if (sectionOk) score.sectionRight += 1;
  if (row.unsure.includes("section")) score[sectionOk ? "sectionMarkedRight" : "sectionMarkedWrong"] += 1;
  if (item.sizes) { if (Object.values(item.sizes).every((value) => hasNumber(numbersOf(row), value))) score.sizesRight += 1; }
});
// A row that matches no unmatched item: a repeat when it names an item that already matched (same name and section), else a wrong extra.
const repeats = [], extras = [];
rows.forEach((row, r) => {
  if (takenR.has(r)) return;
  const near = truth.items.findIndex((item) => Math.max(sim(item.name, row.nameEn), sim(item.name, row.nameAr)) >= 0.8 && sim(item.section, row.section) >= 0.6 && takenT.has(truth.items.indexOf(item)));
  (near >= 0 ? repeats : extras).push(`${row.section}/${row.nameEn || row.nameAr}/${row.price}`);
});
score.repeats = repeats.length; score.wrongExtras = extras.length; score.rows = rows.length;
score.addOnGroups = result.addOns.length; score.addOnChoices = result.addOns.reduce((sum, add) => sum + (add.group.choices?.length ?? 0), 0);

// ---- cost
const byPurpose = {};
for (const entry of usage) { const slot = byPurpose[entry.purpose] ??= { calls: 0, prompt: 0, completion: 0, cost: 0, errors: 0 }; slot.calls += 1; slot.prompt += entry.prompt; slot.completion += entry.completion; slot.cost += entry.cost; if (entry.error) slot.errors += 1; }
const reasoningTokens = usage.reduce((sum, entry) => sum + entry.reasoning, 0), truncatedCalls = usage.filter((entry) => entry.truncated).length, timeouts = usage.filter((entry) => /timeout|abort/i.test(entry.error ?? "")).length;
const total = Object.values(byPurpose).reduce((sum, slot) => ({ calls: sum.calls + slot.calls, prompt: sum.prompt + slot.prompt, completion: sum.completion + slot.completion, cost: sum.cost + slot.cost }), { calls: 0, prompt: 0, completion: 0, cost: 0 });
const pct = (a, b) => b ? `${(100 * a / b).toFixed(1)}%` : "-";
console.log(`wrong prices marked for the owner ${score.priceWrongMarked}/${wrongPrice.length}; section right ${score.sectionRight}/${score.found}, section marked on right rows ${score.sectionMarkedRight}, on wrong rows ${score.sectionMarkedWrong}; rows marked unsure ${rows.filter((row) => row.unsure.length).length}`);
console.log(`found ${score.found}/${score.items} (${pct(score.found, score.items)}), name EN right ${score.nameEnRight}, name AR present ${score.nameArPresent}, price right ${score.priceRight}/${score.found}, sizes ${score.sizesRight}/${score.sizesTotal}, extras ${score.extrasFound}/${score.extrasTotal}, add-on groups ${score.addOnGroups} (${score.addOnChoices} choices), repeats ${score.repeats}, wrong extras ${score.wrongExtras}, rows ${score.rows}`);
for (const [purpose, slot] of Object.entries(byPurpose).sort()) console.log(`${purpose.padEnd(18)} calls ${String(slot.calls).padStart(3)}  in ${String(slot.prompt).padStart(7)}  out ${String(slot.completion).padStart(6)}  $${slot.cost.toFixed(4)}${slot.errors ? `  errors ${slot.errors}` : ""}`);
console.log(`${"TOTAL".padEnd(18)} calls ${String(total.calls).padStart(3)}  in ${String(total.prompt).padStart(7)}  out ${String(total.completion).padStart(6)}  $${total.cost.toFixed(4)}  ${seconds.toFixed(0)}s`);
const byProvider = {};
for (const entry of usage) if (entry.provider) byProvider[entry.provider] = (byProvider[entry.provider] ?? 0) + 1;
console.log(`reasoning tokens ${reasoningTokens}, truncated calls ${truncatedCalls}, timeouts ${timeouts}, errors ${usage.filter((entry) => entry.error).length}, unsure rows ${rows.filter((row) => row.unsure.length).length}`);
console.log("providers:", JSON.stringify(byProvider));
console.log("images:", result.images.map((image) => `${image.imageId.slice(5, 7)}${image.imageId.includes("#") ? image.imageId.slice(8) : ""}:${image.status}:${image.rows}`).join(" "));
writeFileSync(outFile, JSON.stringify({ score, reasoningTokens, truncatedCalls, timeouts, unsureRows: rows.filter((row) => row.unsure.length).length, byPurpose, total, seconds, missing, wrongPrice, repeats, extras, images: result.images, dropped: result.dropped, written: result.written, usage }, null, 1));
