// Scoring of a menu read against ground-truth.json (shared by eval.mjs and rescore.mjs): items found, names, prices, sections, sizes, add-ons, repeats, wrong extras.
// Catalog shapes it reads: row.options[].values[] = { label, priceMinorDelta } (a size's delta is added to the row's base price); addOns[].group.values[] = { label, priceMinorDelta }
// (an add-on's price is its delta); the written section heading is bilingual ("سور دوه SOURDOUGH"), so a section is compared by its Latin part and by the whole heading.
const fold = (text) => String(text ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\u0600-\u06ff]+/g, " ").trim();
const lev = (a, b) => { const row = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i += 1) { let prev = row[0]; row[0] = i; for (let j = 1; j <= b.length; j += 1) { const keep = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = keep; } } return row[b.length]; };
export const sim = (a, b) => { const x = fold(a), y = fold(b); if (!x || !y) return 0; const ratio = 1 - lev(x, y) / Math.max(x.length, y.length); const [short, long] = x.length <= y.length ? [x, y] : [y, x]; return short.length >= 5 && long.includes(short) ? Math.max(ratio, 0.85) : ratio; };
export const sectionSim = (wanted, heading) => Math.max(sim(wanted, heading), sim(wanted, String(heading ?? "").replace(/[\u0600-\u06ff]+/g, " ")));
const near = (a, b) => a !== null && a !== undefined && Math.abs(a - b) < 0.011;
const labelsOf = (value) => [value.label?.en, value.label?.ar];

// The prices a size choice makes: the row's base price plus each value's delta (the catalog stores sizes as deltas, so 64.99 is 49.99 + 15).
export function sizePrices(row) {
  const prices = new Set(row.price === null ? [] : [row.price]);
  for (const group of row.options ?? []) for (const value of group.values ?? []) if (row.price !== null) prices.add(Math.round((row.price + (value.priceMinorDelta ?? 0) / 100) * 100) / 100);
  return [...prices];
}
export const addOnValues = (addOns) => addOns.flatMap((add) => add.group.values ?? []);

export function scoreMenu(truth, result) {
  const rows = result.rows.map((row) => ({ section: row.values.section, nameEn: row.values["name EN"], nameAr: row.values["name AR"], price: row.values.price === "" ? null : Number(row.values.price), options: row.options ?? [], unsure: row.unsure }));
  const addOns = result.addOns ?? [];
  const pairs = [];
  truth.items.forEach((item, t) => rows.forEach((row, r) => {
    const name = Math.max(sim(item.name, row.nameEn), sim(item.name, row.nameAr));
    if (name < 0.8) return;
    pairs.push({ t, r, name, score: name + (sectionSim(item.section, row.section) >= 0.6 ? 0.5 : 0) + (near(row.price, item.price) ? 0.3 : 0) });
  }));
  pairs.sort((a, b) => b.score - a.score);
  const takenT = new Map(), takenR = new Map();
  for (const pair of pairs) if (!takenT.has(pair.t) && !takenR.has(pair.r)) { takenT.set(pair.t, pair); takenR.set(pair.r, pair); }
  const score = { items: truth.items.length, found: 0, nameEnRight: 0, nameArPresent: 0, priceRight: 0, sizesTotal: 0, sizesRight: 0, extrasTotal: 0, extrasFound: 0, priceWrongMarked: 0, sectionRight: 0, sectionMarkedWrong: 0, sectionMarkedRight: 0 };
  const missing = [], wrongPrice = [];
  truth.items.forEach((item, t) => {
    const pair = takenT.get(t);
    if (item.extraKind) score.extrasTotal += 1;
    if (item.sizes) score.sizesTotal += 1;
    if (!pair) {
      const asAddOn = item.extraKind && addOnValues(addOns).some((value) => labelsOf(value).some((label) => sim(item.name, label) >= 0.8));
      if (asAddOn) { score.extrasFound += 1; score.found += 1; } else missing.push(`${item.image}/${item.section}/${item.name}`);
      return;
    }
    const row = rows[pair.r];
    score.found += 1;
    if (item.extraKind) score.extrasFound += 1;
    if (sim(item.name, row.nameEn) >= 0.9) score.nameEnRight += 1;
    if (row.nameAr) score.nameArPresent += 1;
    if (near(row.price, item.price)) score.priceRight += 1; else { wrongPrice.push(`${item.name}: got ${row.price} want ${item.price}`); if (row.unsure.includes("price")) score.priceWrongMarked += 1; }
    const sectionOk = sectionSim(item.section, row.section) >= 0.6;
    if (sectionOk) score.sectionRight += 1;
    if (row.unsure.includes("section")) score[sectionOk ? "sectionMarkedRight" : "sectionMarkedWrong"] += 1;
    if (item.sizes) { const prices = sizePrices(row); if (Object.values(item.sizes).every((value) => prices.some((price) => near(price, value)))) score.sizesRight += 1; }
  });
  // A row that matches no unmatched item: a repeat when it names an item that already matched (same name and section), else a wrong extra.
  const repeats = [], extras = [];
  rows.forEach((row, r) => {
    if (takenR.has(r)) return;
    const twin = truth.items.findIndex((item, t) => Math.max(sim(item.name, row.nameEn), sim(item.name, row.nameAr)) >= 0.8 && sectionSim(item.section, row.section) >= 0.6 && takenT.has(t));
    (twin >= 0 ? repeats : extras).push(`${row.section}/${row.nameEn || row.nameAr}/${row.price}`);
  });
  score.repeats = repeats.length; score.wrongExtras = extras.length; score.rows = rows.length; score.addOnGroups = addOns.length; score.addOnChoices = addOnValues(addOns).length;
  score.rowsUnsure = rows.filter((row) => row.unsure.length).length;
  return { score, rows, missing, wrongPrice, repeats, extras };
}
