// Fresh-design photo eval (design doc "NexTap photo matching: a fresh design"). It does not use the production matcher and changes nothing in the Worker.
// MODE=flat (default, option C): look 1, one d1 call: "is this from this section?", "which item?" over ALL the section's items (shuffled), "is it one of
//   these items?"; look 2, one d1 call: "which item?" over look 1's top 5 plus "none of these", in another order. Auto only when both looks pick the same item,
//   the section and listed answers are yes, and look 2 clears the bar.
// MODE=flatdesc: the same, with each item's visible traits after its name (written once per section by GLM, text only). DESC=1 does nothing with MODE=flat.
// MODE=layered (the owner's proposal, 2026-12-21): GLM writes 2 to 4 look-alike groups per section, each with its visible traits, and each item's traits.
//   Step 1, one d1 call: which group's traits does the photo show, or "none of these" (wrong section or decoy). Step 2, one d1 call: which item of that
//   group (name and traits), or "none of these". Auto only when both steps clear the bar. A group of one item still gets step 2 (that item or none), since a 2026-12-21 run placed a Mocha on a one-item group's French Coffee.
// MODE=rounds (the owner's proposal 2, 2026-12-21): the items in a shuffled order, cut into rounds of 5. Round 1: one of these 5, or none of these? A pick
//   ends it; "none" goes on to the next round; none in every round means not in this section. One d1 call per round, one after the other.
// MODE=tournament (rounds, improved): every round is asked at once, then a final round over each round's winner (and its runner-up at 0.2 or more) plus
//   "none of these", in a new order, so an early round can't lock in a look-alike when the real item sits in a later round.
// Merged by default (MERGE=0 turns it off), in every mode: flavour families (flavour-families.ts) are merged into one item each first, and a photo placed or suggested on a merged item gets one
//   more d1 call for its flavour. The flavour is scored apart and never changes the placement.
// Several bars are printed from the same answers, so one run shows the trade-off without new calls.
// Usage: ./fresh.sh <photos-dir> <key.json> <out.json>   SEED=<text> sets the option order. TRAITS_STORE=<file> keeps GLM's traits so runs share them.
// FAKE=1 runs with random answers and no model call (only to check that it runs). Never prints headers or keys.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { openRouterDecisionModel, DEFAULT_TEXT_MODEL } from "SRC/bot/openrouter";
import { chat } from "SRC/bot/openrouter-call";
import { flavourFamilies } from "SRC/onboarding/flavour-families";

const [photosDir, keyFile, outFile] = [process.env.PHOTOS, process.env.KEY, process.env.OUT];
const seed = process.env.SEED ?? "a";
const MODE = process.env.MODE || "flat";
// The menu is merged by default, as in the product: one item per dish with its flavours under it (owner, 2026-12-21). MERGE=0 keeps every name separate.
const MERGED = process.env.MERGE !== "0";
if (!["flat", "flatdesc", "layered", "rounds", "tournament"].includes(MODE)) throw new Error(`MODE must be flat, flatdesc, layered, rounds or tournament, not ${MODE}`);
const rawKey = JSON.parse(readFileSync(keyFile, "utf8"));
// ONE_SECTION=1: every section's items in one list and every photo uploaded to it, to test a big category (the fair set's four sections give 27 merged
// items). Flavours are merged inside each original section first, as the product does (flavourFamilies groups by category), so "French Toast" and
// "French Coffee" stay two items. Decoys are still scored as decoys, though a decoy of one section may now be on the menu.
const ONE = "Café menu";
const key = process.env.ONE_SECTION === "1" ? { sections: { [ONE]: Object.values(rawKey.sections).flat() }, photos: Object.fromEntries(Object.entries(rawKey.photos).map(([file, entry]) => [file, { ...entry, section: ONE }])) } : rawKey;
const costs = [];
const errors = {};
const meter = { record: (entry) => { costs.push(entry.costUsd ?? 0); if (entry.error) { const kind = String(entry.error).replace(/\d{4,}/g, "#").slice(0, 60); errors[kind] = (errors[kind] ?? 0) + 1; } } };
// DECISION_MODEL=<OpenRouter id> swaps the decision model (default d1, as the product), e.g. google/gemini-decision-2, which takes the same Decisions request.
const env = { OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY ?? "proxy-injected", AI_MODELS_ENABLED: "true", ...(process.env.DECISION_MODEL ? { OPENROUTER_DECISION_MODEL: process.env.DECISION_MODEL } : {}) };
const MODEL_NAME = process.env.DECISION_MODEL || "d1 (product default)";
// FLAVOUR=inline (flat modes): each merged item's flavour question rides in look 1's call (billed once with the photo), and the answer for the item the photo
// lands on is read from it; no flavour call. Default (after): one more call after the item, as before.
const FLAVOUR_INLINE = process.env.FLAVOUR === "inline";

