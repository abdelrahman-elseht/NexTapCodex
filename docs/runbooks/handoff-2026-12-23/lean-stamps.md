# Lean stamps: far fewer D1 rows per stamp and gift. Plan (Opus, high) -> code (Sonnet, high) -> test (Haiku, high)
Starts when a slot is free. Goes BEFORE the loyalty gift code (same tables); the gift plan (loyalty-gift-plan.md) is then adjusted to it.
Owner's ask: maximum optimisation of the stamp cost ("100 times less"), and from before: every real event recorded, no new edge cases.

## Facts
- Measured (tests/integration/phase1-order-feature-cost.test.ts): Confirm with a stamp on an existing card = 6 D1 rows written, 2 order book rows;
  a guest's first stamp = 9. Prune after 14 days: about 1 more (docs). A gift given: about 10 (counted from code, not measured).
- From the schema, to verify: card 1; loyalty_events 4 (row, text id index, idempotency index, card index); loyalty_daily 1.
- 9M orders a month: half stamped 31.5M rows + gifts 5.6M = inside the 50M allowance. All stamped 63M + gifts 11M + holds 1M = about $25 over it.

## Target
- 1 D1 row per stamp on an existing card, no later delete; 2 to 3 per gift used. All 9M orders stamped plus gifts: at most about 14M rows, $0.
- Idea to test: the card's own row holds its recent stamps (event id, order key, time, cashier, branch, undone), bounded in count and size, written by the
  UPDATE that already runs. Daily totals and the cashier's daily cap come from what the order book already stores, or a cheaper place. No in-memory buffering.
- Compare with other designs (WITHOUT ROWID events, one index, cards in a Durable Object) in rows, requests, CPU, latency and risk.
## Must stay exactly as today
Double-tap and retry safety, undo inside the owner's minutes, staff cancel taking the stamp back, minutes between stamps, cashier daily cap, group stamps, counter stamps by
phone with no order, the too-many-stamps flag, owner's daily view and totals by cashier and branch, the guest's one-time code, "forget this guest", nightly totals, restore of one café.
## Also
- Order book rows are close to their own 50M allowance (41M now, 49.5M with Received for all): do not just move the cost there.
- Additive migration, old events readable until they age out, safe if the Worker is rolled back.
- Re-run the monthly estimate in docs/REBUILD_EXECUTION_PLAN.md with measured rows: the base assumed 9 per stamp.
