# Drawing scripts for the new café setup

Parent: [INDEX.md](../INDEX.md). The scripts that drew the approved pictures. Only needed to redraw a screen. Kept as `.txt` so the repository checks do not read them: copy without `.txt`. Not run again from this folder.

The café is made up. The page, menu and checkout pieces inside the screens come from the real guest page renderer.

## Set up a scratch folder

1. Make it **beside** the repository folder, which the scripts expect to be called `NexTapCodex` (`../NexTapCodex`). Never inside the repository.
2. Copy the files there, `npm i`, and make `www/`, `www/media/` and `sec/`.
3. Put `darelbon-logo.svg` in the folder and in `www/`.
4. Copy the `*-card.avif` and `*-gallery.avif` files from `workers/phase1-foundation/public/profile-assets/site/assets/` to `www/media/`.
5. Make `qr.png` (600 px, any made-up link; the `qrcode` package is in `package.json`).

## Run

| Part | In order |
|---|---|
| 1 | bundle `model.ts` with esbuild and run it; `node sections.mjs`; `node draw.mjs out` |
| 2 | bundle and run `menu.ts`; `node shot-menu.mjs`; `node draw2.mjs out` |
| 3 | bundle and run `cart.ts`; `node shot-cart.mjs`; `node draw3.mjs out` |
| The one-page list | `node list.mjs out` |

`footfix.mjs` worked around a cut Arabic word that is fixed in the product since. `serve.mjs` and `kit.mjs` are shared. The scripts load Playwright.

Part 3 draws tax switched on. The decision is **off** to start: change that in `draw3.mjs` before redrawing.
