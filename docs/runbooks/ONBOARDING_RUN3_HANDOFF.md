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
- **Status (2026-12-21):** fixed on the branch: `menu.addons` and `copy.descriptions` take the 40 s timeout; a failed suggestions call shows "مقدرناش نجهّز الاقتراحات" with Try again; a d1 429 was already retried once by `post`; prep times load on their own. Repeats are free through the answer cache (`bot/openrouter-cache.ts`). Browser check pending.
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

### P13. UX review: what worries, tires or confuses the owner and the guest (coordinator, from the run-3 screenshots)

The public-page sweep screenshots (public-ar-00..12) all show the top of the page because the run's scroll did not work. The public findings below therefore come from the screens that were captured plus the text dumps. Re-capture the full page in the re-run.

**Things that worry the owner:**
1. **Waiting with no sign of progress or time.**
   - Welcome shows only "بنقرا صورك..." with a greyed "يلا نبدأ".
   - The menu read takes 80–150 s.
   - The options and offers show "بنجهّز الاقتراحات..." / "ثواني..." with no failure state.
   - Fix: per-item progress ("بنقرا صفحة 3 من 10"), an honest time hint, a failure message with retry or skip, and letting the owner move on while the AI works.
2. **Red for AI doubt.**
   - Page step: the pill "مش متأكدين — راجعها", the red bottom note "راجع اللي متعلّم بالأحمر الأول" and a disabled continue button.
   - Red reads as "you did something wrong".
   - Fix: a neutral or amber "اتأكد من دي" with the reason ("قريناها من صورة الإنستجرام"), and never block continue for an AI guess the owner can fix later.
3. **Threatening wording that hides the action.**
   - "فيه 208 أصناف اتقرت ولسه ما اتحفظتش... وإلا هتتساب" names a button that isn't visible, while "كمّل: الصور" stays enabled. Risk of data loss and anxiety.
   - Fix: auto-save the read rows, or make one clear primary button "احفظ المنيو (208 صنف)" next to the message. Never let continue drop the work silently (P5).
4. **Empty optional fields that look like errors.** InstaPay and Vodafone Cash show dashed yellow empty inputs, which look required or invalid. Show them plain and marked optional ("اختياري").
5. **Things that look broken.**
   - A big monospace "welcome" frame on first paint of the page step.
   - Grey empty image blocks: the service card has no photo, and the item window shows a large grey placeholder for items without a photo.
   - Fix: hide the image area, or fall back to the cover or a brand-colour tile with the item's initial. Never show an empty grey block.

**Things that tire the owner:**
6. **The page step does too much on one screen:** Arabic name, English name, area, hours, About, template picker. The template picker sits at the bottom, after the About. Split it, or order it as identity (name, logo, cover) → look (template) → info (area, hours) → About.
7. **The services step starts empty** ("لسه مفيش خدمات"), although the AI knows the café. Suggest 3–5 services as one-tap cards (the copy writer already does). The manual form (name, description, button word, opens, number) is long; prefill everything from the choice.
8. **The media step shows a card for every section (26),** including "Extras", which never needs photos. Collapse to the sections with items, put the sections that already have photos last, and hide add-on sections.
9. **The menu step speaks like a developer:**
   - It lists file names ("menu-01.png: اتقرا 8 صنف"), with bad grammar ("8 صنف" should read "8 أصناف").
   - The CSV/XLSX template buttons appear for everyone.
   - Fix: show "قرينا 10 صفحات · 208 صنف"; move the spreadsheet import under "عندك المنيو في ملف؟".

**Things that confuse the owner:**
10. **The step counting doesn't agree.**
    - The bar has about 12 segments under 3 labels (الصفحة الرئيسية / الكتالوج / السلة).
    - The caption says "X من 10".
    - Two different steps are both called "المعاينة" (4 of 10 and 7 of 10).
    - Fix: one count everywhere, and distinct step names.
