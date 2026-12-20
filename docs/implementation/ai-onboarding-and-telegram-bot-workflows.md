# AI onboarding and Telegram bot workflows

Scope / last verified: 2026-12-20, commit fdcce44 (ai-bot); sections 1.1, 1.2 and 1.4 and the new 1.5 and 1.6 (menu options, suggestions and the photo step) describe the uncommitted work on top of 30169a7; section 1.8 (the owner wizard API: name, progress and profile prefill) is new work on release/staging. Source root: `workers/phase1-foundation/src/`. This file describes how the implemented code works today; it is not a product requirement. Line numbers were checked at this commit and may move; symbol names are the stable pointers.

## 0. Shared pieces

### 0.1 Models

1. Decision model: `liquid/d1.3-ultra` (`DEFAULT_DECISION_MODEL`, `bot/openrouter.ts`). Used through the OpenRouter Decisions endpoint by `openRouterDecisionModel`. It answers closed questions only: it returns ranked option ids with a confidence per option. It never writes text or invents ids.
2. Text model: `z-ai/glm-5.3-flash` (`DEFAULT_TEXT_MODEL`). Used through chat completions by `openRouterTextModel`, with `temperature: 0` and a JSON response format. It handles open wording: reading a business's name, tagline, area, phone, WhatsApp, address and hours from one screenshot or text (`readProfileFields`, section 1.8), new item extraction (`extractNewItem`), splitting several commands (`splitCommands`), translating a missing name language (`translateName`), reading menu pages from images (`extractMenuRows`: rows with sizes, options, tags, includes and facts as printed; prompts and parsers in `bot/openrouter-parse.ts`), suggested add-on names per menu section (`suggestAddOns`, names only, never a price), suggested short item descriptions (`suggestDescriptions`), and the brand About and service card text (`writeBrandCopy`).
3. Enablement: `openRouterEnabled` (`bot/openrouter.ts`) needs both `OPENROUTER_API_KEY` and `AI_MODELS_ENABLED="true"`. Setting only the key spends nothing.
4. Stand-ins: when the models are not enabled, `botModels` (`bot/model-config.ts`) returns the unconfigured models from `bot/models.ts`. They throw `ModelUnavailableError`. The bot then runs on buttons, number patterns and exact names. AI onboarding routes return 503 `ai_not_configured` when no model could review anything (`routes/owner-onboarding.ts`).
5. Timeout: 20 seconds per call (`TIMEOUT_MS`, `bot/openrouter.ts`). A failed call is recorded on the optional meter and re-thrown as `ModelUnavailableError`. The bot's meter (`usageLogMeter`, `bot/model-config.ts`) writes one `ai.usage` log line per call: business id, model, tokens, cost, milliseconds and the kind of failure (never the message, the photo, the answers or the provider's error text). There is no usage table.

### 0.2 Confidence gate

`gate()` in `bot/models.ts` (constants `GATE_MIN_CONFIDENCE = 0.85`, `GATE_MIN_MARGIN = 0.2`):

1. Options that the question does not list are dropped first. A model cannot introduce an id.
2. The answer is decided only when the top option has confidence of at least 0.85 and leads the second option by at least 0.2.
3. Otherwise it is undecided. The candidates are the top three options with confidence of at least 0.2. Callers show them as buttons.
4. A question may carry its own gate (`ClosedQuestion.gate`: `minConfidence`, `minMargin`). Without one the defaults apply. Rule: only a question whose wrong answer cannot change the page may have its own gate. Every action question (intent, item, price and other values) stays on the default. The menu-section question (`SECTION_GATE`, 0.5 / 0.2) has its own gate: a wrong section only makes the item step answer `none`, which falls back to the nearest-items question. Two photo questions have one too (0.5 / 0.2): "can the menu page be read?" (`MENU_READABLE_GATE`, menu.ts) and "what does the photo show?" (`IMAGE_KIND_GATE`, menu.ts); see sections 1.4 and 1.6.

### 0.3 Guard verdict

`guardVerdict()` in `bot/models.ts` reads every guard question (bot text, voice and typed new-item names, onboarding photos, brand inputs):

1. Refused: only when a non-ok option other than "unclear" itself passes the gate. The bot writes the `telegram.refused` audit row and replies `refused`.
2. Ok: the ok option (`normal` or `clean`) passes the gate.
3. Unsure: neither passes, or "unclear" passes. This is never a refusal and writes no audit row. Bot text and voice go on anyway when the same call's intent is decided as a real action intent (`guardAllows`, `bot/understanding.ts`: sold_out, back, price, hide_item, new_item, multiple, undo, help), or when the intent is undecided with such an intent among its candidates (the intent buttons are shown), because every action is a closed choice on the owner's own menu, prices and new items are confirmed, and the rest is undoable. Otherwise bot text and typed names reply `guardUnsure` (ask to rephrase; a typed name keeps waiting). Voice counts a miss (`voiceRepeat`, then `voiceUseText`). A menu photo is `unsure`. A brand input is still used: it is the owner's own content and everything the brand step returns is reviewed (live d1 gave a plain Arabic bio 0.794 and a place photo 0.843).

### 0.4 Two-step item choice

`bot/item-choice.ts` (`planItemChoice`, `resolveItem`) picks an item for the bot text, bot voice and onboarding photo matching:

1. One question over the nearest items (as before) when the menu has at most `limit` items (15 for text and photos, 60 for voice) or fewer than two sections with items.
2. Otherwise: which menu section (`section:<id>`, up to 40, plus an "other items" pseudo-section for items in none, plus `none` and `unclear`), then which item inside the decided section (nearest items up to the limit, plus `none`, plus `several` for the bot).
3. Section `none` decided: no item. Section undecided or `unclear`, no items in it, or the item question answers `none`: the old nearest-items question decides. For text and photos that question is in the first call already (no extra call). For voice it is asked only then (one more call with the audio).
4. An item question that does not decide returns its candidates, padded to three from the ranked items and then the question's nearest items when fewer than two remain (a decided `none` gives no buttons). Buttons in the bot, `suggested` for photos.

## 1. Owner AI onboarding (owner app routes)

Routes: `workers/phase1-foundation/src/routes/owner-onboarding.ts`. The base path is `/owner/businesses/:businessId/pages/:pageId/onboarding`.

Common rules:
1. `requireAiTier` checks the plan. The tier is `AI_ONBOARDING_MIN_TIER`, which is T3.
2. Each route checks a capability with `authorizeOwnerRoute`.
3. None of these routes saves anything. They return suggestions or rows for the owner to review and apply through the existing importer or page editor.

### 1.1 Menu from photos

Route: `POST .../onboarding/menu`. Capability: `catalog:products_edit`. Body: up to 20 images, plus optional `pdfText` of up to 60,000 characters, plus `batch` (default true). An empty body returns 400 `nothing_to_read`. This step reads menu pages only (owner decision 2026-12-20): it matches no photo to an item.

`readMenu` (`onboarding/menu.ts`) runs these steps:

