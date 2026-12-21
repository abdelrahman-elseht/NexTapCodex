// Copy-writing setting comparison (eval only; see README): runs the production brand writer (About AR+EN in two tones, five service lines) and the production
// other-language writer (20 real Griffin menu names, half with a description) live, under each MODEL_EFFORT / MODEL_TEMP setting, twice, and scores each answer with the
// production parsers and the page's limits. Outputs are saved BLIND (one label per setting, runs 1-2) to OUT_DIR/copy.md, the key to OUT_DIR/key.json. It never judges the copy.
// Usage: ./run.sh <ignored> <ignored> via ENTRY=copy-eval.mjs OUT_DIR=<dir> (run.sh bundles it). Live models: NODE_USE_ENV_PROXY=1 OPENROUTER_API_KEY=... AI_MODELS_ENABLED=true. Never prints headers or keys.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomInt } from "node:crypto";
import truth from "./ground-truth.json";
import { openRouterTextModel } from "SRC/bot/openrouter";
import { buildShopBrief } from "SRC/onboarding/shop-brief";
import { BRAND_TEXT_LIMITS } from "SRC/onboarding/brand-patch";
import { MAX_CTA_LABEL_LENGTH } from "SRC/domain/profile-cta";
import { arabicCopyProblem } from "SRC/domain/arabic-copy";

const outDir = process.env.OUT_DIR;
mkdirSync(outDir, { recursive: true });
// SETTINGS="low:0,high:0:all" runs those settings (effort:temp[:schema], schema = MODEL_SCHEMA: all, off or purposes); the default is the 2026-12-21 comparison of effort and temperature.
const SETTINGS = (process.env.SETTINGS ? process.env.SETTINGS.split(",").map((entry) => entry.split(":")) : [["low", "0"], ["low", "0.05"], ["medium", "0"], ["medium", process.env.HOT ?? "0.4"], ["low", process.env.HOT ?? "0.4"]])
  .map(([effort, temp, schema]) => ({ effort, temp, schema, name: `${effort}/temp${temp}${schema ? `/schema-${schema}` : ""}` }));
const RUNS = Number(process.env.RUNS ?? 2);
const griffin = { nameEn: "Griffin", nameAr: "جريفين", placeType: "restaurant", tone: "friendly", languageStyle: "both", area: "Maadi, Cairo", sections: truth.sections, services: ["Catering", "Events"], amenities: ["wifi", "delivery", "takeaway"] };
const brief = buildShopBrief(griffin);
const TONES = ["friendly", "premium"];
const SERVICES = [["events", "events"], ["booking", "bookings"], ["catering", "catering"], ["delivery", "delivery"], ["takeaway", "takeaway"]].map(([id, name]) => ({ id, name }));
const ownerText = ["Griffin is a restaurant and café. We serve coffee, sandwiches, crepes, waffles and cakes."];
const aboutInput = { businessName: "Griffin", tones: TONES, languages: ["ar", "en"], amenities: ["wifi", "delivery", "takeaway"], ownerText, about: true, services: [], limits: BRAND_TEXT_LIMITS };
const servicesInput = { businessName: "Griffin", tones: TONES, languages: ["ar", "en"], amenities: [], ownerText: [], about: false, services: SERVICES, limits: BRAND_TEXT_LIMITS };

// ---- the 20 real Griffin items: 10 names only, 10 with an English description (the menu prints none, so the production describer wrote them once, saved in descriptions.json and reused by every setting)
const pool = truth.items.filter((item) => !item.extraKind);
const picked = [];
for (let i = 0; picked.length < 20; i += 1) picked.push(pool[Math.floor((i + 0.5) * pool.length / 20)]);
const descFile = `${outDir}/descriptions.json`;
let descriptions;
if (existsSync(descFile)) descriptions = JSON.parse(readFileSync(descFile, "utf8")); else {
  const base = openRouterTextModel({ OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY ?? "proxy-injected", AI_MODELS_ENABLED: "true" }, undefined, brief);
  descriptions = await base.suggestDescriptions(picked.map((item, index) => ({ key: `i${index + 1}`, name: item.name, section: item.section })), ["en"], { batch: false });
  writeFileSync(descFile, JSON.stringify(descriptions, null, 1));
}
const entries = picked.map((item, index) => {
  const key = `i${index + 1}`, description = index % 2 === 1 ? descriptions.find((d) => d.key === key)?.en : undefined;
  return { key, kind: "item", name: { lang: "en", text: item.name }, ...(description ? { description: { lang: "en", text: description } } : {}), context: item.section };
});