11. **Mixed digits:** offers show "٢٩٦" and "٣٣٫٩٩" next to "7 أيام" and "15٪". Pick one numeral style per language (Western digits as on the rest of the app, or the owner's choice) and use it everywhere.
12. **Times in English format** ("05:00 PM") in the Arabic UI. Use "٥:٠٠ م" or "5:00 م" to match the numeral choice. The hours editor also starts with only Saturday selected; the default should be "كل يوم" with one time range.
13. **Jargon:** "(IPN)" next to InstaPay, "الأوبشنز", "نافذة الصنف". Use plain words: "الإضافات والاختيارات" and "شكل الصنف لما الزبون يفتحه".
14. **The template choice feels pointless:**
    - The cards are tiny, with English names ("Espresso", "NexTap classic").
    - They all look burgundy, because the palette ignores the logo (P1).
    - Give the cards Arabic names, real colour differences, and a larger preview.
15. **The preview opens in English** in an Arabic session (P10).

**Things missing at the end:**
16. **The final check is only a preview.** It needs a short checklist of what's missing or weak before publishing, each line tappable to its step: no photos for N items, no hours, About in one language only, no services, delivery off.
17. **The publish screen ("جاهزين ننشر") is nearly empty.** Show what goes live (sections, items, photos, languages) and the link it will have.

**Guest page:**
18. The area shows in English on the Arabic page ("El-Mahalla El-Kubra"). Store it per language.
19. EN quick-action labels are in capitals ("CALL", "WHATSAPP", "DIRECTIONS") while AR isn't. Use sentence case.
20. The quick actions spread apart when there are fewer than 5 (P12).
21. The currency sits above the baseline (P11); the add-ons are in English capitals (P10).
22. **Check after the fixes:** the hours block when hours are empty, and the services block with one service and no photo.

### P14. Wasted waiting: prepare each step before the owner reaches it (owner request 2026-12-21)

The owner's point: today a step starts its AI work only when the owner opens it, although the data it needs exists steps earlier. The owner should find each step ready.

**Principle:** start each AI job as soon as its inputs exist, run it in the background while the owner works on earlier steps, store the result with the draft (so reload keeps it, see P5), and show it instantly when the owner arrives. Show progress only when the owner reaches a step that is still being prepared.

**What can start when:**

| Owner action | Start right away, in the background | Used at |
|---|---|---|
| Uploads the logo | logo colours, then template ranking and palette (no model, instant) | page step (template/look) |
| Uploads the cover or social screenshots | profile read (names, phones, area, hours) and brand inputs (tone, amenities) | page and quick steps |
| Brand read done | About and services written for the likely tone (copy.write) and the shop brief | page (About) and services steps |
| Uploads menu photos at WELCOME (the card already exists) | menu.guard, then menu.read and menu.verify per page, all pages in parallel within the provider limits; then dedupe and sections | menu step: rows ready |
| Menu rows ready | menu.translate (50-name batches in parallel), menu.addons, menu.prep_times, offers suggestions, missing descriptions, photo-matching grouping per section (photo-groups.ts, cached) | options, offers and media steps; catalog check |
| Products imported | SEO/GEO pieces from the shop brief (meta, JSON-LD, llms.txt), and the final-check checklist (P13 item 16) | final check and publish |

**Rules:**
1. **Persist results.** Every result is saved with the draft (D1 progress, or an R2 draft blob for large ones), keyed by an input hash. A reload or a revisit never recomputes it.
2. **Inputs changed? Invalidate.** If the owner changes an input (new menu photo, another tone), only the jobs that depend on it rerun, by hash.
3. **Spend only on near-certain needs.**
   - Precompute jobs the owner almost always reaches.
   - For choices (the tone), write only the AI's top pick ahead and generate other tones on demand.
   - Cap background spend per session.
4. **Where it runs.** Workers cannot run long after the response (`waitUntil` is short), so pick one:
   - a client-orchestrated background queue in the owner app: fire-and-forget requests with a small concurrency limit, results saved server-side;
   - Cloudflare Queues or a Durable Object per draft.
   - Choose the simplest that survives the tab closing for the long jobs (the menu read). Document the choice in docs/ARCHITECTURE.md if it adds a component.
5. **Show partial results.** The menu shows pages as they finish ("صفحة 3 من 10 جاهزة"); the owner can start reviewing while the rest reads.
6. **Load the UI ahead too.** Prefetch the next step's code chunk and data while the owner is on the current step, with nothing heavy on weak CPUs (idle-time prefetch only).

**Measure** the time from tapping "كمّل" to the next step being usable, per step, before and after. Target: under 1 s for every step whose inputs came earlier.

**Other speed points from the run:**
- **Menu read wall time:** 80–150 s for 10 pages. Check that pages run in parallel; read and verify already run together.
- **Long calls of 20–40 s:** split them into parallel batches where the answer allows. `menu.addons` should go per section batch.
- **d1 429:** retry with backoff, and keep fewer parallel d1 calls than the provider's limit.

### P15. Performance waste found in the run's request log (local worker; confirm on staging)

**Owner preview media is re-downloaded and re-hashed on every view** (`routes/owner.ts`, the `/preview/media/:assetFile` route). For every request it:
- reads the whole object from R2 into memory (`arrayBuffer`);
- computes SHA-256 over the full image on the Worker CPU;
- returns it with `cache-control: private, no-store`.

The cover image was fetched about 213 times in one session (231 `original_` requests in total), each with a full R2 read and hash.

Fix:
- Serve with `private, max-age=31536000, immutable`. The file name already carries the asset id, and the content never changes for an id. Add `ETag: "<sha256>"` and answer `If-None-Match` with 304 without reading R2.
- Stream `object.body` instead of buffering.
- Drop the per-request re-hash. Integrity is already checked on upload, and R2 has its own checksums. If an integrity check must stay, compare the R2 object's stored checksum or etag, not a hash of the bytes.
- Serve a resized preview variant (the public page has size variants), not the original, inside the small preview frames.

**The owner app refetches everything on each step or state change.** In one session there were about 118 GETs each of `/onboarding`, `/draft`, `/catalog` (144), `/wifi-network`, `/share` and `/order-modes`, and 285 full preview renders.

Fix:
- Load the shared data once, keep it in client state, and refetch only what a save changed: the save response returns the new revision or record.
- Re-render the preview only when its inputs changed, and debounce it (one render after edits settle).
- Do not reload the whole preview frame for a text change if the preview can patch.

**About 80 separate profile-asset files per preview load, revalidated with 304s** (1,401 of 1,454 asset GETs were 304s). Each 304 is still a round trip.
- Serve versioned or hashed asset URLs with `immutable` caching, so a repeat load makes zero requests.
- Consider bundling the always-loaded scripts. Respect the per-file budgets and the live demo's motion.
- Check what production does: the public page is served from R2/edge, and the local worker may differ.

**Measure:**
- requests and bytes per wizard step;
- Worker CPU per preview;
- the time to step usable, before and after.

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
