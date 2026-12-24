# Help picture script

Parent: [scripts](../INDEX.md). Run `node scripts/help-shots.mjs` (the entry, one folder up); the pictures and their recipe: [`apps/owner/help/pictures/`](../../apps/owner/help/pictures/INDEX.md).

- `app.mjs`: an isolated copy of the local app per language (temporary D1, R2, KV; one owner build; its own free ports; local test identity and a throwaway push key pair, no secrets). Takes a snapshot of its data and restarts from it after a lesson that saved something. Stops only what it started; never touches `.wrangler` or `.dev.vars`.
- `seed.mjs`: the demo data each copy starts with (the public demo's, plus what a lesson needs to find: product choices, an empty category, a bundle offer, a planned change, a Wi-Fi sign-up, a team member and an invitation, a counter phone, a guest card, a waiter's phone). Invented names only.
- `browser.mjs`: the global Playwright (else the project's) as a 390 px phone with a fixed clock, time zone and fonts, no motion, and no network but that app. The page tour is never offered; `settle` waits until nothing loads or moves.
- `plan.mjs`: which run takes which picture: each promised name from the lesson step that reaches it with the fewest saves before it.
- `walk.mjs`: walks a lesson in the app as its owner would (taps, typed values, parts inside the Pages preview) and takes the wanted steps.
- `frame.mjs`: one picture: the crop, ring, arrow and wash, WebP, and whether a new picture looks the same as the old one (then the old bytes stay, so a run changes only what changed).

A full run takes about eight minutes on four cores. A lesson or screen that fails does not stop the others: its pictures are listed, nothing old is removed, and the run exits 1. Another operating system or Chromium version draws text a little differently, so `--check` may then report pictures that only look alike.
