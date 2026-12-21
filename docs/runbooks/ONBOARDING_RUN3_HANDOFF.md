# Owner onboarding: run 3 findings and handoff (2026-12-21)

Owner wizard (`apps/owner/screens/onboarding/`) and the onboarding AI (`workers/phase1-foundation/src/onboarding/`, `bot/openrouter*.ts`).
Branch `claude/quirky-rubin-tz2em6`, run on HEAD `5da51363`. A live-AI browser run went as a real owner (Griffin café, 10 menu screenshots,
59 product photos) through all 14 steps to publish. Each item below has its evidence, likely cause, files, the fix, and how to verify it.

The evidence is in the session scratchpad, `/tmp/claude-0/s/378072958598/scratchpad/e2e-owner/run3/`:
- `REPORT.md`;
- the screenshots in `shots/`;
- `logs/worker.log`, `logs/palette.txt`, `logs/public-ar-lines.txt` and `logs/public-en-lines.txt`.

The scratchpad may be gone in a new session; the findings below stand on their own.

## How to run and measure

- **Live worker:**
  - Command: `NODE_USE_ENV_PROXY=1 OPENROUTER_API_KEY=proxy-injected AI_MODELS_ENABLED=true LOCAL_AI_STATE_DIR=<dir> node scripts/local-ai-worker.mjs`.
  - Port: 8789.
  - Never print request headers or keys.
- **Owner app:** `node node_modules/vite/bin/vite.js --config apps/owner/vite.config.ts --port 4194`.
- **Regression evals:**
  - `scripts/menu-eval/` covers menu reading (215-item key) and copy (`ENTRY=copy-eval.mjs`).
  - `scripts/photo-eval/` covers photo matching.
  - Measure before and after any change, with 2 runs. Provider variation is real.
- **Browser runs:** 390x844, dsf 2, ar-EG, viewport screenshots only (fullPage breaks the lazy previews). Check the screenshots yourself before reporting a pass.

## Owner decisions in force (2026-12-21)

- **GLM** (`z-ai/glm-5.3-flash`):
  - runs at reasoning effort **medium**;
  - temperature **0** for every role except copywriting (`copy.write`), which is **0.05**;
  - goes to the cheapest provider (`sort: price`, fallbacks on, `data_collection: deny`, a `max_price` ceiling);
  - gets one retry on a timeout, 429 or 5xx, within 85 s in total.
  - High effort was measured and dropped: no gain, 30–40% more cost.
- **json_schema** is on for `copy.write` only. It was measured as worse for `menu.translate` and neutral for `menu.read`. Any new purpose needs a measurement before it is turned on, and the parsers stay the source of truth.
- **Menu reading:**
  - The GLM reads at native width (up to about 3 MP); the d1 guard keeps its own small copy (1568 px, 600 KB).
  - A second read (`menu.verify`) marks price disagreements only.
  - AI-written Arabic gets a blue "Translated by AI" note, not the yellow "unsure" mark.
- **Photos:**
  - Matching is v4: zero wrong auto placements is a hard rule.
  - Photos are uploaded per category. There is no per-item upload, and the photos carry no printed names.
  - The image-reading model gives a second opinion on hesitant photos only.
- **Prep times ("جاهز خلال"):** generous. Drinks about 10 min; sandwiches, breakfast, waffles and crêpes 20–25; heavy dishes 30+. Options: 10/15/20/25/30/45.
- **Palette (new):**
  - The logo's colours come first and decide the palette.
  - The social media photos come second. They only break ties between palettes that are already close to the logo, for example a warm accent over a cold one.
  - The photos never override the logo, and never bring in a main colour the logo lacks.
  - With no logo, the photos decide.
- **Shop brief** (`onboarding/shop-brief.ts`): confirmed facts only, used as short context for the GLM writing and reading calls. It is the base for SEO/GEO next.
- **Copy:** the whole page is ready in Arabic and English, in the brand's tone.

## Findings, ordered by impact

