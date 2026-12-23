# Help picture script

Parent: [scripts](../INDEX.md). Run `node scripts/help-shots.mjs` (the entry, one folder up); the pictures and their recipe: [`apps/owner/help/pictures/`](../../apps/owner/help/pictures/INDEX.md).

- `app.mjs`: an isolated copy of the local app (temporary D1, R2, KV and owner build; its own free ports; the public demo's data with setup marked done; local test identity and a throwaway push key pair, no secrets). Stops only what it started; never touches `.wrangler` or `.dev.vars`.
- `browser.mjs`: the global Playwright (else the project's) as a 390 px phone with a fixed clock, time zone and fonts, no motion, and no network but that app.
- `frame.mjs`: one picture: the crop, ring, arrow and wash, and WebP.

It takes a few minutes. The same machine and browser give the same bytes; another operating system or Chromium version draws text a little differently, so `--check` may then report pictures that only look the same.
