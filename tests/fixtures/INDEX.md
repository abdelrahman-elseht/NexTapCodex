# Test fixtures

Purpose: Holds stable input data used by tests and local database setup.

Boundary: Fixtures are synthetic and test-scoped; they are not customer data or production migration inputs.

Important child folders: [phase1-d1](phase1-d1/INDEX.md), [phase2](phase2/INDEX.md) and [photo-samples](photo-samples/INDEX.md).

`cloudflare-workers-stub.ts` stands in for the `cloudflare:workers` module in Node tests. `griffin-model-rows.json` holds the rows the menu reader's vision model returned for 6 screenshots of a real café menu (35 items, with the mistakes a reader makes: app chrome, a NEW badge, an overlap repeat, a missing heading, split or compound sizes, one price slip) and `griffin-menu-truth-trimmed.json` the same 35 items as they should read (trimmed from a 215-item hand-made truth); `tests/unit/onboarding-menu-clean.test.ts` runs them. `order-book-object-fake.ts` runs the real order-book Durable Object class on Node's SQLite, one object per name, with its alarms and rows written.

Navigation: Parent [tests index](../INDEX.md).