### P1. The page palette ignores the logo
- **Evidence:**
  - The published page is the burgundy/gold "default" palette (#491024 / #D7AD58), while Griffin's logo is dark green + gold.
  - The palette catalogue (GET /admin/profile-palettes) has 5 entries: berry, default, harbor, olive-ink (#3f4a2b, the nearest to the logo green) and terracotta.
  - The owner app showed template cards only, with no palette picker.
  - The worker logs neither the logo colours nor the palette answer.
- **Likely cause** (confirm): one or more of these.
  - The logo colours never reach `brand.ts`: the browser read (`browser-media/logo-colours.ts`) or the fallback `onboarding/logo-colours.ts` did not run.
  - The palette question is asked but the answer is not applied to the saved page.
  - The template's own palette wins over the chosen palette.
- **Files:**
  - `onboarding/brand.ts` (palette question, `paletteIds`), `template-rank.ts` (ranking), `brand-finish.ts` (applying the choice), `logo-colours.ts`;
  - the owner app's `use-photo-intake.ts`, `api.ts` and `template-cards.tsx`.
- **Fix:**
  1. Trace where the colours drop.
  2. Make the logo colours drive both the template ranking and the palette (the owner rule above), with the social photos as a tie-breaker only.
  3. Log `logoColors` and the chosen palette id in a safe, short form (hex only).
  4. If no palette is near the logo (distance above a threshold), consider deriving the palette from the logo colours within contrast rules, rather than falling back to "default".
- **Verify:** the Griffin run lands on a green/gold page. A unit test covers a green logo picking olive-ink over default.

### P2. Garbled Arabic menu text and mixed scripts on the public page
- **Evidence:** from public-ar-*.png, public-en-*.png and logs/public-*-lines.txt.
  - The Arabic descriptions are nonsense:
    - "مكين السبطاحة مع البيكن سكرامبل..."
    - "قطعيتين من التوست بلسم الخليجية"
    - "مكينز البيضطمرجة مع البينكر سكوارلز"
    - an unmatched parenthesis "...ويدجر - هاش براون)".
  - Awkward letter-by-letter transliterations: "باسترامي سكرامبل سور دو".
  - An item named "في 60".
- **Likely cause:** `menu.translate` (`onboarding/menu-translate.ts`, the `OTHER_LANGUAGE` prompt in `bot/openrouter-parse.ts`) writes the Arabic descriptions from the English. The new Arabic rules (`domain/arabic-copy.ts`) reject foreign letters but not invented words or broken syntax. The descriptions may also come from a misread English source.
- **Fix:**
  - Tighten the translate prompt: Egyptian café-menu Arabic; keep a well-known English dish name as the menu prints it rather than inventing a word; when unsure, skip the description instead of writing it.
  - Add cheap structural checks: balanced brackets, no stray single letters, a ratio of known Arabic words if feasible.
  - Measure in `scripts/menu-eval` (add a description-quality sample to the copy eval). The owner judges wording; the eval only flags.
- **Verify:** the AR public page has no invented words on a 20-item sample, judged by the coordinator.

### P3. Bilingual gaps
- **Evidence:**
  - AR mode:
    - The About is English only ("Griffin offers breakfast...").
    - The business name and the services are English or mixed.
    - Add-on names are English inside Arabic ("EXTRA PASTRAMI", "CHEESE SAUCE").
    - "موصى به في" has no section name after it.
  - Section chips mix scripts in both modes: "سور داو SOURDOUGH", "فطار BREAK Fast", "مشروبات قهوة COFFE Drinks".
  - EN mode:
    - Arabic chips show, with single Arabic letters "ا س ف ك إ م ق ه ب و" (an alphabet index?).
    - The service "اطلب على واتساب" stays Arabic.
  - English typos copied from the menu: "COCOUNT", "CHESSE", "MIXEDBERRY".
  - In the wizard: "Extras" stays English in the Arabic UI, and the media cards read "صور السور داو SOURDOUGH".
- **Likely cause:**
  - Section names are stored as one combined string instead of `{ar, en}`.
  - The About and services are written in one language only (the page language was AR + EN).
  - Add-on group titles and choices are not translated.
  - The section index letters are not localised.
- **Files:** `onboarding/section-names.ts`, `menu-translate.ts`, `menu-extras.ts`, `addon-attach.ts`, `brand-finish.ts`, `copy.write`; the public site under `profile-ui/site/` for "موصى به في" and the letter index.
- **Fix:**
  - Store and render section names, add-on titles and choices per language.
  - Translate add-ons.
  - Write the About and services in both languages when the page has two.
  - Fix the "موصى به في <section>" template.
  - Localise or hide the letter index in EN.
  - Offer the owner the typo fixes as suggestions only; never change silently.
- **Verify:** a scripted AR/EN sweep of the public page finds no text in the other script, except brand names.

### P4. The options step hangs on "بنجهّز الاقتراحات..."; prep times never shown
- **Evidence:**
  - Screenshot: shots/options-watch-end.png.
  - In worker.log, `menu.addons` timed out at 20 s twice ("error":"http 200" after 20000 ms, i.e. a body cut off by the timeout, then the retry also timed out).
  - `menu.prep_times` got one d1 429, which was not retried.
  - The offers step itself loaded (shots/adv-options-offers.png shows 3 offers). The run report's "offers stuck" claim is doubtful.
- **Likely cause:**
  - `menu.addons` is not on the long-answer timeout; medium effort made it slower.
  - The owner UI has no failure state for the suggestions, so it spins forever.
  - The 429 retry does not cover that d1 path.
  - Prep times may depend on the same suggestions response.
- **Files:** `bot/openrouter.ts` / `openrouter-call.ts` (timeouts, retry), `onboarding/menu-suggest.ts`, the owner app's options step, and the prep-time step (`04b78d3c`).
- **Fix:**
  - Give `menu.addons` the long timeout, or split it per section batch.
  - Retry a d1 429 with a short backoff.
  - Show "مقدرناش نجهّز الاقتراحات" with retry and skip when it fails.
  - Make sure the prep times render independently.
- **Verify:** the options and prep times appear in a live run; a test covers the failure state.

### P5. Reload loses the menu draft and the media review list
- **Evidence:** logs/menu-flow.log ("after RELOAD: draft=false") and the screenshot menu-flow-after-reload.png. The media review list and unsaved cart edits were also lost.
- **Likely cause:** the read-but-not-imported rows and the media review live in React state only. Autosave (`apps/owner/autosave.ts`, `progress-save.ts`) does not cover them.
- **Fix:** persist the menu draft rows (with their flags) and the pending media review in the progress store, or in a draft blob (R2) referenced from progress. Stay within the D1 limits; mind the 262,144-byte snapshot cap. Restore them on load.
- **Verify:** reload in the middle of the menu and media steps keeps everything.

### P6. Menu screen texts that confuse the owner (the owner's screenshot)
- **Text that doesn't match the screen:** "فيه 208 أصناف اتقرت ولسه ما اتحفظتش. دوس «استيراد الصفوف الصحيحة»..." names a button that is not visible. Either fix the wording to match the real button, or pin that button next to the message.
- **Repeated note:** "ترجمة بالذكاء الاصطناعي: راجع الصياغة." shows twice on one row, once for the name and once for the description. Show one note per row.
- **Bare label:** "جاهز" stands alone on a row; it is the prep time without its value. Show "جاهز خلال 20 دقيقة", or hide it when there is none.
- **Count mismatch:** the read saw 215 rows (8+9+26+26+19+48+15+19+18+27), but the footer says 208. Is this dedupe (expected) or a loss? The menu eval scores 215/215 found. Explain it, and show the owner "شلنا 7 مكررين" if it is dedupe.

### P7. Media step re-test (the run's own mistake, not a product bug yet)
- **What went wrong:** the run's script uploaded every category's photos into the FIRST card (Sourdough), via `getByRole("button", {name: "ضيف صور"}).first()`. So "0 auto-placed" is the correct behaviour for cake and coffee photos against sourdough items.
- **Re-test:** upload each category into its own card (Coffee, Cakes, Croissant, Waffle) and the decoys into one card. Expect v4 results: about 11 auto, 0 wrong, decoys rejected.
- **Open question:** the 6 decoys showed "need an item" instead of being rejected. Check that "مش مفيدة" or "none" is shown for them.
- **Also check:** the media card titles mix scripts ("صور السور داو SOURDOUGH"), as in P3.

### P8. Cart delivery fee not visible
- **Evidence:** the fee was set to 25, but the customer cart offered only dine-in and table, so the fee never showed.
- **To check:** whether delivery was turned on in the wizard's cart step, and whether the public cart shows delivery when it is.
- **Files:** the wizard's cart step and the public `profile-ui/site/cart*.js`.

### P9. Smaller items
- **About:** filled in English only; tied to P3.
- **Area:** read as "El-Mahalla El-Kubra" from the photos. Verify it against Griffin's real Instagram; it may be a misread.
- **Template card mapping:** the run logged "Espresso" but the result looks like NexTap classic. Check that the card the owner taps is the one saved (P1 may explain it).
- **First paint:** a "welcome" rolling-digit frame showed once on first paint (shots/04-page-step.png) and did not reproduce.
- **Older open items** (from the earlier handoff):
  - a brand suggestion is lost on reload;
  - Add product requires both titles;
  - the staff AI check counts 8 usage entries for 6 calls;
  - the staff AI-check page and PDF pages still render at 1568 px.

### P10. English mixed into the Arabic page (the owner asks why)
- **Evidence** (the owner's phone screenshots of the public page and the wizard preview):
  - The item window in AR shows the add-on group title "Extras" and the choices "EXTRA PASTRAMI", "CHEESE SAUCE", "EXTRA MOZZARELLA", "EXTRA TOAST", "EXTRA MUSHROOMS", "EXTRA SMOKED TURKEY" and "EXTRA SMOKED BEEF" in English capitals.
  - The wizard's home preview opens in EN ("Griffin", "Add to contacts", "El-Mahalla El-Kubra") while the owner works in Arabic.
- **The owner's question:** why does English appear in the Arabic page at all?
- **Answer to find and fix:** every owner-facing and guest-facing string needs its AR value when the page has Arabic.
  - Add-on groups and choices from an Extras section are copied as printed and never translated (`menu-extras.ts`, `addon-attach.ts`). Translate them through `menu.translate`, keeping the printed English for EN.
  - The preview's language should follow the owner app's language, or the page's primary language, not EN.
  - Brand names (Griffin) may stay as written, but the Arabic name confirmed by the owner (جريفين) should show in AR mode.
- **Ties to:** P3.

### P11. The currency "ج.م" sits higher than the price digits
- **Evidence:** in the item window and the cart, "ج.م 149.99" and "+29.99 ج.م": the currency text is raised above the baseline of the digits, and smaller.
- **Fix:** align the currency on the digits' baseline: same line box, with `vertical-align: baseline` or a flex `align-items: baseline`, and no `sup` or translateY. Check it in AR (RTL) and EN, in the item window, cart lines, totals and the menu cards.
- **Files:** the public site's price rendering under `profile-ui/site/` and `public/profile-assets/site/` (look for the currency span).
- **Rule:** the live demo (`claude/project-thread-yl8kz5`) is the motion and design reference. Change no animation timing.

### P12. A partly filled row of buttons leaves scattered gaps
- **Evidence:**
  - Quick actions, a row of up to 5: when a row has fewer than 5, the buttons stay their fixed width and leave gaps.
  - The add-on choice grid in the item window: a last row of 1–2 choices sits in odd positions, for example "EXTRA TOAST" and "EXTRA MUSHROOMS" with empty space between them.
- **The owner wants:** in an incomplete row, the buttons grow wider and fill the row, with no gaps.
- **How (the owner insists on the lightest, most optimised way for weak CPUs):**
  - CSS only, no JS measuring, no ResizeObserver, no per-frame work, no duplicated markup.
  - Use flexbox with `flex-wrap: wrap` and each item `flex: 1 1 <basis>`, where basis is `calc((100% - (N-1) * gap) / N)` for N per row, plus `min-width: 0`. The last row's items then grow to fill it.
  - CSS grid with `auto-fit` does NOT stretch the last row, so don't use it here.
  - Keep the existing tap targets, ripple and press animations, and their timing.
  - Check RTL and LTR at 390 px, with 1 to 5 items per row and long labels (wrapping, no overflow).
- **Files:** the quick actions and the option grid CSS under `public/profile-assets/site/` (`site.css` and the windows and options styles). Keep within the CSS budget files if they apply.

## Cost of a full setup (run 3, live, medium effort)

280 calls, $0.0468 in total: GLM $0.0334 across 6 providers, d1 $0.0130.

| Purpose | Calls | Cost |
|---|---:|---:|
| menu.read | 40 | $0.0153 |
| menu.verify | 40 | $0.0088 |
| photo.guard | 59 | $0.0061 |
| menu.translate | 20 | $0.0060 |
| menu.guard | 40 | $0.0033 |
| menu.addons | 20 | $0.0030 |
| menu.prep_times | 25 | $0.0011 |
| Everything else | 36 | $0.0032 |

These figures leave out:
- the photo walk and second opinion (P7: nothing matched);
- the About and services in both languages (P3);
- SEO/GEO (not built).

A complete setup for 200 items is expected at about $0.10–0.15.

## Next steps after these fixes

1. Re-run the browser run end to end and confirm P1–P8 on screen.
2. Run the full gate in the background with a long timeout (`npm run check:all`; the tests take about 10 min), then the build.
3. Open ONE PR to `release/staging`. Merge it when Tests is green (authorised), then watch the staging deploy: migration 0054, and a 300-item PUT /catalog of about 900 D1 statements in one batch.
4. SEO/GEO, built on the shop brief: meta, JSON-LD, sitemap, llms.txt.
5. Then full page coverage against the demo sections, and the tier-gated "Your place" step.