// Seeded order, so a run can be repeated and two seeds give two different orders (decision models lean toward the first option).
const hash = (text) => { let h = 2166136261; for (const ch of text) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const shuffled = (list, salt) => { let s = hash(`${seed}|${salt}`); const rand = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const out = [...list]; for (let i = out.length - 1; i > 0; i -= 1) { const j = Math.floor(rand() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; } return out; };
const top = (answers, id) => [...(answers.find((a) => a.questionId === id)?.ranked ?? [])].sort((a, b) => b.confidence - a.confidence);
const prob = (ranked, optionId) => ranked.find((r) => r.optionId === optionId)?.confidence ?? 0;

// A failed or 429 call is asked again up to 3 times, 2, 4 and 8 seconds apart (a busy provider, not an answer). Every try is on the meter.
const withRetry = (call) => async (...args) => { for (let attempt = 0; ; attempt += 1) { try { return await call(...args); } catch (error) { if (attempt >= 3) throw error; await new Promise((resolve) => setTimeout(resolve, 2000 * 2 ** attempt)); } } };
const fakeClassify = async (input) => { meter.record({ costUsd: 0 }); return input.questions.map((q) => { const r = shuffled(q.options.map((o) => o.id), q.prompt + input.bytesSalt); const w = r.map((_, i) => 1 / (i + 1) ** 3); const sum = w.reduce((a, b) => a + b, 0); return { questionId: q.id, ranked: r.map((optionId, i) => ({ optionId, confidence: w[i] / sum })) }; }); };
const real = openRouterDecisionModel(env, meter);
const classify = withRetry(process.env.FAKE ? fakeClassify : (input) => real.classify(input));

// ---- the section's items, merged into flavour families unless MERGE=0. An entry is right when any of its members is accepted.
function entriesOf(section, names) {
  const slug = (name) => `${section}|${name}`;
  if (!MERGED) return names.map((name) => ({ name, members: [name], flavours: null }));
  const items = names.map((name) => ({ id: slug(name), title: { en: name }, priceMinor: 1000, sectionIds: ["s"], categoryIds: ["s"], options: [], visible: true, priceVisible: true }));
  const taken = new Set(), out = [];
  for (const family of flavourFamilies(items, "en")) {
    const members = family.members.map((member) => names.find((name) => slug(name) === member.id));
    members.forEach((name) => taken.add(name));
    out.push({ name: family.base.en || members[0], members, flavours: family.members.map((member, index) => ({ flavour: member.flavour.en || members[index], name: members[index] })) });
  }
  for (const name of names) if (!taken.has(name)) out.push({ name, members: [name], flavours: null });
  return out;
}

// ---- GLM writes each item's visible traits and the look-alike groups, once per section (kept in TRAITS_STORE, so every run and mode uses the same words).
const storeFile = process.env.TRAITS_STORE;
const store = storeFile && existsSync(storeFile) ? JSON.parse(readFileSync(storeFile, "utf8")) : {};
const TRAITS_SYSTEM = "You know cafe and restaurant menus well. You describe what a photo of each menu item usually shows, so that a person could tell the items apart by looking. Answer in JSON only.";
// With descriptions (MODE=flatdesc, or DESC=1 with rounds or tournament) GLM also writes each item's common name and, for each pair of items that look
// alike in a photo, the visible sign of each one. A stored answer without them (written for layered) is asked again.
const DESC = MODE === "flatdesc" || (process.env.DESC === "1" && (MODE === "rounds" || MODE === "tournament"));
async function traitsOf(section, entries) {
  const names = entries.map((entry) => entry.name);
  const id = `${section}|${names.join("|")}`;
  if (store[id] && (store[id].pairs || !DESC)) return store[id];
  if (process.env.FAKE) {
    const groups = []; for (let i = 0; i < names.length; i += 5) groups.push({ traits: `fake traits ${i / 5}`, items: names.slice(i, i + 5) });
    const pairs = names.length > 1 ? [{ a: names[0], b: names[names.length - 1], a_sign: "fake sign a", b_sign: "fake sign b" }] : [];
    return (store[id] = { items: Object.fromEntries(names.map((name) => [name, `fake look of ${name}`])), aka: {}, pairs, groups });
  }
  const ask = `Menu section: "${section}". Items: ${JSON.stringify(names)}.
1. For every item, write what a photo of it usually shows that a person can see: the cup or plate, colours, layers, topping, texture, size. At most 15 words. No prices, no taste.
2. ${names.length <= 3 ? "Put every item in a group of its own." : "Put the items into 2 to 4 groups of items that look alike in a photo. Every item in exactly one group, at most 6 items in a group."} For every group write the visible traits that its items share and the other groups' items do not, in at most 15 words.
3. For any item whose menu name is a local, brand or spelling variant, give the common name a cafe customer would know (for example "Basque burnt cheesecake" for "San Sebastian"). Leave it out when the menu name is already the common name.
4. List the pairs of items that are easy to confuse in a photo (at most 12 pairs). For each pair, write the one visible sign of each item that tells it apart from the other, in at most 12 words each, such as foam height, cup size, colour or topping.
Answer exactly: {"items": {"<item name>": "<traits>"}, "groups": [{"traits": "<traits>", "items": ["<item name>"]}], "aka": {"<item name>": "<common name>"}, "pairs": [{"a": "<item name>", "b": "<item name>", "a_sign": "<sign of a>", "b_sign": "<sign of b>"}]}. Use the item names exactly as given.`;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const answer = await withRetry(() => chat(env, DEFAULT_TEXT_MODEL, TRAITS_SYSTEM, [{ type: "text", text: ask }], meter, { maxTokens: 6000, reasoningEffort: "medium" }, "photo.fresh.traits", undefined, attempt > 0))();
    const items = answer?.items, groups = answer?.groups;
    const grouped = Array.isArray(groups) ? groups.flatMap((group) => Array.isArray(group?.items) ? group.items : []) : [];
    const valid = items && names.every((name) => typeof items[name] === "string" && items[name].trim())
      && Array.isArray(groups) && groups.length >= 1 && groups.every((group) => typeof group.traits === "string" && group.traits.trim() && group.items.length >= 1 && group.items.length <= 6)
      && grouped.length === names.length && names.every((name) => grouped.includes(name));
    const text = (value) => typeof value === "string" && value.trim() ? value.trim() : null;
    const aka = Object.fromEntries(names.flatMap((name) => text(answer?.aka?.[name]) && text(answer.aka[name]).toLowerCase() !== name.toLowerCase() ? [[name, text(answer.aka[name])]] : []));
    const pairs = (Array.isArray(answer?.pairs) ? answer.pairs : []).filter((pair) => names.includes(pair?.a) && names.includes(pair?.b) && pair.a !== pair.b && text(pair.a_sign) && text(pair.b_sign))
      .slice(0, 12).map((pair) => ({ a: pair.a, b: pair.b, a_sign: text(pair.a_sign), b_sign: text(pair.b_sign) }));
    if (valid) { store[id] = { items: Object.fromEntries(names.map((name) => [name, items[name].trim()])), aka, pairs, groups: groups.map((group) => ({ traits: group.traits.trim(), items: group.items })) }; if (storeFile) writeFileSync(storeFile, JSON.stringify(store, null, 1)); return store[id]; }
  }
  throw new Error(`GLM gave no valid traits for ${section}`);
}

const NONE_LABEL = "None of these: the photo shows a different food or drink";
// An option's label: the name, its common name, its look, and for each look-alike in the same question only this item's own sign (shared wording pulls
// probability toward both options). Layered uses name and look only, as it was run.
const labelOf = (name, traits, present = []) => {
  if (!traits) return name;
  if (!DESC) return `${name}: ${traits.items[name]}`;
  const signs = (traits.pairs ?? []).flatMap((pair) => pair.a === name && present.includes(pair.b) ? [`unlike ${pair.b}: ${pair.a_sign}`] : pair.b === name && present.includes(pair.a) ? [`unlike ${pair.a}: ${pair.b_sign}`] : []);
  return `${name}${traits.aka?.[name] ? ` (${traits.aka[name]})` : ""}: ${traits.items[name]}${signs.length ? `; ${signs.join("; ")}` : ""}`;
};

async function lookFlat(section, entries, traits, file, image, bytesSalt) {
  const names = entries.map((entry) => entry.name);
  const families = FLAVOUR_INLINE ? entries.filter((entry) => entry.flavours) : [];
  const first = await classify({ image, bytesSalt, purpose: "photo.fresh.look1", questions: [
    { id: "fit", prompt: `Is this photo of a food or drink of the kind a café sells in its "${section}" menu section?`, options: [
      { id: "yes", label: `The photo shows a food or drink of the kind sold in the "${section}" section` },
      { id: "no", label: "The photo shows something else: another kind of food or drink, a place, a menu page, a logo, or a person" }] },
    // d1 refuses a choice with one option (HTTP 422), so a one-item section also gets "none of these" here
    { id: "item", prompt: `Which item from the café's "${section}" menu section is shown in this photo?`, options: [...shuffled(names, `${file}|1`).map((name) => ({ id: name, label: labelOf(name, traits, names) })), ...(names.length < 2 ? [{ id: "none", label: NONE_LABEL }] : [])] },
    { id: "listed", prompt: `Is the food or drink in this photo one of these menu items: ${names.join(", ")}?`, options: [
      { id: "yes", label: "It is one of the listed menu items" },
      { id: "no", label: "It is a different food or drink that is not in the list, even if it looks similar to one" }] },
    ...families.map((family) => ({ id: `flavour:${family.name}`, prompt: `If this photo shows ${family.name}, which flavour of ${family.name} is it?`,
      options: shuffled(family.flavours, `${file}|f`).map((entry) => ({ id: entry.name, label: entry.flavour })) })),
  ] });
  const ranked1 = top(first, "item");
  const flavours = Object.fromEntries(families.map((family) => [family.name, top(first, `flavour:${family.name}`).slice(0, 3)]));
  const shortlist = ranked1.filter((r) => r.optionId !== "none").slice(0, 5).map((r) => r.optionId);
  const second = shortlist.length ? await classify({ image, bytesSalt, purpose: "photo.fresh.look2", questions: [
    { id: "item", prompt: `Which of these "${section}" menu items is shown in this photo?`, options: [
      ...shuffled(shortlist, `${file}|2`).map((name) => ({ id: name, label: labelOf(name, traits, shortlist) })), { id: "none", label: NONE_LABEL }] },
  ] }) : [];
  return { fit: prob(top(first, "fit"), "yes"), listed: prob(top(first, "listed"), "yes"), look1: ranked1.slice(0, 10), look2: top(second, "item").slice(0, 6), ...(families.length ? { flavours } : {}) };
}

async function lookLayered(section, entries, traits, file, image, bytesSalt) {
  const groups = traits.groups.map((group, index) => ({ id: `group${index + 1}`, ...group }));
  const first = await classify({ image, bytesSalt, purpose: "photo.fresh.group", questions: [
    { id: "group", prompt: `This photo was uploaded to the café's "${section}" menu section. Which description fits what the photo shows?`, options: [
      ...shuffled(groups, `${file}|g`).map((group) => ({ id: group.id, label: `${group.traits} (for example ${group.items.join(", ")})` })),
      { id: "none", label: `None of these: the photo shows something that is not sold in "${section}", or a place, a menu page, a logo, or a person` }] },
  ] });
  const groupRanked = top(first, "group");
  const picked = groups.find((group) => group.id === groupRanked[0]?.optionId);
  if (!picked) return { groupRanked: groupRanked.slice(0, 5), groupItems: [], itemRanked: [] };
  const second = await classify({ image, bytesSalt, purpose: "photo.fresh.item", questions: [
    { id: "item", prompt: `Which of these "${section}" menu items is shown in this photo?`, options: [
      ...shuffled(picked.items, `${file}|i`).map((name) => ({ id: name, label: labelOf(name, traits) })), { id: "none", label: NONE_LABEL }] },
  ] });
  return { groupRanked: groupRanked.slice(0, 5), groupItems: picked.items, itemRanked: top(second, "item").slice(0, 7) };
}

const ROUND_SIZE = 5;
// Rounds of 5 in a shuffled order. With descriptions, items GLM listed as look-alikes go in the same round (a cluster over 5 is split), so a round can't
// pick an item whose look-alike waits in a later round.
const roundsOf = (names, file, traits) => {
  const order = shuffled(names, `${file}|r`);
  if (!DESC || !traits?.pairs?.length) { const out = []; for (let i = 0; i < order.length; i += ROUND_SIZE) out.push(order.slice(i, i + ROUND_SIZE)); return out; }
  const parent = new Map(names.map((name) => [name, name])), find = (name) => parent.get(name) === name ? name : find(parent.get(name));
  for (const pair of traits.pairs) parent.set(find(pair.a), find(pair.b));
  const clusters = new Map(); for (const name of order) { const root = find(name); if (!clusters.has(root)) clusters.set(root, []); clusters.get(root).push(name); }
  const pieces = [...clusters.values()].flatMap((cluster) => { const out = []; for (let i = 0; i < cluster.length; i += ROUND_SIZE) out.push(cluster.slice(i, i + ROUND_SIZE)); return out; }).sort((x, y) => y.length - x.length);
  const rounds = [];
  for (const piece of pieces) { const room = rounds.find((round) => round.length + piece.length <= ROUND_SIZE); if (room) room.push(...piece); else rounds.push([...piece]); }
  return rounds;
};
const askRound = async (section, items, file, image, bytesSalt, salt, purpose, traits) => top(await classify({ image, bytesSalt, purpose, questions: [
  { id: "item", prompt: `This photo was uploaded to the café's "${section}" menu section. Which of these menu items is shown in it?`, options: [
    ...shuffled(items, `${file}|${salt}`).map((name) => ({ id: name, label: labelOf(name, traits, items) })), { id: "none", label: "None of these: the photo shows a different food or drink, a place, a menu page, a logo, or a person" }] },
] }), "item");

async function lookRounds(section, entries, traits, file, image, bytesSalt) {
  const rounds = roundsOf(entries.map((entry) => entry.name), file, traits);
  if (MODE === "rounds") {
    const asked = [];
    for (const [index, items] of rounds.entries()) {
      const ranked = await askRound(section, items, file, image, bytesSalt, `r${index}`, "photo.fresh.round", traits);
      asked.push({ items, ranked: ranked.slice(0, 6) });
      if (ranked[0] && ranked[0].optionId !== "none") return { rounds: asked, final: ranked.slice(0, 6) };
    }
    return { rounds: asked, final: asked.at(-1)?.ranked ?? [] };
  }
  const asked = await Promise.all(rounds.map(async (items, index) => ({ items, ranked: (await askRound(section, items, file, image, bytesSalt, `r${index}`, "photo.fresh.round", traits)).slice(0, 6) })));
  const finalists = [...new Set(asked.flatMap(({ ranked }) => ranked.filter((r) => r.optionId !== "none").filter((r, i) => i === 0 || r.confidence >= 0.2).slice(0, 2).map((r) => r.optionId)))];
  if (!finalists.length) return { rounds: asked, final: [{ optionId: "none", confidence: 1 }] };
  const final = await askRound(section, finalists, file, image, bytesSalt, "final", "photo.fresh.final", traits);
  return { rounds: asked, finalists, final: final.slice(0, 7) };
}

// ---- the gate in code, per bar. Returns { match: auto | suggested | none, got, candidates }.
function decide(row, bar, lead) {
  if (row.mode === "rounds" || row.mode === "tournament") {
    const [f1, f2] = row.final;
    const candidates = row.final.filter((r) => r.optionId !== "none").slice(0, 3).map((r) => r.optionId);
    if (!f1 || f1.optionId === "none") return { match: "none", candidates };
    if (f1.confidence >= bar && f1.confidence - (f2?.confidence ?? 0) >= lead) return { match: "auto", got: f1.optionId, candidates };
    return f1.confidence >= 0.5 ? { match: "suggested", got: f1.optionId, candidates } : { match: "none", candidates };
  }
  if (row.mode === "layered") {
    const [g1, g2] = row.groupRanked, [i1, i2] = row.itemRanked;
    const candidates = row.itemRanked.filter((r) => r.optionId !== "none").slice(0, 3).map((r) => r.optionId);
    if (!g1 || g1.optionId === "none" && g1.confidence >= 0.5 || i1?.optionId === "none" && i1.confidence >= 0.5 || !i1) return { match: "none", candidates };
    const clears = (a, b) => a && a.optionId !== "none" && a.confidence >= bar && a.confidence - (b?.confidence ?? 0) >= lead;
    if (clears(g1, g2) && clears(i1, i2)) return { match: "auto", got: i1.optionId, candidates };
    return g1.confidence >= 0.5 && prob(row.itemRanked, candidates[0]) >= 0.5 ? { match: "suggested", got: candidates[0], candidates } : { match: "none", candidates };
  }
  const [a1] = row.look1, [b1, b2] = row.look2;
  const candidates = row.look2.filter((r) => r.optionId !== "none").slice(0, 3).map((r) => r.optionId);
  if (row.fit < 0.5 || row.listed < 0.3 || !b1 || b1.optionId === "none" && b1.confidence >= 0.5) return { match: "none", candidates };
  const agree = a1 && a1.optionId === b1.optionId && b1.optionId !== "none";
  if (agree && row.fit >= 0.8 && row.listed >= 0.7 && b1.confidence >= bar && b1.confidence - (b2?.confidence ?? 0) >= lead) return { match: "auto", got: b1.optionId, candidates };
  const best = candidates[0];
  return best && prob(row.look2, best) >= 0.5 ? { match: "suggested", got: best, candidates } : { match: "none", candidates };
}
// Look 1 alone (flat modes): what the gate gives without look 2, to show what look 2 adds.
function decideLook1(row, bar, lead) {
  const [a1, a2] = row.look1 ?? [];
  if (!a1 || a1.optionId === "none" || row.fit < 0.8 || row.listed < 0.7 || a1.confidence < bar || a1.confidence - (a2?.confidence ?? 0) < lead) return { match: "not auto" };
  return { match: "auto", got: a1.optionId };
}

const BARS = [[0.7, 0.2], [0.8, 0.3], [0.85, 0.3], [0.9, 0.4], [0.95, 0.5]];
const rows = [];
const started = Date.now();
for (const [section, names] of Object.entries(key.sections)) {
  const files = Object.entries(key.photos).filter(([, entry]) => entry.section === section).map(([file]) => file).sort();
  if (!files.length) continue;
  const entries = section === ONE && process.env.ONE_SECTION === "1" ? Object.entries(rawKey.sections).flatMap(([original, list]) => entriesOf(original, list)) : entriesOf(section, names);
  const traits = DESC || MODE === "layered" ? await traitsOf(section, entries) : null;
  for (let start = 0; start < files.length; start += 5) {
    await Promise.all(files.slice(start, start + 5).map(async (file) => {
      const raw = readFileSync(`${photosDir}/${file}`);
      const image = { bytes: raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength), mimeType: "image/jpeg" };
      const expected = key.photos[file];
      // an entry's name is right when any of its members is accepted
      const accept = entries.filter((entry) => entry.members.some((member) => (expected.accept ?? []).includes(member))).map((entry) => entry.name);
      const base = { file, section, mode: MODE, quality: expected.quality, item: expected.item, accept, acceptMembers: expected.accept ?? [] };
      try {
        const answer = MODE === "layered" ? await lookLayered(section, entries, traits, file, image, file) : MODE === "rounds" || MODE === "tournament" ? await lookRounds(section, entries, traits, file, image, file) : await lookFlat(section, entries, traits, file, image, file);
        const row = { ...base, ...answer };
        // flavour, after the item: only for a merged item the photo is placed or suggested on at the default bar
        const d = decide(row, 0.85, 0.3), family = d.got && entries.find((entry) => entry.name === d.got && entry.flavours);
        if (family && row.flavours?.[family.name]) {
          const ranked = row.flavours[family.name];
          row.flavour = { item: family.name, got: ranked[0]?.optionId ?? null, confidence: ranked[0]?.confidence ?? 0, right: (expected.accept ?? []).includes(ranked[0]?.optionId), inline: true };
        } else if (family) {
          const answers = await classify({ image, bytesSalt: file, purpose: "photo.fresh.flavour", questions: [{ id: "flavour", prompt: `Which flavour of ${family.name} is shown in this photo?`,
            options: shuffled(family.flavours, `${file}|f`).map((entry) => ({ id: entry.name, label: entry.flavour })) }] });
          const ranked = top(answers, "flavour");
          row.flavour = { item: family.name, got: ranked[0]?.optionId ?? null, confidence: ranked[0]?.confidence ?? 0, right: (expected.accept ?? []).includes(ranked[0]?.optionId) };
        }
        rows.push(row);
      } catch (error) { rows.push({ ...base, error: String(error?.message ?? error).slice(0, 80) }); }
    }));
  }
  console.log(`${section}: ${files.length} photos${MERGED ? `, ${entries.length} items after merging` : ""}`);
}
const seconds = (Date.now() - started) / 1000;
writeFileSync(outFile, JSON.stringify({ seed, model: MODEL_NAME, flavourInline: FLAVOUR_INLINE, mode: MODE, merge: Boolean(MERGED), bars: BARS, traits: DESC || MODE === "layered" ? store : null, rows }, null, 1));

