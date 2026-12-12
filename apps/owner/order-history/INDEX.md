# Order history on this phone

Parent: [owner application](../INDEX.md). Owns the pager orders a staff phone keeps for itself. NexTap's server stores no order content (pager spec); `../public/pager-sw.js` writes each order it receives into IndexedDB (`nextap-orders`, store `orders`, index `at` on `receivedAt`), even with the app closed, for 60 days and at most 5,000 orders, and never blocks the notification on it. The worker and `store.ts` must keep the same names and limits (`tests/unit/owner-order-history.test.ts` checks this).

- `store.ts`: lists one page's kept orders (newest first), marks one Done, Ignored or Stamped (Stamped is never replaced), and clears one page's orders on this phone.
- `csv.ts`: the CSV for download or share: UTF-8 with a BOM so Excel opens Arabic, the phone's local time, headers in the owner's language, and a leading `'` on any cell that starts like a formula.
- The screen is `../screens/order-history.tsx` (its own lazy chunk). Each row has Open, which shows that order's card again from what this phone kept (Done, Ignore, Stamp). The CSV has a Delivery instructions column beside the address.
