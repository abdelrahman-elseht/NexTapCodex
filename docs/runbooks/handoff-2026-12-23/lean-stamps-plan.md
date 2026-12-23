<!-- Plan by a planning agent, 2026-12-23. Not reviewed line by line, no code yet, SQL never run. Owner's open choice: 2 rows a stamp (recommended) or 1. -->

# Lean stamps: plan (read-only; nothing changed, no test run)

`D/` = `workers/phase1-foundation/src/domain/`

**Pick: 2 D1 rows per stamp (card + daily total), not 1, with no later delete.** This costs $0 up to about 1,100 cafés with every order stamped. One row is reachable, but only by moving the cashier cap out of D1. That adds edge cases and saves $0 at today's plan size.

## 1. Rows today
Total 6 and 9 match the brief's measurement. The split is counted from the schema.

| Action | card | events | daily | claims | Total |
|---|---|---|---|---|---|
| Stamp, existing card (also counter) | 1 | 4 (row, id index, business+key index, card index) | 1 | | 6 |
| First stamp | 3 insert + 1 update | 4 | 1 | | 9 |
| Group member | 1 (new card 3) | 4 | 1 shared per batch | | 5 / 7 |
| Confirm Undo | 1 | 1 + about 2 (key rename, `loyalty-confirm.ts:85`) | 1 | | about 5, plus 1 order book |
| Staff cancel | 1 | 1 | 1 | | 3, plus 2 order book |
| Gift (`loyalty.ts:234-246`) | 1 | 4 | 1 | 2 | 8 |
| Prune | | 1 per event | | 1 per claim | +1 per stamp, +2 per gift |

Schema: migrations 0022:50-79, 0025, 0043:15-46.

## 2. Design
Migration `0056_loyalty_card_log.sql` (the gift plan moves to 0057):
```sql
ALTER TABLE loyalty_cards ADD COLUMN log TEXT CHECK (log IS NULL OR length(log)<=16000);
```
**`log`** is a JSON array, newest last: `[ms, kind, id16, cashierName, cashierId8, pageId, localDay, key]`.
- **Kinds:** `s` stamp, `g` gift. An undone entry also holds a random undo token.
- **After 48 h:** an entry loses page, day and key. Undo is 120 minutes at most, staff cancel 24 h.
- **Kept:** stamps 14 days, gifts 90 days, and always the last live stamp.
- **Bound:** at most 40 entries, oldest dropped first. That is about 8.5 KB worst case; I estimate about 300 B typical.
- No index on it.

**Event id stays a valid UUID:** 8 random bytes, then `8` and the first 15 hex of the card id. The card is found by an id range on the primary key, as `loyalty-win.ts:68` already does for events. The owner app and one-time codes need no change.

**Write:** read the card, compute the new card in TypeScript, save only if it is unchanged. Retry up to 3 times.
```sql
UPDATE loyalty_cards SET stamps=?,stamps_target=?,stamps_from=?,target_from=?,last_stamp_at=?at,updated_at=?at,
  first_name=COALESCE(first_name,?),round_marks=?,last_stamp_by=?name,log=?new
WHERE id=?card AND stamps=?old AND rewards_redeemed=?old AND updated_at=?old AND log IS ?old
  AND (?cashier IS NULL OR (SELECT COALESCE(SUM(stamps),0) FROM loyalty_daily
       WHERE business_id=?b AND local_day=?d AND cashier_name=?name) < ?cap);
INSERT INTO loyalty_daily(business_id,local_day,page_id,cashier_name,stamps)
SELECT ?b,?d,?p,?name,1 WHERE EXISTS(SELECT 1 FROM loyalty_cards WHERE id=?card AND instr(log,?id16)>0)
ON CONFLICT(business_id,local_day,page_id,cashier_name) DO UPDATE SET stamps=stamps+1;
```
- **New card:** one `INSERT ... ON CONFLICT DO NOTHING` with the stamp inside: 3 + 1 = 4 rows.
- **Undo:** the same pattern, keyed on its random token, so two undos at once cannot subtract twice.
- **Flag:** counted in TypeScript. The insert runs only above 5.
- **Group:** every member shares the 8 random bytes. One daily upsert adds the count of cards holding them.
- **Latency:** two round trips. `stampCard` makes about 8 calls today.

