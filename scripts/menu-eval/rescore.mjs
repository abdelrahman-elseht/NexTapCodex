// Re-scores saved runs with the current scoring: node rescore.mjs run1/result.json ...  (files holding { result: { rows, addOns } } or { rows, addOns }).
import { readFileSync } from "node:fs";
import { scoreMenu } from "./score.mjs";

const truth = JSON.parse(readFileSync(new URL("./ground-truth.json", import.meta.url), "utf8"));
for (const file of process.argv.slice(2)) {
  const saved = JSON.parse(readFileSync(file, "utf8"));
  const { score, wrongPrice, missing } = scoreMenu(truth, saved.result ?? saved);
  console.log(`${file}: found ${score.found}/${score.items}, price right ${score.priceRight}, sizes ${score.sizesRight}/${score.sizesTotal}, extras ${score.extrasFound}/${score.extrasTotal}, add-on choices ${score.addOnChoices}, section right ${score.sectionRight}/${score.found}, wrong prices ${wrongPrice.length}, missing ${missing.length}, unsure rows ${score.rowsUnsure}`);
}
