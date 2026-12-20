# AI onboarding and Telegram bot workflows

Scope / last verified: 2026-12-20, commit fdcce44 (ai-bot). Source root: `workers/phase1-foundation/src/`. This file describes how the implemented code works today; it is not a product requirement. Line numbers were checked at this commit and may move; symbol names are the stable pointers.

## 0. Shared pieces

### 0.1 Models

1. Decision model: `liquid/d1.3-ultra` (`DEFAULT_DECISION_MODEL`, `bot/openrouter.ts`). Used through the OpenRouter Decisions endpoint by `openRouterDecisionModel`. It answers closed questions only: it returns ranked option ids with a confidence per option. It never writes text or invents ids.
2. Text model: `z-ai/glm-5.3-flash` (`DEFAULT_TEXT_MODEL`). Used through chat completions by `openRouterTextModel`, with `temperature: 0` and a JSON response format. It handles open wording: new item extraction (`extractNewItem`), splitting several commands (`splitCommands`), translating a missing name language (`translateName`), reading menu pages from images (`extractMenuRows`), and brand copy (`writeBrandCopy`).
3. Enablement: `openRouterEnabled` (`bot/openrouter.ts`) needs both `OPENROUTER_API_KEY` and `AI_MODELS_ENABLED="true"`. Setting only the key spends nothing.
4. Stand-ins: when the models are not enabled, `botModels` (`bot/model-config.ts`) returns the unconfigured models from `bot/models.ts`. They throw `ModelUnavailableError`. The bot then runs on buttons, number patterns and exact names. AI onboarding routes return 503 `ai_not_configured` when no model could review anything (`routes/owner-onboarding.ts`).
5. Timeout: 20 seconds per call (`TIMEOUT_MS`, `bot/openrouter.ts`). A failed call is recorded on the optional meter and re-thrown as `ModelUnavailableError`. The bot's meter (`usageLogMeter`, `bot/model-config.ts`) writes one `ai.usage` log line per call: business id, model, tokens, cost, milliseconds and the kind of failure (never the message, the photo, the answers or the provider's error text). There is no usage table.

### 0.2 Confidence gate

`gate()` in `bot/models.ts` (constants `GATE_MIN_CONFIDENCE = 0.85`, `GATE_MIN_MARGIN = 0.2`):

1. Options that the question does not list are dropped first. A model cannot introduce an id.
2. The answer is decided only when the top option has confidence of at least 0.85 and leads the second option by at least 0.2.
3. Otherwise it is undecided. The candidates are the top three options with confidence of at least 0.2. Callers show them as buttons.
4. A question may carry its own gate (`ClosedQuestion.gate`: `minConfidence`, `minMargin`). Without one the defaults apply. Rule: only a question whose wrong answer cannot change the page may have its own gate. Every action question (intent, item, price and other values) stays on the default. The menu-section question (`SECTION_GATE`, 0.5 / 0.2) is the only one with its own gate: a wrong section only makes the item step answer `none`, which falls back to the nearest-items question.

### 0.3 Guard verdict

`guardVerdict()` in `bot/models.ts` reads every guard question (bot text, voice and typed new-item names, onboarding photos, brand inputs):

1. Refused: only when a non-ok option other than "unclear" itself passes the gate. The bot writes the `telegram.refused` audit row and replies `refused`.
2. Ok: the ok option (`normal` or `clean`) passes the gate.
3. Unsure: neither passes, or "unclear" passes. This is never a refusal and writes no audit row. Bot text and voice go on anyway when the same call's intent is decided as a real action intent (`guardAllows`, `bot/understanding.ts`: sold_out, back, price, hide_item, new_item, multiple, undo, help), or when the intent is undecided with such an intent among its candidates (the intent buttons are shown), because every action is a closed choice on the owner's own menu, prices and new items are confirmed, and the rest is undoable. Otherwise bot text and typed names reply `guardUnsure` (ask to rephrase; a typed name keeps waiting). Voice counts a miss (`voiceRepeat`, then `voiceUseText`). A menu photo is `unsure`. A brand input is left out of the suggestion.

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

Route: `POST .../onboarding/menu`. Capability: `catalog:products_edit`. Body: up to 20 images, plus optional `pdfText` of up to 60,000 characters, plus `batch` (default true). An empty body returns 400 `nothing_to_read`.

`readMenu` (`onboarding/menu.ts`) runs these steps:

