# Menu-reading eval

Purpose: the live regression eval of the AI menu reader (`workers/phase1-foundation/src/onboarding/menu.ts`): it runs the production `readMenu` on ten Griffin menu screenshots and prints items found, names, prices, sizes, add-ons, repeats, wrong extras and cost, calls and tokens by purpose.

Boundary: Tooling only; the screenshots are never committed (`photos/` is git-ignored; the README says where to put them). Reading rules live in the Worker, not here.

Important files: `README.md` (how to run it and read it), `eval.mjs` (the harness), `score.mjs` (the scoring: sizes as base price plus delta, add-ons from `group.values`, sections by their Latin part), `rescore.mjs` (re-scores saved runs), `prepare.mjs` (the browser's reading copy, made with sharp), `run.sh` (bundles and runs it), `ground-truth.json` (the 215 items read by eye).

Navigation: Parent [scripts index](../INDEX.md).
