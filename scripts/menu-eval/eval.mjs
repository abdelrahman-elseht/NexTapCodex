// Menu-reading regression eval (see README.md): runs the production menu reader (readMenu) LIVE on the ten Griffin menu screenshots and scores the rows against
// ground-truth.json (215 items read by eye; scoring in score.mjs): items found, name EN right, name AR present, price right, sizes, add-ons, repeats, wrong extras, and calls, tokens and
// cost per purpose. Usage: ./run.sh <photos-dir> <out.json>   (photos-dir holds menu-01.png ... menu-10.png).
// Live models: NODE_USE_ENV_PROXY=1 OPENROUTER_API_KEY=... AI_MODELS_ENABLED=true. Never prints headers or keys. Bundled by run.sh, which aliases SRC to the Worker source.
// The browser's reading copies are reproduced with sharp (prepare.mjs): the d1 copy (long side 1568, JPEG at most 600,000 bytes) and the larger vision-read copy (3 MP, 800,000 bytes); PREP=small sends the d1 copy only.
import { readFileSync, writeFileSync } from "node:fs";
import truth from "./ground-truth.json";
import sharp from "sharp";
import { readMenu } from "SRC/onboarding/menu";
import { openRouterDecisionModel, openRouterTextModel } from "SRC/bot/openrouter";
import { buildShopBrief } from "SRC/onboarding/shop-brief";
import { prepare } from "./prepare.mjs";
import { scoreMenu } from "./score.mjs";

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
const images = [], prep = [];
for (let n = 1; n <= 10; n += 1) {
  const file = `menu-${String(n).padStart(2, "0")}.png`;
  const { guard, read } = await prepare(sharp, readFileSync(`${photosDir}/${file}`), process.env.PREP ?? "whole");
  const own = (copy) => copy.buffer.buffer.slice(copy.buffer.byteOffset, copy.buffer.byteOffset + copy.buffer.byteLength);
  images.push({ id: `${file}#0`, name: file, mimeType: "image/jpeg", bytes: own(guard), ...(read ? { readBytes: own(read) } : {}) });
  prep.push({ page: n, guard: { width: guard.width, height: guard.height, bytes: guard.buffer.length }, read: read ? { width: read.width, height: read.height, bytes: read.buffer.length } : null });
}
const started = Date.now();
const result = await readMenu(models, { images, sections: [], batch: false, language: "en" });
const seconds = (Date.now() - started) / 1000;

// ---- scoring (score.mjs)
const { score, rows, missing, wrongPrice, repeats, extras } = scoreMenu(truth, result);

// ---- cost
const byPurpose = {};
for (const entry of usage) { const slot = byPurpose[entry.purpose] ??= { calls: 0, prompt: 0, completion: 0, cost: 0, errors: 0 }; slot.calls += 1; slot.prompt += entry.prompt; slot.completion += entry.completion; slot.cost += entry.cost; if (entry.error) slot.errors += 1; }
const reasoningTokens = usage.reduce((sum, entry) => sum + entry.reasoning, 0), truncatedCalls = usage.filter((entry) => entry.truncated).length, timeouts = usage.filter((entry) => /timeout|abort/i.test(entry.error ?? "")).length;
const total = Object.values(byPurpose).reduce((sum, slot) => ({ calls: sum.calls + slot.calls, prompt: sum.prompt + slot.prompt, completion: sum.completion + slot.completion, cost: sum.cost + slot.cost }), { calls: 0, prompt: 0, completion: 0, cost: 0 });
const pct = (a, b) => b ? `${(100 * a / b).toFixed(1)}%` : "-";
console.log(`wrong prices marked for the owner ${score.priceWrongMarked}/${wrongPrice.length}; section right ${score.sectionRight}/${score.found}, section marked on right rows ${score.sectionMarkedRight}, on wrong rows ${score.sectionMarkedWrong}; rows marked unsure ${score.rowsUnsure}`);
console.log(`found ${score.found}/${score.items} (${pct(score.found, score.items)}), name EN right ${score.nameEnRight}, name AR present ${score.nameArPresent}, price right ${score.priceRight}/${score.found}, sizes ${score.sizesRight}/${score.sizesTotal}, extras ${score.extrasFound}/${score.extrasTotal}, add-on groups ${score.addOnGroups} (${score.addOnChoices} choices), repeats ${score.repeats}, wrong extras ${score.wrongExtras}, rows ${score.rows}`);
for (const [purpose, slot] of Object.entries(byPurpose).sort()) console.log(`${purpose.padEnd(18)} calls ${String(slot.calls).padStart(3)}  in ${String(slot.prompt).padStart(7)}  out ${String(slot.completion).padStart(6)}  $${slot.cost.toFixed(4)}${slot.errors ? `  errors ${slot.errors}` : ""}`);
console.log(`${"TOTAL".padEnd(18)} calls ${String(total.calls).padStart(3)}  in ${String(total.prompt).padStart(7)}  out ${String(total.completion).padStart(6)}  $${total.cost.toFixed(4)}  ${seconds.toFixed(0)}s`);
const byProvider = {};
for (const entry of usage) if (entry.provider) byProvider[entry.provider] = (byProvider[entry.provider] ?? 0) + 1;
console.log(`reasoning tokens ${reasoningTokens}, truncated calls ${truncatedCalls}, timeouts ${timeouts}, errors ${usage.filter((entry) => entry.error).length}, unsure rows ${rows.filter((row) => row.unsure.length).length}`);
console.log("providers:", JSON.stringify(byProvider));
console.log("images:", result.images.map((image) => `${image.imageId.slice(5, 7)}${image.imageId.includes("#") ? image.imageId.slice(8) : ""}:${image.status}:${image.rows}`).join(" "));
writeFileSync(outFile, JSON.stringify({ score, reasoningTokens, truncatedCalls, timeouts, unsureRows: rows.filter((row) => row.unsure.length).length, byPurpose, total, seconds, missing, wrongPrice, repeats, extras, images: result.images, dropped: result.dropped, written: result.written, prep, result: { rows: result.rows, addOns: result.addOns }, usage }, null, 1));
