# Guest page templates mockup

Parent: [mockups index](../INDEX.md). This index defines the boundary for `docs/mockups/guest-templates`.

## What it is

A review mockup for the business templates step. It renders the real guest page (Northside Coffee demo fixture, English and Arabic, dine-in group order on) with the repo's own renderer and assets, then lets you switch between 37 templates (16 from the first reference board, 21 from the second, Dec 19 2026). The picker groups them (new, bold, street, bright, calm) and has previous and next buttons beside the phone. A template changes design tokens only (palette, heading font, corner radius, one trim line under the news band, capitals); every button, section and animation stays the page's own. A second page shows every owner and staff app screen in English and Arabic, and which ones a template touches (only the owner page editor and palette picker).

- Published copy: https://claude.ai/artifact/3tv4zxisHEvHB2ZAaieA4g (built from demo commit `6116180`, Dec 15 2026).
- Rebuilding uses whatever code is checked out; the index page shows the commit it was built from.

## Files

- `build/run.sh`: one command that builds everything into `GT_OUT` (default `/tmp/nextap-guest-templates`).
- `build/render.ts`: calls `renderSitePage` from `workers/phase1-foundation/src/profile-ui/site/` for the EN and AR demo fixtures. It also renders one sample page per business type (EN and AR) and writes `bt.json` for the business-type switcher.
- `build/business-types.ts`: the sample business of each type (pharmacy, supermarket, clothing, salon, clinic, office), on the type's preset from `domain/profile-presentation.ts`; wording, order types and tabs come from the repo code.
- `build/bt_images.py`: flat placeholder photos (emoji on a soft background) for those samples, into `profile-assets/bt/` of the output.
- `build/build.py`: copies the page assets from `workers/phase1-foundation/public/profile-assets/` into the output (nothing is copied into the repo), makes asset paths relative, injects the template switcher script and the mockup-only fixes listed below.
- `build/gen_index.py` + `build/index.tpl.html`: the switcher page (`index.html`) with each template's tokens, fonts, sizes, contrast checks and JSON.
- `build/gen_apps.py` + `build/apps.tpl.html`: the owner and staff screens page (`apps.html`).
- `build/palettes.py`, `build/fonts.py`, `build/gf_fonts.py`: only for adding or changing a template (see below). `gf_fonts.py` fetches Google's own small subsets (text= ranges) and reads metrics from the TTF, so it needs no fonttools; the 8 Dec 19 templates use it. `build/paths.py`: shared paths.
- `data/templates-v2.json`: the 16 templates (tokens, touches, font files, size adjust, contrast). `data/speed.json`: per-template slow 3G timings from Dec 15. `data/screens/*.json`: owner and staff screen list (route, title, file name).
- `fonts/*.woff2`: self-hosted heading font subsets, one Latin and one Arabic file per template (about 2 to 14 KB each). All are Google Fonts under the SIL Open Font License.
- `tools/screens.mjs`: takes the owner and staff screenshots from the local dev servers.

## Rebuild

```sh
npm ci
sh docs/mockups/guest-templates/build/run.sh
python3 -m http.server -d /tmp/nextap-guest-templates 8080   # open http://127.0.0.1:8080/
```

Screenshots are not kept in the repo, so `apps.html` shows empty frames until you take them:

1. Start the local apps: `npm run dev:staff` and `npm run dev:owner` (local D1 seed; for owner access run `npx wrangler d1 execute nextap-local --local --file=tests/fixtures/public-demo/owner-link.sql`).
2. In a scratch folder outside the repo: `npm i puppeteer-core @sparticuz/chromium`, then run `node <repo>/docs/mockups/guest-templates/tools/screens.mjs owner en` (and `owner ar`, `staff en`, `staff ar`). It writes into `GT_SHOTS` (default `/tmp/nextap-guest-templates-shots`).
3. Copy the new `<app>-<lang>.json` files into `data/screens/` if the screen list changed, then run `run.sh` again. JPGs are turned into WebP when Pillow is installed.

To add or change a template: edit the list in `build/palettes.py` and run it (it rewrites `data/templates-v2.json` and keeps contrast at 4.5:1 or more), put the full Google Fonts files in `GT_SRC_FONTS` and run `build/fonts.py` (needs `pip install fonttools brotli`; it makes the subsets in `fonts/`), then `run.sh`.

## Mockup-only fixes (not in the real page yet)

`build.py` patches the copied assets for these; the real page still needs them:

1. Arabic about-section highlight fills from the wrong side (`html[dir=rtl] .about-hl span`).
2. Arabic currency `ج.م` sits low next to the price (`html[dir=rtl] .cur` raised).
3. Price and currency can split across lines: normal spaces in `catalog.js`, `cart.js`, `catalog-data.js` become no-break spaces.
4. The Arabic "you save" label splits (`.deal-save` no wrap).
5. Fixed burgundy shades remain in `site.css` (hero scrim, logo shadow, about tint, carousel dots), so some details stay burgundy on other palettes.

Arabic speed finding from the same work: `site-rtl.css` is a render-blocking stylesheet; inlining it gave first paint about 2.9 s instead of 7.8 s on slow 3G with a 4x slower CPU.

## Boundary

Review material only. Nothing in this folder is served, bundled or loaded by the guest page, the owner app or the staff app, and it holds no secrets, screenshots or copied page images.
