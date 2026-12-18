# Test fixtures

Purpose: Holds stable input data used by tests and local database setup.

Boundary: Fixtures are synthetic and test-scoped; they are not customer data or production migration inputs.

Important child folders: [phase1-d1](phase1-d1/INDEX.md), [phase2](phase2/INDEX.md) and [photo-samples](photo-samples/INDEX.md).

`cloudflare-workers-stub.ts` stands in for the `cloudflare:workers` module in Node tests. `order-book-object-fake.ts` runs the real order-book Durable Object class on Node's SQLite, one object per name, with its alarms and rows written.

Navigation: Parent [tests index](../INDEX.md).
