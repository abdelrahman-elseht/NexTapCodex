# Staff operation panels

This folder owns focused panels rendered by the staff operations route. It does not own route selection or the shared staff API contract.

- `analytics.tsx` shows one page's tap report (the owner report's nightly totals, day by day) and its CSV; one page is picked for the staff member when the business has only one.
- `cards.tsx` lists the cards (search, state and page filters); `card-sheet.tsx` is one card opened from the list: point it at a page, replace it or deactivate it, each asking first.
- `slug-review.tsx` records URL request decisions.
- `schedules.tsx` reads and edits schedules.
- `schedule-form.ts` turns the editor's local date and time (or whole days) in the page's time zone into the UTC instants the schedule API stores, and back, so staff never type UTC or an offset. It also names what still keeps **Save draft** grey.
- `schedule-summary.ts` describes a schedule record in plain words (days and times, dates, offer, cancelled) for the list; display only.
- `media.tsx` and `leads.tsx` manage the business photo library and a page's Wi-Fi leads; deletes are confirmed in `ConfirmDeleteDialog` (from `../shared.tsx`), which keeps a failure inside the open dialog.
- `invitations.tsx` invites an owner by email, shows each invitation as waiting, expired, cancelled or accepted, and lets staff send a waiting one again or cancel it (grant revision and idempotency key on every write).
