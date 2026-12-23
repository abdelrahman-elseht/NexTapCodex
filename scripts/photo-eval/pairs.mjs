// Same-dish pair eval (see README.md): asks the production same-dish check (openRouterTextModel().sameDish, the more-photo check) LIVE about pairs of photos
// from the key, and prints how its "same" answers split by confidence for pairs the key calls the same item and pairs it calls different items, so the
// bar (SAME_DISH_CONFIDENCE, onboarding/photo-key-round.ts) is set from data: a bar is safe only when no different-item pair reaches it.
// Pairs: every two "exact" photos of one item (up to 3 per item), and, for different items, the first exact photo of each two items of one section (hard
// look-alikes first: items sharing a name word), at most MAX_NEGATIVE (default 40). REPEAT=n asks each pair n times (run-to-run spread).
// Usage: ./pairs.sh <photos-dir> <key.json> <out.json>. Live models: NODE_USE_ENV_PROXY=1 AI_MODELS_ENABLED=true. Never prints headers or keys.
import { readFileSync, writeFileSync } from "node:fs";
import { openRouterTextModel } from "SRC/bot/openrouter";

const [photosDir, keyFile, outFile] = [process.env.PHOTOS, process.env.KEY, process.env.OUT];
const key = JSON.parse(readFileSync(keyFile, "utf8"));
const repeat = Math.max(1, Number(process.env.REPEAT ?? 1));
const maxNegative = Number(process.env.MAX_NEGATIVE ?? 40);
const costs = [];
const meter = { record: (entry) => { costs.push(entry.costUsd ?? 0); } };
const glm = openRouterTextModel({ OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY ?? "proxy-injected", AI_MODELS_ENABLED: "true" }, meter);
const imageOf = (file) => { const bytes = readFileSync(`${photosDir}/${file}`); return { bytes: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), mimeType: "image/jpeg" }; };

const exact = Object.entries(key.photos).filter(([, entry]) => entry.quality === "exact");
const byItem = new Map();
for (const [file, entry] of exact) { const list = byItem.get(entry.item) ?? []; list.push({ file, section: entry.section }); byItem.set(entry.item, list); }
const pairs = [];
for (const [item, list] of byItem) for (let a = 0; a < Math.min(list.length, 3); a++) for (let b = a + 1; b < Math.min(list.length, 3); b++) pairs.push({ main: list[a].file, extra: list[b].file, truth: "same", items: [item, item] });
const words = (name) => new Set(name.toLowerCase().split(/[^a-z]+/).filter((word) => word.length > 2));
const negatives = [];
const items = [...byItem.entries()];
for (let a = 0; a < items.length; a++) for (let b = a + 1; b < items.length; b++) {
  const [first, firstList] = items[a], [second, secondList] = items[b];
  if (firstList[0].section !== secondList[0].section) continue;
  const shared = [...words(first)].some((word) => words(second).has(word));
  negatives.push({ main: firstList[0].file, extra: secondList[0].file, truth: "different", items: [first, second], shared });
}
negatives.sort((x, y) => Number(y.shared) - Number(x.shared));
pairs.push(...negatives.slice(0, maxNegative));

const results = [];
for (let start = 0; start < pairs.length; start += 3) {
  await Promise.all(pairs.slice(start, start + 3).map(async (pair) => {
    for (let round = 0; round < repeat; round++) {
      const answer = await glm.sameDish(imageOf(pair.main), imageOf(pair.extra), { batch: false }).catch(() => null);
      results.push({ ...pair, round, same: answer?.same ?? null, confidence: answer?.confidence ?? null });
    }
  }));
}
writeFileSync(outFile, JSON.stringify({ results }, null, 1));
for (const bar of [0.5, 0.6, 0.7, 0.8, 0.9]) {
  const yes = (truth) => results.filter((row) => row.truth === truth && row.same === true && row.confidence >= bar).length;
  const all = (truth) => results.filter((row) => row.truth === truth).length;
  console.log(`bar ${bar}: same-item pairs passed ${yes("same")}/${all("same")} | DIFFERENT-item pairs passed ${yes("different")}/${all("different")}`);
}
console.log(`answers: ${results.length}, unsure ${results.filter((row) => row.same === null).length}, cost $${costs.reduce((a, b) => a + b, 0).toFixed(4)}`);
for (const row of results.filter((entry) => entry.truth === "different" && entry.same === true)) console.log(`different but called same: ${row.main} (${row.items[0]}) vs ${row.extra} (${row.items[1]}) at ${row.confidence}`);