1. Per photo, one decision call with the image and these closed questions: guard (`imageGuardQuestion`), kind (`imageKindQuestion`), quality, readable, prices, language, and, when the file name points at existing items, an item-photo match (`itemPhotoQuestion`).
   - Guard: a bad option passing the gate gives status `refused`. The guard unsure (section 0.3), the kind undecided, or the model down: the photo is skipped as `unsure`.
2. Menu pages that are both readable and priced go to GLM `extractMenuRows`. At most 150 rows are kept per page.
3. Rows are reviewed in calls of up to 40 rows (`ROWS_PER_CALL`, `reviewRows`). Each row gets closed answers for the price as printed, the section and the row kind. A photo's rows are chunked per photo and each call carries that photo, so the price is checked against the print (d1 bills the image once per call). PDF text rows are reviewed as text. A photo d1 cannot read (not PNG or JPEG, or over its patch limit) is left out of its call, which reviews the text only.
4. Item photos are matched to items by the two-step choice (section 0.4). For existing items the section and nearest-items questions ride in the photo's call and the item in the section is a second call with the photo. Pass 2 does the same against the rows read. A decided item is `auto`. The likeliest item at confidence of at least 0.5 that is not decided is `suggested` (`applyItemMatch`).
5. Output: `{ rows, csv, images, reviewed }`. Nothing is persisted. CSV is built by `toImportCsv` (`onboarding/import-rows.ts`), which is formula-safe.

### 1.2 Menu from PDF text

The same route, with `pdfText` in the body.

1. The PDF text is extracted outside this worker. No PDF parsing exists under `src/`. The caller sends the text.
2. `pdfTextToRows` (`onboarding/import-rows.ts`) is rule-based, not a model:
   - A line that ends in a price is an item.
   - A name in Arabic script goes to `name AR`.
   - A short line with no digits is a section.
   - It stops at 300 rows.
3. The rows then go through the same `reviewRows` step as photos (1.1, step 3).

### 1.3 Brand assistant

Route: `POST .../onboarding/brand`. Capability: `page:edit`. Body: up to 6 images, up to 3 texts (2,000 characters each), up to 10 links (300 characters each), plus `batch`.

`suggestBrand` (`onboarding/brand.ts`):

1. One decision call per input. Inputs are the images and the non-empty texts. Each call asks the guard, tone, language, template, palette, CTA, and 12 yes/no service questions (`SERVICES`).
2. If any input's guard is decided as a bad option (`instructions`, `unrelated`), the whole suggestion is refused and nothing from it is used. An input whose guard is unsure (section 0.3) is left out and the other inputs still count.
3. Answers are combined across inputs. Each single-choice question is decided by the gate. If it is not decided, the top three options are returned.
4. Services: a `yes` decided by the gate is `sure`. A `yes` with confidence of at least 0.5 but not decided is returned as not sure.
5. Buttons come from a fixed table (`BUTTONS`) with calm and lively wording, ordered by the CTA's top options (default `view_menu`). Tone `friendly`, `playful` or `youthful` gives lively wording.
6. Copy: only when the tone is decided, GLM `writeBrandCopy` writes a tagline and an about text. Its input is the business name, tone, language, the sure services and `facts: []` (see section 9).
7. Social links go through the `cleanSocialLinks` allowlist. Links are never fetched.
8. Nothing is persisted. The result is suggestions only.

### 1.4 Staff AI check

Routes: `GET` and `POST /admin/ai-check` (`routes/staff-ai-check.ts`). Capability: `entitlement:manage`. Available only outside production (`available`).

1. The page shrinks a photo to 1,568 pixels on its long side before sending.
2. Limits: photo and voice files up to 1.5 MB.
3. The response returns the decision answers and the cost. It saves nothing.
4. The `alwaysRead` option in `readMenu` is staff-only. The vision model reads a photo that the decision model did not pass, and the finding is marked `read_unsure` with the original status in `skipped`.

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
2. Brand copy is always called with `facts: []` (`onboarding/brand.ts`).
3. The `batch` option is ignored by the OpenRouter adapter (`bot/openrouter.ts` never reads it).
4. Pasted PDF text skips the guard. `pdfTextToRows` output goes straight to the rows, with no guard question.
5. No owner-app UI calls the onboarding routes or the Telegram link routes yet. Only tests call them (`tests/integration/phase1-telegram-link.test.ts`, `tests/unit/onboarding-import-rows.test.ts`).
6. Seven bot intents reply "not in the bot yet": `new_offer`, `end_offer`, `hours`, `closed_today`, `announcement`, `loyalty`, `analytics`.