**Alternatives**

| | Rows per stamp | Why not |
|---|---|---|
| 1 row: cap and totals from order book columns, nightly job to `loyalty_daily` | 1 D1, 0 extra order book, about 70k rows a month nightly. The owner's day view would ask each branch's object live | Books are per page, but the cap is per business (`loyalty-history.ts:49`). Counter stamps have no order. Cancels after midnight arrive after the count. Counting by scanning cards costs more than the row it saves |
| Events `WITHOUT ROWID`, no indexes | 4 with prune | About 43M rows at 100% at 500 cafés; over the allowance soon after |
| Cards in a Durable Object | 0 D1, 1 order book | Uses the tighter allowance, adds requests, and one-café restore does not cover objects |

## 3. Rules

| Rule | How it holds |
|---|---|
| Two taps at once | Order book claim as today. On the card one save wins; the other re-reads, finds the key and answers the same stamp |
| Retry after a lost answer | Key in `log`. `stampGiven` needs the card, so `takeClaim`/`confirm` return `claim_key` with `already_stamped` (additive, 0 rows) |
| Key scope | Per card, not per business. A key reused for another guest stamps that guest; today it is refused |
| Undo minutes, latest only | Target must be the last live entry with no live gift after it. Needs no extra read |
| Undo after another stamp | Refused, as today |
| Undo repeated after a lost answer | Card found from the event id; entry already undone; same answer |
| Undo frees the order's key | Key cleared in the same write. If group cards were undone too, it is cleared in a second write after `putBackGroup` |
| Staff cancel | Found by card key, then order key or time. After an undo the claim is gone, so nothing happens |
| Group undo and cancel | Members found by scanning the business's cards for `<key>:g`. Only when the program is `members` or was changed in the last 2 days |
| Gap, target change, round dates | Same rules, moved from SQL to TypeScript |
| Cashier cap | Same live check inside the write |
| Owner's view | Same table, live |
| Flag | Same count by cashier id; stops counting at 40 |
| One-time code | Reads undone entries from `log` by the same 8 bytes |
| Forget guest | `log` goes with the card |
| Nightly totals | Unchanged; they come from the order book (`order-book.ts:358`) |
| Restore one café | `log` is on the card row, so it is covered |
| Stamp while a gift is held | The hold columns are not in the stamp's guard, so neither blocks the other |

## 4. Moving over
1. **Release 1:** migration, new code, and it still writes old events and claims. Reads merge `log` with old events by id; either side saying undone wins. Safe beside the old Worker, and safe to roll back.
2. **Release 2:** stop writing events and claims. Can roll back to release 1 only.
3. **At least 90 days later:** drop the old tables. Until then the guest look-up merges old claims with `log`.

Backfill: none, $0. The remaining events are pruned as today, about 2M rows once. If no real café is live yet, releases 1 and 2 can ship together.

## 5. Cost

| Rows | Before | After |
|---|---|---|
| Stamp / first stamp | 7 / 10 | 2 / 4 |
| Confirm undo / cancel | 5 / 3 | 2 / 2 |
| Gift at counter / in an order | 10 / 11 | 2 / 3 |

D1 rows per month, one gift per 8 stamps, holds included after. New guests add 2 rows each, not counted.

| Cafés | 50% before | 50% after | 100% before | 100% after |
|---|---|---|---|---|
| 500 | 37M, $0 | 10.7M, $0 | 74M, $25 | **21.4M, $0** |
| 1,000 | 74M, $25 | 21.4M, $0 | 149M, $99 | 42.8M, $0 |
| 2,000 | 149M, $99 | 42.8M, $0 | 297M, $247 | 85.5M, $36 |

Order book rows do not change. Without / with Received:

| Cafés | 50% stamped | 100% stamped |
|---|---|---|
| 500 | 40.5M / 49.5M, $0 | 45M $0 / **54M $4** |
| 1,000 | 81M $31 / 99M $49 | 90M $40 / 108M $58 |
| 2,000 | 162M $112 / 198M $148 | 180M $130 / 216M $166 |

