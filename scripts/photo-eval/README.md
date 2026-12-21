# Photo-matching eval

Runs the real `matchProductPhotos` against the live models on 59 stock photos (Pexels, free licence) and Griffin's café sections: Cakes (18 items), Croissant (9), Waffle (9), Coffee Drinks (15). The key (`keys/fair.json`) lists, per photo, its section, the right item, its quality (`exact`: the item is on the menu and the photo shows it; `loose`: close; `decoy`: no menu item should match) and the items accepted as right.

## Run it

```bash
node scripts/photo-eval/fetch.mjs                      # once: downloads the photos into scripts/photo-eval/photos (git-ignored)
export NODE_USE_ENV_PROXY=1 OPENROUTER_API_KEY=... AI_MODELS_ENABLED=true   # live models; the harness never prints headers or keys
GROUP_STORE=scripts/photo-eval/out/groups.json \
  scripts/photo-eval/run.sh scripts/photo-eval/photos scripts/photo-eval/keys/fair.json scripts/photo-eval/out/run1.json
```

`GROUP_STORE` keeps the model's grouping of each section in a file (as the Worker keeps it in KV), so a second run with the same file uses the same trees and the numbers can be compared. Leave it unset to see the grouping vary.

The harness sends each section in batches of 20 like the owner app, and counts the items an earlier batch auto-placed as taken. A live run of all 59 photos costs about $0.02 and takes under a minute.

## Reading the output

Per quality and section: `auto ok`, `WRONG auto` (must be 0), `suggested right-in-candidates` (includes `extra-photo`: a photo suggested for an item that already has one), `none (right in candidates)`, and decoys rejected. Then the elimination round (calls, decided, right, wrong), d1 and GLM calls per photo, seconds and dollars per photo. The rows go to the output JSON.

## Targets and history (fair set, exact photos)

Targets: 0 wrong auto, the right item among the candidates for every photo that is not auto, about $0.0003 and 1.2 s per photo. Version 1: 14 correct auto, 0 wrong, $0.00029, 1.2 s. Version 2: 8 correct auto, 0 wrong, $0.00039, 1.7 s. Version 4 adds a GLM second opinion (`TRACE=1` also writes the top three options of every d1 question to the output JSON; `NO_DESCRIBE=1` turns the description fallback off; the report prints GLM calls and the cost by model). Versions 3 and 4 numbers are in section 1.6 of `docs/implementation/ai-onboarding-and-telegram-bot-workflows.md`.

The photos are fetched from the Pexels image CDN at 1200 px wide, so their bytes can differ a little from the ones the numbers above were measured on. Pexels pages for every photo are in `sources.json`. The older 37-photo set has no public sources and stays outside the repository.

## 2026-12-21: several photos per item, billed cost

Several photos of one item are allowed now (each extra photo is checked against the item's own photo by GLM's same-dish question), so "items given more than one auto photo" is a count, not a failure; a wrong extra photo counts in WRONG auto. The same-dish calls are counted in the GLM total. `BILLED=1` reads what OpenRouter billed for each call of the run (by its generation id, a few seconds after the run) and prints it beside the cost the answers reported, because the two were seen to differ (run 3: the answers said $0.0269, the credit balance moved $0.0130; the balance can lag, so the per-call bill is the check).