// ---- report: per bar, exact / loose / decoy counts. WRONG auto must be 0.
console.log(`\nmodel ${MODEL_NAME}, mode ${MODE}${DESC ? " + descriptions" : ""}${MERGED ? " + merge" : ""}${FLAVOUR_INLINE ? ", flavour inline" : ""}, seed ${seed}`);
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
  if (MODE === "flat" || MODE === "flatdesc") {
    const exact = rows.filter((row) => !row.error && row.quality !== "decoy").map((row) => ({ row, d: decideLook1(row, bar, lead) }));
    const decoys = rows.filter((row) => !row.error && row.quality === "decoy" && decideLook1(row, bar, lead).match === "auto").length;
    console.log(`look 1 alone: auto ok ${exact.filter(({ row, d }) => d.match === "auto" && row.accept.includes(d.got)).length} | WRONG auto ${exact.filter(({ row, d }) => d.match === "auto" && !row.accept.includes(d.got)).length + decoys} (exact and loose, decoys included)`);
  }
}
const asked = rows.filter((row) => !row.error && row.quality !== "decoy");
if (MODE === "rounds" || MODE === "tournament") {
  const inRound = (row) => row.rounds.findIndex(({ items }) => items.some((name) => row.accept.includes(name)));
  console.log(`\nrounds asked per photo: ${(rows.filter((row) => !row.error).reduce((a, row) => a + row.rounds.length, 0) / rows.filter((row) => !row.error).length).toFixed(2)}`);
  if (MODE === "rounds") console.log(`a round before the right item's round picked an item (locked in early): ${asked.filter((row) => row.mode === "rounds" && inRound(row) > 0 && row.rounds.length <= inRound(row)).length}`);
  if (MODE === "tournament") console.log(`right item among the finalists: ${asked.filter((row) => (row.finalists ?? []).some((name) => row.accept.includes(name))).length} of ${asked.length}`);
} else if (MODE === "layered") {
  const groupRight = asked.filter((row) => row.accept.some((name) => row.groupItems.includes(name))).length;
  console.log(`\nstep 1 picked the group holding the right item: ${groupRight} of ${asked.length} non-decoy photos`);
} else {
  console.log(`\nlook 1 top answer right: ${asked.filter((row) => row.accept.includes(row.look1[0]?.optionId)).length} of ${asked.length} non-decoy photos; right item in look 1's top 5: ${asked.filter((row) => row.look1.slice(0, 5).some((r) => row.accept.includes(r.optionId))).length}, top 8: ${asked.filter((row) => row.look1.slice(0, 8).some((r) => row.accept.includes(r.optionId))).length}`);
}
const flavoured = rows.filter((row) => row.flavour && row.accept.includes(row.flavour.item));
if (MERGED) console.log(`flavour asked on ${rows.filter((row) => row.flavour).length} photos; on the right item: right ${flavoured.filter((row) => row.flavour.right).length}, wrong ${flavoured.filter((row) => !row.flavour.right).length}`);
console.log(`calls ${costs.length} (${(costs.length / rows.length).toFixed(2)} per photo, GLM traits included), time/photo ${(seconds / rows.length).toFixed(2)}s (5 at a time), cost/photo $${(costs.reduce((a, b) => a + b, 0) / rows.length).toFixed(5)}, total $${costs.reduce((a, b) => a + b, 0).toFixed(4)}`);
console.log(`model call errors: ${Object.keys(errors).length ? JSON.stringify(errors) : "none"}`);