**After this change the order book is the larger cost.** Writing the confirm and its stamp note together would save up to 9M rows, but it changes "confirm first", so it is a separate job.

## 6. Gift plan changes
- Migration 0057. Drop the two new `loyalty_reward_claims` columns; the `log` entry carries the gift id and order/counter.
- `ready_gifts` is computed in TypeScript in the same save, not with the zeroblob SQL.
- Use gift: 2 rows, not 8 + 2. Give back: 2, not about 6. Same card for gift and stamp: one shared save.
- The "1 ms before" trick and the fixes to `kind='redeem'` queries are no longer needed. List order decides.
- Undo and `/redeem` keep the hold check in their WHERE.

## 7. Steps
1. **`D/loyalty-card-log.ts`** (new, pure): parse, trim, stamp, undo, gift, latest undoable, event id. *Accept:* same results as today's SQL on random sequences, including target changes. *Test:* new unit test.
2. **Migration and `D/loyalty-card-write.ts`** (new): guarded save, daily, flag, retry, merge with old events.
3. **Single stamps:** `loyalty.ts` (294 lines; over 300 needs a TRACEABILITY review entry), `loyalty-order-stamp.ts`. *Accept:* 2 rows existing card, 4 rows new, once release 2 is on.
4. **Group, confirm, undo, cancel:** `loyalty-group-stamps.ts`, `loyalty-confirm.ts`, `order-staff-cancel.ts`. In `order-book.ts` (482 of 500) edit in place only. *Accept:* every race in section 3.
5. **Readers:** `loyalty-win.ts`, `loyalty-guest.ts` (code check), `loyalty-history.ts` (`cardRound`, claims, flag).
6. **Mixed-version tests:** old event then new stamp; new stamp then old code; rollback; a retry across versions with no gap between stamps.
7. **Release 2 switch.** Lower the budgets in `phase1-order-feature-cost.test.ts:209-211,276`, and add undo, gift and group lines.
8. **Rewrite tests that touch `loyalty_events`:**
   - `phase1-loyalty-confirm` (125, 237, 306, 355, 539, 584)
   - `phase1-loyalty-counter` (397, 449, 491, 686, 709, 730)
   - `phase1-loyalty-orders` (188, 225, 243, 432, 439, 472, 476)
   - `phase1-loyalty-free-item` (116, 137, 161)
   - `phase1-order-feature-cost` (238)
   - Keep the prune tests on seeded old rows.
9. **Docs:** cost lines in `REBUILD_EXECUTION_PLAN.md`, `DATA_MODEL.md`, `SCHEMA_DECISIONS.md`, migrations `INDEX.md`, and the `stamp_events` query at `staging.yml:274`. Then `npm run check:all`.

## 8. Risks and brief errors
**Risks, ranked:**
1. Mixed versions. Release 1 writing both covers this.
2. An error in moving SQL rules to TypeScript. Step 1's comparison test covers this.
3. Group scan reads on very large cafés; rare action.
4. Storage at millions of cards: about 1.5 GB for 5M cards, partly offset by the old log going.

**Wrong in the brief:**
- "At most 14M" is not met: 21.4M, still $0.
- The order book cannot supply totals and the cap for free. It has no stamping cashier, no counter stamps, and one book per page.
- 41M and 49.5M are for 50% stamped. At 100% they are 45M and 54M.
- The gift plan's "about $40" at 100% used 9 rows per stamp plus the prune. With 6 + 1 the stamps alone are $13, or $25 with gifts.

**One owner decision:** 2 rows now, or 1 row with the cap counted per branch? I recommend 2, and looking again when D1 passes 40M rows a month.

## Not verified
- D1 billing a large row as one row; from memory, docs not checked.
- Row counts for undo, cancel, gift and group; counted from code. Cost figures are arithmetic.
- The SQL above has not been run.
- Whether a real café is live, and what the staff app does with a key after "offline" beyond the comments I saw.
- Cards per café, new guests per month and typical `log` size are assumptions.

### Critical files
- `D/loyalty.ts`
- `D/loyalty-order-stamp.ts`
- `D/loyalty-confirm.ts`
- `D/order-staff-cancel.ts`
- `tests/integration/phase1-order-feature-cost.test.ts`