// ---- validators (production parsers already ran inside the writer; these add the page's limits and the writer prompt's own rules)
const DIGITS = /[0-9٠-٩]/, BANNED_EN = /\b(free|cozy|cosy|comfortable|best|fast|talabat|elmenus|breadfast)\b/i, BANNED_AR = /مجاني|مجانا|مريح|أفضل|افضل|سريع|سريعة|تالبات|المنيوس/;
const clean = (text) => String(text ?? "").replace(/\s+/g, " ").trim();
// Bilingual sweep and Arabic quality (plan item 5): Arabic text must pass the production Arabic rules (no Persian letters, no Latin but the brand, no stray or
// repeated letters, no run-together words); English text must hold no Arabic letters. Both are counted on every string the writers return.
const ARABIC_LETTER = /\p{Script=Arabic}/u;
const languageClean = (text, lang) => !text || (lang === "ar" ? !arabicCopyProblem(text, ["Griffin"]) : !ARABIC_LETTER.test(text));
const checks = (list) => ({ pass: list.filter(([, ok]) => ok).length, total: list.length, failed: list.filter(([, ok]) => !ok).map(([label]) => label) });
function scoreAbout(copy) {
  const list = [];
  for (const tone of TONES) for (const lang of ["ar", "en"]) {
    const about = copy.options.find((option) => option.tone === tone)?.about?.[lang];
    const tag = `${tone}.${lang}`, body = clean(about?.body), heading = clean(about?.heading);
    list.push([`${tag} present`, Boolean(body)]);
    list.push([`${tag} body<=${BRAND_TEXT_LIMITS.aboutBody}`, Boolean(body) && body.length <= BRAND_TEXT_LIMITS.aboutBody]);
    list.push([`${tag} heading<=${BRAND_TEXT_LIMITS.aboutHeading}`, !heading || heading.length <= BRAND_TEXT_LIMITS.aboutHeading]);
    const all = `${heading} ${body}`;
    list.push([`${tag} no digits`, !DIGITS.test(all)]);
    list.push([`${tag} no banned claims`, !(lang === "en" ? BANNED_EN : BANNED_AR).test(all)]);
    list.push([`${tag} one language`, languageClean(heading, lang) && languageClean(body, lang)]);
  }
  return checks(list);
}
function scoreServices(copy) {
  const list = [];
  for (const tone of TONES) for (const lang of ["ar", "en"]) for (const service of SERVICES) {
    const card = copy.options.find((option) => option.tone === tone)?.services?.find((entry) => entry.id === service.id)?.[lang];
    const tag = `${tone}.${lang}.${service.id}`, title = clean(card?.title), description = clean(card?.description), label = clean(card?.actionLabel);
    list.push([`${tag} present`, Boolean(title && description)]);
    list.push([`${tag} title<=${BRAND_TEXT_LIMITS.serviceTitle}`, Boolean(title) && title.length <= BRAND_TEXT_LIMITS.serviceTitle]);
    list.push([`${tag} desc<=${BRAND_TEXT_LIMITS.serviceDescription}`, Boolean(description) && description.length <= BRAND_TEXT_LIMITS.serviceDescription]);
    list.push([`${tag} label<=${MAX_CTA_LABEL_LENGTH}`, !label || label.length <= MAX_CTA_LABEL_LENGTH]);
    list.push([`${tag} no digits/banned`, !DIGITS.test(`${title} ${description}`) && !(lang === "en" ? BANNED_EN : BANNED_AR).test(`${title} ${description}`)]);
    list.push([`${tag} one language`, [title, description, label].every((text) => languageClean(text, lang))]);
  }
  return checks(list);
}
function scoreTranslate(written) {
  const list = [];
  for (const entry of entries) {
    const got = written.find((item) => item.key === entry.key);
    list.push([`${entry.key} name`, Boolean(got?.name)]);
    if (entry.description) list.push([`${entry.key} description`, Boolean(got?.description)]);
    const source = `${entry.name.text} ${entry.description?.text ?? ""}`, sourceDigits = (source.match(/[0-9]+/g) ?? []).join(",");
    // the writer answers in Arabic for an English source; a skipped description is allowed (the prompt asks to skip when unsure) and counted apart
    list.push([`${entry.key} clean Arabic`, languageClean(clean(got?.name), "ar") && languageClean(clean(got?.description), "ar")]);
    if (entry.description && got?.description) list.push([`${entry.key} description at most 2x source`, clean(got.description).length <= 2 * entry.description.text.length]);
    list.push([`${entry.key} no new digits`, ((`${got?.name ?? ""} ${got?.description ?? ""}`.match(/[0-9]+/g) ?? []).join(",")) === sourceDigits]);
  }
  return checks(list);
}

