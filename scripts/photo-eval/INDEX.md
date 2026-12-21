# Photo-matching eval

Purpose: the live regression eval of product-photo matching (`workers/phase1-foundation/src/onboarding/product-photos.ts`): it runs the production matcher on a fixed set of stock photos against Griffin's café sections and prints correct and wrong autos, suggestions, extra photos, the elimination round, decoys, and cost and time per photo.

Boundary: Tooling only; no photo is committed (`photos/` is git-ignored and filled by `fetch.mjs`). Matching rules live in the Worker, not here.

Important files: `README.md` (how to run it), `eval.mjs` (the harness), `run.sh` (bundles and runs it), `fresh.mjs` with `fresh.sh` (the fresh-design test: MODE=flat, flatdesc, layered, rounds or tournament, merged menu by default) and `fresh-why.mjs` and `fresh-rescore.mjs` (why photos were not placed and other placement rules, from saved runs, no model call), `fetch.mjs` with `sources.json` (downloads the 59 fair-set photos), `keys/fair.json` (the key: 44 exact, 9 loose, 6 decoys), `griffin-sections.json` (the four section item lists alone).

Navigation: Parent [scripts index](../INDEX.md).