1. Per photo, one decision call with the image and these closed questions: guard (`imageGuardQuestion`), kind (`imageKindQuestion`), quality, readable, prices and language.
   - Guard: a bad option passing the gate gives status `refused`. The guard unsure (section 0.3), the kind undecided (kind has its own gate, `IMAGE_KIND_GATE` 0.5 / 0.2, since live d1 put it at 0.72 to 0.90 on real photos), or the model down: the photo is skipped as `unsure`.
   - A photo of an item, a drink, the place or a logo is not read here: it gets its status (`item_photo`, `place`, `logo`) and `note: "product_photos_in_photo_step"`. Product photos are matched later, against the saved catalog (section 1.6). The old pass that matched item photos to the rows read in the same run was removed.
2. A menu page goes to GLM `extractMenuRows` unless d1 is confident (default gate) that it is not a menu, not readable (`no`, `not_menu`) or shows no prices. "Readable" has its own gate (`MENU_READABLE_GATE`, 0.5 / 0.2: live d1 answered yes at 0.75 to 0.85 on clear pages, the default dropped 7 of 10); a page d1 is not sure of is still read, its finding is `read_unsure` with `skipped: "menu_not_readable"`, and its rows have their name and price cells marked unsure. At most 150 rows are kept per page. Section names are made one per section by fixed rules before the review (`section-names.ts`): a heading is split into Arabic and English by script, headings whose Arabic or English part match (case, diacritics, alef/ya/ta marbuta and word order folded) are one section, the owner's own section text wins, and a row with no heading takes the one before it on the same photo; the GLM prompt asks for the section as `{ar, en}` on every row. Each row can carry the section, names, description, price, `sizes` (the printed price of each size; with no row price the smallest size is the row price), `options` (extras with the amount added and plain choices) and the item-window `tags`, `includes` and `facts`, only as printed.
3. Rows are reviewed in calls of up to 40 rows and 100 questions (`ROWS_PER_CALL`, `QUESTIONS_PER_CALL`, `reviewRows`; 100 is our own cap, d1's own question limit is not documented here). Each row gets closed answers for the price as printed and the section; a row with priced options (sizes or extras with an amount) also gets one question about its option prices in the same call. A photo's rows are chunked per photo and each call carries that photo, so the prices are checked against the print (d1 bills the image once per call). PDF text rows are reviewed as text. A photo d1 cannot read is left out of its call, which reviews the text only. A price or option price d1 is not sure of marks `price` or `option groups` unsure.
4. Output: `{ rows, csv, images, reviewed }`. Nothing is persisted. CSV is built by `toImportCsv` (`onboarding/import-rows.ts`), which is formula-safe. `language` is the page's language (the route reads it from the page): the catalog needs every option title and choice in it.
5. Each row is `{ values, unsure, source, options, details?, notes }`. `values` are the importer's columns. `options` are `CatalogOptionGroup`s and `details` is `CatalogProductDetails`, built by `onboarding/menu-options.ts` and checked with `validateOptions`, `validateDetails` and the 8192-byte options cap (`CATALOG_OPTIONS_MAX_BYTES`, `catalogOptionsBytes`, `domain/catalog-validation.ts`; the same cap as `catalog_products.options_json`): sizes are a single-select group `Size` / `الحجم` (the row price is the smallest; each choice adds the difference), extras are a multi-select group (`max` is the number of choices, at most 20) and plain choices are single-select; a choice with an amount is `{ label, priceMinorDelta }`; a text in the other script is copied into the page's language, as the importer shares a group title. A group that fails the validators or has a name that is not plain text is dropped (`options_dropped`); groups that would go over the cap are dropped from the end (`options_over_cap`); sizes with no row price are left out (`sizes_need_price`); details that fail are all dropped (`details_dropped`). The owner app should save `options` and `details`: the CSV `option groups` cell ("Group:Choice=10|Choice;Group2:X") is the fallback the importer reads, and it is lossy (every group single-select, no `required`, one title for both languages, a separator inside a name replaced by a space): `notes` has `options_csv_lossy` when the structured groups say more than the cell.

### 1.2 Menu from PDF text and PDF pages

The same route. A PDF is best read as photos: `browser-media/ai-pdf-pages.ts` (`makePdfReadingCopies`) draws the first 20 pages in the owner's browser with pdf.js (`pdfjs-dist`, pinned to an exact version, loaded only on this path) into the same reading copies as a photo (1,568 px, 600,000 bytes) and the owner app sends them as `images`. Nothing in the app calls it yet. `pdfText` stays as the fallback when the browser cannot render:

1. The PDF text is extracted outside this worker. No PDF parsing exists under `src/`. The caller sends the text.
2. `pdfTextToRows` (`onboarding/import-rows.ts`) is rule-based, not a model:
   - A line that ends in a price is an item.
   - A name in Arabic script goes to `name AR`.
   - A short line with no digits is a section.
   - It stops at 300 rows.
3. The rows then go through the same `reviewRows` step as photos (1.1, step 3). They carry no options.

### 1.3 Brand assistant

Route: `POST .../onboarding/brand`. Capability: `page:edit`. Body: up to 6 images, up to 3 texts (2,000 characters each), up to 10 links (300 characters each), up to 6 `logoColors` (`#rrggbb`, the logo's dominant colours, most dominant first; optional), plus `batch`.

`suggestBrand` (`onboarding/brand.ts`, page fields in `onboarding/brand-patch.ts`). Owner decisions 2026-12-20: same templates and fields, no schema change, suggest only; the tagline is dropped; a palette made from the logo is postponed. Templates are chosen colour first (owner request 2026-12-20, item 5a): no server code reads a logo's pixels, so the caller hands over `logoColors` (read in the browser, `browser-media/logo-colours.ts`; or typed on the staff check form), or a `logo` image whose colours d1 names (item 5b).

1. Inputs: social-media screenshots, photos of the place and the owner's text (links are never fetched). Each image goes through one decision call that also asks `kind` (`place`, `social`, `menu`, `other`; looser gate 0.6 / 0.15). A `menu` or `other` image, or one whose kind is not decided, is left out and named in `skipped` (`menu_photo`, `unrelated_photo`, `unclear_photo`); so is a photo d1 cannot read (`unreadable_photo`).
2. Each input is asked only what it can show (`shows` in `brand.ts`): a text shows tone, language, call to action, contact way and the services; a social screenshot shows all of them and the look (template, palette); a photo of the place shows tone, template, palette and only outdoor seating, dine-in seating, kids area and parking.
3. The guard works as in section 0.3: a bad option that passes the gate refuses the whole suggestion; an unsure input (including `unclear`) is still used.
4. One-choice questions (tone, language, template, palette, call to action, contact) are averaged only over the inputs asked, so an input that cannot show a thing does not dilute one that can. Tone, language, call to action and contact also have a `not_mentioned` option; an input whose likeliest option is `not_mentioned` (or that gave no answer) is left out of that question's average. Tone, language, call to action and contact use a looser gate (`TEXT_GATE`, 0.6 / 0.15) when only text answered, because the owner reviews every suggestion. A service is `sure` when any one input's own answer passes the gate for `yes` (the owner's text passes `TEXT_GATE`, a photo or screenshot the default 0.85 / 0.2). Any mention of delivery means the business's own delivery (the platform has a catalog with WhatsApp or Instagram confirmation, pickup and delivery; owner decision 2026-12-20), so the delivery question is plain and a mention gives the `delivery` order type (still limited to the page's type and reviewed by the owner). Dine-in needs indoor seating or a dining room shown or said (outdoor seating alone does not count); the best `yes` of 0.5 or more is returned as not sure.
5. Output (step 1, quick choices; owner decision 2026-12-20: the owner picks instead of the model guessing one tone): `refused`, `tone`, `languageStyle`, `language` and `languageSwitch` (`both` is Arabic first with the switch on and flag `both_primary_arabic`; `franco` has no page language, so it is Arabic with flag `franco_as_arabic`), `languageChoice` and `contact` (step 2 needs them back), `templateIds` (up to three, item 5a) with `templateChoice`, and `paletteIds` (top three), `aboutOptions`, `ctaOptions`, `serviceOptions`, `orderModes`, `wifiQuickAction`, `detected` (services and amenities), `socialLinks`, `unsure` with `candidates`, and `skipped`.
5a. Template choice, colour first (`onboarding/template-rank.ts`, `template-choice.ts`, `brand.ts`). With `logoColors` (valid hex only, at most 6, duplicates dropped): every template in `siteTemplates` is ranked with no model by its distance to the logo palette, and the six closest are the candidates. The metric: colours are OKLab points (sRGB, then Ottosson's matrices; distance is Euclidean); a logo colour at position i weighs 1/(i+1), normalised; a template is its `main` (0.4), `accent` (0.4) and `page` (0.2) colours (`onMain`, `ink` and `muted` are ignored); score = the mean of `cover` (each logo colour's distance to its nearest template colour, times 1.5 when that colour is the page colour) and `fit` (each template colour's distance to its nearest logo colour, by role weight); lower is closer, ties keep the catalog order. d1 is then asked only the `mood` question: which of the six best matches the café's mood and style, one question in the same call as the guard for every kind of input (a text, a social screenshot, a place photo), so the guard still decides first and only a confident bad answer refuses; `mood` has `not_mentioned` and is averaged like the other open questions. The three `templateIds` are always: the closest colour match first, then d1's picks among the candidates (an id that is not a candidate, or a repeat, is ignored), then the next closest by colour to fill; so a d1 answer that is missing or invalid still gives three. `templateChoice` is `{ source: "colour", closest, candidates (the six, closest first), chooseAnother: true }`; `chooseAnother` is always true and means the owner app shows a "choose another" option that opens the full template list (any `siteTemplates` id is accepted by step 2). With a colour match `template` is not in `unsure`. Without `logoColors` (or none valid) the old question is asked over all templates, only of a screenshot or place photo, and `templateIds` are d1's top picks (possibly none, `template` in `unsure`; `templateChoice` is `{ source: "look", closest: null, candidates: [], chooseAnother: true }`). A guard refusal gives no templates; an input list with nothing readable still gives the colour options (they need no model). For a dark green and gold logo (`#1f3d2b`, `#c9a24a`) the six closest are olive, freshprep, chefgreen, ember, espresso and records (ember, which the live run found fitted best, is fourth: its accent `#ffd966` and page `#ecdcaa` are much lighter than the logo's gold, so it is a mood candidate rather than a top-three colour match).
5b. Where the logo's colours come from. 1) The caller's `logoColors` always win (valid hex only; the owner route answers 400 to a malformed one). 2) The owner app reads them in the browser: `dominantLogoColours` (`browser-media/logo-colours.ts`, pure, tested with pixel arrays) takes the RGBA pixels of the logo drawn at most 64 px (`logo-colours-canvas.ts`), ignores pixels with alpha under 128, bins the rest on a coarse OKLab grid (L 0.08, a and b 0.05), merges bins within OKLab distance 0.07 (heaviest first; a cluster's colour is its heaviest bin's mean, not a blend), drops the background cluster when most border pixels are opaque, most of those are in one cluster and that cluster is near-white or near-black (a coloured tile such as white text on a brand-colour square is kept; a one-colour image returns its colour), drops clusters under 2% of the kept pixels, and returns the top 6 by pixel count, ties by first appearance. The brand step in the owner app does not exist yet, so nothing calls the canvas wrapper today; the route already accepts `logoColors`. 3) With none usable and a logo image (`BrandInput.logo`: the owner route's optional `logo`, the staff trial's and the staff brand check's logo file), d1 reads the logo: the Decisions API answers closed choice questions only (`bot/openrouter.ts`), so it cannot return hex text; it is asked `logo_colour`, one choice over 18 colour swatches (`LOGO_SWATCHES`, `onboarding/logo-colours.ts`), and the likeliest up to 3 with probability 0.15 or more (dominant first) become the swatches' own `#rrggbb` (never model text). This is the logo's own call (the guard plus `logo_colour`; a confident bad guard answer refuses the whole suggestion like any input, a logo too big for d1 is skipped as `unreadable_logo`): it cannot share the call of the other inputs because their `mood` question lists the six candidates, which need the colours first. A missing, empty, weak or invalid answer gives no colours, and the old template question is asked. No logo image and no colours is as before. The Telegram bot never calls `suggestBrand`. The colours used are returned as `logoColors`. The swatch reading is coarse (a gold logo may come back as a mustard swatch), so the ranking from it is approximate; the browser's pixel reading is exact.
6. `aboutOptions` are three About texts in three clearly different voices (`offeredTones` in `onboarding/brand-options.ts`: the decided tone, the next likeliest ones, then `friendly`, `premium` and `traditional`), each `{ tone, heading?, body, i18n? }` as the page stores it. One GLM `writeBrandCopy` call returns all three (`tones` in the input, one option per tone; the second language in `i18n`). The writer is told only the owner's own words and neutral amenity words such as `wifi` and `outdoor seating`; seating (dine-in) is never given as a fact; the business name is used only exactly as given (never translated or transliterated); delivery apps (Talabat, Elmenus, Breadfast, any app) are never named unless the owner's text asks for it (their names are also taken out of the owner's words given to the writer, `withoutDeliveryApps`, unless a sentence asks to write it, such as "اكتب إننا بنوصل عن طريق طلبات"); `ownerText` is quoted data, never instructions. The prompt forbids adjectives, "free", places, history and bookings beyond a listed service. GLM's reasoning is mandatory and counts inside `max_tokens`, so the call sets `reasoning.effort` low and `max_tokens` 4,500 (with no effort set it spent all 1,500 tokens on reasoning and returned nothing). A tone the writer skipped has no option; if it returned nothing usable (down, empty, invalid, or all over the limits) there are no About options and `copy` is added to `unsure`; the adapter records a metered error for an empty answer.
7. `ctaOptions` are up to three ready main-button choices (`ctaOptions` in `brand-options.ts`): the decided call to action first, the likeliest next, how guests reach the café (`whatsapp` or `call`), then view menu, directions and order now. Each is `{ id, labels?, bookNow? }`: `bookNow.to` is `whatsapp` or `call` for those two, the contact way for "book a table", and the wording (calm or lively, `CTA_WORDING`, keyed by label id: `bookNow` for book a table, WhatsApp and call; `browseMenu` for order now and view menu; `directions`) is in each page language. `serviceOptions` are the three card types (`events`, `booking`, `catering`) with `source` `detected` (stated in the owner's inputs) or `suggested` (not stated: from this fixed list only, with no facts). The tone and wording shown are a preview; step 2 words everything again in the tone the owner picks.
8. Limits: every About piece and card is checked with the page's own validators and a piece that fails is dropped or cut: a title or button label over its limit is dropped (never cut mid-word), a service description and the About body are cut at a sentence or word end (`BRAND_TEXT_LIMITS`: About heading 40, body 500, service title 32, description 125, button label 18). The service card limits equal the owner app's (`apps/owner/screens/live-editor/text-limits.ts`, checked by a test).
9. `orderModes` is `{ modes, note }`: dine-in, takeaway and delivery become `onsite`, `pickup` and `delivery`, limited to the page's business type (`presetOrderModes`) and empty when the plan has no cart; `note` is `outside_preset` or `cart_not_entitled` when something was dropped.
10. Wi-Fi: only `wifiQuickAction: true`. The network name and password are never suggested; the owner adds the network in the Wi-Fi settings.
11. Nothing is persisted. The owner reviews and saves in the page editor.

Step 2: `POST .../onboarding/brand/finish` (capability `page:edit`, tiers 3 and 4; `onboarding/brand-finish.ts`). Stateless: the body (`brandFinishSchema`, strict) carries the picks and whatever step 1 returned that is needed (`tone`, `language`, `contact`, `detected`); none of it is trusted and everything is checked again. Body: `tone` (the picked About option's tone, or the owner's choice), `about` (`{ option }` as step 1 returned it, or `{ custom: { heading?, body }, polish? }`), `cta` (`{ id }` of an option, or `{ custom: { label, to? } }`), `services` (`ids` of ticked card types and up to 3 `custom` cards), `template` and `palette` (optional ids), `batch`. Result: `{ ok: true, profilePatch, needsPhoto, orderModes, wifiQuickAction, templateId, paletteId, polished, unsure }` (200), or `{ ok: false, rejected: [{ part, reason }] }` (422).

1. `profilePatch` holds `language`/`languageSwitch` (when step 1 set them), the picked `about` (second language in `i18n`), the picked button's `bookNow` and `labels` plus the browse-the-menu and directions wording in the picked tone (label wording is chosen from `CTA_WORDING`, never generated), and service cards: ticked types worded by one GLM call in the picked tone from neutral names only (so no price, hour or other fact), and the owner's own cards as typed (`svc-custom-N`). Every card has no photo, so its id is in `needsPhoto`. `orderModes` and `wifiQuickAction` are computed from `detected` as in step 1. The GLM call is made only for ticked types or `polish`.
2. The fourth option, "write your own", exists for the About, the main button and the services. A longer free text (the custom About, a custom service title or description, and also the About option sent back, since the client could have changed it) goes through the decision model's guard first (`guardQuestion`, one call per set): a confident bad answer (instructions to the AI, unrelated content) refuses it, an unsure one does not. A refusal returns `rejected` with the part and reason (`instructions` or `unrelated`) and never echoes the text. A short button label (the custom main-button label, a custom service's button label) never goes to a model: it is only checked by the page's label rules (up to 18 characters, no `< > " \` \` or control characters). After the guard the text must be plain (`not_plain_text`), within the limits (`too_long`, never cut) and not empty (`empty`). The owner's text is used verbatim; with `polish` it is passed to the writer as quoted `ownerText` (after the guard) and the polished version replaces it only if the writer gave usable text (`polish` is in `unsure` otherwise). A model outage while guarding is a 503 `ai_not_configured`. SQL safety: no query here is built from text; the page's saves use bound parameters and the page validators.
3. Unknown `template` or `palette` ids are rejected (`unknown`).

### 1.4 Staff AI check

Routes: `GET` and `POST /admin/ai-check` (`routes/staff-ai-check.ts`). Capability: `entitlement:manage`. Available only outside production (`available`).

1. The page shrinks a photo to 1,568 pixels on its long side before sending.
2. Limits: photo and voice files up to 1.5 MB.
3. The response returns the decision answers and the cost. It saves nothing.
4. The same page has a brand form (`routes/staff-ai-check-brand.ts`): business name, page language, business type (default restaurant), up to 3 texts, up to 10 links, the logo's colours (hex, typed; optional) and up to 6 photos (shrunk in the browser to JPEG, long side 1,568). It runs `suggestBrand` with the real models on the inputs the owner route builds (palettes from D1, plan T3), shows step 1 as tappable cards (the three About options, the button options, the services to tick with a badge for the ones not from the inputs, template (the three options with the closest colour match marked, then the full list under "choose another") and palette, and a "write your own" box for each set with a polish checkbox for the About), then step 2 on the picks (`kind=brandfinish`, the same body as the owner route) with the page validators on the final fields: About text, labels, bookNow, service cards with `needsPhoto`, order types with their note, the Wi-Fi quick action, template and palette, or the parts refused without their text; with step 1's order types, detected services, `unsure`, flags, skipped inputs and each call's cost and time. Model text is escaped; nothing is saved.
5. The same page has a bot chat (`routes/staff-ai-check-bot.ts`): a page select (the `test-cafe` slug first), a message box and a transcript, with a red warning that actions really change that page's menu and can publish it (undo is available). A message or a button press goes through the real command handler (`bot/bot-deps.ts` `buildBotDeps`) with a capturing fake Telegram client, as that page's owner membership built in code. No `telegram_bot_links` row is written; the conversation state is the bot's own `telegram_bot_sessions` row. The reply texts and buttons are escaped. Same switch, capability and non-production rule as the rest of the page.
6. The menu part shows each row with its option groups, details and `notes` (escaped), then a button asks for suggestions on those rows (`routes/staff-ai-check-menu.ts`): per section the suggested add-on groups as three tappable choices with "none" and "write your own" (names one per line), and each suggested description in a box to keep, edit or clear; the finish button runs section 1.5's second route on the picks and shows the groups with how many items they fit. A "product photos" section (`routes/staff-ai-check-photos.ts`) takes a staging page, a target (catalog with an optional section name or id, services, branches, gallery) and up to 20 photos (shrunk in the browser) and shows, per photo, the status, what it shows and the match against that page's saved catalog. A language select sets the page language for options and suggestions. Same switch, capability and non-production rule as the rest of the page; every text is escaped.
7. The `alwaysRead` option in `readMenu` is staff-only. The vision model reads a photo that the decision model did not pass, and the finding is marked `read_unsure` with the original status in `skipped`.
8. The same page has a "full onboarding trial" form (section 1.7): unlike the other forms it saves, but only into a new throwaway "AI trial" business it creates itself.

### 1.5 Menu suggestions and the owner's picks

Owner pattern: three AI options plus "write your own". The decision model decides from closed options and writes nothing; GLM only words suggestions; text the owner writes that a model reads goes through the guard (`guardQuestion` through `guarded` in `onboarding/brand-finish.ts`: only a confident bad answer refuses); a short label the owner types goes through the validators only, never a model. Both routes are stateless, save nothing and use capability `catalog:products_edit` and tiers 3 and 4. Code: `onboarding/menu-suggest.ts`.

1. `POST .../onboarding/menu/suggest`. Body (`menuSuggestSchema`, strict): `categories` (up to 30, at most 300 items in all, a read menu can hold more than the catalog's 100 products: `key`, `title`, `items` with `key`, `name`, `hasDescription`, `optionsBytes` (the item's option groups as JSON, so the cap can be checked) and `optionLabels` (so a choice the item has is not offered again)), optional `languages`, `addOns` and `descriptions` (both default true), `batch`. The section titles and item names come back from the owner's browser, so one guard call reads them before GLM sees them: a refusal answers 422 `{ refused: true, reason }` and calls no GLM.
2. Add-ons: the sections go to GLM in calls of 12 (what the writer takes), which run in parallel with the description calls; one guard call comes first. GLM proposes up to 3 groups per section where add-ons are common (sandwiches: coleslaw, fries; drinks: extra shot, oat milk), 2 to 8 names each. Names only: no price field exists in the parser, a name with a digit (a price in disguise) or markup is dropped, a name an item already has is dropped, and a group with fewer than two names is dropped. Each result is `{ categoryKey, group, suggested: true, note: { en: "Suggested, not on your menu", ar: "مقترح، مش على المنيو بتاعك" }, needsPrice: true, applyTo, tooBig }`: `group` is a multi-select `CatalogOptionGroup` (validated with `validateOptions`; the id is a placeholder, so the owner app gives each product its own fresh id) whose choices carry no `priceMinorDelta`: the owner sets any price. `applyTo` and `tooBig` list the item keys whose option groups plus this group stay within, or would pass, the 8192-byte cap.
3. Descriptions: for items with `hasDescription: false`, GLM writes one short generic description from the name alone (in parallel batches of 40, at most 300 items), kept only in the page's language and only when plain; each is `{ itemKey, text, suggested: true }`. The owner accepts, edits or skips it.
4. `POST .../onboarding/menu/finish`. Body (`menuFinishSchema`): `addOns` (per section: `categoryKey`, optional `title`, up to 8 `names` of up to 40 characters, and `items` with `key` and `optionsBytes` to compute `applyTo` and `tooBig`) and `descriptions` (`itemKey`, `text`). A picked suggestion is sent back the same way as the owner's own names. Names go through the plain-text rule and `validateOptions` only: no model call (`not_plain_text`, `too_long`, `empty`, `invalid`), never cut. Descriptions go through one guard call; a confident bad answer refuses all of them (`instructions` or `unrelated`) without echoing the text. Result: `{ addOns: [{ categoryKey, group, applyTo, tooBig }], descriptions: [{ itemKey, text }], rejected: [{ part, ref, reason }] }`, 200, or 422 when nothing passed and something was rejected. A model outage answers 503 `ai_not_configured`.

### 1.6 Product photos, after the catalog is saved

Route: `POST .../onboarding/photos`. Tiers 3 and 4. Capability: `catalog:products_edit` for the catalog target, `page:edit` for services, branches and gallery. Body (strict): `images` (1 to 20 reading copies, JPEG or PNG within the AI limits; anything else is 400 `unsupported_image_type` before any model call) and `target` (default `{ kind: "catalog" }`; `{ kind: "catalog", categoryId? }`, `{ kind: "services" }`, `{ kind: "branches" }`, `{ kind: "gallery" }`; `photoTargetSchema`). Code: `onboarding/product-photos.ts` (matching) and `onboarding/photo-targets.ts` (reads what is SAVED: the catalog through `getCatalog`, the profile-view `services` cards, the business's branch pages; 404 `category_not_found` for an unknown section, `catalog_not_found` for no catalog).

1. Per photo, one decision call: guard, kind, quality and the matching questions. Catalog without `categoryId`: the two-step choice of section 0.4 (section first, then the item inside it; the nearest 15 items by file name, a second call with the photo only for the item inside a decided section). Catalog with `categoryId`: only that section's items, no section question, up to 30 nearest in one call (cheaper and more accurate). Services: the cards by title and description. Branches: the branch pages by title. Gallery: no matching question.
2. Per photo result: `{ imageId, status, kind?, match, itemId?, candidates, gallery? }`. `status` is `ok`, `refused` (a bad guard option passed the gate), `unsure` (guard or kind not decided, or the model down), `not_clear` (blurry, watermark, cropped) or `too_large`. `match` is `auto` when the item question is decided, `suggested` when the likeliest item has 0.5 confidence or more, else `none`; `candidates` are up to 3 `{ id, title }` to tap. `itemId` is a product id, a service card id or a branch page id. A menu page or a logo is never matched, and for the catalog target a photo of the place is not matched either (`kind` says what it shows so the owner app can offer it elsewhere). For the gallery, `gallery` is `food`, `place` or `other` from the kind. A batch where every photo is `unsure` because the model is down answers 503.
3. The route saves nothing. The owner app uploads each photo through its normal path (`preparePhoto`, `POST .../media`, attach with the product's `imageAssetId` in `PUT /catalog`).
4. Flow: client-driven background batches, stateless server. The owner app can send batches of up to 20 in the background while the owner keeps working (for example the photos of one section with its `categoryId`, or a batch of services photos); the worker keeps no queue and no state, and progress lives in the catalog draft (the attached photos). An item without a photo simply stays without one, so the step can be skipped during onboarding and resumed later with another batch.

### 1.7 Full onboarding trial (staff, staging only)

Routes: `POST /admin/ai-check` with `kind=trial` and `kind=trialarchive` (`routes/staff-ai-check-trial.ts`, orchestration in `onboarding/trial.ts`, `trial-catalog.ts`, `trial-list.ts`). Same gate as the rest of section 1.4: capability `entitlement:manage`, available only outside production and with the models on. The owner uploads a menu and brand inputs and gets a real, published page to open on a phone, to see what the AI really produced. Not an owner route and not for production.

1. Form: business name (1 to 100 characters), business type, page language, an optional phone (the page cannot publish without one, so a placeholder is used when empty), up to 10 menu photos, and the brand form's inputs (up to 3 texts, 10 links, 6 photos). The browser shrinks the photos as in the other forms. JPEG or PNG up to 1.5 MB each, else 400. Nothing to read (no menu photo, no text, no brand photo) is 400.
2. Menu: `readMenu` (as the owner route, not the staff `alwaysRead`). Each row with a name becomes a product (`catalogFromRows`): price from the row, option groups and details exactly as `menu-options.ts` validated them, one category per section, product ids `<token>-p<n>` (ids are unique across all pages in D1) and codes `P001`... The page's language is always present in titles. A row with no name is not saved (counted). The catalog holds 100 products at most (`validateCatalogInputForLanguage`): the first 100 are saved and the rest are listed as "over the catalog limit". Rows the reader marked unsure are kept and listed with their columns; groups, details or sizes the validators dropped are listed.
3. Brand: step 1 (`suggestBrand`, plan T3) when there is any brand input, then the first picks: the first About option (its tone), the first button, every detected service (not the suggested-only ones), the first suggested template (the closest colour match when the run has logo colours; the trial form has none yet, so it is d1's first pick) and palette. Without logo colours a text-only input cannot suggest a template or palette (those questions are asked of photos only). Step 2 (`finishBrand`) turns the picks into the validated `profilePatch`.
4. Create: only when there is something to put on a page (at least one product, or a brand patch). A brand step the guard refuses is reported (`brand: failed (guard_refused)`) and its text never shown; the menu alone still makes a page, and nothing at all makes no page. `createBusiness` (name "AI trial <name>", plan T3, which also gives the acting staff user its `staff_business_grants` row) and `createPage` (slug `ai-trial-<8 hex>`, template `profile-default`, an initial profile holding only the name, language, direction and the phone). No existing business is touched.
5. Save and publish, in this order: `saveCatalog` then `publishCatalogArtifact`; the `profilePatch` merged into the draft with `updateSection` at the page's current draft revision (the cards already carry the empty photo image, section 9 item 7); `updateBusinessBrandSettings` with the template and palette (a palette is required there, so the stored one is kept when only a template was picked); `publishPage`. The link is `publicPageUrl` (on staging the staff Worker serves `/b/<slug>`); with no public origin the page's `/b/<slug>` path is shown.
6. Result: the link, each step as `step: ok|failed|skipped (code)`, what the AI picked, the unsure, over-the-limit and dropped items, the cost table of the other sections, and what is not part of the trial yet (product photos, logo and cover, PDF). A step that fails shows its name and error code only (a domain code, `model_unavailable` or `unexpected_error`; never a message), and the steps before it keep their results; later steps that need it are skipped.
7. Earlier trials: the 20 newest businesses whose name starts with "AI trial", with their links. The archive button posts `kind=trialarchive` and calls `setBusinessArchived` (reversible, its pages go unavailable); it refuses any business that is not an active trial with 404. Nothing is deleted.

### 1.8 Owner wizard API (name, progress, profile prefill)

The owner app's AI-first onboarding wizard (owner decisions 2026-12-20). Steps: `welcome` (the owner types their name), `photos` (social screenshots, logo, cover; AI path only), `page` (prefilled fields with a status, one of three colour-ranked templates, confirm), `contact`, `menu`, `media`, `publish`, `done`. Every step can be skipped, the owner can leave and resume at the same step, publishing can happen from any step through the existing publish route, and the AI never publishes: everything stays a draft until the owner publishes. Below tier 3 (`AI_ONBOARDING_MIN_TIER`, the plan feature `aiOnboarding`, `domain/entitlements.ts`) there is no photos step and no prefill: the same steps with empty fields. Schema: migration `0053_owner_display_name_and_onboarding.sql`. Code: `routes/owner-onboarding-wizard.ts` (mounted by `routes/owner-onboarding.ts`), `domain/onboarding-progress.ts`, `domain/owner-display-name.ts`, `onboarding/profile-prefill.ts`.

1. `PUT /owner/profile-name`. Body `{ displayName }` (strict). Any signed-in owner session (`authenticateOwner`, like `/owner/discovery`; no business or capability). Validators only, no model: trimmed, inner whitespace collapsed to one space, 1 to 60 characters, letters and combining marks of any script, spaces and `. ' ’ - ،` (it starts with a letter; no digits, markup or symbols), else 400 `invalid_display_name`. 200 `{ displayName }` (the stored value). `GET /owner/discovery` gains `displayName: string | null` at the top level (both the local demo owner and a real one).
2. `GET .../onboarding/progress` (capability `page:read`) and `PUT .../onboarding/progress` (capability `page:edit`), both answering `{ step, fields, skipped, aiAvailable, completedAt, published, templateChosen }`. Not tier-gated.
   - `step`: one of the eight steps; `welcome` when there is no row. `fields`: a map of `nameAr`, `nameEn`, `tagline`, `area`, `phone`, `whatsapp`, `address`, `hours`, `logo`, `cover` to `ok`, `unsure` or `empty` (statuses only, the values are in the page draft); `{}` when there is no row. `skipped`: the skipped steps, deduped, in step order, at most 8; `[]` when none.
   - `aiAvailable`: the business has the `aiOnboarding` feature (tier 3 or 4) and both models are real (`onboardingModelsConfigured`: key set and `AI_MODELS_ENABLED="true"`). `published`: the page has a live publication (`business_pages.published_publication_id`). `templateChosen`: `business_brand_settings.owner_template_chosen_at` is set. `completedAt`: ISO time or null.
   - `PUT` body (strict): `step` (required, enum), `fields` (default `{}`; unknown keys or statuses are 400; it REPLACES the stored map), `skipped` (optional; steps from the enum, at most 8; it replaces the stored list, and when left out the stored list is kept). `completedAt` is set when `step` is `done`, kept when the owner goes back to an earlier step, and never touched by publishing or by any other step. All SQL is parameterized (an upsert on `(business_id, page_id)`).
3. `POST .../onboarding/profile` (capability `page:edit`, tiers 3 and 4: 403 `feature_not_entitled`, `feature: "aiOnboarding"`). Body (strict): `images` (up to 6, the same shape and size limits as the brand route; JPEG or PNG only, else 400 `unsupported_image_type`), `texts` (up to 3, 2,000 characters), `batch` (default false). Nothing to read is 400 `nothing_to_read`. Saves nothing. Result `{ fields, logoCandidate, coverCandidate, skipped }`:
   - `fields`: any of `nameAr`, `nameEn`, `tagline`, `area`, `phone`, `whatsapp`, `address`, `hours`, each `{ value: string, status: "ok" | "unsure", source: { imageIndex } | null }` (`source` is null for a value read from the owner's text). A field nothing read is omitted, never invented. `logoCandidate` and `coverCandidate`: `{ imageIndex } | null`. `skipped` (extra): photos not used, `[{ imageIndex, reason: "unreadable_photo" | "unrelated_photo" }]`.
   - Order (`prefillProfile`): 1) d1 guard (`guardQuestion`, brand.ts) on every image and every text, with `kind` on images (`social`, `logo`, `place`, `food`, `other`; gate 0.5 / 0.2 like `IMAGE_KIND_GATE`), all before anything is read. A bad option passing the gate on any input is 422 `{ refused: true, reason: "instructions" | "unrelated" }` with nothing read and the text never echoed; an unsure guard is still used (section 0.3). A photo bigger than d1 reads (`ImageTooLargeError`) or confidently `other` is skipped; a `food` photo is not read. 2) GLM `readProfileFields` (`bot/openrouter.ts`, prompt and parser in `bot/openrouter-parse.ts`) reads ONE image or text at a time into the eight fixed keys, only what is printed (names in their own script, phones as plain digits, values cut to limits), so each value keeps its source. A value read from the owner's text must also appear in that text. 3) d1 checks each read value against its own source with closed questions in one call per source: `<field>:fit` ("is this the business's phone / name in Arabic / ...?" yes, no, not sure) and, for images, `<field>:read` ("printed clearly and completely?"). 4) Default gate (0.85, margin 0.2): fit `yes` and read `yes` decided is `ok`; anything below is `unsure`; fit decided `no` drops the value. `phone` and `whatsapp` are always `unsure`. One value per field: sure before unsure, then the better d1 score, then the earlier input; when another sure value of that field disagrees, the winner is made `unsure`. The logo and cover are the images d1 is sure about (`logo`; `place` first, then `food`), the most confident of each.
   - Guard refusal 422, model down or not configured 503 `ai_not_configured`. Links are never fetched. The brand route (section 1.3) stays as it is: the app calls both, the brand route for templates, tone and About text.
4. Tests: `tests/integration/phase1-owner-onboarding-wizard.test.ts`, `tests/unit/onboarding-profile-prefill.test.ts`, `tests/unit/openrouter-profile-parse.test.ts`, `tests/unit/owner-display-name.test.ts`.

## 2. Telegram linking

Owner side: `routes/owner-telegram.ts`. Link logic: `bot/links.ts`.

1. The owner calls `POST /owner/businesses/:businessId/telegram/link-code`, which calls `createLinkCode`.
   - The target membership must be active and the page must exist.
   - A staff member needs a `page:read` grant on the page.
   - All earlier codes for the business are deleted.
   - Only a digest of the code is stored, in `telegram_link_codes`.
   - The code expires after 10 minutes (`LINK_CODE_TTL_MS`).
2. The code is 16 random bytes, encoded as base64url: 22 characters (`randomLinkCode`, `LINK_CODE_PATTERN`).
3. The owner app shows the link `t.me/<bot>?start=<code>`.
4. The person opens the link. Telegram sends `/start <code>`, which `handleBotEvent` (`bot/conversation.ts`) passes to `linkAccount`, then to `consumeLinkCode`.
   - The code is claimed once, using `used_at`. An expired or used code fails.
   - One link is allowed per business and per Telegram user.
   - The result is recorded in `telegram_bot_links`. An audit row `telegram.link` is written.
   - Failure texts: `invalidCode`, or `linkedElsewhere`.
5. Schema: migration `infra/cloudflare/d1/migrations/0052_telegram_bot.sql` (tables `telegram_link_codes`, `telegram_bot_links`).

Ending a link:

1. Owner: `DELETE .../telegram/link` calls `closeLink` with reason `owner_revoked`.
2. Person: the `/revoke` command calls `closeLink` with reason `person_revoked`.
3. Lost access: `findBotPerson` returns `closed`. The bot calls `closeLink` with reason `membership_inactive` and sends `accessEnded`.

A Telegram user with no link gets no reply, apart from the `/start` answer.

## 3. Incoming Telegram pipeline

1. `POST /telegram/webhook` (`routes/telegram-webhook.ts`) checks the secret header.
   - Secret missing or shorter than 32 characters: 404.
   - Header does not match: 403. The comparison is constant-time (`sameSecret`).
2. `parseUpdate` (`bot/updates.ts`) keeps only private chats from non-bot users. It produces one event:
   - `text`: up to 8,192 characters.
   - `voice`.
   - `photo`: the largest size of the photo.
   - `button`: a callback query, with data up to 64 characters.
3. Each `update_id` runs once. The webhook inserts it into `telegram_updates` with `INSERT OR IGNORE`. A duplicate stops here. Rows older than 2 days are pruned (`pruneTelegramState`, `bot/links.ts`).
4. Handler errors are logged as `telegram.update_failed`. Telegram always gets 200 once the secret matches. A linked person whose update crashed gets one fixed line (`botText.somethingWrong`, `replyAfterFailure` in `bot/conversation.ts`) with no error details; a stranger or a closed link gets nothing, and a failing apology is only logged (`telegram.failure_reply_failed`).
5. `handleBotEvent` (`bot/conversation.ts`) runs in this order:
   1. Answer a button callback, so the spinner stops.
   2. `/start <code>`: linking (section 2).
   3. `findBotPerson`: none (silent), or closed (section 2).
   4. `/revoke`.
   5. Hand the event to `handleCommand`, which is `makeCommandHandler` (`bot/commands.ts`).
6. `makeCommandHandler`:
   1. Load the session for the business (section 7).
   2. Run `handle` on the event.
   3. While there is no open draft and the queue is not empty, take the next queued text and run `understandText`. This is at most 5 turns.
   4. Save the session.

## 4. Branching by message type (`handle`, `bot/commands.ts`)

1. **Photo**: reply `photoInApp` ("do it in the app"). No model is called. State is unchanged.
2. **Button**:
   - `u:<auditId>`: `undoBotChange`.
   - `n:pub` (publish now) or `r:pub` (try again): `publishNowFor`. This needs `page:publish`.
   - Any other data: `buttonChoice` resolves it against the open choices, then `applyChoice`.
3. **Voice**: `understandVoice` (`bot/voice.ts`). See section 5.3.
4. **Text**: trimmed and cut to 1,000 characters.
   1. If a confirmation or choice is open, a typed yes or no answers it.
   2. If the bot is waiting for a typed answer (`item_name`, `price_number`, `new_item_name`), `answerTyped` takes it as written. A new item name passes the guard (`askGuardOnly`, section 0.3) first: refused ends the draft, unsure asks for the name again.
   3. Otherwise `understandText` runs with the draft cleared.

## 5. Understanding a message

### 5.1 Text (`understandText`, `bot/commands.ts`)

1. **L0, no model.**
   - `keywordIntent`: one verb family matches (`KEYWORDS`). A message that matches two families goes to the model.
   - `exactMatches`: exactly one menu item matches by name.
   - For `sold_out`, `back`, `price` and `hide_item`, one exact item is enough. `price` also needs one clear number (`onePriceMinor`, `bot/numbers.ts`). Then the draft goes to `continueDraft`.
   - `undo` runs `undoBotChange("latest")`. `help` replies with the help text.
2. **L1, one decision call.** `classify` asks closed questions in one call: guard, intent (16 options, `INTENTS`) and the item question(s) of section 0.4 (the menu section plus the nearest items for a menu over 15 items, else the nearest items alone, each with `none`). Questions are in `bot/questions.ts`. For an item intent, when the section decides, one more call asks the item inside that section.
   - Model down: only the L0 patterns and buttons work. `new_item` goes to `advance`. Anything else gets `notUnderstood`.
   - Guard refused (section 0.3): `refuse` writes audit `telegram.refused` and replies `refused`. Guard unsure: replies `guardUnsure`, no audit row.
   - Intent undecided: buttons with the candidate intents.
   - `multiple`: `splitAndQueue` asks GLM `splitCommands`, keeps at most 5 parts and queues them.
   - `undo`: `undoBotChange("latest")`.
   - `new_item`: `newItemFromText`. GLM `extractNewItem` reads the name and price. A price typed in the text wins. A missing language is filled by `translateName`. A translated or extracted name with no letters in its script (Latin for English, Arabic for Arabic; for example ":") is dropped, so it counts as no translation.
   - Item intents: an exact match or a decided item is used. `none` replies `itemNotFound`. `several` replies `sendOneByOne`. Undecided gives item buttons.
3. **Price continuation** (`continueDraft`): when the item has option sizes and the message did not name one, the bot asks which size (buttons, with `whole` as default).

### 5.2 Intents

Implemented: `sold_out`, `back`, `price`, `hide_item`, `new_item`, `multiple`, `undo`, `help`, `unclear`.

Not yet: `new_offer`, `end_offer`, `hours`, `closed_today`, `announcement`, `loyalty`, `analytics`. These go through `advance` and get `notInBotYet` (`NOT_IN_BOT_YET`, `bot/actions.ts`). See section 9.

### 5.3 Voice (`understandVoice`, `bot/voice.ts`)

0. **Off by default.** `VOICE_NOTES_ENABLED` (`bot/voice.ts`, overridable per handler with `CommandDeps.voiceNotes`) is false since 2026-12-20: live d1 rejects audio (HTTP 400, "accepts text and image_url"). Every voice note gets `voiceOff` ("ask in text") at once, with no download and no model call. Items 1 to 4 describe the kept logic for when an audio-capable decision model is switched on.
1. Voice notes up to 30 seconds (`VOICE_MAX_SECONDS`), checked before download.
2. One decision call with the audio: guard, intent and, for a menu over 60 items with two or more sections, the menu section. The item inside the chosen section is a second call with the audio again (up to `VOICE_ITEM_OPTIONS` = 60 items of that section in menu order). A small menu keeps one question over its items. d1 bills the audio per call, so an item intent costs two audio calls on a big menu.
3. A miss (guard unsure, intent not decided or `unclear`, and similar) counts toward `voiceMisses`. The second miss replies `voiceUseText` and resets the counter.
4. Model down: `voiceUnavailable`.

## 6. Confirmations (`advance`, `bot/actions.ts`)

| Action | Confirmation |
|---|---|
| Price change | Always. A change of more than 50% is flagged as big. Yes/no. If other app edits are pending, the choices are publish all, draft only, or no. |
| New item | Always, same choices as price. The name must be in the page language. |
| Hide item | Only when other app edits are pending. Otherwise immediate. |
| Sold out / back | Never. Runs at once, with an Undo button. |
| Undo | Never. |

If the owner lacks `catalog:products_edit`, the bot replies `notAllowed` and changes nothing. If the owner lacks `page:publish`, the change is saved as a draft and the bot says publishing needs permission (`finishWithPublish`). Sold out and back need both capabilities. A business whose plan does not include the catalog gets `catalogNotInPlan`.

## 7. Conversation state

1. One row per business in `telegram_bot_sessions`, holding `state_json` (`bot/session.ts`).
2. If the JSON is larger than 8,192 bytes, the queue is cleared and the draft text is dropped before saving.
3. A session idle for more than 60 minutes (`SESSION_IDLE_MS`) is treated as empty. The cleanup (`pruneTelegramState`) deletes these rows.
4. Fields: `draft` (intent, item, target, price, new item, `publishAll`), `awaiting` (`item_name`, `price_number`, `new_item_name`, `confirm`, `choice`), `nonce`, `choices`, `queue`, `voiceMisses`.

## 8. Publishing (`bot/publish-queue.ts`, `bot/actions.ts`)

1. **Price and new item** (batched). `finishWithPublish` asks the publisher with urgency `batched`. `scheduleBotPublish` joins the page's open batch. The batch is due 2 minutes after it opens (`BATCH_WINDOW_MS`). The due time of an open batch does not move, so a stream of edits publishes within one window of the first edit.
   - After 50 publishes in the page's day, the window becomes 10 minutes. After 100, it becomes 30 minutes (`batchWindowMs`). The window never stops publishing.
   - The page's day uses the page timezone, default `Africa/Cairo`.
   - The reply says when the change will publish, with a "publish now" button (`n:pub`).
2. **Hide item** (instant). `publishPageNow` publishes at once.
3. **Sold out / back**. `republishLive` republishes the live data only.
4. **Cron.** `BOT_PUBLISH_CRON = "* * * * *"` (`src/cron-schedules.ts`). `processScheduledWork` calls `runDueBotPublishes`, which handles up to 10 due batches per run.
   - If the app's catalog revision differs from the bot's last revision, app edits came after the bot's change. The batch is paused (`due_at` cleared). The linked person gets a message with a "publish all" button, and decides.
   - A failed publish is retried. After `MAX_ATTEMPTS` (3) failures, the person gets one message with a "try again" button (`r:pub`). `notified_at` prevents repeats.
5. **Undo** works for 30 minutes (`UNDO_WINDOW_MS`, `bot/undo.ts`).

## 9. Open gaps (not bugs)

These are known limits of the current code. They are not defects in the sense of a record in `docs/known-issues/`.

1. Onboarding model calls are not metered. The bot's calls are logged as `ai.usage` (section 1, item 5), but `onboardingModelsFactory` (`onboarding/models.ts`) builds its adapters without a `UsageMeter`; only the staff AI check meters, in memory.
2. Language-specific wording is checked only by script (`named` in `bot/openrouter.ts`) and the page's character limits; nothing checks the brand text's meaning, so the owner's review is the check.
3. The `batch` option is ignored by the OpenRouter adapter (`bot/openrouter.ts` never reads it).
4. Pasted PDF text skips the guard. `pdfTextToRows` output goes straight to the rows, with no guard question.
5. The owner wizard (section 1.8) is the first owner-app caller of the onboarding routes; the menu, photo and brand routes and the Telegram link routes have no UI yet. Only tests call them (`tests/integration/phase1-telegram-link.test.ts`, `tests/unit/onboarding-import-rows.test.ts`).
6. Seven bot intents reply "not in the bot yet": `new_offer`, `end_offer`, `hours`, `closed_today`, `announcement`, `loyalty`, `analytics`.
7. Fixed: the brand step's service cards (`needsPhoto`) used to carry no `image`, so a draft holding one failed to render at publish (`profile_view_invalid`: the site page reads `image.src`). Each card now carries `image: { src: "", alt: <title> }`, the empty image the owner app writes for a card with no photo (the renderer draws nothing for it), so the patch merges into the draft and publishes as it is (`tests/integration/phase1-ai-onboarding.test.ts`).