// ---- run
const slot = (usage) => ({ calls: usage.length, seconds: usage.reduce((sum, entry) => sum + entry.ms, 0) / 1000, cost: usage.reduce((sum, entry) => sum + (entry.costUsd ?? 0), 0), out: usage.reduce((sum, entry) => sum + entry.completionTokens, 0), reasoning: usage.reduce((sum, entry) => sum + (entry.reasoningTokens ?? 0), 0), truncated: usage.filter((entry) => entry.truncated).length, errors: usage.filter((entry) => entry.error).length, errorTexts: usage.filter((entry) => entry.error).map((entry) => entry.error.slice(0, 80)) });
async function once(setting) {
  const usage = [], meter = { record: (entry) => usage.push(entry) };
  const model = openRouterTextModel({ OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY ?? "proxy-injected", AI_MODELS_ENABLED: "true", MODEL_EFFORT: setting.effort, MODEL_TEMP: setting.temp, ...(setting.schema ? { MODEL_SCHEMA: setting.schema } : {}) }, meter, brief);
  const started = Date.now();
  const settle = (promise) => promise.catch((error) => ({ failed: String(error?.name ?? error) }));
  const [about, services, translate] = await Promise.all([settle(model.writeBrandCopy(aboutInput, { batch: false })), settle(model.writeBrandCopy(servicesInput, { batch: false })), settle(model.writeOtherLanguage(entries, { tone: "friendly", languageStyle: "both" }, { batch: false }))]);
  const empty = { options: [] };
  return { setting: setting.name, about, services, translate,
    score: { about: scoreAbout(about.failed ? empty : about), services: scoreServices(services.failed ? empty : services), translate: scoreTranslate(Array.isArray(translate) ? translate : []) },
    usage: slot(usage), wall: (Date.now() - started) / 1000 };
}
const jobs = SETTINGS.flatMap((setting) => Array.from({ length: RUNS }, (_, run) => ({ setting, run: run + 1 })));
const results = await Promise.all(jobs.map(async (job) => ({ ...job, result: await once(job.setting) })));

