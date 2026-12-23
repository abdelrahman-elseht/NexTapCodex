# Menu-reading eval

Runs the real `readMenu` (guard, GLM read, review, other-language writer) against the live models on the ten Griffin café menu screenshots (1125 x 2436 phone screenshots, 215 items) and scores the rows against `ground-truth.json` (read by eye: section, English name as printed, price, S/D sizes, the Extras and their kind).

## Run it

The screenshots are not in the repository. Put them in `scripts/menu-eval/photos/` as `menu-01.png` ... `menu-10.png` (git-ignored; ask the owner for the originals, or any ten screenshots of the same menu in the same order).

```bash
export NODE_USE_ENV_PROXY=1 OPENROUTER_API_KEY=... AI_MODELS_ENABLED=true   # live models; the harness never prints headers or keys
scripts/menu-eval/run.sh scripts/menu-eval/photos scripts/menu-eval/out/run1.json [path-to-another-worker-src]
```

`BRIEF=off` runs without the shop brief, `BRIEF=full` with the sections and services too (a re-import); the default is the brief of a first read (name, type, tone and style). `PRINT_BRIEF=1` prints it.

A run takes about a minute and costs about half a cent. The browser's reading copy is reproduced with `sharp` in `prepare.mjs` (the d1 copy: long side 1568, JPEG at most 600,000 bytes; and the larger copy GLM reads: at most 3 MP and 800,000 bytes; `PREP=small` sends the d1 copy only, as before).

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
| + shop brief on the GLM read and translate calls (2026-12-21): the two clean runs (first-read brief, then with sections and services) | 208 | 196, 201 | 207, 208 | $0.0064, $0.0069 (GLM input +5%, +11%; the translate answers also ran longer) |
| same, runs hit by a provider error (a 40 s read timeout; three failed d1 reviews) | 199-203 | 182-192 of fewer rows | 195-203 | $0.0057-0.0060 |
| Control, same day, no brief | 208 | 197-201 | 207-208 | $0.0060-0.0061 |

## 2026-12-21 corrected scoring, full-size read and two reads

Scoring (`score.mjs`) now reads add-ons from `group.values`, a size's price as the row's price plus the choice's delta, and a section by its Latin part; re-scored, the three saved traceback runs give sizes 4/4 and extras 11/11. `PREP=whole` (default) sends the d1 copy and the larger vision-read copy, `PREP=small` the d1 copy only. `node scripts/menu-eval/rescore.mjs <result.json>` re-scores saved runs (the output of this eval also holds `result.rows` and `result.addOns`).

| Setting (temp 0, effort as marked) | found | prices right | AR names | rows unsure | cost | time |
| --- | --- | --- | --- | --- | --- | --- |
| d1 copy only, one read (before) | 215 | 195 of 208 rows | 208 | 208 | $0.0058 | 85 s |
| larger copy, one read + d1 price review | 215 | 208 of 208 | 208 | 208 | $0.0078 | 97 s |
| larger copy + second read (`menu.verify`), low, 2 runs | 215 | 208 of 208 (+7 add-on prices) | 208 | 16, 17 | $0.0075, $0.0078 | 77, 93 s |
| same, medium, 100-name writer calls, 2 runs | 215 | all | 208 | 15, 21 | $0.0081, $0.0082 | 114, 149 s (a translate call timed out once in each) |
| same, medium, 50-name writer calls (production), 2 runs | 215 | all | 206, 207 | 20, 17 | $0.0084, $0.0087 | 84, 87 s |

## Model-setting switches (eval only)

`MODEL_EFFORT=low|medium|high`, `MODEL_TEMP=<number>` and `MODEL_SCHEMA=all|off|<purposes>` go to the writer through the environment of `run.sh`; `copy-eval.mjs` takes `SETTINGS="effort:temp[:schema],..."` and `RUNS=<n>` and saves its outputs blind (one letter per setting, the key in a separate file). 2026-12-21 results: docs/implementation/ai-onboarding-and-telegram-bot-workflows.md, section 0.1a.

## Language sweep in the copy eval (2026-12-21)

`copy-eval.mjs` also scores every string for one language: Arabic must pass the production Arabic rules (`domain/arabic-copy.ts`: no Persian letters, no Latin but the brand, no stray or tripled letters, no run-together words), English must hold no Arabic letter, and a translated description may be at most twice its source. A description the writer skipped because it was unsure counts as missing, not as wrong. Run it before and after any prompt change (two runs each, about $0.05 a run).
