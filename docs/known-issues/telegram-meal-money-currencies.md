# Meal money in more than one currency (Telegram bot and Sales page)

## The Sales page adds currencies together; the bot does not

- **Status:** Open for the Sales page. Decided: keep the bot's safe rule and align the Sales page later.
- **Symptom:** On a day paid in more than one currency, the bot's meal list and the Sales page can show different meal money. For days saved before money per currency was kept, the bot's list has no meals from that day.
- **Verified cause:** A saved day now keeps each meal's money per currency (`paid`) when the day was paid in more than one currency. Older mixed-currency days do not have it, so the split is unknown. The bot (`usedOffers` in `workers/phase1-foundation/src/bot/report-numbers.ts`) lists each currency separately and leaves those meal lines out. The Sales page (`OffersPart` in `apps/owner/order-history/sales-parts.tsx`) still adds all currencies together for each item and shows one currency.
- **Not affected:** Days paid in one currency, old or new, stay in the bot's meal list.
- **Regression guard:** `tests/unit/bot-report-questions.test.ts` (a mixed-currency day saved without `paid` is left out; a one-currency day is listed).