## 2026-12-21: same-dish pairs and earlier batches
- `./pairs.sh <photos> <key.json> <out.json>` asks the same-dish check about every two exact photos of one item and about pairs of different items in one section (look-alikes first, `MAX_NEGATIVE`, default 40; `REPEAT=n`). It prints, for bars 0.5 to 0.9, how many same-item pairs pass and how many different-item pairs pass. A bar is safe only when no different-item pair passes it. Cost is about $0.0005 a pair.
- `eval.mjs` now sends earlier batches as the owner app does: the items placed by earlier calls go as `earlier` (the draft is saved only after the last call), and each `confirm` more photo is checked against its item's own photo at the end (`samePairs`). Rows carry `pairChecked`.
- `node scripts/photo-eval/rescore.mjs <key.json> <run.json>...` replays traced runs (TRACE=1) under other gate rules: fixed bars against relative ones (top N times the runner-up, the top's share against chance). It makes no model call, holds out the last third of the runs (`HOLDOUT=n`), and prints the photos each rule places on the walk alone and how many of them are wrong. TRACE now keeps the top seven options and the question's option count.

## 2026-12-21: fresh-design test (`fresh.mjs`)

Tests option C of the fresh design (no name-word groups, no GLM): look 1 asks d1, in one call, whether the photo is from the section, which item over all the section's items (shuffled), and whether it is one of the listed items; look 2 asks which item over look 1's top 5 plus "none of these", in another order. Code places a photo only when both looks pick the same item and look 2 clears the bar. It prints the counts for five bars from the same answers, so one run shows the trade-off. It does not touch the Worker.

```bash
SEED=a scripts/photo-eval/fresh.sh scripts/photo-eval/photos scripts/photo-eval/keys/fair.json scripts/photo-eval/out/fresh-a.json
SEED=b scripts/photo-eval/fresh.sh scripts/photo-eval/photos scripts/photo-eval/keys/fair.json scripts/photo-eval/out/fresh-b.json
```

Two d1 calls a photo, about $0.01 a run. `FAKE=1` runs it with random answers and no model call, only to check that it runs. The bars are read on the same 59 photos in both runs, so a bar that only one run supports is not settled.

### Three modes, merged menu (2026-12-21)

`MODE=flat` (default) is the run above. `MODE=flatdesc` adds each item's visible traits after its name. `MODE=layered` is the owner's proposal: GLM groups the items by look and writes each group's traits, d1 picks the group (or "none of these", so wrong-section photos and decoys are still rejected), then the item inside it. The menu is merged by default (one item per dish, flavours under it; `MERGE=0` turns this off), and the flavour is asked last, only for a photo placed or suggested on a merged item, and scored apart. `TRAITS_STORE=<file>` keeps GLM's traits so both seeds and both trait modes use the same words. Flat and layered modes print the same bars; flat modes also print "look 1 alone", what the gate gives without the second look.

```bash
for MODE in flat flatdesc layered; do MODE=$MODE SEED=a TRAITS_STORE=scripts/photo-eval/out/traits.json scripts/photo-eval/fresh.sh scripts/photo-eval/photos scripts/photo-eval/keys/fair.json scripts/photo-eval/out/fresh-$MODE-a.json; done
```

`MODE=rounds` (the owner's second proposal): the items in a shuffled order, in rounds of 5; each round asks "one of these, or none of these?" and the first round that picks an item ends it. It prints how often an earlier round locked in an item before the right item's round. `MODE=tournament`: every round at once, then a final round over each round's winner (and its runner-up at 0.2 or more) plus "none of these", in a new order; it prints how often the right item reached the final.

`DESC=1` with `MODE=rounds` or `MODE=tournament` (and always with `MODE=flatdesc`): GLM writes once per section, text only, each item's look, its common name when the menu name is a local or brand name, and for each pair of items that are easy to confuse, the visible sign of each. An option carries its own name, common name, look and only its own signs against the other items in the same question. In rounds, look-alike pairs share a round. Use a new `TRAITS_STORE` file for these runs: a stored answer without the pairs is asked again.

`DECISION_MODEL=<OpenRouter id>` swaps the decision model, for example `google/gemini-decision-2` (same Decisions request as d1; default d1). `FLAVOUR=inline` puts each merged item's flavour question in look 1's call, billed once with the photo, instead of a call after the item.

`ONE_SECTION=1` puts every section's items in one list (about 27 merged items) and uploads every photo to it, to test a big category. `node scripts/photo-eval/fresh-rescore.mjs <run.json>...` rescores saved flat runs with no model call: why each exact photo was not placed, which pairs were confused, placed and WRONG under other rules (lower bar, a dynamic bar, both looks sure, look 2 alone, a one-photo-per-item batch rule), and how often the right item was in look 1's top 5, 7 and 8. Tune a rule on the fair run and read it on the held-out run.