// ---- blind files: random letter per setting
const letters = ["A", "B", "C", "D", "E", "F"].slice(0, SETTINGS.length), order = [...SETTINGS.keys()];
for (let i = order.length - 1; i > 0; i -= 1) { const j = randomInt(i + 1); [order[i], order[j]] = [order[j], order[i]]; }
const labelOf = new Map(order.map((settingIndex, position) => [SETTINGS[settingIndex].name, letters[position]]));
const key = Object.fromEntries([...labelOf].map(([name, letter]) => [letter, name]));
const shown = (text) => String(text ?? "").replace(/\n+/g, " ");
let md = "# Copy comparison (blind): each label is one setting, 1/2 are the two runs of each. Same inputs everywhere.\n\n## Inputs\n- Brand writer: Griffin, tones friendly + premium, Arabic + English; owner text: " + ownerText[0] + "; amenities wifi, delivery, takeaway; services: " + SERVICES.map((s) => s.name).join(", ") + "\n- Translation (English to Arabic), 20 Griffin menu entries:\n" + entries.map((e) => `  - ${e.key}: ${e.name.text}${e.description ? ` | ${e.description.text}` : ""} (${e.context})`).join("\n") + "\n";
for (const letter of letters) for (let run = 1; run <= RUNS; run += 1) {
  const item = results.find((r) => labelOf.get(r.setting.name) === letter && r.run === run).result;
  md += `\n---\n\n## ${letter}${run}\n\n### About\n`;
  if (item.about.failed) md += "(call failed)\n"; else for (const tone of TONES) for (const lang of ["en", "ar"]) { const a = item.about.options.find((o) => o.tone === tone)?.about?.[lang]; md += `- ${tone} ${lang}: ${a ? `[${shown(a.heading)}] ${shown(a.body)}` : "(none)"}\n`; }
  md += "\n### Services\n";
  if (item.services.failed) md += "(call failed)\n"; else for (const tone of TONES) for (const service of SERVICES) for (const lang of ["en", "ar"]) { const c = item.services.options.find((o) => o.tone === tone)?.services?.find((s) => s.id === service.id)?.[lang]; md += `- ${tone} ${service.id} ${lang}: ${c ? `${shown(c.title)} | ${shown(c.description)}${c.actionLabel ? ` | [${shown(c.actionLabel)}]` : ""}` : "(none)"}\n`; }
  md += "\n### Translations (English to Arabic)\n";
  if (!Array.isArray(item.translate)) md += "(call failed)\n"; else for (const entry of entries) { const w = item.translate.find((x) => x.key === entry.key); md += `- ${entry.key} ${entry.name.text}: ${w?.name ?? "(none)"}${entry.description ? ` | ${w?.description ?? "(none)"}` : ""}\n`; }
}
writeFileSync(`${outDir}/copy.md`, md);
writeFileSync(`${outDir}/key.json`, JSON.stringify(key, null, 1));
writeFileSync(`${outDir}/copy-results.json`, JSON.stringify(results.map((r) => ({ label: `${labelOf.get(r.setting.name)}${r.run}`, setting: r.setting.name, score: r.result.score, usage: r.result.usage, wall: r.result.wall, failedCalls: ["about", "services"].filter((k) => r.result[k].failed).concat(Array.isArray(r.result.translate) ? [] : ["translate"]) })), null, 1));
// summary per setting (no copy shown)
for (const setting of SETTINGS) {
  const mine = results.filter((r) => r.setting.name === setting.name).map((r) => r.result);
  const sum = (pick) => mine.reduce((acc, r) => ({ pass: acc.pass + pick(r).pass, total: acc.total + pick(r).total }), { pass: 0, total: 0 });
  const rate = (s) => `${s.pass}/${s.total} (${(100 * s.pass / s.total).toFixed(1)}%)`;
  const all = sum((r) => ({ pass: r.score.about.pass + r.score.services.pass + r.score.translate.pass, total: r.score.about.total + r.score.services.total + r.score.translate.total }));
  const cost = mine.reduce((a, r) => a + r.usage.cost, 0), secs = mine.map((r) => r.wall.toFixed(0)).join("/"), reasoning = mine.reduce((a, r) => a + r.usage.reasoning, 0), trunc = mine.reduce((a, r) => a + r.usage.truncated, 0), err = mine.reduce((a, r) => a + r.usage.errors, 0);
  console.log(`${setting.name.padEnd(14)} about ${rate(sum((r) => r.score.about))}  services ${rate(sum((r) => r.score.services))}  translate ${rate(sum((r) => r.score.translate))}  ALL ${rate(all)}  cost/run $${(cost / mine.length).toFixed(4)}  wall ${secs}s  reasoning ${reasoning}  truncated ${trunc}  errors ${err}`);
}
for (const r of results) { const f = [...r.result.score.about.failed, ...r.result.score.services.failed, ...r.result.score.translate.failed]; if (f.length) console.log(`${r.setting.name} run${r.run} failed: ${f.slice(0, 6).join("; ")}${f.length > 6 ? ` (+${f.length - 6})` : ""}`); }
