# Test fixtures

Purpose: Holds stable input data used by tests and local database setup.

Boundary: Fixtures are synthetic and test-scoped; they are not customer data or production migration inputs.

Important child folders: [phase1-d1](phase1-d1/INDEX.md), [phase2](phase2/INDEX.md) and [photo-samples](photo-samples/INDEX.md).

`cloudflare-workers-stub.ts` stands in for the `cloudflare:workers` module in Node tests. `griffin-model-rows.json` holds the rows the menu reader's vision model returned for 6 screenshots of a real café menu (35 items, with the mistakes a reader makes: app chrome, a NEW badge, an overlap repeat, a missing heading, split or compound sizes, one price slip) and `griffin-menu-truth-trimmed.json` the same 35 items as they should read (trimmed from a 215-item hand-made truth); `tests/unit/onboarding-menu-clean.test.ts` runs them. `griffin-menu-duplicate-rows-answer.txt` is the raw GLM answer of one Griffin page that merged two groups into one object (two `section` and two `rows` keys); `tests/unit/openrouter-tolerant.test.ts` reads it. `order-book-object-fake.ts` runs the real order-book Durable Object class on Node's SQLite, one object per name, with its alarms and rows written.

Navigation: Parent [tests index](../INDEX.md).

`order-history-d1.ts` is D1 over Node's SQLite with the order history's two migrations; it can cut a batch off halfway.

`order-sales-cafe.ts` is a café for the sales and "What to do" tests: orders sent to a real order book and read back.
`report-page-cafe.ts` is the answer behind the report page in Telegram: 60 days of a made-up café, for its tests and for the page in dev.
`cafe-worker.ts` runs the whole Worker in workerd over one small tier 3 Pro café, with staff signed in by session cookie as in production.

`loyalty-gift-shop.ts` is one tier 3 Pro café with two branches, their published menus, a stamp program and a signed-in cashier, for the loyalty gift tests; one shop serves a whole file and is emptied between tests.
- `pin-page.ts`: a bare customer page in a real browser for the gift PIN screens: the site's own files and styles, the server's answers given by the test and made by the server's own code and types.

`telegram-questions-cafe.ts` is one published café with a linked owner and fake Telegram, models and publisher, shared by the two `phase1-telegram-bot-question*.test.ts` files, `phase1-telegram-bot-offers.test.ts`, `phase1-telegram-bot-loyalty.test.ts`, `phase1-telegram-bot-hours.test.ts`, `phase1-telegram-bot-special-menu.test.ts` and `phase1-order-deal-edit.test.ts`.

`cashier-phone.ts`: a cashier phone over `cafe-worker.ts` made of the app's own service worker, live connection and New list, with a stand-in push service that drops pushes past their TTL.

`telegram-init-data.ts` signs made-up Telegram launch data for the report page's tests.
