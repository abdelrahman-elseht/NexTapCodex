# Menu-reading eval

Runs the real `readMenu` (guard, GLM read, review, other-language writer) against the live models on the ten Griffin café menu screenshots (1125 x 2436 phone screenshots, 215 items) and scores the rows against `ground-truth.json` (read by eye: section, English name as printed, price, S/D sizes, the Extras and their kind).

## Run it

The screenshots are not in the repository. Put them in `scripts/menu-eval/photos/` as `menu-01.png` ... `menu-10.png` (git-ignored; ask the owner for the originals, or any ten screenshots of the same menu in the same order).

```bash
export NODE_USE_ENV_PROXY=1 OPENROUTER_API_KEY=... AI_MODELS_ENABLED=true   # live models; the harness never prints headers or keys
scripts/menu-eval/run.sh scripts/menu-eval/photos scripts/menu-eval/out/run1.json [path-to-another-worker-src]
```

A run takes about a minute and costs about half a cent. The browser's reading copy is reproduced with `sharp` in `prepare.mjs` (long side 1568, JPEG at most 600,000 bytes; `PREP=whole`, the default, sends each screenshot as one copy).

## Reading the output

- Quality: `found` (a row matched an item by name, one-to-one, section and price break ties; an Extras item also counts when it came back as an add-on choice), `name EN right`, `name AR present` (the menu is English, so the writer's Arabic is only counted), `price right` (exact to the piastre), `sizes` (both S and D prices on the row), `extras`, `repeats` (a row naming an item that already matched), `wrong extras` (a row that matches nothing), and what the review marked: wrong prices marked for the owner, section marks.
- Cost: calls, input and output tokens and dollars per purpose (`menu.guard`, `menu.read`, `menu.review`, `menu.translate`) and in total, and the providers that served the GLM calls. The output JSON also holds every call, the missing items and the wrong prices.

Runs differ: GLM is served by a different provider on each call (price routing), so compare at least two runs of each setting. A change keeps only if items found and prices right do not fall below the baseline runs and the total is lower.

## History (ten screenshots, two to four runs per setting)

| Setting | found | price right | AR present | cost |
| --- | --- | --- | --- | --- |
| Baseline (no routing) | 203-208 | 190-198 | 104-208 (one timeout) | $0.0106-0.0117 |
| GLM routed to the cheapest provider | 204 | 192-197 | 204 | $0.0077-0.0079 |
| + review asks the section only of rows with no heading | 197-207 | 191-200 | two runs lost calls to the 20 s timeout | $0.0049-0.0051 |
| + compact GLM answers, 40 s for the long answers (kept) | 207-208 | 195-203 | 207-208 | $0.0056-0.0058 |
